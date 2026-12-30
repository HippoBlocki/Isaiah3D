#!/usr/bin/env python3
"""Train a tiny decoder-only character language model from Isaiah 3D's own corpus.

This is an educational research-scale model, not a production-grade assistant.
It trains from scratch and requires PyTorch. The corpus is intentionally original.
"""
import argparse, json, math, random
from pathlib import Path
import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "language-model-corpus.jsonl"
DEFAULT_OUT = ROOT / "artifacts" / "isaiah3d-small-lm.pt"

def load_corpus(path=DATA):
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    allowed = {"train", "validation", "test"}
    if any(row.get("split") not in allowed for row in rows):
        raise ValueError("Every corpus row must have train, validation, or test split.")
    if not all(row.get("prompt") and row.get("response") for row in rows):
        raise ValueError("Every row needs a prompt and response.")
    return rows

def make_stream(rows, split, stoi):
    text = "\n\n".join(f"User: {r['prompt']}\nAssistant: {r['response']}" for r in rows if r["split"] == split)
    ids = [stoi.get(ch, stoi["<unk>"]) for ch in text]
    return torch.tensor(ids, dtype=torch.long)

class Block(nn.Module):
    def __init__(self, width, heads, dropout):
        super().__init__()
        self.ln1 = nn.LayerNorm(width)
        self.attn = nn.MultiheadAttention(width, heads, dropout=dropout, batch_first=True)
        self.ln2 = nn.LayerNorm(width)
        self.ff = nn.Sequential(nn.Linear(width, 4 * width), nn.GELU(), nn.Linear(4 * width, width), nn.Dropout(dropout))
        self.drop = nn.Dropout(dropout)
    def forward(self, x):
        n = x.size(1)
        mask = torch.triu(torch.ones(n, n, device=x.device, dtype=torch.bool), diagonal=1)
        y, _ = self.attn(self.ln1(x), self.ln1(x), self.ln1(x), attn_mask=mask, need_weights=False)
        x = x + self.drop(y)
        return x + self.ff(self.ln2(x))

class SmallLanguageModel(nn.Module):
    def __init__(self, vocab_size, width=64, heads=4, layers=2, block_size=128, dropout=0.1):
        super().__init__()
        self.block_size = block_size
        self.token = nn.Embedding(vocab_size, width)
        self.position = nn.Embedding(block_size, width)
        self.blocks = nn.Sequential(*[Block(width, heads, dropout) for _ in range(layers)])
        self.norm = nn.LayerNorm(width)
        self.head = nn.Linear(width, vocab_size, bias=False)
        self.head.weight = self.token.weight
    def forward(self, idx, targets=None):
        _, length = idx.shape
        if length > self.block_size:
            raise ValueError("Input exceeds configured context length.")
        positions = torch.arange(length, device=idx.device)
        x = self.token(idx) + self.position(positions)[None, :, :]
        logits = self.head(self.norm(self.blocks(x)))
        loss = F.cross_entropy(logits.reshape(-1, logits.size(-1)), targets.reshape(-1)) if targets is not None else None
        return logits, loss
    @torch.no_grad()
    def generate(self, idx, max_new_tokens=180, temperature=0.8):
        self.eval()
        for _ in range(max_new_tokens):
            context = idx[:, -self.block_size:]
            logits, _ = self(context)
            logits = logits[:, -1, :] / max(temperature, 0.05)
            probs = F.softmax(logits, dim=-1)
            next_id = torch.multinomial(probs, num_samples=1)
            idx = torch.cat((idx, next_id), dim=1)
        return idx

def evaluate(model, stream, block_size, device):
    model.eval()
    losses, weights = 0.0, 0
    with torch.no_grad():
        for start in range(0, max(1, len(stream) - 1), block_size):
            x = stream[start:start + block_size]
            y = stream[start + 1:start + block_size + 1]
            if len(x) != len(y) or len(x) < 2:
                continue
            _, loss = model(x.unsqueeze(0).to(device), y.unsqueeze(0).to(device))
            losses += loss.detach().item() * len(x)
            weights += len(x)
    return losses / max(1, weights)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--steps", type=int, default=600)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--block-size", type=int, default=64)
    parser.add_argument("--width", type=int, default=32)
    parser.add_argument("--layers", type=int, default=1)
    parser.add_argument("--heads", type=int, default=4)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--threads", type=int, default=1)
    args = parser.parse_args()
    torch.set_num_threads(max(1, args.threads))
    random.seed(args.seed); torch.manual_seed(args.seed)
    rows = load_corpus()
    train_text = "\n\n".join(f"User: {r['prompt']}\nAssistant: {r['response']}" for r in rows if r["split"] == "train")
    vocab = ["<unk>"] + sorted(set(train_text))
    stoi = {ch: i for i, ch in enumerate(vocab)}
    streams = {split: make_stream(rows, split, stoi) for split in ("train", "validation", "test")}
    if len(streams["train"]) < args.block_size + 2:
        raise ValueError("Training corpus is too small for the selected context length.")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = SmallLanguageModel(len(vocab), args.width, args.heads, args.layers, args.block_size).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=0.01)
    train = streams["train"]
    for step in range(1, args.steps + 1):
        model.train()
        starts = torch.randint(0, len(train) - args.block_size - 1, (args.batch_size,))
        x = torch.stack([train[s:s + args.block_size] for s in starts]).to(device)
        y = torch.stack([train[s + 1:s + args.block_size + 1] for s in starts]).to(device)
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True); loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        if step == 1 or step % max(1, args.steps // 8) == 0:
            val_loss = evaluate(model, streams["validation"], args.block_size, device)
            print(f"step {step:4d}/{args.steps} train_loss={loss.item():.3f} validation_loss={val_loss:.3f}")
    val_loss = evaluate(model, streams["validation"], args.block_size, device)
    test_loss = evaluate(model, streams["test"], args.block_size, device)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "config": {"vocab_size": len(vocab), "width": args.width, "heads": args.heads, "layers": args.layers, "block_size": args.block_size}, "vocab": vocab, "validation_loss": val_loss, "test_loss": test_loss, "training_examples": sum(r["split"] == "train" for r in rows)}, args.output)
    print(json.dumps({"device": device, "training_examples": sum(r["split"] == "train" for r in rows), "validation_loss": val_loss, "validation_perplexity": math.exp(min(20, val_loss)), "held_out_test_loss": test_loss, "held_out_test_perplexity": math.exp(min(20, test_loss)), "checkpoint": str(args.output)}, indent=2))

if __name__ == "__main__":
    main()
