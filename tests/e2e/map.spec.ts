import { filterDataset } from "../../src/lib/map/journeys";
import { expect, test, type Locator, type Page } from "@playwright/test";
import generated from "../../src/data/class-map.generated.json" with { type: "json" };
import type { MapDataset } from "../../src/lib/map/types";

const dataset = generated as unknown as MapDataset;
const mapCities = filterDataset(dataset, "current").cities;

const defaultTitle = mapCities[0]?.name ?? "等待足迹点亮";
const city = mapCities[1] ?? mapCities[0];

// 直辖市的同名省级结果可能排在城市前面。
async function chooseCity(page: Page, search: Locator) {
  await search.fill(city.fullName);
  const results = page.locator(".cm-search-result");
  await expect(page.locator('.cm-search-result[data-kind="city"]').first()).toBeVisible();
  const index = await results.evaluateAll((items, name) =>
    items.findIndex((item) => item.getAttribute("data-kind") === "city" &&
      item.querySelector("strong")?.textContent === name), city.name);
  expect(index).toBeGreaterThanOrEqual(0);
  for (let i = 0; i <= index; i++) await search.press("ArrowDown");
  await search.press("Enter");
}

async function openMap(page: Page): Promise<{ root: Locator; pageErrors: string[] }> {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/map/");
  const root = page.locator("[data-class-map]");
  await expect(root).toHaveAttribute("data-map-state", "ready", { timeout: 25_000 });
  await expect(page.locator("[data-map-loading]")).toBeHidden();
  return { root, pageErrors };
}

test("安装 PWA 时不预缓存地图入口、名单与地图引擎", async ({ request }) => {
  const response = await request.get("/sw.js");
  expect(response.ok()).toBeTruthy();
  const worker = await response.text();
  const urls = worker.split("/* __PRECACHE_URLS_START__ */")[1]?.split("/* __PRECACHE_URLS_END__ */")[0];
  expect(urls).toContain("/offline/");
  expect(urls).not.toMatch(/\/(?:class-?map|maplibre|pmtiles|maps?\/)/i);
});

