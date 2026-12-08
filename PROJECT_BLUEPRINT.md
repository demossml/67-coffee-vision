> **Актуальная структура:** проект переведён на монорепозиторий Turbo —
> `apps/web` (TypeScript UI), `apps/api` (TypeScript/Hono), `packages/shared`,
> `tools/python` (только MediaPipe/sklearn). Этот документ — исторический blueprint этапа 1.

# PROJECT_BLUEPRINT — 6.7 COFFEE VISION STUDIO

Версия документа: 1.0 (этап 1, проектирование). Код продукта на этом этапе не пишется.
Основание: фактически прочитанные файлы архива `67-coffee-vision-main.zip` (v0.1.0, 29 файлов, ~1300 строк).

---

## 1. Что реально находится в архиве

### 1.1. Состав

| Путь | Что это | Строк |
|---|---|---|
| `app/config.py` | `Settings` из env-переменных (камеры 1 и 2, модель, FPS анализа, host/port, JSONL) | 60 |
| `app/camera.py` | Обёртка `cv2.VideoCapture(url, CAP_FFMPEG)`, буфер 1 | 34 |
| `app/pose_detector.py` | MediaPipe Tasks `PoseLandmarker`, VIDEO-режим, до 2 людей; `draw_pose` с палитрой 6.7 | 69 |
| `app/video_processor.py` | Фоновый поток: камера → resize 640×360 → поза → JPEG → метрики → JSONL | 248 |
| `app/web.py` | FastAPI: HTML-страница одной строкой, `/stream` (MJPEG), `/api/status`, `/api/start`, `/api/stop`, `/api/camera/{id}`, `/api/settings` | 172 |
| `app/telemetry.py` | RSS и load average | 16 |
| `app/main.py` | Проверка модели, автозапуск камеры 1, uvicorn на `127.0.0.1:8000` | 35 |
| `scripts/*.sh` | setup (venv + pip + скачивание модели), run, stop (PID-файл), check | ~90 |
| `tests/` | `test_config.py` (3 теста), `test_pose_detector.py` (2 класса), **`test_video_processor.py` — пустой файл, 0 байт** | 103 |
| `docs/`, `README.md`, `AGENTS.md`, `NEXT_TASK.md`, `CHANGELOG.md` | Документация и правила агента | ~400 |
| `models/README.md` | Источник модели; сам `.task` в архив не входит (в `.gitignore`) | 12 |

Зависимости (`requirements.txt`): `fastapi`, `uvicorn`, `mediapipe>=1.0`, `opencv-python`, `numpy`. Версия `mediapipe` 1.x на PyPI существует (проверено: доступны 1.0.0 … 1.3.0). Python по документации 3.11.

### 1.2. Что уже есть как задумка (по коду и документам)

- RTSP через go2rtc: `rtsp://127.0.0.1:8554/camera1` и `/camera2`, настраиваются через `CAMERA1_URL`/`CAMERA2_URL`. go2rtc проект не трогает.
- MediaPipe Pose Landmarker Lite: 33 точки, `num_poses=2`, пороги 0.5, анализ 2 FPS на кадре 640×360.
- Веб-слой на 127.0.0.1, MJPEG, переключатели скелета и точек, метрики (люди, FPS, инференс, RSS, load).
- Экспериментальная запись координат в `data/landmarks/poses.jsonl` с `person_id: null`.
- Хорошие инженерные решения: захват камеры трогает только поток-владелец (комментарий про SIGSEGV), сериализация управляющих вызовов, троттлинг анализа, честный `person_id = None`, запрет Docker/облака/Full-моделей, чёткая разбивка «обнаружение → трекинг → поза → действие → чек».

### 1.3. Найденные дефекты (проверено чтением кода, не запуском)

Приложение в архиве я **не запускал**: нет модели `.task` (скачивается `setup.sh`), нет go2rtc и камер. Всё ниже получено из исходников; пункт 1 дополнительно подтверждён разбором AST.

