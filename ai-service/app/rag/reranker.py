"""Cross-encoder reranker (BAAI/bge-reranker-base).

A cross-encoder reads the query and a passage *together*, so it judges relevance
far better than comparing two independent embeddings - but it is too slow to run
over the whole corpus. It therefore only reorders the top fused candidates.

The model is downloaded from Hugging Face once (~1.1 GB, cached in HF_HOME) and runs
locally on the CPU. Scores are passed through a sigmoid, so they lie in [0, 1]:
roughly "probability that this passage answers the query".
"""

import threading
import time
from typing import Literal

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger("reranker")

# bge-reranker-base accepts up to 512 tokens; chunks (~1000 chars) fit comfortably.
MAX_LENGTH = 512
BATCH_SIZE = 16


class Reranker:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self.status: Literal["not_loaded", "loading", "ready", "error"] = "not_loaded"
        self.error: str | None = None
        self.load_seconds: float | None = None

    @property
    def model_name(self) -> str:
        return get_settings().reranker_model

    @property
    def ready(self) -> bool:
        return self._model is not None

    def load(self):
        """Load the model once (thread-safe). The first call may download it."""
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is None:
                self.status = "loading"
                start = time.perf_counter()
                try:
                    import torch
                    from sentence_transformers import CrossEncoder

                    self._model = CrossEncoder(
                        self.model_name,
                        device="cpu",
                        max_length=MAX_LENGTH,
                        activation_fn=torch.nn.Sigmoid(),
                    )
                    self.load_seconds = round(time.perf_counter() - start, 1)
                    self.status = "ready"
                    self.error = None
                    log.info("Loaded %s in %.1fs", self.model_name, self.load_seconds)
                except Exception as exc:
                    self.status = "error"
                    self.error = str(exc)
                    log.exception("Failed to load reranker model %s", self.model_name)
                    raise
        return self._model

    def score(self, query: str, passages: list[str]) -> list[float]:
        """Relevance of each passage to the query, in [0, 1], in input order."""
        if not passages:
            return []
        model = self.load()
        scores = model.predict(
            [(query, p) for p in passages],
            batch_size=BATCH_SIZE,
            show_progress_bar=False,
            convert_to_numpy=True,
        )
        return [round(float(s), 6) for s in scores]

    def info(self) -> dict:
        return {
            "status": self.status,
            "model": self.model_name,
            "load_seconds": self.load_seconds,
            **({"error": self.error} if self.error else {}),
        }


reranker = Reranker()
