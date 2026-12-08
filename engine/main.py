"""Точка входа Vision Engine — только локальный режим."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.config import Settings, apply_persisted_settings
from engine.jobs import JobRunner
from engine.pipeline.runner import VideoProcessor
from engine.storage.blob import LocalBlobStore
from engine.storage.sqlite_meta import MetaStore
from engine.api.app import create_app


def main() -> None:
    settings = Settings()
    model = Path(settings.model_path)
    if not model.is_file():
        print(
            f"Модель не найдена: {model}\n"
            "Запустите ./scripts/setup.sh для скачивания Pose Landmarker Lite.",
            file=sys.stderr,
        )
        sys.exit(1)

    data_root = ROOT / "data"
    meta = MetaStore(data_root / "studio.db")
    # Настройки из Studio → Настройки сохраняются в SQLite и применяются при старте.
    apply_persisted_settings(settings, meta.get_settings())
    blob = LocalBlobStore(data_root)
    jobs = JobRunner(meta)

    processor = VideoProcessor(settings)
    try:
        processor.start(camera_id=1)
    except Exception as exc:  # noqa: BLE001
        print(f"Не удалось автозапустить камеру: {exc}", file=sys.stderr)

    app = create_app(settings, processor, meta, blob, jobs)
    import uvicorn

    print(f"6.7 COFFEE VISION STUDIO (local) → http://{settings.host}:{settings.port}")
    uvicorn.run(app, host=settings.host, port=settings.port, log_level="info")


if __name__ == "__main__":
    main()
