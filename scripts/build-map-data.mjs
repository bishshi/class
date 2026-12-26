import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const outRoot = path.resolve(process.env.MAP_OUT_DIR ?? projectRoot);
const checkOnly = process.argv.includes("--check");
const peoplePath = path.resolve(process.env.MAP_PEOPLE_PATH ?? path.join(projectRoot, "src/data/people.ts"));
const citiesPath = path.resolve(process.env.MAP_CITIES_PATH ?? path.join(projectRoot, "src/data/cities.json"));
const dataDir = path.join(outRoot, "src/data");
const classMapDataPath = path.join(dataDir, "class-map.generated.json");
const provinceIndexPath = path.join(dataDir, "province-index.generated.json");
const manifestPath = path.join(dataDir, "map-manifest.generated.json");
const boundariesDir = path.join(outRoot, "public/maps/boundaries");
const prefecturesDir = path.join(boundariesDir, "prefectures");
const atlasPath = path.join(projectRoot, "node_modules/cn-atlas/cn-atlas.json");
const SOURCE_LABEL = "cn-atlas 0.1.2（2023，基于 ruiduobao/shengshixian.com 数据整理，ISC License）";
const CHINA_BOUNDS = { minLng: 72, maxLng: 136, minLat: 2.5, maxLat: 54.5 };

const errors = [];

function fail(message) {
  errors.push(message);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidCode(code, suffix = null) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return false;
  if (suffix && !code.endsWith(suffix)) return false;
  if (code.endsWith("000000")) return false;
  return true;
}

function readPeopleModule(filePath) {
  const source = readFileSync(filePath, "utf8");
  const executable = source
    .replace("export const peopleIntro =", "const peopleIntro =")
    .replace("export const people =", "const people =");

  return Function(`${executable}; return { peopleIntro, people };`)();
}

function validateCities(dictionary) {
  if (!isRecord(dictionary)) {
    fail("src/data/cities.json 必须是对象。");
    return [];
  }
  if (dictionary.coordinateSystem !== "WGS84") {
    fail("cities.json 的 coordinateSystem 必须明确写为 WGS84。");
  }
  if (!Array.isArray(dictionary.cities)) {
    fail("cities.json 缺少 cities 数组。");
    return [];
  }

  const seenCodes = new Set();
  const validCities = [];

  for (const [index, city] of dictionary.cities.entries()) {
    const prefix = `cities.json.cities[${index}]`;
    if (!isRecord(city)) {
      fail(`${prefix} 必须是对象。`);
      continue;
    }

    const code = typeof city.code === "string" ? city.code.trim() : "";
    if (!isValidCode(code)) {
      fail(`${prefix}.code 必须是六位行政区划代码，当前为「${String(city.code ?? "")}」。`);
    }
    if (seenCodes.has(code)) {
      fail(`cities.json 中城市代码 ${code} 重复。`);
    }
    seenCodes.add(code);

    for (const field of ["name", "fullName", "province"]) {
      if (typeof city[field] !== "string" || !city[field].trim()) {
        fail(`${prefix}.${field} 不能为空。`);
      }
    }

    const provinceCode = typeof city.provinceCode === "string" ? city.provinceCode.trim() : "";
    if (!isValidCode(provinceCode, "0000")) {
      fail(`${prefix}.provinceCode 必须是六位省级代码，当前为「${String(city.provinceCode ?? "")}」。`);
    } else if (code.slice(0, 2) !== provinceCode.slice(0, 2)) {
      fail(`${prefix} 的城市代码 ${code} 与省级代码 ${provinceCode} 不属于同一省级地区。`);
    }

    const prefectureCode = typeof city.prefectureCode === "string" ? city.prefectureCode.trim() : "";
    if (!isValidCode(prefectureCode)) {
      fail(`${prefix}.prefectureCode 必须是六位行政区划代码。`);
    }

    const coordinates = city.coordinates;
    if (
      !Array.isArray(coordinates) ||
      coordinates.length !== 2 ||
      !coordinates.every((value) => typeof value === "number" && Number.isFinite(value))
    ) {
      fail(`${prefix}.coordinates 必须是 [经度, 纬度] 两个有限数字。`);
    } else {
      const [lng, lat] = coordinates;
      if (
        lng < CHINA_BOUNDS.minLng ||
        lng > CHINA_BOUNDS.maxLng ||
        lat < CHINA_BOUNDS.minLat ||
        lat > CHINA_BOUNDS.maxLat
      ) {
        fail(`${prefix}.coordinates 超出中国城市坐标校验范围（WGS84）：${JSON.stringify(coordinates)}。`);
      }
    }

    if (city.aliases !== undefined) {
      if (!Array.isArray(city.aliases) || !city.aliases.every((alias) => typeof alias === "string" && alias.trim())) {
        fail(`${prefix}.aliases 必须是非空字符串数组。`);
      }
    }

    validCities.push({ ...city, code, provinceCode, prefectureCode });
  }

  return validCities;
}

