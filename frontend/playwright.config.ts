import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import os from 'os';

const python = process.env.PLAYWRIGHT_PYTHON || '../.venv/bin/python';
const channel = process.env.CI ? undefined : 'chrome';

const testLogsDir = process.env.TRADINGAGENTS_LOGS_DIR || path.join(os.tmpdir(), 'tradingagents-playwright-logs');
// Keep test runs out of the user's real ~/.tradingagents/runs history. Without
// this the suite appends stub runs to the directory the app itself reads, so
// every test run pollutes the user's run list and the Monitor auto-attaches to
// the newest one.
const testRunsDir = process.env.TRADINGAGENTS_RUNS_DIR || path.join(os.tmpdir(), 'tradingagents-playwright-runs');

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel,
      },
    },
  ],
  webServer: [
    {
      command:
        `TRADINGAGENTS_STUB=1 TRADINGAGENTS_LOGS_DIR="${testLogsDir}" TRADINGAGENTS_RUNS_DIR="${testRunsDir}" "${python}" -m uvicorn trade_ui.server.app:app --host 127.0.0.1 --port 8000`,
      url: 'http://127.0.0.1:8000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 30000,
    },
    {
      command: 'npx vite --port 5173 --host 127.0.0.1',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 30000,
    },
  ],
});
