import { journeyLines } from "../../src/lib/map/trails";
import { filterDataset, rankCities } from "../../src/lib/map/journeys";
import assert from "node:assert/strict";
import test from "node:test";
import { clusterCities, getCityBounds, getClusterRadius } from "../../src/lib/map/clustering";
import { parseMapExternalConfig } from "../../src/lib/map/config";
import {
  buildMapQuery,
  getMapMaxZoom,
  hasDetailBaseMap,
  MAP_LIMITS,
  parseMapUrl
} from "../../src/lib/map/interactions";
import { buildSearchIndex, fuzzyFieldScore, searchMap } from "../../src/lib/map/search";
import {
  buildMapStyle,
  getAvailableThemes,
  mapThemes,
  paletteToCssVariables,
  resolveThemeId
} from "../../src/lib/map/themes";
import {
  buildHighlightTrail,
  buildTrailsGeoJson,
  buildTrailFeature,
  greatCircleLine
} from "../../src/lib/map/trails";
import type {
  MapCity,
  MapDataset,
  MapExternalConfig,
  MapManifest,
  PublicMapPerson
} from "../../src/lib/map/types";

function person(slug: string, name: string, direction: string, school = "示例大学"): PublicMapPerson {
  return {
    slug,
    initial: name.slice(0, 1),
    name,
    photo: "",
    direction,
    locations: [{ type: "current", current: true, cityCode: "", organization: school }],
    keywords: ["关键词"]
  };
}

function city(
  code: string,
  name: string,
  province: string,
  provinceCode: string,
  coordinates: [number, number],
  people: PublicMapPerson[],
  aliases: string[] = []
): MapCity {
  return {
    key: code,
    code,
    name,
    fullName: `${name}市`,
    province,
    provinceCode,
    prefectureCode: provinceCode,
    coordinates,
    longitude: coordinates[0],
    latitude: coordinates[1],
    people: people.map(p => ({ ...p, locations: p.locations.map(item => ({ ...item, cityCode: code })) })),
    peopleCount: people.length,
    aliases
  };
}

const beijing = city(
  "110100",
  "北京",
  "北京市",
  "110000",
  [116.4074, 39.9042],
  [person("student-a", "同学 A", "计算机科学", "示例大学")]
);
const gaoping = city(
  "140581",
  "高平",
  "山西省",
  "140000",
  [112.9239, 35.798],
  [person("biss", "毕爽爽", "测绘工程", "山东理工大学")],
  ["山西高平", "山西晋城高平"]
);
const dataset: MapDataset = {
  cities: [beijing, gaoping],
  stats: {
    experienceCount: 2,
    publicPeopleCount: 2,
    cityCount: 2,
    provinceCount: 2,
    topCity: {
      code: beijing.code,
      name: beijing.name,
      fullName: beijing.fullName,
      province: beijing.province,
      provinceCode: beijing.provinceCode,
      peopleCount: 1
    },
    provinceRanking: [],
    cityRanking: []
  },
  origin: {
    code: "140581",
    label: "高平一中",
    cityName: "高平",
    province: "山西省",
    coordinates: [112.9239, 35.798],
    note: "示意"
  }
};

const manifest: MapManifest = {
  dataVersion: "test",
  generatedAt: "2026-01-01T00:00:00.000Z",
  source: "test source",
  files: {
    nation: "/maps/boundaries/nation.geojson?v=test",
    provinces: "/maps/boundaries/provinces.geojson?v=test",
    provinceLabels: "/maps/boundaries/province-labels.geojson?v=test",
    prefectures: "/maps/boundaries/prefectures/{provinceCode}.geojson?v=test"
  },
  provincePrefectureFiles: {
    "110000": "/maps/boundaries/prefectures/110000.geojson?v=test"
  }
};

const external: MapExternalConfig = {
  mapDataVersion: "test"
};

