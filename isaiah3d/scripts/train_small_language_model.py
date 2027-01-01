#!/usr/bin/env python3
"""Train Isaiah 3D's experimental decoder-only language model from scratch.

This is a research-scale foundation, not a production-grade assistant. It uses
only the project's reviewed corpus and an optional local PyTorch installation.
"""
import argparse
import hashlib
import json
import math
import random
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

try:
    from .byte_pair_tokenizer import BytePairTokenizer
except ImportError:  # Support running this file directly as a CLI script.
    from byte_pair_tokenizer import BytePairTokenizer

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "language-model-corpus.jsonl"
DEFAULT_OUT = ROOT / "artifacts" / "isaiah3d-small-lm.pt"
VALID_SPLITS = ("train", "validation", "test")


def corpus_sha256(path=DATA):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _normalise_text(value):
    return " ".join(value.casefold().split())


def load_corpus(path=DATA):
    """Load and validate the JSONL corpus, including split-leakage checks."""
    path = Path(path)
    if not path.is_file():
        raise FileNotFoundError(f"Language-model corpus not found: {path}")
    rows = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON on corpus line {line_number}: {exc}") from exc
        if not isinstance(row, dict):
            raise ValueError(f"Corpus line {line_number} must be a JSON object.")
        if row.get("split") not in VALID_SPLITS:
            raise ValueError(f"Corpus line {line_number} has an invalid split.")
        for field in ("prompt", "response"):
            value = row.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"Corpus line {line_number} needs a non-empty {field}.")
            if len(value) > 4000:
                raise ValueError(f"Corpus line {line_number} {field} is longer than 4000 characters.")
        rows.append({"split": row["split"], "prompt": row["prompt"].strip(), "response": row["response"].strip()})

    counts = {split: sum(row["split"] == split for row in rows) for split in VALID_SPLITS}
    minimums = {"train": 16, "validation": 4, "test": 4}
    for split, minimum in minimums.items():
        if counts[split] < minimum:
            raise ValueError(f"The {split} split needs at least {minimum} examples; found {counts[split]}.")

    seen_prompts = {}
    for row in rows:
        key = _normalise_text(row["prompt"])
        previous = seen_prompts.get(key)
        if previous:
            raise ValueError(
                f"Prompt leakage/duplicate detected between {previous} and {row['split']} splits: {row['prompt']!r}"
            )
        seen_prompts[key] = row["split"]
    return rows


def make_stream(rows, split, tokenizer):
    if split not in VALID_SPLITS:
        raise ValueError(f"Unknown split: {split}")
    selected = [row for row in rows if row["split"] == split]
    if not selected:
        raise ValueError(f"The {split} corpus split is empty.")
    text = "\n\n".join(f"User: {row['prompt']}\nAssistant: {row['response']}" for row in selected)
    ids = tokenizer.encode(text)
    if len(ids) < 2:
        raise ValueError(f"The {split} corpus split is too short to evaluate.")
    return torch.tensor(ids, dtype=torch.long)


def make_response_examples(rows, split, tokenizer):
    """Encode each conversation independently and mark the assistant answer boundary."""
    if split not in VALID_SPLITS:
        raise ValueError(f"Unknown split: {split}")
    selected = [row for row in rows if row["split"] == split]
    if not selected:
        raise ValueError(f"The {split} response dataset is empty.")
    examples = []
    for row in selected:
        prefix_ids = tokenizer.encode(f"User: {row['prompt']}\\nAssistant:")
        response_ids = tokenizer.encode(" " + row["response"])
        if response_ids:
            examples.append((torch.tensor(prefix_ids + response_ids, dtype=torch.long), len(prefix_ids)))
    if not examples:
        raise ValueError(f"The {split} response dataset has no answer tokens.")
    return examples


