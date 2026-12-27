import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const updateScript = path.join(projectRoot, "scripts/update-people-from-issue.mjs");
const buildScript = path.join(projectRoot, "scripts/build-map-data.mjs");
const fixturePeoplePath = path.join(projectRoot, "scripts/map-tests/fixtures/people.ts");
const realCitiesPath = path.join(projectRoot, "src/data/cities.json");

interface TestPerson {
  slug: string;
  initial: string;
  name: string;
  photo: string;
  location: string;
  school: string;
  direction: string;
  keywords: string[];
  text: string;
  currentStatus: string;
  highlight: string;
  toPastSelf: string;
  messageToClass: string;
  favoriteMemory: string;
  contact: string;
  map?: { enabled: boolean; cityCode: string };
}

function readPeople(filePath: string): { peopleIntro: { title: string; text: string }; people: TestPerson[] } {
  const source = readFileSync(filePath, "utf8");
  const executable = source
    .replace("export const peopleIntro =", "const peopleIntro =")
    .replace("export const people =", "const people =");
  return Function(`${executable}; return { peopleIntro, people };`)();
}

function makeBody(sections: Record<string, string>): string {
  return Object.entries(sections)
    .map(([key, value]) => `### ${key}\n\n${value || "_No response_"}\n`)
    .join("\n");
}

function personToSections(person: TestPerson): Record<string, string> {
  return {
    slug: person.slug,
    initial: person.initial,
    name: person.name,
    photo: person.photo,
    location: person.location,
    school: person.school,
    direction: person.direction,
    keywords: person.keywords.join("、"),
    text: person.text,
    currentStatus: person.currentStatus,
    highlight: person.highlight,
    toPastSelf: person.toPastSelf,
    messageToClass: person.messageToClass,
    favoriteMemory: person.favoriteMemory,
    contact: person.contact,
    clearFields: "",
    mapAction: "keep",
    mapCityCode: "",
    mapConsent: ""
  };
}

function withTempWorkspace(run: (workspace: { dir: string; peoplePath: string; citiesPath: string; outDir: string }) => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), "class-map-test-"));
  try {
    const peoplePath = path.join(dir, "people.ts");
    const citiesPath = path.join(dir, "cities.json");
    const outDir = path.join(dir, "out");
    mkdirSync(outDir, { recursive: true });
    cpSync(fixturePeoplePath, peoplePath);
    cpSync(realCitiesPath, citiesPath);
    run({ dir, peoplePath, citiesPath, outDir });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runUpdate(workspace: { peoplePath: string; citiesPath: string }, sections: Record<string, string>) {
  return spawnSync(process.execPath, [updateScript], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PEOPLE_PATH: workspace.peoplePath,
      CITIES_PATH: workspace.citiesPath,
      ISSUE_BODY: makeBody(sections)
    },
    encoding: "utf8"
  });
}

function runBuild(env: Record<string, string>, args: string[] = []) {
  return spawnSync(process.execPath, [buildScript, ...args], {
    cwd: projectRoot,
    env: { ...process.env, ...env },
    encoding: "utf8"
  });
}

// 按仓库模板的真实标题和复选框文字组装 GitHub Issue 正文，覆盖空白段与未勾选项。
function batchForm(values: Record<string, string | number[]>) {
  const template = readFileSync(path.join(projectRoot, ".github/ISSUE_TEMPLATE/map-journey-batch.yml"), "utf8");
  const sections: Record<string, string> = {};
  for (const block of template.split(/^  - type: /m)) {
    const id = block.match(/^    id: (\w+)/m)?.[1];
    if (!id) continue;
    const label = block.match(/^      label: (.+)$/m)![1];
    const value = values[id] ?? "";
    const options = [...block.matchAll(/^        - label: (.+)$/gm)];
    sections[label] = options.length
      ? options.map(([, text], i) => "- [" + (Array.isArray(value) && value.includes(i) ? "X" : " ") + "] " + text).join("\n")
      : String(value);
  }
  assert.equal(Object.keys(sections).length, 31);
  return sections;
}

