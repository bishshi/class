import type { LayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";
import { MAP_LIMITS } from "./interactions";
import type {
  DetailSourceLayers,
  MapExternalConfig,
  MapManifest,
  MapThemeDefinition,
  ThemeId,
  ThemePalette
} from "./types";

const EMPTY_COLLECTION = { type: "FeatureCollection" as const, features: [] };

const memoryPalette: ThemePalette = {
  background: "#F5F3E9",
  land: "#F8FAF4",
  landHover: "#EEF4E8",
  landClassmate: "#F3E9C8",
  landSelected: "#F6DDA6",
  provinceLine: "#A3B9AA",
  provinceLineClassmate: "#C8A46E",
  provinceLineSelected: "#E76F51",
  prefectureLine: "#CFDCCF",
  prefectureFill: "#F6DDA6",
  prefectureSelected: "#E76F51",
  water: "#DCEBF1",
  waterLine: "#BED8E2",
  green: "#DDEBD8",
  building: "#E9E3D5",
  road: "#FFFFFF",
  roadCasing: "#E4DDCD",
  trail: "#C9A27E",
  trailHighlight: "#E76F51",
  trailFlow: "#FFF9EE",
  marker: "#27866B",
  markerHover: "#1F6F58",
  markerSelected: "#E76F51",
  markerText: "#FFFFFF",
  cluster: "#27866B",
  clusterSelected: "#E76F51",
  label: "#19364A",
  labelHalo: "#F8FAF4",
  attribution: "#617573",
  control: "#FFFDF7",
  controlText: "#19364A"
};

const lightPalette: ThemePalette = {
  background: "#EEF3F6",
  land: "#FFFFFF",
  landHover: "#EAF2F7",
  landClassmate: "#FFF4D9",
  landSelected: "#FFE3BE",
  provinceLine: "#B7C8D3",
  provinceLineClassmate: "#C59A5A",
  provinceLineSelected: "#E76F51",
  prefectureLine: "#D7E1E8",
  prefectureFill: "#FFE3BE",
  prefectureSelected: "#E76F51",
  water: "#D4E7F3",
  waterLine: "#B4D2E4",
  green: "#E2F0DF",
  building: "#EDEFF1",
  road: "#FFFFFF",
  roadCasing: "#DCE2E7",
  trail: "#9EB8CC",
  trailHighlight: "#E76F51",
  trailFlow: "#FFFFFF",
  marker: "#27866B",
  markerHover: "#1F6F58",
  markerSelected: "#E76F51",
  markerText: "#FFFFFF",
  cluster: "#27866B",
  clusterSelected: "#E76F51",
  label: "#1B3342",
  labelHalo: "#FFFFFF",
  attribution: "#5D6F7C",
  control: "#FFFFFF",
  controlText: "#1B3342"
};

const darkPalette: ThemePalette = {
  background: "#0E171D",
  land: "#16242C",
  landHover: "#21343D",
  landClassmate: "#3A3320",
  landSelected: "#523B27",
  provinceLine: "#4B6570",
  provinceLineClassmate: "#C7A46B",
  provinceLineSelected: "#F08A6E",
  prefectureLine: "#34505A",
  prefectureFill: "#523B27",
  prefectureSelected: "#F08A6E",
  water: "#143040",
  waterLine: "#2D5366",
  green: "#1B3526",
  building: "#2A3740",
  road: "#536975",
  roadCasing: "#22313A",
  trail: "#7E9A8D",
  trailHighlight: "#F08A6E",
  trailFlow: "#E8F1E9",
  marker: "#45B999",
  markerHover: "#5ACBA9",
  markerSelected: "#F08A6E",
  markerText: "#0E171D",
  cluster: "#45B999",
  clusterSelected: "#F08A6E",
  label: "#F4F1E6",
  labelHalo: "#16242C",
  attribution: "#A9BBC0",
  control: "#1D2C34",
  controlText: "#F4F1E6"
};

const satellitePalette: ThemePalette = {
  background: "#0B1418",
  land: "#0B1418",
  landHover: "#DDE9E2",
  landClassmate: "#F2CF8C",
  landSelected: "#FFB18F",
  provinceLine: "#E7F0EA",
  provinceLineClassmate: "#F2CF8C",
  provinceLineSelected: "#FF8A65",
  prefectureLine: "#D8E4DD",
  prefectureFill: "#FF8A65",
  prefectureSelected: "#FF8A65",
  water: "#4C8BA7",
  waterLine: "#8EC2D8",
  green: "#5A8C5F",
  building: "#C9C2B5",
  road: "#F2F0EA",
  roadCasing: "#2A3338",
  trail: "#F2CF8C",
  trailHighlight: "#FF8A65",
  trailFlow: "#FFFFFF",
  marker: "#3CB894",
  markerHover: "#59D0AC",
  markerSelected: "#FF8A65",
  markerText: "#0B1418",
  cluster: "#3CB894",
  clusterSelected: "#FF8A65",
  label: "#FFFFFF",
  labelHalo: "#0B1418",
  attribution: "#E4ECE8",
  control: "#132229",
  controlText: "#F4F1E6"
};

export const mapThemes: Record<ThemeId, MapThemeDefinition> = {
  memory: {
    id: "memory",
    label: "纪念",
    description: "低饱和奶油色与自然绿，默认班级纪念主题。",
    palette: memoryPalette
  },
  light: {
    id: "light",
    label: "浅色",
    description: "清晰的标准浅色地图主题。",
    palette: lightPalette
  },
  dark: {
    id: "dark",
    label: "深色",
    description: "低亮度夜间地图主题。",
    palette: darkPalette
  },
  satellite: {
    id: "satellite",
    label: "卫星",
    description: "卫星影像底图，仅在配置了合法瓦片源时启用。",
    palette: satellitePalette,
    requiresSatelliteTiles: true
  }
};

const themeOrder: ThemeId[] = ["memory", "light", "dark", "satellite"];

export function getAvailableThemes(external: Pick<MapExternalConfig, "satelliteTilesUrl">): MapThemeDefinition[] {
  return themeOrder
    .map((id) => mapThemes[id])
    .filter((theme) => !theme.requiresSatelliteTiles || Boolean(external.satelliteTilesUrl));
}

export function resolveThemeId(requested: string | null | undefined, external: MapExternalConfig): ThemeId {
  const available = new Set(getAvailableThemes(external).map((theme) => theme.id));
  if (requested && available.has(requested as ThemeId)) {
    return requested as ThemeId;
  }
  return "memory";
}

/** 根据 URL 路径名判断是否为 TileJSON 地址，忽略查询参数与哈希。 */
function isTileJsonSourceUrl(url: string): boolean {
  try {
    return new URL(url, "https://map.invalid").pathname.toLowerCase().endsWith(".json");
  } catch {
    return false;
  }
}

function detailLayersFor(
  themeId: ThemeId,
  palette: ThemePalette,
  sourceLayers: DetailSourceLayers
): LayerSpecification[] {
  const layers: LayerSpecification[] = [];
  const satellite = themeId === "satellite";

  if (sourceLayers.water) {
    layers.push({
      id: "detail-water",
      type: "fill",
      source: "detail",
      "source-layer": sourceLayers.water,
      minzoom: MAP_LIMITS.detailWaterGreenMinZoom,
      paint: {
        "fill-color": palette.water,
        "fill-opacity": satellite ? 0.42 : 0.82
      }
    });
  }

  if (sourceLayers.green) {
    layers.push({
      id: "detail-green",
      type: "fill",
      source: "detail",
      "source-layer": sourceLayers.green,
      minzoom: MAP_LIMITS.detailWaterGreenMinZoom,
      paint: {
        "fill-color": palette.green,
        "fill-opacity": satellite ? 0.28 : 0.68
      }
    });
  }

  if (sourceLayers.buildings) {
    layers.push({
      id: "detail-buildings",
      type: "fill",
      source: "detail",
      "source-layer": sourceLayers.buildings,
      minzoom: MAP_LIMITS.detailBuildingMinZoom,
      paint: {
        "fill-color": palette.building,
        "fill-opacity": satellite ? 0.22 : 0.7
      }
    });
  }

  if (sourceLayers.roads) {
    layers.push(
      {
        id: "detail-road-casing",
        type: "line",
        source: "detail",
        "source-layer": sourceLayers.roads,
        minzoom: MAP_LIMITS.detailRoadMinZoom,
        layout: {
          "line-cap": "round",
          "line-join": "round"
        },
        paint: {
          "line-color": palette.roadCasing,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            MAP_LIMITS.detailRoadMinZoom,
            1.2,
            MAP_LIMITS.detailMaxZoom,
            5
          ]
        }
      },
      {
        id: "detail-roads",
        type: "line",
        source: "detail",
        "source-layer": sourceLayers.roads,
        minzoom: MAP_LIMITS.detailRoadMinZoom,
        layout: {
          "line-cap": "round",
          "line-join": "round"
        },
        paint: {
          "line-color": palette.road,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            MAP_LIMITS.detailRoadMinZoom,
            0.7,
            MAP_LIMITS.detailMaxZoom,
            3.5
          ],
          "line-opacity": 0.92
        }
      }
    );
  }

  return layers;
}

