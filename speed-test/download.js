export async function download(n, target, onProgress) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 30000),
    start = performance.now();
  let received = 0;
  try {
    const r = await fetch(`${n.origin}/__speed/payload.bin?v=1`, {
      cache: "reload",
      mode: "cors",
      signal: ctl.signal,
    });
    if (!r.ok || !r.body) throw Error(`HTTP ${r.status}`);
    if (r.headers.get("content-type")?.toLowerCase().includes("text/html")) {
      ctl.abort();
      throw Error("测速资源返回了网页");
    }
    const reader = r.body.getReader();
    while (received < target) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      onProgress(Math.min(received / target, 1));
    }
    if (received >= target) await reader.cancel();
  } finally {
    clearTimeout(timer);
  }
  if (received < target) throw Error("测速数据不完整");
  return (
    (Math.min(received, target) * 8) /
    ((performance.now() - start) / 1000) /
    1e6
  );
}
