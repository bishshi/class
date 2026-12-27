import { batchSections, editJourney, editJourneyBatch } from "./lib/edit-journey.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { createCityResolver } from "./lib/city-lookup.mjs";

const peoplePath = resolve(process.env.PEOPLE_PATH ?? "src/data/people.ts");
const citiesPath = resolve(process.env.CITIES_PATH ?? "src/data/cities.json");
const issueBody = process.env.ISSUE_BODY ?? "";

const textFields = [
  "slug",
  "initial",
  "name",
  "photo",
  "location",
  "school",
  "direction",
  "keywords",
  "text",
  "currentStatus",
  "highlight",
  "toPastSelf",
  "messageToClass",
  "favoriteMemory",
  "contact"
];

const requiredFields = [
  "slug",
  "initial",
  "name",
  "location",
  "school",
  "direction",
  "keywords",
  "text",
  "currentStatus",
  "highlight",
  "toPastSelf",
  "messageToClass",
  "favoriteMemory"
];

const optionalFields = ["photo", "contact"];
const clearableFields = new Set(optionalFields);
const mapActions = new Set(["keep", "enable", "revoke"]);

const sectionAliases = new Map([
  ...batchSections,
  ...textFields.map((field) => [field.toLowerCase(), field]),
  ...["journeyAction", "journeyId", "journeyType", "startYear", "endYear", "isCurrent",
    "organization", "organizationConsent"].map(field => [field.toLowerCase(), field]),
  ["clearfields", "clearFields"],
  ["mapaction", "mapAction"],
  ["mapcitycode", "mapCityCode"],
  ["mapconsent", "mapConsent"]
]);

function normalizeValue(value) {
  const trimmed = value.trim();
  return trimmed === "_No response_" ? "" : trimmed;
}

