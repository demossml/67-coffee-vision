# AI Video Audit — 6.7 COFFEE / EdgeVision Studio

Дата аудита: 2026-12-09. Код: локальная копия EdgeVision Studio, рабочее дерево после замены архива.

## 1. Фактическая среда (проверено командами)

| Параметр | Факт |
|---|---|
| ОС | macOS 27.3 (build 26C5056a), arm64 |
| CPU | 15 логических ядер (Apple Silicon) |
| RAM | 24 ГБ (25 769 803 776 байт) |
| Диск | 926 ГБ, свободно 75 ГБ (92% занято) |
| Node | v26.0.0 |
| Python | 3.11.15 (`.venv`) |
| ffmpeg | 8.1.1 |
| MediaPipe | `mediapipe>=1.0`, OpenCV >=4.9, numpy, scikit-learn |

ТЗ упоминает Ubuntu 24.04 / 8 ГБ. Это **не совпадает** с фактической машиной. Все замеры памяти и CPU в этом аудите относятся к macOS/24 ГБ; для Ubuntu 8 ГБ нужен отдельный прогон.

## 2. Архитектура

```
RTSP (go2rtc) → tools/python/stream_worker.py (cv2 + MediaPipe)
   stdout: [len][hdrLen][JSON][clean JPEG][burned JPEG]
   stderr: #META# JSON (fps, inference_ms, rss, errors)
        ↓
apps/api/src/live.ts  LiveBridge (на камеру) + WorkerPool
   RingBuffer → MJPEG /buffer/frame/:fid → captures (ffmpeg image2pipe)
        ↓
Hono routes.ts → node:sqlite (data/studio.db) → apps/web (React)
```

Один воркер на камеру, все модели используют **один** декодированный кадр. Повторного RTSP-подключения на модель нет.

## 3. Реестр модулей

| Модуль | Файл | Назначение | Вход | Выход | Переиспользовать | Менять |
|---|---|---|---|---|---|---|
| Camera worker | `tools/python/stream_worker.py` | RTSP→кадры→Pose/Hands/Objects→JPEG+meta | RTSP URL, env/команды | v2-кадры, `#META#` | да | да |
| Протокол | `tools/python/protocol.py` | v1/v2 кадры, Commands | JSON stdin | bytes stdout | да | да |
| Детекторы | `tools/python/pose.py` | Pose/Hand/Face wrappers | RGB | landmarks | да | да |
| Трекер | `tools/python/tracker.py` | IoU по bbox поз | bbox | track_id | да | да |
| Мост | `apps/api/src/live.ts` | spawn, парсинг, ring, watchdog | stdout | JPEG, meta, jobs | да | да |
| Ring | `apps/api/src/ringbuffer.ts` | RAM-буфер кадров | кадр | frame/meta/stats | да | да |
| Захваты | `apps/api/src/captures.ts` | JPEG→mp4 | ring frames | mp4 | да | да |
| События | `apps/api/src/index.ts` | zone enter/exit/dwell | tracks/zones | events | да | да |
| История | `apps/api/src/story.ts` | события+meta→текст | events, meta | items/text | да | да |
| API | `apps/api/src/routes.ts` | REST | HTTP | JSON/MJPEG | да | да |
| БД | `apps/api/src/db.ts` | схема и запросы | SQL | Row | да | да |
| UI Live | `apps/web/src/pages/Live.tsx` | поток, пауза, маркеры, настройки | API | React | да | да |
| UI Settings | `apps/web/src/pages/Settings.tsx` | видео/хранение | API | React | да | да |

## 4. База данных (migrations 001–011)

`videos`, `annotations`, `action_classes`, `models`, `datasets`, `dataset_items`, `experiments`, `events`, `zones`, `jobs`, `app_settings`, `sources`, `tracks`, `event_history`, `clips`, `receipts`, `reconciliations`, `shifts`, `alerts`, `captures`, `markers`, `overlays`, `event_policies`, `schema_migrations`.

Ключевые связи: `events.camera_id → sources.id`, `events.capture_id` (добавлено 011, не заполняется), `tracks(camera_id, track_key)`, `captures(camera_id, t0_ms)`.

## 5. API (фактически есть)

