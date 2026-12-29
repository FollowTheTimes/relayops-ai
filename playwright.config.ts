import { defineConfig } from '@playwright/test'
const port = Number(process.env.TEST_PORT || 4243)
const deployment = process.env.E2E_BASE_URL
export default defineConfig({
  testDir: 'e2e',
  timeout: 90000,
  use: {
    baseURL: deployment || 'http://127.0.0.1:' + port + '/',
    viewport: { width: 1366, height: 768 },
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  webServer: deployment
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port ' + port + ' --strictPort',
        port,
        reuseExistingServer: false,
      },
})
