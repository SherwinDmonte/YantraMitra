"""Application settings loaded from environment variables / ai-service/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# ai-service/ directory. Relative storage paths are resolved against it so the
# service behaves the same no matter which folder it is started from.
SERVICE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Service
    host: str = "127.0.0.1"
    port: int = 8000
    internal_api_key: str = ""

    # External APIs (validated when first used in later phases)
    gemini_api_key: str = ""
    gemini_model: str = ""
    tavily_api_key: str = ""

    # ChromaDB (embedded, persistent)
    chroma_persist_dir: Path = Path("../storage/chroma")
    chroma_collection: str = "yantramitra_chunks"

    # Local storage
    upload_dir: Path = Path("../storage/uploads")
    bm25_cache_dir: Path = Path("../storage/bm25")
    web_cache_dir: Path = Path("../storage/web_cache")

    # Models
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    reranker_model: str = "BAAI/bge-reranker-base"

    # Retrieval tuning
    rrf_k: int = Field(default=60, ge=1)
    dense_top_k: int = Field(default=30, ge=1)
    bm25_top_k: int = Field(default=30, ge=1)
    rerank_top_n: int = Field(default=20, ge=1)
    final_top_k: int = Field(default=8, ge=1)

    @field_validator(
        "chroma_persist_dir", "upload_dir", "bm25_cache_dir", "web_cache_dir", mode="after"
    )
    @classmethod
    def _resolve_path(cls, value: Path) -> Path:
        return value if value.is_absolute() else (SERVICE_DIR / value).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
