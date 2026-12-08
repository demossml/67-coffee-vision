#!/bin/bash
# Запуск приложения (foreground). Останавливается через ./scripts/stop.sh или Ctrl+C.
set -e
cd "$(dirname "$0")/.."

if [ ! -d .venv ]; then
  echo "Нет .venv — запустите ./scripts/setup.sh" >&2
  exit 1
fi

source .venv/bin/activate
echo "$$" > .app.pid
trap 'rm -f .app.pid' EXIT
exec python -m app.main
