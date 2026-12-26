import { countPeople, dimensions, period, type Journey } from "./journeys";
import type { MapCity } from "./types";

export interface PanelElements {
  root: HTMLElement;
  eyebrow: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
  content: HTMLElement;
  clearButton: HTMLButtonElement | null;
}

export function getPanelElements(root: HTMLElement): PanelElements {
  const find = (selector: string) => root.querySelector<HTMLElement>(selector);
  const eyebrow = find("[data-city-eyebrow]");
  const title = find("[data-city-title]");
  const subtitle = find("[data-city-subtitle]");
  const content = find("[data-city-people]");
  if (!eyebrow || !title || !subtitle || !content) {
    throw new Error("[class-map] 城市信息面板缺少必要的 DOM 节点。");
  }
  return {
    root,
    eyebrow,
    title,
    subtitle,
    content,
    clearButton: root.querySelector<HTMLButtonElement>("[data-map-action='clear-selection']")
  };
}

function createArrow(className = "cm-person-arrow"): HTMLSpanElement {
  const arrow = document.createElement("span");
  arrow.className = className;
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";
  return arrow;
}

function renderPersonList(city: MapCity, highlightSlug?: string | null): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const person of city.people) {
    const link = document.createElement("a");
    link.className = "cm-person";
    link.href = `/people/${encodeURIComponent(person.slug)}/`;
    link.dataset.personSlug = person.slug;
    if (highlightSlug && person.slug === highlightSlug) {
      link.classList.add("is-highlighted");
    }

    const avatar = document.createElement("span");
    avatar.className = "cm-person-avatar";
    if (person.photo) {
      avatar.style.setProperty("--avatar-image", `url(${JSON.stringify(person.photo)})`);
    }
    avatar.textContent = person.initial;

    const text = document.createElement("span");
    text.className = "cm-person-text";
    const name = document.createElement("strong");
    name.textContent = person.name;
    const direction = document.createElement("small");
    direction.textContent = person.direction;
    const stages = document.createElement("small");
    stages.textContent = person.locations.map(item =>
      [dimensions[item.type], item.organization].filter(Boolean).join(" · ")).join(" / ");
    text.append(name, stages, direction);

    link.append(avatar, text, createArrow());
    const journey = document.createElement("button");
    journey.type = "button";
    journey.className = "cm-journey-open";
    journey.dataset.journey = person.slug;
    journey.textContent = "查看成长足迹 →";
    journey.setAttribute("aria-label", "查看" + person.name + "的成长足迹");
    fragment.append(link, journey);
  }
  return fragment;
}

function setPanelContent(
  elements: PanelElements,
  options: {
    eyebrow: string;
    title: string;
    subtitle: string;
    showClear: boolean;
  }
): void {
  elements.eyebrow.textContent = options.eyebrow;
  elements.title.textContent = options.title;
  elements.subtitle.textContent = options.subtitle;
  if (elements.clearButton) {
    elements.clearButton.hidden = !options.showClear;
  }
}

function animateContentSwap(elements: PanelElements, update: () => void): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) {
    update();
    return;
  }
  elements.content.classList.remove("is-swapping");
  update();
  void elements.content.offsetWidth;
  elements.content.classList.add("is-swapping");
}

export function renderCityPanel(
  elements: PanelElements,
  city: MapCity,
  options: { showClear?: boolean; highlightSlug?: string | null } = {}
): void {
  const counts = new Map<keyof typeof dimensions, number>();
  for (const person of city.people) {
    for (const type of new Set(person.locations.map(item => item.type))) {
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
  }
  const breakdown = [...counts].map(([type, count]) =>
    dimensions[type] + " " + count + " 人");
  setPanelContent(elements, {
    eyebrow: "City",
    title: city.name,
    subtitle: [city.province, city.peopleCount + " 位同学", ...breakdown].join(" · "),
    showClear: Boolean(options.showClear)
  });
  animateContentSwap(elements, () => {
    elements.content.replaceChildren(renderPersonList(city, options.highlightSlug));
  });
  const highlighted = elements.content.querySelector<HTMLElement>(".is-highlighted");
  if (highlighted) {
    highlighted.scrollIntoView({ block: "nearest" });
  }
}

export function renderProvincePanel(
  elements: PanelElements,
  province: { code: string; name: string },
  cities: MapCity[],
  options: { showClear?: boolean; highlightSlug?: string | null } = {}
): void {
  const peopleCount = countPeople(cities);
  setPanelContent(elements, {
    eyebrow: "Province",
    title: province.name,
    subtitle: cities.length > 0 ? `${cities.length} 座城市 · ${peopleCount} 位同学` : "这里还没有公开的足迹",
    showClear: Boolean(options.showClear)
  });

  animateContentSwap(elements, () => {
    if (cities.length === 0) {
      const empty = document.createElement("p");
      empty.className = "cm-panel-empty";
      empty.textContent = "这个省级地区暂时还没有同学授权公开城市。";
      elements.content.replaceChildren(empty);
      return;
    }

    const list = document.createElement("div");
    list.className = "map-province-city-list";
    for (const city of cities) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "map-province-city";
      button.dataset.mapJumpCity = city.code;

      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = city.name;
      const detail = document.createElement("small");
      detail.textContent = `${city.peopleCount} 位同学 · ${city.people.map((person) => person.name).join("、")}`;
      text.append(name, detail);

      const count = document.createElement("span");
      count.className = "map-province-city-count";
      count.textContent = String(city.peopleCount);
      count.setAttribute("aria-hidden", "true");

      button.append(text, count, createArrow("map-person-arrow"));
      if (options.highlightSlug && city.people.some((person) => person.slug === options.highlightSlug)) {
        button.classList.add("is-highlighted");
      }
      list.append(button);
    }
    elements.content.replaceChildren(list);
  });
}

export function renderEmptyPanel(elements: PanelElements): void {
  setPanelContent(elements, {
    eyebrow: "Our Footprints",
    title: "等待足迹点亮",
    subtitle: "还没有同学授权公开所在城市",
    showClear: false
  });
  animateContentSwap(elements, () => {
    const empty = document.createElement("p");
    empty.className = "cm-panel-empty";
    empty.textContent = "当有同学在资料中明确授权公开城市后，这里会出现城市与同学名单。";
    elements.content.replaceChildren(empty);
  });
}

export function renderJourney(elements: PanelElements, steps: Journey) {
  const { person } = steps[0];
  setPanelContent(elements, {
    eyebrow: "成长足迹", title: person.name, showClear: true,
    subtitle: new Set(steps.map(step => step.city.code)).size + " 座城市 · " + steps.length + " 段公开经历"
  });
  const list = document.createElement("ol");
  list.className = "cm-timeline";
  for (const { city, item } of steps) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stepCity = city.code;
    button.textContent = dimensions[item.type] + " · " + city.name;
    const detail = document.createElement("small");
    detail.textContent = [period(item), item.organization].filter(Boolean).join(" · ");
    row.append(button, detail);
    list.append(row);
  }
  const note = document.createElement("p");
  note.className = "cm-panel-subtitle";
  note.textContent = "仅连接时间顺序明确的公开城市，连线不代表实际行程。";
  const link = document.createElement("a");
  link.href = "/people/" + encodeURIComponent(person.slug) + "/";
  link.textContent = "查看个人主页 →";
  animateContentSwap(elements, () => elements.content.replaceChildren(list, note, link));
  elements.content.scrollTop = 0;
}