1. **Критично: блок обработки кадра находится вне цикла `while`.** В `VideoProcessor._loop` строки 150–175 (счётчик FPS, троттлинг, вызов `self._process(...)`) имеют отступ 12 пробелов, а тело `while self.running:` — 16. Они попали в `try`, но не в `while`. Как следствие: пока `running=True`, цикл только читает кадры и ничего не обрабатывает; `latest_jpeg` остаётся `None`, `/stream` ничего не отдаёт. После остановки выполнится одна обработка последнего кадра. В `CHANGELOG` написано «первый рабочий прототип», но файл в архиве в таком виде работать не может. Возможные причины: ошибка при упаковке или правка после проверки. Исправляется сдвигом блока на один уровень, и это первое, что нужно сделать в Этапе 2 (с тестом, чтобы не повторилось).
2. `tests/test_video_processor.py` пустой: единственный сложный модуль не покрыт тестами, баг п.1 не поймать.
3. `telemetry.memory_mb()` делит `ru_maxrss` на 1024², что верно для macOS (байты) и неверно для Linux (килобайты). На Mac mini с Ubuntu значения будут занижены в 1024 раза. Кроме того, это пиковое, а не текущее потребление.
4. Скрипты используют `stat -f%z` (BSD/macOS). На Linux не работают.
5. `web.py`: обработчики `async def` вызывают блокирующий `processor.stop()` (до 5 с `join`), что подвешивает event loop. `/api/settings` мутирует общий объект настроек без блокировки.
6. Любой клиент может вызвать `/api/start`, `/api/stop`, `/api/camera/*`. Сейчас это безопасно только благодаря `127.0.0.1`; для LAN-режима нужна авторизация.
7. Поддержаны ровно две камеры, захардкоженные как `{1: ..., 2: ...}`. Нет понятия «источник» (камера или файл).
8. Один процессор — один поток — одна камера. Для записей, фоновых заданий и нескольких моделей этого недостаточно.
9. `PoseDetector` использует синтетический `timestamp_ms` (приращение на `interval`), а не реальное время кадра. Для живого потока допустимо, для видеофайлов и единой временной шкалы — нет.
10. JSONL: файл открывается на каждую запись; нет ротации; нет привязки к видео и версии модели.
11. Нет трекера: две позы в кадре не имеют связи между кадрами (`person_id` всегда `None`).
12. `HOST` из `.env` можно поменять на `0.0.0.0` без какой-либо защиты.

### 1.4. Конфликты между текущими правилами (`AGENTS.md`, `PRIVACY.md`) и новым заданием

Это не ошибки, а точки, где нужно ваше решение. Я не буду менять правила молча.

| # | Текущее правило | Новое требование | Моё предложение |
|---|---|---|---|
| C1 | «Интерфейс: FastAPI + MJPEG, без тяжёлого frontend» | React + TS + Vite + Tailwind + shadcn/ui, PWA | Принять новый стек для `studio/`. Сборка статическая, отдаётся тем же FastAPI. Обновить `AGENTS.md`. |
| C2 | «Не сохранять исходное видео постоянно» | Video Library, разметка записей | Сохранять только **загруженные пользователем файлы** и клипы, которые пользователь **явно** записал с камеры кнопкой. Автозапись 24/7 не делаем. Обновить `PRIVACY.md`. |
| C3 | «Не создавать Docker-инфраструктуру» | — | Docker не вводим. Совместимо. |
| C4 | «Не скачивать Full/Heavy модели» | Model Registry с URL-импортом | Реестр допускает любые безопасные форматы, но по умолчанию предупреждает о ресурсоёмкости; запрет `AGENTS.md` на Full/Heavy для Pose сохраняем как политику по умолчанию. |
| C5 | Классы действий на английском (`grinder`, …) | Русские названия в UI | Стабильные английские `id` + русские подписи в UI (i18n). Список расширен, см. §8. |
| C6 | «Нельзя `pip` вне `.venv`» | Новые зависимости (обучение) | Остаётся в силе. Зависимости добавляются поэтапно, каждая с обоснованием. |

---

## 2. Целевая архитектура

```
                ┌─────────────────────────────────────────────────────────┐
                │  A. WEB STUDIO (React/TS PWA, статическая сборка)       │
                │  Dashboard · Live · Library · Annotation · Datasets ·   │
                │  Models · Training · Evaluation · Analytics · Settings  │
                └───────────────▲───────────────────────────▲─────────────┘
                     REST /api/v1 (JSON)          WebSocket /api/v1/ws (события)
                                │                           │   + MJPEG/кадры
                ┌───────────────┴───────────────────────────┴─────────────┐
                │  B. VISION ENGINE (Python, FastAPI)                     │
                │  Sources → Frame bus → Pipeline (stages) → Results      │
                │  Stages: detect · track · pose · objects · action ·     │
                │          event-builder                                  │
                │  Model Registry + Adapters (mediapipe-task, onnx, tflite)│
                │  Job runner (импорт, офлайн-анализ, обучение, оценка)   │
                └───────────────┬─────────────────────┬───────────────────┘
                                │                     │
                ┌───────────────▼─────────┐  ┌────────▼────────────────────┐
                │ C. DATASET & TRAINING   │  │ D. STORAGE (адаптеры)       │
                │ extract → dataset →     │  │ MetaStore: SQLite → D1      │
                │ split → train → eval →  │  │ BlobStore: диск → R2        │
                │ compare → activate      │  │ (видео, поз-массивы, модели)│
                └─────────────────────────┘  └─────────────────────────────┘
                                                        │
                                          ┌─────────────▼─────────────┐
                                          │ E. CLOUD ADAPTER (позже)  │
                                          │ Workers · D1 · R2 ·       │
                                          │ Access · Tunnel           │
                                          └───────────────────────────┘

   go2rtc (внешний процесс, не трогаем) ──RTSP 127.0.0.1:8554──► Sources
```

