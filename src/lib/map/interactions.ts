import type { MapExternalConfig, MapUrlState, ThemeId } from "./types";

export const MAP_LIMITS = {
  minZoom: 2.8,
  maxZoom: 8.2,
  nationalZoom: 3.35,
  provinceFocusZoom: 5.1,
  prefectureMinZoom: 4.3,
  cityFocusZoom: 6.7,
  detailWaterGreenMinZoom: 5,
  detailRoadMinZoom: 9,
  detailBuildingMinZoom: 11,
  detailMaxZoom: 14,
  chinaBounds: [
    [72.5, 3.3],
    [134.8, 53.7]
  ] as [[number, number], [number, number]],
  maxBounds: [
    [68, -2],
    [140, 58]
  ] as [[number, number], [number, number]]
} as const;

export type MapDetailConfig = Pick<
  MapExternalConfig,
  "pmtilesUrl" | "pmtilesType" | "pmtilesSourceLayers"
>;

/**
 * 只有配置了合法 PMTiles（raster 类型，或 vector 类型且至少指定一个 source-layer）
 * 时才视为存在详细底图；该判断需与 themes.ts 的样式生成逻辑保持一致。
 */
export function hasDetailBaseMap(external: MapDetailConfig | null | undefined): boolean {
  if (!external?.pmtilesUrl) return false;
  return external.pmtilesType === "raster" || Boolean(external.pmtilesSourceLayers);
}

/** 未配置详细底图时保持 2.8–8.2；接入详细底图后允许放大到道路/建筑层级。 */
export function getMapMaxZoom(external: MapDetailConfig | null | undefined): number {
  return hasDetailBaseMap(external) ? MAP_LIMITS.detailMaxZoom : MAP_LIMITS.maxZoom;
}

export const READ_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia(READ_MOTION_QUERY).matches;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseFiniteNumber(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function parseMapUrl(
  search: string,
  availableThemes: readonly ThemeId[],
  maxZoom: number = MAP_LIMITS.maxZoom
): MapUrlState {
  const params = new URLSearchParams(search);
  const state: MapUrlState = {};

  const city = params.get("city");
  if (city && /^\d{6}$/.test(city)) state.city = city;

  const province = params.get("province");
  if (province && /^\d{6}$/.test(province)) state.province = province;

  const longitude = parseFiniteNumber(params.get("lng"));
  const latitude = parseFiniteNumber(params.get("lat"));
  if (longitude !== undefined && latitude !== undefined) {
    if (longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90) {
      state.longitude = longitude;
      state.latitude = latitude;
    }
  }

  const zoom = parseFiniteNumber(params.get("z"));
  if (zoom !== undefined) {
    state.zoom = clamp(zoom, MAP_LIMITS.minZoom, maxZoom);
  }

  const theme = params.get("theme");
  if (theme && availableThemes.includes(theme as ThemeId)) {
    state.theme = theme as ThemeId;
  }

  const trails = params.get("trails");
  if (trails === "0" || trails === "false") state.trails = false;
  if (trails === "1" || trails === "true") state.trails = true;

  return state;
}

export interface MapShareState {
  view?: string;
  person?: string;
  city?: string;
  province?: string;
  longitude?: number;
  latitude?: number;
  zoom?: number;
  theme?: ThemeId;
  trails?: boolean;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function buildMapQuery(state: MapShareState): string {
  const params = new URLSearchParams();
  if (state.person) params.set("person", state.person);
  if (state.view && state.view !== "current") params.set("view", state.view);
  if (state.city) params.set("city", state.city);
  if (state.province) params.set("province", state.province);
  if (state.longitude !== undefined && state.latitude !== undefined) {
    params.set("lng", String(round(state.longitude, 5)));
    params.set("lat", String(round(state.latitude, 5)));
  }
  if (state.zoom !== undefined) {
    params.set("z", String(round(state.zoom, 2)));
  }
  if (state.theme && state.theme !== "memory") params.set("theme", state.theme);
  if (state.trails === false) params.set("trails", "0");
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function replaceMapUrl(state: MapShareState): void {
  if (typeof window === "undefined") return;
  const query = buildMapQuery(state);
  const nextUrl = `${window.location.pathname}${query}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl !== currentUrl) {
    window.history.replaceState(window.history.state, "", nextUrl);
  }
}
