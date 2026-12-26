import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
import { prepareImages } from "./scripts/prepare-images.mjs";
import aliases from "./src/data/image-aliases.json" with { type: "json" };

export default defineConfig({
  site: "https://www.2024612.xyz/",
  integrations: [{ name: "local-image-sizes", hooks: { "astro:build:done": prepareImages } }],
  vite: {
    plugins: [{
      name: "legacy-photo-paths",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const path = req.url?.split("?")[0];
          if (Object.hasOwn(aliases, path)) req.url = aliases[path];
          next();
        });
      }
    }],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules") && /[\\/](?:\.pnpm[\\/])?(?:maplibre-gl|@maplibre)[\\/]/.test(id)) {
              return "maplibre-gl";
            }
            if (id.includes("node_modules") && /[\\/](?:\.pnpm[\\/])?pmtiles[\\/]/.test(id)) {
              return "pmtiles";
            }
            return undefined;
          }
        }
      }
    },
    resolve: {
      alias: {
        "astro/entrypoints/prerender": fileURLToPath(
          new URL("./node_modules/astro/dist/entrypoints/prerender.js", import.meta.url)
        )
      }
    }
  }
});
