export type LngLatTuple = [number, number];

/** `src/data/cities.json` 中的单条城市字典记录。 */
export interface CityDictionaryEntry {
  /** 六位行政区划代码，作为同学资料与地图城市的唯一关联键。 */
  code: string;
  /** 地图与信息面板使用的短名称，例如「北京」「高平」。 */
  name: string;
  /** 行政全称，例如「北京市」「高平市」。 */
  fullName: string;
  /** 所属省级行政区名称。 */
  province: string;
  /** 六位省级行政区划代码。 */
  provinceCode: string;
  /** 用于匹配 cn-atlas 地级边界要素的代码；直辖市使用省级代码。 */
  prefectureCode: string;
  /** 城市中心点 WGS84 经纬度：[经度, 纬度]。 */
  coordinates: LngLatTuple;
  /** 可选的搜索别名。 */
  aliases?: string[];
}

export interface PublicLocation {
  type: "current" | "hometown" | "undergraduate" | "master" | "doctorate" | "work";
  cityCode: string;
  current: boolean;
  startYear?: number;
  endYear?: number;
  organization?: string;
}

export interface MapLocation extends Omit<PublicLocation, "current"> {
  id: string;
  current?: boolean;
  visible?: boolean;
  organizationVisible?: boolean;
}

export type PersonMap = { enabled: boolean } & (
  { locations: MapLocation[]; cityCode?: never } | { cityCode: string; locations?: never }
);

export interface CityDictionaryFile {
  version: number;
  description?: string;
  coordinateSystem: string;
  cities: CityDictionaryEntry[];
}

/** 仅包含允许在地图中公开展示的同学字段。 */
export interface PublicMapPerson {
  locations: PublicLocation[];
  slug: string;
  initial: string;
  name: string;
  photo: string;
  school: string;
  direction: string;
  keywords: string[];
}

export interface MapCity {
  /** 与城市字典 code 保持一致，便于作为列表 key。 */
  key: string;
  code: string;
  name: string;
  fullName: string;
  province: string;
  provinceCode: string;
  prefectureCode: string;
  coordinates: LngLatTuple;
  longitude: number;
  latitude: number;
  people: PublicMapPerson[];
  peopleCount: number;
  aliases?: string[];
}

export interface RankedProvince {
  code: string;
  name: string;
  peopleCount: number;
  cityCount: number;
}

export interface RankedCity {
  code: string;
  name: string;
  fullName: string;
  province: string;
  provinceCode: string;
  peopleCount: number;
}

export interface MapStats {
  experienceCount: number;
  publicPeopleCount: number;
  cityCount: number;
  provinceCount: number;
  topCity: RankedCity | null;
  provinceRanking: RankedProvince[];
  cityRanking: RankedCity[];
}

/**
 * 母校足迹连线的纪念性起点。
 * 使用高平市城市中心点作为示意，不代表学校校区精确位置。
 */
export interface SchoolOrigin {
  code: string;
  label: string;
  cityName: string;
  province: string;
  coordinates: LngLatTuple;
  note: string;
}

export interface MapDataset {
  cities: MapCity[];
  stats: MapStats;
  origin: SchoolOrigin;
}

export type ThemeId = "memory" | "light" | "dark" | "satellite";

export interface ThemePalette {
  background: string;
  land: string;
  landHover: string;
  landClassmate: string;
  landSelected: string;
  provinceLine: string;
  provinceLineClassmate: string;
  provinceLineSelected: string;
  prefectureLine: string;
  prefectureFill: string;
  prefectureSelected: string;
  water: string;
  waterLine: string;
  green: string;
  building: string;
  road: string;
  roadCasing: string;
  trail: string;
  trailHighlight: string;
  trailFlow: string;
  marker: string;
  markerHover: string;
  markerSelected: string;
  markerText: string;
  cluster: string;
  clusterSelected: string;
  label: string;
  labelHalo: string;
  attribution: string;
  control: string;
  controlText: string;
}

export interface MapThemeDefinition {
  id: ThemeId;
  label: string;
  description: string;
  palette: ThemePalette;
  /** 卫星影像主题只有在配置了合法瓦片源时才可用。 */
  requiresSatelliteTiles?: boolean;
}

export interface DetailSourceLayers {
  roads?: string;
  water?: string;
  green?: string;
  buildings?: string;
}

export interface MapExternalConfig {
  mapDataVersion: string;
  satelliteTilesUrl?: string;
  satelliteAttribution?: string;
  pmtilesUrl?: string;
  pmtilesType?: "vector" | "raster";
  pmtilesAttribution?: string;
  pmtilesSourceLayers?: DetailSourceLayers;
}

export interface MapUrlState {
  city?: string;
  province?: string;
  longitude?: number;
  latitude?: number;
  zoom?: number;
  theme?: ThemeId;
  trails?: boolean;
}

export type MapSelection =
  | { type: "city"; code: string }
  | { type: "province"; code: string }
  | null;

export interface ProvinceIndexEntry {
  code: string;
  name: string;
  /** [minLng, minLat, maxLng, maxLat] */
  bbox: [number, number, number, number];
  /** 省级名称标注点（WGS84 经纬度，保证位于行政区内部） */
  labelPoint: LngLatTuple;
}

export interface MapManifest {
  dataVersion: string;
  generatedAt: string;
  source: string;
  files: {
    nation: string;
    provinces: string;
    provinceLabels: string;
    prefectures: string;
  };
  provincePrefectureFiles: Record<string, string>;
}
