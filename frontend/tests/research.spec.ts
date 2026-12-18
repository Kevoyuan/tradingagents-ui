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
  await expect(page.getByRole('link', { name: 'View archived report' })).toHaveAttribute('href', '/research/research-fixture/report');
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
  await expect(page.getByRole('region', { name: 'Research run' }).getByRole('status')).toContainText('Evidence analyst');
  await page.getByRole('button', { name: 'Cancel research' }).click();
  await expect(page.getByRole('region', { name: 'Research run' }).getByRole('status')).toContainText('Cancellation requested');
  expect(cancelRequested).toBe(true);
  cancelled = true;
  await expect(page.getByRole('region', { name: 'Research run' }).getByRole('status')).toContainText('Research cancelled');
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
  await expect(page.getByRole('region', { name: 'Research run' }).getByRole('status')).toContainText('Partial research');
  await expect(page.getByRole('alert')).toContainText('Research limit reached');
  await expect(page.getByRole('heading', { name: 'Partial answer' })).toBeVisible();
  await expect(page.getByText('No source list was returned for this answer.')).toBeVisible();
});

test('opens the exact saved report for same-day questions and keeps a draft across full report navigation', async ({ page }) => {
  const prior = { ...active, run_id: '11111111', config: { engine: 'research-v1', question: 'Margins and revenue?' }, status: 'completed' };
  const sibling = { ...prior, run_id: '22222222', config: { ...prior.config, question: 'Which supply risks?' } };
  await page.route(/\/api\/runs$/, route => route.fulfill({ json: [sibling, prior] }));
  for (const [run, markdown] of [[prior, 'Exact margin answer\n\n## Sources\n\n- Margin filing'], [sibling, 'Exact risk answer']] as const) {
    await page.route('**/api/runs/' + run.run_id, route => route.fulfill({ json: run }));
    await page.route('**/api/runs/' + run.run_id + '/report', route => route.fulfill({ json: { run_id: run.run_id, complete: true, markdown } }));
    await page.route('**/api/runs/' + run.run_id + '/events?*', route => route.fulfill({ contentType: 'text/event-stream', body: '' }));
  }
  await page.goto('/');
  await page.getByLabel('Search by ticker or question').fill('margins');
  await expect(page.getByRole('link', { name: /supply risks/i })).toHaveCount(0);
  await page.getByRole('link', { name: /margins and revenue/i }).click();
  await expect(page.getByText('Exact margin answer')).toBeVisible();
  await page.getByRole('link', { name: 'Check evidence' }).click();
  await expect(page.locator('#research-sources')).toBeFocused();
  await page.getByRole('textbox', { name: 'Research question' }).fill('Keep my draft.');
  await page.getByRole('link', { name: 'View archived report' }).click();
  await expect(page.getByTestId('research-full-report')).toContainText('Exact margin answer');
  await page.reload();
  await expect(page.getByTestId('research-full-report')).toContainText('Exact margin answer');
  await page.getByRole('link', { name: /back to research/i }).click();
  await expect(page.getByRole('textbox', { name: 'Research question' })).toHaveValue('Keep my draft.');
  await page.getByLabel('Search by ticker or question').fill('supply');
  await page.getByRole('link', { name: /which supply risks/i }).click();
  await expect(page.getByText('Exact risk answer')).toBeVisible();
  await expect(page.getByText('Exact margin answer')).toHaveCount(0);
});

