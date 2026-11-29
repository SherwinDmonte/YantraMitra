"""Local BGE embeddings (BAAI/bge-small-en-v1.5, 384 dimensions).

The model is downloaded from Hugging Face once (~130 MB, cached in HF_HOME) and
then runs locally on the CPU — no paid embedding API. Vectors are L2-normalised,
so cosine similarity equals the dot product.

BGE retrieval convention: queries get an instruction prefix, passages do not.
"""

import os
import threading
import time
from typing import Literal

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger("embeddings")

# Windows without Developer Mode cannot create symlinks in the Hugging Face cache;
# it falls back to copies, which only costs a little disk space. Hide the noisy warning.
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

QUERY_INSTRUCTION = "Represent this sentence for searching relevant passages: "
BATCH_SIZE = 32


class Embedder:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self.status: Literal["not_loaded", "loading", "ready", "error"] = "not_loaded"
        self.error: str | None = None
        self.load_seconds: float | None = None

    @property
    def model_name(self) -> str:
        return get_settings().embedding_model

    def load(self):
        """Load the model once (thread-safe). The first call may download it."""
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is None:
                self.status = "loading"
                start = time.perf_counter()
                try:
                    from sentence_transformers import SentenceTransformer

                    self._model = SentenceTransformer(self.model_name, device="cpu")
                    self.load_seconds = round(time.perf_counter() - start, 1)
                    self.status = "ready"
                    log.info("Loaded %s in %.1fs", self.model_name, self.load_seconds)
                except Exception as exc:
                    self.status = "error"
                    self.error = str(exc)
                    log.exception("Failed to load embedding model %s", self.model_name)
                    raise
        return self._model

    @property
    def dimension(self) -> int:
        return self.load().get_embedding_dimension()

    def embed(
        self, texts: list[str], input_type: Literal["query", "passage"] = "passage"
    ) -> list[list[float]]:
        if not texts:
            return []
        model = self.load()
        if input_type == "query":
            texts = [QUERY_INSTRUCTION + t for t in texts]
        vectors = model.encode(
            texts,
            batch_size=BATCH_SIZE,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return vectors.tolist()

    def info(self) -> dict:
        return {
            "status": self.status,
            "model": self.model_name,
            "load_seconds": self.load_seconds,
            **({"error": self.error} if self.error else {}),
        }


embedder = Embedder()
