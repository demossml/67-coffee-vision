#!/bin/bash
# Останавливает приложение (Hono API) по PID-файлу. go2rtc и Python-воркер не трогает напрямую.
cd "$(dirname "$0")/.."
if [ -f .app.pid ]; then
  PID=$(cat .app.pid)
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID" && echo "Остановлен PID $PID"
  else
    echo "Процесс $PID уже не работает"
  fi
  rm -f .app.pid
else
  echo "PID-файл не найден (.app.pid)"
fi
