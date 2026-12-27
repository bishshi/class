import { dimensions, filterDataset, countPeople, personJourney, type Dimension, type Journey } from "./journeys";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent
} from "maplibre-gl";
import { clusterCities, getCityBounds } from "./clustering";
import {
  MAP_LIMITS,
  clamp,
  getMapMaxZoom,
  parseMapUrl,
  prefersReducedMotion,
  replaceMapUrl
} from "./interactions";
import { getPrefectureCodeCandidates } from "./layers";
import { CityMarkerLayer } from "./markers";
import {
  getPanelElements,
  renderCityPanel,
  renderJourney,
  renderEmptyPanel,
  renderProvincePanel,
  type PanelElements
} from "./panel";
import { buildSearchIndex } from "./search";
import { initMapSearch, type MapSearchController } from "./search-ui";
import {
  buildMapStyle,
  getAvailableThemes,
  paletteToCssVariables
} from "./themes";
import { journeyLines, buildHighlightTrail, buildTrailsGeoJson } from "./trails";
import type {
  MapCity,
  MapDataset,
  MapExternalConfig,
  MapManifest,
  MapSelection,
  MapUrlState,
  ProvinceIndexEntry,
  ThemeId
} from "./types";
import type { SearchResult } from "./search";

type MapLibreModule = typeof import("maplibre-gl");
type ProvinceFeatureProperties = { code?: string; name?: string };

export interface ClassMapInitOptions {
  root: HTMLElement;
  dataset: MapDataset;
  manifest: MapManifest;
  provinceIndex: ProvinceIndexEntry[];
  externalConfig: MapExternalConfig;
}

export interface ClassMapController {
  destroy: () => void;
}

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}

function bboxIntersectsViewport(
  bbox: [number, number, number, number],
  bounds: { getWest: () => number; getSouth: () => number; getEast: () => number; getNorth: () => number }
): boolean {
  return !(
    bbox[2] < bounds.getWest() ||
    bbox[0] > bounds.getEast() ||
    bbox[3] < bounds.getSouth() ||
    bbox[1] > bounds.getNorth()
  );
}

function isProvinceFeatureCollection(
  value: unknown
): value is FeatureCollection<Geometry, ProvinceFeatureProperties> {
  return Boolean(value && typeof value === "object" && (value as { type?: string }).type === "FeatureCollection");
}

