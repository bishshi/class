const CACHE_PREFIX = "class-612-pwa";
const CACHE_VERSION = "dev"; // __CACHE_VERSION__
const PRECACHE_CACHE = `${CACHE_PREFIX}-precache-${CACHE_VERSION}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  /* __PRECACHE_URLS_START__ */
  "/",
  "/offline/",
  "/manifest.webmanifest",
  "/icons/pwa-192.png",
  "/icons/pwa-512.png",
  "/icons/apple-touch-icon.png"
  /* __PRECACHE_URLS_END__ */
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PRECACHE_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter(
              (cacheName) =>
                cacheName.startsWith(`${CACHE_PREFIX}-`) &&
                cacheName !== PRECACHE_CACHE &&
                cacheName !== RUNTIME_CACHE
            )
            .map((cacheName) => caches.delete(cacheName))
        )
      )
      .then(() => self.clients.claim())
  );
});

const MAX_RUNTIME_ENTRIES = 80;

// 运行时缓存按插入顺序淘汰最早条目，避免长期使用后无限增长。
const putInCache = async (cacheName, request, response) => {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (cacheName !== RUNTIME_CACHE) return;
  const keys = await cache.keys();
  if (keys.length > MAX_RUNTIME_ENTRIES) {
    const excess = keys.slice(0, keys.length - MAX_RUNTIME_ENTRIES);
    await Promise.all(excess.map((key) => cache.delete(key)));
  }
};

const matchCached = async (request, options) => {
  try {
    return await caches.match(request, options);
  } catch {
    return undefined;
  }
};

const cacheSuccessfulResponse = (request, response, event) => {
  if (!response.ok || response.type !== "basic" || response.status === 206) return response;
  // 在页面开始读取响应体前复制，写入和淘汰在后台完成。
  event.waitUntil(putInCache(RUNTIME_CACHE, request, response.clone()).catch(() => {
    // 存储不可用时仍然返回网络响应。
  }));
  return response;
};

const networkFirstNavigation = async (request, event) => {
  try {
    const response = await fetch(request);
    return cacheSuccessfulResponse(request, response, event);
  } catch {
    return (
      (await matchCached(request, { ignoreSearch: true })) ??
      (await matchCached("/offline/")) ??
      (await matchCached("/")) ?? Response.error()
    );
  }
};

const cacheFirst = async (request, event) => {
  // 预缓存用 URL 写入，而模块请求可能带 Origin。服务器返回 Vary: Origin 时，
  // 仅对清单内的同源构建资源按写入时的完整 URL 查找，保留查询参数。
  const url = new URL(request.url);
  if (url.pathname.startsWith("/_astro/") && PRECACHE_URLS.includes(url.pathname + url.search)) {
    const precached = await matchCached(request.url, { cacheName: PRECACHE_CACHE });
    if (precached) return precached;
  }
  const cachedResponse = await matchCached(request);

  if (cachedResponse) {
    return cachedResponse;
  }

  const response = await fetch(request);
  return cacheSuccessfulResponse(request, response, event);
};

const staleWhileRevalidate = async (request, event) => {
  const cachedResponse = await matchCached(request);
  const networkPromise = fetch(request)
    .then((response) => cacheSuccessfulResponse(request, response, event))
    .catch(() => cachedResponse ?? Response.error());

  if (cachedResponse) {
    event.waitUntil(networkPromise);
    return cachedResponse;
  }

  return networkPromise;
};

// 地图边界等 GeoJSON 使用带版本号的 URL：优先取网络最新版，失败时回退到已访问缓存。
// 不预缓存任何地图数据；PMTiles 大文件不进入 SW 缓存（Range 请求直接绕过）。
const networkFirstMap = async (request, event) => {
  try {
    const response = await fetch(request);
    return cacheSuccessfulResponse(request, response, event);
  } catch (error) {
    const cachedResponse = await matchCached(request);
    if (cachedResponse) return cachedResponse;
    throw error;
  }
};

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET" || request.headers.has("range")) {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/maps/")) {
    if (!url.pathname.endsWith(".pmtiles") && !url.pathname.endsWith(".pmtiles.json")) {
      event.respondWith(networkFirstMap(request, event));
    }
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request, event));
    return;
  }

  if (request.destination === "image" || url.pathname === "/api/random-memory.json") {
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }

  if (
    ["style", "script", "font"].includes(request.destination) ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(cacheFirst(request, event));
  }
});
