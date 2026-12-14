import { test, expect } from '@playwright/test';

const active = {
  run_id: 'research-fixture', ticker: 'AAPL', trade_date: '2026-12-10',
  created_at: '2026-12-10T12:00:00Z', started_at: '2026-12-10T12:00:00Z',
  config: { engine: 'research-v1' }, status: 'running',
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/engines', route => route.fulfill({ json: { research_v1: true, legacy: true } }));
  await page.route('**/api/runs', route => route.fulfill({ json: [] }));
});

test('opens with a research question and puts classic mode behind a secondary action', async ({ page }) => {
  await page.goto('/');
  const question = page.getByRole('textbox', { name: 'Research question' });
  await expect(question).toBeVisible();
  await expect(page.getByTestId('stage-rail')).toHaveCount(0);
  await page.getByRole('button', { name: /earnings/i }).click();
  await expect(question).toHaveValue(/earnings/i);
  await page.getByRole('button', { name: 'Classic mode' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('LLM Provider')).toBeVisible();
});

test('submits the question and puts the sourced answer before downloads', async ({ page }) => {
  await page.route('**/api/runs', async route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
    expect(route.request().postDataJSON()).toMatchObject({
      engine: 'research-v1', ticker: 'AAPL', question: 'How did margins change?',
    });
    await route.fulfill({ status: 201, json: active });
  });
  await page.route('**/api/runs/research-fixture', route => route.fulfill({ json: { ...active, status: 'completed' } }));
  await page.route('**/api/runs/research-fixture/events?*', route => route.fulfill({
    contentType: 'text/event-stream',
    body: [
      { kind: 'report_section', payload: { key: 'research_v1', markdown: 'Margins rose. [1]\n\n## Sources\n\n- [1] Quarterly filing', complete: true } },
      { kind: 'run_state', payload: { status: 'completed' } },
    ].map((e, i) => 'data: ' + JSON.stringify({ ...e, run_id: active.run_id, seq: i + 1 }) + '\n\n').join(''),
  }));
  await page.goto('/');
  await page.getByLabel('Ticker symbol', { exact: true }).fill('aapl');
  await page.getByRole('textbox', { name: 'Research question' }).fill('How did margins change?');
  await page.getByRole('button', { name: 'Start research' }).click();
  await expect(page.getByRole('heading', { name: 'Research answer' })).toBeVisible();
  await expect(page.getByText('Margins rose. [1]', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible();
  await expect(page.getByText('[1] Quarterly filing')).toBeVisible();
  const download = page.getByRole('link', { name: 'Download Markdown' });
  await expect(download).toBeVisible();
  const received = page.waitForEvent('download');
  await download.click();
  expect((await received).suggestedFilename()).toBe('AAPL-2026-12-10-research.md');
  await expect(page.getByRole('link', { name: 'View archived report' })).toHaveAttribute('href', '/reports/AAPL/2026-12-10');
});

test('shows cancellation as pending until the server confirms the run stopped', async ({ page }) => {
  let cancelRequested = false;
  let cancelled = false;
  await page.route('**/api/runs/research-fixture', route => route.fulfill({
    json: { ...active, status: cancelled ? 'cancelled' : 'running' },
  }));
  await page.route('**/api/runs/research-fixture/events?*', route => route.fulfill({
    contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({
      run_id: active.run_id, seq: 1, kind: 'agent_status', payload: { agent: 'Evidence analyst', status: 'running' },
    }) + '\n\n',
  }));
  await page.route('**/api/runs/research-fixture/cancel', route => {
    cancelRequested = true;
    return route.fulfill({ json: { status: 'cancelling' } });
  });
  await page.goto('/?runId=research-fixture');
  await expect(page.getByRole('status')).toContainText('Evidence analyst');
  await page.getByRole('button', { name: 'Cancel research' }).click();
  await expect(page.getByRole('status')).toContainText('Cancellation requested');
  expect(cancelRequested).toBe(true);
  cancelled = true;
  await expect(page.getByRole('status')).toContainText('Research cancelled');
});

test('keeps the composer available on a narrow screen without a configured engine', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/engines', route => route.fulfill({ json: { research_v1: false, legacy: false } }));
  await page.route('**/api/runs', route => route.fulfill({
    json: [{ ...active, status: 'completed' }],
  }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Research question' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('TradingAgents v1 is unavailable');
  await expect(page.getByRole('button', { name: 'Start research' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Classic mode' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('labels an incomplete result and does not invent sources', async ({ page }) => {
  await page.route('**/api/runs/research-fixture', route => route.fulfill({ json: { ...active, status: 'failed' } }));
  await page.route('**/api/runs/research-fixture/events?*', route => route.fulfill({
    contentType: 'text/event-stream',
    body: [
      { kind: 'report_section', payload: { key: 'research_v1', markdown: 'Preliminary finding.', complete: false } },
      { kind: 'error', payload: { message: 'Research limit reached; partial answer saved.' } },
      { kind: 'run_state', payload: { status: 'failed' } },
    ].map((e, i) => 'data: ' + JSON.stringify({ ...e, run_id: active.run_id, seq: i + 1 }) + '\n\n').join(''),
  }));
  await page.goto('/?runId=research-fixture');
  await expect(page.getByRole('status')).toContainText('Partial research');
  await expect(page.getByRole('alert')).toContainText('Research limit reached');
  await expect(page.getByRole('heading', { name: 'Partial answer' })).toBeVisible();
  await expect(page.getByText('No source list was returned for this answer.')).toBeVisible();
});