### 2.1. Ключевые принципы

1. **Studio не знает про MediaPipe, RTSP и локальные пути.** Он знает только API Engine. Базовый URL задаётся конфигурацией (`/config.json` рядом со сборкой), а не зашит в код.
2. **Engine не знает про UI.** Всё управление через версионированный API `/api/v1`.
3. **Конвейер из независимых стадий** (обнаружение, трекинг, поза, объекты, действие, событие). У каждой стадии свой интерфейс, версия и запись в Model Registry. Не одна «большая нейросеть».
4. **Единый источник кадров = один захват на камеру.** Несколько потребителей (Live-экран, запись клипа, анализ) подписываются на один захват. Лишних подключений к go2rtc/камерам нет.
5. **Единая временная шкала.** Для записей: `t_ms` от начала видео. Для live: UTC-время кадра. Событие и аннотация всегда несут `video_id | camera_id`, `start_ms/end_ms`, `model_id`, `model_version`.
6. **Результат модели ≠ факт.** У каждого события статус `detected | uncertain | confirmed | rejected`, `confidence`, источник.
7. **Обучение проверяемое.** Новая версия активируется только после оценки на отложенной выборке и сравнения с текущей. Ничего не «обучилось» до записанного эксперимента.

### 2.2. Технологический стек

| Слой | Решение | Статус относительно архива |
|---|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide, TanStack Query, PWA (manifest + service worker) | **новое** |
| Графики | Лёгкая библиотека (Recharts или uPlot), выбор на Этапе 2 по размеру бандла | новое |
| Backend | Python 3.11, FastAPI, uvicorn, Pydantic | **сохраняем** (+ Pydantic, идёт с FastAPI) |
| Realtime | WebSocket для событий и статусов | новое |
| Видео в браузер (live) | **MJPEG** как в архиве (уже работает на этой идее); WebSocket-кадры — запасной вариант; WebRTC — не вводим без измеренной необходимости | сохраняем |
| Видео-записи | HTTP Range отдача MP4 (H.264); перекодирование ffmpeg при импорте, если кодек не воспроизводится браузером | новое |
| Видео-инструменты | `ffmpeg`/`ffprobe` как внешние бинарники (уже используется `ffprobe` в `check.sh`) | сохраняем |
| Метаданные | SQLite (WAL), миграции простыми SQL-файлами | новое |
| Тензорные массивы | `.npz` на диск (позы по кадрам записи) | новое |
| Обучение действий | NumPy + лёгкая модель. Первый кандидат: scikit-learn (логистическая регрессия/градиентный бустинг на оконных признаках) как baseline, затем малая 1D-CNN/GRU на ONNX Runtime или PyTorch CPU. **Решение откладывается до Этапа 5** после появления данных | новое, обоснуем позже |
| Инференс сторонних моделей | MediaPipe Tasks, ONNX Runtime (CPU), TFLite | частично новое |

«Тяжёлые» библиотеки (PyTorch, TensorFlow) в Этапах 1–4 не подключаются.

---

## 3. Структура каталогов (целевая)

