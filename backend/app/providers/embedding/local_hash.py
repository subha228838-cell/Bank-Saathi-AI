"""Deterministic local hash-embedding adapter (NFR-16).

Produces normalized 1536-dim vectors compatible with pgvector HNSW cosine search
without requiring external API keys during local development or CI tests.
Swap in Gemini/OpenAI/SentenceTransformers later by changing EMBEDDING_PROVIDER.
"""

from __future__ import annotations

import hashlib
import math
import re

VECTOR_DIM = 1536

_TOKEN_RE = re.compile(r"[\w\u0B80-\u0BFF]+", re.UNICODE)


def tokenize(text: str) -> list[str]:
    """Unicode-safe tokenizer supporting both English and Tamil scripts."""
    return [tok.lower() for tok in _TOKEN_RE.findall(text) if len(tok) >= 2]


class LocalHashEmbeddingProvider:
    """Zero-dependency deterministic 1536-dim embedding generator."""

    def __init__(self, dim: int = VECTOR_DIM) -> None:
        self.dim = dim

    def embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = tokenize(text)
        if not tokens:
            return vec

        # Unigrams + simple bigrams for stronger banking phrase matching
        features = list(tokens) + [f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1)]
        for feat in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            bucket = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[bucket] += sign

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0.0:
            inv = 1.0 / norm
            vec = [round(v * inv, 6) for v in vec]
        return vec

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self.embed_one(t) for t in texts]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)