- `/api/v1/health`, `/system`, `/metrics`, `/settings`, `/config/public`
- `/sources` CRUD, `/sources/:id/start|stop|restart`, `/live`, `/buffer/frame/:fid`, `/buffer/meta`, `/buffer/pin`
- `/sources/:id/stream` (MJPEG), `/snapshot`, `/tracks`, `/story`
- `/markers`, `/captures`, `/captures/:id/file|meta`
- `/events`, `/events/:id/history`, `/events/batch`, `/events/:id/clip`, `/events/export.csv`
- `/zones`, `/videos`, `/annotations`, `/datasets`, `/datasets/:id/coverage`, `/experiments`
- `/pos/import`, `/receipts`, `/reconciliations`, `/reports/reconciliation`
- `/shifts`, `/alerts`, `/active-learning`, `/assistant/query`, `/pose-models`, `/sources/:id/pose-model`
- `/auth/login`

## 6. Конфигурация

`.env`: `CAMERA1_URL`, `CAMERA2_URL`, `MODEL_PATH`, `NUM_POSES`, `ANALYSIS_FPS`, `PROCESS_WIDTH/HEIGHT`, `STREAM_JPEG_QUALITY`, `STREAM_MAX_FPS`, `HOST`, `PORT`.
Дополнительно: `HANDS_ENABLED`, `OBJECTS_ENABLED`, `OBJECT_EVERY_N`, `NUM_HANDS`, `HAND_MIN_*`, `MP_DELEGATE`, `RING_SECONDS`, `RING_MAX_MB`, `WORKER_MAX_RSS_MB`, `SITE_ID`, `RETENTION_*`.
Runtime-настройки моделей: `num_poses`, `min_detection`, `min_presence`, `min_tracking`, `num_hands`, `hand_min_*`, `delegate` — через `/settings` и Live-панель, применяются перезапуском воркера камеры.

## 7. Найденные проблемы

1. **Ring слишком дорогой по памяти.** Замер: ~330 КБ/кадр (56 МБ за 11 с). При 128 МБ окно ~25–30 с. Clean-кадр кодируется quality потока и размером process; нужен отдельный review-размер/q≈70.
2. **Дублирование MJPEG.** `/stream` в `app.ts` и `/sources/:id/stream` в `routes.ts` — две реализации.
3. **Парсер stdout** делает `Buffer.concat` на каждый chunk — квадратичное копирование; нет лимита на размер незавершённого кадра и ресинхронизации.
4. **Пороги событий зашиты**: `DWELL_RULE_MS=60_000`, дебаунс 5 с в `index.ts`; гистерезис 2/4 кадра в `live.ts`.
5. **Нет привязки live-события к захвату**: `events.capture_id` пуст, автозахвата по `zone_dwell` нет.
6. **Face-модель скачивается, но воркер её не использует.** Нет размытия головы.
7. **Object Detector** работает по COCO-классам и пока без трекинга объектов; каденс `OBJECT_EVERY_N=5`.
8. **Нет временного слоя действий**: `story.ts` склеивает зоны/кисти/объекты, но нет эпизодов `took/moved/placed`.
9. **Нет аудио и VLM**: ни звуковых событий, ни описаний сцен языковой моделью.
10. **Модели не применяются для распознавания действий**: `train_baseline` есть, инференс классификатора в воркере отсутствует.
11. **Нет каталога моделей с метаданными**: `/pose-models` — список файлов, без статусов, режимов, ресурсов.
12. **Нет object-трекера**: треки только для поз (IoU), предметы не отслеживаются.
13. **Один event loop Node**: SQLite синхронный, MJPEG-циклы, парсинг кадров. При 2 камерах и 4 клиентах нужен backpressure.
14. **`WORKER_MAX_RSS_MB` по умолчанию 1500** — на 8 ГБ Ubuntu это многовато.

## 8. Ограничения оборудования и архитектуры

- Только CPU-инференс MediaPipe; GPU delegate зависит от платформы и сборки.
- 8 ГБ RAM в целевом Ubuntu: Pose+Hands+Objects одновременно и 2 камеры — риск OOM; нужны каденсы и лимиты.
- Нет 24/7-записи: ring в RAM, на диск только явные захваты.
- Python без HTTP-сервера.
- Без облака и внешних API по умолчанию.