test("聚类按缩放阈值合并城市并汇总真实人数（不是城市数量）", () => {
  const clusterA = city("310100", "上海", "上海市", "310000", [100, 30], [
    person("p1", "甲", "历史"),
    person("p2", "乙", "哲学")
  ]);
  const clusterB = city("320100", "南京", "江苏省", "320000", [101, 30], [
    person("p3", "丙", "物理"),
    person("p4", "丁", "数学"),
    person("p5", "戊", "化学")
  ]);
  const far = city("440100", "广州", "广东省", "440000", [130, 10], [person("p6", "己", "建筑")]);

  const projectClose = (point: [number, number]) => ({ x: point[0] * 10, y: point[1] * 10 });
  const clustered = clusterCities([clusterA, clusterB, far], projectClose, 3.5);
  assert.equal(clustered.length, 2);
  const merged = clustered.find((item) => item.cities.length === 2);
  assert.ok(merged);
  assert.equal(merged.cities.length, 2);
  assert.equal(merged.peopleCount, 5);
  const single = clustered.find((item) => item.cities.length === 1);
  assert.ok(single);
  assert.equal(single.peopleCount, 1);
  assert.equal(single.cities[0].code, "440100");

  const separate = clusterCities([clusterA, clusterB, far], projectClose, 7.5);
  assert.equal(separate.length, 3);
  assert.ok(separate.every((item) => item.cities.length === 1));

  // 屏幕像素距离约 70px：低缩放（半径 74px）聚合，中缩放（半径 56px）展开。
  const pairRight = city("330100", "杭州", "浙江省", "330000", [100, 30], [person("p7", "庚", "地理")]);
  const pairLeft = city("320500", "苏州", "江苏省", "320000", [107, 30], [person("p8", "辛", "生物")]);
  assert.equal(clusterCities([pairLeft, pairRight], projectClose, 4.0).length, 1);
  assert.equal(clusterCities([pairLeft, pairRight], projectClose, 4.5).length, 2);

  assert.equal(getClusterRadius(8), 0);
  assert.ok(getClusterRadius(3) > getClusterRadius(5));
  assert.deepEqual(getCityBounds([beijing, gaoping]), [
    [112.9239, 35.798],
    [116.4074, 39.9042]
  ]);
});

test("搜索索引覆盖姓名、城市、省份、学校、专业并支持中文模糊匹配", () => {
  const index = buildSearchIndex(dataset);
  assert.ok(index.some((item) => item.kind === "person" && item.title === "毕爽爽"));
  assert.ok(index.some((item) => item.kind === "city" && item.title === "北京"));
  assert.ok(index.some((item) => item.kind === "province" && item.title === "山西省"));

  const byDirection = searchMap(index, "测绘");
  assert.equal(byDirection[0]?.kind, "person");
  assert.equal(byDirection[0]?.personSlug, "biss");
  assert.equal(byDirection[0]?.cityCode, "140581");

  const bySchool = searchMap(index, "山东理工");
  assert.equal(bySchool[0]?.title, "毕爽爽");

  const byProvince = searchMap(index, "山西");
  assert.ok(byProvince.some((item) => item.kind === "city" && item.title === "高平"));
  assert.ok(byProvince.some((item) => item.kind === "province" && item.title === "山西省"));

  const byCity = searchMap(index, "北京");
  assert.equal(byCity[0]?.kind, "city");
  assert.equal(byCity[0]?.cityCode, "110100");

  // 城市别名支持省份+城市名的简写写法。
  const byCityAlias = searchMap(index, "山西高平");
  assert.equal(byCityAlias[0]?.kind, "city");
  assert.equal(byCityAlias[0]?.cityCode, "140581");
  assert.equal(searchMap(index, "山西晋城高平")[0]?.cityCode, "140581");

  // 传入省级索引后，即使某省暂无公开同学也能被搜索并定位。
  const withAllProvinces = buildSearchIndex(dataset, [
    {
      code: "510000",
      name: "四川省",
      bbox: [97.3, 26.0, 108.5, 34.3],
      labelPoint: [104.1, 30.7]
    }
  ]);
  const byEmptyProvince = searchMap(withAllProvinces, "四川");
  assert.ok(
    byEmptyProvince.some((item) => item.kind === "province" && item.provinceCode === "510000")
  );
  const emptyProvinceItem = withAllProvinces.find((item) => item.id === "province:510000");
  assert.equal(emptyProvinceItem?.subtitle, "暂无公开同学的足迹");

  const byName = searchMap(index, "同学 a");
  assert.ok(byName.some((item) => item.title === "同学 A"));

  assert.deepEqual(searchMap(index, "   "), []);
  assert.deepEqual(searchMap(index, "不存在的地方"), []);
  assert.equal(searchMap(index, "北", 2).length, 2);
  assert.ok(fuzzyFieldScore("北", "北京") > fuzzyFieldScore("北", "湖北"));
  assert.ok(fuzzyFieldScore("高平", "高平市") > 80);
});

