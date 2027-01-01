import unittest

import torch

from scripts.byte_pair_tokenizer import BytePairTokenizer
from scripts.train_small_language_model import (
    SmallLanguageModel, evaluate_responses, load_corpus, sample_response_batch,
)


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

    def test_expanded_corpus_covers_all_four_knowledge_splits(self):
        rows = load_corpus()
        counts = {name: sum(row["split"] == name for row in rows) for name in ("train", "validation", "test")}
        self.assertGreaterEqual(counts["train"], 280)
        self.assertGreaterEqual(counts["validation"], 48)
        self.assertGreaterEqual(counts["test"], 56)
        prompts = {row["prompt"] for row in rows if row["split"] == "train"}
        self.assertIn("What causes ocean tides?", prompts)
        self.assertIn("What is a cooperative business?", prompts)
        self.assertTrue(any("How can I count how many times each word appears" in prompt for prompt in prompts))
        self.assertTrue(any("confounding variable" in prompt.lower() for prompt in prompts))

    def test_expanded_validation_and_test_sets_have_distinct_prompts(self):
        rows = load_corpus()
        validation = {" ".join(row["prompt"].casefold().split()) for row in rows if row["split"] == "validation"}
        test = {" ".join(row["prompt"].casefold().split()) for row in rows if row["split"] == "test"}
        self.assertEqual(len(validation), 48)
        self.assertEqual(len(test), 56)
        self.assertFalse(validation & test)

    def test_training_corpus_contains_multi_turn_context_examples(self):
        rows = load_corpus()
        multi_turn = [
            row for row in rows
            if row["split"] == "train" and row["prompt"].count("\nUser:") >= 2
        ]
        self.assertGreaterEqual(len(multi_turn), 8)

    def test_byte_pair_tokenizer_round_trips_unicode_and_compresses_repetition(self):
        texts = ["Assistant: hello there", "Assistant: hello again", "Assistant: hello there"]
        tokenizer = BytePairTokenizer.train(texts, vocab_size=300, min_frequency=2)
        for text in texts:
            self.assertEqual(tokenizer.decode(tokenizer.encode(text)), text)
        self.assertLess(
            len(tokenizer.encode("Assistant: hello there")),
            len("Assistant: hello there".encode("utf-8")),
        )

    def test_byte_pair_tokenizer_serialization_is_stable(self):
        tokenizer = BytePairTokenizer.train(
            ["dragon holding a sword", "dragon holding a wand"], vocab_size=300
        )
        restored = BytePairTokenizer.from_dict(tokenizer.to_dict())
        sample = "dragon 🐉 holding a sword"
        self.assertEqual(restored.encode(sample), tokenizer.encode(sample))
        self.assertEqual(restored.decode(restored.encode(sample)), sample)

    def test_response_evaluation_scores_only_assistant_tokens_and_handles_long_context(self):
        rows = [
            {
                "split": "test",
                "prompt": "Please explain this carefully. " * 20,
                "response": "A response contains the answer, not the user's prompt.",
            },
            {
                "split": "test",
                "prompt": "What is a database?",
                "response": "A database stores organized information.",
            },
        ]
        training_text = [
            f"User: {row['prompt']}\\nAssistant: {row['response']}" for row in rows
        ]
        tokenizer = BytePairTokenizer.train(training_text, vocab_size=320, min_frequency=2)
        model = SmallLanguageModel(
            vocab_size=tokenizer.vocab_size, width=16, heads=2, layers=1,
            block_size=16, dropout=0
        ).eval()
        loss, token_count = evaluate_responses(
            model, rows, "test", tokenizer, block_size=16, device="cpu"
        )
        self.assertTrue(torch.isfinite(torch.tensor(loss)).item())
        self.assertGreater(token_count, 0)
        self.assertEqual(model.training, False)

    def test_response_evaluation_rejects_training_split(self):
        tokenizer = BytePairTokenizer.train(["a response"], vocab_size=300)
        with self.assertRaisesRegex(ValueError, "restricted to validation and test"):
            evaluate_responses(
                SmallLanguageModel(vocab_size=tokenizer.vocab_size, width=8, heads=2, layers=1, block_size=8),
                [{"split": "train", "prompt": "question", "response": "answer"}],
                "train", tokenizer, block_size=8, device="cpu"
            )

    def test_training_batch_masks_prompt_tokens_and_keeps_response_targets(self):
        examples = [(torch.tensor([11, 12, 13, 14, 15, 16]), 3)]
        x, y = sample_response_batch(examples, 8, 1, "cpu", rng=__import__("random").Random(2))
        self.assertEqual(tuple(x.shape), (1, 8))
        self.assertEqual(tuple(y.shape), (1, 8))
        valid_targets = y[y != -100].tolist()
        self.assertTrue(valid_targets)
        self.assertTrue(set(valid_targets).issubset({14, 15, 16}))
        self.assertTrue(torch.all(y[0, :2] == -100).item())

    def test_training_windows_never_join_separate_conversations(self):
        examples = [
            (torch.tensor([11, 12, 13, 14, 15]), 2),
            (torch.tensor([31, 32, 33, 34, 35]), 2),
        ]
        rng = __import__("random").Random(7)
        for _ in range(20):
            x, y = sample_response_batch(examples, 4, 1, "cpu", rng=rng)
            values = set(x[0].tolist()) - {0}
            self.assertTrue(
                values.issubset({11, 12, 13, 14, 15})
                or values.issubset({31, 32, 33, 34, 35})
            )
            self.assertTrue(torch.any(y != -100).item())

    def test_model_loss_ignores_masked_prompt_targets(self):
        torch.manual_seed(12)
        model = SmallLanguageModel(vocab_size=32, width=16, heads=2, layers=1, block_size=8, dropout=0)
        x = torch.tensor([[1, 2, 3, 4]])
        targets = torch.tensor([[-100, -100, 5, 6]])
        _, loss = model(x, targets)
        self.assertTrue(torch.isfinite(loss).item())
        with self.assertRaisesRegex(ValueError, "non-masked target"):
            model(x, torch.full_like(targets, -100))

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
        with self.assertRaisesRegex(ValueError, "top_k"):
            model.generate(tokens, top_k=-1)
        with self.assertRaisesRegex(ValueError, "top_p"):
            model.generate(tokens, top_p=0)
        with self.assertRaisesRegex(ValueError, "repetition_penalty"):
            model.generate(tokens, repetition_penalty=0.5)

    def test_generation_with_sampling_controls_returns_valid_tokens(self):
        torch.manual_seed(9)
        model = SmallLanguageModel(vocab_size=24, width=16, heads=2, layers=1, block_size=8, dropout=0).eval()
        tokens = torch.tensor([[1, 2, 3]])
        output = model.generate(tokens, max_new_tokens=5, top_k=4, top_p=0.9, repetition_penalty=1.1)
        self.assertEqual(tuple(output.shape), (1, 8))
        self.assertTrue(torch.all((output >= 0) & (output < 24)).item())


if __name__ == "__main__":
    unittest.main()
