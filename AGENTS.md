# EdgeVision Studio — правила для агентов и разработчиков

Универсальная локальная платформа компьютерного зрения на MediaPipe.
Домен-агностична: никаких отраслевых допущений (кофейня, ритейл и т.д.).

## Архитектура (не ломать)

- **apps/web** — React Studio (Vite + Tailwind + shadcn)
- **apps/api** — Hono + node:sqlite, единственная точка HTTP
- **packages/shared** — контракты, диапазоны настроек, DEFAULT_CLASSES (generic)
- **tools/python** — только CLI-инструменты MediaPipe / OpenCV / sklearn
  (stream_worker, analyze_video, train_baseline). **Нет HTTP-сервера на Python.**

Воркер камеры ↔ API: stdin/stdout (JPEG + #META# JSON).

## Принципы

1. Всё локально. Кадры и биометрия не уходят в облако.
2. Не распознавать личность. person_id / track_id анонимны.
3. Результат модели ≠ факт: detected / uncertain / confirmed / rejected.
4. Максимум настроек вынесено в shared + Settings UI + runtime PATCH.
5. MediaPipe используется полностью: Pose + Hand + (опционально) Face.
6. Активное обучение и объяснения — first-class: novelty, uncertainty, explanation text.
7. Не добавлять отраслевую бизнес-логику в ядро (чеки, смены, сверка и т.п.).
   Такие модули, если нужны, должны быть плагинами / отдельными страницами.

## Порядок работы

Перед изменениями:
1. Прочитать этот файл и README.md.
2. Изучить packages/shared и текущие диапазоны настроек.
3. Не удалять рабочий код без явной необходимости.

После изменений:
1. `npm run build` и `./scripts/check.sh`.
2. Проверить `/api/v1/health` и основные экраны.
3. Обновить CHANGELOG.md.

## Модели MediaPipe

По умолчанию ожидаются в `models/`:
- `pose_landmarker_lite.task` (обязательна)
- `hand_landmarker.task` (рекомендуется)
- `face_landmarker.task` (опционально)

Скачивание — в `scripts/setup.sh`. Не тянуть Full/Heavy без явного запроса пользователя.

## Ограничения

- Нет Docker / Cloudflare / облачных inference API для видео.
- Python только tools.
- Не вести 24/7 непрерывную запись без явного клипа/загрузки.