test("主题可用性、样式生成与 CSS 变量", () => {
  const baseThemes = getAvailableThemes(external);
  assert.deepEqual(
    baseThemes.map((theme) => theme.id),
    ["memory", "light", "dark"]
  );
  const withSatellite = getAvailableThemes({ ...external, satelliteTilesUrl: "https://tiles.example.com/{z}/{x}/{y}.png" });
  assert.deepEqual(
    withSatellite.map((theme) => theme.id),
    ["memory", "light", "dark", "satellite"]
  );
  assert.equal(resolveThemeId("satellite", external), "memory");
  assert.equal(resolveThemeId("dark", external), "dark");
  assert.equal(mapThemes.memory.palette.background, "#F5F3E9");
  const variables = paletteToCssVariables(mapThemes.memory.palette);
  assert.equal(variables["--map-bg"], "#F5F3E9");
  assert.equal(variables["--map-marker"], "#27866B");

  const style = buildMapStyle("memory", external, manifest);
  assert.equal(style.version, 8);
  assert.equal(style.glyphs, undefined);
  assert.ok(style.sources.nation && style.sources.provinces && style.sources.prefectures);
  assert.equal(style.sources["province-labels"]?.type, "geojson");
  const layerIds = style.layers.map((layer) => layer.id);
  for (const id of ["background", "nation-fill", "province-fill", "province-line", "prefecture-line", "province-label", "trails-base", "trails-flow"]) {
    assert.ok(layerIds.includes(id), `缺少图层 ${id}`);
  }
  const provinceLabelLayer = style.layers.find((layer) => layer.id === "province-label");
  assert.equal(provinceLabelLayer?.type, "symbol");
  assert.equal((provinceLabelLayer as { source?: string } | undefined)?.source, "province-labels");
  assert.deepEqual((provinceLabelLayer as { layout?: Record<string, unknown> } | undefined)?.layout?.["text-field"], ["get", "name"]);
  assert.ok(!layerIds.includes("satellite"));
  assert.ok(!layerIds.includes("detail-roads"));

  const satelliteStyle = buildMapStyle(
    "satellite",
    { ...external, satelliteTilesUrl: "https://tiles.example.com/{z}/{x}/{y}.png", satelliteAttribution: "测试影像" },
    manifest
  );
  assert.ok(satelliteStyle.layers.some((layer) => layer.id === "satellite" && layer.type === "raster"));
  assert.equal(satelliteStyle.sources.satellite?.type, "raster");

  const detailStyle = buildMapStyle(
    "light",
    {
      ...external,
      pmtilesUrl: "https://tiles.example.com/detail.pmtiles",
      pmtilesSourceLayers: { roads: "roads", water: "water", green: "green", buildings: "buildings" }
    },
    manifest
  );
  const detailIds = detailStyle.layers.map((layer) => layer.id);
  assert.ok(detailIds.includes("detail-roads"));
  assert.ok(detailIds.includes("detail-water"));

  // 接入详细底图后最大缩放级别必须覆盖所有详细图层的 minzoom。
  const detailConfig = {
    pmtilesUrl: "https://tiles.example.com/detail.pmtiles",
    pmtilesType: "vector" as const,
    pmtilesSourceLayers: { roads: "roads", water: "water", green: "green", buildings: "buildings" }
  };
  const detailMaxZoom = getMapMaxZoom(detailConfig);
  assert.equal(detailMaxZoom, MAP_LIMITS.detailMaxZoom);
  assert.ok(detailMaxZoom > MAP_LIMITS.maxZoom);
  for (const layer of detailStyle.layers) {
    if (!layer.id.startsWith("detail-")) continue;
    const minzoom = (layer as { minzoom?: number }).minzoom ?? 0;
    assert.ok(minzoom <= detailMaxZoom, `详细图层 ${layer.id} 的 minzoom 超出可缩放范围`);
  }
  const waterLayer = detailStyle.layers.find((layer) => layer.id === "detail-water");
  assert.equal((waterLayer as { minzoom?: number } | undefined)?.minzoom, MAP_LIMITS.detailWaterGreenMinZoom);
  const roadLayer = detailStyle.layers.find((layer) => layer.id === "detail-roads");
  assert.equal((roadLayer as { minzoom?: number } | undefined)?.minzoom, MAP_LIMITS.detailRoadMinZoom);

  // raster 类型 PMTiles 无需指定 source-layer 即应添加底图图层。
  const rasterConfig = parseMapExternalConfig({
    PUBLIC_MAP_PMTILES_URL: "https://tiles.example.com/detail.pmtiles",
    PUBLIC_MAP_PMTILES_TYPE: "raster"
  });
  assert.equal(rasterConfig.pmtilesSourceLayers, undefined);
  assert.equal(hasDetailBaseMap(rasterConfig), true);
  assert.equal(getMapMaxZoom(rasterConfig), MAP_LIMITS.detailMaxZoom);
  const rasterStyle = buildMapStyle("memory", rasterConfig, manifest);
  assert.equal(rasterStyle.sources.detail?.type, "raster");
  assert.ok(rasterStyle.layers.some((layer) => layer.id === "detail-raster" && layer.type === "raster"));

  // vector 类型未指定任何 source-layer 时不应生成空详细图层，也不应放宽缩放范围。
  const vectorWithoutLayers = parseMapExternalConfig({
    PUBLIC_MAP_PMTILES_URL: "https://tiles.example.com/detail.pmtiles",
    PUBLIC_MAP_PMTILES_TYPE: "vector"
  });
  assert.equal(vectorWithoutLayers.pmtilesSourceLayers, undefined);
  assert.equal(hasDetailBaseMap(vectorWithoutLayers), false);
  assert.equal(getMapMaxZoom(vectorWithoutLayers), MAP_LIMITS.maxZoom);
  const vectorStyle = buildMapStyle("memory", vectorWithoutLayers, manifest);
  assert.equal(vectorStyle.sources.detail, undefined);
  assert.ok(!vectorStyle.layers.some((layer) => layer.id.startsWith("detail-")));
});

