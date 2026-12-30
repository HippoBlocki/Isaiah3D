#!/usr/bin/env python3
"""Evaluate a saved Isaiah 3D language-model checkpoint on validation and held-out test data."""
import argparse, json, math
from pathlib import Path
import torch
from train_small_language_model import SmallLanguageModel, load_corpus, make_stream, evaluate

def main():
    root=Path(__file__).resolve().parents[1]
    parser=argparse.ArgumentParser()
    parser.add_argument("--checkpoint",type=Path,default=root/"artifacts"/"isaiah3d-small-lm.pt")
    args=parser.parse_args()
    device="cuda" if torch.cuda.is_available() else "cpu"
    saved=torch.load(args.checkpoint,map_location=device,weights_only=False)
    vocab=saved["vocab"]
    stoi={ch:i for i,ch in enumerate(vocab)}
    rows=load_corpus()
    streams={split:make_stream(rows,split,stoi) for split in ("validation","test")}
    model=SmallLanguageModel(**saved["config"]).to(device)
    model.load_state_dict(saved["state_dict"])
    model.eval()
    block=saved["config"]["block_size"]
    val=evaluate(model,streams["validation"],block,device)
    test=evaluate(model,streams["test"],block,device)
    print(json.dumps({
      "training_examples":saved.get("training_examples"),
      "validation_loss":val,
      "validation_perplexity":math.exp(min(20,val)),
      "held_out_test_loss":test,
      "held_out_test_perplexity":math.exp(min(20,test)),
      "device":device
    },indent=2))
if __name__=="__main__": main()
