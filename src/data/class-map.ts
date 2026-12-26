import generatedDataset from "./class-map.generated.json";
import type { MapCity, MapDataset, MapStats, SchoolOrigin } from "../lib/map/types";

/**
 * 运行时地图数据由 `scripts/build-map-data.mjs` 根据
 * `src/data/people.ts`（仅 map.enabled=true 的公开字段）与 `src/data/cities.json` 自动生成。
 * 不要直接修改 `class-map.generated.json`，运行 `pnpm map:build` 重新生成即可。
 */
export const mapDataset = generatedDataset as unknown as MapDataset;
export const mapCities: MapCity[] = mapDataset.cities;
export const mapStats: MapStats = mapDataset.stats;
export const schoolOrigin: SchoolOrigin = mapDataset.origin;

/**
 * 历史足迹时间轴预留入口：当前没有可核验的真实历史数据，因此保持为空数组，
 * 页面不会据此生成任何虚构时间轴。
 */
export const historyFootprints: import("../lib/map/types").HistoricalFootprint[] = [];
