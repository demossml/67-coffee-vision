# Резюме: интерактивный Live (1 страница)

**Commit архива:** `b50d7f24d633a1b047b78759fbc352fe83f18052` (2026-12-12)  
**Продукт:** EdgeVision Studio — локальный, domain-agnostic, без распознавания личности.

## Сейчас
Live = MJPEG `<img>` + пауза на кадр ring buffer + scrub по fid + маркер + клип фиксированных 20 с + Mirage/story.  
BBox API есть только для `video_id`; UI live-разметки, zoom/pan, mobile gestures и связи bbox→dataset **нет**.  
Опора: `RingBuffer`, `captures`, `markers`, `object_catalog`, `activity_windows`, datasets, active-learning settings.

## Минимальный профессиональный сценарий
1. Смотреть live (Mac / телефон).  
2. Пауза → стабильный кадр из ring.  
3. Zoom/pan/fit.  
4. Выделить bbox (normalized 0..1).  
5. Контекст (RMB / long-press): класс, действие, заметка, трек, в датасет.  
6. In/out → evidence MP4 из ring (как текущий capture).  
7. Связка object + action + clip + frame → dataset → локальное обучение.  

Без облака, без ломки ядра, без full NLE.

## Техвыбор
| Тема | Решение |
|------|---------|
| Транспорт | MJPEG + ring JPEG; WebRTC опционально позже |
| Stage | LiveStage (transform/canvas), не Premiere |
| Координаты | Normalized bbox only |
| Данные | Новые live_* таблицы; video annotations не ломаем |
| Клип | Расширить POST /captures (интервал + links) |
| Masks | Не в MVP |
| Mobile | Pinch, long-press sheet, bottom bar ≥44px |

## Спринт 1 (MVP)
LiveStage zoom/pan · draft bbox · live-annotation API · context/sheet · capture from–to · to-dataset bridge · mobile basics.  

**Не брать:** masks, multi-user RT, full track editor, WebRTC-обязательность, audio-in-Live, тяжёлый timeline.

## Приёмка (кратко)
Пауза ≤300 ms · bbox error ≤1% после zoom · persist после reload · клип = запрошенный интервал · только local API · dataset item появляется · клавиатура + крупные touch targets.

## Документы
- `LIVE_INTERACTIVE_RESEARCH.md` — факты кода, конкуренты, tradeoffs, API, roadmap, acceptance  
- `LIVE_INTERACTIVE_DECISIONS.md` — 15 ADR  
- `LIVE_INTERACTIVE_OPEN_QUESTIONS.md` — вопросы + defaults  

**Итог:** нарастить interactive surface поверх уже работающего ring/capture/catalog/dataset контура — это кратчайший путь к «остановить → приблизить → разметить → клип → обучение» на Mac и телефоне.
