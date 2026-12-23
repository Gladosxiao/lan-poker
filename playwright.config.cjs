const path = require('node:path')
const { defineConfig } = require('@playwright/test')

const port = process.env.POKER_TEST_PORT || '3103'
const origin = `http://127.0.0.1:${port}`

module.exports = defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.cjs',
  outputDir: '.test-data/playwright-results',
  globalSetup: './tests/browser/global-setup.cjs',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: origin,
    headless: true,
    viewport: { width: 1280, height: 900 },
    actionTimeout: 10000,
    navigationTimeout: 15000,
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node server/index.js',
    url: `${origin}/api/health`,
    cwd: process.cwd(),
    env: {
      DATA_DIR: path.join(process.cwd(), '.test-data', `playwright-state-${port}`),
      PORT: port,
      HOST_CODE: '246810',
    },
    reuseExistingServer: false,
    timeout: 30000,
  },
})
