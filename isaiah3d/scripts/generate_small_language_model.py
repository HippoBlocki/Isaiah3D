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
    parser.add_argument("--tokens", type=int, default=220)
    parser.add_argument("--temperature", type=float, default=0.75)
    args = parser.parse_args()
    if args.tokens < 0:
        parser.error("tokens cannot be negative")
    if args.temperature <= 0:
        parser.error("temperature must be greater than zero")

    device = "cuda" if torch.cuda.is_available() else "cpu"
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model = SmallLanguageModel(**checkpoint["config"]).to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    tokenizer = BytePairTokenizer.from_dict(checkpoint["tokenizer"])
    prefix = "User: " + args.prompt + "\nAssistant:"
    ids = torch.tensor([tokenizer.encode(prefix)], dtype=torch.long, device=device)
    output = model.generate(ids, args.tokens, temperature=args.temperature)[0].tolist()
    print(tokenizer.decode(output[len(ids[0]):]).split("\n\n")[0].strip())


if __name__ == "__main__":
    main()