test("批量表单一次写入五段，重复提交不重复添加，部分更新保留其他经历", () => {
  withTempWorkspace(workspace => {
    const submit = (values: Record<string, string | number[]>) => {
      const result = runUpdate(workspace, batchForm({ slug: "student-a", ...values }));
      assert.equal(result.status, 0, result.stderr);
    };
    const all = {
      hometownCity: "高平", hometownOptions: [1],
      undergraduateCity: "山西太原", undergraduateOptions: [1], undergraduateStart: "2016", undergraduateEnd: "2020",
      masterCity: "北京", masterId: "study-1", masterOrg: "测试学校", masterOptions: [1, 2],
      doctorateCity: "310100", doctorateOptions: [1],
      workCity: "上海", workStart: "2026", workOptions: [0, 1]
    };
    submit(all);
    const snapshot = readFileSync(workspace.peoplePath, "utf8");
    submit(all);
    assert.equal(readFileSync(workspace.peoplePath, "utf8"), snapshot);
    const entries = () => JSON.parse(JSON.stringify(readPeople(workspace.peoplePath).people[0].map)).locations;
    const before = entries();
    assert.equal(before.length, 5);
    assert.equal(before[1].startYear, 2016);
    assert.equal(before[1].endYear, 2020);
    assert.equal(before[2].organizationVisible, true);
    assert.equal(before[4].current, true);
    const build = runBuild({ MAP_PEOPLE_PATH: workspace.peoplePath, MAP_OUT_DIR: workspace.outDir });
    assert.equal(build.status, 0, build.stderr);
    const json = readFileSync(path.join(workspace.outDir, "src/data/class-map.generated.json"), "utf8");
    assert.equal(JSON.parse(json).stats.experienceCount, 6); // 含另一位同学的旧版记录
    assert.match(json, /测试学校/);
    submit({ masterCity: "太原", masterOptions: [1] });
    assert.deepEqual(entries().slice(0, 4), [before[0], before[1], before[3], before[4]]);
    assert.equal(entries()[4].id, "study-1");
    assert.equal(entries()[4].organization, undefined);
    submit({ masterId: "study-2", masterCity: "北京", masterOptions: [1] });
    assert.equal(entries().length, 6);
    const ambiguous = runUpdate(workspace, batchForm({ slug: "student-a", masterCity: "上海", masterOptions: [1] }));
    assert.match(ambiguous.stderr, /已有多段/);
    assert.equal(entries().length, 6);
    assert.equal(readPeople(workspace.peoplePath).people[1].map?.cityCode, "140581");
  });
});

test("批量提交任一段不合法均不写入，跨阶段不能借用授权或 ID", () => {
  withTempWorkspace(workspace => {
    const snapshot = readFileSync(workspace.peoplePath, "utf8");
    const valid = { slug: "student-a", hometownCity: "高平", hometownOptions: [0, 1] };
    const cases: Array<[Record<string, string | number[]>, RegExp]> = [
      [{ slug: "student-a" }, /至少填写/],
      [{ ...valid, workCity: "北京", workOptions: [2] }, /工作.*公开授权/],
      [{ ...valid, workCity: "北京", workOptions: [0, 1] }, /当前所在地/],
      [{ ...valid, workCity: "北京", workOrg: "未授权单位", workOptions: [1] }, /学校或单位授权/],
      [{ ...valid, masterCity: "不存在的城市", masterOptions: [1] }, /硕士.*无法解析/],
      [{ ...valid, masterStart: "2026" }, /硕士.*城市/],
      [{ ...valid, workCity: "北京", workId: "hometown-1", workOptions: [1] }, /ID 已存在/],
      [{ ...valid, workCity: "北京", workId: "current", workOptions: [1] }, /其他阶段/],
      [{ ...valid, workCity: "北京", workStart: "2026", workEnd: "2024", workOptions: [1] }, /结束年份/]
    ];
    for (const [values, message] of cases) {
      const result = runUpdate(workspace, batchForm(values));
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, message);
      assert.equal(readFileSync(workspace.peoplePath, "utf8"), snapshot);
    }
    const mixed = runUpdate(workspace, { ...batchForm(valid), journeyAction: "revoke-all" });
    assert.match(mixed.stderr, /混合提交/);
    assert.equal(readFileSync(workspace.peoplePath, "utf8"), snapshot);
  });
});

