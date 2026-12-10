import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Capturas del manual: mismo servidor temporal que las pruebas, con la cámara simulada (etiqueta MA000015).
const chromium = "/opt/pw-browsers/chromium";
const video = fileURLToPath(new URL("./e2e/fixtures/codigo-ma000015.y4m", import.meta.url));
const launchOptions = {
  ...(existsSync(chromium) ? { executablePath: chromium } : {}),
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`],
};

export default defineConfig({
  testDir: "capturas",
  workers: 1,
  fullyParallel: false,
  use: { baseURL: "http://127.0.0.1:5055", trace: "off", locale: "es-MX", permissions: ["camera"], launchOptions },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, permissions: ["camera"], launchOptions } }],
  webServer: { command: "cd .. && .venv/bin/python -m scripts.e2e_server", url: "http://127.0.0.1:5055/api/health", reuseExistingServer: false, timeout: 120_000 },
});
