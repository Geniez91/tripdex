import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const origin = "http://127.0.0.1:3098";
const rejectionProxy = "http://127.0.0.1:1";

export default defineConfig(base, {
  testMatch: ["community.spec.ts", "explorer.spec.ts", "passport.spec.ts"],
  testIgnore: "**/unit/**",
  outputDir: "../../artifacts/td5-playwright/traces",
  forbidOnly: true,
  use: {
    baseURL: origin,
    channel: undefined,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        `--proxy-server=${rejectionProxy}`,
        "--disable-background-networking",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    },
  },
  webServer: {
    command: "node ../../node_modules/nuxt/bin/nuxt.mjs dev --no-fork --host 127.0.0.1 --port 3098 --dotenv /dev/null",
    url: origin,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      NUXT_TELEMETRY_DISABLED: "1",
      NUXT_PUBLIC_SUPABASE_URL: "https://passport.supabase.co",
      NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public-key",
      NUXT_PUBLIC_API_BASE: origin + "/test-api",
      NODE_USE_ENV_PROXY: "1",
      HTTP_PROXY: rejectionProxy,
      HTTPS_PROXY: rejectionProxy,
      NO_PROXY: "localhost,127.0.0.1,::1",
    },
  },
});
