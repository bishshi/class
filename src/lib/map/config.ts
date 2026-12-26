import type { DetailSourceLayers, MapExternalConfig } from "./types";

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * `new URL().toString()` 会把瓦片模板中的 `{z}`、`{x}`、`{y}` 等占位符
 * 转义为 `%7Bz%7D` 等，导致 MapLibre 无法替换坐标；校验协议后需恢复占位符。
 */
function restoreTileTemplatePlaceholders(url: string): string {
  return url.replace(/%7B/gi, "{").replace(/%7D/gi, "}");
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
    if (parsed.protocol === "https:") {
      return restoreTileTemplatePlaceholders(parsed.toString());
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return restoreTileTemplatePlaceholders(parsed.toString());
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

/** 从环境变量对象解析外部底图配置，便于在非 Vite 环境（如单元测试）中复用。 */
export function parseMapExternalConfig(
  env: Record<string, unknown>,
  version = ""
): MapExternalConfig {
  const pmtilesUrl = sanitizeMapSourceUrl(env.PUBLIC_MAP_PMTILES_URL);
  const satelliteTilesUrl = sanitizeMapSourceUrl(env.PUBLIC_MAP_SATELLITE_TILES_URL);
  const pmtilesType = env.PUBLIC_MAP_PMTILES_TYPE === "raster" ? "raster" : "vector";
  // raster 类型不需要 source-layer 即可显示整幅 PMTiles 底图；vector 类型必须至少指定一个图层名。
  const pmtilesSourceLayers =
    pmtilesUrl && pmtilesType === "vector" ? pickDetailLayers(env) : undefined;

  return {
    mapDataVersion: version,
    pmtilesUrl,
    pmtilesType,
    pmtilesAttribution: cleanString(env.PUBLIC_MAP_PMTILES_ATTRIBUTION),
    pmtilesSourceLayers,
    satelliteTilesUrl,
    satelliteAttribution: cleanString(env.PUBLIC_MAP_SATELLITE_ATTRIBUTION)
  };
}

export function getMapExternalConfig(version = ""): MapExternalConfig {
  return parseMapExternalConfig((import.meta.env ?? {}) as Record<string, unknown>, version);
}
