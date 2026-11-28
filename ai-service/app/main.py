"""YantraMitra AI service entry point.

Run from the ai-service/ folder (single worker, see app/rag/vector_store.py):
    .venv\\Scripts\\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import health
from app.rag.vector_store import get_collection


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Open the embedded ChromaDB store once at startup.
    get_collection()
    yield


app = FastAPI(
    title="YantraMitra AI Service",
    description="Internal RAG and troubleshooting service for YantraMitra.",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(health.router)
