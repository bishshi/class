import { dimensions } from "./journeys";
import type { MapDataset, ProvinceIndexEntry } from "./types";

export type SearchItemKind = "person" | "city" | "province";

export interface SearchIndexField {
  value: string;
  weight: number;
}

export interface SearchIndexItem {
  id: string;
  kind: SearchItemKind;
  title: string;
  subtitle: string;
  cityCode?: string;
  provinceCode?: string;
  personSlug?: string;
  fields: SearchIndexField[];
}

export interface SearchResult extends Omit<SearchIndexItem, "fields"> {
  score: number;
}

export function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function isSubsequence(needle: string, haystack: string): boolean {
  let cursor = 0;
  for (const character of haystack) {
    if (character === needle[cursor]) {
      cursor += 1;
      if (cursor === needle.length) return true;
    }
  }
  return needle.length === 0;
}

export function fuzzyFieldScore(query: string, rawText: string): number {
  const needle = normalizeSearchText(query);
  const haystack = normalizeSearchText(rawText);
  if (!needle || !haystack) return 0;
  if (haystack === needle) return 100;
  if (haystack.startsWith(needle)) return 86 - Math.min(needle.length, 4);
  const index = haystack.indexOf(needle);
  if (index >= 0) return 72 - Math.min(index, 12);
  if (needle.length >= 2 && isSubsequence(needle, haystack)) {
    return 36 + Math.round((needle.length / Math.max(haystack.length, needle.length)) * 12);
  }
  return 0;
}

export function buildSearchIndex(
  dataset: MapDataset,
  provinceIndex: readonly ProvinceIndexEntry[] = []
): SearchIndexItem[] {
  const items: SearchIndexItem[] = [];
  const provinces = new Map<
    string,
    { code: string; name: string; peopleCount: number; cityCount: number }
  >();

  const seen = new Set<string>();
  for (const city of dataset.cities) {
    const province = provinces.get(city.provinceCode) ?? {
      code: city.provinceCode,
      name: city.province,
      peopleCount: 0,
      cityCount: 0
    };
    for (const person of city.people) {
      const key = city.provinceCode + ":" + person.slug;
      if (!seen.has(key)) province.peopleCount++;
      seen.add(key);
    }
    province.cityCount += 1;
    provinces.set(city.provinceCode, province);

    items.push({
      id: `city:${city.code}`,
      kind: "city",
      title: city.name,
      subtitle: `${city.province} · ${city.peopleCount} 位同学`,
      cityCode: city.code,
      provinceCode: city.provinceCode,
      fields: [
        { value: city.name, weight: 1.2 },
        { value: city.fullName, weight: 1.15 },
        ...((city.aliases ?? []).map((alias) => ({ value: alias, weight: 1.1 }))),
        { value: city.province, weight: 0.55 }
      ]
    });

    for (const person of city.people) {
      items.push({
        id: `person:${city.code}:${person.slug}`,
        kind: "person",
        title: person.name,
        subtitle: [city.name, person.school, person.direction].filter(Boolean).join(" · "),
        cityCode: city.code,
        provinceCode: city.provinceCode,
        personSlug: person.slug,
        fields: [
          { value: person.name, weight: 1.35 },
          { value: person.school, weight: 0.9 },
          { value: person.direction, weight: 0.85 },
          { value: city.name, weight: 0.7 },
          { value: city.province, weight: 0.5 },
          ...person.locations.flatMap(item => [
            { value: dimensions[item.type], weight: 0.85 },
            { value: item.organization ?? "", weight: 0.9 }
          ]),
          ...person.keywords.map((keyword) => ({ value: keyword, weight: 0.55 }))
        ]
      });
    }
  }

  // 全部省级行政区都可被搜索到，即使暂时没有公开同学；这样用户能定位并查看任意省份。
  for (const entry of provinceIndex) {
    if (!provinces.has(entry.code)) {
      provinces.set(entry.code, {
        code: entry.code,
        name: entry.name,
        peopleCount: 0,
        cityCount: 0
      });
    }
  }

  for (const province of provinces.values()) {
    const hasPublicClassmates = province.cityCount > 0 || province.peopleCount > 0;
    items.push({
      id: `province:${province.code}`,
      kind: "province",
      title: province.name,
      subtitle: hasPublicClassmates
        ? `${province.cityCount} 座城市 · ${province.peopleCount} 位同学`
        : "暂无公开同学的足迹",
      provinceCode: province.code,
      fields: [
        { value: province.name, weight: 1.25 },
        { value: province.name.replace(/省|市|自治区|壮族|回族|维吾尔|特别行政区/g, ""), weight: 1.05 }
      ]
    });
  }

  return items;
}

function scoreItem(item: SearchIndexItem, tokens: string[]): number {
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of item.fields) {
      const score = fuzzyFieldScore(token, field.value) * field.weight;
      if (score > best) best = score;
    }
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}

export function searchMap(index: SearchIndexItem[], rawQuery: string, limit = 8): SearchResult[] {
  const tokens = rawQuery
    .trim()
    .split(/\s+/)
    .map((token) => normalizeSearchText(token))
    .filter(Boolean);
  if (tokens.length === 0) return [];

  const seen = new Set<string>();
  const kindPriority: Record<SearchItemKind, number> = {
    city: 3,
    person: 2,
    province: 1
  };

  const ranked = index
    .map((item) => ({ item, score: scoreItem(item, tokens) }))
    .filter(({ score }) => score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        kindPriority[right.item.kind] - kindPriority[left.item.kind] ||
        left.item.title.localeCompare(right.item.title, "zh-CN")
    );

  const results: SearchResult[] = [];
  for (const { item, score } of ranked) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const { fields: _fields, ...rest } = item;
    results.push({ ...rest, score });
    if (results.length >= limit) break;
  }

  return results;
}