test("地图加载、搜索定位、主题连线与 URL 恢复", async ({ page }) => {
  test.skip(!city, "没有公开城市时验证空状态");
  // 站点自身的统计与图片代理不属于地图底图来源；地图样式、边界、字形与瓦片不得请求第三方服务。
  const siteAnalyticsHosts = new Set(["umami.biss.click", "pic.biss.click"]);
  const toolbarScript = "https://cdn.jsdelivr.net/gh/biss2006/assist@v0.2.0/dist/assist-entry.js";
  const externalMapRequests: string[] = [];
  page.on("request", (request) => {
    try {
      const url = new URL(request.url());
      if (request.resourceType() === "script" && url.href === toolbarScript) return;
      if (
        !["127.0.0.1", "localhost"].includes(url.hostname) &&
        !["data:", "blob:"].includes(url.protocol) &&
        !siteAnalyticsHosts.has(url.hostname)
      ) {
        externalMapRequests.push(request.url());
      }
    } catch {
      // 忽略无法解析的请求地址
    }
  });
  const { root, pageErrors } = await openMap(page);
  await expect(page.locator(".cm-stage canvas")).toBeVisible();

  const search = page.locator("[data-map-search-input]");
  await search.fill(city.fullName);
  const cityResult = page.locator('.cm-search-result[data-kind="city"]').first();
  await expect(cityResult).toContainText(city.name);
  await expect(cityResult).toContainText(city.province);
  await cityResult.click();

  await expect(page.locator("[data-city-title]")).toHaveText(city.name);
  await expect(page).toHaveURL(new RegExp(`[?&]city=${city.code}(?:&|$)`));
  await expect(page.locator("[data-map-live-status]")).toContainText(city.name);

  await page.locator('[data-map-theme-option="dark"]').click();
  await expect(root).toHaveAttribute("data-map-theme", "dark");
  await expect(page).toHaveURL(/[?&]theme=dark(?:&|$)/);

  const trailsButton = page.locator('[data-map-action="toggle-trails"]');
  await trailsButton.click();
  await expect(trailsButton).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/[?&]trails=0(?:&|$)/);

  await page.reload();
  await expect(root).toHaveAttribute("data-map-state", "ready", { timeout: 25_000 });
  await expect(root).toHaveAttribute("data-map-theme", "dark");
  await expect(page.locator("[data-city-title]")).toHaveText(city.name);
  await expect(trailsButton).toHaveAttribute("aria-pressed", "false");

  await page.locator('.cm-toolbar [data-map-action="reset"]').click();
  await expect(page.locator("[data-city-title]")).toHaveText(defaultTitle);
  await expect(page.locator('[data-city-panel] [data-map-action="clear-selection"]')).toBeHidden();
  await expect(page.locator("[data-map-live-status]")).toContainText("全国");

  const url = new URL(page.url());
  expect(url.searchParams.get("city")).toBeNull();
  expect(url.searchParams.get("province")).toBeNull();
  expect(url.searchParams.get("theme")).toBe("dark");
  expect(url.searchParams.get("trails")).toBe("0");

  expect(externalMapRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("省份定位、键盘搜索与地图可访问性属性", async ({ page }) => {
  await openMap(page);

  const search = page.locator("#class-map-search-input");
  await expect(search).toHaveAttribute("role", "combobox");
  await expect(search).toHaveAttribute("aria-haspopup", "listbox");
  await expect(search).toHaveAttribute("aria-controls", "class-map-search-results");
  await expect(search).toHaveAttribute("aria-describedby", "class-map-search-help");
  await expect(page.locator("#class-map-search-results")).toHaveAttribute("role", "listbox");
  await expect(page.locator("#class-map-keyboard-help")).toContainText("方向键平移");

  const canvas = page.locator(".maplibregl-canvas");
  await expect(canvas).toHaveAttribute("tabindex", "0");
  await expect(canvas).toHaveAttribute("aria-label", /中国地图交互画布/);
  await expect(canvas).toHaveAttribute("aria-describedby", "class-map-keyboard-help");

  if (!city) {
    await expect(page.locator("[data-city-title]")).toHaveText(defaultTitle);
    await search.fill("山西省");
    await search.press("Enter");
    await expect(page.locator("[data-city-title]")).toHaveText("山西省");
    await expect(page.locator(".map-province-city")).toHaveCount(0);
    return;
  }
  await page.locator(`[data-map-jump-province="${city.provinceCode}"]`).click();
  await expect(page.locator("[data-city-title]")).toHaveText(city.province);
  await expect(page).toHaveURL(new RegExp(`[?&]province=${city.provinceCode}(?:&|$)`));
  await expect(page.locator(".map-province-city")).toHaveCount(mapCities.filter((item) => item.provinceCode === city.provinceCode).length);
  await expect(page.locator("[data-map-live-status]")).toContainText(city.province);

  await search.fill(city.name);
  const result = page.locator(".cm-search-result").first();
  await expect(result).toBeVisible();
  await search.press("ArrowDown");
  await expect(result).toHaveAttribute("aria-selected", "true");
  const activeId = await search.getAttribute("aria-activedescendant");
  expect(activeId).toBeTruthy();
  await expect(page.locator(`#${activeId}`)).toContainText(city.name);

  await search.press("Escape");
  await expect(page.locator("[data-map-search-results]")).toBeHidden();
  await expect(search).toHaveValue(city.name);
  await search.press("Escape");
  await expect(search).toHaveValue("");

  await chooseCity(page, search);
  await expect(page.locator("[data-city-title]")).toHaveText(city.name);

  await canvas.focus();
  await expect(canvas).toBeFocused();
});

test("搜索输入法组合输入期间不触发旧结果选择", async ({ page }) => {
  await openMap(page);
  const search = page.locator("#class-map-search-input");
  test.skip(!city, "无城市搜索结果");
  const results = page.locator(".cm-search-result");

  await search.fill(city.name);
  await expect(results.first()).toBeVisible();
  await expect(page.locator("[data-city-title]")).toHaveText(defaultTitle);

  // 已有结果时开始新的中文组合输入：方向键与 Enter 应交给输入法，而不是操作旧结果。
  await search.dispatchEvent("compositionstart");
  await search.evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = "山西";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await search.dispatchEvent("keydown", {
    key: "ArrowDown",
    code: "ArrowDown",
    bubbles: true,
    cancelable: true
  });
  await expect(page.locator('.cm-search-result[aria-selected="true"]')).toHaveCount(0);
  await search.dispatchEvent("keydown", {
    key: "Enter",
    code: "Enter",
    keyCode: 229,
    isComposing: true,
    bubbles: true,
    cancelable: true
  });
  await expect(search).toHaveValue("山西");
  await expect(page.locator("[data-city-title]")).toHaveText(defaultTitle);
  await expect(page).not.toHaveURL(/[?&]city=/);

  // 组合输入结束后恢复键盘搜索与正常选择。
  await search.dispatchEvent("compositionend", { data: "山西" });
  await chooseCity(page, search);
  await expect(page.locator("[data-city-title]")).toHaveText(city.name);
  await expect(page).toHaveURL(new RegExp(`[?&]city=${city.code}(?:&|$)`));
});

test("聚合标记按真实人数合并并在点击后展开", async ({ page }) => {
  await openMap(page);
  const markers = page.locator(".map-city-marker:not(.is-clustered)");
  const clusters = page.locator(".map-cluster-marker");
  const represented = await markers.evaluateAll((items) => items.map((item) => item.getAttribute("data-city-code")));
  for (const cluster of await clusters.all()) {
    const codes = (await cluster.getAttribute("data-city-codes"))!.split(",");
    represented.push(...codes);
    const count = mapCities.filter((item) => codes.includes(item.code))
      .reduce((sum, item) => sum + item.peopleCount, 0);
    await expect(cluster.locator(".map-cluster-marker-count")).toHaveText(String(count));
    await expect(cluster).toHaveAttribute("aria-label", new RegExp(`${codes.length} 座城市.*${count} 位公开同学`));
  }
  expect(represented.sort()).toEqual(mapCities.map((item) => item.code).sort());
  if (!city) return;
  const group = page.locator(`.map-cluster-marker[data-city-codes*="${city.code}"]`);
  for (let step = 0; step < 8 && await group.count(); step++) {
    const previous = await group.getAttribute("data-city-codes");
    await group.click();
    await expect(page.locator(`.map-cluster-marker[data-city-codes="${previous}"]`)).toHaveCount(0);
  }
  await page.locator(`.map-city-marker[data-city-code="${city.code}"]`).click();
  await expect(page.locator("[data-city-title]")).toHaveText(city.name);
  await expect(page).toHaveURL(new RegExp(`[?&]city=${city.code}(?:&|$)`));
});

test("桌面双栏与移动端单栏布局且无横向溢出", async ({ page }, testInfo) => {
  await openMap(page);
  const stage = page.locator(".cm-stage");
  const panel = page.locator("[data-city-panel]");
  await expect(stage).toBeVisible();
  await expect(panel).toBeVisible();

  const stageBox = await stage.boundingBox();
  const panelBox = await panel.boundingBox();
  expect(stageBox).not.toBeNull();
  expect(panelBox).not.toBeNull();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);

  if (testInfo.project.name.includes("mobile")) {
    expect(panelBox!.y).toBeGreaterThanOrEqual(stageBox!.y + stageBox!.height - 2);
  } else {
    expect(panelBox!.x).toBeGreaterThanOrEqual(stageBox!.x + stageBox!.width - 2);
    expect(Math.abs(panelBox!.y - stageBox!.y)).toBeLessThan(4);
  }
});

test("WebGL 不可用时展示错误提示与城市名单备用视图", async ({ page }) => {
  await page.addInitScript(() => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string,
      ...args: unknown[]
    ) {
      if (typeof contextId === "string" && contextId.toLowerCase().includes("webgl")) {
        return null;
      }
      return originalGetContext.apply(this, [contextId, ...args] as never);
    } as typeof originalGetContext;
  });

  await page.goto("/map/");
  const root = page.locator("[data-class-map]");
  await expect(root).toHaveAttribute("data-map-state", "error");
  await expect(page.locator("[data-map-loading]")).toBeHidden();
  await expect(page.locator("[data-map-error]")).toBeVisible();
  await expect(page.locator("[data-map-error]")).toContainText("WebGL");
  await expect(page.locator("[data-map-fallback]")).toBeVisible();
  await expect(page.locator("[data-map-fallback] .cm-fallback-city")).toHaveCount(dataset.cities.length);
  if (dataset.cities.length) await expect(page.locator("[data-map-fallback]")).toContainText(dataset.cities[0].name);
  else await expect(page.locator("[data-map-fallback]")).toContainText("还没有同学授权");
});

