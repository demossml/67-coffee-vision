"""Точка входа: собирает приложение и запускает uvicorn (только 127.0.0.1)."""
import os
import sys

import uvicorn

from .config import Settings
from .video_processor import VideoProcessor
from .web import create_app


def main() -> None:
    settings = Settings()

    # проверка наличия модели до старта
    if not os.path.exists(settings.model_path):
        print(f"Модель не найдена: {settings.model_path}", file=sys.stderr)
        print("Запустите ./scripts/setup.sh для загрузки модели.", file=sys.stderr)
        sys.exit(1)

    processor = VideoProcessor(settings)
    app = create_app(processor)

    # автозапуск обработки (камера 1), чтобы видео появилось сразу
    processor.start(1)
    print(f"6.7 COFFEE VISION → http://{settings.host}:{settings.port}", flush=True)

    try:
        uvicorn.run(app, host=settings.host, port=settings.port, log_level="info")
    finally:
        processor.close()


if __name__ == "__main__":
    main()
