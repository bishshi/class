import { test, expect } from "@playwright/test";
import { onThisDayMemories } from "../../src/data/on-this-day";
import aliases from "../../src/data/image-aliases.json" with { type: "json" };

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.class612_ny2027_dialog_dismissed_date =
      new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
  });
  await page.route("https://**/*", route => route.abort());
});

test("回忆卡成组飞过，停在一张，重抽中关闭可回到首页", async ({ page }) => {
  await page.goto("/");
  const trigger = page.locator("#random-memory-button");
  await trigger.click();
  const deck = page.locator("#memory-draw .deck");
  await expect(deck.locator(".face").nth(2)).toBeAttached();
  await expect(deck.locator(".face").first()).not.toHaveCSS("transform", "none");
  await expect(page.getByRole("button", { name: "再抽一张" })).toBeVisible();
  await expect(deck.locator(".face")).toHaveCount(1);
  await page.getByRole("button", { name: "再抽一张" }).click();
  await expect(deck.locator(".face").nth(2)).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(deck.locator(".face")).toHaveCount(1);
});

test("减少动态效果时直接抽取，重抽不重复并可打开时间线", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/random-memory.json", route => route.fulfill({ json: [
    { type: "timeline", items: [1, 2].map(n => ({ title: "回忆" + n, href: "/timeline/#moment-" + n })) }
  ] }));
  await page.goto("/");
  await page.locator("#random-memory-button").click();
  const title = page.locator("#memory-draw [data-title]");
  await expect(title).toHaveText(/^回忆[12]$/);
  const first = await title.textContent();
  await page.getByRole("button", { name: "再抽一张" }).click();
  const next = first === "回忆1" ? 2 : 1;
  await expect(title).toHaveText("回忆" + next);
  await page.getByRole("button", { name: "回到那天" }).click();
  await expect(page).toHaveURL(new RegExp("/timeline/#moment-" + next + "$"));
});

test("抽到文章先预览，确认后才跳转", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const groups = await (await page.request.get("/api/random-memory.json")).json();
  const article = groups.find((group: { type: string }) => group.type === "article").items[0];
  await page.route("**/api/random-memory.json", route =>
    route.fulfill({ json: [{ type: "article", items: [article] }] })
  );
  await page.goto("/");
  await page.locator("#random-memory-button").click();
  await expect(page.locator("#memory-draw [data-title]")).toHaveText(article.title);
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "阅读文章" }).click();
  await expect(page).toHaveURL(article.href);
});

test("随机照片在中文查看器中打开并可关闭", async ({ page }) => {
  const href = Object.values(aliases)[1];
  await page.route("**/api/random-memory.json", route =>
    route.fulfill({ json: [{ type: "photo", items: [{ title: "毕业典礼", href }] }] })
  );
  await page.goto("/");
  await page.locator("#random-memory-button").click();
  await page.getByRole("button", { name: "查看原图" }).click();
  const viewer = page.locator(".fancybox__container");
  await expect(viewer.locator(`img[src="${href}"]:visible`)).toBeVisible();
  await viewer.getByRole("button", { name: "关闭", exact: true }).click({ timeout: 5000 });
  await expect(viewer).toHaveCount(0);
});

test("随机回忆首次失败后可重试，查看器不可用时回退到原生对话框", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/random-memory.json", route => ++calls === 1
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: [{ type: "photo", items: [{ title: "照片", href: Object.values(aliases)[1] }] }] }));
  const viewer = Promise.withResolvers<void>();
  await page.route("**/photo-viewer.*.js", async route => {
    await viewer.promise;
    await route.abort();
  });
  await page.goto("/");
  const button = page.locator("#random-memory-button");
  await button.click();
  await expect(page.locator("#random-memory-status")).toContainText("再试");
  const loading = page.waitForRequest("**/photo-viewer.*.js");
  await page.getByRole("button", { name: "重新抽取" }).click();
  const open = page.getByRole("button", { name: "查看原图" });
  await open.click();
  await loading;
  await expect(open).toBeDisabled();
  viewer.resolve();
  await expect(page.locator("#random-photo-dialog")).toBeVisible();
  await expect(page.locator("#memory-draw")).not.toBeVisible();
  expect(calls).toBe(2);
});