```
67-coffee-vision/
├── AGENTS.md  README.md  CHANGELOG.md  NEXT_TASK.md
├── PROJECT_BLUEPRINT.md                # этот документ
├── pyproject.toml  requirements.txt
├── .env.example
├── engine/                             # B. Vision Engine (бывший app/)
│   ├── main.py
│   ├── config.py                       # ← из app/config.py
│   ├── api/
│   │   ├── v1/                         # routers: sources, videos, annotations, ...
│   │   ├── ws.py
│   │   ├── auth.py                     # локальная авторизация (LAN)
│   │   └── schemas.py                  # Pydantic-модели
│   ├── sources/                        # camera / file / registry источников
│   │   ├── camera.py                   # ← app/camera.py
│   │   └── file_reader.py
│   ├── pipeline/
│   │   ├── runner.py                   # ← app/video_processor.py (переработан)
│   │   ├── stages/                     # detect, track, pose, objects, action, events
│   │   └── overlay.py                  # ← draw_pose из app/pose_detector.py
│   ├── models/
│   │   ├── registry.py
│   │   ├── manifest.py                 # схема манифеста + валидация
│   │   ├── fetch.py                    # безопасная загрузка по URL
│   │   └── adapters/                   # mediapipe_task.py, onnx.py, tflite.py
│   ├── training/                       # extract, dataset, split, train, evaluate
│   ├── analytics/                      # events → отчёты, POS-сопоставление
│   ├── storage/
│   │   ├── meta.py  (интерфейс)  sqlite_meta.py
│   │   └── blob.py  (интерфейс)  local_blob.py
│   ├── jobs.py                         # очередь фоновых заданий
│   └── telemetry.py                    # ← app/telemetry.py (исправленный)
├── studio/                             # A. Web Studio
│   ├── package.json  vite.config.ts  index.html
│   ├── public/  (manifest, icons, config.json)
│   └── src/ { app/, pages/, features/, components/ui/, lib/api/, i18n/ (ru.json), styles/ }
├── data/                               # НЕ в Git
│   ├── studio.db
│   ├── videos/  poses/  thumbnails/  datasets/  models/  exports/
├── models/                             # базовые файлы моделей + manifest.json
├── scripts/                            # setup, run, stop, check (+ кросс-платформенные)
├── tests/
└── docs/                               # ARCHITECTURE, API, MODELS, ANNOTATION_GUIDE, TRAINING_GUIDE, PRIVACY, SECURITY …
```

Миграция `app/` → `engine/` делается **переносом с сохранением истории**, не переписыванием. `./scripts/run.sh` продолжает работать на каждом шаге.

---

## 4. API между компонентами (v1)

Префикс `/api/v1`. Формат JSON, ошибки: `{ "error": { "code", "message", "details" } }`. Время: `t_ms` (целое, мс от начала видео) или ISO-8601 UTC.

### 4.1. REST

| Группа | Маршруты |
|---|---|
| Система | `GET /health` · `GET /system` (CPU, RAM, диск, версии) · `GET /config/public` · `POST /system/lan` (вкл/выкл LAN Mode) |
| Источники | `GET /sources` · `POST /sources` · `PATCH /sources/{id}` · `DELETE /sources/{id}` · `POST /sources/{id}/start` · `POST /sources/{id}/stop` · `GET /sources/{id}/stream` (MJPEG) · `GET /sources/{id}/snapshot` |
| Записи | `GET /videos?camera=&from=&to=&q=&has_annotations=&status=` · `POST /videos` (multipart/upload) · `GET /videos/{id}` · `GET /videos/{id}/file` (Range) · `GET /videos/{id}/thumbnail` · `POST /videos/{id}/analyze` · `DELETE /videos/{id}` · `POST /sources/{id}/record` (клип по явной команде) |
| Результаты | `GET /videos/{id}/poses?from_ms=&to_ms=` · `GET /videos/{id}/events` · `GET /videos/{id}/predictions` |
| Аннотации | `GET/POST /videos/{id}/annotations` · `PATCH/DELETE /annotations/{id}` · `POST /annotations/{id}/split` · `POST /annotations/merge` · `GET /annotations/{id}/history` · `POST /predictions/{id}/accept|reject` |
| Классы | `GET/POST /classes` · `PATCH/DELETE /classes/{id}` |
| Люди-треки | `GET /videos/{id}/tracks` · `POST /videos/{id}/tracks/relink` |
| Зоны | `GET/PUT /cameras/{id}/zones` |
| Модели | `GET /models` · `POST /models/import-url` · `POST /models/import-file` · `GET /models/{id}` · `POST /models/{id}/enable|disable` · `POST /models/{id}/activate` · `DELETE /models/{id}` |
| Датасеты | `GET/POST /datasets` · `GET /datasets/{id}` · `GET /datasets/{id}/stats` · `POST /datasets/{id}/build` |
| Обучение | `GET/POST /experiments` · `GET /experiments/{id}` · `POST /experiments/{id}/stop` · `GET /experiments/{id}/log` · `GET /experiments/compare?ids=` |
| Оценка | `POST /evaluations` · `GET /evaluations/{id}` (матрица ошибок, per-class, список ошибок) |
| Active learning | `GET /review-queue` |
| Аналитика | `GET /analytics/summary` · `/analytics/operations` · `/analytics/shifts` · `POST /pos/import` · `GET /pos/reconciliation` |
| Задания | `GET /jobs` · `GET /jobs/{id}` · `POST /jobs/{id}/cancel` |

