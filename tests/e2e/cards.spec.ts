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
  await page.getByRole("textbox", { name: "卡片寄语" }).fill("   ");
  await expect(page.locator("#save-card")).toBeDisabled();
  await page.getByRole("textbox", { name: "卡片寄语" }).fill("同学\n".repeat(12));
  await expect(page.locator("#card-status")).toContainText("超出");
  await page.getByRole("textbox", { name: "卡片寄语" }).fill("再见，老同学！".repeat(8));
  await download(page, "message");
  await page.locator('[data-mode="score"]').click();
  await expect(page.locator("#no-score")).toBeVisible();
  await expect(page.locator("#save-card")).toBeDisabled();
});

test("成绩纪念卡显示考生信息并兼容只有分数的旧成绩", async ({ page }) => {
  await page.goto("/exam/");
  await page.locator("#candidate-name").fill("测试同学");
  await page.locator("#admission-number").fill("012345607");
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
  await page.addInitScript(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.id === "card") {
        if (args[0] === "综合素质检测模拟卷") this.canvas.dataset.text = "";
        this.canvas.dataset.text = (this.canvas.dataset.text ?? "") + args[0] + "|";
      }
      fill.apply(this, args);
    };
  });
  await page.getByText("制作成绩纪念卡").click();
  await expect(page.locator('[data-mode="score"]')).toHaveAttribute("aria-pressed", "true");
  const first = await download(page, "score");
  await expect(page.locator("#card")).toHaveAttribute("data-text", /姓名\|测试同学\|准考证号\|012345607\|座位号\|07\|/);
  const preview = await page.locator("#card").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  expect(first.equals(Buffer.from(preview.split(",")[1], "base64"))).toBe(true);
  const card = page.locator("#card");
  await expect(card).toHaveAttribute("data-text", /0 \/ 300\|/);
  await page.getByRole("switch", { name: "信息脱敏" }).check();
  await expect(card).toHaveAttribute("data-text", /姓名\|测\*{3}\|准考证号\|012\*{4}07\|座位号\|07\|/);
  const masked = await download(page, "score");
  const maskedPreview = await card.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  expect(masked.equals(Buffer.from(maskedPreview.split(",")[1], "base64"))).toBe(true);
  expect(masked.equals(first)).toBe(false);
  for (const name of ["姓名", "准考证号", "座位号"]) {
    const toggle = page.getByRole("switch", { name });
    await toggle.uncheck();
    await expect(card).not.toHaveAttribute("data-text", new RegExp(name));
  }
  const anonymous = await download(page, "score");
  await page.getByRole("switch", { name: "姓名" }).check();
  await page.getByRole("switch", { name: "信息脱敏" }).uncheck();
  await expect(card).toHaveAttribute("data-text", /姓名\|测试同学\|/);
  await expect(card).not.toHaveAttribute("data-text", /准考证号|座位号/);
  await page.evaluate(() => {
    const { total, totalMax } = JSON.parse(sessionStorage.examResult).score;
    sessionStorage.setItem("examResult", JSON.stringify({ score: { total, totalMax } }));
  });
  await page.getByRole("textbox", { name: "卡片寄语" }).dispatchEvent("input");
  expect((await download(page, "score")).equals(anonymous)).toBe(true);
  await page.evaluate(() => sessionStorage.setItem("examResult", "{"));
  await page.locator('[data-mode="score"]').click();
  await expect(page.locator("#save-card")).toBeDisabled();
});

test("更换照片保留手写寄语，手机首屏显示完整预览", async ({ page, isMobile }) => {
  await page.goto("/cards/");
  await expect(page.locator("#save-card")).toBeEnabled();
  if (isMobile) await expect(page.locator("#card")).toBeInViewport({ ratio: 1 });
  const caption = page.getByRole("textbox", { name: "卡片寄语" });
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
