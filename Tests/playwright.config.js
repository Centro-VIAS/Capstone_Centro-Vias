const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: path.join(__dirname, 'e2e'),
  fullyParallel: false,
  workers: 1,
  outputDir: process.env.CV_TEST_OUTPUT_DIR || path.join(__dirname, 'reports', 'test-results'),
  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: process.env.CV_REPORT_DIR || path.join(__dirname, 'reports', 'playwright-report'),
        open: 'never',
      },
    ],
    [
      'json',
      {
        outputFile: process.env.CV_JSON_REPORT || path.join(__dirname, 'reports', 'results.json'),
      },
    ],
  ],
  use: {
    baseURL: process.env.CV_TEST_BASE_URL,
    browserName: 'chromium',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