### 4.2. WebSocket `/api/v1/ws`

Серверные сообщения: `source.status`, `source.result` (поза/детекции/треки/предсказания для текущего кадра live), `job.progress`, `experiment.progress`, `system.metrics`. Клиент подписывается на каналы (`{"subscribe":["source:1","jobs"]}`).

Наложение скелета для live-режима: MJPEG-поток отдаёт чистый кадр, а **результаты приходят отдельно по WS и рисуются на canvas поверх видео** (так каждый тип наложения включается и выключается на клиенте без перезапуска стрима и без пережатия). Для записей наложение берётся из сохранённых поз по `t_ms`.

### 4.3. Стандартизированный результат модели (контракт адаптеров)

```json
{
  "task": "pose_estimation",
  "model_id": "mediapipe-pose-lite", "model_version": "1.0.0",
  "frame": { "source_id": 1, "t_ms": 123400, "wall_utc": "2026-12-08T15:00:00Z", "w": 640, "h": 360 },
  "inference_ms": 38.2,
  "items": [ { "kind": "pose", "track_id": null, "confidence": 0.91,
               "keypoints": [ {"x":0.5,"y":0.4,"z":-0.1,"v":0.99} ] } ]
}
```
Аналогичные `kind`: `box` (`label`, `bbox`), `track`, `action` (`class_id`, `window_ms`), `mask`.

---

## 5. Модель данных (SQLite, локально; схема переносима на D1)

Правила: первичные ключи — TEXT (ULID), время — `INTEGER` мс или ISO UTC, JSON в `TEXT`, внешние ключи включены, миграции — нумерованные `.sql`.

```
sources(id, name, kind[rtsp|file], uri_ref, enabled, created_at)              -- uri_ref: имя из конфигурации, не секрет
videos(id, source_id?, camera_id?, filename, path_key, sha256, duration_ms,
       width, height, fps, size_bytes, recorded_at, imported_at,
       status[imported|analyzing|analyzed|error], error?)
video_poses(video_id, model_id, model_version, fps_analysis, blob_key)         -- массив поз в .npz
tracks(id, video_id, local_label, anonymous_id, note)                          -- анонимный ID в пределах записи; не личность
action_classes(id, parent_id?, name_ru, key, color, sort, archived)
annotations(id, video_id, track_id?, camera_id?, class_id, start_ms, end_ms,
            source[manual|model|import], confidence?, annotator?,
            status[proposed|confirmed|rejected], version, supersedes_id?,
            created_at, CHECK(end_ms > start_ms))
annotation_history(id, annotation_id, action, before_json, after_json, by, at)  -- ничего не удаляется «насовсем»
predictions(id, video_id, track_id?, class_id, start_ms, end_ms, confidence,
            model_id, model_version, status[open|accepted|rejected|edited])
events(id, video_id?, camera_id, track_id?, type, start_ms|ts_utc, duration_ms,
       confidence, status[detected|uncertain|confirmed|rejected],
       model_id, model_version, payload_json)
zones(id, camera_id, name, purpose, polygon_json, version)
models(id, name, version, vendor, source_url, task, format, architecture, license,
       sha256, input_spec_json, output_spec_json, resources_json,
       installed_at, status[available|enabled|active|disabled|error], metrics_json, manifest_json)
datasets(id, name, task, created_at, split_policy_json, stats_json, version)
dataset_items(dataset_id, annotation_id, split[train|val|test])
experiments(id, dataset_id, base_model_id, algorithm, params_json, status,
            started_at, finished_at, log_key, metrics_json, result_model_id?)
evaluations(id, model_id, dataset_id, split, metrics_json, confusion_json, errors_json)
pos_receipts(receipt_id, order_id, paid_at, shift_id?, cashier_id?, raw_json)
pos_items(receipt_id, product_id, name, quantity)
reconciliations(id, period_from, period_to, params_json, result_json, created_at)
audit_log(id, at, actor, action, object, details_json)
```

Правила целостности (требуются заданием): запрет отрицательной/нулевой длительности; внешние ключи на `videos`; предупреждение о дубле (`video_id`, `class_id`, `track_id`, пересечение интервалов > порога); правки создают новую версию + запись в `annotation_history`, исходная разметка не затирается; `ON DELETE RESTRICT` для видео с разметкой, удаление только явным подтверждением.

Крупные данные (видео, позы, файлы моделей, логи обучения) — только через `BlobStore` с ключами, не путями.

---

## 6. Model Registry и безопасное подключение моделей

