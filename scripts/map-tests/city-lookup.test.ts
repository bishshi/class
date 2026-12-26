import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  createCityResolver,
  normalizeCityInput,
  shortenProvinceName
} from "../lib/city-lookup.mjs";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const citiesPath = path.join(projectRoot, "src/data/cities.json");

function loadResolver() {
  const dictionary = JSON.parse(readFileSync(citiesPath, "utf8"));
  return { dictionary, resolver: createCityResolver(dictionary.cities) };
}

test("城市字典覆盖 cn-atlas 全国地级边界要素并包含高平", () => {
  const { dictionary, resolver } = loadResolver();
  const atlas = JSON.parse(
    readFileSync(path.join(projectRoot, "node_modules/cn-atlas/prefectures.json"), "utf8")
  );
  assert.equal(dictionary.coordinateSystem, "WGS84");
  assert.equal(dictionary.cities.length, atlas.features.length + 1);

  const coveredPrefectures = new Set(dictionary.cities.map((city: { prefectureCode: string }) => city.prefectureCode));
  for (const feature of atlas.features) {
    assert.ok(
      coveredPrefectures.has(feature.properties["区划码"]),
      `城市字典缺少地级单元 ${feature.properties["区划码"]} ${feature.properties["地名"]}`
    );
  }
  assert.equal(resolver.byCode.get("140581")?.fullName, "高平市");
  assert.equal(resolver.byCode.get("140100")?.province, "山西省");
});

test("城市解析支持“山西太原”“山西省太原市”、分隔符、拼音与区县前缀", () => {
  const { resolver } = loadResolver();
  const cases: Array<[string, string]> = [
    ["山西太原", "140100"],
    ["山西省太原市", "140100"],
    ["山西 太原", "140100"],
    ["山西省 太原市", "140100"],
    ["山西太原市", "140100"],
    ["山西省太原", "140100"],
    ["太原", "140100"],
    ["太原市", "140100"],
    ["山西省太原市小店区", "140100"],
    ["Taiyuan", "140100"],
    ["山西晋城高平", "140581"],
    ["山西省晋城高平市", "140581"],
    ["晋城高平", "140581"],
    ["高平市", "140581"],
    ["北京", "110100"],
    ["京", "110100"],
    ["上海", "310100"],
    ["重庆", "500100"],
    ["内蒙古阿拉善", "152900"],
    ["新疆维吾尔自治区乌鲁木齐市", "650100"],
    ["广西壮族自治区南宁市", "450100"],
    ["宁夏回族自治区银川市", "640100"],
    ["西藏自治区拉萨市", "540100"],
    ["海南省海口市龙华区", "460100"],
    ["海南藏族自治州共和县", "632500"],
    ["吉林省吉林市昌邑区", "220200"],
    ["140100", "140100"]
  ];

  for (const [input, expectedCode] of cases) {
    assert.equal(resolver.resolve(input)?.code, expectedCode, `输入「${input}」应解析为 ${expectedCode}`);
  }

  assert.equal(normalizeCityInput(" 山西省·太原市 "), "山西省太原市");
  assert.equal(shortenProvinceName("新疆维吾尔自治区"), "新疆");
  assert.equal(shortenProvinceName("广西壮族自治区"), "广西");
});

test("城市解析拒绝未知输入、非法代码与跨省同名歧义", () => {
  const { resolver } = loadResolver();

  assert.throws(() => resolver.resolve("火星"), /无法解析城市/);
  // 仅填写省级名称时直接拒绝，不进入前缀回退。
  for (const input of ["山西", "山西省", "海南", "海南省", "吉林省"]) {
    assert.throws(() => resolver.resolve(input), /省级名称/, `省级名称「${input}」不应解析为城市`);
  }
  // 即使以省名开头但包含无法识别的后缀，也不能被前缀回退解析为省外城市。
  for (const input of ["海南省火星区", "吉林", "吉林省延吉市", "吉林省梅河口市", "吉林省公主岭市",
    "吉林省长白县", "朝阳区", "西安区", "高平路", "太原市人民路", "taiyuanabc"]) {
    assert.throws(() => resolver.resolve(input), /省级名称|无法解析城市/, input);
  }
  assert.throws(() => resolver.resolve("11010"), /六位/);
  assert.throws(() => resolver.resolve("999999"), /城市字典/);
  // “海南”是省级简称，不能被误解析为青海省海南藏族自治州。
  assert.throws(() => resolver.resolve("海南"), /省级名称/);
  assert.equal(resolver.resolve("海南藏族自治州")?.code, "632500");
  assert.equal(resolver.resolve("海南省海口市")?.code, "460100");
  assert.equal(resolver.tryResolve("火星"), null);
});

test("自定义城市字典遇到同名别名冲突时报错并要求补充省份或代码", () => {
  const resolver = createCityResolver([
    { code: "330100", name: "示例", fullName: "示例市", province: "甲省", provinceCode: "330000" },
    { code: "340100", name: "示例", fullName: "示例市", province: "乙省", provinceCode: "340000" }
  ]);
  assert.throws(() => resolver.resolve("示例"), /多个城市/);
  assert.equal(resolver.resolve("甲省示例市")?.code, "330100");
  assert.equal(resolver.resolve("乙省示例市")?.code, "340100");
});
