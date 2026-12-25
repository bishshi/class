import type { DetailSourceLayers, MapExternalConfig } from "./types";

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * 只接受 https、localhost/http 开发地址或同源绝对路径，避免配置注入 javascript: 等伪协议。
 * 外部瓦片/卫星源均由部署者显式配置，未配置时页面不发起任何第三方地图请求。
 */
function sanitizeMapSourceUrl(value: unknown): string | undefined {
  const raw = cleanString(value);
  if (!raw) return undefined;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return parsed.toString();
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function pickDetailLayers(env: Record<string, unknown>): DetailSourceLayers | undefined {
  const layers: DetailSourceLayers = {
    roads: cleanString(env.PUBLIC_MAP_PMTILES_LAYER_ROADS),
    water: cleanString(env.PUBLIC_MAP_PMTILES_LAYER_WATER),
    green: cleanString(env.PUBLIC_MAP_PMTILES_LAYER_GREEN),
    buildings: cleanString(env.PUBLIC_MAP_PMTILES_LAYER_BUILDINGS)
  };
  return Object.values(layers).some(Boolean) ? layers : undefined;
}

export function getMapExternalConfig(version = ""): MapExternalConfig {
  const env = (import.meta.env ?? {}) as Record<string, unknown>;
  const pmtilesUrl = sanitizeMapSourceUrl(env.PUBLIC_MAP_PMTILES_URL);
  const satelliteTilesUrl = sanitizeMapSourceUrl(env.PUBLIC_MAP_SATELLITE_TILES_URL);
  const pmtilesSourceLayers = pmtilesUrl ? pickDetailLayers(env) : undefined;

  return {
    mapDataVersion: version,
    pmtilesUrl,
    pmtilesType: env.PUBLIC_MAP_PMTILES_TYPE === "raster" ? "raster" : "vector",
    pmtilesAttribution: cleanString(env.PUBLIC_MAP_PMTILES_ATTRIBUTION),
    pmtilesSourceLayers,
    satelliteTilesUrl,
    satelliteAttribution: cleanString(env.PUBLIC_MAP_SATELLITE_ATTRIBUTION)
  };
}