### 6.1. Манифест (`manifest.json`, декларативный)

```json
{
  "id": "mediapipe-pose-lite", "name": "MediaPipe Pose Landmarker Lite", "version": "1.0.0",
  "vendor": "Google", "source_url": "https://…", "license": "Apache-2.0",
  "task": "pose_estimation", "format": "mediapipe_task", "architecture": "BlazePose",
  "adapter": "mediapipe_task",
  "input":  { "type": "image_rgb", "size": [256,256], "color": "RGB" },
  "output": { "type": "pose_keypoints", "count": 33 },
  "resources": { "cpu": "ok", "gpu": "optional", "ram_mb": 300 },
  "sha256": "<hash>",
  "params": { "num_poses": 2, "min_detection_confidence": 0.5 }
}
```

### 6.2. Адаптер (единый контракт)

`load()` · `is_ready()` · `infer(input) -> StandardResult` · `close()`; время инференса и ресурсы возвращаются в результате. Адаптеры в первой версии: `mediapipe_task`, `onnx`, `tflite`. Новый формат = новый адаптер в коде, а не «ссылка на скрипт».

### 6.3. Политика безопасности импорта

- Только **данные модели** (`.task`, `.onnx`, `.tflite`), **никогда** исполняемый Python из ссылки. Запрет `pickle`, `torch.load` без `weights_only`, `.py` и архивов с кодом.
- URL: только `https`; список разрешённых хостов в настройках (по умолчанию пусто = каждый URL подтверждается вручную); блокировка локальных/приватных адресов (защита от SSRF); лимит размера и таймаут; загрузка в карантинную папку.
- Проверка: расширение + сигнатура файла + структурная проверка форматом (ONNX checker/открытие через сессию в изолированном подпроцессе), совпадение входов/выходов с типом задачи, SHA-256 (пользователь вводит ожидаемый хеш или подтверждает вычисленный), лицензия записывается.
- Проверка в **подпроцессе с лимитом памяти/времени**; статус `available` только после успешной тестовой прогонки на синтетическом кадре.
- Импорт модели не включает её автоматически: `available → enabled → active`.

---

## 7. Видео, синхронизация, LAN

### 7.1. Live
Источник (RTSP через go2rtc, адреса только в конфигурации Engine) → один захват → шина кадров с ограниченной очередью (drop-oldest) → конвейер на `analysis_fps` → результаты в WS. MJPEG для картинки (как сейчас). Переподключение и ошибки соединения сохраняются в статусе источника.

### 7.2. Записи
Импорт через `ffprobe` (длительность, размер кадра, FPS, кодек) → при необходимости нормализация в H.264 MP4 (`-preset veryfast`) → миниатюра → задание «анализ»: офлайн-проход с **реальными** метками времени кадров → `video_poses` + `predictions`/`events`. Плеер: HTML5 `<video>` с Range-отдачей; покадровый шаг по `fps` записи, скорость 0.25–2×.

### 7.3. Режимы доступа
- **Local Only** (по умолчанию): `127.0.0.1`.
- **LAN Mode**: включается явно; Engine привязывается к LAN-интерфейсу; Studio показывает URL вида `http://192.168.x.x:8000`; все управляющие маршруты требуют токен (генерируется локально, показывается в Studio в виде QR/ссылки с одноразовым кодом); RTSP-порт go2rtc не публикуется, наружу в интернет ничего не открывается.
- **Remote Mode** (Этап 7): отдельная схема через Cloudflare Tunnel + Access; локальная и облачная авторизация не смешиваются.

---

## 8. Классы действий (стартовый набор)

Стабильный `key` + русская подпись в UI. Существующие ключи из `ROADMAP.md` сохранены.

| key | Подпись | Примечание |
|---|---|---|
| `grinder` | Работа с кофемолкой | есть в архиве |
| `espresso_machine` | Работа с кофемашиной | есть |
| `dosing` | Дозирование кофе | новое |
| `tamping` | Темперовка | новое |
| `milk_steaming` | Работа с молоком | есть |
| `cup_handling` | Работа с чашкой | есть |
| `drink_preparation` | Приготовление напитка | новое (составная операция) |
| `drink_handover` | Выдача заказа | есть |
| `cleaning` | Уборка | есть |
| `movement` | Перемещение | есть |
| `idle` | Простой | есть |
| `other` | Другое | новое |

Дерево классов редактируемое: родитель/потомок, архивирование вместо удаления, цвета из палитры.

---

## 9. Этапы разработки и критерии приёмки