function validatePeople(people, cityCodeSet, cityByCode) {
  if (!Array.isArray(people)) {
    fail("people.ts 中的 people 必须是数组。");
    return;
  }

  const seenSlugs = new Set();
  const publishedPeople = [];
  const cityCounts = new Map();

  for (const [index, person] of people.entries()) {
    const prefix = `people[${index}]`;
    if (!isRecord(person)) {
      fail(`${prefix} 必须是对象。`);
      continue;
    }

    const slug = typeof person.slug === "string" ? person.slug.trim() : "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      fail(`${prefix}.slug「${slug}」不合法，只能使用小写字母、数字和单个短横线。`);
    }
    if (seenSlugs.has(slug)) {
      fail(`people.ts 中 slug「${slug}」重复。`);
    }
    seenSlugs.add(slug);

    if (person.map === undefined) continue;

    const mapConfig = person.map;
    if (!isRecord(mapConfig)) {
      fail(`${prefix}.map 必须是对象，例如 { enabled: true, cityCode: "110100" }。`);
      continue;
    }
    if (typeof mapConfig.enabled !== "boolean") {
      fail(`${prefix}.map.enabled 必须是布尔值。`);
      continue;
    }

    const cityCode = typeof mapConfig.cityCode === "string" ? mapConfig.cityCode.trim() : "";
    if (cityCode) {
      if (!/^\d{6}$/.test(cityCode)) {
        fail(`${prefix}.map.cityCode「${cityCode}」必须是六位数字行政区划代码。`);
      } else if (!cityCodeSet.has(cityCode)) {
        fail(`${prefix}.map.cityCode「${cityCode}」不在 src/data/cities.json 城市字典中。`);
      }
    }

    if (mapConfig.enabled) {
      if (!cityCode) {
        fail(`${prefix} 已开启地图公开（map.enabled=true），但没有填写 map.cityCode。`);
        continue;
      }
      const entry = cityByCode.get(cityCode);
      if (!entry) continue;
      const publicPerson = {
        slug,
        initial: String(person.initial ?? ""),
        name: String(person.name ?? ""),
        photo: String(person.photo ?? ""),
        school: String(person.school ?? ""),
        direction: String(person.direction ?? ""),
        keywords: Array.isArray(person.keywords) ? person.keywords.map(String) : []
      };
      publishedPeople.push({ cityCode, entry, person: publicPerson });
      cityCounts.set(cityCode, (cityCounts.get(cityCode) ?? 0) + 1);
    }
  }

  return { publishedPeople, cityCounts };
}

function roundNumber(value) {
  return Math.round(value * 1e5) / 1e5;
}

function normalizeRing(ring) {
  const normalized = [];
  for (const position of ring) {
    if (!Array.isArray(position) || position.length < 2) continue;
    const point = [roundNumber(position[0]), roundNumber(position[1])];
    const previous = normalized[normalized.length - 1];
    if (previous && previous[0] === point[0] && previous[1] === point[1]) continue;
    normalized.push(point);
  }

  if (normalized.length === 0) return null;
  const first = normalized[0];
  const last = normalized[normalized.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    normalized.push([first[0], first[1]]);
  }

  return normalized.length >= 4 ? normalized : null;
}

