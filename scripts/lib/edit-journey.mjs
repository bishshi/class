import { locationsOf, validateLocations } from "./map-locations.mjs";

const checked = value => /^\s*-\s+\[[xX]\]\s+/m.test(value ?? "");

function year(value) {
  if (!value) return undefined;
  if (!/^\d{4}$/.test(value)) throw new Error("年份必须为四位数字");
  return Number(value);
}

export function editJourney(map, input, resolver) {
  return applyEntry(map, input, resolver, {
    consent: checked(input.mapConsent),
    organizationConsent: checked(input.organizationConsent),
    current: checked(input.isCurrent)
  });
}

function applyEntry(map, input, resolver, flags) {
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

  if (!flags.consent) throw new Error("请勾选 mapConsent 授权本段经历");
  if (input.organization && !flags.organizationConsent) throw new Error("填写单位需单独勾选 organizationConsent");
  const city = resolver.resolve(input.mapCityCode);
  if (!city) throw new Error("请填写 mapCityCode");
  const current = type === "current" || flags.current;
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

const stages = { hometown: "故乡", undergraduate: "本科", master: "硕士", doctorate: "博士", work: "工作" };
const fields = { City: "城市", Id: "经历 ID", Start: "开始年份", End: "结束年份", Org: "学校或单位", Options: "公开设置" };

// GitHub 在 Issue 正文中保留的是 label，解析时须用完整标题区分各阶段。
export const batchSections = Object.entries(stages).flatMap(([type, name]) =>
  Object.entries(fields).map(([key, label]) => [(name + " · " + label).toLowerCase(), type + key])
);

export function editJourneyBatch(map, input, resolver) {
  // 各段均以提交前的数据匹配 ID，避免前一段改变后一段的目标。
  const previous = locationsOf(map);
  let result = map;
  let currentStage;
  for (const [type, name] of Object.entries(stages)) {
    const read = key => input[type + key] ?? "";
    const selected = read("Options").split(/\r?\n/).filter(checked)
      .map(line => line.replace(/^\s*-\s+\[[xX]\]\s+/, "").trim());
    const options = [
      "将" + name + "城市设为当前所在地",
      "我授权公开" + name + "经历的城市中心点、年份和当前状态",
      "我另行授权公开" + name + "的学校或单位"
    ];
    if (selected.some(label => !options.includes(label))) throw new Error(name + "的公开选项无法识别，请使用原表单");
    const [current, consent, organizationConsent] = options.map(label => selected.includes(label));
    const mapCityCode = read("City");
    if (!mapCityCode && !selected.length && !read("Id") && !read("Start") && !read("End") && !read("Org")) continue;

    try {
      if (!mapCityCode) throw new Error("请填写城市，或将本段全部留空");
      if (!consent) throw new Error("请勾选本段经历的公开授权");
      if (read("Org") && !organizationConsent) throw new Error("请单独勾选学校或单位授权");
      if (current && currentStage) throw new Error("已选择" + currentStage + "，只能有一个当前所在地");
      if (current) currentStage = name;
      const sameType = previous.filter(item => item.type === type);
      if (!read("Id") && sameType.length > 1) throw new Error("已有多段同类经历，请指定经历 ID");
      const journeyId = read("Id") || sameType[0]?.id || type + "-1";
      const target = previous.find(item => item.id === journeyId);
      if (target && target.type !== type) throw new Error("经历 ID 已被其他阶段使用");
      result = applyEntry(result, {
        journeyAction: target ? "update" : "add", journeyType: type, journeyId, mapCityCode,
        startYear: read("Start"), endYear: read("End"), organization: read("Org")
      }, resolver, { current, consent, organizationConsent });
    } catch (error) {
      throw new Error(name + "：" + error.message);
    }
  }
  if (result === map) throw new Error("请至少填写一段经历并勾选授权");
  return result;
}
