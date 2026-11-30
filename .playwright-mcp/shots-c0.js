async (page) => {
  const tag = 'after';
  const base = 'http://localhost:5174/dominos-crm/#';
  const dir = 'C:/Users/Alon/Desktop/Projects/dominos-crm/.impeccable/critique/shots/phase-c0/';
  const screens = [
    ['board', '/board', null],
    ['report-summary', '/reports/summary', null],
    ['report-period', '/reports/period?tab=summary', null],
    ['exceptions', '/exceptions', null],
    ['customer-monthly', '/customers/c2', /חודשי/],
    ['month-close', '/reports/close?m=2026-11', 'נעילה'],
  ];
  const done = [];
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    for (const [name, path, click] of screens) {
      await page.goto(base + path); await page.waitForTimeout(1600);
      if (click instanceof RegExp) await page.getByRole('tab', { name: click }).first().click().catch(() => {});
      else if (click) await page.getByText(click, { exact: true }).first().click().catch(() => {});
      await page.waitForTimeout(700);
      const f = `${dir}${tag}-${name}-${w}.png`;
      await page.screenshot({ path: f, fullPage: true });
      done.push(f);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  return done.length;
}