test("切换经历同步统计、标记和分享地址，刷新后保留", async ({ page }) => {
  const { root, pageErrors } = await openMap(page);
  await page.locator("[data-map-search-input]").fill("高平");
  for (const key of ["work", "hometown", "undergraduate", "master", "doctorate", "all", "current"] as const) {
    const data = filterDataset(dataset, key);
    await page.locator('[data-dimension="' + key + '"]').click();
    await expect(root).toHaveAttribute("data-active-view", key);
    await expect(page.locator("[data-map-search-clear]")).toBeHidden();
    await expect(page.locator("[data-map-search-input]")).toHaveValue("");
    await expect(page.locator(".map-city-marker")).toHaveCount(data.cities.length);
    await expect(page.locator(".cm-summary-item strong")).toHaveText([
      data.stats.publicPeopleCount, data.cities.length, data.stats.provinceCount, data.stats.experienceCount
    ].map(String));
    expect(new URL(page.url()).searchParams.get("view")).toBe(key === "current" ? null : key);
    if (key === "work") {
      await page.reload();
      await expect(root).toHaveAttribute("data-map-state", "ready");
      await expect(root).toHaveAttribute("data-active-view", key);
    }
  }
  expect(pageErrors).toEqual([]);
});

test("个人成长足迹可分享、定位和返回班级地图", async ({ page }) => {
  test.skip(!dataset.cities.length, "暂无公开同学");
  const { root, pageErrors } = await openMap(page);
  await page.locator('[data-dimension="all"]').click();
  const button = page.locator("[data-journey]").first();
  const slug = await button.getAttribute("data-journey");
  await button.click();
  await expect(page.locator(".cm-timeline")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("person")).toBe(slug);
  await page.reload();
  await expect(root).toHaveAttribute("data-map-state", "ready");
  await page.locator("[data-step-city]").first().click();
  await page.locator('[data-map-action="clear-selection"]').click();
  await expect(page.locator(".cm-timeline")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("person")).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("个人主页仅列出授权经历，链接指向同一人的地图", async ({ page }) => {
  test.skip(!dataset.cities.length, "暂无公开同学");
  const person = dataset.cities[0].people[0];
  await page.goto("/people/" + person.slug + "/");
  const card = page.locator("[data-profile-journey]");
  await expect(card).toContainText(dataset.cities[0].name);
  await card.locator("a").click();
  await expect(page.locator(".cm-timeline")).toBeVisible({ timeout: 25000 });
  await expect(page.locator("[data-city-title]")).toHaveText(person.name);
});
