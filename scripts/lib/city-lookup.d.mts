export interface CityLookupEntry {
  code: string;
  name?: string;
  fullName?: string;
  province?: string;
  provinceCode?: string;
  prefectureCode?: string;
  coordinates?: [number, number];
  aliases?: string[];
}

export interface CityResolver {
  byCode: Map<string, CityLookupEntry>;
  resolve(rawInput: string): CityLookupEntry | null;
  tryResolve(rawInput: string): CityLookupEntry | null;
}

export function normalizeCityInput(value: string): string;
export function shortenProvinceName(name: string): string;
export function createCityResolver(cities: unknown): CityResolver;
