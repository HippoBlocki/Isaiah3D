#!/usr/bin/env python3
import argparse, torch
from pathlib import Path
from train_small_language_model import SmallLanguageModel

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--checkpoint",type=Path,default=Path(__file__).resolve().parents[1]/"artifacts"/"isaiah3d-small-lm.pt")
    p.add_argument("--prompt",required=True)
    p.add_argument("--tokens",type=int,default=220)
    args=p.parse_args()
    device="cuda" if torch.cuda.is_available() else "cpu"
    saved=torch.load(args.checkpoint,map_location=device,weights_only=False)
    model=SmallLanguageModel(**saved["config"]).to(device)
    model.load_state_dict(saved["state_dict"]); model.eval()
    vocab=saved["vocab"]; stoi={ch:i for i,ch in enumerate(vocab)}
    prefix="User: "+args.prompt+"\nAssistant:"
    ids=torch.tensor([[stoi.get(ch,stoi["<unk>"]) for ch in prefix]],dtype=torch.long,device=device)
    output=model.generate(ids,args.tokens,temperature=0.75)[0].tolist()
    print("".join(vocab[i] for i in output[len(ids[0]):]).split("\n\n")[0].strip())
if __name__=="__main__": main()
