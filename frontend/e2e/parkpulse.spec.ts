import { expect, test, type Locator, type Page } from '@playwright/test';

// The seed's floor plan (V2): 52 x 90 spaces from x = 80, one every 56 map units, in four rows.
const ROW_Y = { A: 40, B: 230, C: 320, D: 510 } as const;
const MAP_WIDTH = 1000;

test.beforeEach(async ({ page }) => {
  // Keep the run hermetic: the garage map's OpenStreetMap tiles are not needed.
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
});

async function clickSpace(page: Page, row: keyof typeof ROW_Y, n: number): Promise<void> {
  const map = page.locator('.konvajs-content');
  const box = await map.boundingBox();
  if (!box) throw new Error('floor map not rendered');
  const scale = box.width / MAP_WIDTH;
  await map.click({
    position: { x: (80 + (n - 1) * 56 + 26) * scale, y: (ROW_Y[row] + 45) * scale },
  });
}

/** Tries the spaces of row B until a free one opens the reserve dialog. */
async function openReserveDialog(page: Page): Promise<Locator> {
  for (let n = 1; n <= 15; n++) {
    await clickSpace(page, 'B', n);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    if (await dialog.getByRole('heading', { name: /^Reserve / }).isVisible()) return dialog;
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
  throw new Error('no free space in row B');
}

async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name }).click();
}

test('reserve a space, pay for it and check in with the pass', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Live floor map' })).toBeVisible();

  // Pause the demo simulator, so its cars cannot arrive for our reservation first.
  await openTab(page, 'Simulator');
  await page.getByLabel('Running').click();
  await expect(page.getByLabel('Paused')).toBeVisible();
  await openTab(page, 'Live map');

  const dialog = await openReserveDialog(page);
  await dialog.getByLabel('Driver name').fill('Asha Verma');
  await dialog.getByLabel('Number plate').fill('UP16AB1234');
  await expect(dialog.getByLabel('Price')).toContainText('₹');
  await dialog.getByRole('button', { name: 'Reserve' }).click();

  const toast = page.getByRole('alert').filter({ hasText: 'is held for UP16AB1234' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'View' }).click();
  await expect(page).toHaveURL(/#\/reservations\?plate=UP16AB1234/);

  await page.getByRole('button', { name: /^Pay ₹/ }).click();
  const payDialog = page.getByRole('dialog');
  await payDialog.getByRole('button', { name: /^Pay ₹/ }).click();
  await expect(page.getByRole('link', { name: 'Receipt' })).toBeVisible();

  await page.getByRole('button', { name: 'Pass' }).click();
  const code = (await page.getByLabel('Check-in code').innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await page.keyboard.press('Escape');

  await openTab(page, 'Check in');
  await page.getByLabel('Pass code').fill(code);
  await page.getByLabel('Pass code').press('Enter');
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(page.getByText(/Checked in\. Welcome!/)).toBeVisible();
});

test('switch garage, see its EV chargers and the garage list', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('combobox', { name: 'Garage' }).click();
  await page.getByRole('option', { name: 'Cyber Hub, Gurugram' }).click();

  await expect(page.getByRole('banner')).toContainText('Cyber Hub, Gurugram');
  await expect(page.getByRole('heading', { name: 'EV chargers' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'EV chargers' }).getByRole('listitem')).toHaveCount(
    5,
  );

  await openTab(page, 'Garages');
  for (const name of ['Central Plaza', 'Cyber Hub', 'Connaught Place']) {
    await expect(page.getByLabel(name, { exact: true })).toContainText('spaces free');
  }
  await page
    .getByLabel('Connaught Place', { exact: true })
    .getByRole('button', { name: 'Open live map' })
    .click();
  await expect(page.getByRole('banner')).toContainText('Connaught Place, New Delhi');
});

test('the analytics page forecasts the coming hours', async ({ page }) => {
  await page.goto('./#/analytics');
  await expect(page.getByRole('heading', { name: 'Next 12 hours' })).toBeVisible();
  await expect(page.getByText(/% full now\./)).toBeVisible();
});

test('a taken space can be watched from the bell menu', async ({ page }) => {
  await page.goto('./');
  // Row A space 1 starts occupied in the seed; if the simulator freed it, try its neighbours.
  for (let n = 1; n <= 15; n++) {
    await clickSpace(page, 'A', n);
    const dialog = page.getByRole('dialog');
    const watch = dialog.getByRole('button', { name: 'Notify me when free' });
    if (await watch.isVisible()) {
      await watch.click();
      break;
    }
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: /^Alerts/ }).click();
  await expect(page.getByText('Watching for a free space')).toBeVisible();
});

test('is installable: manifest and service worker', async ({ page }) => {
  await page.goto('./');
  const manifest = await page.request.get('manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({ short_name: 'ParkPulse', display: 'standalone' });
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toMatch(/\/parkpulse\/$/);
});
