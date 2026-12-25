import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const prefecturesPath = path.join(projectRoot, "node_modules/cn-atlas/prefectures.json");
const provincesPath = path.join(projectRoot, "node_modules/cn-atlas/provinces.json");
const outputPath = path.resolve(process.env.CITIES_OUT_PATH ?? path.join(projectRoot, "src/data/cities.json"));

const MUNICIPALITY_CITY_CODES = {
  "110000": "110100",
  "120000": "120100",
  "310000": "310100",
  "500000": "500100"
};

const CURATED_COORDINATES = {
  "110100": [116.4074, 39.9042]
};

const CURATED_ALIASES = {
  "110100": ["京"],
  "140581": [
    "山西高平",
    "山西省高平",
    "山西高平市",
    "山西省高平市",
    "晋城高平",
    "晋城高平市",
    "山西晋城高平",
    "山西省晋城高平",
    "山西晋城高平市",
    "山西省晋城高平市",
    "gaoping"
  ]
};

const EXTRA_CITIES = [
  {
    code: "140581",
    name: "高平",
    fullName: "高平市",
    province: "山西省",
    provinceCode: "140000",
    prefectureCode: "140500",
    coordinates: [112.9239, 35.798]
  }
];

// 仅在自治州/自治县名称末尾剥离民族名称，避免误伤“白沙”“陵水”等真实地名用字。
const ETHNIC_AT_END =
  /(?:土家族|土族|蒙古族|藏族|回族|维吾尔族|哈萨克族|柯尔克孜族|锡伯族|塔吉克族|乌孜别克族|俄罗斯族|达斡尔族|鄂温克族|鄂伦春族|朝鲜族|满族|侗族|苗族|彝族|壮族|布依族|水族|瑶族|白族|哈尼族|傣族|傈僳族|拉祜族|佤族|纳西族|景颇族|布朗族|普米族|怒族|阿昌族|德昂族|基诺族|独龙族|黎族|畲族|高山族|仡佬族|羌族|门巴族|珞巴族|保安族|东乡族|撒拉族|裕固族|京族|毛南族|仫佬族|蒙古|柯尔克孜|哈萨克)$/;

function roundNumber(value) {
  return Math.round(value * 1e5) / 1e5;
}

function shortenProvinceName(fullName) {
  return fullName.replace(/省|市|自治区|壮族|回族|维吾尔|特别行政区/g, "");
}

function shortenPrefectureName(fullName) {
  if (/特别行政区$/.test(fullName)) return fullName.replace(/特别行政区$/, "");
  if (/自治州$/.test(fullName) || /自治县$/.test(fullName)) {
    let name = fullName.replace(/自治州$|自治县$/, "");
    let previous;
    do {
      previous = name;
      name = name.replace(ETHNIC_AT_END, "");
    } while (name !== previous);
    return name;
  }
  return fullName.replace(/(?:林区|地区|盟|市|县|区)$/, "");
}

