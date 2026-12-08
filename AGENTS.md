# AGENTS.md

## Режим
Только **локальный** запуск на компьютере пользователя. Не предлагать и не внедрять Cloudflare, Docker, облачное хранилище без явной просьбы.

## Стек
- Engine: Python 3.11+, FastAPI, MediaPipe Tasks, OpenCV, SQLite, scikit-learn (baseline)
- Studio: TypeScript, React, Vite, Tailwind
- Данные: `data/studio.db` + `data/videos|poses|…`

## Принципы
- Видео не уходит наружу
- person_id / track_id анонимны в пределах записи
- Результат модели ≠ факт (detected / uncertain / confirmed / rejected)
- Сохраняются только загруженные файлы и явные клипы
- Studio ↔ Engine только через `/api/v1`
- Не подключать Full/Heavy Pose, PyTorch/TF без необходимости и данных

## Палитра
`#002FA7` `#001F6B` `#E6ECFF` `#F6F3EE` `#FFFFFF` `#1B1A17`