test("首页日历保留同日总数并按原顺序展示前六条", async ({ page }) => {
  const groups = Object.groupBy(onThisDayMemories, memory => memory.monthDay);
  const entries = Object.values(groups).filter(group => group !== undefined).sort((a, b) => b.length - a.length)[0];
  const [month, day] = entries[0].monthDay.split("-").map(Number);
  await page.goto("/");
  await page.locator("[data-calendar-month]").click();
  await page.locator("[data-calendar-month-select]").selectOption(String(month));
  await page.locator("[data-calendar-jump] button").click();
  const button = page.locator(`[data-calendar-day="${day}"]`);
  await expect(button).toHaveAttribute("data-memory-count", String(entries.length));
  await button.click();
  await expect(page.locator("[data-memory-summary]")).toContainText(`找到了 ${entries.length} 条`);
  await expect(page.locator(".memory-card strong")).toHaveText(entries.slice(0, 6).map(item => item.title));
});

test("首页文章封面延迟加载并在滚动后可见", async ({ page }) => {
  await page.goto("/");
  const cover = page.locator(".article-cover img").first();
  await expect(cover).toHaveAttribute("loading", "lazy");
  await cover.scrollIntoViewIfNeeded();
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("日历键盘跨月移动，选择后保留焦点", async ({ page }) => {
  await page.goto("/");
  const day = page.locator('[data-calendar-day="1"]');
  await day.press("ArrowLeft");
  await expect(page.locator("[data-calendar-day]:focus")).toHaveText(/^(28|29|30|31)$/);
  await page.keyboard.press("ArrowRight");
  await expect(day).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const selected = page.locator('[data-calendar-day="8"]');
  await expect(selected).toBeFocused();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
});

test("窄屏答题卡关闭时跳过焦点，展开和关闭后焦点正确", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/exam/");
  const toggle = page.locator("[data-score-toggle]");
  await toggle.press("Tab");
  await expect(page.locator("#scorer :focus")).toHaveCount(0);
  await toggle.click();
  await expect(page.locator("[data-answer-jump]").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator("#scorer")).toHaveJSProperty("inert", false);
});

test("本地查看器按需加载，支持切换和退出", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", req => { if (req.url().includes("photo-viewer.")) requests.push(req.url()); });
  await page.goto("/anniversary/");
  expect(requests).toHaveLength(0);
  const photos = page.locator('[data-fancybox="anniversary-gallery"]');
  const nextPhoto = await photos.nth(1).getAttribute("href");
  await photos.first().click();
  await expect(page.locator(".fancybox__container")).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.keyboard.press("ArrowRight");
  const selected = page.locator(".fancybox__slide.is-selected img:visible");
  await expect(selected).toHaveAttribute("src", nextPhoto!);
  await page.keyboard.press("Escape");
  await expect(page.locator(".fancybox__container")).toHaveCount(0);
});

test("旧照片地址可访问，预缓存跳过查看器主体", async ({ request }) => {
  expect(await (await request.get("/sw.js")).text()).not.toMatch(/photo-viewer\.|fancybox[^/]*\.css/i);
  const [legacy, source] = Object.entries(aliases)[1];
  const oldFile = await request.get(legacy);
  expect(oldFile.ok()).toBeTruthy();
  expect((await oldFile.body()).equals(await (await request.get(source)).body())).toBe(true);
});

test.describe("相册列表", () => {
  test.use({ deviceScaleFactor: 1 });
  test("按显示宽度加载缩略图，点击后展示原图", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", req => requests.push(new URL(req.url()).pathname));
    await page.goto("/gallery/bjrz/");
    const link = page.locator(".scrap-link").first();
    const original = await link.getAttribute("href");
    expect(original).toMatch(/^\/assets\//);
    const image = link.locator("img");
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) =>
      img.naturalWidth > 0 && img.currentSrc.includes("/gallery-thumbs/")
    )).toBe(true);
    expect(requests).not.toContain(original);
    await link.click();
    const full = page.locator(`.fancybox__slide img[src="${original}"]:visible`);
    await expect(full).toBeVisible();
    await expect.poll(() => full.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });
});
