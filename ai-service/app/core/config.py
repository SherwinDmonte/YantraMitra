"""Application settings loaded from environment variables / ai-service/.env."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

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
    environment: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000
    log_level: str = "INFO"
    # Shared secret that Express sends in X-Internal-API-Key (must match server/.env).
    internal_api_key: str = Field(min_length=32)
    # Largest accepted request body (internal calls carry text/metadata, never files).
    max_request_bytes: int = Field(default=2 * 1024 * 1024, ge=1024)
    # Express internal API base; ingestion status updates are POSTed here. Empty = disabled.
    ai_callback_url: str = "http://127.0.0.1:5000/api/internal"

    # LLM: Google Gemini
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    # Tried in order when the primary model is overloaded (HTTP 503) or rate-limited.
    # (gemini-2.5-flash-lite was retired for new users on 2026-12-01 - D33.)
    gemini_fallback_models: Annotated[list[str], NoDecode] = ["gemini-3.5-flash-lite"]

    # Generation settings (Phase 9, D27). Low temperature: factual, repeatable reports.
    gemini_temperature: float = Field(default=0.2, ge=0, le=2)
    gemini_timeout: float = Field(default=60, gt=0)  # seconds per model call (typical: ~15 s)
    gemini_max_output_tokens: int = Field(default=8192, ge=256)
    # Cap on the PRIMARY model's internal "thinking" tokens; fallbacks use their own default
    # (thinking off for Flash-Lite), which keeps them fast and cheap. -1 = model default.
    gemini_thinking_budget: int = Field(default=1024, ge=-1)
    gemini_max_attempts: int = Field(default=3, ge=1, le=6)  # across primary + fallbacks
    # Per-minute rate limits: wait for the server's Retry-After when it is at most this long,
    # otherwise move to the next model at once.
    gemini_max_retry_wait: float = Field(default=20, ge=0)
    # Evidence chunks given to the model for a report.
    report_top_k: int = Field(default=8, ge=1, le=20)
    # Hard deadline for one whole report (retrieval + web + model). Must stay below the
    # Express REPORT_TIMEOUT_MS (300 s) so Express never gives up on work still running.
    report_deadline_seconds: float = Field(default=270, ge=30)
    # Web search gets at most this much of the deadline. Documents verified by then are
    # kept; only what is still downloading is left out.
    report_web_budget_seconds: float = Field(default=150, ge=5)
    # Always left for the model call(s) and validation after web search: web search ends
    # by deadline - reserve at the latest, even if its own budget is longer.
    report_generation_reserve_seconds: float = Field(default=90, ge=20)

    # Follow-up chat (Phase 10). One answer = retrieval (+ optional web) + one model call.
    # The deadline must stay below Express's CHAT_TIMEOUT_MS (120 s).
    chat_deadline_seconds: float = Field(default=90, ge=20)
    chat_web_budget_seconds: float = Field(default=40, ge=5)
    chat_generation_reserve_seconds: float = Field(default=45, ge=15)
    chat_top_k: int = Field(default=6, ge=1, le=20)
    # Conversation memory: the last N turns are sent verbatim (each cut to the char limit);
    # the machine, original problem and report summary are always sent (pinned context).
    chat_history_turns: int = Field(default=6, ge=0, le=20)
    chat_turn_max_chars: int = Field(default=1500, ge=200, le=20000)

    # Confidence scoring (D25). An evidence-quality estimate, NOT a calibrated probability.
    # Weights of each formula must sum to 1.
    confidence_w_relevance: float = Field(default=0.35, ge=0, le=1)
    confidence_w_trust: float = Field(default=0.15, ge=0, le=1)
    confidence_w_model_match: float = Field(default=0.15, ge=0, le=1)
    confidence_w_code_support: float = Field(default=0.15, ge=0, le=1)
    confidence_w_citation_cover: float = Field(default=0.20, ge=0, le=1)
    quality_w_relevance: float = Field(default=0.50, ge=0, le=1)
    quality_w_trust: float = Field(default=0.25, ge=0, le=1)
    quality_w_model_match: float = Field(default=0.25, ge=0, le=1)
    level_high_threshold: float = Field(default=0.70, gt=0, le=1)
    level_medium_threshold: float = Field(default=0.45, gt=0, le=1)
    # "High" also requires this evidence relevance; otherwise the level is at most "Medium".
    high_min_relevance: float = Field(default=0.50, ge=0, le=1)
    # Score cap when the evidence is insufficient (no sources / model says so).
    insufficient_evidence_cap: float = Field(default=0.20, ge=0, le=1)

    # Live web search: Tavily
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
    # Load models at startup (background thread). Tests turn this off.
    preload_models: bool = True
    reranker_model: str = "BAAI/bge-reranker-base"

    # Retrieval tuning
    rrf_k: int = Field(default=60, ge=1)
    dense_top_k: int = Field(default=30, ge=1)
    bm25_top_k: int = Field(default=30, ge=1)
    # Cross-encoder cost is ~0.3-0.5 s per passage on a laptop CPU, so only the top
    # fused candidates are reranked (Phase 7 evaluation: 10 keeps quality, ~2x faster than 20).
    rerank_top_n: int = Field(default=10, ge=1)
    final_top_k: int = Field(default=8, ge=1)
    # Minimum final relevance (reranker probability after adjustments, 0-1) for a chunk
    # to count as evidence. Below it the chunk is dropped; if nothing passes, the
    # response is flagged "insufficient evidence".
    relevance_threshold: float = Field(default=0.05, ge=0, le=1)
    # If even the best chunk scores below this, the whole answer is "insufficient
    # evidence" (Phase 7 evaluation: weakest correct top-1 0.23, off-topic mostly < 0.1).
    min_top_score: float = Field(default=0.15, ge=0, le=1)
    # Cosine similarity floor (BGE-small) for a chunk without an exact code match. Guards
    # against confident cross-encoder mistakes (evaluation: correct >= 0.68, off-topic <= 0.57).
    min_dense_similarity: float = Field(default=0.6, ge=-1, le=1)
    # Added to the final score of chunks that contain the requested error code
    # (cross-encoders are weak at matching exact identifiers).
    code_match_bonus: float = Field(default=0.15, ge=0, le=1)

    # Live web search (Phase 8). Defaults keep Tavily free-tier credit use low:
    # "basic" search costs 1 credit; ~30 searches/day stays well inside 1,000/month.
    web_search_depth: str = "basic"
    web_daily_search_limit: int = Field(default=30, ge=0)
    web_search_cache_hours: float = Field(default=168, ge=0)  # 7 days
    web_content_cache_hours: float = Field(default=720, ge=0)  # 30 days
    web_max_fetches: int = Field(default=6, ge=1, le=20)  # pages downloaded per request
    web_fetch_timeout: float = Field(default=20, gt=0)
    web_max_html_bytes: int = Field(default=3 * 1024 * 1024, ge=10_000)
    web_max_pdf_bytes: int = Field(default=25 * 1024 * 1024, ge=10_000)
    web_max_pdf_pages: int = Field(default=400, ge=1)
    web_host_delay: float = Field(default=1.0, ge=0)  # seconds between requests to one site
    # Generic identification only - never personal data.
    web_user_agent: str = (
        "YantraMitraBot/0.1 (local troubleshooting assistant; respects robots.txt)"
    )
    # Never useful as evidence (video, social, the search provider's own pages).
    web_excluded_domains: Annotated[list[str], NoDecode] = [
        "tavily.com", "youtube.com", "youtu.be", "facebook.com", "instagram.com",
        "linkedin.com", "tiktok.com", "pinterest.com", "x.com", "twitter.com",
    ]  # fmt: skip
    # JSON file mapping manufacturers to official domains. Empty = built-in map.
    web_official_domains_file: Path | None = None

    @field_validator(
        "chroma_persist_dir", "upload_dir", "bm25_cache_dir", "web_cache_dir", mode="after"
    )
    @classmethod
    def _resolve_path(cls, value: Path) -> Path:
        return value if value.is_absolute() else (SERVICE_DIR / value).resolve()

    @field_validator("web_official_domains_file", mode="before")
    @classmethod
    def _blank_path(cls, value):
        # An empty WEB_OFFICIAL_DOMAINS_FILE= line means "use the built-in map".
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("gemini_api_key", "tavily_api_key", "internal_api_key", mode="before")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value

    @field_validator("ai_callback_url", mode="after")
    @classmethod
    def _strip_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @field_validator("gemini_model", mode="before")
    @classmethod
    def _default_model(cls, value: str) -> str:
        # An empty GEMINI_MODEL= line in .env falls back to the default.
        return value.strip() if isinstance(value, str) and value.strip() else "gemini-2.5-flash"

    @field_validator("gemini_fallback_models", "web_excluded_domains", mode="before")
    @classmethod
    def _split_models(cls, value):
        # Accept "a,b,c" from .env as well as a JSON list.
        if isinstance(value, str) and not value.strip().startswith("["):
            return [m.strip() for m in value.split(",") if m.strip()]
        return value

    @model_validator(mode="after")
    def _check_scoring(self):
        conf = (
            self.confidence_w_relevance
            + self.confidence_w_trust
            + self.confidence_w_model_match
            + self.confidence_w_code_support
            + self.confidence_w_citation_cover
        )
        quality = self.quality_w_relevance + self.quality_w_trust + self.quality_w_model_match
        if abs(conf - 1) > 1e-6 or abs(quality - 1) > 1e-6:
            raise ValueError(
                f"Confidence weights must sum to 1 (confidence={conf:.3f}, quality={quality:.3f})"
            )
        if self.level_medium_threshold >= self.level_high_threshold:
            raise ValueError("LEVEL_MEDIUM_THRESHOLD must be below LEVEL_HIGH_THRESHOLD")
        # The generation reserve must fit at least one full model call, and web budget +
        # reserve must fit in the deadline (otherwise the reserve silently shrinks the web
        # budget, which is allowed, but a reserve larger than the deadline is a mistake).
        for kind in ("report", "chat"):
            deadline = getattr(self, f"{kind}_deadline_seconds")
            reserve = getattr(self, f"{kind}_generation_reserve_seconds")
            if reserve >= deadline:
                raise ValueError(
                    f"{kind.upper()}_GENERATION_RESERVE_SECONDS must be below "
                    f"{kind.upper()}_DEADLINE_SECONDS"
                )
        if self.report_generation_reserve_seconds < self.gemini_timeout + 15:
            raise ValueError(
                "REPORT_GENERATION_RESERVE_SECONDS must leave room for one full Gemini call "
                "(GEMINI_TIMEOUT + 15 s for retrieval and validation)"
            )
        return self

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def tavily_configured(self) -> bool:
        return bool(self.tavily_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
