import type { LngLatTuple, MapCity } from "./types";

export interface ScreenPoint {
  x: number;
  y: number;
}

export type Projector = (coordinates: LngLatTuple) => ScreenPoint;

export interface CityCluster {
  id: string;
  cities: MapCity[];
  peopleCount: number;
  x: number;
  y: number;
}

/**
 * 依据当前缩放级别返回屏幕空间聚合半径（像素）。
 * 地图只展示到城市级范围，因此高缩放时完全展开，不把低精度数据过度放大。
 */
export function getClusterRadius(zoom: number): number {
  if (zoom >= 7.2) return 0;
  if (zoom >= 6.2) return 30;
  if (zoom >= 5.2) return 42;
  if (zoom >= 4.2) return 56;
  return 74;
}

/**
 * 轻量屏幕空间聚合：同一城市要素的 peopleCount 代表实际公开同学人数，
 * 聚合后直接对 peopleCount 求和，不使用 MapLibre 默认 point_count 作为人数。
 * 结果顺序稳定，便于 DOM 标记复用与动画过渡。
 */
export function clusterCities(cities: MapCity[], project: Projector, zoom: number): CityCluster[] {
  const radius = getClusterRadius(zoom);
  const ordered = [...cities].sort(
    (left, right) =>
      right.peopleCount - left.peopleCount ||
      left.name.localeCompare(right.name, "zh-CN") ||
      left.code.localeCompare(right.code)
  );

  const working: Array<{
    cities: MapCity[];
    peopleCount: number;
    x: number;
    y: number;
    anchorX: number;
    anchorY: number;
  }> = [];

  for (const city of ordered) {
    const point = project(city.coordinates);
    let target = null as (typeof working)[number] | null;
    let nearestDistance = Number.POSITIVE_INFINITY;

    if (radius > 0) {
      for (const candidate of working) {
        const distance = Math.hypot(candidate.anchorX - point.x, candidate.anchorY - point.y);
        if (distance <= radius && distance < nearestDistance) {
          target = candidate;
          nearestDistance = distance;
        }
      }
    }

    if (target) {
      const count = target.cities.length;
      target.cities.push(city);
      target.peopleCount += city.peopleCount;
      target.x = (target.x * count + point.x) / (count + 1);
      target.y = (target.y * count + point.y) / (count + 1);
      target.anchorX = target.x;
      target.anchorY = target.y;
    } else {
      working.push({
        cities: [city],
        peopleCount: city.peopleCount,
        x: point.x,
        y: point.y,
        anchorX: point.x,
        anchorY: point.y
      });
    }
  }

  return working
    .map((item) => {
      const codes = item.cities
        .map((city) => city.code)
        .sort()
        .join("+");
      return {
        id: item.cities.length > 1 ? `cluster:${codes}` : `city:${codes}`,
        cities: item.cities,
        peopleCount: item.peopleCount,
        x: item.x,
        y: item.y
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function getCityBounds(cities: MapCity[]): [[number, number], [number, number]] {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const city of cities) {
    const [lng, lat] = city.coordinates;
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat]
  ];
}