test("外部底图地址保持瓦片模板占位符并拒绝不安全协议", () => {
  const httpsTemplate = "https://tiles.example.com/{z}/{x}/{y}@2x.png?token={token}";
  const httpsConfig = parseMapExternalConfig({
    PUBLIC_MAP_SATELLITE_TILES_URL: `  ${httpsTemplate}  `
  });
  assert.equal(httpsConfig.satelliteTilesUrl, httpsTemplate);
  assert.ok(!httpsConfig.satelliteTilesUrl?.includes("%7B"));
  assert.ok(!httpsConfig.satelliteTilesUrl?.includes("%7D"));

  const httpsStyle = buildMapStyle("satellite", httpsConfig, manifest);
  const httpsSource = httpsStyle.sources.satellite as { type?: string; tiles?: string[] } | undefined;
  assert.equal(httpsSource?.type, "raster");
  assert.deepEqual(httpsSource?.tiles, [httpsTemplate]);

  // TileJSON 地址即使带查询参数，也应按 pathname 的 .json 后缀识别为 url 源。
  for (const tileJsonUrl of [
    "https://tiles.example.com/satellite.json?key=example",
    "/tiles/satellite.json?v=2"
  ]) {
    const tileJsonStyle = buildMapStyle(
      "satellite",
      parseMapExternalConfig({ PUBLIC_MAP_SATELLITE_TILES_URL: tileJsonUrl }),
      manifest
    );
    const tileJsonSource = tileJsonStyle.sources.satellite as
      | { type?: string; url?: string; tiles?: string[] }
      | undefined;
    assert.equal(tileJsonSource?.type, "raster");
    assert.equal(tileJsonSource?.url, tileJsonUrl);
    assert.equal(tileJsonSource?.tiles, undefined);
  }

  // 查询参数中出现 .json 不应影响瓦片模板判定。
  const deceptiveTemplate = "https://tiles.example.com/{z}/{x}/{y}.png?format=.json";
  const deceptiveStyle = buildMapStyle(
    "satellite",
    parseMapExternalConfig({ PUBLIC_MAP_SATELLITE_TILES_URL: deceptiveTemplate }),
    manifest
  );
  const deceptiveSource = deceptiveStyle.sources.satellite as
    | { type?: string; url?: string; tiles?: string[] }
    | undefined;
  assert.equal(deceptiveSource?.url, undefined);
  assert.deepEqual(deceptiveSource?.tiles, [deceptiveTemplate]);

  const localhostTemplate = "http://localhost:8080/{z}/{x}/{y}.png";
  const localhostConfig = parseMapExternalConfig({
    PUBLIC_MAP_SATELLITE_TILES_URL: localhostTemplate
  });
  assert.equal(localhostConfig.satelliteTilesUrl, localhostTemplate);
  const loopbackTemplate = "http://127.0.0.1:8080/tiles/{z}/{x}/{y}.png";
  assert.equal(
    parseMapExternalConfig({ PUBLIC_MAP_SATELLITE_TILES_URL: loopbackTemplate }).satelliteTilesUrl,
    loopbackTemplate
  );

  for (const invalid of [
    "http://tiles.example.com/{z}/{x}/{y}.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//tiles.example.com/{z}/{x}/{y}.png",
    "ftp://tiles.example.com/{z}/{x}/{y}.png"
  ]) {
    assert.equal(
      parseMapExternalConfig({ PUBLIC_MAP_SATELLITE_TILES_URL: invalid }).satelliteTilesUrl,
      undefined,
      `不安全地址应被拒绝：${invalid}`
    );
  }
});