test("更新已有资料：keep 保持原值，空可选字段保留，地图授权保持", () => {
  withTempWorkspace((workspace) => {
    const before = readPeople(workspace.peoplePath);
    const target = before.people.find((person) => person.slug === "student-a")!;
    const sections = personToSections(target);
    sections.contact = "";
    sections.photo = "";

    const result = runUpdate(workspace, sections);
    assert.equal(result.status, 0, result.stderr);

    const after = readPeople(workspace.peoplePath);
    const updated = after.people.find((person) => person.slug === "student-a")!;
    assert.deepEqual(updated, target);
    assert.equal(updated.map?.enabled, true);
    assert.equal(updated.map?.cityCode, "110100");
  });
});

test("clearFields 显式清空可选字段，不与留空混淆", () => {
  withTempWorkspace((workspace) => {
    const before = readPeople(workspace.peoplePath);
    const target = before.people.find((person) => person.slug === "student-a")!;
    const sections = personToSections({ ...target, contact: "wx-demo" });
    sections.contact = "新联系方式";
    sections.clearFields = "contact, photo";

    const result = runUpdate(workspace, sections);
    assert.equal(result.status, 0, result.stderr);
    const after = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-a")!;
    assert.equal(after.contact, "");
    assert.equal(after.photo, "");
    assert.equal(after.map?.enabled, true);

    const invalid = runUpdate(workspace, { ...sections, clearFields: "slug" });
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /clearFields/);
  });
});

test("revoke 撤回授权并删除 map 配置，重新构建地图后不再公开该同学", () => {
  withTempWorkspace((workspace) => {
    const before = readPeople(workspace.peoplePath);
    const target = before.people.find((person) => person.slug === "student-b")!;
    const sections = personToSections(target);
    sections.mapAction = "revoke";
    sections.mapCityCode = "not-a-code-should-be-ignored";

    const result = runUpdate(workspace, sections);
    assert.equal(result.status, 0, result.stderr);
    const after = readPeople(workspace.peoplePath);
    const revoked = after.people.find((person) => person.slug === "student-b")!;
    assert.equal(revoked.map, undefined);
    assert.equal(after.people.length, before.people.length);
    assert.ok(!readFileSync(workspace.peoplePath, "utf8").includes("140581"));

    const build = runBuild({
      MAP_PEOPLE_PATH: workspace.peoplePath,
      MAP_CITIES_PATH: workspace.citiesPath,
      MAP_OUT_DIR: workspace.outDir
    });
    assert.equal(build.status, 0, build.stderr);
    const generated = JSON.parse(
      readFileSync(path.join(workspace.outDir, "src/data/class-map.generated.json"), "utf8")
    );
    assert.equal(generated.cities.length, 1);
    assert.equal(generated.cities[0].code, "110100");
    assert.equal(generated.stats.publicPeopleCount, 1);
    assert.equal(generated.stats.topCity.code, "110100");
  });
});

test("城市变更且未重新授权时强制关闭公开；重新授权需要勾选确认", () => {
  withTempWorkspace((workspace) => {
    const before = readPeople(workspace.peoplePath);
    const target = before.people.find((person) => person.slug === "student-b")!;
    const sections = personToSections(target);
    sections.location = "北京";
    sections.mapAction = "keep";
    sections.mapCityCode = "110100";

    const moved = runUpdate(workspace, sections);
    assert.equal(moved.status, 0, moved.stderr);
    let updated = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
    assert.deepEqual(updated.map, { enabled: false, cityCode: "110100" });

    // 仅修改文字资料，不触碰城市和授权，继续保持关闭。
    const keepAgain = runUpdate(workspace, { ...sections, messageToClass: "更新留言" });
    assert.equal(keepAgain.status, 0, keepAgain.stderr);
    updated = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
    assert.deepEqual(updated.map, { enabled: false, cityCode: "110100" });

    // 选择 enable 但未勾选授权确认 -> 失败且不写入文件。
    const snapshot = readFileSync(workspace.peoplePath, "utf8");
    const noConsent = runUpdate(workspace, {
      ...sections,
      mapAction: "enable",
      mapCityCode: "110100",
      mapConsent: ""
    });
    assert.notEqual(noConsent.status, 0);
    assert.match(noConsent.stderr, /mapConsent/);
    assert.equal(readFileSync(workspace.peoplePath, "utf8"), snapshot);

    // 勾选授权并明确新城市 -> 启用。
    const consented = runUpdate(workspace, {
      ...sections,
      mapAction: "enable",
      mapCityCode: "110100",
      mapConsent: "- [X] 我明确授权在班级地图中公开上述城市中心点"
    });
    assert.equal(consented.status, 0, consented.stderr);
    updated = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
    assert.deepEqual(updated.map, { enabled: true, cityCode: "110100" });
  });
});