function parseIssueForm(body) {
  const result = {};
  const sectionPattern = /^###\s+(.+?)\s*$/gm;
  const matches = [...body.matchAll(sectionPattern)];

  for (let index = 0; index < matches.length; index += 1) {
    const rawLabel = matches[index][1].trim().toLowerCase();
    const field = sectionAliases.get(rawLabel);
    if (!field) continue;

    const start = matches[index].index + matches[index][0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : body.length;
    if (Object.hasOwn(result, field)) throw new Error("重复表单字段 " + field);
    result[field] = normalizeValue(body.slice(start, end));
  }

  return result;
}

function loadCityDictionary() {
  const raw = JSON.parse(readFileSync(citiesPath, "utf8"));
  const cities = Array.isArray(raw?.cities) ? raw.cities : [];
  return createCityResolver(cities);
}

function parseClearFields(rawValue) {
  const fields = String(rawValue ?? "")
    .split(/[,，、\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  const normalized = [];
  for (const field of fields) {
    const canonical = textFields.find((candidate) => candidate.toLowerCase() === field.toLowerCase());
    if (!canonical || !clearableFields.has(canonical)) {
      throw new Error(
        `clearFields 只能填写可清空的可选字段（${[...clearableFields].join(", ")}），收到：${field}`
      );
    }
    normalized.push(canonical);
  }
  return new Set(normalized);
}

function parseMapAction(rawValue) {
  const value = String(rawValue ?? "").trim().toLowerCase();
  if (!value) return "keep";
  if (!mapActions.has(value)) {
    throw new Error(`mapAction 只能是 keep、enable 或 revoke，收到：${rawValue}`);
  }
  return value;
}

function parseConsent(rawValue) {
  return /\[[xX]\]/.test(String(rawValue ?? ""));
}

function resolveCityInput(rawValue, cityResolver) {
  const raw = String(rawValue ?? "").trim();
  if (!raw) return { raw: "", city: null, code: "" };
  const city = cityResolver.resolve(raw);
  return { raw, city, code: city?.code ?? "" };
}

function validateCityCode(code, cityResolver) {
  if (!code) return "";
  if (!/^\d{6}$/.test(code)) {
    throw new Error(`mapCityCode「${code}」必须是六位数字行政区划代码。`);
  }
  if (!cityResolver.byCode.has(code)) {
    throw new Error(
      `mapCityCode「${code}」不在 src/data/cities.json 城市字典中，请先核验并补充城市字典。`
    );
  }
  return code;
}

function assertValidRequiredFields(input) {
  for (const field of requiredFields) {
    if (!input[field]) {
      throw new Error(`Issue form is missing required field: ${field}`);
    }
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    throw new Error("slug 只能使用小写字母、数字和单个短横线，例如 student-a。");
  }
}

function readPeopleModule(filePath) {
  const source = readFileSync(filePath, "utf8");
  const executable = source
    .replace("export const peopleIntro =", "const peopleIntro =")
    .replace("export const people =", "const people =");

  return Function(`${executable}; return { peopleIntro, people };`)();
}

function splitKeywords(value) {
  return value
    .split(/[，,、]/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

/**
 * 地图授权规则：
 * - keep：保持原授权；若 location 或 mapCityCode 变化（城市变更），新位置不自动公开，强制关闭。
 * - enable：必须勾选明确授权；城市变更时必须同时提供新的有效 mapCityCode。
 * - revoke：撤回授权，删除地图配置（不再生成公开地图数据）。
 */
function resolveMapConfig(existing, input, cityResolver) {
  const action = parseMapAction(input.mapAction);
  const oldMap = existing && existing.map && typeof existing.map === "object" ? existing.map : null;

  // 撤回授权优先：无需校验/解析城市代码，直接删除地图配置。
  if (action === "revoke") {
    return { map: undefined, action, revoked: Boolean(oldMap) };
  }

  const hasConsent = parseConsent(input.mapConsent);
  const oldCityCode = typeof oldMap?.cityCode === "string" ? oldMap.cityCode.trim() : "";
  if (oldMap?.locations) {
    if (action !== "keep" || input.mapCityCode) throw new Error("请使用「添加或批量更新成长足迹」或「编辑或撤回单段成长足迹」表单");
    if (input.location === existing.location) return { map: oldMap, action };
    // 资料中的所在地变化时撤下当前点，不能影响其余已授权历史。
    const locations = oldMap.locations.map(item => item.current ? { ...item, visible: false } : item);
    return { map: { ...oldMap, locations }, action, forcedDisabled: true };
  }
  const oldEnabled = Boolean(oldMap?.enabled);
  const cityInput = resolveCityInput(input.mapCityCode, cityResolver);
  const inputCityCode = cityInput.code;
  if (cityInput.city && cityInput.raw !== inputCityCode) {
    console.log(
      `地图城市输入「${cityInput.raw}」已规范为 ${inputCityCode}（${cityInput.city.province}${cityInput.city.fullName}）`
    );
  }
  const locationChanged = Boolean(existing) && input.location !== existing.location;
  const cityCodeChanged = Boolean(inputCityCode) && inputCityCode !== oldCityCode;
  const cityChanged = locationChanged || cityCodeChanged;

  if (action === "enable") {
    if (!hasConsent) {
      throw new Error("选择 enable 时必须在 mapConsent 中勾选明确授权确认。");
    }
    if (cityChanged && !inputCityCode) {
      throw new Error(
        "location 或地图城市发生变化时，重新公开新位置必须填写有效的 mapCityCode 并明确授权。"
      );
    }
    const nextCityCode = inputCityCode || oldCityCode;
    if (!nextCityCode) {
      throw new Error("开启地图公开必须填写有效的 mapCityCode。");
    }
    validateCityCode(nextCityCode, cityResolver);
    return { map: { enabled: true, cityCode: nextCityCode }, action };
  }

  // keep：未填写/保持原值
  if (!existing) {
    // 新增同学默认不公开地图；若填写了城市代码则仅保存为未授权状态。
    return inputCityCode
      ? { map: { enabled: false, cityCode: inputCityCode }, action }
      : { map: undefined, action };
  }

  if (cityChanged) {
    // 城市变更但未明确重新授权：强制关闭；若 location 变了却没有提供新城市代码，同时清空旧城市代码。
    const nextCityCode = inputCityCode || (locationChanged ? "" : oldCityCode);
    if (!nextCityCode) {
      return { map: undefined, action, forcedDisabled: true };
    }
    return { map: { enabled: false, cityCode: nextCityCode }, action, forcedDisabled: true };
  }

  // 城市与授权操作都未变化：保持原值（包括原有未公开/关闭状态）。
  if (!oldMap) return { map: undefined, action };
  return {
    map: {
      enabled: oldEnabled,
      cityCode: oldCityCode
    },
    action
  };
}

function buildPerson({ existing, input, clearFieldSet, mapResult }) {
  const person = existing ? { ...existing } : {};
  delete person.map;

  for (const field of textFields) {
    if (field === "slug" || field === "keywords") continue;
    if (clearFieldSet.has(field)) {
      person[field] = "";
      continue;
    }
    if (!existing || input[field]) {
      person[field] = input[field] ?? "";
    } else if (!(field in person)) {
      person[field] = "";
    }
  }

  person.slug = input.slug;
  person.keywords = splitKeywords(input.keywords);
  if (mapResult.map) {
    person.map = mapResult.map;
  }

  // 保持原有字段顺序，map 放在末尾便于 diff 与审核。
  const ordered = {
    slug: person.slug,
    initial: person.initial ?? "",
    name: person.name ?? "",
    photo: person.photo ?? "",
    location: person.location ?? "",
    school: person.school ?? "",
    direction: person.direction ?? "",
    keywords: Array.isArray(person.keywords) ? person.keywords : [],
    text: person.text ?? "",
    currentStatus: person.currentStatus ?? "",
    highlight: person.highlight ?? "",
    toPastSelf: person.toPastSelf ?? "",
    messageToClass: person.messageToClass ?? "",
    favoriteMemory: person.favoriteMemory ?? "",
    contact: person.contact ?? ""
  };
  if (person.map) ordered.map = { ...person.map };
  return ordered;
}

function quote(value) {
  return JSON.stringify(value);
}

function formatPerson(person) {
  const lines = [
    `    slug: ${quote(person.slug)},`,
    `    initial: ${quote(person.initial)},`,
    `    name: ${quote(person.name)},`,
    `    photo: ${quote(person.photo ?? "")},`,
    `    location: ${quote(person.location)},`,
    `    school: ${quote(person.school)},`,
    `    direction: ${quote(person.direction)},`,
    `    keywords: [${person.keywords.map(quote).join(", ")}],`,
    `    text: ${quote(person.text)},`,
    `    currentStatus: ${quote(person.currentStatus)},`,
    `    highlight: ${quote(person.highlight)},`,
    `    toPastSelf: ${quote(person.toPastSelf)},`,
    `    messageToClass: ${quote(person.messageToClass)},`,
    `    favoriteMemory: ${quote(person.favoriteMemory)},`,
    `    contact: ${quote(person.contact ?? "")}`
  ];
  if (person.map?.locations) {
    lines[lines.length - 1] += ",";
    lines.push("    map: " + JSON.stringify(person.map, null, 2).replaceAll("\n", "\n    "));
  } else if (person.map) {
    lines[lines.length - 1] += ",";
    lines.push(
      `    map: { enabled: ${Boolean(person.map.enabled)}, cityCode: ${quote(person.map.cityCode ?? "")} }`
    );
  }
  return `  {\n${lines.join("\n")}\n  }`;
}

function formatPeopleModule(peopleIntro, people) {
  return `export const peopleIntro = {
  title: ${quote(peopleIntro.title)},
  text: ${quote(peopleIntro.text)}
};

export const people = [
${people.map(formatPerson).join(",\n")}
];
`;
}

function main() {
  const input = parseIssueForm(issueBody);
  const batch = batchSections.some(([, key]) => Object.hasOwn(input, key));
  const journey = Object.hasOwn(input, "journeyAction");
  if (!journey && !batch) assertValidRequiredFields(input);
  const clearFieldSet = parseClearFields(input.clearFields);
  const cityResolver = loadCityDictionary();

  const { peopleIntro, people } = readPeopleModule(peoplePath);
  const existingIndex = people.findIndex((person) => person.slug === input.slug);
  const existing = existingIndex >= 0 ? people[existingIndex] : null;
  if (journey || batch) {
    if (!existing) throw new Error("请先创建同学资料并核对 slug");
    if (batch && Object.keys(input).some(key => key !== "slug" && !batchSections.some(([, field]) => field === key))) {
      throw new Error("请勿将批量经历与其他表单混合提交");
    }
    if (input.mapAction || input.name) throw new Error("请勿混合提交成长足迹和个人资料");
    const map = batch ? editJourneyBatch(existing.map, input, cityResolver) : editJourney(existing.map, input, cityResolver);
    if (map) existing.map = map;
    else delete existing.map;
    writeFileSync(peoplePath, formatPeopleModule(peopleIntro, people), "utf8");
    console.log("已处理成长足迹：" + (batch ? "批量更新" : input.journeyAction));
    return;
  }
  const mapResult = resolveMapConfig(existing, input, cityResolver);
  const nextPerson = buildPerson({ existing, input, clearFieldSet, mapResult });

  if (existingIndex >= 0) {
    people[existingIndex] = nextPerson;
    console.log(`Updated existing person: ${input.slug}`);
  } else {
    people.push(nextPerson);
    console.log(`Added new person: ${input.slug}`);
  }

  if (mapResult.action !== "keep") {
    console.log(`Map action: ${mapResult.action}`);
  }
  if (mapResult.revoked) {
    console.log(`Revoked map consent for: ${input.slug}`);
  }
  if (mapResult.forcedDisabled) {
    console.log(`Map publicity disabled after city change for: ${input.slug}`);
  }

  writeFileSync(peoplePath, formatPeopleModule(peopleIntro, people), "utf8");
  console.log(`Wrote ${relative(process.cwd(), peoplePath)}`);
}

try {
  main();
} catch (error) {
  console.error(`[people-update] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
