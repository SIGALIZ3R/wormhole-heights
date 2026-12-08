import { defineConfig } from '@playwright/test';

/**
 * Browser flows (e2e/*.spec.ts) against the dev server, in the Chrome installed on this machine: nothing to
 * download. Run with `npm run e2e`. WebGL comes from Chrome's software renderer when there is no GPU (CI).
 */
/** E2E_PORT picks another port, so two checkouts can run their suites side by side. */
const PORT = Number(process.env.E2E_PORT) || 5191;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
});
