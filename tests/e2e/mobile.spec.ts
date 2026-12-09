import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("мобильное меню открывает разделы", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Меню" })).toBeVisible();

  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("link", { name: "Смены" }).click();
  await expect(page).toHaveURL(/\/shifts$/);
  await expect(page.getByRole("heading", { name: "Смены" })).toBeVisible();
});

test("настройки доступны на мобильном и без горизонтального скролла", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("link", { name: "Настройки" }).first().click();
  await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("очередь проверки открывается на мобильном", async ({ page }) => {
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Очередь проверки" })).toBeVisible();
});

test("нижняя навигация ведёт в ключевые разделы", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Сверка" }).click();
  await expect(page).toHaveURL(/\/reconciliation$/);
  await expect(page.getByRole("heading", { name: "Сверка" })).toBeVisible();

  await page.getByRole("link", { name: "Настройки" }).last().click();
  await expect(page).toHaveURL(/\/settings$/);
});