## 9. Файлы, которые предлагается менять

`tools/python/stream_worker.py`, `protocol.py`, `pose.py`, `tracker.py`;
`apps/api/src/live.ts`, `ringbuffer.ts`, `captures.ts`, `story.ts`, `index.ts`, `routes.ts`, `db.ts`;
`apps/api/migrations/012_*.sql`;
`apps/web/src/pages/Live.tsx`, `Settings.tsx`, `apps/web/src/lib/api.ts`;
`packages/shared/src/index.ts`.

## 10. Файлы, которые не нужно менять

`apps/api/src/auth.ts`, `permissions.ts`, `assistant.ts` (ядро), `pos_import.ts`, `reconcile.ts`, `reports.ts`, `clips.ts` (офлайн-клипы), `blob.ts`, `jobs.ts`, `logger.ts`;
`apps/web/src/pages/{Events,Receipts,Reconciliation,Shifts,Alerts,ActiveLearning}.tsx`;
`scripts/{setup,run,stop,backup}.sh`; go2rtc и RTSP-конфиг.

## 11. Исследование моделей (кратко)

| Задача | Кандидат | Лицензия | Размер/память | Вердикт |
|---|---|---|---|---|
| Detect | MediaPipe EfficientDet-Lite0 | Apache-2.0 | ~4.5 МБ | уже используем, оставить |
| Detect | YOLOv8n / YOLO11n | **AGPL-3.0** | ~6 МБ | только при согласии на AGPL |
| Detect | RT-DETR / NanoDet | Apache | 20–60 МБ | P2, если COCO мало |
| Track | IoU/ByteTrack/OC-SORT | MIT/Apache | мс | ByteTrack — следующий шаг |
| Pose | MediaPipe Pose Lite | Apache | 5.8 МБ | есть |
| Hands | MediaPipe Hand | Apache | 7.8 МБ | есть |
| Face | MediaPipe Face | Apache | 3.8 МБ | только размытие |
| Actions | ST-GCN / CTR-GCN | research | 10–30 МБ | требует скелетных датасетов |
| Actions | X3D/TSM/MoViNet | Apache (torch/tf) | 20–80 МБ | тяжело для 8 ГБ |
| VLM | Qwen2.5-VL-3B, Moondream2 | Apache | 4–8 ГБ RAM | только эпизодически, не на каждый кадр |
| Audio | YAMNet | Apache | 4 МБ | P2, приватность |
| ASR | whisper.cpp | MIT | 40–200 МБ | P2, только по запросу |
| Runtime | ONNX Runtime | MIT | — | для не-MediaPipe моделей |

Ключевой вывод: MediaPipe закрывает perception (pose/hands/face/objects), но **не закрывает action recognition и VLM**. Для действий нужен собственный временной слой и лёгкий классификатор на признаках; VLM — опционально и только на подтверждённых эпизодах.

## 12. Целевая архитектура (этапы)

1. **Perception**: MediaPipe Tasks + каденсы, общий кадр, object tracking (ByteTrack-lite на IoU+цвет).
2. **Temporal**: окна 2 с, признаки (нормализация, кинематика, зоны, объекты), эпизоды.
3. **Decision**: EventGate (пороги, cooldown, merge), queue, human feedback.
4. **Description**: шаблонный текст по эпизодам; VLM только по запросу на clip.
5. **Audio**: отдельный процесс, opt-in, без постоянной записи.
6. **Learning**: kNN по подтверждённым окнам + периодический retrain.

## 13. Следующие шаги (порядок)

1. Ring budget: review 960×540, q70, лимит 8 МБ на кадр; замер.
2. Дедуп MJPEG, парсер stdout без `Buffer.concat`.
3. EventGate + политики вместо хардкода.
4. Object tracking и `interactions` → эпизоды `took/moved/placed`.
5. Story v3 по эпизодам, confidence, очередь проверки.
6. Аудио и VLM — только после стабилизации CPU/RAM.

## 14. Критерии приёмки (аудит)

- Аудит фиксирует реальные модули и ограничения.
- Ни один существующий API/экран не ломается.
- Все новые возможности выключены по умолчанию, кроме уже работающих Pose/Hands.
- Замеры памяти и CPU приложены к каждому этапу.
