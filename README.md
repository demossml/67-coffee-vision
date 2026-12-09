# 6.7 COFFEE VISION STUDIO

Локальная платформа компьютерного зрения для кофейни **6.7 COFFEE**.
Монорепозиторий на **Turbo**: веб и бэкенд — TypeScript, Python — только инструменты
распознавания (MediaPipe / sklearn), которые вызывает TypeScript.

| Слой | Технологии | Каталог |
|------|------------|---------|
| Studio (весь UI) | TypeScript, React, Vite, Tailwind, shadcn/ui | `apps/web` |
| API (весь бэкенд) | TypeScript, **Hono**, node:sqlite | `apps/api` |
| Общие контракты | TypeScript | `packages/shared` |
| Инструменты CV | Python: MediaPipe, OpenCV, scikit-learn (CLI) | `tools/python` |
| Данные | SQLite + файлы | `data/` |

Cloudflare, Docker и облачные API не используются. Всё работает локально.

## Структура

```
apps/
  api/        Hono: /api/v1, MJPEG, задания, запуск Python-инструментов
  web/        React + TypeScript (10 экранов, shadcn/ui)
packages/
  shared/     диапазоны настроек, классы действий, контракты
tools/
  python/     stream_worker.py, analyze_video.py, train_baseline.py, pose.py
data/         studio.db, videos, poses, thumbnails, models, exports
models/       pose_landmarker_lite.task
scripts/      setup.sh, run.sh, stop.sh, check.sh
turbo.json    пайплайн сборки (shared → api → web)
```

Python не содержит HTTP-сервера: воркер камеры общается с API по stdin/stdout
(JPEG-кадры + JSON-метрики), офлайн-анализ и обучение — CLI-вызовы из заданий API.

## Быстрый старт

```bash
./scripts/setup.sh     # venv для tools + npm workspaces + модель + turbo build
./scripts/run.sh       # http://127.0.0.1:8000  (API + статика Studio)
```

Разработка UI отдельно:

```bash
npm run dev            # turbo: Hono :8000 + Vite :5173 (proxy /api, /stream)
```

Остановка: `./scripts/stop.sh`

Камеры (для Live): go2rtc и `CAMERA1_URL`/`CAMERA2_URL` в окружении.
Без камер работают библиотека, разметка, датасеты и API.

## API

- `GET /api/v1/health`, `/system`, `/settings`, `/classes`, `/sources`
- `PATCH /api/v1/settings` — FPS анализа, JPEG, разрешение, FPS стрима (применяется на лету)
- `POST /api/v1/videos`, `POST /api/v1/videos/:id/analyze`, `GET /api/v1/videos/:id/poses`
- `GET /api/v1/sources/:id/stream` — MJPEG
- `GET /api/v1/events`, `PATCH /api/v1/events/:id`, `/events/:id/history`, `/events/batch`
- `POST /api/v1/events/:id/clip`, `GET /api/v1/clips`, `/clips/:id/file` — клипы вокруг событий
- `GET /api/v1/events/export.csv` — экспорт событий
- `GET/POST /api/v1/zones`, `DELETE /api/v1/zones/:id` — зоны и события входа/выхода
- `GET /api/v1/sources/:id/tracks`, `/tracks` — треки (IoU, стабильные ID)
- `POST /api/v1/pos/import`, `GET /api/v1/receipts` — чеки POS из локального JSON
- `POST /api/v1/reconciliations/run`, `GET /api/v1/reconciliations`, `PATCH /api/v1/reconciliations/:id`
- `GET /api/v1/reports/reconciliation` — наблюдаемые интервалы и отчёт
- `GET/POST /api/v1/shifts`, `PATCH /api/v1/shifts/:id`, `/shifts/:id/summary`
- `GET /api/v1/alerts`, `POST /api/v1/alerts/run`, `PATCH /api/v1/alerts/:id/ack`
- `GET /api/v1/active-learning`, `/metrics`, `/datasets/:id/coverage`
- `POST /api/v1/maintenance/retention` — dry-run по умолчанию
- `POST /api/v1/auth/login` — PIN-доступ (если заданы `OWNER_PIN`/`MANAGER_PIN`/`BARISTA_PIN`)
- `POST /api/v1/assistant/query` — локальный детерминированный AI-помощник
  (ответ с периодом, основаниями, уверенностью и ограничениями)
- Документация: http://127.0.0.1:8000/api/docs

## Экраны Studio

Dashboard, Live, События, Библиотека, Разметка, Датасеты, Модели, Обучение,
Evaluation, Аналитика, AI-помощник, Камеры, Зоны, Чеки, Сверка, Смены,
Уведомления, Очередь проверки, Настройки. На мобильном — нижняя панель
(Dashboard, Live, События, Сверка, Настройки) и полное меню в бургере.

## Проверка

```bash
npm run build                                  # Turbo: shared, api, web
curl -s http://127.0.0.1:8000/api/v1/health
./scripts/check.sh
```

## Документация

- [Отчёт о приватности](docs/PRIVACY_REPORT.md)
- [Нагрузочный тест MJPEG](docs/LOAD_TEST.md)

- `AGENTS.md` — правила работы и структура
- `docs/PRIVACY.md`, `docs/INSTALLATION.md`
- `PROJECT_BLUEPRINT.md` — исторический blueprint (этап 1)
- `docs/research/` — конкурентное и UX-исследование, бизнес-логика, продуктовая
  спецификация, дизайн-система, дорожная карта, отчёт о внедрении и
  `IMPLEMENTATION_PLAN.md` — пошаговый план внедрения (задачи, библиотеки, тесты)
