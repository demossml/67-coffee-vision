import { expect, test } from "@playwright/test";

const PAGES = [
  { path: "/", title: "Dashboard" },
  { path: "/live", title: "Live" },
  { path: "/events", title: "События" },
  { path: "/library", title: "Video Library" },
  { path: "/cameras", title: "Камеры" },
  { path: "/zones", title: "Зоны" },
  { path: "/receipts", title: "Чеки" },
  { path: "/reconciliation", title: "Сверка" },
  { path: "/shifts", title: "Смены" },
  { path: "/alerts", title: "Уведомления" },
  { path: "/review", title: "Очередь проверки" },
  { path: "/evaluation", title: "Evaluation" },
  { path: "/settings", title: "Настройки" },
];

for (const page of PAGES) {
  test(`страница ${page.path} открывается без ошибок`, async ({ page: browserPage }) => {
    const errors: string[] = [];
    browserPage.on("pageerror", (err) => errors.push(err.message));
    await browserPage.goto(page.path);
    await expect(browserPage.getByRole("heading", { name: page.title }).first()).toBeVisible();
    await expect(browserPage.getByText("Ошибка").first()).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("навигация переключает разделы", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Настройки" }).first().click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "Настройки" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Камеры" }).first().click();
  await expect(page).toHaveURL(/\/cameras$/);
  await expect(page.getByRole("heading", { name: "Камеры" }).first()).toBeVisible();
});

test("настройки показывают значения с сервера", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("FPS анализа поз").first()).toBeVisible();
  const slider = page.locator('[role="slider"]').first();
  await expect(slider).toBeVisible();
  const value = Number(await slider.getAttribute("aria-valuenow"));
  expect(value).toBeGreaterThan(0);
});
