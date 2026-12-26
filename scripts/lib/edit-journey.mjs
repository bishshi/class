import { locationsOf, validateLocations } from "./map-locations.mjs";

const checked = value => /^\s*-\s+\[[xX]\]\s+/m.test(value ?? "");

function year(value) {
  if (!value) return undefined;
  if (!/^\d{4}$/.test(value)) throw new Error("年份必须为四位数字");
  return Number(value);
}

export function editJourney(map, input, resolver) {
  const { journeyAction: action, journeyId: id, journeyType: type } = input;
  if (action === "revoke-all") return undefined;
  if (!["add", "update", "remove"].includes(action)) throw new Error("未知 journeyAction");
  if (!id) throw new Error("请填写 journeyId");
  const previous = locationsOf(map);
  const exists = previous.some(item => item.id === id);
  if (action === "add" && exists) throw new Error("经历 ID 已存在，请使用 update");
  if (action !== "add" && !exists) throw new Error("找不到指定经历");
  const others = previous.filter(item => item.id !== id);
  if (action === "remove") return others.length ? { enabled: map.enabled, locations: others } : undefined;

  if (!checked(input.mapConsent)) throw new Error("请勾选 mapConsent 授权本段经历");
  if (input.organization && !checked(input.organizationConsent)) throw new Error("填写单位需单独勾选 organizationConsent");
  const city = resolver.resolve(input.mapCityCode);
  if (!city) throw new Error("请填写 mapCityCode");
  const current = type === "current" || checked(input.isCurrent);
  if (current && input.endYear) throw new Error("当前经历请留空结束年份");
  const entry = {
    id, type, cityCode: city.code, visible: true, current,
    startYear: year(input.startYear), endYear: year(input.endYear),
    organization: input.organization || undefined,
    organizationVisible: Boolean(input.organization)
  };
  // 只授权本次提交的经历。总开关曾关闭时，不重新公开其余旧记录。
  const locations = others.filter(item => !current || item.type !== "current").map(item => ({
    ...item,
    ...(current && item.current ? { current: false } : {}),
    ...(map?.enabled !== true ? { visible: false } : {})
  }));
  const result = { enabled: true, locations: [...locations, entry] };
  validateLocations(result, resolver.byCode);
  return result;
}