function ringArea(ring) {
  let sum = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[index + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function ringCentroid(ring) {
  let doubleArea = 0;
  let cx = 0;
  let cy = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[index + 1];
    const cross = x1 * y2 - x2 * y1;
    doubleArea += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(doubleArea) < 1e-12) return null;
  return [cx / (3 * doubleArea), cy / (3 * doubleArea)];
}

function geometryCentroid(geometry) {
  const polygons =
    geometry?.type === "Polygon"
      ? [geometry.coordinates]
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates
        : [];

  let bestRing = null;
  let bestArea = -1;
  let fallback = null;

  for (const polygon of polygons) {
    const outer = polygon?.[0];
    if (!Array.isArray(outer) || outer.length < 4) continue;
    const area = Math.abs(ringArea(outer));
    const centroid = ringCentroid(outer);
    if (!centroid) continue;
    if (!fallback) fallback = centroid;
    if (area > bestArea) {
      bestArea = area;
      bestRing = centroid;
    }
  }

  const point = bestRing ?? fallback;
  if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
  return [roundNumber(point[0]), roundNumber(point[1])];
}

function buildAliases(entry, pinyin) {
  const provinceShort = shortenProvinceName(entry.province);
  const candidates = new Set([entry.name, entry.fullName]);
  if (provinceShort !== entry.name) {
    candidates.add(`${provinceShort}${entry.name}`);
    candidates.add(`${provinceShort}${entry.fullName}`);
  }
  if (entry.province !== entry.fullName) {
    candidates.add(`${entry.province}${entry.name}`);
    candidates.add(`${entry.province}${entry.fullName}`);
  }
  if (pinyin) candidates.add(pinyin.toLowerCase());
  for (const alias of CURATED_ALIASES[entry.code] ?? []) candidates.add(alias);
  for (const alias of entry.aliases ?? []) candidates.add(alias);

  const baseValues = new Set([entry.name, entry.fullName]);
  return [...candidates]
    .map((value) => value.trim())
    .filter((value) => value && !baseValues.has(value))
    .filter((value, index, list) => list.indexOf(value) === index);
}

function main() {
  const provinces = JSON.parse(readFileSync(provincesPath, "utf8")).features;
  const provinceByCode = new Map();
  for (const item of provinces) {
    const code = item.properties["区划码"];
    provinceByCode.set(code, {
      code,
      name: item.properties["地名"]
    });
  }

  const prefectures = JSON.parse(readFileSync(prefecturesPath, "utf8")).features;
  const entries = new Map();

  for (const item of prefectures) {
    const atlasCode = item.properties["区划码"];
    const fullName = item.properties["地名"];
    const provinceCode = `${atlasCode.slice(0, 2)}0000`;
    const province = provinceByCode.get(provinceCode);
    if (!province) {
      throw new Error(`地级数据 ${atlasCode} 找不到所属省级地区 ${provinceCode}`);
    }

    const cityCode = MUNICIPALITY_CITY_CODES[atlasCode] ?? atlasCode;
    const prefectureCode = MUNICIPALITY_CITY_CODES[atlasCode] ? atlasCode : atlasCode;
    const coordinates = CURATED_COORDINATES[cityCode] ?? geometryCentroid(item.geometry);
    if (!coordinates) {
      throw new Error(`无法计算城市 ${fullName}（${atlasCode}）的中心点坐标`);
    }

    const entry = {
      code: cityCode,
      name: shortenPrefectureName(fullName),
      fullName,
      province: province.name,
      provinceCode,
      prefectureCode,
      coordinates,
      aliases: []
    };
    entry.aliases = buildAliases(entry, item.properties.name);
    entries.set(cityCode, entry);
  }

  for (const extra of EXTRA_CITIES) {
    const entry = { ...extra, aliases: [] };
    entry.aliases = buildAliases(entry, null);
    entries.set(entry.code, entry);
  }

  const cities = [...entries.values()].sort((left, right) => left.code.localeCompare(right.code));
  const duplicateNames = new Map();
  for (const city of cities) {
    const list = duplicateNames.get(city.name) ?? [];
    list.push(city);
    duplicateNames.set(city.name, list);
  }
  const duplicates = [...duplicateNames.entries()].filter(([, list]) => list.length > 1);

  const output = {
    version: 2,
    description:
      "班级地图城市字典。覆盖 cn-atlas 全国 34 个省级行政区下的 372 个地级/直辖行政单元边界要素，并额外收录高平市（140581）。代码为六位行政区划代码，坐标为 WGS84 经度纬度：北京、高平使用人工核验的城市中心点，其余地级市条目由 cn-atlas 行政边界最大多边形质心近似计算，仅用于班级纪念地图城市中心点示意，不是官方测绘或导航坐标。",
    coordinateSystem: "WGS84",
    cities
  };

  writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`[cities] 已生成 ${cities.length} 个城市条目 -> ${path.relative(projectRoot, outputPath)}`);
  if (duplicates.length > 0) {
    console.log(
      `[cities] 重名简称（可通过省份+城市名区分）：${duplicates
        .map(([name, list]) => `${name}(${list.map((city) => city.code).join("/")})`)
        .join("、")}`
    );
  }
}

main();
