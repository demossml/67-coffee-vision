#!/bin/bash
# Останавливает только приложение (по PID-файлу). go2rtc НЕ трогает.
cd "$(dirname "$0")/.."

if [ -f .app.pid ]; then
  PID=$(cat .app.pid)
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID"
    echo "Приложение (PID $PID) остановлено."
  else
    echo "Процесс $PID не найден — уже остановлен."
  fi
  rm -f .app.pid
else
  echo "PID-файл не найден. Ищем процесс app.main..."
  pkill -f "python -m app.main" 2>/dev/null && echo "Остановлено." || echo "Процесс не найден."
fi
