// Run with Playwright MCP browser_run_code_unsafe({ filename: <absolute path> }).
// Uses the local development preview on port 5173; no service mutations.
async (page) => {
  const p = await page.context().newPage();
  const checks = [];
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  const check = (name, passed, detail) => checks.push({ name, passed, ...(passed ? {} : { detail }) });
  const visit = async (path, width = 375) => {
    await p.setViewportSize({ width, height: 812 });
    await p.goto('http://127.0.0.1:5173' + path);
    await p.waitForLoadState('networkidle');
    await p.locator('.logo-intro').waitFor({ state: 'hidden' });
  };
  const enlargeText = () => p.evaluate(() => {
    const elements = [...document.querySelectorAll('main *')].filter(element =>
      !element.closest('svg') && [...element.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim()));
    const sizes = elements.map(element => parseFloat(getComputedStyle(element).fontSize));
    elements.forEach((element, index) => element.style.fontSize = sizes[index] * 2 + 'px');
  });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await visit('/engineer/tasks');
    await p.getByRole('button', { name: 'Finish stair landing', exact: true }).click();
    check('engineer: on-hold task description remains readable',
      await p.locator('dialog[open]').getByRole('heading', { name: 'Task description', exact: true }).count() === 1);
    check('engineer: on-hold task has no edit controls',
      await p.locator('dialog[open] textarea,dialog[open] button[type="submit"]').count() === 0);
    await p.keyboard.press('Escape');
    await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    await p.locator('.ad-profile > summary').click();
    await p.getByRole('button', { name: 'ENG-04 · Lina Ali', exact: true }).click();
    await p.getByRole('button', { name: 'Hand over site office', exact: true }).click();
    check('engineer: completed project task description remains readable',
      await p.locator('dialog[open]').getByRole('heading', { name: 'Task description', exact: true }).count() === 1);
    check('engineer: completed project task has no edit controls',
      await p.locator('dialog[open] textarea,dialog[open] button[type="submit"]').count() === 0);

    for (const role of ['admin', 'client', 'engineer', 'supplier', 'worker']) {
      for (const width of [320, 375]) {
        await visit('/' + role + '/profile', width);
        await enlargeText();
        const identity = await p.locator('.acct-identity').evaluate(element => {
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          const style = getComputedStyle(element);
          const photo = element.querySelector('.acct-photo').getBoundingClientRect();
          const available = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - photo.width - parseFloat(style.columnGap);
          const wordsFit = [...element.querySelectorAll('h2,small')].every(text => {
            const font = getComputedStyle(text);
            context.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily;
            const longest = Math.max(...text.textContent.split(/\s+/).map(word => context.measureText(word).width));
            return text.getBoundingClientRect().width >= Math.min(longest, available) - 2;
          });
          const badge = element.querySelector('.acct-badge').getBoundingClientRect();
          const bounds = element.getBoundingClientRect();
          return { wordsFit, badgeInside: badge.left >= bounds.left && badge.right <= bounds.right, overflow: element.scrollWidth - element.clientWidth };
        });
        check(role + ': account identity remains readable at ' + width + 'px and 200% text', identity.wordsFit && identity.badgeInside && identity.overflow <= 1, identity);
      }
    }

    for (const path of ['/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/auth/reset-password']) {
      for (const width of [320, 375, 768, 1440]) {
        await visit(path, width);
        await enlargeText();
        const heading = await p.locator('h1').evaluate(element => ({
          overflow: element.scrollWidth - element.clientWidth,
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        check(path + ': heading is not clipped at ' + width + 'px and 200% text', heading.overflow <= 1 && heading.pageOverflow <= 1, heading);
      }
    }
    await visit('/admin/payments', 320);
    await p.locator('main .wasla-link').first().click();
    await p.getByRole('button', { name: 'View payment verification summary', exact: true }).click();
    const summary = p.locator('.ad-payment-summary,.ad-receipt-svg');
    for (const [width, direction] of [320, 375, 768, 1440].flatMap(width => [[width, 'ltr'], [width, 'rtl']])) {
      await p.setViewportSize({ width, height: 812 });
      await p.locator('html').evaluate((root, dir) => root.dir = dir, direction);
      const payment = await summary.evaluate(element => {
        const reference = 'PAY-' + 'R'.repeat(96);
        const supplier = 'Northline Construction and Industrial Supplies '.repeat(4).slice(0, 150);
        if (element instanceof SVGElement) {
          const lines = element.querySelectorAll('text');
          lines[2].textContent = reference + ' · OF-042';
          lines[3].textContent = '27 Nov 2026 · ' + supplier;
          const scale = element.getBoundingClientRect().width / element.viewBox.baseVal.width;
          return { clipped: [...lines].some(line => line.getBBox().x + line.getBBox().width > element.viewBox.baseVal.width), smallestText: Math.min(...[...lines].map(line => parseFloat(getComputedStyle(line).fontSize) * scale)) };
        }
        const values = element.querySelectorAll('dd');
        values[0].textContent = reference;
        values[3].textContent = supplier;
        return { clipped: element.scrollWidth > element.clientWidth + 1 || [...values].some(value => value.scrollWidth > value.clientWidth + 1), smallestText: Math.min(...[...values].map(value => parseFloat(getComputedStyle(value).fontSize))) };
      });
      check('admin: payment summary stays readable with maximum-length fields at ' + width + 'px ' + direction, !payment.clipped && payment.smallestText >= 12, payment);
    }
    await p.getByRole('button', { name: 'Hide payment verification summary', exact: true }).click();
    check('admin: payment summary can still be collapsed', await summary.count() === 0);
    return { total: checks.length, passed: checks.filter(item => item.passed).length, failures: checks.filter(item => !item.passed), errors };
  } finally { await p.close(); }
}
