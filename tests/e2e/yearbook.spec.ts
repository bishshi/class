import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", route => route.abort());
});

test("春节弹窗按北京时间开放，关闭后当天不重复展示", async ({ page }) => {
  const dialog = page.locator("#ny-2027-dialog");
  await page.clock.install({ time: new Date("2027-01-21T22:00:00+08:00") });
  await page.clock.pauseAt(new Date("2027-01-21T23:59:00+08:00"));
  await page.goto("/");
  await page.clock.runFor(500);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".ny-home-card")).toHaveAttribute("href", "/new-year-2027/");

  await page.clock.fastForward(60_000);
  await page.reload();
  await page.clock.runFor(500);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.clock.runFor(500);
  await expect(dialog).not.toBeVisible();

  await page.clock.fastForward(30 * 86400000 - 60_000);
  await page.reload();
  await page.clock.runFor(500);
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(60_000);
  await page.reload();
  await page.clock.runFor(500);
  await expect(dialog).not.toBeVisible();
});

test("首页离校天数按北京时间更新，四个入口排为两列", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2024-06-08T16:01:00Z"));
  await page.goto("/");
  await expect(page.locator(".hero [data-days-since]")).toHaveText("1");
  const rows = await page.locator(".hero-actions .button").evaluateAll(items =>
    items.map(item => item.getBoundingClientRect().top)
  );
  expect(rows).toHaveLength(4);
  expect(rows[0]).toBe(rows[1]);
  expect(rows[2]).toBe(rows[3]);
  expect(rows[0]).toBeLessThan(rows[2]);
});
