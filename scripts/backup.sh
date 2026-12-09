#!/bin/bash
# Локальный бэкап SQLite и данных. Не отправляет ничего наружу.
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP=$(date +%Y%m%d-%H%M%S)
DIR="data/backups/$STAMP"
mkdir -p "$DIR"

if [ -f data/studio.db ]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 data/studio.db ".backup '$DIR/studio.db'"
  else
    cp data/studio.db "$DIR/studio.db"
  fi
fi

for folder in videos poses thumbnails models clips; do
  if [ -d "data/$folder" ]; then
    mkdir -p "$DIR/$folder"
    cp -R "data/$folder/." "$DIR/$folder/"
  fi
done

echo "Бэкап: $DIR"
du -sh "$DIR" | awk '{print "Размер: "$1}'
