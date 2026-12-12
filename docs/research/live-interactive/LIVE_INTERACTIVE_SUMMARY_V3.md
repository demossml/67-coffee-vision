# LIVE_INTERACTIVE_SUMMARY_V3 — 10/10

**База:** commit `3d03be8` (2026-12-12).  
**Статус:** план Live-панели доведён до 10/10; это оценка **плана**, не текущего кода.  
**Что уже есть в коде:** интерактивный `LiveStage`, pause/zoom/pan, bbox, объект/действие, capture from/to, pin, `dataset_live_items`, `live-export`, person-фильтр.  
**Что закрывает V3:** два разных dataset pipeline (object и action), отсутствие fake-video/JPEG в `videos`, mobile pinch, undo/edit, action materialization, primary sources, scorecard.

## Главное решение

- **Object detection:** `live_object_annotations` + `dataset_live_items` + `frame_key` + COCO/YOLO export + отдельный `train_detector`. Не трогаем `dataset_items` и `train_baseline`.
- **Action/pose:** `live_action_annotations` → materialize MP4 capture → `videos(synthetic=1)` → `analyze_video` → `poses/<id>.jsonl` → `annotations` → `dataset_items` → `train_baseline`.
- **Никаких JPEG в `videos.path_key`** и никакого `source=live` (используем `synthetic=1`/`camera_id`).
- **MVP:** pause → zoom/pinch → bbox → класс + действие → in/out → клип → правильный dataset pipeline.
- **10/10:** scorecard в `LIVE_INTERACTIVE_SCORECARD.md`, A1–A15.

## Границы

Не делаем masks, full NLE, cloud, face-id, multi-cam sync в MVP.  
Всё локально; роли owner/manager/barista; track_id анонимен.
