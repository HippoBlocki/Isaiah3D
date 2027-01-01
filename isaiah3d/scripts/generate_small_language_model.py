#!/usr/bin/env python3
"""Generate a local sample from an Isaiah 3D experimental checkpoint."""
import argparse
from pathlib import Path

import torch

try:
    from .byte_pair_tokenizer import BytePairTokenizer
except ImportError:  # Support running this file directly as a CLI script.
    from byte_pair_tokenizer import BytePairTokenizer

from train_small_language_model import SmallLanguageModel


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--checkpoint",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "artifacts" / "isaiah3d-small-lm.pt",
    )
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--tokens", type=int, default=160)
    parser.add_argument("--temperature", type=float, default=0.7)
    parser.add_argument("--top-k", type=int, default=40)
    parser.add_argument("--top-p", type=float, default=0.9)
    parser.add_argument("--repetition-penalty", type=float, default=1.12)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.tokens < 0:
        parser.error("tokens cannot be negative")
    if args.temperature <= 0:
        parser.error("temperature must be greater than zero")
    if args.top_k < 0 or not 0 < args.top_p <= 1 or args.repetition_penalty < 1:
        parser.error("top-k must be non-negative, top-p must be in (0, 1], and repetition penalty must be at least 1")

    torch.manual_seed(args.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model = SmallLanguageModel(**checkpoint["config"]).to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    tokenizer = BytePairTokenizer.from_dict(checkpoint["tokenizer"])
    prefix = "User: " + args.prompt + "\nAssistant:"
    ids = torch.tensor([tokenizer.encode(prefix)], dtype=torch.long, device=device)
    output = model.generate(
        ids, args.tokens, temperature=args.temperature, top_k=args.top_k,
        top_p=args.top_p, repetition_penalty=args.repetition_penalty
    )[0].tolist()
    generated = tokenizer.decode(output[len(ids[0]):])
    generated = generated.split("\nUser:", 1)[0].split("\n\n", 1)[0].strip()
    print(generated)


if __name__ == "__main__":
    main()
