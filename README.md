# 6.7 COFFEE VISION STUDIO

Локальная платформа CV для кофейни **6.7 COFFEE**.

## Стек

| Слой | Технологии | Обязательность |
|------|------------|----------------|
| **Studio (весь веб)** | TypeScript, React, Vite, Tailwind, **shadcn/ui** (Radix) | весь UI |
| **Vision Engine** | Python, FastAPI, MediaPipe, OpenCV | только камеры, позы, инференс, MJPEG |
| **Данные** | SQLite + диск `data/` | локально |

Cloudflare не используется.

## UI

- shadcn-компоненты: Button, Card, Slider, Switch, Input, Label, Badge, Separator, Skeleton
- Токены CSS variables (палитра 6.7)
- Шрифты: Inter + IBM Plex Mono
- Настройки: ползунки FPS / JPEG / разрешения

## Запуск

```bash
./scripts/setup.sh
./scripts/run.sh                 # Engine :8000
cd studio && npm install && npm run dev   # UI :5173
```

Или `cd studio && npm run build` — статика с того же :8000.
