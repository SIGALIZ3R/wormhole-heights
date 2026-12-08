import { expect, test, type Page } from '@playwright/test';

interface P { id: string; x: number; y: number; z: number; grounded: boolean; riding: string | null; effects: string[]; dim: string; portals: number; weapon: string; dest: string }
interface Peek { active: string; coop: boolean; mission: number; players: P[]; npcs: number; blasts: number; seats: number }
interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
interface Spot { name?: string; x: number; z: number; yaw: number }
interface Wh extends Peek {
  warp(i: number, x: number, y: number, z: number): void; look(yaw: number, pitch: number): void;
  give(id: string): void; fire(): void; setDest(id: string): void; dests: string[];
  nearest(i: number, kind?: string): { kind: string; x: number; y: number; z: number; dist: number } | null;
  aimAt(x: number, y: number, z: number): void; solidAt(x: number, y: number, z: number, r?: number, h?: number): number;
  indoors(i: number): boolean; road(x: number, z: number): boolean; spawn(kind: string, x: number, z: number): void;
  ends: { a: { x: number; z: number } | null; b: { x: number; z: number } | null }[];
  doors: Spot[]; homes: Spot[]; benches: Spot[]; parked: Box[]; rides: { kind: string; x: number; y: number; z: number }[];
}
/** The game's peek object, as the page sees it (only inside page.evaluate). */
declare const __wh: Wh;

const peek = (page: Page): Promise<Peek> =>
  page.evaluate(() => { const w = (window as unknown as { __wh: Peek }).__wh; return { active: w.active, coop: w.coop, mission: w.mission, players: w.players, npcs: w.npcs, blasts: w.blasts, seats: w.seats }; });
const warp = (page: Page, i: number, x: number, y: number, z: number): Promise<void> =>
  page.evaluate(([i, x, y, z]) => (window as unknown as { __wh: Wh }).__wh.warp(i!, x!, y!, z!), [i, x, y, z]);
const look = (page: Page, yaw: number, pitch: number): Promise<void> =>
  page.evaluate(([yaw, pitch]) => (window as unknown as { __wh: Wh }).__wh.look(yaw!, pitch!), [yaw, pitch]);
/** Holds a key down for a while. */
const hold = async (page: Page, key: string, ms: number): Promise<void> => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };

/** A field north of Dull Street with nothing on it: room to fire portals and to shoot. */
const FIELD = { x: -118, z: -40 };

async function boot(page: Page, button = 'start'): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId(button).click();
  await expect(page.getByTestId('active-name').first()).toHaveText('Mick');
}
/** Both heroes to the empty field, Mick looking along +z. */
async function toField(page: Page, pitch = 0.5): Promise<void> {
  expect(await page.evaluate(([x, z]) => (window as unknown as { __wh: Wh }).__wh.solidAt(x!, -1, z!, 9, 6), [FIELD.x, FIELD.z]), 'the field is no longer empty').toBe(0);
  await warp(page, 0, FIELD.x, 0.2, FIELD.z);
  await warp(page, 1, FIELD.x + 3, 0.2, FIELD.z - 2);
  await look(page, 0, pitch);
  await page.waitForTimeout(300);
}

test('boot in the garage, walk out, switch character', async ({ page }) => {
  await boot(page);
  const before = await peek(page);
  expect(before.players[0]!.x).toBeCloseTo(13, 0);
  expect(before.players.map((p) => p.id)).toEqual(['mick', 'forty']);
  expect(before.npcs, 'the town is populated').toBeGreaterThan(40);
  await hold(page, 'KeyW', 2000);
  const after = await peek(page);
  expect(after.players[0]!.z).toBeGreaterThan(before.players[0]!.z + 4);
  expect(after.players[1]!.z).toBeGreaterThan(before.players[1]!.z + 2); // the companion tags along

  await page.keyboard.press('Tab');
  await expect(page.getByTestId('active-name').first()).toHaveText('Forty');
  const swapped = await peek(page);
  expect(swapped.active).toBe('forty');
  expect(swapped.mission).toBe(1); // the first mission is "switch character"
});

test('board the saucer, fly up, get out', async ({ page }) => {
  await boot(page);
  await warp(page, 0, 5.5, 0.3, 10.2);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe('saucer');
  await hold(page, 'Space', 2500);
  const up = await peek(page);
  expect(up.players[0]!.y).toBeGreaterThan(12);
  expect(up.players[1]!.riding).toBe('saucer'); // the companion came along
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBeNull();
});