test("location 变更但未提供新城市代码时不沿用旧城市；enable 需要新代码", () => {
  withTempWorkspace((workspace) => {
    const target = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
    const sections = personToSections(target);
    sections.location = "上海";

    const keep = runUpdate(workspace, sections);
    assert.equal(keep.status, 0, keep.stderr);
    const updated = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
    assert.equal(updated.map, undefined);

    const enableWithoutCode = runUpdate(workspace, {
      ...sections,
      mapAction: "enable",
      mapConsent: "- [x] 授权"
    });
    assert.notEqual(enableWithoutCode.status, 0);
    assert.match(enableWithoutCode.stderr, /mapCityCode/);
  });
});

test("new person 默认不公开；enable 需要有效城市代码与授权；未知代码报错", () => {
  withTempWorkspace((workspace) => {
    const base = {
      slug: "new-classmate",
      initial: "N",
      name: "新同学",
      photo: "",
      location: "北京",
      school: "测试大学",
      direction: "测试专业",
      keywords: "一、二",
      text: "近况",
      currentStatus: "状态",
      highlight: "小事",
      toPastSelf: "你好",
      messageToClass: "大家好",
      favoriteMemory: "晚风",
      contact: "",
      clearFields: "",
      mapAction: "keep",
      mapCityCode: "",
      mapConsent: ""
    };

    const added = runUpdate(workspace, base);
    assert.equal(added.status, 0, added.stderr);
    const withoutMap = readPeople(workspace.peoplePath).people.find((person) => person.slug === "new-classmate")!;
    assert.equal(withoutMap.map, undefined);

    const invalidCode = runUpdate(workspace, {
      ...base,
      slug: "new-classmate-2",
      mapAction: "enable",
      mapCityCode: "999999",
      mapConsent: "- [X] 授权"
    });
    assert.notEqual(invalidCode.status, 0);
    assert.match(invalidCode.stderr, /城市字典/);

    const malformed = runUpdate(workspace, { ...base, slug: "new-classmate-3", mapAction: "enable", mapCityCode: "11010", mapConsent: "- [X] 授权" });
    assert.notEqual(malformed.status, 0);
    assert.match(malformed.stderr, /六位/);

    const noCode = runUpdate(workspace, { ...base, slug: "new-classmate-4", mapAction: "enable", mapConsent: "- [X] 授权" });
    assert.notEqual(noCode.status, 0);
    assert.match(noCode.stderr, /mapCityCode/);

    const enabled = runUpdate(workspace, {
      ...base,
      slug: "new-classmate-5",
      mapAction: "enable",
      mapCityCode: "110100",
      mapConsent: "- [X] 授权"
    });
    assert.equal(enabled.status, 0, enabled.stderr);
    const withMap = readPeople(workspace.peoplePath).people.find((person) => person.slug === "new-classmate-5")!;
    assert.deepEqual(withMap.map, { enabled: true, cityCode: "110100" });

    const disabledWithCode = runUpdate(workspace, {
      ...base,
      slug: "new-classmate-6",
      mapAction: "keep",
      mapCityCode: "140581"
    });
    assert.equal(disabledWithCode.status, 0, disabledWithCode.stderr);
    const stored = readPeople(workspace.peoplePath).people.find((person) => person.slug === "new-classmate-6")!;
    assert.deepEqual(stored.map, { enabled: false, cityCode: "140581" });
  });
});

