import type { Feature, Geometry, Position } from "geojson";

export type BoundsTuple = [[number, number], [number, number]];

function walkCoordinates(coordinates: unknown, visit: (position: Position) => void): void {
  if (!Array.isArray(coordinates)) return;
  if (
    coordinates.length >= 2 &&
    typeof coordinates[0] === "number" &&
    typeof coordinates[1] === "number"
  ) {
    visit(coordinates as Position);
    return;
  }
  for (const child of coordinates) {
    walkCoordinates(child, visit);
  }
}

export function getGeometryBounds(geometry: Geometry | null | undefined): BoundsTuple | null {
  if (!geometry) return null;
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let hasPosition = false;

  const visit = (position: Position) => {
    const [lng, lat] = position;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    hasPosition = true;
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  };

  if (geometry.type === "GeometryCollection") {
    for (const child of geometry.geometries) {
      const childBounds = getGeometryBounds(child);
      if (childBounds) {
        visit(childBounds[0]);
        visit(childBounds[1]);
      }
    }
  } else {
    walkCoordinates(geometry.coordinates, visit);
  }

  if (!hasPosition) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat]
  ];
}

export function getFeatureBounds(feature: Feature): BoundsTuple | null {
  return getGeometryBounds(feature.geometry);
}

export function getPrefectureCodeCandidates(city: {
  prefectureCode: string;
  provinceCode: string;
}): string[] {
  const candidates = [city.prefectureCode];
  if (city.prefectureCode !== city.provinceCode) {
    candidates.push(city.provinceCode);
  }
  return candidates;
}
