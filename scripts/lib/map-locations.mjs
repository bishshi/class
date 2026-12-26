export const locationTypes = ["current", "hometown", "undergraduate", "master", "doctorate", "work"];

// 旧条目只有城市授权，不能推断经历类别。
export function locationsOf(map) {
  if (!map) return [];
  if (Object.hasOwn(map, "locations")) {
    if (Object.hasOwn(map, "cityCode") || !Array.isArray(map.locations)) {
      throw new Error("map.locations 必须为数组且不能与 map.cityCode 混用");
    }
    return map.locations;
  }
  if (!map.cityCode && !map.enabled) return [];
  if (!map.cityCode) throw new Error("没有填写 map.cityCode");
  return [{ id: "current", type: "current", cityCode: map.cityCode, current: true, visible: map.enabled }];
}

export function validateLocations(map, cities) {
  const locations = locationsOf(map);
  const ids = new Set();
  let homes = 0;
  let current = 0;
  for (const item of locations) {
    if (!item || typeof item.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(item.id) || ids.has(item.id)) {
      throw new Error("经历 id 不合法或重复");
    }
    ids.add(item.id);
    if (!locationTypes.includes(item.type)) throw new Error("未知经历类型");
    if (typeof item.cityCode !== "string" || !cities.has(item.cityCode)) {
      throw new Error("cityCode " + item.cityCode + " 不在城市字典中，请填写六位城市代码");
    }
    for (const flag of ["visible", "current", "organizationVisible"]) {
      if (item[flag] !== undefined && typeof item[flag] !== "boolean") throw new Error(flag + " 必须是布尔值");
    }
    if (item.organization !== undefined && typeof item.organization !== "string") throw new Error("单位必须是文本");
    for (const year of [item.startYear, item.endYear]) {
      if (year !== undefined && (!Number.isInteger(year) || year < 1900 || year > 2100)) throw new Error("年份必须是 1900 至 2100 的整数");
    }
    if (item.current && item.endYear !== undefined) throw new Error("当前经历请留空结束年份");
    if (item.startYear > item.endYear) throw new Error("结束年份早于开始年份");
    if (item.type === "hometown" && ++homes > 1) throw new Error("只能有一个故乡");
    if (item.type === "current" && item.current !== true) throw new Error("current 类型必须标为当前所在地");
    if (item.current && ++current > 1) throw new Error("只能有一个当前所在地");
  }
  return locations;
}

// 使用白名单，私有 ID、备注、授权设置都不进入公开产物。
export function publicLocations(map, cities) {
  return validateLocations(map, cities)
    .filter((item) => map.enabled === true && item.visible === true)
    .map(({ type, cityCode, current, startYear, endYear, organization, organizationVisible }) => ({
      type, cityCode, current: current === true, startYear, endYear,
      organization: organizationVisible === true ? organization?.trim() || undefined : undefined
    }));
}