test("Issue mapCityCode 支持城市名并规范为六位代码写入 people.ts", () => {
  withTempWorkspace((workspace) => {
    const before = readPeople(workspace.peoplePath);
    const target = before.people.find((person) => person.slug === "student-b")!;
    const variants: Array<[string, string]> = [
      ["山西太原", "140100"],
      ["山西省太原市", "140100"],
      ["山西 太原", "140100"],
      ["太原市", "140100"],
      ["山西省太原市小店区", "140100"],
      ["taiyuan", "140100"],
      ["山西晋城高平", "140581"],
      ["海南省海口市", "460100"]
    ];

    for (const [index, [input, expectedCode]] of variants.entries()) {
      const sections = personToSections(target);
      sections.location = "山西省太原市";
      sections.mapAction = "enable";
      sections.mapCityCode = input;
      sections.mapConsent = "- [X] 授权";
      const result = runUpdate(workspace, sections);
      assert.equal(result.status, 0, `输入「${input}」失败：${result.stderr}`);
      const updated = readPeople(workspace.peoplePath).people.find((person) => person.slug === "student-b")!;
      assert.deepEqual(updated.map, { enabled: true, cityCode: expectedCode }, `第 ${index + 1} 个写法「${input}」`);
      assert.ok(!/cityCode: "[^0-9]/.test(readFileSync(workspace.peoplePath, "utf8")));
      assert.match(result.stdout, /已规范为/);
    }

    // 无法解析或存在跨省歧义的城市名必须失败且不写入文件。
    const snapshot = readFileSync(workspace.peoplePath, "utf8");
    for (const input of ["火星基地", "山西", "海南", "海南省", "吉林省"]) {
      const sections = personToSections(target);
      sections.mapAction = "enable";
      sections.mapCityCode = input;
      sections.mapConsent = "- [X] 授权";
      const invalid = runUpdate(workspace, sections);
      assert.notEqual(invalid.status, 0, `输入「${input}」不应通过`);
      assert.match(invalid.stderr, /无法解析城市|省级名称/);
      assert.equal(readFileSync(workspace.peoplePath, "utf8"), snapshot);
    }
  });
});

test("构建脚本：生成边界/统计/版本且 --check 可校验最新状态", () => {
  withTempWorkspace((workspace) => {
    const env = {
      MAP_PEOPLE_PATH: workspace.peoplePath,
      MAP_CITIES_PATH: workspace.citiesPath,
      MAP_OUT_DIR: workspace.outDir
    };
    const build = runBuild(env);
    assert.equal(build.status, 0, `${build.stdout}\n${build.stderr}`);

    const outData = path.join(workspace.outDir, "src/data");
    const boundaries = path.join(workspace.outDir, "public/maps/boundaries");
    for (const file of [
      "nation.geojson",
      "provinces.geojson",
      "province-labels.geojson",
      "prefectures/110000.geojson",
      "prefectures/140000.geojson"
    ]) {
      assert.ok(existsSync(path.join(boundaries, file)), `缺少 ${file}`);
    }
    const dataset = JSON.parse(readFileSync(path.join(outData, "class-map.generated.json"), "utf8"));
    const manifest = JSON.parse(readFileSync(path.join(outData, "map-manifest.generated.json"), "utf8"));
    const provinceIndex = JSON.parse(readFileSync(path.join(outData, "province-index.generated.json"), "utf8"));
    assert.equal(dataset.cities.length, 2);
    assert.equal(dataset.stats.publicPeopleCount, 2);
    assert.equal(dataset.stats.cityCount, 2);
    assert.equal(dataset.stats.provinceCount, 2);
    assert.equal(dataset.stats.topCity.code, "110100");
    assert.equal(dataset.origin.code, "140581");
    assert.equal(dataset.cities.reduce((sum: number, city: { peopleCount: number }) => sum + city.peopleCount, 0), 2);
    assert.equal(dataset.cities.find((city: { code: string }) => city.code === "110100").people[0].photo, "");
    assert.doesNotMatch(JSON.stringify(dataset), /wx-demo|示例大学/);
    assert.equal(typeof manifest.dataVersion, "string");
    assert.equal(manifest.dataVersion.length, 12);
    assert.ok(manifest.files.provinces.includes(`v=${manifest.dataVersion}`));
    assert.ok(manifest.files.provinceLabels.includes(`v=${manifest.dataVersion}`));
    assert.equal(provinceIndex.length, 34);
    const shanxiEntry = provinceIndex.find((entry: { code: string }) => entry.code === "140000");
    assert.equal(shanxiEntry.bbox.length, 4);
    assert.equal(shanxiEntry.labelPoint.length, 2);
    assert.ok(shanxiEntry.labelPoint[0] >= shanxiEntry.bbox[0] && shanxiEntry.labelPoint[0] <= shanxiEntry.bbox[2]);
    assert.ok(shanxiEntry.labelPoint[1] >= shanxiEntry.bbox[1] && shanxiEntry.labelPoint[1] <= shanxiEntry.bbox[3]);
    const provinceLabels = JSON.parse(readFileSync(path.join(boundaries, "province-labels.geojson"), "utf8"));
    assert.equal(provinceLabels.features.length, 34);
    const shanxiLabel = provinceLabels.features.find((feature: { properties: { code: string } }) => feature.properties.code === "140000");
    assert.equal(shanxiLabel.properties.name, "山西");
    assert.equal(shanxiLabel.properties.hasClassmates, true);
    assert.equal(shanxiLabel.geometry.type, "Point");
    assert.deepEqual(shanxiLabel.geometry.coordinates, shanxiEntry.labelPoint);

    const check = runBuild(env, ["--check"]);
    assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);

    const provinces = JSON.parse(readFileSync(path.join(boundaries, "provinces.geojson"), "utf8"));
    assert.equal(provinces.type, "FeatureCollection");
    assert.equal(provinces.features.length, 34);
    assert.ok(provinces.features.every((feature: { properties: { code: string } }) => /^\d{6}$/.test(feature.properties.code)));
  });
});

