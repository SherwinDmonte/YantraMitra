# Starts all YantraMitra services for local development, each in its own window.
# Usage (from the project root):  powershell -ExecutionPolicy Bypass -File scripts\start-dev.ps1

$root = Split-Path -Parent $PSScriptRoot

Write-Host "Starting YantraMitra local services..." -ForegroundColor Yellow

# 1. AI service (FastAPI + embedded ChromaDB). Single worker by design.
Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$root\ai-service'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
)

# 2. Express backend
Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$root\server'; npm run dev"
)

# 3. React frontend
Start-Process powershell -ArgumentList @(
    '-NoExit', '-Command',
    "Set-Location '$root\client'; npm run dev"
)

Write-Host ""
Write-Host "  Frontend   : http://localhost:5173"
Write-Host "  API        : http://localhost:5000/api/health"
Write-Host "  AI service : http://127.0.0.1:8000/health  (docs: /docs)"
