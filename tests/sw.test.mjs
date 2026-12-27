import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("versioned scripts return before cache writes finish", { timeout: 2000 }, async () => {
  const origin = "https://example.org";
  const listeners = {};
  const write = Promise.withResolvers();
  const pending = [];
  let stored;
  const cache = {
    async put(_request, response) {
      await write.promise;
      stored = await response.text();
    },
    keys: async () => []
  };

  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
    self: {
      location: { origin },
      addEventListener(name, listener) { listeners[name] = listener; }
    },
    URL,
    caches: {
      open: async () => cache,
      match: async (_, options) => options?.ignoreSearch ? new Response("old") : undefined
    },
    fetch: async () => {
      const response = new Response("new");
      Object.defineProperty(response, "type", { value: "basic" });
      return response;
    }
  });

  const result = Promise.withResolvers();
  listeners.fetch({
    request: { method: "GET", url: origin + "/app.js?v=2", destination: "script", headers: new Headers() },
    respondWith: result.resolve,
    waitUntil(promise) { pending.push(promise); }
  });
  assert.equal(await (await result.promise).text(), "new");
  assert.equal(stored, undefined);
  write.resolve();
  await Promise.all(pending);
  assert.equal(stored, "new");
});