export function buildMapStyle(
  themeId: ThemeId,
  external: MapExternalConfig,
  manifest: MapManifest
): StyleSpecification {
  const definition = mapThemes[themeId];
  const palette = definition.palette;
  const satelliteTheme = themeId === "satellite" && Boolean(external.satelliteTilesUrl);
  const landFillOpacity = satelliteTheme ? 0.06 : 1;

  const sources: Record<string, SourceSpecification> = {
    nation: {
      type: "geojson",
      data: manifest.files.nation,
      attribution: manifest.source
    },
    provinces: {
      type: "geojson",
      data: manifest.files.provinces,
      promoteId: "code"
    },
    "province-labels": {
      type: "geojson",
      data: manifest.files.provinceLabels,
      promoteId: "code"
    },
    prefectures: {
      type: "geojson",
      data: EMPTY_COLLECTION,
      promoteId: "code"
    },
    trails: {
      type: "geojson",
      data: EMPTY_COLLECTION,
      promoteId: "code"
    },
    "trail-highlight": {
      type: "geojson",
      data: EMPTY_COLLECTION
    }
  };

  const layers: LayerSpecification[] = [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": palette.background
      }
    }
  ];

  if (satelliteTheme && external.satelliteTilesUrl) {
    const satelliteUrl = external.satelliteTilesUrl;
    sources.satellite = isTileJsonSourceUrl(satelliteUrl)
      ? {
          type: "raster",
          url: satelliteUrl,
          attribution: external.satelliteAttribution ?? "",
          tileSize: 256
        }
      : {
          type: "raster",
          tiles: [satelliteUrl],
          attribution: external.satelliteAttribution ?? "",
          tileSize: 256
        };
    layers.push({
      id: "satellite",
      type: "raster",
      source: "satellite",
      paint: {
        "raster-opacity": 0.96,
        "raster-fade-duration": 260
      }
    });
  }

  layers.push(
    {
      id: "nation-fill",
      type: "fill",
      source: "nation",
      paint: {
        "fill-color": palette.land,
        "fill-opacity": satelliteTheme ? 0.04 : 1
      }
    },
    {
      id: "province-fill",
      type: "fill",
      source: "provinces",
      paint: {
        "fill-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          palette.landSelected,
          ["boolean", ["feature-state", "hover"], false],
          palette.landHover,
          ["boolean", ["feature-state", "hasClassmates"], false],
          palette.landClassmate,
          satelliteTheme ? palette.landHover : palette.land
        ],
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          satelliteTheme ? 0.3 : landFillOpacity,
          ["boolean", ["feature-state", "hover"], false],
          satelliteTheme ? 0.2 : landFillOpacity,
          ["boolean", ["feature-state", "hasClassmates"], false],
          satelliteTheme ? 0.16 : landFillOpacity,
          satelliteTheme ? 0.04 : landFillOpacity
        ],
        "fill-antialias": true
      }
    }
  );

  if (external.pmtilesUrl && external.pmtilesType === "raster") {
    sources.detail = {
      type: "raster",
      tiles: [`pmtiles://${external.pmtilesUrl}/{z}/{x}/{y}`],
      tileSize: 256,
      attribution: external.pmtilesAttribution ?? ""
    };
    layers.push({
      id: "detail-raster",
      type: "raster",
      source: "detail",
      paint: {
        "raster-opacity": 0.9
      }
    });
  } else if (external.pmtilesUrl && external.pmtilesSourceLayers) {
    sources.detail = {
      type: "vector",
      url: `pmtiles://${external.pmtilesUrl}`,
      attribution: external.pmtilesAttribution ?? ""
    };
    layers.push(...detailLayersFor(themeId, palette, external.pmtilesSourceLayers));
  }

  layers.push(
    {
      id: "province-line",
      type: "line",
      source: "provinces",
      layout: {
        "line-cap": "round",
        "line-join": "round"
      },
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          palette.provinceLineSelected,
          ["boolean", ["feature-state", "hover"], false],
          palette.provinceLineSelected,
          ["boolean", ["feature-state", "hasClassmates"], false],
          palette.provinceLineClassmate,
          palette.provinceLine
        ],
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            1.5,
            ["boolean", ["feature-state", "hasClassmates"], false],
            1.05,
            0.65
          ],
          6,
          [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            2.4,
            ["boolean", ["feature-state", "hasClassmates"], false],
            1.6,
            1.15
          ]
        ],
        "line-opacity": satelliteTheme ? 0.86 : 0.92
      }
    },
    {
      id: "prefecture-fill",
      type: "fill",
      source: "prefectures",
      minzoom: 4.3,
      paint: {
        "fill-color": palette.prefectureFill,
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          0.28,
          0
        ]
      }
    },
    {
      id: "prefecture-line",
      type: "line",
      source: "prefectures",
      minzoom: 4.3,
      layout: {
        "line-cap": "round",
        "line-join": "round"
      },
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          palette.prefectureSelected,
          palette.prefectureLine
        ],
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          4.3,
          ["case", ["boolean", ["feature-state", "selected"], false], 1.8, 0.45],
          7.5,
          ["case", ["boolean", ["feature-state", "selected"], false], 1.8, 1.05]
        ],
        "line-opacity": satelliteTheme ? 0.78 : 0.86
      }
    },
    {
      id: "province-label",
      type: "symbol",
      source: "province-labels",
      minzoom: 2.9,
      maxzoom: 6.8,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans SC Medium"],
        "text-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2.8,
          10,
          4.5,
          11.5,
          6.5,
          13.5
        ],
        "text-letter-spacing": 0.06,
        "text-padding": 6,
        "text-allow-overlap": false,
        "text-ignore-placement": false,
        "text-max-width": 7
      },
      paint: {
        "text-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          palette.provinceLineSelected,
          ["boolean", ["feature-state", "hover"], false],
          palette.provinceLineSelected,
          palette.label
        ],
        "text-halo-color": palette.labelHalo,
        "text-halo-width": 1.4,
        "text-halo-blur": 0.4,
        "text-opacity": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2.9,
          0.68,
          4.2,
          0.92,
          6.1,
          0.86,
          6.8,
          0
        ]
      }
    },
    {
      id: "trails-base",
      type: "line",
      source: "trails",
      minzoom: MAP_LIMITS.minZoom,
      maxzoom: 7.8,
      layout: {
        "line-cap": "round",
        "line-join": "round"
      },
      paint: {
        "line-color": palette.trail,
        "line-width": [
          "interpolate",
          ["linear"],
          ["get", "peopleCount"],
          1,
          1.1,
          4,
          1.8,
          12,
          2.8,
          40,
          4
        ],
        "line-opacity": 0.38
      }
    },
    {
      id: "trails-flow",
      type: "line",
      source: "trails",
      minzoom: MAP_LIMITS.minZoom,
      maxzoom: 7.8,
      layout: {
        "line-cap": "butt",
        "line-join": "round"
      },
      paint: {
        "line-color": palette.trailFlow,
        "line-width": 1.15,
        "line-opacity": 0.74,
        "line-dasharray": [1.4, 3.2]
      }
    },
    {
      id: "trail-highlight",
      type: "line",
      source: "trail-highlight",
      minzoom: 3,
      maxzoom: 7.8,
      layout: {
        "line-cap": "round",
        "line-join": "round"
      },
      paint: {
        "line-color": palette.trailHighlight,
        "line-width": [
          "interpolate",
          ["linear"],
          ["get", "peopleCount"],
          1,
          1.8,
          4,
          2.6,
          12,
          3.8
        ],
        "line-opacity": 0.88
      }
    }
  );

  return {
    version: 8,
    name: `class-map-${themeId}`,
    sources,
    layers
  };
}

/** 将主题色板同步为地图外壳上的 CSS 变量，供 DOM 标记与控件复用。 */
export function paletteToCssVariables(palette: ThemePalette): Record<string, string> {
  return {
    "--map-bg": palette.background,
    "--map-land": palette.land,
    "--map-line": palette.provinceLine,
    "--map-marker": palette.marker,
    "--map-marker-hover": palette.markerHover,
    "--map-marker-selected": palette.markerSelected,
    "--map-marker-text": palette.markerText,
    "--map-cluster": palette.cluster,
    "--map-cluster-selected": palette.clusterSelected,
    "--map-label": palette.label,
    "--map-label-halo": palette.labelHalo,
    "--map-control": palette.control,
    "--map-control-text": palette.controlText,
    "--map-attribution": palette.attribution,
    "--map-water": palette.water,
    "--map-highlight": palette.trailHighlight
  };
}
