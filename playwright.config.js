import { defineConfig, devices } from "@playwright/test";

const E2E_SUPABASE_URL = "http://127.0.0.1:54321";
const E2E_SUPABASE_ANON_KEY = "movie-bowl-e2e-anon-key";

// Safari on an iPhone, as near as Playwright gets to it: the WebKit engine with
// an iPhone's viewport, touch and user agent. It is a run of its own
// (`npm run test:e2e:iphone`) rather than a third project in every run, because
// it doubles the suite's wall time and WebKit has to be installed separately --
// which some machines that run the gate cannot do. CI runs it on every pull
// request. It writes its own report, so it never replaces the one the lost-test
// check reads after `npm run test:e2e`.
const IPHONE = process.env.E2E_IPHONE === "1";

const PROJECTS = [
  {
    name: "desktop-chromium",
    use: {
      ...devices["Desktop Chrome"],
      viewport: { width: 1440, height: 960 },
    },
  },
  {
    name: "mobile-chromium",
    use: {
      ...devices["Pixel 5"],
    },
  },
];

const IPHONE_PROJECTS = [
  {
    name: "iphone-webkit",
    use: {
      ...devices["iPhone 17"],
    },
  },
];

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.e2e\.js/,
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: {
    timeout: 7_500,
  },
  reporter: [
    ["line"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    // Read by scripts/check-test-counts.mjs, the same way test:run's JSON
    // report is. Gitignored and overwritten on every run.
    ["json", { outputFile: IPHONE ? ".playwright/last-run-iphone.json" : ".playwright/last-run.json" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: E2E_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: E2E_SUPABASE_ANON_KEY,
    },
  },
  projects: IPHONE ? IPHONE_PROJECTS : PROJECTS,
});