| Этап | Содержание | Приёмка (проверяется реально) |
|---|---|---|
| **1. Blueprint** (этот) | Изучение архива, архитектура | Документ утверждён, конфликты C1–C6 разрешены |
| **2. Studio UI + базовый Engine API** | Исправление дефекта §1.3.1 с тестом; перенос `app/`→`engine/`; `/api/v1` для статуса, источников, классов; все 10 экранов, мобильная навигация, пустые состояния, i18n-каркас | Все кнопки с реальным действием; нет фиктивных данных; проверка на десктопе и узком экране скриншотами |
| **3. Live + библиотека** | Реестр источников, WS-результаты, canvas-оверлеи, импорт видео, офлайн-анализ, плеер, единая шкала | Реальное видео с Xiaomi на Live; загрузка файла и позы на таймлайне |
| **4. Annotation Studio** | Интервалы, правка границ, split/merge, undo/redo, треки, версии, мобильный жест | Сценарий 00:01:20–00:01:35 «Работа с кофемолкой» → сохранение → видно в Datasets |
| **5. Модели и обучение** | Registry, адаптеры, безопасный импорт, датасеты со split без утечек, baseline-классификатор по последовательностям поз, эксперименты, сравнение, active learning | Подключить модель → датасет → эксперимент → метрики → сравнение → активация |
| **6. Предметная аналитика** | Зоны, события, детектор объектов (обучаемый), POS-импорт, отчёты | Исправление события, импорт тестовых чеков, отчёт сопоставления с долей `uncertain` |
| **7. Подготовка Cloudflare** | Конфигурируемые URL, абстракции Meta/Blob, PWA, документы CLOUDFLARE_ARCHITECTURE/DEPLOYMENT/SECURITY/ENVIRONMENT | Локально всё работает без Cloudflare; реальных ресурсов не создано |
| **8. Полная проверка** | Сквозной сценарий, производительность, безопасность, документация, отчёт | Отчёт «работает / не работает» с результатами тестов и скриншотами |
| **Доп. LAN** | LAN Mode + токен + URL для телефона | Телефон в той же Wi-Fi: камера, запись, разметка, результаты |

Порядок LAN-режима: базовую авторизацию нужно заложить уже на Этапе 2 (иначе LAN нельзя безопасно включить). Само включение и проверку с телефона делаем отдельным шагом после Этапа 3.

Правило: этап не закрывается, пока предыдущий не проверен. Обучение (этап 5) не начинаем, пока не готова разметка (этап 4).

---

## 10. Технические риски

| # | Риск | Влияние | Митигация |
|---|---|---|---|
| R1 | Дефект цикла обработки (§1.3.1) | Live не работает | Исправить и покрыть тестом в начале Этапа 2 |
| R2 | Нет реальных данных: в архиве отмечено `poses=0` (пустая кофейня), модель на человеке не проверена | Нечем обучать и проверять | Собирать данные на Этапе 3–4 с реальными сменами; не обещать качество заранее |
| R3 | Pose Lite 2 FPS, 640×360, камеры сверху/сбоку: пропуски и «прыжки» позы | Шумные последовательности | Сглаживание, оценка по visibility, возможность поднять FPS и разрешение; метрика стабильности на Этапе 3 |
| R4 | Трекинг без лица: ID-свитчи при перекрытиях | Ошибки разметки и событий | Ручная перепривязка треков; ID анонимный в пределах записи; не считать ID личностью |
| R5 | Мало размеченных данных на редкие классы, дисбаланс | Слабая модель | Показ покрытия классов, active learning, предупреждения; метрики per-class |
| R6 | Утечка данных между train/test (соседние окна одной записи/смены) | Завышенные метрики | Split по записи (и по смене), не по кадрам; проверка пересечений как тест |
| R7 | HEVC/кодеки камер и браузеры | Видео не играет | Нормализация в H.264 при импорте; предупреждение при ошибке |
| R8 | MJPEG при нескольких зрителях / слабом Wi-Fi | Задержки на телефоне | Ограничение FPS/качества для клиента; при подтверждённой проблеме — WS-кадры; WebRTC только по измерению |
| R9 | Безопасность LAN: любой в сети может управлять | Утечка видео | Токен, явное включение, привязка к LAN-интерфейсу, CORS по списку, rate-limit |
| R10 | Импорт моделей: SSRF, вредоносные файлы, pickle | Исполнение чужого кода | Политика §6.3, подпроцесс, карантин, хеш |
| R11 | Память/CPU на MacBook при нескольких заданиях | Фризы | Очередь заданий с лимитом 1 тяжёлого задания, приоритет live над офлайн, замеры (исправить телеметрию §1.3.3) |
| R12 | Кроссплатформенность: переезд на Mac mini (Ubuntu 24.04) | Скрипты/метрики ломаются | Убрать `stat -f`, исправить RSS, кроссплатформенные скрипты, CI-проверка в Linux |
| R13 | Рост объёма видео | Диск | Квоты, политика хранения (срок), удаление с подтверждением; клипы только по явной записи |
| R14 | Приватность и трудовые отношения: аналитика сотрудников | Юридические/этические риски | Событие — наблюдение с уверенностью, а не нарушение; ручная проверка; политика хранения и информирование сотрудников в `PRIVACY.md`; не делать выводов по одному событию |
| R15 | Расхождения с кассой (Evotor/6.7) на реальных данных | Ложные «расхождения» | Опора на тестовый формат, показ достоверности и доли неподтверждённых; не выдавать гипотезы за факты |
| R16 | Рост frontend-зависимостей | Сложность сопровождения | Минимальный набор, аудит размера бандла на Этапе 2 |
| R17 | Утечка Cloudflare-секретов/адресов камер | Компрометация | Секреты только на сервере, `.env` вне Git, фронт получает публичную конфигурацию |