function normalizePolygonCoordinates(rings) {
  const normalized = [];
  for (const ring of rings) {
    const nextRing = normalizeRing(ring);
    if (nextRing) normalized.push(nextRing);
  }
  return normalized.length > 0 ? normalized : null;
}

function normalizeGeometry(geometry) {
  if (!geometry) return null;
  if (geometry.type === "Polygon") {
    const coordinates = normalizePolygonCoordinates(geometry.coordinates);
    return coordinates ? { type: "Polygon", coordinates } : null;
  }
  if (geometry.type === "MultiPolygon") {
    const coordinates = geometry.coordinates
      .map((polygon) => normalizePolygonCoordinates(polygon))
      .filter(Boolean);
    return coordinates.length > 0 ? { type: "MultiPolygon", coordinates } : null;
  }
  return geometry;
}

function toFeatureCollection(features, propertiesMapper) {
  return {
    type: "FeatureCollection",
    features: features
      .map((item) => {
        const geometry = normalizeGeometry(item.geometry);
        if (!geometry) return null;
        const properties = propertiesMapper(item.properties ?? {});
        return {
          type: "Feature",
          id: properties.code,
          properties,
          geometry
        };
      })
      .filter(Boolean)
  };
}

function getText(properties, keys) {
  for (const key of keys) {
    if (typeof properties[key] === "string" && properties[key].trim()) {
      return properties[key].trim();
    }
  }
  return "";
}

function readAtlas() {
  if (!existsSync(atlasPath)) {
    throw new Error("未找到 cn-atlas 数据，请先执行 pnpm install。");
  }
  return JSON.parse(readFileSync(atlasPath, "utf8"));
}

function geometryBounds(geometry) {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let found = false;

  const visit = (coordinates) => {
    if (!Array.isArray(coordinates)) return;
    if (coordinates.length >= 2 && typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
      const [lng, lat] = coordinates;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      found = true;
      minLng = Math.min(minLng, lng);
      minLat = Math.min(minLat, lat);
      maxLng = Math.max(maxLng, lng);
      maxLat = Math.max(maxLat, lat);
      return;
    }
    for (const child of coordinates) visit(child);
  };

  if (geometry?.type === "GeometryCollection") {
    for (const child of geometry.geometries) visit(child.coordinates);
  } else {
    visit(geometry?.coordinates);
  }

  return found ? [minLng, minLat, maxLng, maxLat] : null;
}

function ringSignedArea(ring) {
  let sum = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[index + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function ringCentroid(ring) {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[index + 1];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(area) < 1e-12) {
    const first = ring[0] ?? [0, 0];
    return [first[0], first[1]];
  }
  return [cx / (3 * area), cy / (3 * area)];
}

function pointInRing(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point, polygon) {
  if (!polygon.length || !pointInRing(point, polygon[0])) return false;
  for (let index = 1; index < polygon.length; index += 1) {
    if (pointInRing(point, polygon[index])) return false;
  }
  return true;
}

function sampleRing(ring, maxPoints = 180) {
  if (ring.length <= maxPoints) return ring;
  const step = Math.ceil((ring.length - 1) / maxPoints);
  const sampled = [];
  for (let index = 0; index < ring.length - 1; index += step) sampled.push(ring[index]);
  sampled.push(ring[0]);
  return sampled;
}

function distanceToSegmentSquared(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-18) {
    const px = point[0] - start[0];
    const py = point[1] - start[1];
    return px * px + py * py;
  }
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared));
  const px = point[0] - (start[0] + t * dx);
  const py = point[1] - (start[1] + t * dy);
  return px * px + py * py;
}

function distanceToRingSquared(point, ring) {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < ring.length - 1; index += 1) {
    best = Math.min(best, distanceToSegmentSquared(point, ring[index], ring[index + 1]));
  }
  return best;
}

