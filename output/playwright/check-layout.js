async (page) => {
  for (const size of [{ width: 1920, height: 1080 }, { width: 390, height: 844 }, { width: 1440, height: 960 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const outside = await page.locator('.app-window:not([hidden])').evaluateAll(nodes => nodes.filter(node => {
      const r = node.getBoundingClientRect();
      return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
    }).map(node => node.getAttribute('aria-label')));
    if (outside.length) throw new Error('Window outside viewport at ' + size.width + ': ' + outside.join(', '));
  }
  await page.evaluate(() => localStorage.removeItem('undercity.windows.v2'));
  await page.reload();
  await page.screenshot({ path: 'output/playwright/desktop.png' });
  return { layout: 'All five windows stayed in bounds at 1920x1080, 390x844 and 1440x960', viewport: page.viewportSize() };
}
