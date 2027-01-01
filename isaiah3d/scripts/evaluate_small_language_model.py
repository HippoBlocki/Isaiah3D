#!/usr/bin/env python3
"""Re-evaluate an Isaiah 3D checkpoint on its isolated validation/test splits."""
import argparse
import json
import math
from pathlib import Path

import torch

try:
    from .byte_pair_tokenizer import BytePairTokenizer
except ImportError:  # Support running this file directly as a CLI script.
    from byte_pair_tokenizer import BytePairTokenizer

from train_small_language_model import SmallLanguageModel, corpus_sha256, evaluate, evaluate_responses, load_corpus, make_stream


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, default=root / "artifacts" / "isaiah3d-small-lm.pt")
    args = parser.parse_args()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    current_hash = corpus_sha256()
    if checkpoint.get("corpus_sha256") != current_hash:
        raise SystemExit(
            "The corpus changed after this checkpoint was trained. Retrain before evaluating "
            "so the validation and test result is reproducible."
        )
    tokenizer = BytePairTokenizer.from_dict(checkpoint["tokenizer"])
    rows = load_corpus()
    streams = {split: make_stream(rows, split, tokenizer) for split in ("validation", "test")}
    model = SmallLanguageModel(**checkpoint["config"]).to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    block_size = checkpoint["config"]["block_size"]
    validation_loss = evaluate(model, streams["validation"], block_size, device)
    test_loss = evaluate(model, streams["test"], block_size, device)
    response_validation_loss, response_validation_tokens = evaluate_responses(
        model, rows, "validation", tokenizer, block_size, device
    )
    response_test_loss, response_test_tokens = evaluate_responses(
        model, rows, "test", tokenizer, block_size, device
    )
    print(json.dumps({
        "format": checkpoint.get("format", "legacy-checkpoint"),
        "training_examples": checkpoint.get("training_examples"),
        "training_steps": checkpoint.get("training_steps"),
        "tokenizer_vocab_size": tokenizer.vocab_size,
        "tokenizer_merges": len(tokenizer.merges),
        "validation_loss": validation_loss,
        "validation_perplexity": math.exp(min(20, validation_loss)),
        "assistant_response_validation_loss": response_validation_loss,
        "assistant_response_validation_perplexity": math.exp(min(20, response_validation_loss)),
        "assistant_response_validation_tokens": response_validation_tokens,
        "held_out_test_loss": test_loss,
        "held_out_test_perplexity": math.exp(min(20, test_loss)),
        "assistant_response_test_loss": response_test_loss,
        "assistant_response_test_perplexity": math.exp(min(20, response_test_loss)),
        "assistant_response_test_tokens": response_test_tokens,
        "corpus_sha256": current_hash,
        "device": device,
    }, indent=2))


if __name__ == "__main__":
    main()
