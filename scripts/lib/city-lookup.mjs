const SEPARATOR_PATTERN = /[\s·•\-—_/,，、.。()（）]/g;
const PROVINCE_SUFFIX_PATTERN = /省|市|自治区|壮族|回族|维吾尔|特别行政区/g;

export function normalizeCityInput(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(SEPARATOR_PATTERN, "")
    .trim();
}

export function shortenProvinceName(name) {
  return String(name ?? "").replace(PROVINCE_SUFFIX_PATTERN, "");
}

/**
 * 构建城市名称解析器：支持六位代码，以及“山西太原”“山西省太原市”“太原”“太原市”等写法。
 * 别名冲突时优先完整匹配，仍冲突则报错要求补充省份或代码，避免误匹配。
 */
export function createCityResolver(cities) {
  const list = Array.isArray(cities) ? cities : [];
  const byCode = new Map();
  const aliasToCodes = new Map();
  const provinceByAlias = new Map();

  const addAlias = (alias, code) => {
    const key = normalizeCityInput(alias);
    if (!key) return;
    const set = aliasToCodes.get(key) ?? new Set();
    set.add(code);
    aliasToCodes.set(key, set);
  };

  for (const city of list) {
    if (!city || typeof city.code !== "string") continue;
    const code = city.code.trim();
    byCode.set(code, city);
    const province = String(city.province ?? "").trim();
    const provinceShort = shortenProvinceName(province);
    if (province) {
      for (const alias of new Set([province, provinceShort])) {
        const key = normalizeCityInput(alias);
        if (key) provinceByAlias.set(key, province);
      }
    }
    const keys = [
      code,
      city.name,
      city.fullName,
      ...(Array.isArray(city.aliases) ? city.aliases : []),
      `${provinceShort}${city.name ?? ""}`,
      `${provinceShort}${city.fullName ?? ""}`,
      `${province}${city.name ?? ""}`,
      `${province}${city.fullName ?? ""}`
    ];
    for (const key of keys) addAlias(key, code);
  }

  const prefixKeys = [...aliasToCodes.keys()]
    .filter((key) => key.length >= 2 && !/^\d+$/.test(key))
    .sort((left, right) => right.length - left.length);

  const describe = (codes) =>
    [...codes]
      .map((code) => {
        const city = byCode.get(code);
        return city ? `${city.province}${city.fullName}（${code}）` : code;
      })
      .join("、");

  const assertProvinceDisambiguation = (raw, city, provinceName) => {
    if (city && provinceName && (city.province !== provinceName || provinceName.endsWith("省"))) {
      throw new Error(
        `「${raw}」是省级名称，同时匹配到${city.province}${city.fullName}（${city.code}）；请填写具体城市名（如「${city.province}${city.fullName}」）或六位城市代码。`
      );
    }
  };

  function resolve(rawInput) {
    const raw = String(rawInput ?? "").trim();
    if (!raw) return null;
    const normalized = normalizeCityInput(raw);

    if (/^\d+$/.test(normalized)) {
      if (!/^\d{6}$/.test(normalized)) {
        throw new Error(
          `mapCityCode「${raw}」格式不正确：请填写六位数字行政区划代码，或城市名（如 山西太原 / 山西省太原市）。`
        );
      }
      const city = byCode.get(normalized);
      if (!city) {
        throw new Error(
          `mapCityCode「${raw}」不在 src/data/cities.json 城市字典中，请先核验并补充城市字典。`
        );
      }
      return city;
    }

    const exact = aliasToCodes.get(normalized);
    if (exact) {
      if (exact.size === 1) {
        const city = byCode.get([...exact][0]) ?? null;
        // 防止把省级简称误当成青海省海南藏族自治州等跨省同名城市。
        assertProvinceDisambiguation(raw, city, provinceByAlias.get(normalized));
        return city;
      }
      throw new Error(
        `城市名称「${raw}」对应多个城市（${describe(exact)}），请填写省份+城市名或六位城市代码。`
      );
    }

    // 仅填写省级名称且没有同名城市完整别名时直接拒绝，避免进入前缀回退后
    // 把“海南省”“吉林省”等误当成省外或省内某个城市。
    const provinceName = provinceByAlias.get(normalized);
    if (provinceName) {
      throw new Error(
        `「${raw}」是省级名称，不能直接作为城市；请填写该省的具体城市名（如省份+城市名）或六位城市代码。`
      );
    }

    // 支持“山西省太原市小店区”等更细粒度写法：只允许完整行政名称后接区县，禁止按简称或拼音猜测。
    for (const key of prefixKeys) {
      if (!normalized.startsWith(key)) continue;
      const suffix = normalized.slice(key.length);
      if (!/^[\p{Script=Han}]{1,16}(?:区|县|旗)$/u.test(suffix)) continue;
      const codes = aliasToCodes.get(key);
      if (!codes || ![...codes].every((code) => {
        const fullName = normalizeCityInput(byCode.get(code)?.fullName);
        return fullName && key.endsWith(fullName);
      })) continue;
      if (codes.size === 1) {
        const city = byCode.get([...codes][0]) ?? null;
        // 前缀键本身是省级名称时（如“海南”同时是青海省海南藏族自治州的城市名），
        // 不能把以该省名开头的输入解析为省外城市。
        assertProvinceDisambiguation(raw, city, provinceByAlias.get(key));
        return city;
      }
      throw new Error(
        `城市名称「${raw}」对应多个城市（${describe(codes)}），请填写省份+城市名或六位城市代码。`
      );
    }

    throw new Error(
      `无法解析城市「${raw}」：请填写六位城市代码，或城市名如「山西太原」「山西省太原市」「太原」。`
    );
  }

  function tryResolve(rawInput) {
    try {
      return resolve(rawInput);
    } catch {
      return null;
    }
  }

  return { byCode, resolve, tryResolve };
}