test('rerun omits context while a follow-up submits the chosen run ID and preserves its parameters', async ({ page }) => {
  const prior = { ...active, run_id: '11111111', config: { engine: 'research-v1', question: 'How did margins change?' }, status: 'completed' };
  const child = { ...prior, run_id: '22222222' };
  const posted: Array<Record<string, unknown>> = [];
  await page.route(/\/api\/runs$/, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [prior] });
    posted.push(route.request().postDataJSON());
    if (posted.length === 1) return route.fulfill({ status: 422, json: { detail: 'Keep this example draft' } });
    return route.fulfill({ status: 201, json: child });
  });
  await page.route('**/api/runs/' + prior.run_id, route => route.fulfill({ json: prior }));
  await page.route('**/api/runs/' + child.run_id, route => route.fulfill({ json: child }));
  await page.route('**/api/runs/*/events?*', route => route.fulfill({ contentType: 'text/event-stream', body: '' }));
  await page.route('**/api/runs/*/report', route => {
    const run_id = route.request().url().split('/').at(-2);
    return route.fulfill({ json: { run_id, complete: true, markdown: 'Answer for this run.' } });
  });
  await page.goto('/research/' + prior.run_id);
  await page.getByRole('button', { name: 'Rerun' }).click();
  await expect(page.getByRole('textbox', { name: 'Research question' })).toHaveValue(prior.config.question);
  await page.getByRole('button', { name: 'Start research' }).click();
  await expect(page.getByRole('alert')).toContainText('Keep this example draft');
  expect(posted[0]).toMatchObject({ ticker: 'AAPL', trade_date: '2026-12-10', question: prior.config.question });
  expect(posted[0]).not.toHaveProperty('parent_run_id');
  await page.getByRole('button', { name: 'Follow up' }).click();
  await expect(page.getByText(/Using run 11111111/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Today' })).toBeDisabled();
  await expect(page.getByLabel(/Research cutoff/)).toHaveValue(prior.trade_date);
  await page.getByRole('textbox', { name: 'Research question' }).fill('Why?');
  await page.getByRole('button', { name: 'Start research' }).click();
  await expect(page).toHaveURL(/\/research\/22222222/);
  expect(posted[1]).toMatchObject({ ticker: 'AAPL', trade_date: '2026-12-10', question: 'Why?', parent_run_id: '11111111' });
});

test('releases the composer when a different tab’s run ends while viewing an archive', async ({ page }) => {
  const prior = { ...active, run_id: '11111111', config: { engine: 'research-v1', question: 'Archived question' }, status: 'completed' };
  const other = { ...active, run_id: '22222222', ticker: 'MSFT' };
  let ended = false;
  await page.route(/\/api\/runs$/, route => route.fulfill({ json: [prior, { ...other, status: ended ? 'completed' : 'running' }] }));
  await page.route('**/api/runs/11111111', route => route.fulfill({ json: prior }));
  await page.route('**/api/runs/11111111/events?*', route => route.fulfill({ contentType: 'text/event-stream', body: '' }));
  await page.route('**/api/runs/11111111/report', route => route.fulfill({ json: { run_id: prior.run_id, complete: true, markdown: 'Archived evidence.' } }));
  await page.goto('/research/11111111');
  await expect(page.getByRole('button', { name: /return to active run/i })).toBeVisible();
  await page.getByLabel('Ticker symbol', { exact: true }).fill('AAPL');
  await page.getByRole('textbox', { name: 'Research question' }).fill('Another question');
  await expect(page.getByRole('button', { name: 'Research already running' })).toBeDisabled();
  ended = true;
  await expect(page.getByRole('button', { name: 'Start research' })).toBeEnabled();
  await expect(page.getByText('Archived evidence.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Research question' })).toHaveValue('Another question');
});

