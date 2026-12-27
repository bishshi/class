import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function download(page: Page, type: string) {
  const pending = page.waitForEvent("download");
  await page.locator("#save-card").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(new RegExp(`^612-${type}-[0-9]+[.]png$`));
  const png = await readFile(await file.path());
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  return png;
}

test("首页纪念卡入口、相册、本机照片和留言下载", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("制作纪念卡", { exact: true })).toHaveAttribute("href", "/cards/");
  await page.goto("/cards/");
  await expect(page.locator("#save-card")).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const album = await download(page, "photo");
  await page.locator("#file").setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: Buffer.from("oops") });
  await expect(page.locator("#card-status")).toContainText("读取失败");
  await expect(page.locator("#save-card")).toBeDisabled();
  await page.locator("#file").setInputFiles("public/assets/article-images/24d43b3869036a9c.webp");
  expect((await download(page, "photo")).equals(album)).toBe(false);
  await page.locator('[data-mode="message"]').click();
  await page.locator("#caption").fill("   ");
  await expect(page.locator("#save-card")).toBeDisabled();
  await page.locator("#caption").fill("同学\n".repeat(12));
  await expect(page.locator("#card-status")).toContainText("超出");
  await page.locator("#caption").fill("再见，老同学！".repeat(8));
  await download(page, "message");
  await page.locator('[data-mode="score"]').click();
  await expect(page.locator("#no-score")).toBeVisible();
  await expect(page.locator("#save-card")).toBeDisabled();
});

test("成绩页保留原分享图，纪念卡只使用分数", async ({ page }) => {
  await page.goto("/exam/");
  await page.locator("#candidate-name").fill("测试同学");
  await page.locator("#admission-number").fill("123456789012");
  const toggle = page.locator("[data-score-toggle]");
  if (await toggle.isVisible()) await toggle.click();
  await page.locator(".score-submit").click();
  await expect(page.locator("#result-title")).toContainText("测试同学");
  await expect(page.locator("#result-total")).toHaveText("0");
  await expect(page.locator("#name-penalty")).toHaveText("-26");
  await expect(page.locator("#floor-note")).toBeVisible();
  const original = page.waitForEvent("download");
  await page.locator("#download-share").click();
  expect((await original).suggestedFilename()).toContain("612-score-");
  await page.getByText("制作成绩纪念卡").click();
  await expect(page.locator('[data-mode="score"]')).toHaveAttribute("aria-pressed", "true");
  const first = await download(page, "score");
  await page.evaluate(() => {
    const { total, totalMax } = JSON.parse(sessionStorage.examResult).score;
    sessionStorage.setItem("examResult", JSON.stringify({ score: { total, totalMax } }));
  });
  await page.locator("#caption").dispatchEvent("input");
  expect((await download(page, "score")).equals(first)).toBe(true);
  await page.evaluate(() => sessionStorage.setItem("examResult", "{"));
  await page.locator('[data-mode="score"]').click();
  await expect(page.locator("#save-card")).toBeDisabled();
});

test("更换照片保留手写寄语，手机首屏显示完整预览", async ({ page, isMobile }) => {
  await page.goto("/cards/");
  await expect(page.locator("#save-card")).toBeEnabled();
  if (isMobile) await expect(page.locator("#card")).toBeInViewport({ ratio: 1 });
  const caption = page.locator("#caption");
  const album = page.locator("#album");
  const original = await album.inputValue();
  await caption.fill("那年夏天");
  await album.selectOption("");
  await expect(caption).toHaveValue("那年夏天");
  await page.locator("#file").setInputFiles("public/assets/article-images/24d43b3869036a9c.webp");
  await expect(page.locator("#save-card")).toBeEnabled();
  await expect(caption).toHaveValue("那年夏天");
  await page.locator('[data-mode="message"]').click();
  await page.locator('[data-mode="photo"]').click();
  await album.selectOption(original);
  await expect(caption).toHaveValue("那年夏天");
});

test("无效成绩回到空状态且不允许下载", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/exam/result/");
  for (const value of ["{", "{}", '{"candidate":{},"score":{"total":0,"totalMax":100}}']) {
    await page.evaluate(raw => sessionStorage.setItem("examResult", raw), value);
    await page.reload();
    await expect(page.locator("#result-empty")).toBeVisible();
    await expect(page.locator("#download-share")).toBeHidden();
  }
  expect(errors).toEqual([]);
});
