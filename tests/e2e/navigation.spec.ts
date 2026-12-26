import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", route => route.abort());
  await page.goto("/gallery/");
});

test("菜单收起时跳过链接，展开后支持键盘关闭和焦点移出", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const toggle = page.locator(".nav-toggle");
  const nav = page.locator("#site-nav");
  await toggle.focus();
  await page.keyboard.press("Tab");
  await expect(nav.locator(":focus")).toHaveCount(0);
  await toggle.press("Enter");
  await page.keyboard.press("Tab");
  await expect(nav.locator("a").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(nav).toBeHidden();
  await toggle.press("Enter");
  await nav.locator("a").last().press("Tab");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("main :focus")).toHaveCount(1);
});

test("横屏时菜单最后一项可以滚动到视口内", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 320 });
  await page.locator(".nav-toggle").click();
  const last = page.locator("#site-nav a").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(page.locator("#site-nav")).toBeVisible();
  await expect(page.locator('#site-nav [aria-current="page"]')).toHaveAttribute("href", "/gallery/");
});