test('ride the broomstick by the garage up into the air', async ({ page }) => {
  await boot(page);
  const broom = await page.evaluate(() => __wh.rides.find((r) => r.kind === 'broom' && Math.hypot(r.x, r.z) < 40)!);
  expect(broom, 'a broom waits on the home lot').toBeTruthy();
  await warp(page, 0, broom.x - 0.9, 0.3, broom.z - 0.6);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe('broom');
  await hold(page, 'Space', 2000);
  expect((await peek(page)).players[0]!.y).toBeGreaterThan(8);
  // And forwards: a broom is for going places.
  const from = (await peek(page)).players[0]!;
  await hold(page, 'KeyW', 1500);
  const to = (await peek(page)).players[0]!;
  expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(6);
});

test('fire two portals and walk through', async ({ page }) => {
  await boot(page);
  await toField(page); // looking along +z, down at the grass ahead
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

test('take an item and feel it; tap Z to dial another world, fire once, walk in', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('KeyQ', { delay: 60 });
  await expect(page.locator('[data-effect="brew"]')).toBeVisible();
  expect((await peek(page)).players[0]!.effects).toContain('brew');

  await toField(page);
  // Each tap of Z steps the gun to the next destination: the linked pair, home, then the three worlds.
  const kit = page.getByTestId('kit').first();
  for (let i = 0; i < 12 && !(await kit.textContent())!.includes('Candy Wasteland'); i++) {
    const was = await kit.textContent();
    await page.keyboard.press('KeyZ', { delay: 60 });
    await expect(kit).not.toHaveText(was!);
  }
  await expect(kit).toContainText('Candy Wasteland');
  await page.keyboard.press('KeyF', { delay: 250 });
  await expect.poll(async () => (await peek(page)).players[0]!.portals).toBe(2);
  // The brew makes for a crooked walk: keep heading for the door.
  await page.keyboard.down('KeyW');
  await expect.poll(async () => page.evaluate(() => {
    const p = __wh.players[0]!, door = __wh.ends[0]!.a;
    if (door && !p.dim) __wh.look(Math.atan2(door.x - p.x, door.z - p.z), 0.3);
    return p.dim;
  }), { timeout: 10_000, intervals: [100] }).toBe('Candy Wasteland');
  await page.keyboard.up('KeyW');
});

test('the destination wheel: pick a world, one shot opens the way there', async ({ page }) => {
  await boot(page);
  await toField(page);
  // Holding Z opens the wheel with every destination on it, each with its own icon; the academy is one of them.
  await page.keyboard.down('KeyZ');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(1);
  const dests = await page.evaluate(() => __wh.dests);
  expect(dests.length).toBeGreaterThanOrEqual(9);
  await expect(page.locator('.wh-wheel.on g.w')).toHaveCount(dests.length);
  await expect(page.locator('.wh-wheel.on')).toContainText('Thistlewick');
  await page.keyboard.up('KeyZ');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(0);

  const moon = dests.find((d) => d.includes('Moon'))!;
  expect(moon).toBeTruthy();
  await page.evaluate((id) => __wh.setDest(id), moon);
  expect((await peek(page)).players[0]!.dest).toBe(moon);
  await look(page, 0, 0.5);
  await page.waitForTimeout(400);
  await page.evaluate(() => __wh.fire());
  await expect.poll(async () => (await peek(page)).players[0]!.portals).toBe(2);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await peek(page)).players[0]!.dim, { timeout: 8000 }).toBe('Low-Gravity Moon');
  await page.keyboard.up('KeyW');
});

test('two players with no gamepad: the 2 players button, shared keyboard, two views', async ({ page }) => {
  await boot(page, 'start-coop');
  await expect.poll(async () => (await peek(page)).coop).toBe(true);
  expect((await peek(page)).seats).toBe(2);
  await expect(page.getByTestId('active-name')).toHaveText(['Mick', 'Forty']);
  // Player two on the right-hand keys walks on their own; player one stays put.
  const before = await peek(page);
  await hold(page, 'KeyI', 1200);
  const after = await peek(page);
  expect(Math.hypot(after.players[1]!.x - before.players[1]!.x, after.players[1]!.z - before.players[1]!.z)).toBeGreaterThan(2);
  expect(Math.hypot(after.players[0]!.x - before.players[0]!.x, after.players[0]!.z - before.players[0]!.z)).toBeLessThan(0.5);
  // And player one's keys leave player two alone.
  await hold(page, 'KeyW', 1000);
  const last = await peek(page);
  expect(Math.hypot(last.players[0]!.x - after.players[0]!.x, last.players[0]!.z - after.players[0]!.z)).toBeGreaterThan(2);
  expect(Math.hypot(last.players[1]!.x - after.players[1]!.x, last.players[1]!.z - after.players[1]!.z)).toBeLessThan(0.5);
  // Player two has a wheel of their own.
  await page.keyboard.down('Digit0');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(1);
  await page.keyboard.up('Digit0');
});

