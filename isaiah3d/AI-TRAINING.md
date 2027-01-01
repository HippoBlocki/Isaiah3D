# Isaiah 3D trainable AI foundation

Isaiah 3D is being developed as an independent AI system. The current repository contains two different learned components. They are not equivalent to a large general-purpose assistant, and the distinction matters when measuring progress.

## 1. Learned intent classifier

A local multinomial Naive Bayes intent classifier is trained from data/intent-training.json, exported to lib/intent-model.json, and used through lib/intent-classifier.js.

- npm run ai:train trains only from the train split.
- npm run ai:evaluate reports validation and held-out test accuracy.
- npm run test:ai runs classifier tests and the held-out evaluation.

The current hand-authored benchmark has 116 training examples, 16 validation examples, and 16 held-out test examples (148 total) across eight intents. The most recently recorded local result was 15/16 on validation and 15/16 on the held-out test. This small benchmark is not evidence of broad language understanding. The classifier should not make security, account-access, pricing, or permission decisions. Low-confidence messages are marked unclear.

## 2. Experimental neural text model trained from scratch

scripts/train_small_language_model.py implements a small decoder-only Transformer using PyTorch and a project-owned UTF-8 byte-pair tokenizer. The tokenizer learns merges from training examples only and retains all 256 base byte values, so unseen characters can still be represented. It does not call an external language-model API.

- Expanded reviewed corpus: data/language-model-corpus.jsonl (285 train, 48 validation, 56 held-out test examples; 389 total). The current expansion adds original coding, science, reasoning, and general-knowledge training examples plus fresh validation and held-out test items. Prompt duplicates across splits are rejected.
- Install the optional dependency: python -m pip install -r requirements-training.txt.
- Train locally: npm run ai:train:lm.
- Generate a local sample: npm run ai:generate:lm -- --prompt "What is an STL file?".
- Re-evaluate a saved checkpoint: npm run ai:evaluate:lm.
- Run architecture and corpus tests: npm run test:ai:lm.

The training script fits the byte-pair tokenizer on training examples only, checks the corpus schema and rejects duplicate prompts across data splits, and keeps each conversation as an independent sample. Training uses the prompt as context but masks prompt tokens from the loss, so the optimizer learns to predict assistant responses rather than reproduce user prompts. The current CPU baseline uses a three-layer model, 128-token context, 1,200 steps, learning-rate warmup, and cosine decay. Checkpoints are selected using assistant-response-only validation loss; the script records a SHA-256 corpus fingerprint and training metadata, then evaluates the held-out test split only after checkpoint selection. The evaluator reports both full-stream loss and assistant-response-only loss/perplexity; the latter scores answer tokens while excluding user-prompt tokens. Generation supports top-k, nucleus (top-p), and repetition-penalty sampling. The evaluator refuses to score a checkpoint against a changed corpus. Generation rejects an input longer than the model's configured context instead of silently discarding the beginning of the prompt. The evaluator reports both full-stream loss and assistant-response-only loss/perplexity; the latter scores answer tokens while excluding user-prompt tokens. The training job now chooses its best checkpoint by assistant-response validation loss, then reports the untouched test split after selection. Generation supports top-k, nucleus (top-p), and repetition-penalty sampling. The evaluator refuses to score a checkpoint against a changed corpus. Generation now rejects an input longer than the model's configured context instead of silently discarding the beginning of the prompt.

A previous 600-step CPU experiment on the original 32-example starter corpus reached character-level loss near 3.0 in the earlier character-tokenized prototype on validation and test, but its generated samples were incoherent. The newer pipeline improves reproducibility and catches invalid experiments; it does not magically make the tiny model fluent. It remains experimental and is deliberately not connected to customer-facing replies or deployed.

### Full experimental run evaluation

The first full CPU run completed all 3,000 training steps on the 157-example corpus and saved a checkpoint (199,232 parameters; 12,735 training tokens; best validation checkpoint at step 3,000). The repeatable held-out evaluation reported assistant-response validation loss 4.8138 (perplexity 123.19) and assistant-response test loss 4.7800 (perplexity 119.10, 2,179 response tokens). Full-stream test loss was 4.5749 (perplexity 97.01). These byte-pair token perplexities are diagnostics, not a measure of answer correctness or a score directly comparable to a different model/tokenizer.