test("URL 状态解析、校验与回写保持往返一致", () => {
  const parsed = parseMapUrl(
    "?city=110100&lng=116.4074&lat=39.9042&z=6.7&theme=dark&trails=0",
    ["memory", "light", "dark"]
  );
  assert.deepEqual(parsed, {
    city: "110100",
    longitude: 116.4074,
    latitude: 39.9042,
    zoom: 6.7,
    theme: "dark",
    trails: false
  });
  const invalid = parseMapUrl("?city=abc&province=999999&lng=999&lat=abc&z=100&theme=satellite&trails=maybe", ["memory", "light", "dark"]);
  assert.equal(invalid.city, undefined);
  assert.equal(invalid.province, "999999");
  assert.equal(invalid.longitude, undefined);
  assert.equal(invalid.zoom, MAP_LIMITS.maxZoom);
  assert.equal(invalid.theme, undefined);
  assert.equal(invalid.trails, undefined);

  const query = buildMapQuery({
    city: "140581",
    longitude: 112.9239,
    latitude: 35.798,
    zoom: 5.111,
    theme: "memory",
    trails: true
  });
  assert.equal(query, "?city=140581&lng=112.9239&lat=35.798&z=5.11");
  const roundTrip = parseMapUrl(query, ["memory", "light", "dark"]);
  assert.equal(roundTrip.city, "140581");
  assert.equal(roundTrip.zoom, 5.11);
  assert.equal(roundTrip.trails, undefined);
  assert.equal(buildMapQuery({}), "");

  // 配置详细底图时 URL 缩放允许到 detailMaxZoom；未配置时仍钳制在 8.2。
  const detailZoom = parseMapUrl("?lng=116.4&lat=39.9&z=12.5", ["memory"], MAP_LIMITS.detailMaxZoom);
  assert.equal(detailZoom.zoom, 12.5);
  const clampedBaseZoom = parseMapUrl("?lng=116.4&lat=39.9&z=12.5", ["memory"]);
  assert.equal(clampedBaseZoom.zoom, MAP_LIMITS.maxZoom);
  const overDetailZoom = parseMapUrl("?lng=116.4&lat=39.9&z=30", ["memory"], MAP_LIMITS.detailMaxZoom);
  assert.equal(overDetailZoom.zoom, MAP_LIMITS.detailMaxZoom);
});