test('two-player split-screen with the 2 key, and back', async ({ page }) => {
  await boot(page);
  expect((await peek(page)).seats).toBe(1);
  await page.keyboard.press('Digit2', { delay: 60 });
  await expect.poll(async () => (await peek(page)).coop).toBe(true);
  expect((await peek(page)).seats).toBe(2);
  await expect(page.getByTestId('active-name')).toHaveText(['Mick', 'Forty']);
  const before = (await peek(page)).players[1]!;
  await hold(page, 'KeyI', 1200);
  const after = (await peek(page)).players[1]!;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(2);
  await page.keyboard.press('Digit2', { delay: 60 });
  await expect.poll(async () => (await peek(page)).coop).toBe(false);
  expect((await peek(page)).seats).toBe(1);
  await page.keyboard.press('KeyP', { delay: 60 });
  await expect(page.getByTestId('pause')).toBeVisible();
});

test('weapon wheel with an icon per weapon, a found weapon, the story card and Esc to pause', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('mission').first()).toContainText('Story', { timeout: 30_000 }); // after the opening lines
  await page.evaluate(() => __wh.give('scatter'));
  expect((await peek(page)).players[0]!.weapon).toBe('scatter');
  // A quick tap of X steps to the next weapon; holding it opens the wheel.
  await page.keyboard.press('KeyX', { delay: 60 });
  await expect.poll(async () => (await peek(page)).players[0]!.weapon).not.toBe('scatter');
  await page.keyboard.down('KeyX');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(1);
  // Nine weapons, nine wedges, and a drawn icon (not just a colour) in every one of them.
  const wedges = page.locator('.wh-wheel.on g.w');
  await expect(wedges).toHaveCount(9);
  const drawn = await wedges.evaluateAll((list) => list.map((w) => w.querySelectorAll('.ic path, .ic circle, .ic rect').length));
  expect(Math.min(...drawn), drawn.join(' ')).toBeGreaterThan(0);
  expect(new Set(await wedges.evaluateAll((list) => list.map((w) => w.querySelector('.ic')!.innerHTML))).size, 'every weapon has its own icon').toBe(9);
  await page.keyboard.up('KeyX');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(0);
  await page.keyboard.press('Escape', { delay: 60 });
  await expect(page.getByTestId('pause')).toBeVisible();
});

test('a creature that is shot dead explodes', async ({ page }) => {
  await boot(page);
  await toField(page, 0.1);
  await page.evaluate(([x, z]) => { __wh.spawn('human', x!, z! + 7); __wh.give('laser'); }, [FIELD.x, FIELD.z]);
  await page.waitForTimeout(500);
  const before = await peek(page);
  // Keep the crosshair on them and keep firing until they are gone.
  await expect.poll(async () => page.evaluate(() => {
    const w = __wh, n = w.nearest(0, 'human');
    if (n && n.dist < 12) { w.aimAt(n.x, n.y, n.z); w.fire(); }
    return w.blasts;
  }), { timeout: 15_000, intervals: [250] }).toBeGreaterThan(before.blasts);
  expect((await peek(page)).npcs).toBeLessThan(before.npcs);
});

test('walk in through the front door of a home and of the pizza place', async ({ page }) => {
  await boot(page);
  const spots = await page.evaluate(() => {
    const w = __wh, home = w.homes.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]!;
    return { home, pizza: w.doors.find((d) => d.name === 'Pizza place')! };
  });
  for (const [what, s] of Object.entries(spots)) {
    expect(s, what).toBeTruthy();
    await warp(page, 0, s.x, 0.3, s.z);
    await warp(page, 1, s.x - Math.sin(s.yaw) * 2.5, 0.3, s.z - Math.cos(s.yaw) * 2.5);
    await look(page, s.yaw, 0.2);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => __wh.indoors(0)), `${what}: starts outside`).toBe(false);
    await hold(page, 'KeyW', 900);
    await page.waitForTimeout(200);
    const p = (await peek(page)).players[0]!;
    const along = (p.x - s.x) * Math.sin(s.yaw) + (p.z - s.z) * Math.cos(s.yaw);
    expect(along, `${what}: walked in through the door`).toBeGreaterThan(2.5);
    expect(await page.evaluate(() => __wh.indoors(0)), `${what}: under its roof`).toBe(true);
  }
});

