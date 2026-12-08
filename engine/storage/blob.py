"""Локальный BlobStore: видео, позы, модели, логи. Только диск."""
from __future__ import annotations

import hashlib
import shutil
from pathlib import Path
from typing import BinaryIO, Optional


class LocalBlobStore:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root)
        for sub in ("videos", "poses", "thumbnails", "models", "exports", "logs"):
            (self.root / sub).mkdir(parents=True, exist_ok=True)

    def path(self, key: str) -> Path:
        # key like "videos/abc.mp4" — не допускаем path traversal
        p = (self.root / key).resolve()
        if not str(p).startswith(str(self.root.resolve())):
            raise ValueError("Недопустимый путь")
        return p

    def put_file(self, key: str, src: Path) -> Path:
        dest = self.path(key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)
        return dest

    def put_bytes(self, key: str, data: bytes) -> Path:
        dest = self.path(key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        return dest

    def put_stream(self, key: str, stream: BinaryIO, chunk: int = 1024 * 1024) -> tuple[Path, int, str]:
        dest = self.path(key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        h = hashlib.sha256()
        size = 0
        with open(dest, "wb") as f:
            while True:
                buf = stream.read(chunk)
                if not buf:
                    break
                f.write(buf)
                h.update(buf)
                size += len(buf)
        return dest, size, h.hexdigest()

    def exists(self, key: str) -> bool:
        return self.path(key).is_file()

    def delete(self, key: str) -> None:
        p = self.path(key)
        if p.is_file():
            p.unlink()

    def read_bytes(self, key: str) -> bytes:
        return self.path(key).read_bytes()
