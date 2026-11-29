// Playwright MCP browser_run_code_unsafe({ filename: <absolute path> }); local preview only.
async (page) => {
  const p = await page.context().newPage();
  const failures = [];
  const errors = [];
  let total = 0;
  p.on('pageerror', error => errors.push(error.message));
  const check = (name, pass) => { total++; if (!pass) failures.push(name); };
  const focused = locator => locator.evaluate(element => document.activeElement === element);
  const dialog = p.locator('dialog[open]').last();
  const input = p.locator('[name="workspace-search"]');
  const results = p.locator('.ad-search-results button');
  const phoneButton = p.locator('.ws-phone-search');
  async function dismiss() {
    await dialog.waitFor();
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  await p.emulateMedia({ reducedMotion: 'reduce' });
  try {
    for (const [role, query] of Object.entries({ admin: 'East Cairo Residences', client: 'East Cairo', engineer: 'East Cairo', supplier: 'CMR', worker: 'Inspect slab' })) {
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.goto('http://127.0.0.1:5173/' + role);
      await input.waitFor();
      await input.fill(query);
      await input.press('Escape');
      check(role + ' Escape dismisses results', !await results.first().isVisible());
      await input.press('ArrowDown');
      check(role + ' ArrowDown reopens the current results', await results.first().isVisible());
      await input.press('Escape');
      await p.keyboard.press('Control+k');
      check(role + ' shortcut reopens results when input already has focus', await results.first().isVisible());
      // A fresh query also exercises the normal entry point before and after repair.
      await input.fill('');
      await input.fill(query);
      await input.press('ArrowDown');
      check(role + ' arrow selects first result', await focused(results.first()));
      await p.keyboard.press('Enter');
      await dismiss();
      check(role + ' keyboard detail returns to desktop search', await focused(input));

      await p.setViewportSize({ width: 375, height: 812 });
      await phoneButton.click();
      await input.fill(query);
      await results.first().click();
      await dismiss();
      check(role + ' touch detail returns to mobile search button', await focused(phoneButton));
      await phoneButton.click();
      await input.fill('no matching record 987654');
      await input.press('Tab');
      check(role + ' leaving mobile search releases its toolbar row', !await input.isVisible());
      const summary = p.locator('.ad-profile summary');
      await summary.click();
      await p.locator('.ws-mobile-activity').click();
      await dismiss();
      check(role + ' activity returns to account menu trigger', await focused(summary));
    }
    await p.setViewportSize({ width: 800, height: 850 });
    await p.goto('http://127.0.0.1:5173/admin');
    await p.getByRole('combobox', { name: 'Jump to section' }).click();
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => location.hash.length > 1);
    check('section picker transfers focus to the destination',
      await p.evaluate(() => document.activeElement === document.getElementById(location.hash.slice(1))));
    await p.goto('http://127.0.0.1:5173/admin/complaints');
    const filter = p.getByRole('combobox', { name: 'Filter status' });
    await filter.click();
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    check('ordinary filter keeps focus after selection', await focused(filter));
    return { total, passed: total - failures.length, failures, errors };
  } finally { await p.close(); }
}