/**
 * 为省级名称标注选取一个落在行政区内部、尽量远离边界的点。
 * 先用最大多边形质心；质心落在凹形边界外时，退回内部网格搜索（类似简化版 polylabel）。
 */
function chooseLabelPoint(geometry) {
  const polygons =
    geometry?.type === "Polygon"
      ? [geometry.coordinates]
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  const validPolygons = polygons.filter((polygon) => Array.isArray(polygon) && polygon[0]?.length >= 4);
  if (validPolygons.length === 0) return null;

  let largest = validPolygons[0];
  let largestArea = Math.abs(ringSignedArea(largest[0]));
  for (const polygon of validPolygons.slice(1)) {
    const area = Math.abs(ringSignedArea(polygon[0]));
    if (area > largestArea) {
      largest = polygon;
      largestArea = area;
    }
  }

  const outer = largest[0];
  const centroid = ringCentroid(outer);
  if (pointInPolygon(centroid, largest)) {
    return [roundNumber(centroid[0]), roundNumber(centroid[1])];
  }

  const [minLng, minLat, maxLng, maxLat] = geometryBounds({ type: "Polygon", coordinates: largest });
  const center = [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
  if (pointInPolygon(center, largest)) {
    return [roundNumber(center[0]), roundNumber(center[1])];
  }

  let bestPoint = null;
  let bestScore = -1;
  const bounds = geometryBounds({ type: "Polygon", coordinates: largest });
  const distanceRings = largest.map((ring) => sampleRing(ring));
  const steps = 20;
  for (let row = 1; row < steps; row += 1) {
    for (let column = 1; column < steps; column += 1) {
      const point = [
        bounds[0] + ((bounds[2] - bounds[0]) * column) / steps,
        bounds[1] + ((bounds[3] - bounds[1]) * row) / steps
      ];
      if (!pointInPolygon(point, largest)) continue;
      let score = Number.POSITIVE_INFINITY;
      for (const ring of distanceRings) {
        score = Math.min(score, distanceToRingSquared(point, ring));
      }
      if (score > bestScore) {
        bestScore = score;
        bestPoint = point;
      }
    }
  }

  if (bestPoint) return [roundNumber(bestPoint[0]), roundNumber(bestPoint[1])];
  const fallback = centroid.every(Number.isFinite) ? centroid : center;
  return [roundNumber(fallback[0]), roundNumber(fallback[1])];
}

function getProvinceLabelName(name) {
  const short = name.replace(
    /(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/,
    ""
  );
  return short || name;
}

function buildPublicMapDataset(publishedPeople, cityByCode) {
  const groups = new Map();
  for (const { cityCode, entry, person } of publishedPeople) {
    const group = groups.get(cityCode);
    if (group) {
      group.people.push(person);
    } else {
      groups.set(cityCode, { entry, people: [person] });
    }
  }

  const mapCities = [...groups.values()]
    .map(({ entry, people: cityPeople }) => ({
      key: entry.code,
      code: entry.code,
      name: entry.name,
      fullName: entry.fullName,
      province: entry.province,
      provinceCode: entry.provinceCode,
      prefectureCode: entry.prefectureCode,
      coordinates: [entry.coordinates[0], entry.coordinates[1]],
      longitude: entry.coordinates[0],
      latitude: entry.coordinates[1],
      people: cityPeople,
      peopleCount: cityPeople.length,
      aliases: Array.isArray(entry.aliases) ? [...entry.aliases] : []
    }))
    .sort(
      (left, right) =>
        right.peopleCount - left.peopleCount ||
        left.name.localeCompare(right.name, "zh-CN") ||
        left.code.localeCompare(right.code)
    );

  const cityRanking = mapCities.map((city) => ({
    code: city.code,
    name: city.name,
    fullName: city.fullName,
    province: city.province,
    provinceCode: city.provinceCode,
    peopleCount: city.peopleCount
  }));

  const provinceGroups = new Map();
  for (const city of mapCities) {
    const existing = provinceGroups.get(city.provinceCode);
    if (existing) {
      existing.peopleCount += city.peopleCount;
      existing.cityCount += 1;
    } else {
      provinceGroups.set(city.provinceCode, {
        code: city.provinceCode,
        name: city.province,
        peopleCount: city.peopleCount,
        cityCount: 1
      });
    }
  }

  const provinceRanking = [...provinceGroups.values()].sort(
    (left, right) =>
      right.peopleCount - left.peopleCount ||
      left.name.localeCompare(right.name, "zh-CN") ||
      left.code.localeCompare(right.code)
  );

  const stats = {
    publicPeopleCount: mapCities.reduce((total, city) => total + city.peopleCount, 0),
    cityCount: mapCities.length,
    provinceCount: provinceGroups.size,
    topCity: cityRanking[0] ?? null,
    provinceRanking,
    cityRanking
  };

  const originCity = cityByCode.get("140581");
  if (!originCity) {
    fail("cities.json 缺少母校纪念起点城市（高平，代码 140581）。");
    return null;
  }

  const origin = {
    code: "140581",
    label: "高平一中",
    cityName: originCity.name,
    province: originCity.province,
    coordinates: [originCity.coordinates[0], originCity.coordinates[1]],
    note: "以高平市城市中心点作纪念性示意，不代表学校校区精确位置。"
  };

  return { cities: mapCities, stats, origin };
}

async function build() {
  const dictionary = JSON.parse(readFileSync(citiesPath, "utf8"));
  const cities = validateCities(dictionary);
  const cityCodeSet = new Set(cities.map((city) => city.code));
  const cityByCode = new Map(cities.map((city) => [city.code, city]));
  const { people } = readPeopleModule(peoplePath);
  const { publishedPeople, cityCounts } = validatePeople(people, cityCodeSet, cityByCode);

  const atlas = readAtlas();
  const provinceCollection = feature(atlas, atlas.objects.provinces);
  const prefectureCollection = feature(atlas, atlas.objects.prefectures);
  const nationCollection = feature(atlas, atlas.objects.nation);

  const nation = toFeatureCollection(nationCollection.features, (properties) => ({
    code: "CN",
    name: getText(properties, ["地名", "name"]) || "中华人民共和国"
  }));
  nation.features.forEach((item) => {
    item.id = "CN";
  });

  const provinces = toFeatureCollection(provinceCollection.features, (properties) => {
    const code = getText(properties, ["区划码", "id"]);
    return {
      code,
      name: getText(properties, ["地名"]) || getText(properties, ["name"]),
      nameEn: getText(properties, ["name"])
    };
  }).features;

  const prefectureFeatures = toFeatureCollection(prefectureCollection.features, (properties) => {
    const code = getText(properties, ["区划码", "id"]);
    return {
      code,
      name: getText(properties, ["地名"]) || getText(properties, ["name"]),
      nameEn: getText(properties, ["name"]),
      provinceCode: `${code.slice(0, 2)}0000`
    };
  }).features;

  const validProvinceCodes = new Set(provinces.map((item) => item.properties.code));
  const validPrefectureCodes = new Set(prefectureFeatures.map((item) => item.properties.code));
  const coveredPrefectureCodes = new Set(cities.map((city) => city.prefectureCode));
  for (const city of cities) {
    if (!validProvinceCodes.has(city.provinceCode)) {
      fail(`城市 ${city.code}（${city.name}）的 provinceCode「${city.provinceCode}」不在省级边界数据中。`);
    }
    if (!validPrefectureCodes.has(city.prefectureCode)) {
      fail(`城市 ${city.code}（${city.name}）的 prefectureCode「${city.prefectureCode}」不在 cn-atlas 地级边界数据中。`);
    }
  }
  const missingPrefectureCodes = [...validPrefectureCodes].filter((code) => !coveredPrefectureCodes.has(code));
  if (missingPrefectureCodes.length > 0) {
    const preview = missingPrefectureCodes.slice(0, 8).join("、");
    fail(
      `cities.json 缺少 ${missingPrefectureCodes.length} 个 cn-atlas 地级行政区条目（${preview}${missingPrefectureCodes.length > 8 ? " 等" : ""}），请运行 pnpm map:cities 重新生成城市字典。`
    );
  }

  if (errors.length > 0) {
    throw new Error(`地图数据校验失败：\n- ${errors.join("\n- ")}`);
  }

  const mapDataset = buildPublicMapDataset(publishedPeople, cityByCode);
  if (!mapDataset || errors.length > 0) {
    throw new Error(`地图数据校验失败：\n- ${errors.join("\n- ")}`);
  }

  const provinceIndex = provinces
    .map((item) => {
      const bbox = geometryBounds(item.geometry);
      const labelPoint = chooseLabelPoint(item.geometry);
      return bbox && labelPoint
        ? {
            code: item.properties.code,
            name: item.properties.name,
            bbox,
            labelPoint
          }
        : null;
    })
    .filter(Boolean)
    .sort((left, right) => left.code.localeCompare(right.code));

  const provincePeopleCounts = new Map(
    mapDataset.stats.provinceRanking.map((province) => [province.code, province.peopleCount])
  );
  const provinceLabelFeatures = provinceIndex.map((province) => {
    const peopleCount = provincePeopleCounts.get(province.code) ?? 0;
    return {
      type: "Feature",
      id: province.code,
      properties: {
        code: province.code,
        name: getProvinceLabelName(province.name),
        fullName: province.name,
        hasClassmates: peopleCount > 0,
        peopleCount
      },
      geometry: {
        type: "Point",
        coordinates: province.labelPoint
      }
    };
  });
  const provinceLabelsFile = JSON.stringify({
    type: "FeatureCollection",
    features: provinceLabelFeatures
  });

  const prefectureGroups = new Map();
  for (const item of prefectureFeatures) {
    const provinceCode = item.properties.provinceCode;
    if (!validProvinceCodes.has(provinceCode)) {
      fail(`地级边界数据包含未知省级代码：${provinceCode}`);
      continue;
    }
    const group = prefectureGroups.get(provinceCode) ?? [];
    group.push(item);
    prefectureGroups.set(provinceCode, group);
  }

  const provinceFile = JSON.stringify({ type: "FeatureCollection", features: provinces });
  const nationFile = JSON.stringify(nation);
  const classMapFile = `${JSON.stringify(mapDataset, null, 2)}\n`;
  const provinceIndexFile = `${JSON.stringify(provinceIndex, null, 2)}\n`;
  const prefectureFiles = new Map();
  for (const provinceCode of [...prefectureGroups.keys()].sort()) {
    const collection = {
      type: "FeatureCollection",
      features: prefectureGroups.get(provinceCode)
    };
    prefectureFiles.set(provinceCode, JSON.stringify(collection));
  }

  const versionHash = createHash("sha256");
  versionHash.update(nationFile);
  versionHash.update(provinceFile);
  versionHash.update(classMapFile);
  versionHash.update(provinceIndexFile);
  versionHash.update(provinceLabelsFile);
  for (const [provinceCode, content] of prefectureFiles) {
    versionHash.update(provinceCode);
    versionHash.update(content);
  }
  const dataVersion = versionHash.digest("hex").slice(0, 12);

  let existingManifest = null;
  try {
    existingManifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    existingManifest = null;
  }

  const manifest = {
    dataVersion,
    generatedAt:
      existingManifest?.dataVersion === dataVersion && typeof existingManifest.generatedAt === "string"
        ? existingManifest.generatedAt
        : new Date().toISOString(),
    source: SOURCE_LABEL,
    files: {
      nation: `/maps/boundaries/nation.geojson?v=${dataVersion}`,
      provinces: `/maps/boundaries/provinces.geojson?v=${dataVersion}`,
      provinceLabels: `/maps/boundaries/province-labels.geojson?v=${dataVersion}`,
      prefectures: `/maps/boundaries/prefectures/{provinceCode}.geojson?v=${dataVersion}`
    },
    provincePrefectureFiles: Object.fromEntries(
      [...prefectureFiles.keys()].sort().map((provinceCode) => [
        provinceCode,
        `/maps/boundaries/prefectures/${provinceCode}.geojson?v=${dataVersion}`
      ])
    )
  };

  if (checkOnly) {
    const checks = [];
    if (existingManifest?.dataVersion !== dataVersion) {
      checks.push("src/data/map-manifest.generated.json 与最新数据不一致");
    }
    try {
      if (readFileSync(classMapDataPath, "utf8") !== classMapFile) {
        checks.push("src/data/class-map.generated.json 与最新公开数据不一致");
      }
    } catch {
      checks.push("缺少 src/data/class-map.generated.json");
    }
    try {
      if (readFileSync(provinceIndexPath, "utf8") !== provinceIndexFile) {
        checks.push("src/data/province-index.generated.json 与最新边界数据不一致");
      }
    } catch {
      checks.push("缺少 src/data/province-index.generated.json");
    }
    if (!existsSync(path.join(boundariesDir, "nation.geojson"))) {
      checks.push("缺少 public/maps/boundaries/nation.geojson");
    }
    if (!existsSync(path.join(boundariesDir, "provinces.geojson"))) {
      checks.push("缺少 public/maps/boundaries/provinces.geojson");
    }
    try {
      if (readFileSync(path.join(boundariesDir, "province-labels.geojson"), "utf8") !== provinceLabelsFile) {
        checks.push("public/maps/boundaries/province-labels.geojson 与最新省级标注数据不一致");
      }
    } catch {
      checks.push("缺少 public/maps/boundaries/province-labels.geojson");
    }
    for (const provinceCode of prefectureFiles.keys()) {
      if (!existsSync(path.join(prefecturesDir, `${provinceCode}.geojson`))) {
        checks.push(`缺少 public/maps/boundaries/prefectures/${provinceCode}.geojson`);
      }
    }
    if (checks.length > 0) {
      throw new Error(`地图生成物不是最新状态：\n- ${checks.join("\n- ")}\n请运行 pnpm map:build 重新生成。`);
    }
    console.log(
      `[map] 校验通过：${cities.length} 个城市字典条目，${publishedPeople.length} 位公开同学，${cityCounts.size} 座公开城市，${provinces.length} 个省级边界，${prefectureFeatures.length} 个地级边界。`
    );
    return;
  }

  await mkdir(dataDir, { recursive: true });
  await mkdir(boundariesDir, { recursive: true });
  await rm(prefecturesDir, { recursive: true, force: true });
  await mkdir(prefecturesDir, { recursive: true });
  await mkdir(path.join(outRoot, "public/maps/data"), { recursive: true });
  await mkdir(path.join(outRoot, "public/maps/styles"), { recursive: true });
  await mkdir(path.join(outRoot, "public/maps/fonts"), { recursive: true });
  await mkdir(path.join(outRoot, "public/maps/tiles"), { recursive: true });

  await writeFile(path.join(boundariesDir, "nation.geojson"), nationFile, "utf8");
  await writeFile(path.join(boundariesDir, "provinces.geojson"), provinceFile, "utf8");
  await writeFile(path.join(boundariesDir, "province-labels.geojson"), provinceLabelsFile, "utf8");
  for (const [provinceCode, content] of prefectureFiles) {
    await writeFile(path.join(prefecturesDir, `${provinceCode}.geojson`), content, "utf8");
  }
  await writeFile(classMapDataPath, classMapFile, "utf8");
  await writeFile(provinceIndexPath, provinceIndexFile, "utf8");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(
    `[map] 已生成 ${provinces.length} 个省级边界、${prefectureFeatures.length} 个地级边界（${prefectureFiles.size} 个省级分片），版本 ${dataVersion}。`
  );
  console.log(
    `[map] 当前公开数据：${publishedPeople.length} 位同学，${cityCounts.size} 座城市（${cities.length} 个字典条目）。`
  );
}

try {
  await build();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