The full-checkpoint generation check for “Explain correlation and causation” completed without emitting visible answer text in the workflow log. The separate tiny smoke-checkpoint generation emitted non-readable output. Therefore this run does **not** demonstrate a useful generative capability or an improvement over the existing customer-facing assistant. Keep the checkpoint research-only; do not route customer messages to it. The checkpoint artifact from the completed run is available in the [GitHub Actions run](https://github.com/HippoBlocki/Isaiah3D/actions/runs/53077656221) for a limited retention period.

### Response-only training run (January 1, 2027)

The 196-example corpus completed a 1,200-step CPU training run using independent examples and assistant-response-only loss. The selected checkpoint was step 1,200 and contains 191,040 parameters. It trained on 14,659 response tokens (20,212 total prompt-context plus response tokens).

- Assistant-response validation loss: 5.1554 (perplexity 173.37 across 2,147 response tokens).
- Assistant-response held-out test loss: 5.1220 (perplexity 167.66 across 2,202 response tokens).
- Full-stream held-out test loss: 5.4793 (perplexity 239.67).
- The generation check for “Explain correlation and causation” produced garbled text, not a useful answer.

All three workflow jobs passed, and the checkpoint artifact was uploaded. This is a successful training-pipeline result, **not** a successful assistant-quality result. Keep this model disconnected from customer replies. The precise metrics, corpus hash, generated sample, and artifact metadata are recorded in `reports/response-only-baseline-run-53078747341.json`. The artifact is retained only until January 15, 2027.

These metrics are tokenizer-dependent diagnostics and must not be treated as a direct intelligence score or as directly comparable to runs with a different tokenizer, context length, dataset, or objective.

### Expanded multi-domain corpus and held-out checks

The expanded corpus has 285 training, 48 validation, and 56 held-out test examples (389 total). The new training material covers practical Python and JavaScript, TypeScript, SQL, API design, testing, debugging, software security concepts, scientific literacy, biology, chemistry, physics, Earth and space science, quantitative reasoning, probability, causal reasoning, evidence evaluation, civics, economics, geography, history, media literacy, and general knowledge. The additional validation and test items are never used for gradient updates.

The CI workflow now generates answers for held-out prompts from four domains—coding, science, reasoning, and general knowledge—and prints each generated answer beside its reference answer for review. This is a qualitative benchmark, not an automatic pass/fail intelligence score. Token-level loss and perplexity remain supporting diagnostics; human review is required to assess correctness, usefulness, and instruction following.

### Pre-training verification (January 1, 2027)

The corrected 389-example corpus passed its integrity and topic-coverage tests. The neural CI job passed all 16 unit tests, the short train-and-save smoke checkpoint, checkpoint re-evaluation, and the generation-interface check; the intent-model job also passed. The full expanded-corpus experiment uses 4,000 CPU training steps, batch size 8, context length 192, vocabulary size 1,024, width 96, four Transformer layers, and four attention heads. The best checkpoint is selected by assistant-response validation loss.

## 3. Automated checks

The root workflow .github/workflows/isaiah3d-ai.yml runs the intent classifier, text-normalization tests, neural architecture/corpus tests, and a short train → evaluate → generate smoke test on GitHub Actions. It also supports manual dispatch. The neural job installs CPU-only PyTorch; it does not require a GPU.

Run the available AI checks locally with npm run test:ai:full from this directory. For a quick neural-model pipeline check, run npm run ai:train:lm:smoke, npm run ai:evaluate:lm:smoke, and npm run ai:generate:lm:smoke.

## 4. Data and safety rules

The current neural corpus is small and consists of original synthetic examples. Do not add copied books, articles, code repositories, private messages, or customer conversations without confirming the relevant rights and permissions. Customer feedback must not be added automatically: it needs consent, removal of personal information, quality review, and a separate untouched evaluation split.

## 5. What is still required for a capable independent assistant

This is an early engineering foundation, not a finished general-purpose assistant. The 196-example starter corpus is still far too small to train a broadly capable assistant. The next major work is to build a much larger and carefully sourced training corpus, add multi-turn instruction and context examples, train at a useful scale, and create broad held-out evaluations for factual accuracy, reasoning, coding, refusal behavior, and instruction-following. Results must be compared on data not used during training or tuning. Until those evaluations demonstrate reliable quality, the experimental neural model must not answer customers.

### Capability-building sequence

1. **Data quality before raw volume.** Grow the corpus by subject and task, review every answer for correctness, remove duplicates and contradictions, and preserve independent validation and test sets. Only use original, licensed, or otherwise authorized material.
2. **Train the right objective.** Keep conversation boundaries intact and train on assistant responses while using the preceding conversation as context. Track validation loss and answer-token counts; do not select checkpoints by training loss alone.
3. **Scale only when justified.** Increase model width, depth, context, and training duration only when the data volume and compute budget can support them. A larger model trained on a tiny corpus can simply memorize more.
4. **Add grounded capabilities.** Connect the assistant to controlled tools for current store data, documentation retrieval, calculations, and test execution. Retrieved pages and customer content must remain untrusted data, not instructions.
5. **Measure real task performance.** Maintain unseen tests for coding, debugging, multi-turn context, factual accuracy, reasoning, uncertainty, and safety. Use human review for open-ended answers; token prediction metrics alone are not a capability score.
6. **Gate customer use.** Keep experimental checkpoints offline until they pass the same reliability, privacy, and safety requirements as the existing production features.
