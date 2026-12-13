import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Every page, in light and dark, must have no WCAG 2.1 A/AA violations that axe-core can detect.
// axe finds roughly half of real accessibility problems (contrast, names, roles, landmarks, ARIA);
// keyboard use and screen-reader wording still need a person.
const PAGES = [
  { path: './', heading: 'Live floor map' },
  { path: './#/garages', heading: 'Garages' },
  { path: './#/reservations', heading: 'Reservations' },
  { path: './#/analytics', heading: 'Occupancy by hour' },
  { path: './#/simulator', heading: 'Sensor simulator' },
  { path: './#/check-in', heading: 'Check in' },
  { path: './#/about', heading: 'About ParkPulse' },
  { path: './#/admin', heading: 'Admin' },
] as const;

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
});

/** Clicks the first space of row B on the floor map (the seed's layout; see parkpulse.spec.ts). */
async function openSpaceDialog(page: Page): Promise<void> {
  const map = page.locator('.konvajs-content');
  const box = await map.boundingBox();
  if (!box) throw new Error('floor map not rendered');
  const scale = box.width / 1000;
  await map.click({ position: { x: (80 + 26) * scale, y: (230 + 45) * scale } });
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  // A readable failure: rule, impact and the first few offending elements.
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
  }));
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    for (const { path, heading } of PAGES) {
      test(`${heading} page`, async ({ page }) => {
        await page.goto(path);
        await expect(
          page.getByRole('heading', { name: heading, exact: true }).first(),
        ).toBeVisible();
        // Let lazy content and the first live update settle.
        await page.waitForLoadState('networkidle');
        expect(await violations(page)).toEqual([]);
      });
    }

    test('space dialog', async ({ page }) => {
      await page.goto('./');
      await expect(page.getByRole('heading', { name: 'Live floor map' })).toBeVisible();
      await openSpaceDialog(page);
      expect(await violations(page)).toEqual([]);
    });
  });
}
