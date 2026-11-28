"""Structured, single-line log output for the AI service."""

import logging
import sys

LOG_FORMAT = "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s"


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter(LOG_FORMAT, datefmt="%Y-%m-%d %H:%M:%S"))

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level.upper())

    # Our request middleware logs each request; silence the duplicate access log.
    logging.getLogger("uvicorn.access").disabled = True
    # Third-party libraries are noisy at INFO.
    for noisy in ("httpx", "httpx2", "httpcore", "chromadb", "urllib3", "google_genai"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(f"yantramitra.{name}")
