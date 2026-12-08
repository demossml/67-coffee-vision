#!/bin/bash
# Запуск: сборка Turbo (если нужно) + Hono API/Studio на :8000.
set -e
cd "$(dirname "$0")/.."

if [ ! -d .venv ]; then
  echo "Нет .venv — запустите ./scripts/setup.sh" >&2
  exit 1
fi
if [ ! -f models/pose_landmarker_lite.task ]; then
  echo "Нет модели — запустите ./scripts/setup.sh" >&2
  exit 1
fi

echo "$$" > .app.pid
trap 'rm -f .app.pid' EXIT
export PYTHON_BIN="$(pwd)/.venv/bin/python"

npm run build
exec node apps/api/dist/index.js
