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

test("相册张数与可查看的照片一致，待补充项排在照片之后", async ({ page }) => {
  await page.goto("/gallery/");
  const album = page.locator('.albums a[href="/gallery/candid/"]');
  const count = await album.locator(".album-count").innerText();
  await expect(album.locator("img")).toHaveAttribute("srcset", /gallery-thumbs/);
  await album.click();
  await expect(page).toHaveURL(/\/gallery\/candid\/$/);
  await expect(page.locator(".scrap-link")).toHaveCount(parseInt(count, 10));
  await expect(page.locator(".scrap-photo").first().locator(".scrap-link")).toBeVisible();
  await expect(page.locator(".scrap-photo").last()).toContainText("等待补充回忆");
});

test("时间线学年跳转、历史锚点、原图和日志入口", async ({ page }) => {
  await page.goto("/timeline/");
  await page.getByRole("link", { name: "高三", exact: true }).click();
  await expect(page).toHaveURL(/#grade-3$/);
  await expect(page.locator("#grade-3 h2")).toBeInViewport();
  await page.goto("/timeline/#moment-10");
  const event = page.locator("#moment-10");
  await expect(event.locator("h3")).toHaveText("百日誓师");
  await expect(event.locator("h3")).toBeInViewport();
  await event.locator("a").click();
  await expect(page.locator(".fancybox__container")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".fancybox__container")).toHaveCount(0);
  await page.getByRole("link", { name: /翻阅当天的班级日志/ }).click();
  await expect(page).toHaveURL(/\/articles\/2022_11_18\/$/);
});

test("手机首屏展示教室照片和回忆入口，内页直接露出内容", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-08T12:00:00+08:00"));
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto("/");
  await expect(page.locator(".hero-photo img")).toBeInViewport({ ratio: 0.95 });
  await expect(page.locator("#random-memory-button")).toBeInViewport({ ratio: 1 });

  await page.goto("/timeline/");
  await expect(page.locator("#moment-1")).toBeInViewport();
  await page.goto("/gallery/");
  await expect(page.locator(".albums a").first()).toBeInViewport({ ratio: 1 });
});
