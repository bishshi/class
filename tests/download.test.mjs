import { test } from "node:test";
import assert from "node:assert/strict";
import { download } from "../speed-test/download.js";

const node = { origin: "https://example.org" };

test("rejects a truncated payload", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("x"));
  await assert.rejects(download(node, 1024, () => {}), /不完整/);
});

test("rejects HTML even when the body exceeds the target", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response("<html></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } })
  );
  await assert.rejects(download(node, 4, () => {}), /网页/);
});

test("accepts a complete download and caps progress", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(12)));
  const progress = [];
  assert.ok(await download(node, 8, value => progress.push(value)) > 0);
  assert.deepEqual(progress, [1]);
});
