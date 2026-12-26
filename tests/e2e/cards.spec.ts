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
  await page.locator("#file").setInputFiles("public/assets/wechat-archive/wechat-145.webp");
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
  await page.addInitScript(() => {
    sessionStorage.setItem("examResult", JSON.stringify({
      candidate: { name: "测试同学", admissionNumber: "ID-PRIVATE", seatNumber: "SEAT-PRIVATE" },
      score: { total: 0, totalMax: 100 }, breakdown: {}
    }));
  });
  await page.goto("/exam/result/");
  const original = page.waitForEvent("download");
  await page.locator("#download-share").click();
  expect((await original).suggestedFilename()).toContain("612-score-");
  await page.getByText("制作成绩纪念卡").click();
  await expect(page.locator('[data-mode="score"]')).toHaveAttribute("aria-pressed", "true");
  const first = await download(page, "score");
  await page.evaluate(() => {
    sessionStorage.setItem("examResult", JSON.stringify({ score: { total: 0, totalMax: 100 } }));
  });
  await page.locator("#caption").dispatchEvent("input");
  expect((await download(page, "score")).equals(first)).toBe(true);
  await page.evaluate(() => sessionStorage.setItem("examResult", "{"));
  await page.locator('[data-mode="score"]').click();
  await expect(page.locator("#save-card")).toBeDisabled();
});
