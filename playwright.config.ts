import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.MAP_E2E_BASE_URL ?? "http://127.0.0.1:4321";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./.tmp/playwright-results",
  timeout: 45_000,
  expect: {
    timeout: 10_000
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    launchOptions: {
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
    }
  },
  webServer: process.env.MAP_E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm preview --host 127.0.0.1 --port 4321",
        url: `${baseURL}/map/`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000
      },
  projects: [
    {
      name: "chromium-desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 }
      }
    },
    {
      name: "chromium-mobile",
      use: {
        ...devices["Pixel 7"]
      }
    }
  ]
});