test('parked cars and benches are solid', async ({ page }) => {
  await boot(page);
  // A parked car with a clear run at its side, away from the traffic; and a bench with a clear run at its front.
  const runs = await page.evaluate(() => {
    const w = __wh, clear = (x: number, z: number): boolean => w.solidAt(x, 0, z, 0.7, 2) === 0 && !w.road(x, z);
    const out: { what: string; sx: number; sz: number; yaw: number }[] = [];
    for (const c of w.parked) {
      // Across its short side: from 2.6 m off the flank, straight at the middle of the car.
      const longX = c.w > c.d, half = Math.min(c.w, c.d) / 2;
      for (const s of [-1, 1]) {
        const nx = longX ? 0 : s, nz = longX ? s : 0, sx = c.x + nx * (half + 2.6), sz = c.z + nz * (half + 2.6);
        if (clear(sx, sz) && clear(c.x + nx * (half + 1.3), c.z + nz * (half + 1.3))) { out.push({ what: 'car', sx, sz, yaw: Math.atan2(-nx, -nz) }); break; }
      }
      if (out.length) break;
    }
    for (const b of w.benches) {
      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), sx = b.x + fx * 2.6, sz = b.z + fz * 2.6;
      if (clear(sx, sz) && clear(b.x + fx * 1.4, b.z + fz * 1.4)) { out.push({ what: 'bench', sx, sz, yaw: b.yaw + Math.PI }); break; }
    }
    return out;
  });
  expect(runs.map((r) => r.what)).toEqual(['car', 'bench']);
  for (const r of runs) {
    await warp(page, 0, r.sx, 0.3, r.sz);
    await warp(page, 1, r.sx - Math.sin(r.yaw) * 2, 0.3, r.sz - Math.cos(r.yaw) * 2);
    await look(page, r.yaw, 0.2);
    await page.waitForTimeout(300);
    await hold(page, 'KeyW', 1500);
    const p = (await peek(page)).players[0]!;
    const went = (p.x - r.sx) * Math.sin(r.yaw) + (p.z - r.sz) * Math.cos(r.yaw);
    // Started 2.6 m short of its flank (or of the seat) and walked for long enough to cover nine: a body 0.3 m wide stopped at its face.
    expect(went, `${r.what}: walked up to it`).toBeGreaterThan(0.8);
    expect(went, `${r.what}: stopped by it`).toBeLessThan(2.36);
    expect(p.y, `${r.what}: not standing on it`).toBeLessThan(0.6);
  }
});

test('the heroes\' own parked car is solid', async ({ page }) => {
  await boot(page);
  const car = await page.evaluate(() => __wh.rides.find((r) => r.kind === 'car')!);
  // From five metres south of it, straight at it for long enough to come out the far side if it were air.
  await warp(page, 0, car.x, 0.3, car.z + 5);
  await warp(page, 1, car.x + 6, 0.3, car.z + 8);
  await look(page, Math.PI, 0.2);
  await page.waitForTimeout(300);
  await hold(page, 'KeyW', 1800);
  const p = (await peek(page)).players[0]!;
  expect(p.z, 'walked up to the car').toBeLessThan(car.z + 4.5);
  expect(p.z, 'stopped by the car').toBeGreaterThan(car.z + 0.6);
  expect(p.y, 'not standing on it').toBeLessThan(0.6);
  const after = await page.evaluate(() => __wh.rides.find((r) => r.kind === 'car')!);
  expect(Math.hypot(after.x - car.x, after.z - car.z), 'the car stayed put').toBeLessThan(0.05);
});

test('Start over wipes the save', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('wormhole:save:v1')), { timeout: 20_000 }).not.toBeNull();
  await page.keyboard.press('KeyP');
  const reset = page.locator('[data-a="reset"]');
  await reset.click();
  await reset.click();
  await expect(page.getByTestId('start').first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wormhole:save:v1'))).toBeNull();
});
