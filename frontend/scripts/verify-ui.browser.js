// Run with Playwright MCP browser_run_code_unsafe({ filename: <absolute path> }).
// Requires the local Vite preview on port 5173. Exercises development preview data only.
async (page) => {
  const browserPage = await page.context().newPage();
  const checks = [];
  const check = (name, passed, detail) => checks.push({ name, passed, ...(passed ? {} : { detail }) });
  const visit = async (path, width = 375, height = 812) => {
    await browserPage.setViewportSize({ width, height });
    await browserPage.goto('http://127.0.0.1:5173' + path);
    await browserPage.waitForLoadState('networkidle');
  };
  await browserPage.emulateMedia({ reducedMotion: 'reduce' });

  try {
    for (const role of ['admin', 'client', 'engineer', 'supplier', 'worker']) {
      const section = role === 'supplier' ? 'requests' : role === 'worker' ? 'tasks' : 'projects';
      await visit('/' + role, 320, 900);
      check(role + ': narrow page accommodates a vertical scrollbar', await browserPage.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      await visit('/' + role + '/' + section);
      const opener = role === 'admin'
        ? browserPage.getByRole('button', { name: 'East Cairo Residences', exact: true })
        : role === 'client'
          ? browserPage.getByRole('button', { name: 'View project details', exact: true }).first()
          : role === 'engineer'
            ? browserPage.getByRole('button', { name: 'View project workspace', exact: true }).first()
            : role === 'supplier'
              ? browserPage.getByRole('button', { name: 'CMR-36', exact: true })
              : browserPage.getByRole('button', { name: 'Inspect slab reinforcement', exact: true }).first();
      await opener.click();
      const dialog = browserPage.locator('dialog[open]').last();
      await dialog.waitFor();

      const tabsFit = await dialog.locator('.wasla-tabs').evaluateAll(groups => groups.every(group => {
        const bounds = group.getBoundingClientRect();
        return [...group.querySelectorAll('button')].every(button => {
          const rect = button.getBoundingClientRect();
          return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
        });
      }));
      check(role + ': all detail tabs visible on mobile', tabsFit);

      if (role === 'admin' || role === 'engineer') {
        if (role === 'engineer') await dialog.getByRole('button', { name: 'Site Stock', exact: true }).click();
        const stock = role === 'admin'
          ? dialog.locator('h3').filter({ hasText: /^Project stock$/ }).locator('xpath=following-sibling::div[1]')
          : dialog.locator('.ad-table-wrap');
        const text = await stock.innerText();
        check(role + ': project stock identifies material and unit', text.includes('Reinforcing steel') && text.includes('Unit'), text);
      }

      await dialog.locator('.ad-dialog-head h2').evaluate(heading => {
        heading.textContent = 'مشروع المبنى الإداري — ' + 'LongProjectReference'.repeat(10);
      });
      for (const direction of ['ltr', 'rtl']) {
        await browserPage.locator('html').evaluate((root, dir) => root.dir = dir, direction);
        for (const width of [320, 375, 768, 1440]) {
          await browserPage.setViewportSize({ width, height: 812 });
          const geometry = await dialog.evaluate(element => {
            const close = element.querySelector('.ad-dialog-head .wasla-icon').getBoundingClientRect();
            const bounds = element.getBoundingClientRect();
            const header = element.querySelector('.ad-dialog-head');
            return {
              overflow: element.scrollWidth - element.clientWidth,
              buttonWidth: close.width,
              buttonHeight: close.height,
              closeInside: close.left >= bounds.left && close.right <= bounds.right,
              headerOverflow: header.scrollWidth - header.clientWidth,
            };
          });
          check(role + ': long title fits ' + width + 'px ' + direction,
            geometry.overflow <= 1 && geometry.headerOverflow <= 1 && geometry.closeInside && geometry.buttonWidth >= 43.5 && geometry.buttonHeight >= 43.5,
            geometry);
        }
      }
      await browserPage.locator('html').evaluate(root => root.removeAttribute('dir'));
      await browserPage.setViewportSize({ width: 375, height: 812 });
      await browserPage.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      check(role + ': Escape closes drawer', await browserPage.locator('dialog[open]').count() === 0);
      check(role + ': focus returns to opener', await opener.evaluate(element => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(element === document.activeElement)));
      })));
    }

    await visit('/admin/projects', 1440);
    await browserPage.getByRole('button', { name: 'East Cairo Residences', exact: true }).click();
    const progressRatio = await browserPage.locator('dialog[open] .ad-progress').first().evaluate(element =>
      element.querySelector('progress').getBoundingClientRect().width / element.getBoundingClientRect().width);
    check('admin: project progress uses available width', progressRatio >= 0.75, progressRatio);

    await visit('/worker/tasks');
    await browserPage.getByRole('button', { name: 'Inspect slab reinforcement', exact: true }).first().click();
    const notes = browserPage.locator('dialog[open] .wk-task-notes');
    await notes.evaluate(element => element.textContent = 'Check reinforcement.\nRecord the inspection result.');
    check('worker: multiline task notes preserve line breaks',
      await notes.evaluate(element => ['pre-wrap', 'pre-line', 'break-spaces'].includes(getComputedStyle(element).whiteSpace)));

    await visit('/client/requests');
    await browserPage.getByRole('button', { name: 'Annex Warehouse Foundation', exact: true }).click();
    await browserPage.getByRole('button', { name: 'Cancel request', exact: true }).click();
    await browserPage.locator('dialog[open]').last().getByRole('button', { name: 'Confirm', exact: true }).click();
    const rejected = browserPage.locator('.ad-badge').filter({ hasText: /^(Rejected|Cancelled)$/ });
    check('client: rejected records have a danger status', await rejected.count() > 0 && await rejected.evaluateAll(items => items.every(item => item.classList.contains('red'))));

    await visit('/admin', 768, 490);
    await browserPage.getByRole('textbox', { name: 'Search workspace', exact: true }).fill('r');
    const searchGeometry = await browserPage.locator('.ad-search-results').evaluate(element => ({
      bottom: element.getBoundingClientRect().bottom,
      viewport: innerHeight,
      scrollable: getComputedStyle(element).overflowY === 'auto',
    }));
    check('header: search results stay reachable in a short viewport',
      searchGeometry.bottom <= searchGeometry.viewport && searchGeometry.scrollable, searchGeometry);
    await browserPage.getByRole('textbox', { name: 'Search workspace', exact: true }).fill('');
    await browserPage.setViewportSize({ width: 1440, height: 900 });
    await browserPage.locator('.ad-profile summary b').evaluate(element => element.textContent = 'LongAccountName'.repeat(15));
    check('header: long account names do not widen the page', await browserPage.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    return { passed: checks.filter(item => item.passed).length, total: checks.length, failures: checks.filter(item => !item.passed) };
  } finally {
    await browserPage.close();
  }
}
