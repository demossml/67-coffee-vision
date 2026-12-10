#!/usr/bin/env python3
"""CLI: локальный VLM Cactus Mirage (описание сцены, объекты, OCR, маски).

Модель работает офлайн (cactus-compute), веса кэшируются после первого запуска.
Вывод — одна JSON-строка в stdout.
"""
from __future__ import annotations

import argparse
import json
import sys
import time


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser(description="Cactus Mirage describe")
    ap.add_argument("--image", required=True)
    ap.add_argument("--sections", default="scene,objects",
                    help="через запятую: scene, objects, text, relations, masks, reasoning")
    ap.add_argument("--fields", default="",
                    help="доп. поля объектов: bbox, score, attributes, description, mask")
    ap.add_argument("--max-objects", type=int, default=0)
    ap.add_argument("--max-text-lines", type=int, default=0)
    ap.add_argument("--max-tokens", type=int, default=0)
    ap.add_argument("--mask-format", default="")
    ap.add_argument("--language", default="")
    ap.add_argument("--extract-file", default="",
                    help="JSON-схема для vision.extract вместо describe")
    return ap.parse_args()


def main() -> int:
    args = parse_args()
    try:
        import cactus
    except ImportError:
        print(json.dumps({
            "ok": False,
            "error": "cactus-compute не установлен: .venv/bin/pip install cactus-compute",
        }))
        return 2

    kwargs: dict[str, object] = {}
    sections = [s.strip() for s in args.sections.split(",") if s.strip()]
    fields = [f.strip() for f in args.fields.split(",") if f.strip()]
    if sections:
        kwargs["sections"] = sections
    if fields:
        kwargs["fields"] = fields
    if args.max_objects > 0:
        kwargs["max_objects"] = args.max_objects
    if args.max_text_lines > 0:
        kwargs["max_text_lines"] = args.max_text_lines
    if args.max_tokens > 0:
        kwargs["max_tokens"] = args.max_tokens
    if args.mask_format:
        kwargs["mask_format"] = args.mask_format
    if args.language:
        kwargs["language"] = args.language

    try:
        t0 = time.time()
        vision = cactus.Mirage()
        init_ms = int((time.time() - t0) * 1000)

        t1 = time.time()
        if args.extract_file:
            with open(args.extract_file, "r", encoding="utf-8") as fh:
                schema = json.load(fh)
            result = vision.extract(args.image, schema, **kwargs)
        else:
            result = vision.describe(args.image, **kwargs)
        inference_ms = int((time.time() - t1) * 1000)
    except Exception as exc:  # noqa: BLE001 - CLI обязан вернуть JSON
        print(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
        return 1

    print(json.dumps({
        "ok": True,
        "model": "cactus-mirage",
        "init_ms": init_ms,
        "inference_ms": inference_ms,
        "sections": sections,
        "result": result,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
