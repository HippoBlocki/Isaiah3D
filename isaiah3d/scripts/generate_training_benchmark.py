#!/usr/bin/env python3
"""Generate reviewable answers for held-out coding, science, reasoning, and general prompts."""
import argparse
import json
from pathlib import Path

import torch

try:
    from .byte_pair_tokenizer import BytePairTokenizer
    from .train_small_language_model import SmallLanguageModel, load_corpus
except ImportError:
    from byte_pair_tokenizer import BytePairTokenizer
    from train_small_language_model import SmallLanguageModel, load_corpus


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, default=root / "artifacts" / "isaiah3d-small-lm.pt")
    parser.add_argument("--samples-per-domain", type=int, default=2)
    parser.add_argument("--tokens", type=int, default=72)
    parser.add_argument("--seed", type=int, default=2027)
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()
    if not 1 <= args.samples_per_domain <= 8:
        parser.error("samples-per-domain must be between 1 and 8")
    if not 1 <= args.tokens <= 256:
        parser.error("tokens must be between 1 and 256")

    torch.manual_seed(args.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    tokenizer = BytePairTokenizer.from_dict(checkpoint["tokenizer"])
    model = SmallLanguageModel(**checkpoint["config"]).to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    test_rows = [row for row in load_corpus() if row["split"] == "test"]
    if len(test_rows) < 32:
        raise SystemExit("The held-out set needs at least 32 topic-diverse examples.")
    # The final 32 held-out entries are reserved as a fixed, unseen, four-domain review slice:
    # 8 coding, 8 science, 8 reasoning, and 8 general-knowledge prompts.
    review_rows = test_rows[-32:]
    domains = ("coding", "science", "reasoning", "general_knowledge")
    results = []
    with torch.no_grad():
        for domain_index, domain in enumerate(domains):
            group = review_rows[domain_index * 8:(domain_index + 1) * 8]
            positions = [min(7, int((i + 0.5) * 8 / args.samples_per_domain)) for i in range(args.samples_per_domain)]
            for position in positions:
                row = group[position]
                prefix = f"User: {row['prompt']}\nAssistant:"
                input_ids = tokenizer.encode(prefix)
                if len(input_ids) > model.block_size:
                    raise SystemExit(f"Held-out prompt exceeds context window: {row['prompt']}")
                ids = torch.tensor([input_ids], dtype=torch.long, device=device)
                generated = model.generate(
                    ids, max_new_tokens=args.tokens, temperature=0.7, top_k=40,
                    top_p=0.9, repetition_penalty=1.12, repetition_window=64
                )[0].tolist()
                answer = tokenizer.decode(generated[len(input_ids):])
                answer = answer.split("\nUser:", 1)[0].split("\n\n", 1)[0].strip()
                results.append({
                    "domain": domain,
                    "prompt": row["prompt"],
                    "reference_answer": row["response"],
                    "generated_answer": answer,
                })

    report = {
        "checkpoint": str(args.checkpoint),
        "training_steps": checkpoint.get("training_steps"),
        "parameter_count": checkpoint.get("parameter_count"),
        "corpus_sha256": checkpoint.get("corpus_sha256"),
        "held_out_samples": len(results),
        "review_note": "Compare each generated answer with its held-out reference; fluent text alone is not evidence of factual correctness.",
        "samples": results,
    }
    serialized = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(serialized + "\\n", encoding="utf-8")
    print(serialized)


if __name__ == "__main__":
    main()
