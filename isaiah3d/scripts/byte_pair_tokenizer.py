#!/usr/bin/env python3
"""Small deterministic UTF-8 byte-pair tokenizer, trained on supplied text only."""
from collections import Counter


class BytePairTokenizer:
    FORMAT = "isaiah3d-byte-bpe-v1"
    BASE_VOCAB_SIZE = 256

    def __init__(self, vocab, merges):
        self.vocab = list(vocab)
        self.merges = [tuple(pair) for pair in merges]
        if len(self.vocab) < self.BASE_VOCAB_SIZE:
            raise ValueError("Byte-pair vocabulary must retain all 256 base byte tokens.")
        for index, token in enumerate(self.vocab[:self.BASE_VOCAB_SIZE]):
            if token != bytes([index]):
                raise ValueError("Base byte vocabulary is not in canonical order.")
        for offset, pair in enumerate(self.merges):
            if len(pair) != 2 or any(not isinstance(part, int) for part in pair):
                raise ValueError("Every BPE merge must contain two integer token IDs.")
            if any(part < 0 or part >= self.BASE_VOCAB_SIZE + offset for part in pair):
                raise ValueError("BPE merge refers to a token that has not been defined yet.")
            expected = self.vocab[self.BASE_VOCAB_SIZE + offset]
            if expected != self.vocab[pair[0]] + self.vocab[pair[1]]:
                raise ValueError("BPE merge vocabulary does not match its token pair.")

    @classmethod
    def train(cls, texts, vocab_size=384, min_frequency=2):
        if vocab_size < cls.BASE_VOCAB_SIZE:
            raise ValueError(f"vocab_size must be at least {cls.BASE_VOCAB_SIZE}.")
        if min_frequency < 2:
            raise ValueError("min_frequency must be at least 2 to avoid one-off merges.")
        sequences = [list(text.encode("utf-8")) for text in texts if isinstance(text, str) and text]
        if not sequences:
            raise ValueError("At least one non-empty training text is required.")

        vocab = [bytes([value]) for value in range(cls.BASE_VOCAB_SIZE)]
        merges = []
        while len(vocab) < vocab_size:
            counts = Counter()
            for sequence in sequences:
                counts.update(zip(sequence, sequence[1:]))
            if not counts:
                break
            pair, frequency = sorted(counts.items(), key=lambda item: (-item[1], item[0]))[0]
            if frequency < min_frequency:
                break
            new_id = len(vocab)
            vocab.append(vocab[pair[0]] + vocab[pair[1]])
            merges.append(pair)
            sequences = [cls._merge_pair(sequence, pair, new_id) for sequence in sequences]
        return cls(vocab, merges)

    @staticmethod
    def _merge_pair(sequence, pair, new_id):
        merged = []
        index = 0
        while index < len(sequence):
            if index + 1 < len(sequence) and (sequence[index], sequence[index + 1]) == pair:
                merged.append(new_id)
                index += 2
            else:
                merged.append(sequence[index])
                index += 1
        return merged

    @property
    def vocab_size(self):
        return len(self.vocab)

    def encode(self, text):
        if not isinstance(text, str):
            raise TypeError("Text to encode must be a string.")
        sequence = list(text.encode("utf-8"))
        for offset, pair in enumerate(self.merges):
            sequence = self._merge_pair(sequence, pair, self.BASE_VOCAB_SIZE + offset)
        return sequence

    def decode(self, token_ids):
        output = bytearray()
        for token_id in token_ids:
            if not isinstance(token_id, int) or token_id < 0 or token_id >= len(self.vocab):
                raise ValueError(f"Invalid BPE token ID: {token_id!r}")
            output.extend(self.vocab[token_id])
        return output.decode("utf-8", errors="replace")

    def to_dict(self):
        return {
            "format": self.FORMAT,
            "vocab_hex": [token.hex() for token in self.vocab],
            "merges": [list(pair) for pair in self.merges],
        }

    @classmethod
    def from_dict(cls, data):
        if not isinstance(data, dict) or data.get("format") != cls.FORMAT:
            raise ValueError("Unsupported or invalid byte-pair tokenizer format.")
        try:
            vocab = [bytes.fromhex(token) for token in data["vocab_hex"]]
            merges = data["merges"]
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError("Invalid serialized byte-pair tokenizer.") from exc
        return cls(vocab, merges)