export async function initClassMap(options: ClassMapInitOptions): Promise<ClassMapController> {
  const { root, dataset: allData, manifest, provinceIndex, externalConfig } = options;
  const requested = new URLSearchParams(window.location.search).get("view") ?? "";
  let view: Dimension = Object.hasOwn(dimensions, requested) ? requested as Dimension : "current";
  let journey: Journey = [];
  let dataset = filterDataset(allData, view);
  const mapCanvas = root.querySelector<HTMLElement>("[data-map-canvas]");
  const loadingElement = root.querySelector<HTMLElement>("[data-map-loading]");
  const errorElement = root.querySelector<HTMLElement>("[data-map-error]");
  const errorMessageElement = root.querySelector<HTMLElement>("[data-map-error-message]");
  const fallbackElement = root.querySelector<HTMLElement>("[data-map-fallback]");
  const tooltipElement = root.querySelector<HTMLElement>("[data-map-tooltip]");
  const toastElement = root.querySelector<HTMLElement>("[data-map-toast]");
  const searchRoot = root.querySelector<HTMLElement>("[data-map-search]");
  const panelRoot = root.querySelector<HTMLElement>("[data-city-panel]");
  const liveStatusElement = root.querySelector<HTMLElement>("[data-map-live-status]");

  let destroyed = false;
  let map: MapLibreMap | null = null;
  let maplibre: MapLibreModule | null = null;
  let markers: CityMarkerLayer | null = null;
  let searchController: MapSearchController | null = null;
  let panel: PanelElements | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let reduceMotionQuery: MediaQueryList | null = null;
  let toastTimer: number | undefined;
  let trailAnimationTimer: number | undefined;
  let trailPhase = 0;
  let urlTrackingEnabled = false;
  let urlTrackingTimer: number | undefined;
  let mapReady = false;
  let styleToken = 0;
  let currentHoverProvince: string | null = null;
  let currentSelectedProvinceState: string | null = null;
  let selectedPrefectureStateIds = new Set<string>();
  let trailAnimationRunning = false;

  let citiesByCode = new Map(dataset.cities.map((city) => [city.code, city]));
  const provincesByCode = new Map(provinceIndex.map((province) => [province.code, province]));
  let provincePeopleCounts = new Map(dataset.stats.provinceRanking.map((province) => [province.code, province.peopleCount]));
  let provinceHasClassmates = new Set(dataset.cities.map((city) => city.provinceCode));
  const provinceStateSources = ["provinces", "province-labels"] as const;

  function setProvinceFeatureState(code: string, state: Record<string, boolean>): void {
    if (!map) return;
    for (const source of provinceStateSources) {
      try {
        map.setFeatureState({ source, id: code }, state);
      } catch {
        // source 尚未就绪或样式正在切换
      }
    }
  }

  const runtimeExternal: MapExternalConfig = { ...externalConfig };
  const availableThemes = getAvailableThemes(runtimeExternal);
  const availableThemeIds = availableThemes.map((theme) => theme.id);
  const urlState: MapUrlState = parseMapUrl(
    window.location.search,
    availableThemeIds,
    getMapMaxZoom(runtimeExternal)
  );
  let themeId: ThemeId =
    urlState.theme && availableThemeIds.includes(urlState.theme) ? urlState.theme : "memory";
  let trailsVisible = urlState.trails !== false;
  let selection: MapSelection = null;
  let explicitSelection = false;

  const loadedPrefectures = new Set<string>();
  const boundaryRequests = new AbortController();
  let prefectureFrame: number | null = null;
  const loadingPrefectures = new Map<string, Promise<void>>();
  const prefectureFeaturesById = new Map<string, Feature<Geometry, Record<string, unknown>>>();

  if (panelRoot) {
    try {
      panel = getPanelElements(panelRoot);
    } catch (error) {
      console.warn(error);
    }
  }

  const initialCity =
    urlState.city && citiesByCode.has(urlState.city) ? citiesByCode.get(urlState.city) ?? null : null;
  const initialProvince =
    !initialCity && urlState.province && provincesByCode.has(urlState.province)
      ? provincesByCode.get(urlState.province) ?? null
      : null;
  const hasExplicitView = urlState.longitude !== undefined && urlState.latitude !== undefined;

  function applyPalette(): void {
    const definition = availableThemes.find((theme) => theme.id === themeId) ?? availableThemes[0];
    if (!definition) return;
    root.dataset.mapTheme = themeId;
    for (const [property, value] of Object.entries(paletteToCssVariables(definition.palette))) {
      root.style.setProperty(property, value);
    }
    root.querySelectorAll<HTMLElement>("[data-map-theme-option]").forEach((button) => {
      const active = button.dataset.mapThemeOption === themeId;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function announce(message: string): void {
    if (!liveStatusElement) return;
    liveStatusElement.textContent = "";
    liveStatusElement.textContent = message;
  }

  function showToast(message: string): void {
    if (!toastElement) return;
    toastElement.textContent = message;
    toastElement.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      if (toastElement) toastElement.hidden = true;
    }, 2400);
  }

  function updateFullscreenButton(): void {
    const button = root.querySelector<HTMLButtonElement>("[data-map-action='fullscreen']");
    if (!button) return;
    const active = document.fullscreenElement === root;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", active ? "退出地图全屏" : "地图全屏");
    button.title = active ? "退出地图全屏" : "全屏查看地图";
  }

  function getSource(id: string): GeoJSONSource | null {
    if (!map) return null;
    const source = map.getSource(id) as GeoJSONSource | undefined;
    return source && typeof source.setData === "function" ? source : null;
  }

  function setSourceData(id: string, data: unknown): void {
    const source = getSource(id);
    if (source) source.setData(data as never);
  }

  function setTrailsLayerVisibility(): void {
    if (!map) return;
    const visibility = trailsVisible ? "visible" : "none";
    for (const layerId of ["trails-base", "trails-flow", "trail-highlight"]) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, "visibility", visibility);
      }
    }
    const button = root.querySelector<HTMLButtonElement>("[data-map-action='toggle-trails']");
    if (button) {
      button.classList.toggle("is-active", trailsVisible);
      button.setAttribute("aria-pressed", String(trailsVisible));
    }
    syncTrailAnimation();
  }

  function stampTrailDash(): void {
    if (!map || !map.getLayer("trails-flow")) return;
    const phase = trailPhase % 4.6;
    const dash = 0.55 + phase * 0.72;
    const gap = Math.max(0.55, 4.6 - dash);
    try {
      map.setPaintProperty("trails-flow", "line-dasharray", [Number(dash.toFixed(2)), Number(gap.toFixed(2))]);
    } catch {
      // 样式切换瞬间图层可能尚未就绪，下一帧继续即可。
    }
  }

  function stopTrailAnimation(): void {
    if (trailAnimationTimer !== undefined) {
      window.clearInterval(trailAnimationTimer);
      trailAnimationTimer = undefined;
    }
    trailAnimationRunning = false;
  }

  function startTrailAnimation(): void {
    if (trailAnimationRunning || destroyed || !map) return;
    if (!trailsVisible || prefersReducedMotion() || document.visibilityState !== "visible") return;
    trailAnimationRunning = true;
    trailAnimationTimer = window.setInterval(() => {
      trailPhase = (trailPhase + 0.55) % 4.6;
      stampTrailDash();
    }, 110);
  }

  function syncTrailAnimation(): void {
    if (!map || !trailsVisible || prefersReducedMotion() || document.visibilityState !== "visible") {
      stopTrailAnimation();
      return;
    }
    startTrailAnimation();
  }

  function updateTrailData(): void {
    if (!map) return;
    const button = root.querySelector<HTMLButtonElement>("[data-map-action='toggle-trails']");
    const label = button?.querySelector("span");
    if (label && button) {
      label.textContent = journey.length ? "成长连线" : "纪念连线";
      button.title = journey.length ? "显示或隐藏个人成长连线" : "显示或隐藏母校纪念连线";
    }
    setSourceData("trails", journey.length ? journeyLines(journey) : buildTrailsGeoJson(dataset.origin, dataset.cities));
    updateHighlightedTrail();
  }

  function updateHighlightedTrail(): void {
    if (!map) return;
    const city = selection?.type === "city" ? citiesByCode.get(selection.code) ?? null : null;
    setSourceData("trail-highlight", buildHighlightTrail(dataset.origin, city));
  }

  function applyHoverProvince(code: string | null): void {
    if (!map || code === currentHoverProvince) return;
    if (currentHoverProvince) {
      setProvinceFeatureState(currentHoverProvince, { hover: false });
    }
    currentHoverProvince = code;
    if (code) {
      setProvinceFeatureState(code, { hover: true });
    }
  }

  function applySelectedProvinceState(): void {
    const nextCode = selection?.type === "province" ? selection.code : null;
    if (currentSelectedProvinceState && currentSelectedProvinceState !== nextCode) {
      setProvinceFeatureState(currentSelectedProvinceState, { selected: false });
    }
    currentSelectedProvinceState = nextCode;
    if (nextCode) {
      setProvinceFeatureState(nextCode, { selected: true });
    }
  }

  function applyProvinceBaseStates(): void {
    for (const code of provinceHasClassmates) {
      setProvinceFeatureState(code, { hasClassmates: true });
    }
    currentSelectedProvinceState = null;
    currentHoverProvince = null;
    applySelectedProvinceState();
  }

  function applyPrefectureSelectionStates(): void {
    if (!map) return;
    for (const id of selectedPrefectureStateIds) {
      try {
        map.setFeatureState({ source: "prefectures", id }, { selected: false });
      } catch {
        // source 尚未就绪
      }
    }
    selectedPrefectureStateIds = new Set();

    if (selection?.type !== "city") return;
    const city = citiesByCode.get(selection.code);
    if (!city) return;
    for (const candidate of getPrefectureCodeCandidates(city)) {
      if (!prefectureFeaturesById.has(candidate)) continue;
      try {
        map.setFeatureState({ source: "prefectures", id: candidate }, { selected: true });
        selectedPrefectureStateIds.add(candidate);
      } catch {
        // source 尚未就绪
      }
    }
  }

  function rebuildPrefectureSource(): void {
    prefectureFrame = null;
    if (!map) return;
    const features = [...prefectureFeaturesById.values()];
    setSourceData("prefectures", { type: "FeatureCollection", features });
    applyPrefectureSelectionStates();
  }

  function loadPrefectures(provinceCode: string): Promise<void> {
    if (!map || destroyed || loadedPrefectures.has(provinceCode)) return Promise.resolve();
    const existing = loadingPrefectures.get(provinceCode);
    if (existing) return existing;
    const url = manifest.provincePrefectureFiles[provinceCode];
    if (!url) return Promise.resolve();

    const promise = (async () => {
      try {
        const response = await fetch(url, { credentials: "same-origin", signal: boundaryRequests.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json: unknown = await response.json();
        if (!isProvinceFeatureCollection(json)) throw new Error("地级边界数据格式无效");
        const features = json.features as Feature<Geometry, Record<string, unknown>>[];
        if (boundaryRequests.signal.aborted) return;
        loadedPrefectures.add(provinceCode);
        for (const feature of features) {
          const code = String(feature.properties?.code ?? feature.id ?? "");
          if (code) prefectureFeaturesById.set(code, feature);
        }
        // 多个省份同时返回时，每帧只向 MapLibre 提交一次完整边界数据。
        prefectureFrame ??= window.requestAnimationFrame(rebuildPrefectureSource);
      } catch (error) {
        if (boundaryRequests.signal.aborted) return;
        console.warn("[class-map] 地级边界按需加载失败，不影响基础地图显示。", error);
      } finally {
        loadingPrefectures.delete(provinceCode);
      }
    })();

    loadingPrefectures.set(provinceCode, promise);
    return promise;
  }

  function loadVisiblePrefectures(): void {
    if (!map || !mapReady) return;
    if (map.getZoom() < MAP_LIMITS.prefectureMinZoom - 0.15) return;

    const codes = new Set<string>();
    if (selection?.type === "province") {
      codes.add(selection.code);
    } else if (selection?.type === "city") {
      const city = citiesByCode.get(selection.code);
      if (city) codes.add(city.provinceCode);
    }

    const bounds = map.getBounds();
    for (const province of provinceIndex) {
      if (codes.size >= 4) break;
      if (bboxIntersectsViewport(province.bbox, bounds)) codes.add(province.code);
    }

    for (const code of codes) {
      void loadPrefectures(code);
    }
  }

  function getProvinceName(code: string): string {
    return provincesByCode.get(code)?.name ?? code;
  }

  function updateUrlFromState(): void {
    if (!map || destroyed) return;
    const center = map.getCenter();
    replaceMapUrl({
      view,
      person: journey[0]?.person.slug,
      city: explicitSelection && selection?.type === "city" ? selection.code : undefined,
      province: explicitSelection && selection?.type === "province" ? selection.code : undefined,
      longitude: center.lng,
      latitude: center.lat,
      zoom: map.getZoom(),
      theme: themeId,
      trails: trailsVisible
    });
  }

  function flyToCity(city: MapCity, duration?: number): void {
    if (!map) return;
    const reduceMotion = prefersReducedMotion();
    const targetZoom = Math.max(map.getZoom(), MAP_LIMITS.cityFocusZoom);
    map.flyTo({
      center: city.coordinates,
      zoom: targetZoom,
      duration: duration ?? (reduceMotion ? 0 : 960),
      essential: true
    });
  }

  function fitProvince(province: ProvinceIndexEntry, duration?: number): void {
    if (!map) return;
    const reduceMotion = prefersReducedMotion();
    const [minLng, minLat, maxLng, maxLat] = province.bbox;
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat]
      ],
      {
        padding: window.matchMedia("(max-width: 900px)").matches ? 28 : 52,
        maxZoom: 5.5,
        duration: duration ?? (reduceMotion ? 0 : 900)
      }
    );
  }

  function closeJourney() {
    if (!journey.length) return;
    journey = [];
    setupMarkers();
    updateTrailData();
  }

  function showJourney(slug: string, preserveView = false) {
    if (!panel || !map || !mapReady) return;
    const steps = personJourney(allData, slug);
    if (!steps.length) return;
    if (view !== "all") changeView("all");
    searchController?.close();
    selection = null;
    explicitSelection = false;
    applySelectedProvinceState();
    applyPrefectureSelectionStates();
    journey = steps;
    const cities = [...new Set(steps.map(step => step.city))];
    setupMarkers(cities.map(city => ({ ...city, people: city.people.filter(p => p.slug === slug), peopleCount: 1 })));
    renderJourney(panel, steps);
    updateTrailData();
    if (!preserveView) {
      if (cities.length === 1) flyToCity(cities[0]);
      else map.fitBounds(getCityBounds(cities), { padding: 52, duration: prefersReducedMotion() ? 0 : 800, maxZoom: 7.5 });
    }
    urlTrackingEnabled = true;
    updateUrlFromState();
    announce(steps[0].person.name + "的成长足迹，" + steps.length + " 段公开经历");
  }

  function resetToNational(options: { updateUrl?: boolean; animate?: boolean } = {}): void {
    if (!map) return;
    closeJourney();
    const reduceMotion = prefersReducedMotion();
    selection = null;
    explicitSelection = false;
    markers?.setSelectedCity(dataset.cities[0]?.code ?? null);
    applySelectedProvinceState();
    applyPrefectureSelectionStates();
    updateHighlightedTrail();
    applyDefaultPanel();
    map.fitBounds(MAP_LIMITS.chinaBounds, {
      padding: window.matchMedia("(max-width: 900px)").matches ? 12 : 24,
      duration: options.animate === false || reduceMotion ? 0 : 920
    });
    if (options.updateUrl !== false) {
      urlTrackingEnabled = true;
      updateUrlFromState();
    }
    announce("已返回全国视图");
  }

  function applyDefaultPanel(): void {
    if (!panel) return;
    const topCity = dataset.cities[0];
    if (topCity) {
      renderCityPanel(panel, topCity, { showClear: false });
    } else {
      renderEmptyPanel(panel);
    }
  }

  function selectCity(
    code: string,
    options: {
      fly?: boolean;
      source?: "user" | "search" | "url" | "panel" | "stats" | "initial";
      preserveView?: boolean;
      highlightSlug?: string | null;
      silent?: boolean;
    } = {}
  ): void {
    const city = citiesByCode.get(code);
    if (!city || !map) return;
    closeJourney();
    selection = { type: "city", code };
    explicitSelection = true;
    markers?.setSelectedCity(code);
    applySelectedProvinceState();
    applyPrefectureSelectionStates();
    updateHighlightedTrail();

    if (panel) {
      renderCityPanel(panel, city, {
        showClear: true,
        highlightSlug: options.highlightSlug
      });
    }

    void loadPrefectures(city.provinceCode);

    if (!options.preserveView && options.fly !== false) {
      flyToCity(city);
    }

    if (!options.silent) {
      urlTrackingEnabled = true;
      updateUrlFromState();
      announce(`已定位到${city.name}，${city.province}，${city.peopleCount} 位公开同学`);
    }
  }

  function selectProvince(
    code: string,
    options: {
      fly?: boolean;
      preserveView?: boolean;
      source?: "user" | "search" | "url" | "panel" | "stats";
      silent?: boolean;
    } = {}
  ): void {
    const province = provincesByCode.get(code);
    if (!province || !map) return;
    closeJourney();
    selection = { type: "province", code };
    explicitSelection = true;
    markers?.setSelectedCity(null);
    applySelectedProvinceState();
    applyPrefectureSelectionStates();
    updateHighlightedTrail();

    const provinceCities = dataset.cities
      .filter((city) => city.provinceCode === code)
      .sort(
        (left, right) =>
          right.peopleCount - left.peopleCount ||
          left.name.localeCompare(right.name, "zh-CN")
      );
    if (panel) {
      renderProvincePanel(panel, { code: province.code, name: province.name }, provinceCities, {
        showClear: true
      });
    }

    void loadPrefectures(code);

    if (!options.preserveView && options.fly !== false) {
      fitProvince(province);
    }

    if (!options.silent) {
      urlTrackingEnabled = true;
      updateUrlFromState();
      const peopleCount = countPeople(provinceCities);
      announce(
        provinceCities.length > 0
          ? `已定位到${province.name}，${provinceCities.length} 座公开城市，${peopleCount} 位公开同学`
          : `已定位到${province.name}，暂无公开同学足迹`
      );
    }
  }

  function clearSelectionWithoutMoving(): void {
    selection = null;
    explicitSelection = false;
    markers?.setSelectedCity(dataset.cities[0]?.code ?? null);
    applySelectedProvinceState();
    applyPrefectureSelectionStates();
    updateHighlightedTrail();
    applyDefaultPanel();
    if (urlTrackingEnabled) updateUrlFromState();
    announce("已清除当前选择");
  }

  function restoreRuntimeAfterStyle(): void {
    if (!map || destroyed) return;
    applyProvinceBaseStates();
    setSourceData("prefectures", { type: "FeatureCollection", features: [...prefectureFeaturesById.values()] });
    applyPrefectureSelectionStates();
    updateTrailData();
    setTrailsLayerVisibility();
    stampTrailDash();
    markers?.refresh();
  }

  function applyTheme(nextThemeId: ThemeId, options: { silent?: boolean } = {}): void {
    if (!map || destroyed) return;
    const next = availableThemes.find((theme) => theme.id === nextThemeId);
    if (!next) return;
    themeId = nextThemeId;
    applyPalette();
    const token = ++styleToken;
    map.setStyle(buildMapStyle(themeId, runtimeExternal, manifest), { diff: false });
    map.once("style.load", () => {
      if (destroyed || token !== styleToken) return;
      restoreRuntimeAfterStyle();
    });
    if (!options.silent) {
      urlTrackingEnabled = true;
      updateUrlFromState();
    }
  }

  function setTrailsVisible(visible: boolean): void {
    trailsVisible = visible;
    setTrailsLayerVisibility();
    if (urlTrackingEnabled) updateUrlFromState();
    announce(visible ? "已显示纪念连线" : "已隐藏纪念连线");
  }

  function hideTooltip(): void {
    if (tooltipElement) tooltipElement.hidden = true;
  }

  function copyWithLegacyCommand(): boolean {
    const temporary = document.createElement("textarea");
    temporary.value = window.location.href;
    temporary.setAttribute("readonly", "");
    temporary.style.position = "fixed";
    temporary.style.opacity = "0";
    document.body.append(temporary);
    temporary.select();
    const legacyExec = (
      document as unknown as { execCommand?: (commandId: string) => boolean }
    ).execCommand;
    const copied = legacyExec ? legacyExec.call(document, "copy") : false;
    temporary.remove();
    return copied;
  }

  async function copyShareLink(): Promise<void> {
    urlTrackingEnabled = true;
    updateUrlFromState();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
      } else if (!copyWithLegacyCommand()) {
        throw new Error("copy command failed");
      }
      showToast("已复制地图分享链接");
    } catch {
      if (copyWithLegacyCommand()) {
        showToast("已复制地图分享链接");
      } else {
        showToast("复制失败，请手动复制地址栏链接");
      }
    }
  }

  async function toggleFullscreen(): Promise<void> {
    if (document.fullscreenElement === root) {
      try {
        await document.exitFullscreen();
      } catch {
        showToast("当前环境无法退出全屏");
      }
      return;
    }
    if (typeof root.requestFullscreen !== "function") {
      showToast("当前浏览器不支持全屏查看");
      return;
    }
    try {
      await root.requestFullscreen();
    } catch {
      showToast("当前环境无法进入全屏");
    }
  }

  function setupMarkers(cities = dataset.cities) {
    if (!map || !maplibre) return;
    markers?.destroy();
    markers = new CityMarkerLayer({
      maplibre,
      map,
      cities,
      originCode: dataset.origin.code,
      onSelectCity: (code) => {
        urlTrackingEnabled = true;
        hideTooltip();
        if (journey.length) flyToCity(citiesByCode.get(code)!);
        else selectCity(code, { fly: true, source: "user" });
      }
    });
  }

  function renderView() {
    root.dataset.activeView = view;
    for (const button of root.querySelectorAll<HTMLElement>("[data-dimension]")) {
      button.setAttribute("aria-pressed", String(button.dataset.dimension === view));
    }
    const template = root.querySelector<HTMLTemplateElement>('[data-view="' + view + '"]');
    if (template) {
      root.querySelector("[data-summary]")?.replaceChildren(template.content.querySelector(".cm-summary")!.cloneNode(true));
      root.querySelector("[data-rankings]")?.replaceChildren(template.content.querySelector(".cm-insights")!.cloneNode(true));
    }
  }

  function changeView(next: Dimension) {
    if (!mapReady || !map || (next === view && !journey.length)) return;
    journey = [];
    view = next;
    dataset = filterDataset(allData, view);
    citiesByCode = new Map(dataset.cities.map(city => [city.code, city]));
    provincePeopleCounts = new Map(dataset.stats.provinceRanking.map(p => [p.code, p.peopleCount]));
    for (const code of provinceHasClassmates) setProvinceFeatureState(code, { hasClassmates: false });
    provinceHasClassmates = new Set(provincePeopleCounts.keys());
    renderView();
    searchController?.close();
    searchController?.destroy();
    const input = searchRoot?.querySelector<HTMLInputElement>("input");
    if (input) input.value = "";
    const clear = searchRoot?.querySelector<HTMLElement>("[data-map-search-clear]");
    if (clear) clear.hidden = true;
    searchRoot?.querySelector("[data-map-search-status]")?.replaceChildren();
    applyHoverProvince(null);
    hideTooltip();
    setupSearch();
    setupMarkers();
    resetToNational({ animate: false });
    applyProvinceBaseStates();
    updateTrailData();
    announce(dimensions[view] + "，" + dataset.stats.publicPeopleCount + " 位同学，" + dataset.stats.experienceCount + " 段经历");
  }

  function handleRootClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const slug = target.closest<HTMLElement>("[data-journey]")?.dataset.journey;
    if (slug) return showJourney(slug);
    const stepCode = target.closest<HTMLElement>("[data-step-city]")?.dataset.stepCity;
    if (stepCode && citiesByCode.has(stepCode)) {
      markers?.setSelectedCity(stepCode);
      return flyToCity(citiesByCode.get(stepCode)!);
    }
    const nextView = target.closest<HTMLElement>("[data-dimension]")?.dataset.dimension;
    if (nextView && Object.hasOwn(dimensions, nextView)) {
      changeView(nextView as Dimension);
      return;
    }
    const themeButton = target.closest<HTMLElement>("[data-map-theme-option]");
    if (themeButton && root.contains(themeButton)) {
      const next = themeButton.dataset.mapThemeOption as ThemeId | undefined;
      if (next) applyTheme(next);
      return;
    }
    const actionButton = target.closest<HTMLElement>("[data-map-action]");
    if (!actionButton || !root.contains(actionButton)) return;
    const action = actionButton.dataset.mapAction;
    if (action === "zoom-in") {
      urlTrackingEnabled = true;
      map?.zoomIn({ duration: prefersReducedMotion() ? 0 : 240 });
    } else if (action === "zoom-out") {
      urlTrackingEnabled = true;
      map?.zoomOut({ duration: prefersReducedMotion() ? 0 : 240 });
    } else if (action === "reset") {
      resetToNational();
    } else if (action === "clear-selection") {
      resetToNational();
    } else if (action === "toggle-trails") {
      setTrailsVisible(!trailsVisible);
    } else if (action === "share") {
      void copyShareLink();
    } else if (action === "fullscreen") {
      void toggleFullscreen();
    } else if (action === "retry") {
      window.location.reload();
    }
  }

  function handleDocumentClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const jump = target.closest<HTMLElement>("[data-map-jump-city], [data-map-jump-province]");
    if (!jump) return;
    const cityCode = jump.dataset.mapJumpCity;
    const provinceCode = jump.dataset.mapJumpProvince;
    if (!mapReady || !map) return;
    event.preventDefault();
    if (cityCode) {
      selectCity(cityCode, { fly: true, source: "stats" });
    } else if (provinceCode) {
      selectProvince(provinceCode, { fly: true, source: "stats" });
    }
  }

  function markUrlTracking(): void {
    urlTrackingEnabled = true;
  }

  function handleFullscreenChange(): void {
    updateFullscreenButton();
    window.setTimeout(() => map?.resize(), 60);
  }

  function handleVisibilityChange(): void {
    syncTrailAnimation();
  }

  function handleReducedMotionChange(): void {
    syncTrailAnimation();
  }

  function updateTooltip(event: MapLayerMouseEvent): void {
    if (!tooltipElement || !map) return;
    const feature = event.features?.[0];
    if (!feature) {
      tooltipElement.hidden = true;
      return;
    }
    const properties = (feature.properties ?? {}) as ProvinceFeatureProperties;
    const code = String(properties.code ?? feature.id ?? "");
    const name = String(properties.name ?? getProvinceName(code));
    const count = provincePeopleCounts.get(code) ?? 0;
    tooltipElement.textContent = count > 0 ? `${name} · ${count} 位同学` : name;
    tooltipElement.style.left = `${event.point.x}px`;
    tooltipElement.style.top = `${event.point.y}px`;
    tooltipElement.hidden = false;
  }

  function bindMapInteractions(): void {
    if (!map) return;

    map.on("mousemove", "province-fill", (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const code = String(
        ((feature.properties ?? {}) as ProvinceFeatureProperties).code ?? feature.id ?? ""
      );
      if (!code) return;
      applyHoverProvince(code);
      map!.getCanvas().style.cursor = "pointer";
      updateTooltip(event);
    });

    map.on("mouseleave", "province-fill", () => {
      applyHoverProvince(null);
      if (map) map.getCanvas().style.cursor = "";
      if (tooltipElement) tooltipElement.hidden = true;
    });

    map.on("click", "province-fill", (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const code = String(
        ((feature.properties ?? {}) as ProvinceFeatureProperties).code ?? feature.id ?? ""
      );
      if (!code) return;
      if (tooltipElement) tooltipElement.hidden = true;
      selectProvince(code, { fly: true, source: "user" });
    });

    map.on("click", (event) => {
      if (!map) return;
      const provinceHits = map.queryRenderedFeatures(event.point, { layers: ["province-fill"] });
      if (provinceHits.length > 0) return;
      if (selection) clearSelectionWithoutMoving();
    });

    map.on("movestart", () => {
      hideTooltip();
    });

    map.on("moveend", () => {
      if (destroyed) return;
      if (urlTrackingEnabled) updateUrlFromState();
      loadVisiblePrefectures();
    });

    map.on("zoomend", () => {
      if (destroyed) return;
      markers?.refresh();
      loadVisiblePrefectures();
    });

    map.on("error", (event) => {
      if (!mapReady) return;
      const message = event.error instanceof Error ? event.error.message : String(event.error ?? "");
      if (message && !message.includes("AJAXError")) {
        console.warn("[class-map] 地图资源提示：", message);
      }
    });

    const canvas = map.getCanvas();
    canvas.addEventListener("pointerdown", markUrlTracking);
    canvas.addEventListener("wheel", markUrlTracking, { passive: true });
    canvas.addEventListener("touchstart", markUrlTracking, { passive: true });
    canvas.addEventListener("keydown", markUrlTracking);
  }

  function setupInitialState(): void {
    if (!map) return;
    applyProvinceBaseStates();
    updateTrailData();
    setTrailsLayerVisibility();
    stampTrailDash();

    if (initialCity) {
      selectCity(initialCity.code, {
        fly: false,
        preserveView: true,
        source: "url",
        silent: true
      });
      if (!hasExplicitView && urlState.zoom === undefined) {
        // 初始相机已由城市中心决定，无需再次飞行。
      }
      loadVisiblePrefectures();
    } else if (initialProvince) {
      selectProvince(initialProvince.code, {
        fly: false,
        preserveView: true,
        source: "url",
        silent: true
      });
      if (!hasExplicitView && urlState.zoom === undefined) {
        fitProvince(initialProvince, 0);
      }
      loadVisiblePrefectures();
    } else {
      markers?.setSelectedCity(dataset.cities[0]?.code ?? null);
      applyDefaultPanel();
      updateHighlightedTrail();
      if (!hasExplicitView && urlState.zoom === undefined) {
        map.fitBounds(MAP_LIMITS.chinaBounds, {
          padding: window.matchMedia("(max-width: 900px)").matches ? 12 : 24,
          duration: 0
        });
      }
    }

    if (panel && !initialCity && !initialProvince) {
      const topCity = dataset.cities[0];
      if (topCity) {
        // 默认展示人数最多（并列时按名称排序）的城市，标记与面板保持同步。
        markers?.setSelectedCity(topCity.code);
      }
    }

    urlTrackingTimer = window.setTimeout(() => {
      urlTrackingEnabled = true;
    }, 320);
  }

  function setupSearch(): void {
    if (!searchRoot) return;
    searchController = initMapSearch({
      root: searchRoot,
      index: buildSearchIndex(dataset, provinceIndex),
      onSelect: (result: SearchResult) => {
        urlTrackingEnabled = true;
        if (result.kind === "person" && result.cityCode) {
          selectCity(result.cityCode, {
            fly: true,
            source: "search",
            highlightSlug: result.personSlug ?? null
          });
        } else if (result.kind === "city" && result.cityCode) {
          selectCity(result.cityCode, { fly: true, source: "search" });
        } else if (result.kind === "province" && result.provinceCode) {
          selectProvince(result.provinceCode, { fly: true, source: "search" });
        }
      }
    });
  }

  function showFatalError(message: string): void {
    root.classList.remove("is-loading", "is-ready");
    root.classList.add("is-error");
    root.dataset.mapState = "error";
    view = "all";
    renderView();
    if (loadingElement) loadingElement.hidden = true;
    if (errorElement) {
      errorElement.hidden = false;
      if (errorMessageElement) errorMessageElement.textContent = message;
    }
    if (fallbackElement) fallbackElement.hidden = false;
    if (panelRoot) panelRoot.classList.remove("is-loading");
  }

  function cleanup(): void {
    if (destroyed) return;
    destroyed = true;
    boundaryRequests.abort();
    if (prefectureFrame !== null) window.cancelAnimationFrame(prefectureFrame);
    window.clearTimeout(toastTimer);
    window.clearTimeout(urlTrackingTimer);
    stopTrailAnimation();
    searchController?.destroy();
    searchController = null;
    root.removeEventListener("click", handleRootClick);
    document.removeEventListener("click", handleDocumentClick);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    reduceMotionQuery?.removeEventListener("change", handleReducedMotionChange);
    resizeObserver?.disconnect();
    resizeObserver = null;
    markers?.destroy();
    markers = null;
    if (map) {
      const canvas = map.getCanvas();
      canvas.removeEventListener("pointerdown", markUrlTracking);
      canvas.removeEventListener("wheel", markUrlTracking);
      canvas.removeEventListener("touchstart", markUrlTracking);
      canvas.removeEventListener("keydown", markUrlTracking);
      map.remove();
      map = null;
    }
  }

  renderView();
  applyPalette();
  updateFullscreenButton();
  root.addEventListener("click", handleRootClick);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduceMotionQuery.addEventListener("change", handleReducedMotionChange);

  if (!mapCanvas) {
    showFatalError("地图容器未准备好，已显示城市名单备用视图。");
    return { destroy: cleanup };
  }

  if (!supportsWebGL()) {
    showFatalError("当前浏览器或设备不支持 WebGL，已切换为城市名单备用视图。");
    return { destroy: cleanup };
  }

  root.classList.add("is-loading");
  root.dataset.mapState = "loading";
  if (loadingElement) loadingElement.hidden = false;

  let imported: MapLibreModule;
  try {
    const loaded = await import("maplibre-gl");
    const candidate = (loaded as unknown as { default?: MapLibreModule }).default;
    imported = candidate?.Map ? candidate : (loaded as unknown as MapLibreModule);
    maplibre = imported;
    // MapLibre v6 将 Worker 作为独立脚本分发；显式指向构建后的 Worker 资源，避免默认相对路径 404。
    if (typeof imported.setWorkerUrl === "function") {
      imported.setWorkerUrl(maplibreWorkerUrl);
    }
  } catch (error) {
    console.error("[class-map] MapLibre GL JS 加载失败", error);
    showFatalError("地图引擎加载失败，已显示城市名单备用视图。请检查网络后重试。");
    return { destroy: cleanup };
  }

  if (runtimeExternal.pmtilesUrl) {
    try {
      const pmtilesModule = await import("pmtiles");
      const Protocol =
        (pmtilesModule as unknown as { Protocol?: new () => { tile: typeof fetch } }).Protocol ??
        (pmtilesModule as unknown as { default?: { Protocol?: new () => { tile: typeof fetch } } }).default
          ?.Protocol;
      if (Protocol) {
        const protocol = new Protocol();
        maplibre.addProtocol("pmtiles", protocol.tile as never);
      } else {
        throw new Error("PMTiles Protocol 不可用");
      }
    } catch (error) {
      console.warn("[class-map] PMTiles 协议初始化失败，已忽略详细底图配置。", error);
      runtimeExternal.pmtilesUrl = undefined;
      runtimeExternal.pmtilesSourceLayers = undefined;
    }
  }

  let initialCenter: [number, number] = [104.4, 35.6];
  let initialZoom: number = MAP_LIMITS.nationalZoom;
  if (hasExplicitView) {
    initialCenter = [urlState.longitude!, urlState.latitude!];
    initialZoom = urlState.zoom ?? MAP_LIMITS.nationalZoom;
  } else if (initialCity) {
    initialCenter = initialCity.coordinates;
    initialZoom = urlState.zoom ?? MAP_LIMITS.cityFocusZoom;
  } else if (initialProvince) {
    const [minLng, minLat, maxLng, maxLat] = initialProvince.bbox;
    initialCenter = [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
    initialZoom = urlState.zoom ?? 4.9;
  } else if (urlState.zoom !== undefined) {
    initialZoom = urlState.zoom;
  }

  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const reduceMotion = prefersReducedMotion();
  // PMTiles 协议初始化失败时会在上方回退为基础底图，此时 maxZoom 也应同步收回 8.2。
  const effectiveMaxZoom = getMapMaxZoom(runtimeExternal);
  initialZoom = clamp(initialZoom, MAP_LIMITS.minZoom, effectiveMaxZoom);

  try {
    map = new maplibre.Map({
      container: mapCanvas,
      style: buildMapStyle(themeId, runtimeExternal, manifest),
      center: initialCenter,
      zoom: initialZoom,
      minZoom: MAP_LIMITS.minZoom,
      maxZoom: effectiveMaxZoom,
      maxBounds: MAP_LIMITS.maxBounds,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
      fadeDuration: reduceMotion ? 0 : 220,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      cooperativeGestures: coarsePointer,
      localIdeographFontFamily:
        "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC', sans-serif",
      locale: {
        "CooperativeGesturesHandler.WindowsHelpText": "按住 Ctrl 并滚动以缩放地图",
        "CooperativeGesturesHandler.MacHelpText": "按住 ⌘ 并滚动以缩放地图",
        "CooperativeGesturesHandler.MobileHelpText": "双指拖动地图 · 双指捏合缩放",
        "NavigationControl.ZoomIn": "放大",
        "NavigationControl.ZoomOut": "缩小"
      }
    });

    map.addControl(
      new maplibre.AttributionControl({
        compact: true,
        customAttribution: `${manifest.source} · 仅作班级纪念示意，非官方标准地图`
      }),
      "bottom-right"
    );

    const mapCanvasElement = map.getCanvas();
    mapCanvasElement.setAttribute("aria-label", "中国地图交互画布：方向键平移，加号和减号缩放");
    if (document.getElementById("class-map-keyboard-help")) {
      mapCanvasElement.setAttribute("aria-describedby", "class-map-keyboard-help");
    }

    resizeObserver = new ResizeObserver(() => {
      map?.resize();
    });
    resizeObserver.observe(mapCanvas);

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error("地图加载超时"));
      }, 15000);
      map!.once("load", () => {
        window.clearTimeout(timeout);
        resolve();
      });
      map!.once("error", (event) => {
        if (!mapReady && event.error instanceof Error) {
          console.warn("[class-map] 初始化阶段资源提示：", event.error.message);
        }
      });
    });

    if (destroyed || !map) return { destroy: cleanup };

    mapReady = true;
    root.classList.remove("is-loading", "is-error");
    root.classList.add("is-ready");
    root.dataset.mapState = "ready";
    if (loadingElement) loadingElement.hidden = true;
    if (errorElement) errorElement.hidden = true;
    if (fallbackElement) fallbackElement.hidden = true;

    setupMarkers();
    setupSearch();
    setupInitialState();
    bindMapInteractions();
    const slug = new URLSearchParams(window.location.search).get("person");
    if (slug) showJourney(slug, hasExplicitView);
    map.resize();

    window.setTimeout(() => {
      if (!destroyed) loadVisiblePrefectures();
    }, 120);
  } catch (error) {
    console.error("[class-map] 地图初始化失败", error);
    cleanup();
    destroyed = false;
    // cleanup 会销毁监听；为失败态重新挂载重试与主题/链接按钮不必要，
    // 但错误面板中的“重新加载”使用普通按钮点击，因此这里保留简单刷新提示。
    showFatalError(
      error instanceof Error && error.message === "地图加载超时"
        ? "地图加载超时，已显示城市名单备用视图。请检查网络后刷新重试。"
        : "地图加载失败，已显示城市名单备用视图。请刷新页面或更换浏览器重试。"
    );
    const retryButton = errorElement?.querySelector<HTMLButtonElement>("[data-map-action='retry']");
    retryButton?.addEventListener("click", () => window.location.reload(), { once: true });
    return { destroy: () => undefined };
  }

  return { destroy: cleanup };
}

export function getMapCityByCode(dataset: MapDataset, code: string): MapCity | undefined {
  return dataset.cities.find((city) => city.code === code);
}

export { clusterCities, getCityBounds };
