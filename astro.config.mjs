import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  site: "https://www.2024612.xyz/",
  vite: {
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
