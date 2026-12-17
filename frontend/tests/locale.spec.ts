import { test, expect } from '@playwright/test';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

test('fills the local calendar day without submitting and remembers the UI language', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T02:05:00Z'));
  let starts = 0;
  await page.route('**/api/runs', route => {
    if (route.request().method() === 'POST') starts++;
    return route.fulfill({ json: [] });
  });
  await page.goto('/');
  await expect(page.getByLabel(/Research cutoff/)).toHaveValue('2026-12-16');
  await page.getByLabel(/Research cutoff/).fill('2026-12-10');
  await page.getByLabel('Ticker symbol', { exact: true }).fill('NVDA');
  await page.getByRole('textbox', { name: 'Research question' }).fill('Keep this draft');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByLabel(/Research cutoff/)).toHaveValue('2026-12-16');
  expect(starts).toBe(0);
  await page.getByRole('button', { name: '中文', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.getByRole('heading', { name: '研究工作台' })).toBeVisible();
  await expect(page.getByRole('button', { name: '今日', exact: true })).toBeVisible();
  await expect(page.getByLabel('研究问题')).toHaveValue('Keep this draft');
  await page.reload();
  await expect(page.getByLabel(/研究截止日期/)).toHaveValue('2026-12-16');
  await page.getByTestId('nav-settings').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('设置');
  await page.getByRole('dialog').getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Settings');
});

test('uses the browser language on the first visit', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ locale: 'zh-CN' });
  await page.goto(baseURL!);
  await expect(page.getByRole('heading', { name: '研究工作台' })).toBeVisible();
  await page.close();
});

test('localizes a reopened report without changing its saved text or evidence', async ({ page }) => {
  const run = {
    run_id: 'fixture-report', ticker: 'AAPL', trade_date: '2026-12-10', status: 'completed',
    created_at: '2026-12-10T12:00:00Z',
    config: { engine: 'research-v1', question: 'How did margins change?' },
  };
  await page.route('**/api/runs/fixture-report', route => route.fulfill({ json: run }));
  await page.route('**/api/runs/fixture-report/report', route => route.fulfill({ json: {
    run_id: run.run_id, complete: true, markdown: 'Margins rose. [1]\n\n## Sources\n\n- [1] Quarterly filing',
  } }));
  await page.goto('/research/fixture-report/report');
  await page.getByRole('button', { name: '中文', exact: true }).click();
  await expect(page.getByRole('heading', { name: '研究报告' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '来源' })).toBeVisible();
  await expect(page.getByText('Margins rose. [1]', { exact: true })).toBeVisible();
  await expect(page.getByText('[1] Quarterly filing', { exact: true })).toBeVisible();
});
