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

- Reviewed starter corpus: data/language-model-corpus.jsonl (109 train, 24 validation, 24 held-out test examples (157 total) in the expanded starter corpus, including multi-turn dialogue prompts).
- Install the optional dependency: python -m pip install -r requirements-training.txt.
- Train locally: npm run ai:train:lm.
- Generate a local sample: npm run ai:generate:lm -- --prompt "What is an STL file?".
- Re-evaluate a saved checkpoint: npm run ai:evaluate:lm.
- Run architecture and corpus tests: npm run test:ai:lm.

The training script fits the byte-pair tokenizer on training examples only, checks the corpus schema and rejects duplicate prompts across data splits, uses a larger three-layer model with a 256-token context by default, applies learning-rate warmup and cosine decay, selects checkpoints using assistant-response-only validation loss, records a SHA-256 corpus fingerprint and training metadata, and evaluates the held-out test split only after selecting the validation checkpoint. The evaluator reports both full-stream loss and assistant-response-only loss/perplexity; the latter scores answer tokens while excluding user-prompt tokens. The training job now chooses its best checkpoint by assistant-response validation loss, then reports the untouched test split after selection. Generation supports top-k, nucleus (top-p), and repetition-penalty sampling. The evaluator refuses to score a checkpoint against a changed corpus. Generation now rejects an input longer than the model's configured context instead of silently discarding the beginning of the prompt.

A previous 600-step CPU experiment on the original 32-example starter corpus reached character-level loss near 3.0 in the earlier character-tokenized prototype on validation and test, but its generated samples were incoherent. The newer pipeline improves reproducibility and catches invalid experiments; it does not magically make the tiny model fluent. It remains experimental and is deliberately not connected to customer-facing replies or deployed.

### Full experimental run evaluation

The first full CPU run completed all 3,000 training steps on the 157-example corpus and saved a checkpoint (199,232 parameters; 12,735 training tokens; best validation checkpoint at step 3,000). The repeatable held-out evaluation reported assistant-response validation loss 4.8138 (perplexity 123.19) and assistant-response test loss 4.7800 (perplexity 119.10, 2,179 response tokens). Full-stream test loss was 4.5749 (perplexity 97.01). These byte-pair token perplexities are diagnostics, not a measure of answer correctness or a score directly comparable to a different model/tokenizer.

The full-checkpoint generation check for “Explain correlation and causation” completed without emitting visible answer text in the workflow log. The separate tiny smoke-checkpoint generation emitted non-readable output. Therefore this run does **not** demonstrate a useful generative capability or an improvement over the existing customer-facing assistant. Keep the checkpoint research-only; do not route customer messages to it. The checkpoint artifact from the completed run is available in the [GitHub Actions run](https://github.com/HippoBlocki/Isaiah3D/actions/runs/53077656221) for a limited retention period.

## 3. Automated checks

The root workflow .github/workflows/isaiah3d-ai.yml runs the intent classifier, text-normalization tests, neural architecture/corpus tests, and a short train → evaluate → generate smoke test on GitHub Actions. It also supports manual dispatch. The neural job installs CPU-only PyTorch; it does not require a GPU.

Run the available AI checks locally with npm run test:ai:full from this directory. For a quick neural-model pipeline check, run npm run ai:train:lm:smoke, npm run ai:evaluate:lm:smoke, and npm run ai:generate:lm:smoke.

## 4. Data and safety rules

The current neural corpus is small and consists of original synthetic examples. Do not add copied books, articles, code repositories, private messages, or customer conversations without confirming the relevant rights and permissions. Customer feedback must not be added automatically: it needs consent, removal of personal information, quality review, and a separate untouched evaluation split.

## 5. What is still required for a capable independent assistant

This is an early engineering foundation, not a finished general-purpose assistant. The 157-example starter corpus is still far too small to train a broadly capable assistant. The next major work is to build a much larger and carefully sourced training corpus, add multi-turn instruction and context examples, train at a useful scale, and create broad held-out evaluations for factual accuracy, reasoning, coding, refusal behavior, and instruction-following. Results must be compared on data not used during training or tuning. Until those evaluations demonstrate reliable quality, the experimental neural model must not answer customers.


## X10 knowledge sources and learning from mistakes

X10's customer assistant and Model Creator use several complementary knowledge sources. Do not treat the small experimental Transformer as the only source of knowledge.

- **Live product knowledge:** the assistant reads the current catalog and product records for model names, descriptions, available colors, stock, materials, sizes, and prices. Keep these facts in the product database; do not duplicate changing inventory facts in a static language-model corpus.
- **Owner-approved answers:** `ai_kb` stores FAQs, store policies, and carefully written answers that the assistant can retrieve for matching questions. This is the place for durable Isaiah 3D-specific facts.
- **Helpful-answer signals:** safe positive feedback can reinforce known answer aliases. Product clicks can strengthen product associations only through the existing repeated-signal rules.
- **Model Creator corrections:** a report is converted into targeted, reviewable alternatives. The correction planner distinguishes missing/excess parts, part-specific size issues, orientation, disconnected geometry, duplicate side objects, and detail/recognition issues. Repeated reports refine the complained-about feature; they must not blindly enlarge unrelated geometry. Approved lessons and vocabulary are reloaded from persistent storage on later builds.
- **Unhelpful customer-chat answers:** the exact question and answer are retained in a private `ai_corrections` review queue, with obvious contact details, links, and credential-like strings redacted. Repeated identical reports are consolidated and queue size is bounded. A negative rating is only a signal that an answer may be wrong; it is never treated as the correct answer.

### Correction approval policy

Only the store owner can access the private failed-answer queue and approve a correction. Staff who can teach ordinary answers may continue using the normal knowledge editor, but cannot inspect customer failure records or approve them. To teach from a failed answer, the owner should verify the facts, write a corrected answer, then use the approval action to add it to `ai_kb`. The old failed answer is not copied into the public knowledge base. The knowledge-base insertion and correction status update run in one database transaction.

Never automatically learn factual content from a thumbs-down, an unverified customer statement, generated output alone, or a model's self-assessment. Keep feedback examples separate from the approved public knowledge base until a person verifies the correction. Retest corrected answers against the original question and nearby paraphrases, and monitor for regressions before broadening use.

### Testing

- `npm run test:assistant-learning` checks full failed-answer retention, privacy scrubbing, repeat-report consolidation, and the approval state.
- `npm run test:model-reports` checks that reported 3D errors produce distinct, targeted candidates without global scaling.
- The geometry workflow also smoke-tests the built storefront module graph and runs the broader model-generation, assistant-quality, and customer/admin integration suites.

The experimental neural language model remains separate from live customer chat. The currently expanded corpus is still small, and low held-out language-model performance means it must not be promoted as a reliable general-purpose assistant merely because its training or smoke tests pass.