def sample_response_batch(examples, block_size, batch_size, device, rng=None):
    """Sample separate conversations and calculate loss on assistant tokens only."""
    if block_size < 2 or batch_size < 1:
        raise ValueError("block_size must be at least 2 and batch_size must be positive.")
    if not examples:
        raise ValueError("At least one encoded response example is required.")
    chooser = rng or random
    input_rows, target_rows = [], []
    for _ in range(batch_size):
        tokens, response_start = chooser.choice(examples)
        if tokens.ndim != 1 or len(tokens) < 2 or not 0 < response_start < len(tokens):
            raise ValueError("Each example must contain prompt context and at least one response token.")
        target_center = chooser.randrange(response_start, len(tokens))
        if len(tokens) <= block_size + 1:
            context_start = 0
        else:
            context_start = min(max(0, target_center - block_size // 2), len(tokens) - block_size - 1)
        stop = min(len(tokens), context_start + block_size + 1)
        x = tokens[context_start:stop - 1].clone()
        y = tokens[context_start + 1:stop].clone()
        first_response_target = max(0, response_start - (context_start + 1))
        if first_response_target:
            y[:first_response_target] = -100
        if y.numel() == 0 or not torch.any(y != -100):
            raise RuntimeError("A sampled window contained no assistant-response targets.")
        x = F.pad(x, (0, block_size - x.numel()), value=0)
        y = F.pad(y, (0, block_size - y.numel()), value=-100)
        input_rows.append(x)
        target_rows.append(y)
    return torch.stack(input_rows).to(device), torch.stack(target_rows).to(device)

class Block(nn.Module):
    def __init__(self, width, heads, dropout):
        super().__init__()
        self.ln1 = nn.LayerNorm(width)
        self.attn = nn.MultiheadAttention(width, heads, dropout=dropout, batch_first=True)
        self.ln2 = nn.LayerNorm(width)
        self.ff = nn.Sequential(
            nn.Linear(width, 4 * width), nn.GELU(), nn.Linear(4 * width, width), nn.Dropout(dropout)
        )
        self.drop = nn.Dropout(dropout)

    def forward(self, x):
        length = x.size(1)
        causal_mask = torch.triu(
            torch.ones(length, length, device=x.device, dtype=torch.bool), diagonal=1
        )
        normalised = self.ln1(x)
        attended, _ = self.attn(
            normalised, normalised, normalised, attn_mask=causal_mask, need_weights=False
        )
        x = x + self.drop(attended)
        return x + self.ff(self.ln2(x))


class SmallLanguageModel(nn.Module):
    def __init__(self, vocab_size, width=64, heads=4, layers=2, block_size=128, dropout=0.1):
        super().__init__()
        if vocab_size < 2 or width < 1 or heads < 1 or width % heads:
            raise ValueError("Model dimensions must be positive and width must be divisible by heads.")
        if layers < 1 or block_size < 2 or not 0 <= dropout < 1:
            raise ValueError("layers and block_size must be positive; dropout must be in [0, 1).")
        self.block_size = block_size
        self.token = nn.Embedding(vocab_size, width)
        self.position = nn.Embedding(block_size, width)
        self.blocks = nn.Sequential(*[Block(width, heads, dropout) for _ in range(layers)])
        self.norm = nn.LayerNorm(width)
        self.head = nn.Linear(width, vocab_size, bias=False)
        self.head.weight = self.token.weight

    def forward(self, idx, targets=None):
        if idx.ndim != 2 or idx.size(1) < 1:
            raise ValueError("Input tokens must have shape [batch, sequence] with a non-empty sequence.")
        if idx.size(1) > self.block_size:
            raise ValueError("Input exceeds configured context length.")
        if targets is not None and targets.shape != idx.shape:
            raise ValueError("Targets must have the same shape as input tokens.")
        positions = torch.arange(idx.size(1), device=idx.device)
        x = self.token(idx) + self.position(positions)[None, :, :]
        logits = self.head(self.norm(self.blocks(x)))
        if targets is not None:
            flat_targets = targets.reshape(-1)
            if not torch.any(flat_targets != -100):
                raise ValueError("At least one non-masked target token is required.")
            loss = F.cross_entropy(logits.reshape(-1, logits.size(-1)), flat_targets, ignore_index=-100)
        else:
            loss = None
        return logits, loss

    @torch.no_grad()
    def generate(
        self, idx, max_new_tokens=160, temperature=0.7, top_k=40,
        top_p=0.9, repetition_penalty=1.12, repetition_window=64
    ):
        if max_new_tokens < 0:
            raise ValueError("max_new_tokens cannot be negative.")
        if temperature <= 0:
            raise ValueError("temperature must be greater than zero.")
        if top_k < 0:
            raise ValueError("top_k cannot be negative.")
        if not 0 < top_p <= 1:
            raise ValueError("top_p must be greater than zero and at most one.")
        if repetition_penalty < 1:
            raise ValueError("repetition_penalty must be at least one.")
        if repetition_window < 1:
            raise ValueError("repetition_window must be positive.")
        if idx.ndim != 2 or idx.size(1) < 1:
            raise ValueError("Generation prompt must contain at least one token.")
        if idx.size(1) > self.block_size:
            raise ValueError(
                f"Prompt uses {idx.size(1)} tokens but this model supports {self.block_size}. "
                "Train a model with a larger --block-size instead of silently truncating the prompt."
            )
        self.eval()
        for _ in range(max_new_tokens):
            context = idx[:, -self.block_size:]
            logits, _ = self(context)
            logits = logits[:, -1, :].clone() / temperature
            if repetition_penalty > 1:
                for batch_index in range(idx.size(0)):
                    recent = torch.unique(idx[batch_index, -repetition_window:])
                    selected = logits[batch_index, recent]
                    logits[batch_index, recent] = torch.where(
                        selected < 0, selected * repetition_penalty, selected / repetition_penalty
                    )
            if top_k and top_k < logits.size(-1):
                threshold = torch.topk(logits, top_k, dim=-1).values[:, -1, None]
                logits = logits.masked_fill(logits < threshold, float("-inf"))
            if top_p < 1:
                sorted_logits, sorted_indices = torch.sort(logits, descending=True, dim=-1)
                sorted_probs = F.softmax(sorted_logits, dim=-1)
                cumulative = torch.cumsum(sorted_probs, dim=-1)
                remove = cumulative - sorted_probs >= top_p
                sorted_logits = sorted_logits.masked_fill(remove, float("-inf"))
                logits = torch.full_like(logits, float("-inf")).scatter(1, sorted_indices, sorted_logits)
            probs = F.softmax(logits, dim=-1)
            next_id = torch.multinomial(probs, num_samples=1)
            idx = torch.cat((idx, next_id), dim=1)
        return idx


def evaluate(model, stream, block_size, device):
    if len(stream) < 2:
        raise ValueError("Evaluation stream must contain at least two tokens.")
    model.eval()
    total_loss, total_tokens = 0.0, 0
    with torch.no_grad():
        for start in range(0, len(stream) - 1, block_size):
            x = stream[start:start + block_size]
            y = stream[start + 1:start + block_size + 1]
            if len(x) != len(y) or len(x) == 0:
                continue
            _, loss = model(x.unsqueeze(0).to(device), y.unsqueeze(0).to(device))
            total_loss += loss.detach().item() * len(x)
            total_tokens += len(x)
    if total_tokens == 0:
        raise ValueError("No tokens were available for evaluation.")
    return total_loss / total_tokens

def evaluate_responses(model, rows, split, tokenizer, block_size, device):
    """Score only assistant-response tokens, never user-prompt tokens."""
    if split not in ("validation", "test"):
        raise ValueError("Response evaluation is restricted to validation and test splits.")
    selected = [row for row in rows if row["split"] == split]
    if not selected:
        raise ValueError(f"The {split} response evaluation split is empty.")

    model.eval()
    total_loss, total_tokens = 0.0, 0
    with torch.no_grad():
        for row in selected:
            prefix = f"User: {row['prompt']}\nAssistant:"
            prefix_ids = tokenizer.encode(prefix)
            response_ids = tokenizer.encode(" " + row["response"])
            if not response_ids:
                continue
            sequence = torch.tensor(prefix_ids + response_ids, dtype=torch.long, device=device)
            first_response_target = len(prefix_ids)
            target_start = first_response_target

            while target_start < len(sequence):
                context_start = max(0, target_start - block_size // 2)
                target_end = min(len(sequence) - 1, context_start + block_size)
                x = sequence[context_start:target_end]
                y = sequence[context_start + 1:target_end + 1]
                if x.numel() == 0:
                    break
                logits, _ = model(x.unsqueeze(0))
                token_losses = F.cross_entropy(
                    logits[0], y, reduction="none"
                )
                first_scored_position = target_start - (context_start + 1)
                scored = token_losses[first_scored_position:]
                total_loss += scored.sum().item()
                total_tokens += scored.numel()
                target_start = target_end + 1

    if total_tokens == 0:
        raise ValueError(f"No assistant-response tokens were available in {split}.")
    return total_loss / total_tokens, total_tokens


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=3000)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--block-size", type=int, default=256)
    parser.add_argument("--vocab-size", type=int, default=512)
    parser.add_argument("--min-token-frequency", type=int, default=2)
    parser.add_argument("--width", type=int, default=64)
    parser.add_argument("--layers", type=int, default=3)
    parser.add_argument("--heads", type=int, default=4)
    parser.add_argument("--dropout", type=float, default=0.1)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--min-learning-rate", type=float, default=3e-5)
    parser.add_argument("--warmup-steps", type=int, default=0, help="0 chooses a short warmup automatically")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--threads", type=int, default=1)
    parser.add_argument("--eval-every", type=int, default=0, help="0 means evaluate about eight times per run")
    args = parser.parse_args()
    if args.steps < 1 or args.batch_size < 1 or args.threads < 1:
        parser.error("steps, batch-size, and threads must be positive")
    if args.eval_every < 0 or args.warmup_steps < 0:
        parser.error("eval-every and warmup-steps cannot be negative")
    if args.learning_rate <= 0 or args.min_learning_rate < 0 or args.min_learning_rate > args.learning_rate:
        parser.error("learning-rate must be positive and min-learning-rate must be between zero and learning-rate")

    torch.set_num_threads(args.threads)
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    rows = load_corpus()
    train_documents = [
        f"User: {row['prompt']}\nAssistant: {row['response']}" for row in rows if row["split"] == "train"
    ]
    tokenizer = BytePairTokenizer.train(
        train_documents, vocab_size=args.vocab_size, min_frequency=args.min_token_frequency
    )
    streams = {split: make_stream(rows, split, tokenizer) for split in VALID_SPLITS}
    if len(streams["train"]) < args.block_size + 2:
        parser.error("Training corpus is too small for the selected context length.")

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = SmallLanguageModel(
        tokenizer.vocab_size, args.width, args.heads, args.layers, args.block_size, args.dropout
    ).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate, weight_decay=0.01)
    train_examples = make_response_examples(rows, "train", tokenizer)
    training_response_tokens = sum(len(tokens) - response_start for tokens, response_start in train_examples)
    eval_every = args.eval_every or max(1, args.steps // 8)
    warmup_steps = args.warmup_steps or max(1, min(100, args.steps // 20))
    warmup_steps = min(warmup_steps, args.steps)
    decay_steps = max(1, args.steps - warmup_steps)
    best_validation_loss = float("inf")
    best_state = None
    best_step = 0

    for step in range(1, args.steps + 1):
        if step <= warmup_steps:
            current_lr = args.learning_rate * step / warmup_steps
        else:
            progress = min(1.0, (step - warmup_steps) / decay_steps)
            current_lr = args.min_learning_rate + 0.5 * (args.learning_rate - args.min_learning_rate) * (
                1 + math.cos(math.pi * progress)
            )
        for group in optimizer.param_groups:
            group["lr"] = current_lr
        model.train()
        x, y = sample_response_batch(
            train_examples, args.block_size, args.batch_size, device, rng=random
        )
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

        if step == 1 or step % eval_every == 0 or step == args.steps:
            validation_loss = evaluate(model, streams["validation"], args.block_size, device)
            response_validation_loss, response_validation_tokens = evaluate_responses(
                model, rows, "validation", tokenizer, args.block_size, device
            )
            print(
                f"step {step:4d}/{args.steps} train_loss={loss.item():.3f} "
                f"validation_loss={validation_loss:.3f} "
                f"assistant_validation_loss={response_validation_loss:.3f} "
                f"assistant_validation_tokens={response_validation_tokens}", flush=True
            )
            if response_validation_loss < best_validation_loss:
                best_validation_loss = response_validation_loss
                best_step = step
                best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}

    if best_state is None:
        raise RuntimeError("Training finished without producing a validation checkpoint.")
    model.load_state_dict(best_state)
    model.to(device)
    test_loss = evaluate(model, streams["test"], args.block_size, device)
    response_test_loss, response_test_tokens = evaluate_responses(
        model, rows, "test", tokenizer, args.block_size, device
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    checkpoint = {
        "format": "isaiah3d-small-byte-bpe-transformer-v3",
        "state_dict": best_state,
        "config": {
            "vocab_size": tokenizer.vocab_size, "width": args.width, "heads": args.heads,
            "layers": args.layers, "block_size": args.block_size, "dropout": args.dropout,
        },
        "tokenizer": tokenizer.to_dict(),
        "validation_loss": evaluate(model, streams["validation"], args.block_size, device),
        "assistant_response_validation_loss": best_validation_loss,
        "assistant_response_test_loss": response_test_loss,
        "assistant_response_test_tokens": response_test_tokens,
        "test_loss": test_loss,
        "training_examples": sum(row["split"] == "train" for row in rows),
        "training_tokens": sum(len(tokens) for tokens, _ in train_examples),
        "training_response_tokens": training_response_tokens,
        "training_loss_objective": "assistant-response-only",
        "training_steps": args.steps,
        "best_step": best_step,
        "parameter_count": sum(parameter.numel() for parameter in model.parameters()),
        "tokenizer_vocab_size": tokenizer.vocab_size,
        "tokenizer_merges": len(tokenizer.merges),
        "seed": args.seed,
        "corpus_sha256": corpus_sha256(),
    }
    torch.save(checkpoint, args.output)
    print(json.dumps({
        "format": checkpoint["format"],
        "device": device,
        "training_examples": checkpoint["training_examples"],
        "training_steps": args.steps,
        "best_step": best_step,
        "parameter_count": sum(parameter.numel() for parameter in model.parameters()),
        "training_tokens": sum(len(tokens) for tokens, _ in train_examples),
        "training_response_tokens": training_response_tokens,
        "training_loss_objective": "assistant-response-only",
        "tokenizer_vocab_size": tokenizer.vocab_size,
        "tokenizer_merges": len(tokenizer.merges),
        "validation_loss": checkpoint["validation_loss"],
        "assistant_response_validation_loss": best_validation_loss,
        "assistant_response_validation_perplexity": math.exp(min(20, best_validation_loss)),
        "assistant_response_test_loss": response_test_loss,
        "assistant_response_test_perplexity": math.exp(min(20, response_test_loss)),
        "assistant_response_test_tokens": response_test_tokens,
        "held_out_test_loss": test_loss,
        "held_out_test_perplexity": math.exp(min(20, test_loss)),
        "corpus_sha256": checkpoint["corpus_sha256"],
        "checkpoint": str(args.output),
    }, indent=2))


if __name__ == "__main__":
    main()
