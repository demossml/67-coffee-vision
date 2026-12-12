# LIVE_INTERACTIVE_DECISIONS_V3

**База:** `3d03be8`. Статус: Proposed / ready for approval.

## ADR-001 — Транспорт: MJPEG + ring JPEG
MJPEG остаётся primary; pause берёт кадр из ring по fid. WebRTC — optional preview, не замена pause. Причина: frame-accurate разметка и уже работающий pipeline.

## ADR-002 — Pin на паузе и на capture
UI пиннит ring при pause; capture пиннит **до** `range` в обеих ветках (ms и fid). TTL 10 мин, refresh при открытом draft. Причина: ring eviction.

## ADR-003 — Bbox normalized 0..1
API/БД хранят `[x1,y1,x2,y2]` 0..1, валидируют x2>x1, y2>y1. Причина: независимость от разрешения и zoom.

## ADR-004 — Отдельные live-таблицы
`live_object_annotations`, `live_action_annotations`; `object_annotations.video_id` не трогаем. Причина: не ломать video pipeline.

## ADR-005 — Object dataset через `dataset_live_items`
Object bbox не идёт в `dataset_items` (FK на annotations). Object sample хранится в `dataset_live_items` с `frame_key`; экспорт COCO/YOLO. Причина: нет fake video/JPEG в videos.

## ADR-006 — Action dataset через materialized MP4
Action: ring → capture MP4 → `videos(synthetic=1)` → `analyze_video` → `poses/<id>.jsonl` → `annotations` → `dataset_items`. Причина: `train_baseline` читает pose JSONL.

## ADR-007 — Никакого JPEG в `videos.path_key`
JPEG кадра живёт в `dataset_live_items.frame_key`/blob. В `videos` только MP4. Причина: Library/ffprobe/analyze ожидают видео.

## ADR-008 — `synthetic=1`, не `source=live`
В `videos` нет поля source; используем существующий `synthetic` + camera_id/source_id. Причина: не выдумывать колонку.

## ADR-009 — Action в MVP
Action annotation — часть основного сценария, не v1. Причина: пользовательский запрос «взял телефон/холдер».

## ADR-010 — Pin endpoint существует
`POST /sources/:id/buffer/pin` уже есть; gap — captures/UI. V3 требует подключить.

## ADR-011 — Canvas 2D overlay
Bbox/selection на canvas 2D, transform через CSS. Не SVG/WebGL для MVP. Причина: hit-test и мобильная стоимость.

## ADR-012 — Object/action versioning
`version` + `supersedes_id` + audit log на confirm/reject/to-dataset. Причина: существующий паттерн annotations.

## ADR-013 — Роли из кода
owner/manager/barista; barista read-only; manager не меняет settings/PIN. Причина: `auth.ts:4`, `permissions.ts`.

## ADR-014 — Mobile: pointer events, pinch в v1
`touch-action:none`; long-press sheet; pinch zoom; targets ≥44. Не native app. Причина: PWA и единый код.

## ADR-015 — Evidence editor, не Premiere
In/out + single clip + bbox/action. Никаких multi-track/VFX. Причина: scope и CPU.

## ADR-016 — Object training отдельный
`train_baseline` не используется для object detection. Нужен `train_detector` + COCO exporter; модель регистрируется как `.tflite`. Причина: текущий `train_baseline` pose-only.

## ADR-017 — Ошибки materialization видимы
Action to-dataset создаёт job; при ошибке capture/analyze job status=error, dataset_items не появляется. Причина: не создавать битые samples.
