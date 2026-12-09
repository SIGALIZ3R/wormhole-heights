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
const steps = (page: Page): Promise<number> => page.evaluate(() => (__wh as unknown as { steps: number }).steps);
/**
 * Holds a key for `ms` of the wall clock and, on a machine too slow to keep up, for longer: until the game itself has
 * lived through most of that time (60 steps a second), so a frame that takes a second does not swallow the whole hold.
 */
const hold = async (page: Page, key: string, ms: number): Promise<void> => {
  const from = await steps(page);
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  for (let i = 0; i < 80 && (await steps(page)) - from < ms * 0.06 * 0.85; i++) await page.waitForTimeout(100);
  await page.keyboard.up(key);
};

/** A field north of Dull Street with nothing on it: room to fire portals and to shoot. */
const FIELD = { x: -118, z: -40 };

async function boot(page: Page, button = 'start'): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId(button).click();
  await expect(page.getByTestId('active-name').first()).toHaveText('Bram');
}
/** Both heroes to the empty field, Bram looking along +z. */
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
  expect(before.players.map((p) => p.id)).toEqual(['bram', 'pip']);
  expect(before.npcs, 'the town is populated').toBeGreaterThan(40);
  await hold(page, 'KeyW', 2000);
  const after = await peek(page);
  expect(after.players[0]!.z).toBeGreaterThan(before.players[0]!.z + 4);
  expect(after.players[1]!.z).toBeGreaterThan(before.players[1]!.z + 2); // the companion tags along

  await page.keyboard.press('Tab');
  await expect(page.getByTestId('active-name').first()).toHaveText('Pip');
  const swapped = await peek(page);
  expect(swapped.active).toBe('pip');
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
  await expect(page.getByTestId('active-name')).toHaveText(['Bram', 'Pip']);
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
  await expect(page.getByTestId('active-name')).toHaveText(['Bram', 'Pip']);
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

test('V looks through the hero\'s own eyes, shoots where the crosshair is, and V goes back', async ({ page }) => {
  await boot(page);
  await toField(page, 0.1);
  type Cam = { eye: number[]; reach: number; view: string };
  const cam = (): Promise<Cam> => page.evaluate(() => (__wh as unknown as { cams: Cam[] }).cams[0]!);
  expect((await cam()).view).toBe('chase');
  await page.keyboard.press('KeyV', { delay: 60 });
  await expect.poll(async () => (await cam()).view).toBe('first');
  const me = (await peek(page)).players[0]!, c = await cam();
  // At the eyes: inside the hero's own footprint, about head high.
  expect(Math.hypot(c.eye[0]! - me.x, c.eye[2]! - me.z)).toBeLessThan(0.1);
  expect(c.eye[1]! - me.y).toBeGreaterThan(1.2);
  expect(c.eye[1]! - me.y).toBeLessThan(2.4);
  expect(c.reach).toBe(0);
  // Aiming and firing work as over the shoulder.
  await page.evaluate(([x, z]) => { __wh.spawn('human', x!, z! + 7); __wh.give('laser'); }, [FIELD.x, FIELD.z]);
  const before = await peek(page);
  await expect.poll(async () => page.evaluate(() => {
    const w = __wh, n = w.nearest(0, 'human');
    if (n && n.dist < 12) { w.aimAt(n.x, n.y, n.z); w.fire(); }
    return w.blasts;
  }), { timeout: 15_000, intervals: [250] }).toBeGreaterThan(before.blasts);
  await page.keyboard.press('KeyV', { delay: 60 });
  await expect.poll(async () => (await cam()).view).toBe('chase');
  await expect.poll(async () => (await cam()).reach).toBeGreaterThan(2);
});

