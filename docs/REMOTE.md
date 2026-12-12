# Удалённый доступ

Приложение остаётся на `127.0.0.1:8000`. Наружу публикуется не порт, а VPN-сеть.

## Почему не проброс порта

PIN — не замена TLS и сетевой авторизации. Публичный `:8000` с MJPEG/API/аудио
нельзя выставлять в интернет. Текущая модель: Hono + PIN + роли; после hardening
PIN закрывает весь `/api/*` и `/stream`, но этого недостаточно для интернета.

## Вариант A: WireGuard (self-hosted)

1. Поднимите WireGuard на VPS/роутере, выдайте по ключу владельцу и серверу.
2. Разрешите в firewall только UDP-порт WireGuard.
3. Сервер с Studio остаётся в `127.0.0.1:8000`; доступ — через `wg0` адрес.
4. В `.env` задайте `AUTH_SECRET` (стабильный) и `OWNER_PIN`/`MANAGER_PIN`.

## Вариант B: Tailscale

1. Установите Tailscale на машину со Studio и на телефон владельца.
2. ACL: только владелец/менеджер; теги `tag:studio`, `tag:owner`.
3. Studio слушает localhost; Tailscale Serve/Funnel **не включать** для видео/аудио.
4. Данные не покидают машину; control plane — только координация.

## TLS

Если используется reverse proxy (Caddy/nginx) внутри VPN:
- терминация TLS на прокси;
- передавайте `X-Forwarded-Proto: https`;
- cookie с `Secure` включать только при HTTPS;
- HSTS — после проверки.

## Мобильный доступ

- Studio адаптивна; `manifest.webmanifest` позволяет «Добавить на экран».
- Live — MJPEG (просто, но трафик) или WebRTC/HLS из go2rtc; не через облако.
- Алерты — локальные (ntfy/Gotify) или push без внешнего inference.

## Что проверить

- `ss -ltnp` — порт 8000 слушает только localhost.
- С телефона без VPN `http://<ip>:8000` недоступен.
- С VPN `/api/v1/health` 200, `/api/v1/system` требует PIN.
- 6 неверных PIN с одного IP → 429.
