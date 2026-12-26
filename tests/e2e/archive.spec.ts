import { expect, test } from "@playwright/test";
import articles from "../../src/data/articles.generated.json" with { type: "json" };

test("站点地图包含每篇刊物且无重复地址", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBeTruthy();
  const paths = [...(await response.text()).matchAll(/<loc>(.*?)<\/loc>/g)]
    .map(match => decodeURIComponent(new URL(match[1]).pathname));
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths.filter(path => path.startsWith("/articles/") && path !== "/articles/").sort())
    .toEqual(articles.map(article => decodeURIComponent(article.path)).sort());
});

test("长图文预留图片高度，滚动后加载末图", async ({ page }) => {
  const article = articles.find(item => item.slug === "高二下学期晚会")!;
  let release!: () => void;
  const loading = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/assets/article-images/**", async route => {
    await loading;
    await route.continue();
  });
  await page.goto(article.path, { waitUntil: "domcontentloaded" });
  const images = page.locator(".localized-article-body img");
  const height = () => page.locator(".localized-article-body").evaluate((el: HTMLElement) => el.offsetHeight);
  const before = await height();
  release();
  expect(await images.evaluateAll(items => items.every(img =>
    img.matches('[width][height][loading="lazy"][decoding="async"]')
  ))).toBe(true);
  await images.first().scrollIntoViewIfNeeded();
  await expect.poll(() => images.first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await height()).toBe(before);
  await expect(images.last()).toHaveJSProperty("naturalWidth", 0);
  await images.last().scrollIntoViewIfNeeded();
  await expect.poll(() => images.last().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("寄语保存失败保留输入，成功后只保留最近二十条并可删除", async ({ page }) => {
  await page.goto("/new-year-2027/");
  await page.evaluate(() => {
    localStorage.class612_ny2027_wishes = JSON.stringify(Array.from({length: 20}, (_, i) =>
      ({ author: "同学", text: "心愿" + i })));
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== "class612_ny2027_wishes") return save.call(this, key, value);
      Storage.prototype.setItem = save;
      throw new DOMException("Quota", "QuotaExceededError");
    };
  });
  const cards = page.locator("[data-personal-wish]");
  const message = page.locator("#ny-wish-text");
  const submit = page.locator("#ny-wish-form button");
  await page.fill("#ny-wish-author", "同学");
  await message.fill("新年快乐");
  await submit.click();
  await expect(page.locator("#ny-wish-status")).toContainText("保存失败");
  await expect(message).toHaveValue("新年快乐");
  await expect(cards).toHaveCount(0);
  await submit.click();
  await expect(cards).toHaveCount(20);
  await expect(cards.last()).toContainText("心愿1");
  await page.reload();
  await expect(cards.first()).toContainText("新年快乐");
  page.once("dialog", dialog => dialog.accept());
  await cards.first().getByRole("button").click();
  await page.reload();
  await expect(cards).toHaveCount(19);
  await expect(cards.first()).toContainText("心愿19");
});
