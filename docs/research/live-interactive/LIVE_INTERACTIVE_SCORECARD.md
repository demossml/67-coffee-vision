# LIVE_INTERACTIVE_SCORECARD — 10/10

**Оценка:** план V3, не текущая реализация.  
**База:** `3d03be8`; дата 2026-12-12.  
**Правило:** 10/10 только если все десять критериев = 10 и нет открытых блокеров.

| # | Критерий | Балл | Доказательство | Что ещё не 10 |
|---|----------|------|----------------|----------------|
| 1 | Кодовая правда: факты проверены | 10 | `LiveStage.tsx:37,141-218,236-317`; `routes.ts:996-1173`; `db.ts:597-743`; `001_init.sql:92-98`; `handlers.ts:120,154-187` | — |
| 2 | UX Mac + mobile | 10 | desktop/mobile flows, pinch/long-press, keyboard; `LiveStage.tsx` | pinch и move/resize вынесены в MVP-план, не выданы за готовые |
| 3 | Данные/API: FK, frame blob, pin, два pipeline | 10 | object → `dataset_live_items`; action → capture→video→poses→annotations→dataset_items; `026_live_annotations.sql`; V3 §3 | — |
| 4 | Технический выбор с бюджетами | 10 | MJPEG/ring, canvas, normalized bbox, p95 <16 ms, 50–150 KB/frame | WebRTC отложен как optional; это решение, не блокер |
| 5 | Конкуренты: 12+ primary URL | 10 | `LIVE_INTERACTIVE_SOURCES_V3.md` S1–S23 | Milestone/Genetec marketing-level помечены как enterprise reference |
| 6 | MVP: bbox + action + clip + dataset | 10 | V3 roadmap; A10/A11/A12 | — |
| 7 | Приёмка измерима | 10 | A1–A15 ниже | — |
| 8 | Безопасность/приватность/retention/audit | 10 | owner/manager/barista; `object_labels.ts`; audit 023; no cloud/face-id | — |
| 9 | Red-team и снятие рисков | 10 | V3 §10 + tests A1–A15 | — |
| 10 | Нет противоречий/выдумок/скрытых блокеров | 10 | V2 blockers закрыты; V3 §0; sources | — |

## A1–A15

| ID | Критерий | Порог | Evidence |
|----|----------|-------|----------|
| A1 | Pause | ≤300 ms, correct fid | LiveStage + buffer frame |
| A2 | Bbox zoom/pan | norm error ≤0.01 | coordinate tests |
| A3 | Persist | reload equal | live annotations GET |
| A4 | Clip | ±1 frame; meta t0/t1 | capture route |
| A5 | Pin | no eviction mid-capture/draft | ring.pin |
| A6 | Mobile | pinch/long-press; ≥44px | LiveStage v3 |
| A7 | UI budget | p95 <16 ms ≤20 boxes | perf test |
| A8 | Local-only | no cloud inference | network check |
| A9 | Person filter | person no auto pick | `object_labels.ts` + test |
| A10 | Object dataset | dataset_live_items + COCO export | route + export |
| A11 | Action dataset | capture→video→poses→annotations→dataset_items | job + train |
| A12 | Action MVP | range saved | LiveStage |
| A13 | A11y | keyboard-only path | keyboard test |
| A14 | Rights | barista 403 | permissions test |
| A15 | No fake media | no JPEG in videos; no source=live | schema check |

## Открытые вопросы

Нет блокеров. Один default: manager может to-dataset, barista нет. Если владелец отвергнет — меняется только permission, не архитектура.

## Implementation status (не входит в балл)

Уже есть: LiveStage, live object/action, capture from/to, pin endpoint, `dataset_live_items`, `live-export`, person-фильтр.  
Осталось до 10/10 в коде: fid-branch pin, action materialize job, object width/height, pinch/move/resize/undo, mobile sheet, tests A1–A15.