test("纪念连线使用大圆弧并排除母校所在城市自身、按人数加权", () => {
  const line = greatCircleLine([112.9239, 35.798], [116.4074, 39.9042], 32);
  assert.ok(line.length >= 9);
  const first = line[0];
  const last = line[line.length - 1];
  assert.ok(Math.abs(first[0] - 112.9239) < 0.001 && Math.abs(first[1] - 35.798) < 0.001);
  assert.ok(Math.abs(last[0] - 116.4074) < 0.001 && Math.abs(last[1] - 39.9042) < 0.001);

  const feature = buildTrailFeature(dataset.origin, beijing);
  assert.ok(feature);
  assert.equal(feature.properties.code, "110100");
  assert.equal(feature.properties.peopleCount, 1);
  assert.equal(feature.geometry.type, "LineString");

  const collection = buildTrailsGeoJson(dataset.origin, dataset.cities);
  assert.equal(collection.features.length, 1);
  assert.equal(collection.features[0].properties?.code, "110100");

  const highlight = buildHighlightTrail(dataset.origin, beijing);
  assert.equal(highlight.features.length, 1);
  assert.equal(buildHighlightTrail(dataset.origin, gaoping).features.length, 0);
  assert.equal(buildHighlightTrail(dataset.origin, null).features.length, 0);
});

test("跨城经历按人聚合，单位搜索与维度一致", () => {
  const cities = structuredClone(dataset.cities);
  cities.forEach((city, i) => {
    const p = city.people[0];
    p.slug = "same";
    p.locations = [{ cityCode: city.code, type: i ? "work" : "master", current: !!i, organization: i ? "测试工作室" : "测试学院" }];
  });
  const all = { ...dataset, cities, stats: rankCities(cities) };
  assert.equal(all.stats.publicPeopleCount, 1);
  assert.equal(all.stats.experienceCount, 2);
  assert.equal(clusterCities(cities, () => ({ x: 0, y: 0 }), 3)[0].peopleCount, 1);
  const current = filterDataset(all, "current");
  assert.equal(current.cities[0].code, gaoping.code);
  assert.equal(searchMap(buildSearchIndex(current), "测试学院").length, 0);
  assert.equal(searchMap(buildSearchIndex(all), "测试学院")[0].cityCode, beijing.code);
  assert.equal(filterDataset(all, "work").stats.experienceCount, 1);
  assert.equal(filterDataset(all, "doctorate").cities.length, 0);
});

test("成长连线跳过年份未知、同年、重叠及同城经历", () => {
  const step = (city: MapCity, startYear?: number, endYear?: number) => ({
    city, person: city.people[0], item: { type: "work" as const, cityCode: city.code, current: false, startYear, endYear }
  });
  const first = step(beijing, 2020, 2024);
  assert.equal(journeyLines([first, step(gaoping, 2024)]).features.length, 1);
  for (const next of [step(gaoping), step(gaoping, 2020), step(gaoping, 2023), step(beijing, 2025)]) {
    assert.equal(journeyLines([first, next]).features.length, 0);
  }
});
