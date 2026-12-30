# Isaiah 3D trainable language foundation

This milestone adds a genuinely trained statistical component: a local multinomial Naive Bayes **intent classifier**. The model is trained from the authored dataset in `data/intent-training.json`, exported to `lib/intent-model.json`, and used through `lib/intent-classifier.js`.

## Commands
- `npm run ai:train` — train using only the `train` split.
- `npm run ai:evaluate` — score validation and held-out test examples.
- `npm run test:ai` — run inference tests and the held-out evaluation.

## What this is — and is not
This is a learned model: its vocabulary, feature counts, and class probabilities are estimated from labeled examples. It can learn statistical associations and generalize to some new phrasings. It is **not** a generative language model, does not write original answers, and does not perform deep reasoning. It must not be used for security, account access, pricing, or permission decisions. Low-confidence messages are marked `unclear`.

Next stages: expand the reviewed corpus, add context-aware dialogue state, train a small neural text model, and benchmark broader held-out tasks. Customer messages must not be added to training automatically; any future feedback pipeline must be scrubbed, consent-aware, reviewed, and kept separate from validation/test data.

Current starter corpus: 116 training examples, 16 validation examples, and 16 held-out test examples across eight intents. The latest local evaluation scored 15/16 on validation and 15/16 on held-out test. This is a small, hand-authored benchmark—not evidence of broad language understanding or production reliability. Keep the held-out set untouched when adding training examples.\n\nAll examples in this starter dataset are original synthetic examples authored for this project. No customer conversations or personal data are included.


## Experimental neural text model

The repository also contains a from-scratch, decoder-only character Transformer:
- Corpus: `data/language-model-corpus.jsonl` (32 train, 8 validation, 8 held-out test examples).
- Training: `python scripts/train_small_language_model.py`.
- Evaluation: `python scripts/evaluate_small_language_model.py`.
- Local generation: `python scripts/generate_small_language_model.py --prompt "What is an STL file?"`.
- Architecture tests: `python -m unittest discover -s test -p test_small_language_model.py`.

Install the optional training dependency with `python -m pip install -r requirements-training.txt`. The training script is configurable and defaults to a small CPU-friendly experiment. A local 600-step CPU experiment reduced character-level loss to about 3.0 on both validation and held-out test data (perplexity about 20). **Generated samples were still incoherent**, which is expected with only 32 short training conversations. This model is an architecture/training milestone, not a useful public chatbot yet; it is deliberately not wired into customer replies or deployed. It needs a much larger, carefully licensed corpus, more training, broader evaluation, and a separate inference deployment plan.
