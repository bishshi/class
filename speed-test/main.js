import { download } from "./download.js";
const nodes = [
    {
      id: "cloudflare",
      code: "CF",
      name: "Cloudflare Pages",
      origin: "https://ww3.2024612.xyz",
    },
    {
      id: "netlify",
      code: "NT",
      name: "Netlify",
      origin: "https://ww2.2024612.xyz",
    },
    {
      id: "vercel",
      code: "VC",
      name: "Vercel",
      origin: "https://ww1.2024612.xyz",
    },
  ],
  modes = {
    quick: {
      bytes: 1048576,
      label: "快速测试将下载约 3 MB 数据，不会上传文件。",
    },
    standard: {
      bytes: 4194304,
      label: "标准测试将下载约 12 MB 数据，不会上传文件。",
    },
  },
  CACHE_KEY = "2024612:best-route:v1",
  CACHE_TTL = 3 * 24 * 60 * 60 * 1000,
  $ = (s) => document.querySelector(s),
  cards = new Map(),
  els = {
    button: $("#start"),
    mode: $("#mode"),
    note: $("#note"),
    state: $("#state"),
    summary: $("#summary"),
    grid: $("#grid"),
    template: $("#card"),
  };
for (const n of nodes) {
  const c = els.template.content.firstElementChild.cloneNode(true);
  c.dataset.node = n.id;
  c.querySelector(".provider b").textContent = n.code;
  c.querySelector("h3").textContent = n.name;
  els.grid.append(c);
  cards.set(n.id, c);
}
els.mode.onchange = () => (els.note.textContent = modes[els.mode.value].label);
els.button.onclick = () => {
  clearCached();
  run();
};
boot();
async function run() {
  if (els.button.disabled) return;
  const mode = modes[els.mode.value],
    results = [];
  globalState("testing", "正在测量");
  els.button.disabled = els.mode.disabled = true;
  els.button.querySelector("span").textContent = "测速中…";
  els.summary.textContent =
    "先测量线路响应，再依次下载测试文件，避免线路之间抢占带宽。";
  reset();
  const latencies = await Promise.all(nodes.map(latency));
  latencies.forEach(showLatency);
  for (const n of nodes) {
    const l = latencies.find((x) => x.id === n.id);
    if (!l.available) {
      results.push({ ...l, speed: 0 });
      fail(n.id, l.error);
      continue;
    }
    try {
      route(n.id, "active");
      cardState(n.id, "running", "下载中");
      const speed = await download(n, mode.bytes, (p) => progress(n.id, p)),
        result = { ...l, speed };
      results.push(result);
      done(result);
      route(n.id, "done");
    } catch (e) {
      results.push({ ...l, speed: 0, error: friendly(e) });
      fail(n.id, friendly(e));
    }
  }
  finish(results);
}
async function latency(n) {
  const samples = [];
  let lastError;
  cardState(n.id, "running", "测延迟");
  route(n.id, "active");
  for (let i = 0; i < 5; i++) {
    const ctl = new AbortController(),
      timer = setTimeout(() => ctl.abort(), 6000),
      start = performance.now();
    try {
      const r = await fetch(`${n.origin}/probe.txt?t=${Date.now()}-${i}`, {
        cache: "no-store",
        mode: "cors",
        signal: ctl.signal,
      });
      if (!r.ok) throw Error(`HTTP ${r.status}`);
      const text = await r.text();
      if (!text.startsWith("2024612-speed-probe"))
        throw Error("测速探针内容不正确");
      samples.push(performance.now() - start);
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  if (!samples.length) {
    route(n.id, "error");
    return {
      id: n.id,
      name: n.name,
      available: false,
      success: 0,
      error: friendly(lastError),
    };
  }
  const sorted = [...samples].sort((a, b) => a - b),
    changes = samples.slice(1).map((v, i) => Math.abs(v - samples[i]));
  route(n.id, "done");
  return {
    id: n.id,
    name: n.name,
    available: true,
    latency: sorted[Math.floor(sorted.length / 2)],
    jitter: changes.length
      ? changes.reduce((a, b) => a + b, 0) / changes.length
      : 0,
    success: samples.length * 20,
  };
}
function showLatency(r) {
  if (!r.available) return fail(r.id, r.error);
  const c = cards.get(r.id);
  c.querySelector('[data-metric="latency"]').textContent =
    `${num(r.latency, 0)} ms`;
  c.querySelector('[data-metric="jitter"]').textContent =
    `${num(r.jitter, 0)} ms`;
  c.querySelector('[data-metric="success"]').textContent =
    `${num(r.success, 0)}%`;
  c.querySelector(".message").textContent = "延迟完成，等待下载测试";
}
function done(r) {
  const c = cards.get(r.id);
  cardState(r.id, "done", "已完成");
  c.querySelector(".speed strong").textContent = num(
    r.speed,
    r.speed < 10 ? 1 : 0,
  );
  c.querySelector(".message").textContent =
    r.latency < 60 && r.speed >= 50
      ? "响应快，适合作为当前首选线路"
      : r.latency < 120
        ? "连接稳定，日常访问表现良好"
        : "可以访问，但响应距离感较明显";
  progress(r.id, 1);
}
function finish(results) {
  const valid = results.filter((r) => r.available && r.speed > 0),
    winner = [...valid].sort((a, b) => score(b) - score(a))[0];
  if (winner) {
    cards.get(winner.id).classList.add("winner");
    globalState("complete", "测试完成");
    cacheWinner(winner);
    scheduleRedirect(winner);
  } else {
    els.summary.textContent =
      "三条线路均未完成测试。请等待网站重新部署后再试。";
    globalState("complete", "测试未完成");
    els.button.disabled = els.mode.disabled = false;
    els.button.querySelector("span").textContent = "重新测速";
  }
}
function boot() {
  const params = new URLSearchParams(location.search);
  if (params.get("retest") === "1") {
    clearCached();
    history.replaceState(null, "", location.pathname + location.hash);
  } else {
    const cached = readCached();
    if (cached) {
      showCached(cached);
      setTimeout(() => navigate(cached.origin), 450);
      return;
    }
  }
  setTimeout(run, 350);
}
function readCached() {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY));
    const node = nodes.find(
      (n) => n.id === value?.id && n.origin === value?.origin,
    );
    if (
      !node ||
      !Number.isFinite(value.expiresAt) ||
      value.expiresAt <= Date.now()
    ) {
      clearCached();
      return null;
    }
    return { ...value, name: node.name };
  } catch {
    clearCached();
    return null;
  }
}
function cacheWinner(winner) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        id: winner.id,
        origin: nodes.find((n) => n.id === winner.id).origin,
        name: winner.name,
        speed: winner.speed,
        latency: winner.latency,
        expiresAt: Date.now() + CACHE_TTL,
      }),
    );
  } catch {}
}
function clearCached() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {}
}
function showCached(cached) {
  globalState("complete", "使用三天缓存");
  els.button.disabled = els.mode.disabled = true;
  els.note.textContent = "缓存仍在三天有效期内，本次不再测速。";
  els.summary.textContent = `上次最佳线路为 ${cached.name}，正在直接跳转。`;
  const c = cards.get(cached.id);
  c.classList.add("done", "winner");
  c.querySelector(".badge").textContent = "缓存命中";
  c.querySelector(".speed strong").textContent = Number.isFinite(cached.speed)
    ? num(cached.speed, cached.speed < 10 ? 1 : 0)
    : "—";
  c.querySelector('[data-metric="latency"]').textContent = Number.isFinite(
    cached.latency,
  )
    ? `${num(cached.latency, 0)} ms`
    : "—";
  c.querySelector(".message").textContent = "三天内直接使用此线路";
  progress(cached.id, 1);
  route(cached.id, "done");
}
function scheduleRedirect(winner) {
  const node = nodes.find((n) => n.id === winner.id);
  if (isLocal()) {
    els.summary.textContent = `${winner.name} 综合表现最好；本地预览不执行跳转。`;
    els.button.disabled = els.mode.disabled = false;
    els.button.querySelector("span").textContent = "重新测速";
    return;
  }
  let seconds = 3;
  const render = () => {
    els.summary.textContent = `${winner.name} 综合表现最好，${seconds} 秒后自动进入。`;
  };
  render();
  els.button.querySelector("span").textContent = "即将跳转";
  const timer = setInterval(() => {
    seconds -= 1;
    render();
    if (seconds <= 1) clearInterval(timer);
  }, 1000);
  setTimeout(() => navigate(node.origin), 3000);
}
function navigate(origin) {
  if (isLocal()) {
    els.summary.textContent = "本地预览已阻止自动跳转。";
    els.button.disabled = els.mode.disabled = false;
    return;
  }
  location.replace(origin);
}
function isLocal() {
  return location.hostname === "127.0.0.1" || location.hostname === "localhost";
}
function reset() {
  for (const [id, c] of cards) {
    c.className = "card";
    c.querySelector(".badge").textContent = "等待中";
    c.querySelector(".speed strong").textContent = "—";
    c.querySelectorAll("dd").forEach((x) => (x.textContent = "—"));
    c.querySelector(".message").textContent = "准备连接";
    progress(id, 0);
    route(id, "");
  }
}
function score(r) {
  return r.speed * 0.65 + Math.max(0, 220 - r.latency) * 0.3 + r.success * 0.05;
}
function num(v, d) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  }).format(v);
}
function friendly(e) {
  if (["测速数据不完整", "测速资源返回了网页"].includes(e?.message))
    return e.message;
  if (e?.name === "AbortError") return "请求超时，请稍后重试";
  if (String(e?.message).includes("HTTP"))
    return `测速资源异常（${e.message}）`;
  if (String(e?.message).includes("内容不正确")) return "网站尚未生成测速探针";
  return "无法读取测速资源，请等待网站部署完成";
}
function progress(id, p) {
  cards.get(id).querySelector(".bar i").style.width = `${Math.round(p * 100)}%`;
}
function cardState(id, state, label) {
  const c = cards.get(id);
  c.classList.remove("running", "done", "error");
  if (state) c.classList.add(state);
  c.querySelector(".badge").textContent = label;
}
function route(id, state) {
  const r = document.querySelector(`[data-route="${id}"]`);
  r.classList.remove("active", "done", "error");
  if (state) r.classList.add(state);
}
function fail(id, msg) {
  cardState(id, "error", "失败");
  route(id, "error");
  cards.get(id).querySelector(".message").textContent = msg;
}
function globalState(state, label) {
  document.body.classList.remove("testing", "complete");
  document.body.classList.add(state);
  els.state.textContent = label;
}
