import type { MapCity, MapDataset, MapStats, PublicLocation } from "./types";

export const dimensions = {
  current: "当前所在地", all: "全部足迹", hometown: "故乡", undergraduate: "本科",
  master: "硕士", doctorate: "博士", work: "工作"
} as const;
export type Dimension = keyof typeof dimensions;

export function countPeople(cities: MapCity[]) {
  return new Set(cities.flatMap(city => city.people.map(person => person.slug))).size;
}

export function rankCities(cities: MapCity[]): MapStats {
  const groups = new Map<string, MapCity[]>();
  let experienceCount = 0;
  for (const city of cities) {
    const group = groups.get(city.provinceCode) ?? [];
    group.push(city);
    groups.set(city.provinceCode, group);
    for (const person of city.people) experienceCount += person.locations.length;
  }
  const cityRanking = cities.map(({ code, name, fullName, province, provinceCode, peopleCount }) =>
    ({ code, name, fullName, province, provinceCode, peopleCount }));
  const provinceRanking = [...groups].map(([code, group]) => ({
    code, name: group[0].province, peopleCount: countPeople(group), cityCount: group.length
  })).sort(compareRank);
  return { publicPeopleCount: countPeople(cities), experienceCount, cityCount: cities.length,
    provinceCount: groups.size, topCity: cityRanking[0] ?? null, provinceRanking, cityRanking };
}

export function compareRank(a: Pick<MapCity, "name" | "code" | "peopleCount">, b: typeof a) {
  return b.peopleCount - a.peopleCount || a.name.localeCompare(b.name, "zh-CN") || a.code.localeCompare(b.code);
}

export function matchesDimension(item: PublicLocation, dimension: Dimension) {
  return dimension === "all" || (dimension === "current" ? item.current : item.type === dimension);
}

export function filterDataset(data: MapDataset, dimension: Dimension): MapDataset {
  if (dimension === "all") return data;
  const cities = data.cities.map(city => {
    const people = city.people.map(person => ({
      ...person, locations: person.locations.filter(item => matchesDimension(item, dimension))
    })).filter(person => person.locations.length);
    return { ...city, people, peopleCount: people.length };
  }).filter(city => city.peopleCount).sort(compareRank);
  return { cities, stats: rankCities(cities), origin: data.origin };
}

export function personJourney(data: MapDataset, slug: string) {
  const steps = data.cities.flatMap(city => {
    const person = city.people.find(p => p.slug === slug);
    return person ? person.locations.map(item => ({ city, person, item })) : [];
  });
  return steps.sort((a, b) => (a.item.startYear ?? Infinity) - (b.item.startYear ?? Infinity));
}

export type Journey = ReturnType<typeof personJourney>;

export function period(item: PublicLocation): string {
  if (item.startYear) {
    if (item.current) return item.startYear + " 至今";
    return item.endYear ? item.startYear + " — " + item.endYear : item.startYear + " 年起";
  }
  return item.current ? "现在" : item.endYear ? "截至 " + item.endYear + " 年" : "年份未填";
}
