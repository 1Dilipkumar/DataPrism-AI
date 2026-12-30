#!/bin/bash

cd "$(dirname "$0")" || exit 1

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

PROJECT_DIR="$(pwd)"
LOG_DIR="$PROJECT_DIR/logs"

mkdir -p "$LOG_DIR"

clear

echo "========================================"
echo "             DATAPRISM AI"
echo "   Universal Data Intelligence Assistant"
echo "========================================"

if [ ! -f ".venv-eclipse/bin/activate" ]; then
    echo "ERROR: Python environment not found."
    exit 1
fi

source ".venv-eclipse/bin/activate"

wait_for_service() {
    local url="$1"
    local name="$2"

    for ((i=1; i<=60; i++)); do
        if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
            echo "$name is ready."
            return 0
        fi
        sleep 1
    done

    echo "ERROR: $name failed to start."
    echo "Check logs in: $LOG_DIR"
    return 1
}

echo ""
echo "[1/4] Checking local AI..."

if ! curl -fsS --max-time 2 \
    http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then

    nohup ollama serve \
        > "$LOG_DIR/ollama.log" 2>&1 </dev/null &
fi

wait_for_service \
    "http://127.0.0.1:11434/api/tags" \
    "Ollama" || exit 1

echo ""
echo "[2/4] Starting backend..."

if ! curl -fsS --max-time 2 \
    http://127.0.0.1:8000/api/health >/dev/null 2>&1; then

    nohup python -m uvicorn backend.main:app \
        --host 127.0.0.1 \
        --port 8000 \
        > "$LOG_DIR/backend.log" 2>&1 </dev/null &
fi

wait_for_service \
    "http://127.0.0.1:8000/api/health" \
    "Backend" || exit 1

echo ""
echo "[3/4] Starting frontend..."

if ! curl -fsS --max-time 2 \
    http://127.0.0.1:5173 >/dev/null 2>&1; then

    (
        cd "$PROJECT_DIR/frontend" || exit 1

        nohup npm run dev \
            -- --host 127.0.0.1 --port 5173 --strictPort \
            > "$LOG_DIR/frontend.log" 2>&1 </dev/null &
    )
fi

wait_for_service \
    "http://127.0.0.1:5173" \
    "Frontend" || exit 1

echo ""
echo "[4/4] Opening DataPrism AI..."

open http://127.0.0.1:5173

echo ""
echo "========================================"
echo " DATAPRISM AI IS READY"
echo " http://127.0.0.1:5173"
echo "========================================"
