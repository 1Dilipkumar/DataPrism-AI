#!/bin/bash

cd "$(dirname "$0")" || exit 1

PROJECT_DIR="$(pwd)"

echo "========================================"
echo "         DATAPRISM AI SHUTDOWN"
echo "========================================"

stop_service() {

    local port="$1"
    local name="$2"
    local expected="$3"
    local found=0

    for pid in $(lsof -tiTCP:"$port" -sTCP:LISTEN); do

        command=$(ps -ww -p "$pid" -o command=)
        directory=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')

        if [[ "$directory" == "$PROJECT_DIR" || "$directory" == "$PROJECT_DIR/frontend" ]] && [[ "$command" == *"$expected"* ]]; then

            echo "Stopping $name (PID: $pid)..."

            kill -TERM "$pid" 2>/dev/null

            found=1

        else

            echo "Skipping unrelated process on port $port."

        fi

    done

    if [ "$found" -eq 0 ]; then
        echo "No matching $name process found."
    fi
}

stop_service 5173 "Frontend" "vite"
stop_service 8000 "Backend" "uvicorn"

echo "Waiting for graceful shutdown..."

for ((i=1; i<=30; i++)); do

    if ! lsof -tiTCP:5173 -sTCP:LISTEN >/dev/null 2>&1 && \
       ! lsof -tiTCP:8000 -sTCP:LISTEN >/dev/null 2>&1; then

        break

    fi

    sleep 1

done

echo ""
echo "=== SERVICE STATUS ==="

shutdown_failed=0

for port in 5173 8000; do

    if lsof -tiTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then

        echo "Port $port: Still active; manual review required."
        shutdown_failed=1

    else

        echo "Port $port: Stopped."

    fi

done

echo ""
echo "Saved datasets and conversations preserved."
echo "Ollama remains available for other applications."
echo "========================================"

exit "$shutdown_failed"
