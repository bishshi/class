import type { Journey } from "./journeys";
import type { Feature, FeatureCollection, LineString } from "geojson";
import type { LngLatTuple, MapCity, SchoolOrigin } from "./types";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function toVector(coordinates: LngLatTuple): [number, number, number] {
  const lng = coordinates[0] * DEG_TO_RAD;
  const lat = coordinates[1] * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [Math.cos(lng) * cosLat, Math.sin(lng) * cosLat, Math.sin(lat)];
}

function toLngLat(vector: [number, number, number]): LngLatTuple {
  const [x, y, z] = vector;
  const lng = Math.atan2(y, x) * RAD_TO_DEG;
  const lat = Math.atan2(z, Math.hypot(x, y)) * RAD_TO_DEG;
  return [Number(lng.toFixed(5)), Number(lat.toFixed(5))];
}

/**
 * 球面大圆弧插值，用于生成低干扰的纪念性连线。
 * 这些连线只表示母校与城市之间的纪念性空间联系，不代表真实旅行路线或个人迁徙轨迹。
 */
export function greatCircleLine(start: LngLatTuple, end: LngLatTuple, segments = 48): LngLatTuple[] {
  const from = toVector(start);
  const to = toVector(end);
  const dot = Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-6) return [start, end];

  const sinOmega = Math.sin(omega);
  const count = Math.max(8, segments);
  const points: LngLatTuple[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const a = Math.sin((1 - t) * omega) / sinOmega;
    const b = Math.sin(t * omega) / sinOmega;
    points.push(
      toLngLat([
        a * from[0] + b * to[0],
        a * from[1] + b * to[1],
        a * from[2] + b * to[2]
      ])
    );
  }
  return points;
}

export interface TrailFeatureProperties {
  code: string;
  name: string;
  province: string;
  peopleCount: number;
}

export function buildTrailFeature(
  origin: SchoolOrigin,
  city: MapCity
): Feature<LineString, TrailFeatureProperties> | null {
  const [originLng, originLat] = origin.coordinates;
  const [cityLng, cityLat] = city.coordinates;
  const distanceDegrees = Math.hypot(cityLng - originLng, cityLat - originLat);
  if (distanceDegrees < 0.01) return null;

  const segments = Math.max(24, Math.min(64, Math.round(distanceDegrees * 3)));
  const coordinates = greatCircleLine(origin.coordinates, city.coordinates, segments);
  return {
    type: "Feature",
    id: city.code,
    properties: {
      code: city.code,
      name: city.name,
      province: city.province,
      peopleCount: city.peopleCount
    } satisfies TrailFeatureProperties,
    geometry: {
      type: "LineString",
      coordinates
    } satisfies LineString
  };
}

export function buildTrailsGeoJson(origin: SchoolOrigin, cities: MapCity[]): FeatureCollection<LineString> {
  const features: Array<Feature<LineString, TrailFeatureProperties>> = [];
  for (const city of cities) {
    if (city.code === origin.code) continue;
    const feature = buildTrailFeature(origin, city);
    if (feature) features.push(feature);
  }

  return {
    type: "FeatureCollection",
    features
  };
}

export function buildHighlightTrail(origin: SchoolOrigin, city: MapCity | null): FeatureCollection<LineString> {
  if (!city || city.code === origin.code) {
    return { type: "FeatureCollection", features: [] };
  }
  const feature = buildTrailFeature(origin, city);
  return {
    type: "FeatureCollection",
    features: feature ? [feature] : []
  };
}

// 只连起始年份明确且不重叠的相邻公开经历，跳过同年、同城和无日期记录。
export function journeyLines(steps: Journey): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [];
  const years = new Set<number>();
  const repeated = new Set<number>();
  for (const { item } of steps) {
    if (!item.startYear) continue;
    if (years.has(item.startYear)) repeated.add(item.startYear);
    years.add(item.startYear);
  }
  let latestEnd = 0;
  for (let i = 1; i < steps.length; i++) {
    const from = steps[i - 1];
    const to = steps[i];
    latestEnd = Math.max(latestEnd, from.item.current ? Infinity : from.item.endYear ?? 0);
    const a = from.item.startYear;
    const b = to.item.startYear;
    if (!a || !b || latestEnd > b || repeated.has(a) || repeated.has(b) || from.city.code === to.city.code) continue;
    features.push({
      type: "Feature", id: i, properties: { peopleCount: 1 },
      geometry: { type: "LineString", coordinates: greatCircleLine(from.city.coordinates, to.city.coordinates) }
    });
  }
  return { type: "FeatureCollection", features };
}
