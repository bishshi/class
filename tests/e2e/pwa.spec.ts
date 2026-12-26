import { expect, test, type Page } from "@playwright/test";

async function install(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
    }
  });
}

test("首次安装后断网仍显示首页主图，无需预存周年页背景", async ({ page, context }) => {
  await install(page);
  expect(await page.evaluate(async () => !!await caches.match("/assets/campus-hero.png"))).toBe(false);
  const session = await context.newCDPSession(page);
  await session.send("Network.clearBrowserCache");
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-calendar-day="1"]')).toBeVisible();
  await expect.poll(() => page.locator('img[fetchpriority="high"]').evaluate(
    (img: HTMLImageElement) => img.naturalWidth
  )).toBeGreaterThan(0);
});

test("缓存写入超额时仍能在线打开纪念卡并加载照片", async ({ page, context }) => {
  await install(page);
  await context.serviceWorkers()[0].evaluate(() => {
    Cache.prototype.put = async () => { throw new DOMException("Quota", "QuotaExceededError"); };
  });
  await page.goto("/cards/");
  await expect(page.locator("#save-card")).toBeEnabled();
  await page.locator("#album").selectOption({ index: 1 });
  await expect(page.locator("#save-card")).toBeEnabled();
});
