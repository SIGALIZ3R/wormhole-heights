import { expect, test } from '@playwright/test';

interface Peek { active: string; players: { id: string; x: number; y: number; z: number; grounded: boolean }[] }
const peek = (page: import('@playwright/test').Page): Promise<Peek> =>
  page.evaluate(() => { const w = (window as unknown as { __wh: Peek }).__wh; return { active: w.active, players: w.players }; });

test('boot in the garage, walk out, switch character', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('active-name')).toHaveText('Doc Hank');
  const before = await peek(page);
  expect(before.players[0]!.x).toBeCloseTo(13, 0);

  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  const after = await peek(page);
  expect(after.players[0]!.z).toBeGreaterThan(before.players[0]!.z + 5);
  // The companion tags along.
  expect(after.players[1]!.z).toBeGreaterThan(before.players[1]!.z + 2);

  await page.keyboard.press('Tab');
  await expect(page.getByTestId('active-name')).toHaveText('Leo');
  expect((await peek(page)).active).toBe('leo');
});
