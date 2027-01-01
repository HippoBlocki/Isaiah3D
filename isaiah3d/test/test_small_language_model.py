import unittest

import torch

from scripts.train_small_language_model import SmallLanguageModel, load_corpus


class SmallLanguageModelTests(unittest.TestCase):
    def test_corpus_has_isolated_train_validation_and_test_splits(self):
        rows = load_corpus()
        counts = {name: sum(row["split"] == name for row in rows) for name in ("train", "validation", "test")}
        self.assertGreaterEqual(counts["train"], 16)
        self.assertGreaterEqual(counts["validation"], 4)
        self.assertGreaterEqual(counts["test"], 4)
        prompts = {name: {" ".join(row["prompt"].casefold().split()) for row in rows if row["split"] == name} for name in counts}
        self.assertEqual(len(set.union(*prompts.values())), sum(map(len, prompts.values())))
        self.assertFalse(prompts["train"] & prompts["validation"])
        self.assertFalse(prompts["train"] & prompts["test"])
        self.assertFalse(prompts["validation"] & prompts["test"])

    def test_output_shape_and_finite_loss(self):
        model = SmallLanguageModel(vocab_size=32, width=32, heads=4, layers=1, block_size=12, dropout=0)
        x = torch.randint(0, 32, (2, 8))
        y = torch.randint(0, 32, (2, 8))
        logits, loss = model(x, y)
        self.assertEqual(tuple(logits.shape), (2, 8, 32))
        self.assertTrue(torch.isfinite(loss).item())

    def test_causal_mask_prevents_future_tokens_changing_past_logits(self):
        torch.manual_seed(4)
        model = SmallLanguageModel(vocab_size=32, width=32, heads=4, layers=1, block_size=12, dropout=0).eval()
        first = torch.tensor([[1, 2, 3, 4, 5, 6]])
        changed_future = torch.tensor([[1, 2, 3, 4, 9, 8]])
        with torch.no_grad():
            logits_a, _ = model(first)
            logits_b, _ = model(changed_future)
        torch.testing.assert_close(logits_a[:, :4], logits_b[:, :4], rtol=1e-5, atol=1e-5)

    def test_context_overflow_is_rejected_instead_of_silently_truncated(self):
        model = SmallLanguageModel(vocab_size=16, width=16, heads=2, layers=1, block_size=8, dropout=0).eval()
        tokens = torch.ones((1, 9), dtype=torch.long)
        with self.assertRaisesRegex(ValueError, "exceeds configured context"):
            model(tokens)
        with self.assertRaisesRegex(ValueError, "supports 8"):
            model.generate(tokens, max_new_tokens=1)

    def test_generation_rejects_invalid_sampling_arguments(self):
        model = SmallLanguageModel(vocab_size=16, width=16, heads=2, layers=1, block_size=8, dropout=0).eval()
        tokens = torch.ones((1, 3), dtype=torch.long)
        with self.assertRaisesRegex(ValueError, "temperature"):
            model.generate(tokens, temperature=0)
        with self.assertRaisesRegex(ValueError, "max_new_tokens"):
            model.generate(tokens, max_new_tokens=-1)


if __name__ == "__main__":
    unittest.main()
