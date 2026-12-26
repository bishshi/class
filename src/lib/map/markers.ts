import type * as MapLibre from "maplibre-gl";
import type { Marker as MapLibreMarker, Map as MapLibreMap } from "maplibre-gl";
import type { LngLatTuple, MapCity } from "./types";
import { clusterCities, getCityBounds } from "./clustering";
import { MAP_LIMITS, prefersReducedMotion } from "./interactions";

interface CityMarkerEntry {
  marker: MapLibreMarker;
  element: HTMLButtonElement;
  city: MapCity;
}

interface ClusterMarkerEntry {
  marker: MapLibreMarker;
  element: HTMLButtonElement;
  cityCodes: string[];
}

export interface CityMarkerLayerOptions {
  maplibre: typeof MapLibre;
  map: MapLibreMap;
  cities: MapCity[];
  originCode: string;
  onSelectCity: (code: string) => void;
}

export class CityMarkerLayer {
  private readonly maplibre: typeof MapLibre;
  private readonly map: MapLibreMap;
  private readonly cities: MapCity[];
  private readonly cityByCode: Map<string, MapCity>;
  private readonly originCode: string;
  private readonly onSelectCity: (code: string) => void;
  private readonly cityMarkers = new Map<string, CityMarkerEntry>();
  private readonly clusterMarkers = new Map<string, ClusterMarkerEntry>();
  private selectedCityCode: string | null = null;
  private destroyed = false;

  constructor(options: CityMarkerLayerOptions) {
    this.maplibre = options.maplibre;
    this.map = options.map;
    this.cities = options.cities;
    this.cityByCode = new Map(options.cities.map((city) => [city.code, city]));
    this.originCode = options.originCode;
    this.onSelectCity = options.onSelectCity;

    for (const city of this.cities) {
      this.cityMarkers.set(city.code, this.createCityMarker(city));
    }
    this.refresh();
  }

