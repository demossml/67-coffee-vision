# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mobile.spec.ts >> нижняя навигация ведёт в ключевые разделы
- Location: tests/e2e/mobile.spec.ts:33:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('link', { name: 'Сверка' })

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - region "Notifications alt+T"
  - banner [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]: EdgeVision Studio
      - generic [ref=e7]: VISION STUDIO
    - button "Меню" [ref=e8] [cursor=pointer]
  - main [ref=e10]:
    - generic [ref=e11]:
      - generic [ref=e13]:
        - heading "Dashboard" [level=1] [ref=e14]
        - paragraph [ref=e15]: Локальный Vision Engine · без Cloudflare
      - generic [ref=e16]:
        - heading "Требует внимания" [level=3] [ref=e18]
        - list [ref=e20]:
          - listitem [ref=e21]:
            - 'link "Экспериментов с ошибкой: 2 →" [ref=e22] [cursor=pointer]':
              - /url: /training
      - generic [ref=e23]:
        - generic [ref=e24]:
          - heading "Vision Engine" [level=3] [ref=e26]
          - generic [ref=e27]:
            - generic [ref=e28]:
              - generic [ref=e29]: Статус камеры
              - generic [ref=e30]: connected
            - generic [ref=e31]:
              - generic [ref=e32]: Модель
              - generic [ref=e33]: loaded
            - generic [ref=e34]:
              - generic [ref=e35]: Работает
              - generic [ref=e36]: да
            - generic [ref=e37]:
              - generic [ref=e38]: Людей в кадре
              - generic [ref=e39]: "1"
            - generic [ref=e40]:
              - generic [ref=e41]: FPS источника
              - generic [ref=e42]: "19.8"
            - generic [ref=e43]:
              - generic [ref=e44]: FPS анализа
              - generic [ref=e45]: "18.9"
            - generic [ref=e46]:
              - generic [ref=e47]: Инференс, мс
              - generic [ref=e48]: "14.2"
            - generic [ref=e49]:
              - generic [ref=e50]: RSS, МБ
              - generic [ref=e51]: "364.9"
            - generic [ref=e52]:
              - generic [ref=e53]: Load avg
              - generic [ref=e54]: "2.62"
        - generic [ref=e55]:
          - heading "Источники" [level=3] [ref=e57]
          - generic [ref=e58]:
            - list [ref=e59]:
              - listitem [ref=e60]:
                - generic [ref=e61]: Камера 1
                - generic [ref=e62]: connecting
              - listitem [ref=e63]:
                - generic [ref=e64]: Камера 2
                - generic [ref=e65]: connected
            - link "Открыть Live →" [ref=e66] [cursor=pointer]:
              - /url: /live
        - generic [ref=e67]:
          - heading "Модели" [level=3] [ref=e69]
          - list [ref=e71]:
            - listitem [ref=e72]:
              - generic [ref=e73]: MediaPipe Pose Landmarker Lite
              - generic [ref=e74]: pose_estimation · v1.0.0 · active
        - generic [ref=e75]:
          - heading "Записи и разметка" [level=3] [ref=e77]
          - generic [ref=e78]:
            - generic [ref=e79]:
              - generic [ref=e80]: Видео
              - generic [ref=e81]: "0"
            - generic [ref=e82]:
              - generic [ref=e83]: Аннотации
              - generic [ref=e84]: "0"
            - link "Библиотека →" [ref=e85] [cursor=pointer]:
              - /url: /library
        - generic [ref=e86]:
          - heading "Обучение" [level=3] [ref=e88]
          - generic [ref=e89]:
            - generic [ref=e90]:
              - generic [ref=e91]: Эксперименты
              - generic [ref=e92]: "2"
            - link "Training →" [ref=e93] [cursor=pointer]:
              - /url: /training
        - generic [ref=e94]:
          - heading "Режим" [level=3] [ref=e96]
          - generic [ref=e97]:
            - generic [ref=e98]:
              - generic [ref=e99]: Развёртывание
              - generic [ref=e100]: локальный компьютер
            - generic [ref=e101]:
              - generic [ref=e102]: MetaStore
              - generic [ref=e103]: SQLite (data/studio.db)
            - generic [ref=e104]:
              - generic [ref=e105]: BlobStore
              - generic [ref=e106]: диск data/
            - paragraph [ref=e107]: Cloudflare не используется.
  - navigation [ref=e108]:
    - link "Dashboard" [ref=e109] [cursor=pointer]:
      - /url: /
    - link "Live" [ref=e115] [cursor=pointer]:
      - /url: /live
    - link "События" [ref=e119] [cursor=pointer]:
      - /url: /events
    - link "Активное обучение" [ref=e122] [cursor=pointer]:
      - /url: /review
    - link "Настройки" [ref=e128] [cursor=pointer]:
      - /url: /settings
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test.use({ viewport: { width: 390, height: 844 } });
  4  | 
  5  | test("мобильное меню открывает разделы", async ({ page }) => {
  6  |   await page.goto("/");
  7  |   await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  8  |   await expect(page.getByRole("button", { name: "Меню" })).toBeVisible();
  9  | 
  10 |   await page.getByRole("button", { name: "Меню" }).click();
  11 |   await page.getByRole("link", { name: "Смены" }).click();
  12 |   await expect(page).toHaveURL(/\/shifts$/);
  13 |   await expect(page.getByRole("heading", { name: "Смены" })).toBeVisible();
  14 | });
  15 | 
  16 | test("настройки доступны на мобильном и без горизонтального скролла", async ({ page }) => {
  17 |   await page.goto("/");
  18 |   await page.getByRole("button", { name: "Меню" }).click();
  19 |   await page.getByRole("link", { name: "Настройки" }).first().click();
  20 |   await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
  21 | 
  22 |   const overflow = await page.evaluate(
  23 |     () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  24 |   );
  25 |   expect(overflow).toBeLessThanOrEqual(1);
  26 | });
  27 | 
  28 | test("очередь проверки открывается на мобильном", async ({ page }) => {
  29 |   await page.goto("/review");
  30 |   await expect(page.getByRole("heading", { name: "Очередь проверки" })).toBeVisible();
  31 | });
  32 | 
  33 | test("нижняя навигация ведёт в ключевые разделы", async ({ page }) => {
  34 |   await page.goto("/");
> 35 |   await page.getByRole("link", { name: "Сверка" }).click();
     |                                                    ^ Error: locator.click: Test timeout of 30000ms exceeded.
  36 |   await expect(page).toHaveURL(/\/reconciliation$/);
  37 |   await expect(page.getByRole("heading", { name: "Сверка" })).toBeVisible();
  38 | 
  39 |   await page.getByRole("link", { name: "Настройки" }).last().click();
  40 |   await expect(page).toHaveURL(/\/settings$/);
  41 | });
  42 | 
```