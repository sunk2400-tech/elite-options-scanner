#!/bin/bash
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== Elite Options Scanner ==="
echo ""

# Install Python deps if needed
if ! python3 -c "import fastapi" 2>/dev/null; then
  echo "Installing Python dependencies..."
  pip3 install -r "$DIR/requirements.txt" -q
fi

# Install frontend deps if needed
if [ ! -d "$DIR/frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  cd "$DIR/frontend" && npm install -q
fi

echo "Starting backend on http://localhost:8000"
cd "$DIR"
uvicorn api:app --host 0.0.0.0 --port 8000 &
BACKEND=$!

echo "Starting frontend on http://localhost:5173"
cd "$DIR/frontend"
npm run dev &
FRONTEND=$!

echo ""
echo "Open http://localhost:5173 in your browser"
echo "Press Ctrl+C to stop"
echo ""

trap "kill $BACKEND $FRONTEND 2>/dev/null; exit" INT TERM
wait
