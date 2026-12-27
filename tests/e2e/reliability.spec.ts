import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { examScoring } from "../../src/data/exam";

test.use({ serviceWorkers: "block" });

async function openSheet(page: Page) {
  const toggle = page.locator("[data-score-toggle]");
  if (await toggle.isVisible()) await toggle.click();
}

test("在线卷全部答对并给足主观分，含选择题奖励共 300 分", async ({ page }) => {
  await page.goto("/exam/");
  await expect(page.locator(".exam-paper")).toContainText("满分300分");
  await page.locator("#candidate-name").fill("满分测试");
  await page.locator("#admission-number").fill("123456789");
  await page.evaluate(({ choiceQuestions, fillQuestions }) => {
    for (const { number, answer } of choiceQuestions) {
      document.querySelector<HTMLButtonElement>(
        `[data-select-option][data-question-number="${number}"][data-option-value="${answer || "A"}"]`
      )!.click();
    }
    for (const { number, answers } of fillQuestions) {
      document.querySelectorAll<HTMLInputElement>(`[data-fill-answer][data-question-number="${number}"]`)
        .forEach((input, i) => { input.value = answers[i].split("|")[0] || "毕业纪念"; });
    }
    document.querySelectorAll<HTMLInputElement>("[data-manual-score]").forEach(input => {
      input.value = input.max;
    });
  }, examScoring);
  await openSheet(page);
  await page.locator(".score-submit").click();
  await expect(page.locator("#result-total")).toHaveText("300");
  await expect(page.locator("#result-total-max")).toHaveText("/ 300");
  await expect(page.locator("#result-objective")).toHaveText("105");
  await expect(page.locator("#result-manual")).toHaveText("165");
  await expect(page.locator("#result-name-score")).toHaveText("30");
});

test("姓名题错漏不重复扣分，总分只计入一次姓名题得分", async ({ page }) => {
  const names = examScoring.fillQuestions.find(q => q.mode === "unordered-names")!.answers as string[];
  const submit = async (values: string[]) => {
    await page.goto("/exam/");
    await page.locator("#candidate-name").fill("测试同学");
    await page.locator("#admission-number").fill("123456789");
    await openSheet(page);
    await page.locator('[data-manual-score][data-question-number="24"]').fill("40");
    const blanks = page.locator('[data-fill-answer][data-question-number="14"]');
    await expect(blanks).toHaveCount(56);
    await blanks.evaluateAll((inputs, values) => {
      inputs.forEach((input, i) => { (input as HTMLInputElement).value = values[i] ?? ""; });
      inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
    }, values);
    await page.locator(".score-submit").click();
    await expect(page.locator("#result-title")).toContainText("测试同学");
  };
  await submit([...names].reverse());
  await expect(page.locator("#result-total")).toHaveText("70");
  await expect(page.locator("#penalty-note")).toBeHidden();
  await submit([...names.slice(0, 26), names[0], "错名"]);
  await expect(page.locator("#result-name-score")).toHaveText("0");
  await expect(page.locator("#penalty-note")).toBeHidden();
  await submit(names.map((_, i) => "错名" + i));
  await expect(page.locator("#result-name-score")).toHaveText("-26");
  await expect(page.locator("#result-total")).toHaveText("14");
  await expect(page.locator("#name-penalty")).toHaveText("-26");
  await expect(page.locator("#floor-note")).toBeHidden();
});

test("损坏草稿不阻塞答题，重新保存、恢复和清除草稿", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/exam/");
  await page.evaluate(() => { localStorage.examDraft = "{"; });
  await page.reload();
  await expect(page.locator("#draft-status")).toContainText("无法读取");
  const name = page.locator("#candidate-name");
  const choice = page.locator("[data-select-option]").first();
  const blank = page.locator("[data-fill-answer]").first();
  await name.fill("测试");
  await choice.click();
  await blank.fill("答案");
  await openSheet(page);
  const manual = page.locator("[data-manual-score]").first();
  await manual.fill("1");
  await expect(page.locator("#draft-status")).toContainText("已保存");
  await page.reload();
  await expect(name).toHaveValue("测试");
  await expect(choice).toHaveClass(/is-selected/);
  await expect(blank).toHaveValue("答案");
  await openSheet(page);
  await expect(manual).toHaveValue("1");
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#clear-draft").click();
  await expect(name).toHaveValue("");
  await expect(manual).toHaveValue("0");
  await expect(blank).toHaveValue("");
  await expect(choice).not.toHaveClass(/is-selected/);
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("examDraft"))).toBeNull();
  expect(errors).toEqual([]);
});

test("存储写入失败时保留答案并允许重新交卷", async ({ page }) => {
  await page.goto("/exam/");
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      if (this === sessionStorage) Storage.prototype.setItem = original;
      throw new DOMException("Quota", "QuotaExceededError");
    };
  });
  await page.locator("#candidate-name").fill("测试");
  await openSheet(page);
  await page.locator(".score-submit").click();
  await expect(page.locator("#draft-status")).toContainText("保存失败");
  await expect(page.locator("#submit-error")).toBeVisible();
  await expect(page.locator("#candidate-name")).toHaveValue("测试");
  await page.locator(".score-submit").click();
  await expect(page.locator("#result-title")).toContainText("测试");
});

test("空结果保留年份，回车仅发一次搜索请求", async ({ page }) => {
  const queries: URLSearchParams[] = [];
  await page.route("**/documents/search?*", route => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { found: 0, hits: [], facet_counts: [] } });
  });
  await page.goto("/search/?year=2024&page=1.5");
  test.skip(!(await page.locator("#site-search").count()), "构建未配置搜索服务");
  await expect(page.locator("[data-search-status]")).toContainText("没有找到");
  await expect(page.locator("[data-filter=year]")).toHaveValue("2024");
  await page.fill("#site-search", "毕业");
  await page.press("#site-search", "Enter");
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "毕业" && url.searchParams.get("year") === "2024");
  await page.waitForTimeout(500);
  expect(queries[0].get("page")).toBe("1");
  expect(queries.map(q => q.get("q"))).toEqual(["*", "毕业"]);
  expect(queries[1].get("filter_by")).toBe("year:=2024");
});

test("周年页仅显示有本地资源的播放器", async ({ page }) => {
  await page.goto("/anniversary/");
  for (const name of ["anniversary-video.mp4", "background-music.mp3"]) {
    await expect(page.locator(`source[src$="/${name}"]`)).toHaveCount(
      existsSync("public/assets/anniversary/" + name) ? 1 : 0
    );
  }
  await expect(page.locator("body")).not.toContainText("替换 public/");
});

test("搜索超时后提示重试", async ({ page }) => {
  await page.addInitScript(() => {
    const original = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = ms => original(ms === 10000 ? 50 : ms);
  });
  await page.route("**/documents/search?*", async route => {
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({ json: { found: 0, hits: [], facet_counts: [] } });
  });
  await page.goto("/search/");
  test.skip(!(await page.locator("#site-search").count()), "构建未配置搜索服务");
  await expect(page.locator("[data-search-status]")).toContainText("搜索超时");
});