test('drive a car into somebody: thrown limp, lands, lies there, gets up unhurt', async ({ page }) => {
  await boot(page);
  type Rag = { kind: string; x: number; y: number; z: number; rest: boolean; health: number };
  const rags = (): Promise<Rag[]> => page.evaluate(() => (__wh as unknown as { ragdolls: Rag[] }).ragdolls);
  // A parked car on a street near home with open road in front of its nose (as in 'steal a parked car').
  const pc = await page.evaluate(() => {
    const w = __wh as unknown as Streets;
    return w.parkedCars
      .filter((c) => w.road(c.x, c.z) && [9, 13, 16, 20].every((d) => w.solidAt(c.x + Math.sin(c.yaw) * d, c.y, c.z + Math.cos(c.yaw) * d, 1.2, 1.5) === 0))
      .sort((a, b) => Math.hypot(a.x, a.z - 30) - Math.hypot(b.x, b.z - 30))[0]!;
  });
  expect(pc, 'a parked car with open road ahead').toBeTruthy();
  const sx = pc.x + Math.cos(pc.yaw) * 1.6, sz = pc.z - Math.sin(pc.yaw) * 1.6;
  await warp(page, 0, sx, pc.y + 0.3, sz);
  await warp(page, 1, sx + Math.cos(pc.yaw) * 1.2, pc.y + 0.3, sz - Math.sin(pc.yaw) * 1.2);
  await look(page, pc.yaw, 0.25);
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe(pc.kind);
  // Somebody standing in the road 14 m ahead: followed by their own id from here on.
  type One = { kind: string; health: number; dead: boolean; rag: 'flying' | 'lying' | null };
  const id = await page.evaluate(([x, z, yaw]) => (__wh as unknown as { spawn(k: string, x: number, z: number): number }).spawn('human', x! + Math.sin(yaw!) * 14, z! + Math.cos(yaw!) * 14), [pc.x, pc.z, pc.yaw]);
  const one = (): Promise<One> => page.evaluate((i) => (__wh as unknown as { npc(i: number): One }).npc(i), id);
  const start = await one();
  expect(start.kind).toBe('human');
  expect(start.rag).toBeNull();
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await one()).rag, { timeout: 15_000, message: 'run over, they go limp' }).not.toBeNull();
  await page.keyboard.up('KeyW');
  expect((await rags()).length).toBeGreaterThan(0);
  await expect.poll(async () => (await one()).rag, { timeout: 10_000, message: 'comes to rest lying down' }).toBe('lying');
  await expect.poll(async () => (await one()).rag, { timeout: 15_000, message: 'gets up again' }).toBeNull();
  const up = await one();
  expect(up.dead).toBe(false);
  expect(up.health, 'unhurt').toBe(start.health);
});

test('at night the street lamps, porches, shop fronts, windows and car lights are on; by day they are off', async ({ page }) => {
  await boot(page);
  type Lights = { on: number; lamps: number; fronts: number; windows: number; cars: number; glowing: boolean };
  const lights = (): Promise<Lights> => page.evaluate(() => (__wh as unknown as { lights: Lights }).lights);
  // On Main Street downtown, where the traffic runs.
  await warp(page, 0, -60, 0.3, 60);
  await warp(page, 1, -58.5, 0.3, 59);
  await page.evaluate(() => { (__wh as unknown as { time: number }).time = 0; });
  await expect.poll(async () => (await lights()).glowing, { message: 'midnight: the lamps glow' }).toBe(true);
  const night = await lights();
  expect(night.on).toBe(1);
  expect(night.lamps).toBeGreaterThan(200);
  expect(night.fronts).toBeGreaterThan(80);
  expect(night.windows).toBeGreaterThan(100);
  await expect.poll(async () => (await lights()).cars, { timeout: 15_000, message: 'a traffic car has its lights on' }).toBeGreaterThan(0);
  await page.evaluate(() => { (__wh as unknown as { time: number }).time = 0.5; });
  await expect.poll(async () => (await lights()).glowing, { message: 'noon: the lamps are off' }).toBe(false);
  const day = await lights();
  expect(day.on).toBe(0);
  expect(day.cars).toBe(0);
});

