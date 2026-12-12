# LIVE_INTERACTIVE_IMPLEMENTATION_BRIEF_V3

**База:** `3d03be8`. План принят условно после A1–A15.  
**Цель:** довести interactive Live MVP до 10/10 без fake videos и без смешивания object/action training.

## Порядок

1. **Fix pin in captures**
   - `apps/api/src/routes.ts:1173` — в `from_fid` ветке вызвать `ring.pin(first.wall_ms, 10min)` до чтения.
   - Acceptance A5.

2. **Live object width/height**
   - `027_live_bridge.sql`: `width`, `height` в `live_object_annotations`.
   - `routes.ts` POST object: брать `frame.meta.w/h`.
   - `live-export` использовать DB width/height, не config.
   - Acceptance A10.

3. **Action to-dataset materialization**
   - `POST /live-annotations/action/:id/to-dataset` → enqueue `materialize_live_action`.
   - Job: pin/capture from start/end fid → `videos(synthetic=1, path_key=mp4)` → `analyze_video` → `poses/<id>.jsonl` → `annotations` → `dataset_items`.
   - Statuses `pending/running/done/error` в `live_action_annotations.materialize_status`.
   - `dataset_items` only after pose file exists.
   - Acceptance A11.

4. **Object export/training**
   - `GET /datasets/:id/live-export` already; add `category` map and `frame_key`.
   - `tools/python/prepare_object_dataset.py`: COCO → YOLO/MediaPipe dataset.
   - `tools/python/train_detector.py`: optional local training (MediaPipe Model Maker); model registry `.tflite`.
   - Do not modify `train_baseline`.
   - Acceptance A10.

5. **LiveStage v3**
   - Pinch zoom (pointer/touch), two-finger pan.
   - Move/resize/delete selected bbox; undo via `supersedes_id`/PATCH.
   - Frame step ±1, keyboard shortcuts.
   - Mobile bottom sheet (current fixed panel).
   - Action overlay markers on scrubber.
   - Acceptance A2/A3/A6/A12/A13.

6. **Security/permissions**
   - `permissions.ts` / route checks: barista 403 for live annotations/captures/to-dataset.
   - audit on confirm/reject/to-dataset.
   - Acceptance A14.

7. **Tests/DoD**
   - Unit: bbox validation, coordinate round-trip, deny-list, capture schema variants, pin clamp.
   - Integration: object→dataset_live_items/export; action→capture→video→poses→annotations→dataset_items; reload.
   - E2E: pause→bbox→label→action→clip→to-dataset; mobile manual iOS/Android.
   - Perf: 15 fps/20 boxes p95 <16 ms.
   - `npm run build`, `npm test`, `./scripts/check.sh`, CHANGELOG.

## Files

| Area | Files |
|------|-------|
| DB | `migrations/027_live_bridge.sql`, `db.ts` |
| API | `routes.ts`, `schemas.ts`, `handlers.ts`, `jobs.ts` |
| Object export | `tools/python/prepare_object_dataset.py`, `train_detector.py` |
| UI | `components/LiveStage.tsx`, `pages/Live.tsx`, `lib/api.ts` |
| Tests | `api.test.ts`, `activity/coordinate`, e2e Live |

## Не делать

Masks, WebRTC required, full NLE, multi-cam, cloud, face-id, `source=live`, JPEG in `videos`, object rows in `dataset_items`.

## Definition of Done

A1–A15 зелёные; object export содержит frame_key + width/height; action job создаёт pose JSONL и `dataset_items`; barista 403; build/test/check green.