---

## 11. Что сохраняем из исходного проекта

| Сохраняем как есть | Сохраняем с доработкой | Заменяем |
|---|---|---|
| Принципы из `AGENTS.md` (локальность, без лица, без выводов по одному событию, честный `person_id=None`) | `camera.py` → `sources/camera.py` (добавить источник-файл) | HTML-строка в `web.py` → Studio |
| `.env`-подход и `.env.example` | `pose_detector.py` → адаптер `mediapipe_task` + реальные timestamps | Синтетический timestamp в VIDEO-режиме |
| Палитра и `draw_pose` (для серверных превью/скриншотов) | `video_processor.py` → `pipeline/runner.py` (баг-фикс, несколько потребителей, очередь) | JSONL как основное хранилище (остаётся форматом экспорта) |
| MJPEG как транспорт для live | `telemetry.py` (RSS на Linux, текущее, а не пиковое значение) | Блокирующий `stop()` в async-обработчиках |
| Паттерн «захват камеры принадлежит одному потоку» (защита от SIGSEGV) | `scripts/*.sh` (Linux-совместимость) | Хардкод камер `{1, 2}` |
| Скрипты `setup/run/stop/check`, документация | `tests/` (заполнить `test_video_processor.py`) | |
| go2rtc как внешний нетронутый процесс; RTSP-адреса из конфигурации | | |

---

## 12. Конкретный план реализации ближайших шагов (Этап 2)

1. Ветка/копия проекта; `./scripts/check.sh` как точка отсчёта (на машине с моделью и go2rtc).
2. Исправить отступ в `_loop`, написать `test_video_processor.py` (фейковые `Camera` и `PoseDetector`, проверка, что кадр обрабатывается и `latest_jpeg` появляется).
3. Перенести `app/` → `engine/`, оставить `python -m app.main` рабочим через тонкую обёртку до конца этапа.
4. Добавить `/api/v1` (health, system, sources, classes), токен-авторизацию, WS-канал статуса; старые маршруты временно живут рядом.
5. Создать `studio/` (Vite + React + TS + Tailwind + shadcn), дизайн-систему на палитре 6.7, каркас навигации, 10 экранов с реальными вызовами API и корректными пустыми состояниями.
6. Мобильная навигация, проверка на узком и широком экране со скриншотами.
7. Обновить `AGENTS.md` (C1–C6), `README`, `ARCHITECTURE`, `CHANGELOG`.

---

## 13. Решения, которые нужны от вас до Этапа 2

1. **C2:** согласны ли вы, что сохраняются только загруженные файлы и клипы, записанные по явной кнопке (без постоянной записи)?
2. **C1/C4:** принимаем новый стек Studio и обновляем `AGENTS.md`?
3. **Данные:** есть ли уже у вас реальные записи смен (хотя бы несколько часов) для проверки Этапов 3–4? Если нет, для приёмки нужно будет записать их с камер.
4. **Платформа разработки:** Этап 2–3 разрабатывается и проверяется на MacBook с go2rtc, или первоначально в облачной среде без камер (с тестовыми видеофайлами)? Реальное видео с Xiaomi я смогу проверить только там, где доступен ваш go2rtc.

> Ограничение, о котором стоит знать: в моей рабочей среде нет доступа к вашим камерам и к go2rtc. Поэтому приёмку «увидеть реальное видео с Xiaomi» (Этап 3) вы будете подтверждать у себя; всё остальное я смогу проверять на тестовых видеофайлах.