test('keeps the selected research, its evidence, and a fresh composer accessible at desktop and mobile widths', async ({ page }) => {
  const prior = { ...active, run_id: 'earlier-run', status: 'completed',
    config: { engine: 'research-v1', question: 'What did the filing say?' } };
  await page.route(/\/api\/runs$/, route => route.fulfill({ json: [prior] }));
  await page.route('**/api/runs/earlier-run', route => route.fulfill({ json: prior }));
  await page.route('**/api/runs/earlier-run/report', route => route.fulfill({ json: {
    run_id: prior.run_id, complete: true, markdown: 'Answer text.\n\n## Sources\n\n- Filing',
  } }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/research/earlier-run');
  const history = page.getByRole('complementary', { name: 'Research history' });
  await expect(history.getByRole('link', { name: /what did the filing say/i })).toHaveAttribute('aria-current', 'page');
  const answer = page.getByRole('article', { name: 'Research answer' });
  const evidence = page.getByRole('region', { name: 'Sources' });
  await expect(evidence.getByText('Filing')).toBeVisible();
  expect((await evidence.boundingBox())!.x).toBeGreaterThan((await answer.boundingBox())!.x + (await answer.boundingBox())!.width);
  await history.getByRole('button', { name: 'New research' }).click();
  await expect(page.getByRole('textbox', { name: 'Research question' })).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(history).toBeVisible();
  await page.getByRole('button', { name: 'Hide history' }).click();
  await page.getByRole('link', { name: 'Check evidence' }).click();
  await expect(evidence).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('makes the initially missing engine available after a managed install without reloading', async ({ page }) => {
  let checks = 0;
  await page.route('**/api/engines', route => {
    checks += 1;
    return route.fulfill({ json: { research_v1: checks >= 2, legacy: true, research_auto_update: true } });
  });
  await page.goto('/');
  await page.getByLabel('Ticker symbol', { exact: true }).fill('AAPL');
  await page.getByRole('textbox', { name: 'Research question' }).fill('Retain the draft while installing');
  await expect(page.getByRole('button', { name: 'Start research' })).toBeEnabled({ timeout: 8000 });
  await expect(page.getByRole('textbox', { name: 'Research question' })).toHaveValue('Retain the draft while installing');
  expect(checks).toBeGreaterThanOrEqual(2);
});

test('desktop first launch offers a no-key demo and enables real research after local setup', async ({ page }) => {
  await page.route('**/api/engines', route => route.fulfill({
    json: { research_v1: false, legacy: false, desktop_setup: true },
  }));
  await page.route('**/api/desktop/setup', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { model: '', configured: false } });
    expect(route.request().postDataJSON()).toEqual({ model: 'deepseek/deepseek-v4-flash', api_key: 'fixture-key' });
    return route.fulfill({ json: { model: 'deepseek/deepseek-v4-flash', configured: true } });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try demo' })).toBeVisible();
  await page.getByText('Set up real research', { exact: true }).click();
  await page.getByLabel('Model API key').fill('fixture-key');
  await page.getByRole('button', { name: 'Save research setup' }).click();
  await expect(page.getByRole('textbox', { name: 'Research question' })).toBeVisible();
  await page.getByLabel('Ticker symbol', { exact: true }).fill('NVDA');
  await page.getByRole('textbox', { name: 'Research question' }).fill('Summarize risks.');
  await expect(page.getByRole('button', { name: 'Start research' })).toBeEnabled();
  await expect(page.locator('body')).not.toContainText('fixture-key');
});

test('defaults composer ticker to the viewed run and follows ticker switches', async ({ page }) => {
  const aapl = { ...active, run_id: 'aapl-run', ticker: 'AAPL', status: 'completed',
    config: { engine: 'research-v1', question: 'Where did margin expansion come from?' } };
  const nvda = { ...active, run_id: 'nvda-run', ticker: 'NVDA', status: 'completed',
    config: { engine: 'research-v1', question: 'Are data center margins peaking?' } };
  await page.route(/\/api\/runs$/, route => route.fulfill({ json: [aapl, nvda] }));
  for (const r of [aapl, nvda]) {
    await page.route('**/api/runs/' + r.run_id, route => route.fulfill({ json: r }));
    await page.route('**/api/runs/' + r.run_id + '/report', route => route.fulfill({
      json: { run_id: r.run_id, complete: true, markdown: 'Answer for ' + r.ticker },
    }));
  }
  await page.goto('/research/aapl-run');
  await expect(page.getByLabel('Ticker symbol', { exact: true })).toHaveValue('AAPL');
  await page.getByRole('link', { name: /data center margins/i }).click();
  await expect(page.getByLabel('Ticker symbol', { exact: true })).toHaveValue('NVDA');
});
