import unittest
import torch
from scripts.train_small_language_model import SmallLanguageModel

class SmallLanguageModelTests(unittest.TestCase):
    def test_output_shape_and_loss(self):
        model=SmallLanguageModel(vocab_size=32,width=32,heads=4,layers=1,block_size=12,dropout=0)
        x=torch.randint(0,32,(2,8)); y=torch.randint(0,32,(2,8))
        logits,loss=model(x,y)
        self.assertEqual(tuple(logits.shape),(2,8,32))
        self.assertTrue(torch.isfinite(loss).item())
    def test_causal_mask_prevents_future_tokens_changing_past_logits(self):
        torch.manual_seed(4)
        model=SmallLanguageModel(vocab_size=32,width=32,heads=4,layers=1,block_size=12,dropout=0).eval()
        a=torch.tensor([[1,2,3,4,5,6]])
        b=torch.tensor([[1,2,3,4,9,8]])
        with torch.no_grad():
            la,_=model(a); lb,_=model(b)
        torch.testing.assert_close(la[:,:4],lb[:,:4],rtol=1e-5,atol=1e-5)
if __name__=="__main__": unittest.main()
