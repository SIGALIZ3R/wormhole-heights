import { expect, test, type Page } from '@playwright/test';

interface P { id: string; x: number; y: number; z: number; grounded: boolean; riding: string | null; effects: string[]; dim: string; portals: number; weapon: string }
interface Peek { active: string; coop: boolean; mission: number; players: P[] }
type Wh = Peek & { warp(i: number, x: number, y: number, z: number): void; look(yaw: number, pitch: number): void };

const peek = (page: Page): Promise<Peek> =>
  page.evaluate(() => { const w = (window as unknown as { __wh: Peek }).__wh; return { active: w.active, coop: w.coop, mission: w.mission, players: w.players }; });
const warp = (page: Page, i: number, x: number, y: number, z: number): Promise<void> =>
  page.evaluate(([i, x, y, z]) => (window as unknown as { __wh: Wh }).__wh.warp(i!, x!, y!, z!), [i, x, y, z]);
const look = (page: Page, yaw: number, pitch: number): Promise<void> =>
  page.evaluate(([yaw, pitch]) => (window as unknown as { __wh: Wh }).__wh.look(yaw!, pitch!), [yaw, pitch]);

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('active-name').first()).toHaveText('Doc Hank');
}

test('boot in the garage, walk out, switch character', async ({ page }) => {
  await boot(page);
  const before = await peek(page);
  expect(before.players[0]!.x).toBeCloseTo(13, 0);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2000);
  await page.keyboard.up('KeyW');
  const after = await peek(page);
  expect(after.players[0]!.z).toBeGreaterThan(before.players[0]!.z + 4);
  expect(after.players[1]!.z).toBeGreaterThan(before.players[1]!.z + 2); // the companion tags along

  await page.keyboard.press('Tab');
  await expect(page.getByTestId('active-name').first()).toHaveText('Leo');
  const swapped = await peek(page);
  expect(swapped.active).toBe('leo');
  expect(swapped.mission).toBe(1); // the first mission is "switch character"
});

test('board the saucer, fly up, get out', async ({ page }) => {
  await boot(page);
  await warp(page, 0, 5.5, 0.3, 10.2);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe('saucer');
  await page.keyboard.down('Space');
  await page.waitForTimeout(2500);
  await page.keyboard.up('Space');
  const up = await peek(page);
  expect(up.players[0]!.y).toBeGreaterThan(12);
  expect(up.players[1]!.riding).toBe('saucer'); // the companion came along
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBeNull();
});

test('fire two portals and walk through', async ({ page }) => {
  await boot(page);
  await warp(page, 0, 0, 0.2, 60);
  await warp(page, 1, 3, 0.2, 60);
  await look(page, 0, 0.5); // looking along +z, down at the grass ahead
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyF', { delay: 250 });
  await expect.poll(async () => (await peek(page)).players[0]!.portals).toBe(1);
  await look(page, Math.PI, 0.3); // the far end goes well behind you
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyG', { delay: 250 });
  await expect.poll(async () => (await peek(page)).players[0]!.portals).toBe(2);
  await look(page, 0, 0.3);
  await page.keyboard.down('KeyW');
  // Walking forward (+z) only ever increases z, unless the first portal throws you back to the second one behind you.
  const trail = await page.evaluate(async () => {
    const w = (window as unknown as { __wh: { players: { z: number }[] } }).__wh;
    const zs: number[] = [];
    for (let i = 0; i < 160; i++) {
      await new Promise((r) => setTimeout(r, 50));
      zs.push(Math.round(w.players[0]!.z * 10) / 10);
    }
    return zs;
  });
  const jumpedBack = trail.some((z, i) => i > 0 && z < trail[i - 1]! - 0.8);
  expect(jumpedBack, trail.join(' ')).toBe(true);
  await page.keyboard.up('KeyW');
});

test('take an item and feel it; dial the portal gun to a pocket dimension', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('KeyQ', { delay: 60 });
  await expect(page.locator('[data-effect="brew"]')).toBeVisible();
  expect((await peek(page)).players[0]!.effects).toContain('brew');

  await warp(page, 0, 0, 0.2, 60);
  await look(page, 0, 0.5);
  // Dial stops: nine town places, then the three dimensions; the first dimension is the eighth press.
  const kit = page.getByTestId('kit').first();
  for (let i = 0; i < 12 && !(await kit.textContent())!.includes('Candy Wasteland'); i++) {
    const was = await kit.textContent();
    await page.keyboard.press('KeyZ', { delay: 60 });
    await expect(kit).not.toHaveText(was!);
  }
  await expect(kit).toContainText('Candy Wasteland');
  await page.keyboard.press('KeyF', { delay: 250 });
  await expect.poll(async () => (await peek(page)).players[0]!.portals).toBe(2);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await peek(page)).players[0]!.dim, { timeout: 8000 }).toBe('Candy Wasteland');
  await page.keyboard.up('KeyW');
});

test('two-player split-screen', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('Digit2', { delay: 60 });
  await expect.poll(async () => (await peek(page)).coop).toBe(true);
  await expect(page.getByTestId('active-name')).toHaveText(['Doc Hank', 'Leo']);
  // Player two on the shared keyboard walks on their own.
  const before = (await peek(page)).players[1]!;
  await page.keyboard.down('KeyI');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyI');
  const after = (await peek(page)).players[1]!;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(2);
  await page.keyboard.press('KeyP', { delay: 60 });
  await expect(page.getByTestId('pause')).toBeVisible();
});

test('weapon wheel, a found weapon, the story card and Esc to pause', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('mission').first()).toContainText('Story', { timeout: 30_000 }); // after the opening lines
  await page.evaluate(() => (window as unknown as { __wh: { give(id: string): void } }).__wh.give('scatter'));
  expect((await peek(page)).players[0]!.weapon).toBe('scatter');
  // A quick tap of X steps to the next weapon; holding it opens the wheel.
  await page.keyboard.press('KeyX', { delay: 60 });
  await expect.poll(async () => (await peek(page)).players[0]!.weapon).not.toBe('scatter');
  await page.keyboard.down('KeyX');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(1);
  await page.keyboard.up('KeyX');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(0);
  await page.keyboard.press('Escape', { delay: 60 });
  await expect(page.getByTestId('pause')).toBeVisible();
});