test('drive a car through a bin or a cone: it is knocked flying and the car keeps going', async ({ page }) => {
  await boot(page);
  type Prop = { tag: string; kind: string; x: number; y: number; z: number };
  type Props = { standing: number; knocked: number; list: Prop[] };
  const props = (): Promise<Props> => page.evaluate(() => (__wh as unknown as { props: Props }).props);
  // Take a parked car (as in 'steal a parked car').
  const pc = await page.evaluate(() => {
    const w = __wh as unknown as Streets;
    return w.parkedCars.filter((c) => w.road(c.x, c.z)).sort((a, b) => Math.hypot(a.x, a.z - 30) - Math.hypot(b.x, b.z - 30))[0]!;
  });
  await warp(page, 0, pc.x + Math.cos(pc.yaw) * 1.6, pc.y + 0.3, pc.z - Math.sin(pc.yaw) * 1.6);
  await look(page, pc.yaw, 0.25);
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe(pc.kind);
  // A bin or a cone with a clear run-up of 14 m and open ground past it.
  const run = await page.evaluate(() => {
    const w = __wh as unknown as { props: Props; solidAt(x: number, y: number, z: number, r: number, h: number): number };
    for (const p of w.props.list.filter((q) => q.kind === 'bin' || q.kind === 'cone' || q.kind === 'wheelie')) for (let k = 0; k < 8; k++) {
      const yaw = (k * Math.PI) / 4, fx = Math.sin(yaw), fz = Math.cos(yaw);
      let clear = true;
      for (const d of [-16, -14, -12, -10, -8, -6, -4, -2.4, 2.4, 4, 6, 8, 10, 12, 14, 16, 18, 20]) if (w.solidAt(p.x + fx * d, p.y, p.z + fz * d, 1.3, 1.5) > 0) { clear = false; break; }
      if (clear) return { tag: p.tag, px: p.x, pz: p.z, x: p.x - fx * 14, z: p.z - fz * 14, yaw };
    }
    return null;
  });
  expect(run, 'a prop with a clear run-up').toBeTruthy();
  const before = await props();
  await page.evaluate(([x, z, yaw]) => (__wh as unknown as { warpRide(i: number, x: number, z: number, yaw: number): void }).warpRide(0, x!, z!, yaw!), [run!.x, run!.z, run!.yaw]);
  await look(page, run!.yaw, 0.25);
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await props()).list.some((p) => p.tag === run!.tag), { timeout: 15_000, message: 'knocked flying' }).toBe(false);
  const after = await props();
  expect(after.knocked).toBeGreaterThan(before.knocked);
  expect(after.standing).toBeLessThan(before.standing);
  // It drives on through where the prop stood, at speed and unhurt.
  const fx = Math.sin(run!.yaw), fz = Math.cos(run!.yaw);
  const past = async (): Promise<number> => { const c = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!); return (c.x - run!.px) * fx + (c.z - run!.pz) * fz; };
  await expect.poll(past, { timeout: 5_000, message: 'the car keeps going past the spot' }).toBeGreaterThan(4);
  const car = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!);
  await page.keyboard.up('KeyW');
  expect(Math.abs(car.speed), 'still moving').toBeGreaterThan(3);
  expect(car.health, 'and takes no damage from it').toBe(100);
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
  type Car = { x: number; y: number; z: number; yaw: number; len: number; wide: number; h: number };
  const car = await page.evaluate(() => (__wh.rides as unknown as (Car & { kind: string })[]).find((r) => r.kind === 'car')!);
  // Where a point is in the car's own frame: along its length (from its yaw) and across it.
  const local = (x: number, z: number): { along: number; across: number } => {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), dx = x - car.x, dz = z - car.z;
    return { along: dx * fx + dz * fz, across: dx * fz - dz * fx };
  };
  const inFootprint = (x: number, z: number, pad: number): boolean => { const l = local(x, z); return Math.abs(l.along) < car.len / 2 + pad && Math.abs(l.across) < car.wide / 2 + pad; };
  // From five metres south of it, straight at it.
  await warp(page, 0, car.x, 0.3, car.z + 5);
  await warp(page, 1, car.x + 6, 0.3, car.z + 8);
  await look(page, Math.PI, 0.2);
  await page.waitForTimeout(300);
  // Pushing on into it, the hero is stopped or climbs it (sim/climb.ts); what never happens is being anywhere in the
  // car's footprint at floor level. W is let go once the hero stands on top, so the case ends in front of it or up on it.
  await page.keyboard.down('KeyW');
  const from = await steps(page);
  let reached = false;
  for (;;) {
    const p = (await peek(page)).players[0]!;
    if (p.z < car.z + 4.5) reached = true;
    if (inFootprint(p.x, p.z, 0.25)) expect(p.y, `inside the car at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).toBeGreaterThan(0.5);
    if ((p.grounded && p.y > 0.5) || (await steps(page)) - from > 2500 * 0.06) break;
    await page.waitForTimeout(30);
  }
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  expect(reached, 'walked up to the car').toBe(true);
  const p = (await peek(page)).players[0]!;
  const inFront = !inFootprint(p.x, p.z, 0.25) && local(p.x, p.z).along * Math.sign(local(car.x, car.z + 5).along) > 0 && p.y < 0.5;
  const onTop = inFootprint(p.x, p.z, 0) && p.grounded && p.y > 0.5;
  expect(inFront || onTop, `ends in front of the car or on top of it (at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`).toBe(true);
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
  // The page reloads and rebuilds the world (town and city) before the title returns: as slow as a boot on a busy machine.
  await expect(page.getByTestId('start').first()).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => localStorage.getItem('wormhole:save:v1'))).toBeNull();
});

// --- Rides: flying off the ground, and every car on the street ---------------------------------------------------------
interface Ride { kind: string; x: number; y: number; z: number; yaw: number; speed: number; health: number; riders: number }
interface Streets {
  rides: Ride[]; parked: Box[]; traffic: Box[]; npcs: number; players: P[];
  cars: { id: number; kind: number; x: number; z: number; yaw: number; v: number; len: number; wide: number }[];
  parkedCars: { x: number; y: number; z: number; yaw: number; kind: string }[];
  streetCar(i: number): { kind: string; parked: boolean; id: number } | null;
  road(x: number, z: number): boolean; solidAt(x: number, y: number, z: number, r?: number, h?: number): number;
  warp(i: number, x: number, y: number, z: number): void; look(yaw: number, pitch: number): void;
}
const ROAD_CARS = ['sedan', 'hatchback', 'pickup', 'van', 'taxi', 'police', 'bus', 'icecream'];

test('getting on a broom is taking off, and a sink key that sticks cannot pin it down', async ({ page }) => {
  await boot(page);
  const broom = await page.evaluate(() => __wh.rides.find((r) => r.kind === 'broom' && Math.hypot(r.x, r.z) < 40)!);
  await warp(page, 0, broom.x - 0.9, 0.3, broom.z - 0.6);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe('broom');
  // No key held: it lifts itself clear of the lawn, so nobody sits on a broom that looks dead.
  await expect.poll(async () => (await page.evaluate((s) => (window as unknown as { __wh: Streets }).__wh.rides.find((r) => r.kind === s)!.y, 'broom')) - broom.y, { timeout: 8000 }).toBeGreaterThan(0.7);
  // A Mac never reports a key let go while Command is held (Cmd+C, a screenshot shortcut): C used to stay "held" for good,
  // and a held sink key cancelled Space. Here C goes down under Command and its key-up never comes.
  await page.keyboard.down('Meta');
  await page.keyboard.down('KeyC');
  await page.keyboard.up('Meta');
  const low = (await peek(page)).players[0]!.y;
  await hold(page, 'Space', 2000);
  expect((await peek(page)).players[0]!.y - low, 'Space climbs').toBeGreaterThan(8);
  await page.keyboard.up('KeyC');
  // The same with a plain C that is still down (two keys at once: the later one wins), and C still sinks afterwards.
  await page.keyboard.down('KeyC');
  await page.waitForTimeout(250);
  const mid = (await peek(page)).players[0]!.y;
  await hold(page, 'Space', 1200);
  expect((await peek(page)).players[0]!.y - mid, 'Space beats an older C').toBeGreaterThan(4);
  const high = (await peek(page)).players[0]!.y;
  await page.waitForTimeout(1200); // Space is up again, C is still held
  expect(high - (await peek(page)).players[0]!.y, 'C sinks').toBeGreaterThan(4);
  await page.keyboard.up('KeyC');
  // A broom goes where its rider looks: looking up and pushing on climbs with no climb key at all, level flight holds its height.
  await page.waitForTimeout(600);
  await look(page, 0, 0.24);
  const level = (await peek(page)).players[0]!;
  await hold(page, 'KeyW', 1000);
  const flown = (await peek(page)).players[0]!;
  expect(Math.abs(flown.y - level.y), 'level flight').toBeLessThan(1.5);
  expect(flown.z - level.z, 'it flies forward').toBeGreaterThan(8);
  await look(page, 0, -0.6);
  await hold(page, 'KeyW', 1500);
  expect((await peek(page)).players[0]!.y - flown.y, 'looking up climbs').toBeGreaterThan(6);
  // Swapping heroes in the air hands over the stick: the broom does not sink away under them.
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('active-name').first()).toHaveText('Pip');
  const handed = (await peek(page)).players[1]!.y;
  await hold(page, 'Space', 1200);
  expect((await peek(page)).players[1]!.y - handed, 'the other hero flies it').toBeGreaterThan(6);
});

test('steal a parked car and drive it', async ({ page }) => {
  await boot(page);
  // A car parked along a street near home, with open road in front of its nose.
  const pc = await page.evaluate(() => {
    const w = __wh as unknown as Streets;
    return w.parkedCars
      .filter((c) => w.road(c.x, c.z) && w.solidAt(c.x + Math.sin(c.yaw) * 9, c.y, c.z + Math.cos(c.yaw) * 9, 1.2, 1.5) === 0 && w.solidAt(c.x + Math.sin(c.yaw) * 16, c.y, c.z + Math.cos(c.yaw) * 16, 1.2, 1.5) === 0)
      .sort((a, b) => Math.hypot(a.x, a.z - 30) - Math.hypot(b.x, b.z - 30))[0]!;
  });
  expect(pc, 'a parked car on a street').toBeTruthy();
  expect(ROAD_CARS).toContain(pc.kind);
  const before = await page.evaluate(() => ({ parked: (__wh as unknown as Streets).parked.length, rides: (__wh as unknown as Streets).rides.length }));
  expect(await page.evaluate(([x, y, z]) => (__wh as unknown as Streets).solidAt(x!, y!, z!, 0.3, 1), [pc.x, pc.y, pc.z]), 'solid while parked').toBeGreaterThan(0);
  // Stand at its left-hand door, the companion a step away.
  const sx = pc.x + Math.cos(pc.yaw) * 1.6, sz = pc.z - Math.sin(pc.yaw) * 1.6;
  await warp(page, 0, sx, pc.y + 0.3, sz);
  await warp(page, 1, sx + Math.cos(pc.yaw) * 1.2, pc.y + 0.3, sz - Math.sin(pc.yaw) * 1.2);
  await look(page, pc.yaw, 0.25);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (__wh as unknown as Streets).streetCar(0))).toMatchObject({ kind: pc.kind, parked: true });
  await expect(page.locator('.wh-prompt').first()).toContainText('take');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe(pc.kind);
  await expect.poll(async () => (await peek(page)).players[1]!.riding, { message: 'the companion takes the passenger seat' }).toBe(pc.kind);
  // The parked blocks became the car: one parked body fewer, one ride more, same place, same heading.
  const mine = await page.evaluate(() => ({ parked: (__wh as unknown as Streets).parked.length, rides: (__wh as unknown as Streets).rides.length, car: (__wh as unknown as Streets).rides.find((r) => r.riders > 0)! }));
  expect(mine.parked).toBe(before.parked - 1);
  expect(mine.rides).toBe(before.rides + 1);
  expect(Math.hypot(mine.car.x - pc.x, mine.car.z - pc.z)).toBeLessThan(0.3);
  expect(Math.cos(mine.car.yaw - pc.yaw)).toBeGreaterThan(0.99);
  await expect(page.locator('.wh-prompt').first()).toContainText('handbrake');
  await hold(page, 'KeyW', 2200);
  const drove = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!);
  expect(Math.hypot(drove.x - pc.x, drove.z - pc.z), 'it drives').toBeGreaterThan(8);
  // Nothing of it is left where it stood.
  expect(await page.evaluate(([x, y, z]) => (__wh as unknown as Streets).solidAt(x!, y!, z!, 0.3, 1), [pc.x, pc.y, pc.z]), 'no ghost copy').toBe(0);
  // Steering turns it, and the handbrake stops it.
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW'); await page.keyboard.up('KeyD');
  const turned = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!);
  expect(Math.abs(Math.sin(turned.yaw - drove.yaw)), 'it steers').toBeGreaterThan(0.1);
  await hold(page, 'Space', 1500);
  await expect.poll(async () => Math.abs((await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!)).speed)).toBeLessThan(0.3);
  // Get out: it stays where it was left, and it is solid.
  const left = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBeNull();
  await page.waitForTimeout(400);
  const still = await page.evaluate((k) => (__wh as unknown as Streets).rides.filter((r) => r.kind === k && r.riders === 0), pc.kind);
  expect(still.some((r) => Math.hypot(r.x - left.x, r.z - left.z) < 0.5), 'the car is where it was left').toBe(true);
  expect(await page.evaluate(([x, y, z]) => (__wh as unknown as Streets).solidAt(x!, y!, z!, 0.3, 1), [left.x, left.y, left.z]), 'and solid').toBeGreaterThan(0);
  expect((await peek(page)).players[1]!.riding, 'the companion got out too').toBeNull();
});

test('stop a traffic car and take it', async ({ page }) => {
  test.setTimeout(240_000);
  await boot(page);
  const before = await page.evaluate(() => ({ cars: (__wh as unknown as Streets).cars.length, npcs: (__wh as unknown as Streets).npcs, rides: (__wh as unknown as Streets).rides.length }));
  expect(before.cars).toBeGreaterThan(5);
  // Step out in front of the nearest moving car (again, if it turned off before it got here) until one has stopped at arm's length.
  const got = await page.evaluate(async () => {
    const w = __wh as unknown as Streets;
    for (let tries = 0; tries < 10; tries++) {
      const p = w.players[0]!;
      const car = w.cars.filter((c) => c.v > 2).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (!car) { await new Promise((r) => setTimeout(r, 500)); continue; }
      const ax = car.x + Math.sin(car.yaw) * 9, az = car.z + Math.cos(car.yaw) * 9;
      if (!w.road(ax, az)) { await new Promise((r) => setTimeout(r, 500)); continue; }
      w.warp(0, ax, 0.4, az); w.warp(1, ax + Math.cos(car.yaw) * 5, 0.4, az - Math.sin(car.yaw) * 5);
      w.look(car.yaw + Math.PI, 0.2);
      // (Long enough for a slow machine, where a second of the game takes several.)
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const c = w.streetCar(0), now = w.cars.find((k) => k.id === car.id);
        if (c && !c.parked && now && now.v < 0.2) return { id: c.id, kind: c.kind, x: now.x, z: now.z, yaw: now.yaw };
      }
    }
    return null;
  });
  expect(got, 'a car stopped for the hero in the road').toBeTruthy();
  expect(ROAD_CARS).toContain(got!.kind);
  await expect(page.locator('.wh-prompt').first()).toContainText('take');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe(got!.kind);
  const after = await page.evaluate(() => ({ cars: (__wh as unknown as Streets).cars, npcs: (__wh as unknown as Streets).npcs, rides: (__wh as unknown as Streets).rides, boxes: (__wh as unknown as Streets).traffic }));
  // It left the traffic (no copy drives on, no box of its own is left in the road), and its driver is out on the street.
  expect(after.cars.some((c) => c.id === got!.id)).toBe(false);
  expect(after.cars.length).toBe(before.cars - 1);
  expect(after.boxes.some((b) => Math.hypot(b.x - got!.x, b.z - got!.z) < 1)).toBe(false);
  expect(after.npcs).toBe(before.npcs + 1);
  const mine = after.rides.find((r) => r.riders > 0)!;
  expect(mine.kind).toBe(got!.kind);
  expect(Math.hypot(mine.x - got!.x, mine.z - got!.z)).toBeLessThan(0.5);
  // Drive it away: back the way the hero was facing is the car's own way forward.
  await look(page, got!.yaw, 0.25);
  await hold(page, 'KeyW', 2500);
  const drove = await page.evaluate(() => (__wh as unknown as Streets).rides.find((r) => r.riders > 0)!);
  expect(Math.hypot(drove.x - got!.x, drove.z - got!.z), 'it drives').toBeGreaterThan(8);
  // The rest of the traffic copes: nobody is inside it, and the others keep driving.
  await page.waitForTimeout(1500);
  // (Each traffic car as the rectangle it is, not the square box round it: a car turning beside ours is not on top of it.)
  const world = await page.evaluate(() => { const w = __wh as unknown as Streets; return { car: w.rides.find((r) => r.riders > 0)!, cars: w.cars, moving: w.cars.filter((c) => c.v > 1).length }; });
  const inside = world.cars.filter((c) => {
    const dx = world.car.x - c.x, dz = world.car.z - c.z, f = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), s = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw);
    return Math.abs(f) < c.len / 2 && Math.abs(s) < c.wide / 2;
  });
  expect(inside, 'no traffic car on top of it').toEqual([]);
  expect(world.moving).toBeGreaterThan(0);
});

interface Bunker extends Wh {
  floors: { id: number; label: string; name: string; x: number; y: number; z: number; lift: { x: number; y: number; z: number; yaw: number } }[];
  garageLift: { x: number; y: number; z: number; yaw: number };
  lifts: ({ phase: 'pick' | 'ride'; from: number; sel: number; shown: number } | null)[];
}
const lifts = (page: Page): Promise<Bunker['lifts']> => page.evaluate(() => (__wh as unknown as Bunker).lifts);
/**
 * With the floor picker open, scrolls until floor `want` is lit: a notch down is a floor down. (W and S step it too, and
 * are what a player uses, but a held key repeats, and on the software renderer one slow frame can hold a tap that long.)
 */
async function dial(page: Page, want: number): Promise<void> {
  // (A notch can land a slow frame late: the floor has to be lit twice running before it counts.)
  let held = 0;
  for (let tries = 0; tries < 40 && held < 2; tries++) {
    const sel = (await lifts(page))[0]?.sel;
    if (sel === want) held++;
    else { held = 0; await page.mouse.wheel(0, sel !== undefined && sel > want ? -100 : 100); }
    await page.waitForTimeout(500);
  }
  expect((await lifts(page))[0]?.sel, 'the picker reached the floor').toBe(want);
}

test('take the lift from the garage down to a bunker floor, walk out, and ride back up', async ({ page }) => {
  test.setTimeout(150_000);
  await boot(page);
  const { garage, floors } = await page.evaluate(() => ({ garage: (__wh as unknown as Bunker).garageLift, floors: (__wh as unknown as Bunker).floors }));
  expect(floors.length).toBe(10);
  const f3 = floors[2]!;
  // Into the cabin at the back of the garage: E is the lift's now.
  await warp(page, 0, garage.x, garage.y + 0.1, garage.z);
  await page.waitForTimeout(500);
  await expect(page.locator('.wh-prompt').first()).toContainText('lift');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await lifts(page))[0]?.phase).toBe('pick');
  await expect(page.locator('.wh-wheel.on')).toHaveCount(1);
  await expect(page.locator('.wh-wheel.on')).toContainText('Greenhouse');
  // S held steps down the ring (and keeps stepping); the rest of the way by scrolling.
  await page.keyboard.down('KeyS');
  await expect.poll(async () => (await lifts(page))[0]?.sel, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyS');
  await dial(page, 3);
  await page.keyboard.press('KeyE');
  // Doors, the ride, doors: both heroes are on the floor, the companion just outside the door.
  await expect.poll(async () => (await peek(page)).players[0]!.dim, { timeout: 30_000 }).toBe(f3.name);
  await expect.poll(async () => (await lifts(page))[0], { timeout: 30_000 }).toBeNull();
  const down = await peek(page);
  expect(Math.hypot(down.players[0]!.x - f3.lift.x, down.players[0]!.z - f3.lift.z)).toBeLessThan(1.5);
  expect(down.players[1]!.dim, 'the companion came down too').toBe(f3.name);
  // Straight out of the cabin into the hall.
  await look(page, f3.lift.yaw, 0.1);
  await hold(page, 'KeyW', 1500);
  const out = (await peek(page)).players[0]!;
  expect(out.z - down.players[0]!.z, 'walked out into the hall').toBeGreaterThan(3);
  expect(out.dim).toBe(f3.name);
  // And back: into the cabin, up three, out in the garage.
  await warp(page, 0, f3.lift.x, f3.lift.y + 0.1, f3.lift.z);
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await lifts(page))[0]?.phase).toBe('pick');
  expect((await lifts(page))[0]!.from).toBe(3);
  await dial(page, 0);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.dim, { timeout: 30_000 }).toBe('');
  await expect.poll(async () => (await lifts(page))[0], { timeout: 30_000 }).toBeNull();
  const up = await peek(page);
  expect(Math.hypot(up.players[0]!.x - garage.x, up.players[0]!.z - garage.z)).toBeLessThan(1.5);
  expect(up.players[1]!.dim).toBe('');
  expect(Math.hypot(up.players[1]!.x - garage.x, up.players[1]!.z - garage.z), 'the companion is back in the garage').toBeLessThan(6);
});

test('the companion turns up beside a hero it cannot walk to (upstairs in the house)', async ({ page }) => {
  await boot(page);
  // Bram on the upstairs landing, Pip left in the hall below with a floor between them.
  await warp(page, 1, 6, 0.3, 5.9);
  await warp(page, 0, 7.7, 3.8, -1.3);
  await page.waitForTimeout(300);
  expect((await peek(page)).players[0]!.y, 'the landing holds a hero').toBeGreaterThan(3.4);
  await expect.poll(async () => (await peek(page)).players[1]!.y, { timeout: 30_000, message: 'the companion caught up' }).toBeGreaterThan(3.4);
  const p = (await peek(page)).players;
  expect(Math.hypot(p[0]!.x - p[1]!.x, p[0]!.z - p[1]!.z)).toBeLessThan(3);
});

test('ride a small cat from its mat in Cat World and hop it up two cat-tree pads', async ({ page }) => {
  await boot(page);
  type Ride = { kind: string; x: number; y: number; z: number; riders: number };
  const kitty = (): Promise<Ride> => page.evaluate(() => (__wh as unknown as { rides: Ride[] }).rides.find((r) => r.kind === 'kitty' && r.riders > 0) ?? (__wh as unknown as { rides: Ride[] }).rides.find((r) => r.kind === 'kitty')!);
  const k0 = await kitty();
  expect(Math.hypot(k0.x - 3986, k0.z - 54), 'the small cats wait on their mat').toBeLessThan(5);
  await warp(page, 0, k0.x + 1, 0.3, k0.z);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).players[0]!.riding).toBe('kitty');
  // The cat tree's spiral of pads (world/dimensions.ts): pad i is 2.2 m square, its top at 0.4 + i, at angle 1.6 + 0.75 i.
  const pad = (i: number): { x: number; z: number; top: number } => ({ x: 4000 + Math.cos(1.6 + i * 0.75) * 3.6, z: -10 + Math.sin(1.6 + i * 0.75) * 3.6, top: 0.4 + i });
  const p1 = pad(1), ax = Math.cos(1.6 + 0.75), az = Math.sin(1.6 + 0.75);
  // Set down on the floor outside pad 1, facing the tree: pad 1 stands 1.4 m tall, as high as the water bowl's rim.
  await page.evaluate(([x, z, yaw]) => (__wh as unknown as { warpRide(i: number, x: number, z: number, yaw: number): void }).warpRide(0, x!, z!, yaw!), [p1.x + ax * 3, p1.z + az * 3, Math.atan2(-ax, -az)]);
  await page.waitForTimeout(400);
  for (const i of [1, 2]) {
    const target = pad(i);
    for (let tries = 0; tries < 6 && (await kitty()).y < target.top - 0.1; tries++) {
      const k = await kitty();
      await look(page, Math.atan2(target.x - k.x, target.z - k.z), 0.3); // the camera looks from behind the cat at the pad
      await page.waitForTimeout(150);
      await page.keyboard.down('Space');
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(Math.min(320, 90 * Math.hypot(k.x - target.x, k.z - target.z)));
      await page.keyboard.up('KeyW');
      await page.keyboard.up('Space');
      await page.waitForTimeout(1100);
    }
    expect((await kitty()).y, `up on pad ${i}`).toBeGreaterThan(target.top - 0.1);
  }
  expect((await peek(page)).players[0]!.riding, 'still riding').toBe('kitty');
});

test('climb the garage wall and mantle onto its roof', async ({ page }) => {
  await boot(page);
  type Pc = P & { climbing: string | null };
  const me = async (): Promise<Pc> => (await peek(page)).players[0] as Pc;
  // In the side passage outside the garage's east wall (world/house.ts: its centre line at x 18.5; the fence is at x 20.5).
  const z = await page.evaluate(() => [0, 1.5, -1.5, 3, -3].find((z) => __wh.solidAt(19.35, -0.4, z, 0.4, 2) === 0 && __wh.solidAt(18.7, 2, z, 0.2, 0.6) > 0));
  expect(z, 'a clear stretch of the garage wall').not.toBeUndefined();
  await warp(page, 0, 19.35, 0.2, z!);
  await warp(page, 1, 19.35, 0.2, z! - 3);
  await look(page, -Math.PI / 2, 0.2); // facing -x, at the wall
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await me()).climbing, { timeout: 5000, message: 'the hands take hold' }).toBe('wall');
  await expect.poll(async () => (await me()).y, { timeout: 5000, message: 'climbing' }).toBeGreaterThan(1.5);
  // Resting: let go of W and the hero stays put on the wall.
  await page.keyboard.up('KeyW');
  const rest = (await me()).y;
  await page.waitForTimeout(800);
  expect((await me()).y, 'no sliding').toBeCloseTo(rest, 1);
  expect((await me()).climbing).toBe('wall');
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const p = await me(); return !p.climbing && p.grounded && p.y > 4 ? 'on the roof' : `${p.climbing} ${p.y.toFixed(2)} ${p.x.toFixed(2)}`; }, { timeout: 12_000 }).toBe('on the roof');
  await page.keyboard.up('KeyW');
  const top = await me();
  expect(top.x, 'over the edge, not hanging off it').toBeLessThan(18.9);
  await page.waitForTimeout(600);
  expect((await me()).y, 'stays up there').toBeCloseTo(top.y, 1);
});

test('pick Deutsch on the title, play in it, keep it after a reload, switch back', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByTestId('start');
  await expect(start).toContainText('Start');
  await expect(page.getByTestId('lang-en')).toHaveAttribute('aria-pressed', 'true');

  // Switching reloads the page (the painted signs are built at load), and it comes back to the title in German.
  await Promise.all([page.waitForEvent('load'), page.getByTestId('lang-de').click()]);
  await expect(start).toContainText('Los');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByTestId('lang-de')).toHaveAttribute('aria-pressed', 'true');
  await start.click();
  await expect(page.getByTestId('active-name').first()).toHaveText('Bram');
  await expect(page.locator('.wh-job .wh-lbl').first()).toHaveText('Ziel');

  await page.reload();
  await expect(page.getByTestId('start')).toContainText('Los');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');

  await Promise.all([page.waitForEvent('load'), page.getByTestId('lang-en').click()]);
  await expect(page.getByTestId('start')).toContainText('Start');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.getByTestId('start')).toContainText('Start');
});

test('street entertainers perform on the city square by day', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { const w = __wh as unknown as { time: number }; w.time = 0.5; });
  await warp(page, 0, 400, 0.3, 6);
  await warp(page, 1, 401, 0.3, 5);
  type Act = { kind: string; part: number; x: number; z: number; homeX: number; homeZ: number; state: string; pose: string };
  const acts = (): Promise<Act[]> => page.evaluate(() => (__wh as unknown as { acts: Act[] }).acts);
  // Every act's performers on their spots, doing their act: the band is three.
  await expect.poll(async () => (await acts()).filter((a) => a.state === 'act').length, { timeout: 15000 }).toBe(10);
  const list = await acts();
  expect(new Set(list.map((a) => a.kind))).toEqual(new Set(['band', 'juggler', 'drummer', 'dancer', 'statue', 'mime', 'fiddler', 'caricaturist']));
  for (const a of list) {
    expect(Math.hypot(a.x - a.homeX, a.z - a.homeZ), a.kind).toBeLessThan(0.6);
    expect(['idle', 'walk', 'limp'], a.kind).not.toContain(a.pose);
  }
  // Late at night they pack up (the band plays on while the square is lit).
  await page.evaluate(() => { const w = __wh as unknown as { time: number }; w.time = 0.2; });
  await expect.poll(async () => (await acts()).filter((a) => a.state === 'packed').length, { timeout: 15000 }).toBe(10);
});
