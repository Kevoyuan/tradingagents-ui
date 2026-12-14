import { test, expect } from '@playwright/test';

test.describe('Settings Screen', () => {
  test('(a) mounts and loads existing settings without showing blanks', async ({ page }) => {
    await page.goto('/settings');

    // Header title
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();

    // Ticker field is loaded from preferences (not blank)
    const tickerInput = page.locator('[data-testid="settings-ticker"]');
    await expect(tickerInput).toBeVisible();
    const tickerVal = await tickerInput.inputValue();
    expect(tickerVal.length).toBeGreaterThan(0);

    // Provider select has options loaded from catalog
    const providerSelect = page.locator('[data-testid="settings-provider"]');
    await expect(providerSelect).toBeVisible();
    await expect(providerSelect.locator('option')).not.toHaveCount(0);

    // Language select
    const languageSelect = page.locator('[data-testid="settings-language"]');
    await expect(languageSelect).toBeVisible();

    // Research depth select
    const depthSelect = page.locator('[data-testid="settings-depth"]');
    await expect(depthSelect).toBeVisible();

    // Quick and deep model selects
    await expect(page.locator('[data-testid="settings-quick-model"]')).toBeVisible();
    await expect(page.locator('[data-testid="settings-deep-model"]')).toBeVisible();
  });

  test('(b) settings opens as a left modal drawer over the research desk and fits one screen', async ({
    page,
  }) => {
    // The "whole configuration on one screen" requirement is tied to the design
    // target viewport. Playwright's default is 1280x720, which is not it.
    await page.setViewportSize({ width: 1680, height: 1050 });
    await page.goto('/');
    const question = page.getByRole('textbox', { name: 'Research question' });
    await question.fill('Keep this unfinished question.');

    // The trigger is the gear in the left icon rail.
    await page.locator('[data-testid="nav-settings"]').click();

    const drawer = page.locator('[data-testid="settings-drawer"]');
    await expect(drawer).toBeVisible();
    await expect(page.locator('[data-testid="settings-scrim"]')).toBeVisible();

    // It sits immediately right of the 56px icon rail, so the rail stays
    // visible and usable - the drawer must never cover navigation.
    const box = await drawer.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box!.x)).toBe(56);
    expect(Math.round(box!.width)).toBeGreaterThan(700);

    // The nav rail is still on screen and still clickable while Settings is open.
    const rail = page.locator('nav[aria-label="Sidebar Navigation"]');
    await expect(rail).toBeVisible();
    const railBox = await rail.boundingBox();
    expect(railBox).not.toBeNull();
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(Math.round(box!.x) + 1);
    await expect(page.locator('[data-testid="nav-monitor"]')).toBeVisible();

    // The research draft stays mounted behind the scrim.
    await expect(question).toHaveValue('Keep this unfinished question.');

    // The whole configuration is visible at 1050px: every section, and the
    // save button, without scrolling the drawer body.
    const fits = await page.evaluate(() => {
      const body = document.querySelector('[data-testid="settings-body"]') as HTMLElement;
      const save = document.querySelector('[data-testid="settings-save-button"]') as HTMLElement;
      const sections = [...document.querySelectorAll('[data-testid="settings-drawer"] section')];
      const last = sections[sections.length - 1].getBoundingClientRect();
      const bb = body.getBoundingClientRect();
      const sb = save.getBoundingClientRect();
      return {
        // The scroll area must fit every section on its own, and the pinned
        // footer must sit inside the viewport.
        overflow: body.scrollHeight - body.clientHeight,
        lastSectionVisible: last.bottom <= bb.bottom + 2,
        saveInViewport: sb.bottom <= window.innerHeight + 2 && sb.top >= 0,
        sections: sections.length,
      };
    });
    expect(fits.sections).toBeGreaterThanOrEqual(4);
    expect(fits.lastSectionVisible).toBe(true);
    expect(fits.saveInViewport).toBe(true);
    expect(fits.overflow).toBeLessThanOrEqual(4);

    // The gear toggles: pressing it again while Settings is open closes it.
    await page.locator('[data-testid="nav-settings"]').click();
    await expect(page.locator('[data-testid="settings-drawer"]')).toHaveCount(0);

    // Escape dismisses too, like any dialog.
    await page.locator('[data-testid="nav-settings"]').click();
    await expect(page.locator('[data-testid="settings-drawer"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="settings-drawer"]')).toHaveCount(0);

    // Reopen and close via the X; the research draft is still there.
    await page.locator('[data-testid="nav-settings"]').click();
    await expect(page.locator('[data-testid="settings-drawer"]')).toBeVisible();
    await page.locator('[data-testid="settings-close"]').click();
    await expect(page.locator('[data-testid="settings-drawer"]')).toHaveCount(0);
    await expect(question).toHaveValue('Keep this unfinished question.');
  });

  test('(c) saving settings displays confirmation banner', async ({ page }) => {
    await page.goto('/settings');

    // Ensure ticker input is ready
    const tickerInput = page.locator('[data-testid="settings-ticker"]');
    await expect(tickerInput).toBeVisible();

    // Click Save Preferences button
    const saveBtn = page.locator('[data-testid="settings-save-button"]');
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    // Success banner is displayed
    const successBanner = page.locator('[data-testid="save-success-banner"]');
    await expect(successBanner).toBeVisible({ timeout: 10000 });
    await expect(successBanner).toContainText(/saved/i);
  });

  test('(d) Run Launcher modal displays provider and models', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Classic mode' }).click();
    await expect(page.getByTestId('launcher-provider')).toBeVisible();
    await expect(page.getByTestId('launcher-quick-model')).toBeVisible();
    await expect(page.getByTestId('launcher-deep-model')).toBeVisible();
    await expect(page.getByTestId('launcher-ticker')).toBeVisible();
    await expect(page.getByTestId('launcher-date')).toBeVisible();
  });
});
