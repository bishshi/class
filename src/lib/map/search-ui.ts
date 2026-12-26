import type { SearchIndexItem, SearchResult } from "./search";
import { searchMap } from "./search";

export interface MapSearchOptions {
  root: HTMLElement;
  index: SearchIndexItem[];
  onSelect: (result: SearchResult) => void;
}

export interface MapSearchController {
  destroy: () => void;
  close: () => void;
  clear: () => void;
}

const KIND_LABELS: Record<SearchResult["kind"], string> = {
  person: "同学",
  city: "城市",
  province: "省份"
};

export function initMapSearch(options: MapSearchOptions): MapSearchController {
  const input = options.root.querySelector<HTMLInputElement>("[data-map-search-input]");
  const resultsList = options.root.querySelector<HTMLElement>("[data-map-search-results]");
  const status = options.root.querySelector<HTMLElement>("[data-map-search-status]");
  const clearButton = options.root.querySelector<HTMLButtonElement>("[data-map-search-clear]");

  if (!input || !resultsList) {
    return { destroy: () => undefined, close: () => undefined, clear: () => undefined };
  }

  let currentResults: SearchResult[] = [];
  let activeIndex = -1;
  let composing = false;
  let debounceTimer: number | undefined;
  let destroyed = false;

  const resultIdPrefix = input.id || "cm-search";

  const setStatus = (message: string) => {
    if (status) status.textContent = message;
  };

  const close = () => {
    resultsList.hidden = true;
    resultsList.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    currentResults = [];
    activeIndex = -1;
  };

  const syncActiveOption = () => {
    const items = Array.from(resultsList.querySelectorAll<HTMLElement>("[role='option']"));
    items.forEach((item, index) => {
      const active = index === activeIndex;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
      if (active) {
        input.setAttribute("aria-activedescendant", item.id);
        item.scrollIntoView({ block: "nearest" });
      }
    });
    if (activeIndex < 0) input.removeAttribute("aria-activedescendant");
  };

  const selectResult = (result: SearchResult) => {
    close();
    input.value = "";
    if (clearButton) clearButton.hidden = true;
    options.onSelect(result);
  };

  const renderResults = (query: string) => {
    if (destroyed) return;
    if (!query.trim()) {
      close();
      setStatus("");
      return;
    }

    currentResults = searchMap(options.index, query);
    activeIndex = -1;
    resultsList.replaceChildren();

    if (currentResults.length === 0) {
      const empty = document.createElement("li");
      empty.className = "cm-search-empty";
      empty.textContent = "没有找到匹配的公开资料";
      resultsList.append(empty);
      resultsList.hidden = false;
      input.setAttribute("aria-expanded", "true");
      input.removeAttribute("aria-activedescendant");
      setStatus("没有找到匹配的公开资料");
      return;
    }

    currentResults.forEach((result, index) => {
      const item = document.createElement("li");
      item.id = `${resultIdPrefix}-result-${index}`;
      item.className = "cm-search-result";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.dataset.kind = result.kind;

      const badge = document.createElement("span");
      badge.className = "cm-search-result-kind";
      badge.textContent = KIND_LABELS[result.kind];

      const text = document.createElement("span");
      text.className = "cm-search-result-text";
      const title = document.createElement("strong");
      title.textContent = result.title;
      const subtitle = document.createElement("small");
      subtitle.textContent = result.subtitle;
      text.append(title, subtitle);

      const arrow = document.createElement("span");
      arrow.className = "cm-search-result-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";

      item.append(badge, text, arrow);
      item.addEventListener("mousedown", (event) => event.preventDefault());
      item.addEventListener("click", () => selectResult(result));
      resultsList.append(item);
    });

    resultsList.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setStatus(`找到 ${currentResults.length} 条公开结果`);
  };

  const scheduleSearch = () => {
    if (clearButton) clearButton.hidden = input.value.length === 0;
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => renderResults(input.value), 60);
  };

  const onInput = () => {
    if (composing) return;
    scheduleSearch();
  };

  const onCompositionStart = () => {
    composing = true;
  };

  const onCompositionEnd = () => {
    composing = false;
    scheduleSearch();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // 输入法组合输入期间的 Enter/方向键等用于确认候选词，不应触发搜索导航或选择。
    // 部分浏览器在组合输入确认阶段仅通过旧版 keyCode=229 标记，使用 Reflect 读取以避免弃用告警。
    const legacyKeyCode = Reflect.get(event, "keyCode") as number | undefined;
    if (composing || event.isComposing || legacyKeyCode === 229) return;

    if (event.key === "ArrowDown") {
      if (resultsList.hidden && input.value.trim()) {
        renderResults(input.value);
      }
      if (currentResults.length === 0) return;
      event.preventDefault();
      activeIndex = (activeIndex + 1) % currentResults.length;
      syncActiveOption();
      return;
    }

    if (event.key === "ArrowUp") {
      if (currentResults.length === 0) return;
      event.preventDefault();
      activeIndex = activeIndex <= 0 ? currentResults.length - 1 : activeIndex - 1;
      syncActiveOption();
      return;
    }

    if (event.key === "Enter") {
      if (resultsList.hidden || currentResults.length === 0) return;
      event.preventDefault();
      const target = currentResults[activeIndex >= 0 ? activeIndex : 0];
      if (target) selectResult(target);
      return;
    }

    if (event.key === "Escape") {
      if (!resultsList.hidden) {
        event.preventDefault();
        close();
      } else if (input.value) {
        event.preventDefault();
        input.value = "";
        if (clearButton) clearButton.hidden = true;
        setStatus("");
      }
      return;
    }

    if (event.key === "Tab") {
      close();
    }
  };

  const onClear = () => {
    input.value = "";
    if (clearButton) clearButton.hidden = true;
    close();
    setStatus("");
    input.focus();
  };

  const onDocumentPointerDown = (event: PointerEvent) => {
    if (event.target instanceof Node && !options.root.contains(event.target)) {
      close();
    }
  };

  const onFocus = () => {
    if (input.value.trim() && resultsList.hidden) {
      renderResults(input.value);
    }
  };

  input.addEventListener("input", onInput);
  input.addEventListener("compositionstart", onCompositionStart);
  input.addEventListener("compositionend", onCompositionEnd);
  input.addEventListener("keydown", onKeyDown);
  input.addEventListener("focus", onFocus);
  clearButton?.addEventListener("click", onClear);
  document.addEventListener("pointerdown", onDocumentPointerDown);

  return {
    destroy: () => {
      destroyed = true;
      window.clearTimeout(debounceTimer);
      input.removeEventListener("input", onInput);
      input.removeEventListener("compositionstart", onCompositionStart);
      input.removeEventListener("compositionend", onCompositionEnd);
      input.removeEventListener("keydown", onKeyDown);
      input.removeEventListener("focus", onFocus);
      clearButton?.removeEventListener("click", onClear);
      document.removeEventListener("pointerdown", onDocumentPointerDown);
    },
    close,
    clear: onClear
  };
}
