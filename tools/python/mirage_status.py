#!/usr/bin/env python3
"""CLI: статус локального Cactus Mirage (версия, кэш весов)."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def dir_size(path: Path) -> int:
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += (Path(root) / name).stat().st_size
            except OSError:
                pass
    return total


def main() -> int:
    try:
        import cactus  # noqa: F401
    except ImportError:
        print(json.dumps({
            "ok": False,
            "installed": False,
            "error": "cactus-compute не установлен",
        }))
        return 2

    version = "?"
    try:
        from importlib.metadata import version as pkg_version
        version = pkg_version("cactus-compute")
    except Exception:  # noqa: BLE001
        pass

    cache = Path(os.environ.get("CACTUS_CACHE_DIR", Path.home() / ".cache" / "cactus"))
    weights: list[str] = []
    models_dir = cache / "models"
    if models_dir.is_dir():
        weights = sorted(p.name for p in models_dir.iterdir() if p.is_dir())
    size_mb = round(dir_size(cache) / 1_000_000, 1) if cache.is_dir() else 0.0

    print(json.dumps({
        "ok": True,
        "installed": True,
        "provider": "cactus",
        "model": "mirage",
        "version": version,
        "cache_dir": str(cache),
        "cache_mb": size_mb,
        "weights": weights,
        "capabilities": ["scene", "objects", "text", "relations", "masks", "extract"],
        "local": True,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