  private createCityMarker(city: MapCity): CityMarkerEntry {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "map-city-marker is-entering";
    element.dataset.cityCode = city.code;
    const categories = new Set(city.people.flatMap(person => person.locations.map(item => item.type)));
    if (categories.size === 1) element.dataset.category = [...categories][0];
    element.dataset.peopleCount = String(city.peopleCount);
    element.dataset.provinceCode = city.provinceCode;
    if (city.code === this.originCode) {
      element.dataset.origin = "true";
    }
    element.setAttribute(
      "aria-label",
      `${city.name}，${city.province}，${city.peopleCount} 位公开同学${city.code === this.originCode ? "，母校所在城市" : ""}`
    );
    element.setAttribute("aria-pressed", "false");

    const dot = document.createElement("span");
    dot.className = "map-city-marker-dot";
    const count = document.createElement("span");
    count.className = "map-city-marker-count";
    count.textContent = String(city.peopleCount);
    dot.append(count);

    const label = document.createElement("span");
    label.className = "map-city-marker-label";
    const name = document.createElement("strong");
    name.textContent = city.name;
    label.append(name);
    if (city.code === this.originCode) {
      const origin = document.createElement("em");
      origin.className = "map-city-marker-origin";
      origin.textContent = "母校";
      label.append(origin);
    }

    element.append(dot, label);

    const stop = (event: Event) => event.stopPropagation();
    element.addEventListener("pointerdown", stop);
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      this.onSelectCity(city.code);
    });

    const marker = new this.maplibre.Marker({ element, anchor: "center" })
      .setLngLat(city.coordinates)
      .addTo(this.map);

    window.setTimeout(() => element.classList.remove("is-entering"), 460);
    return { marker, element, city };
  }

  private createClusterMarker(id: string, cityCodes: string[], coordinates: LngLatTuple, peopleCount: number, count: number): ClusterMarkerEntry {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "map-cluster-marker is-entering";
    element.dataset.clusterId = id;
    element.dataset.cityCodes = cityCodes.join(",");
    element.dataset.peopleCount = String(peopleCount);

    const cityNames = cityCodes.map((code) => this.cityByCode.get(code)?.name ?? code);
    element.setAttribute(
      "aria-label",
      `聚合标记：${cityNames.join("、")}，共 ${count} 座城市，${peopleCount} 位公开同学。点击放大查看。`
    );
    element.title = `${cityNames.join("、")} · ${peopleCount} 位同学`;

    const dot = document.createElement("span");
    dot.className = "map-cluster-marker-dot";
    const number = document.createElement("span");
    number.className = "map-cluster-marker-count";
    number.textContent = String(peopleCount);
    dot.append(number);

    const label = document.createElement("span");
    label.className = "map-cluster-marker-label";
    label.textContent = `${count} 座城市`;

    element.append(dot, label);

    const stop = (event: Event) => event.stopPropagation();
    element.addEventListener("pointerdown", stop);
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      this.focusCluster(cityCodes);
    });

    const marker = new this.maplibre.Marker({ element, anchor: "center" })
      .setLngLat(coordinates)
      .addTo(this.map);

    window.setTimeout(() => element.classList.remove("is-entering"), 460);
    return { marker, element, cityCodes };
  }

  private focusCluster(cityCodes: string[]): void {
    const clusterCities = cityCodes
      .map((code) => this.cityByCode.get(code))
      .filter((city): city is MapCity => Boolean(city));
    if (clusterCities.length === 0) return;

    const bounds = getCityBounds(clusterCities);
    const currentZoom = this.map.getZoom();
    const duration = prefersReducedMotion() ? 0 : 760;
    this.map.fitBounds(bounds, {
      padding: 72,
      maxZoom: MAP_LIMITS.maxZoom,
      duration
    });

    // 若城市非常接近，fitBounds 可能不足以展开，额外推进一级缩放。
    window.setTimeout(() => {
      if (this.destroyed) return;
      const projected = clusterCities.map((city) => this.map.project(city.coordinates));
      const spread = Math.max(
        ...projected.map((point) =>
          Math.max(...projected.map((other) => Math.hypot(point.x - other.x, point.y - other.y)))
        )
      );
      if (spread < 30 && this.map.getZoom() < MAP_LIMITS.maxZoom) {
        this.map.easeTo({
          center: this.map.getCenter(),
          zoom: Math.min(MAP_LIMITS.maxZoom, Math.max(currentZoom + 1.2, this.map.getZoom() + 0.8)),
          duration: prefersReducedMotion() ? 0 : 520
        });
      }
    }, prefersReducedMotion() ? 0 : 820);
  }

  private createClusterCenter(cities: MapCity[]): { coordinates: LngLatTuple; x: number; y: number } {
    const points = cities.map((city) => this.map.project(city.coordinates));
    const x = points.reduce((total, point) => total + point.x, 0) / points.length;
    const y = points.reduce((total, point) => total + point.y, 0) / points.length;
    const lngLat = this.map.unproject([x, y]);
    return { coordinates: [lngLat.lng, lngLat.lat], x, y };
  }

  refresh(): void {
    if (this.destroyed) return;
    const zoom = this.map.getZoom();
    const clusters = clusterCities(this.cities, (coordinates) => this.map.project(coordinates), zoom);
    const activeClusterIds = new Set<string>();

    for (const cluster of clusters) {
      if (cluster.cities.length > 1) {
        activeClusterIds.add(cluster.id);
        const cityCodes = cluster.cities.map((city) => city.code).sort();
        const center = this.createClusterCenter(cluster.cities);
        let entry = this.clusterMarkers.get(cluster.id);
        if (!entry) {
          entry = this.createClusterMarker(
            cluster.id,
            cityCodes,
            center.coordinates,
            cluster.peopleCount,
            cluster.cities.length
          );
          this.clusterMarkers.set(cluster.id, entry);
        } else {
          entry.marker.setLngLat(center.coordinates);
          entry.element.dataset.peopleCount = String(cluster.peopleCount);
          const countElement = entry.element.querySelector<HTMLElement>(".map-cluster-marker-count");
          if (countElement) countElement.textContent = String(cluster.peopleCount);
        }
        const hasSelected = this.selectedCityCode
          ? cityCodes.includes(this.selectedCityCode)
          : false;
        entry.element.classList.toggle("is-selected", hasSelected);
      }
    }

    for (const [id, entry] of this.clusterMarkers) {
      if (activeClusterIds.has(id)) continue;
      entry.marker.remove();
      this.clusterMarkers.delete(id);
    }

    const clusteredCityCodes = new Set<string>();
    for (const cluster of clusters) {
      if (cluster.cities.length > 1) {
        for (const city of cluster.cities) clusteredCityCodes.add(city.code);
      }
    }

    for (const [code, entry] of this.cityMarkers) {
      const isVisible = !clusteredCityCodes.has(code);
      entry.element.classList.toggle("is-clustered", !isVisible);
      entry.element.tabIndex = isVisible ? 0 : -1;
      entry.element.setAttribute("aria-hidden", String(!isVisible));
    }

    this.updateSelectedState();
  }

  setSelectedCity(code: string | null): void {
    this.selectedCityCode = code;
    this.updateSelectedState();
  }

  private updateSelectedState(): void {
    for (const [code, entry] of this.cityMarkers) {
      const isSelected = code === this.selectedCityCode;
      entry.element.classList.toggle("is-active", isSelected);
      entry.element.setAttribute("aria-pressed", String(isSelected));
    }
    for (const entry of this.clusterMarkers.values()) {
      const hasSelected = this.selectedCityCode
        ? entry.cityCodes.includes(this.selectedCityCode)
        : false;
      entry.element.classList.toggle("is-selected", hasSelected);
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const entry of this.clusterMarkers.values()) {
      entry.marker.remove();
    }
    this.clusterMarkers.clear();
    for (const entry of this.cityMarkers.values()) {
      entry.marker.remove();
    }
    this.cityMarkers.clear();
  }
}