test("--check 拒绝损坏的各级边界以及版本号未变的错误清单", () => {
  withTempWorkspace(({ peoplePath, outDir }) => {
    const env = { MAP_PEOPLE_PATH: peoplePath, MAP_OUT_DIR: outDir };
    const build = runBuild(env);
    assert.equal(build.status, 0, build.stderr);
    const files = ["nation.geojson", "provinces.geojson", "prefectures/140000.geojson"];
    for (const file of files) {
      writeFileSync(path.join(outDir, "public/maps/boundaries", file), "{}");
    }
    const manifestPath = path.join(outDir, "src/data/map-manifest.generated.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.files.nation = "/wrong.geojson";
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    const check = runBuild(env, ["--check"]);
    assert.notEqual(check.status, 0);
    for (const file of [...files, "map-manifest.generated.json"]) {
      assert.ok(check.stderr.includes(file), check.stderr);
    }
  });
});

test("构建脚本：同城多人合并计数，全部撤回后不保留公开资料", () => {
  withTempWorkspace(({ peoplePath, outDir }) => {
    const env = { MAP_PEOPLE_PATH: peoplePath, MAP_OUT_DIR: outDir };
    const source = readFileSync(peoplePath, "utf8").replace("140581", "110100");
    for (const enabled of [true, false]) {
      writeFileSync(peoplePath, source.replaceAll("enabled: true", "enabled: " + enabled));
      const result = runBuild(env);
      assert.equal(result.status, 0, result.stderr);
      const json = readFileSync(path.join(outDir, "src/data/class-map.generated.json"), "utf8");
      const dataset = JSON.parse(json);
      assert.equal(dataset.cities.length, enabled ? 1 : 0);
      assert.equal(dataset.stats.publicPeopleCount, enabled ? 2 : 0);
      if (enabled) assert.equal(dataset.cities[0].peopleCount, 2);
      else assert.doesNotMatch(json, /student-[ab]/);
    }
  });
});

test("构建脚本：空公开数据可正常生成空统计", () => {
  withTempWorkspace((workspace) => {
    writeFileSync(
      workspace.peoplePath,
      `export const peopleIntro = { title: "如今的我们", text: "测试" };\nexport const people = [];\n`,
      "utf8"
    );
    const env = {
      MAP_PEOPLE_PATH: workspace.peoplePath,
      MAP_CITIES_PATH: workspace.citiesPath,
      MAP_OUT_DIR: workspace.outDir
    };
    const build = runBuild(env);
    assert.equal(build.status, 0, `${build.stdout}\n${build.stderr}`);
    const dataset = JSON.parse(
      readFileSync(path.join(workspace.outDir, "src/data/class-map.generated.json"), "utf8")
    );
    assert.deepEqual(dataset.cities, []);
    assert.equal(dataset.stats.publicPeopleCount, 0);
    assert.equal(dataset.stats.cityCount, 0);
    assert.equal(dataset.stats.provinceCount, 0);
    assert.equal(dataset.stats.topCity, null);
    assert.ok(dataset.origin.coordinates.length === 2);
    const check = runBuild(env, ["--check"]);
    assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  });
});

test("构建脚本：无效城市字典、未知城市代码、重复/非法 slug、缺城市代码均报错且不写入", () => {
  const validCities = JSON.parse(readFileSync(realCitiesPath, "utf8"));

  // 1) 城市字典重复代码 + 坐标越界
  withTempWorkspace((workspace) => {
    const badCities = structuredClone(validCities);
    badCities.cities.push({ ...badCities.cities[0] });
    badCities.cities[1].coordinates = [200, 35];
    writeFileSync(workspace.citiesPath, JSON.stringify(badCities), "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /重复/);
    assert.match(result.stderr, /坐标校验范围/);
    assert.equal(existsSync(path.join(workspace.outDir, "src/data/class-map.generated.json")), false);
  });

  // 2) 城市字典非 WGS84 或不存在的城市代码
  withTempWorkspace((workspace) => {
    const badCities = structuredClone(validCities);
    badCities.coordinateSystem = "GCJ-02";
    writeFileSync(workspace.citiesPath, JSON.stringify(badCities), "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /WGS84/);
  });

  withTempWorkspace((workspace) => {
    const source = readFileSync(workspace.peoplePath, "utf8");
    writeFileSync(workspace.peoplePath, source.replace('cityCode: "140581"', 'cityCode: "999999"'), "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /999999/);
    assert.match(result.stderr, /城市字典/);
  });

  // 3) enabled=true 但缺少 cityCode
  withTempWorkspace((workspace) => {
    const source = readFileSync(workspace.peoplePath, "utf8");
    writeFileSync(workspace.peoplePath, source.replace('map: { enabled: true, cityCode: "110100" }', 'map: { enabled: true, cityCode: "" }'), "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /没有填写 map.cityCode/);
  });

  // 4) 重复 slug 与非法 slug
  withTempWorkspace((workspace) => {
    const source = readFileSync(workspace.peoplePath, "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    writeFileSync(workspace.peoplePath, source.replace('slug: "student-b"', 'slug: "student-a"'), "utf8");
    const duplicate = runBuild(env);
    assert.notEqual(duplicate.status, 0);
    assert.match(duplicate.stderr, /重复/);

    writeFileSync(workspace.peoplePath, source.replace('slug: "student-b"', 'slug: "Bad Slug"'), "utf8");
    const invalidSlug = runBuild(env);
    assert.notEqual(invalidSlug.status, 0);
    assert.match(invalidSlug.stderr, /slug/);
  });

  // 5) 城市字典未覆盖全部地级边界要素时失败并提示重新生成
  withTempWorkspace((workspace) => {
    const incomplete = structuredClone(validCities);
    incomplete.cities = incomplete.cities.filter((city: { code: string }) => city.code !== "140100");
    writeFileSync(workspace.citiesPath, JSON.stringify(incomplete), "utf8");
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /缺少 1 个 cn-atlas 地级行政区条目/);
    assert.match(result.stderr, /pnpm map:cities/);
  });

  // 6) --check 在尚未生成时失败
  withTempWorkspace((workspace) => {
    const env = { MAP_PEOPLE_PATH: workspace.peoplePath, MAP_CITIES_PATH: workspace.citiesPath, MAP_OUT_DIR: workspace.outDir };
    const result = runBuild(env, ["--check"]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /不是最新状态|缺少/);
  });
});

test("经历按授权过滤，跨城市、同省和全国按同学去重", () => {
  withTempWorkspace(({ peoplePath, outDir }) => {
    const { people } = readPeople(peoplePath);
    const locations = [
      { id: "home", type: "hometown", cityCode: "140581", visible: true },
      { id: "study", type: "master", cityCode: "140100", visible: true, organization: "私有单位" },
      { id: "job", type: "work", cityCode: "140100", visible: true, current: true,
        organization: "公开单位", organizationVisible: true },
      { id: "hidden", type: "doctorate", cityCode: "310100" }
    ];
    const env = { MAP_PEOPLE_PATH: peoplePath, MAP_OUT_DIR: outDir };
    function build(items: unknown[]) {
      const records = people.map((person, i) => ({ ...person, map: { enabled: i === 0, locations: items } }));
      writeFileSync(peoplePath, "export const peopleIntro = {}; export const people = " + JSON.stringify(records));
      return runBuild(env);
    }
    const result = build(locations);
    assert.equal(result.status, 0, result.stderr);
    const json = readFileSync(path.join(outDir, "src/data/class-map.generated.json"), "utf8");
    assert.doesNotMatch(json, /私有单位|student-b|doctorate|310100|wx-demo|示例大学/);
    assert.match(json, /公开单位/);
    const { stats, cities } = JSON.parse(json);
    assert.equal(stats.experienceCount, 3);
    assert.equal(stats.publicPeopleCount, 1);
    assert.equal(stats.provinceRanking[0].peopleCount, 1);
    assert.equal(cities.length, 2);
    assert.ok(cities.every((city: { peopleCount: number }) => city.peopleCount === 1));
    for (const change of [{ id: "job" }, { current: true }, { type: "hometown" },
      { startYear: 2025, endYear: 2024 }, { visible: "true" }]) {
      assert.notEqual(build([...locations, { ...locations[1], id: "other", ...change }]).status, 0);
    }
  });
});

test("经历 Issue 单段增改撤、单位授权、旧记录迁移和普通资料更新", () => {
  withTempWorkspace(workspace => {
    const slug = "student-a";
    const consent = "- [X] 明确授权";
    const request = { slug, journeyId: "master-1", journeyAction: "add", journeyType: "master",
      mapCityCode: "山西太原", startYear: "2024", organization: "甲大学", mapConsent: consent, organizationConsent: consent };
    const records = () => JSON.parse(JSON.stringify(readPeople(workspace.peoplePath).people[0].map ?? {}));
    const original = readFileSync(workspace.peoplePath, "utf8");
    for (const patch of [{ mapConsent: "- [ ] 未授权" }, { organizationConsent: "" }, { startYear: "20" },
      { journeyId: "current" }, { slug: "missing" }, { journeyAction: "update" }]) {
      assert.notEqual(runUpdate(workspace, { ...request, ...patch }).status, 0);
      assert.equal(readFileSync(workspace.peoplePath, "utf8"), original);
    }
    function submit(fields: Record<string, string>) {
      const result = runUpdate(workspace, fields);
      assert.equal(result.status, 0, result.stderr);
    }
    submit(request);
    assert.equal(records().locations.length, 2);
    assert.equal(records().locations[0].type, "current");
    assert.equal(records().locations[1].organizationVisible, true);
    submit({ ...request, journeyAction: "update", mapCityCode: "上海", organization: "", endYear: "2026" });
    assert.equal(records().locations[1].cityCode, "310100");
    assert.equal(records().locations[1].organization, undefined);
    submit({ ...request, journeyId: "work-1", journeyType: "work", isCurrent: consent });
    assert.equal(records().locations.length, 2);
    assert.equal(records().locations[1].current, true);
    const before = records();
    const form = personToSections(readPeople(workspace.peoplePath).people[0]);
    submit(form);
    assert.deepEqual(records(), before);
    submit({ ...form, location: "杭州" });
    assert.equal(records().locations[1].visible, false);
    assert.equal(records().locations[0].visible, true);
    submit({ slug, journeyAction: "remove", journeyId: "work-1" });
    assert.equal(records().locations.length, 1);
    submit({ slug, journeyAction: "revoke-all" });
    assert.deepEqual(records(), {});
    assert.equal(readPeople(workspace.peoplePath).people[1].map?.cityCode, "140581");
  });
});

test("总开关关闭后单独授权一段，不恢复其他记录及未授权单位", () => {
  withTempWorkspace(workspace => {
    const { people } = readPeople(workspace.peoplePath);
    const first = { ...people[0], map: { enabled: false, locations: [
      { id: "old", type: "work", cityCode: "140100", visible: true, organization: "旧单位", organizationVisible: true }
    ] } };
    writeFileSync(workspace.peoplePath, "export const peopleIntro = {title:'测试',text:'测试'}; export const people = " + JSON.stringify([first]));
    const update = runUpdate(workspace, { slug: "student-a", journeyId: "home", journeyAction: "add",
      journeyType: "hometown", mapCityCode: "北京", mapConsent: "- [x] 授权" });
    assert.equal(update.status, 0, update.stderr);
    const result = runBuild({ MAP_PEOPLE_PATH: workspace.peoplePath, MAP_OUT_DIR: workspace.outDir });
    assert.equal(result.status, 0, result.stderr);
    const json = readFileSync(path.join(workspace.outDir, "src/data/class-map.generated.json"), "utf8");
    assert.doesNotMatch(json, /旧单位|140100|wx-demo/);
    assert.equal(JSON.parse(json).stats.experienceCount, 1);
  });
});
