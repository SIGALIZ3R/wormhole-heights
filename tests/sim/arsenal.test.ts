import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockIndex } from '../../src/world/blocks';
import { KEYS_P1, KEYS_P2, KEYS_PAD, PAD, Pads, anyInput, assignPads, clearOneShots, emptyControls, merge, padName } from '../../src/input/input';
import { stepShots, volley } from '../../src/sim/combat';
import { WEAPONS, WEAPON_IDS, createInventory, grantWeapon, launchDirection, nextWeapon, openWheel, selectWeapon, steerWheel, wheelSector } from '../../src/sim/inventory';
import { createNpc } from '../../src/sim/npc';
import { createPair, exitPortal, findEntry, place, touches } from '../../src/sim/portals';
import { CHAPTERS, advanceStory, currentBeat, newStory, nextBeat, storyDone } from '../../src/sim/story';
import type { Body } from '../../src/sim/collide';

const flat = (): number => 0;
const body = (x: number, y: number, z: number): Body => ({ x, y, z, r: 0.32, h: 1.5, vx: 0, vy: 0, vz: 0, grounded: true });

describe('portals you can walk into', () => {
  it('a shot high on a wall still opens at standing height', () => {
    const pair = createPair();
    const p = place(pair, 'a', 5, 3.4, 0, -1, 0, 0, 0);
    expect(p.y).toBeLessThan(1.6);
    expect(touches(p, body(4.4, 0, 0.3))).toBe(true);
    expect(touches(p, body(2, 0, 0))).toBe(false);
    expect(touches(p, body(4.4, 0, 2))).toBe(false);
  });

  it('needs both ends, then sends you out of the other one with a hop', () => {
    const pair = createPair();
    place(pair, 'a', 5, 1, 0, -1, 0, 0, 0);
    const b = body(4.5, 0, 0);
    expect(findEntry(pair, b)).toBeNull();
    place(pair, 'b', 40, 0, 40, 0, 1, 0);
    const e = findEntry(pair, b)!;
    expect(e.to).toBe(pair.b);
    exitPortal(e.to, b, 0);
    expect(Math.hypot(b.x - 40, b.z - 40)).toBeGreaterThan(1.2);
    expect(b.vy).toBeGreaterThan(0);
    expect(findEntry(pair, b)).toBeNull();
  });
});

describe('the arsenal', () => {
  it('every weapon has a name and a sane range', () => {
    for (const id of WEAPON_IDS) { expect(WEAPONS[id].name.length).toBeGreaterThan(2); expect(WEAPONS[id].range).toBeGreaterThan(1); }
  });

  it('keeps found weapons in wheel order and cycles both ways', () => {
    const inv = createInventory();
    grantWeapon(inv, 'rocket'); grantWeapon(inv, 'scatter');
    expect(inv.weapons).toEqual(['portal', 'wrench', 'laser', 'scatter', 'rocket']);
    nextWeapon(inv, -1);
    expect(inv.weapon).toBe('rocket');
    expect(selectWeapon(inv, 'goo')).toBe(false);
    expect(selectWeapon(inv, 'scatter')).toBe(true);
  });

  it('the scattergun throws a cone of pellets around the aim', () => {
    const shots = volley('scatter', 0, 'a', 0, 1, 0, 0, 0, 1, 1);
    expect(shots.length).toBe(WEAPONS.scatter.pellets);
    for (const s of shots) expect(s.vz / Math.hypot(s.vx, s.vy, s.vz)).toBeGreaterThan(0.98);
    expect(new Set(shots.map((s) => s.vx.toFixed(3))).size).toBeGreaterThan(3);
  });

  it('the wrench only reaches what is right in front of you', () => {
    const idx = new BlockIndex([]);
    const far = createNpc('robot', 0, 0, 8, 0);
    const shots = volley('wrench', 0, 'a', 0, 1, 0, 0, 0, 1, 1);
    for (let i = 0; i < 60 && shots.length; i++) stepShots(shots, 1 / 60, idx, flat, [far]);
    expect(far.health).toBe(createNpc('robot', 0, 0, 8, 0).health);
  });

  it('a rocket hurts everything near where it lands', () => {
    const idx = new BlockIndex([]);
    const a = createNpc('slug', 0, 0, 20, 0), b = createNpc('slug', 2.5, 0, 20, 0);
    const shots = volley('rocket', 0, 'a', 0, 1, 0, 0, 0, 1, 1);
    let blast = false;
    for (let i = 0; i < 240 && shots.length; i++) for (const e of stepShots(shots, 1 / 60, idx, flat, [a, b])) if (e.type === 'blast') blast = true;
    expect(blast).toBe(true);
    const fresh = createNpc('slug', 0, 0, 0, 0).health;
    expect(a.dead || a.health < fresh).toBe(true);
    expect(b.dead || b.health < fresh).toBe(true);
  });
});

describe('story mode', () => {
  it('walks through lines and goals to the end of the last chapter', () => {
    const s = newStory();
    let guard = 0;
    while (!storyDone(s) && guard++ < 500) {
      const b = currentBeat(s)!;
      if ('say' in b) { nextBeat(s); continue; }
      const events = [
        { type: 'portal' } as const, { type: 'dimension', name: 'Candy Wasteland' } as const, { type: 'home' } as const,
        { type: 'weapon', id: 'scatter' } as const, { type: 'defeat', kind: 'robot' } as const,
      ];
      const e = events.find((ev) => b.matches(ev));
      expect(e, b.goal).toBeTruthy();
      expect(advanceStory(s, { type: 'swap' })).toBe(false);
      for (let i = 0; i < b.count - 1; i++) expect(advanceStory(s, e!)).toBe(false);
      expect(advanceStory(s, e!)).toBe(true);
      nextBeat(s);
    }
    expect(storyDone(s)).toBe(true);
    expect(CHAPTERS.length).toBeGreaterThan(0);
  });
});

describe('the wheels (weapons and portal destinations)', () => {
  it('entry 0 is at the top and the rest run clockwise', () => {
    // x is right, y is down, as on the screen and on a thumbstick.
    expect(wheelSector(0, -1, 8)).toBe(0);
    expect(wheelSector(1, 0, 8)).toBe(2);
    expect(wheelSector(0, 1, 8)).toBe(4);
    expect(wheelSector(-1, 0, 8)).toBe(6);
    expect(wheelSector(-0.1, -1, 8)).toBe(0); // just left of the top is still the top entry
    // Ten destinations: the third one sits 72 degrees round, up and to the right.
    expect(wheelSector(Math.sin(1.2566), -Math.cos(1.2566), 10)).toBe(2);
    expect(wheelSector(0, 1, 10)).toBe(5);
    for (let n = 1; n <= 12; n++) for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; expect(wheelSector(Math.sin(a), -Math.cos(a), n)).toBe(k); }
  });

  it('a thumbstick points straight at an entry, and the choice stays when the stick springs back', () => {
    const w = openWheel('portal', 10, 0);
    steerWheel(w, 1 / 60, 0, 0, 0, 1);
    expect(w.sel).toBe(5);
    steerWheel(w, 1 / 60, 0, 0, 0.1, 0.1); // inside the dead middle
    steerWheel(w, 1 / 60, 0, 0, 0, 0);
    expect(w.sel).toBe(5);
    steerWheel(w, 1 / 60, 0, 0, 0.95, -0.31);
    expect(w.sel).toBe(2);
    expect(w.from).toBe(0);
  });

  it('the mouse drifts a pointer that only picks once it has left the middle', () => {
    const w = openWheel('weapon', 9, 3);
    steerWheel(w, 1 / 60, 0.02, 0); // a twitch
    expect(w.sel).toBe(3);
    for (let i = 0; i < 6; i++) steerWheel(w, 1 / 60, 0.03, 0); // a real push to the right
    expect(w.sel).toBe(wheelSector(1, 0, 9));
    // Pulling back the other way crosses the wheel: the pointer never leaves the ring.
    for (let i = 0; i < 30; i++) steerWheel(w, 1 / 60, -0.03, 0);
    expect(Math.hypot(w.x, w.y)).toBeLessThanOrEqual(1.0001);
    expect(w.sel).toBe(wheelSector(-1, 0, 9));
  });

  it('a nudge steps one entry and wraps both ways', () => {
    const w = openWheel('portal', 10, 9);
    steerWheel(w, 1 / 60, 0, 0, 0, 0, 1);
    expect(w.sel).toBe(0);
    steerWheel(w, 1 / 60, 0, 0, 0, 0, -1);
    steerWheel(w, 1 / 60, 0, 0, 0, 0, -1);
    expect(w.sel).toBe(8);
    expect(w.t).toBeCloseTo(3 / 60, 6);
  });
});

describe('aiming at what is under the crosshair', () => {
  it('a straight shot flies straight at it', () => {
    const d = launchDirection(3, 4, 12, 75, 0);
    expect(d.x).toBeCloseTo(3 / 13, 6);
    expect(d.y).toBeCloseTo(4 / 13, 6);
    expect(d.z).toBeCloseTo(12 / 13, 6);
  });

  it('a lobbed shot is thrown high enough to come down on it', () => {
    for (const id of ['goo', 'rocket'] as const) {
      const { speed, gravity } = WEAPONS[id];
      for (const [dx, dy, dz] of [[0, 0, 20], [10, -1.5, 25], [-6, 3, 14], [0, -2, 4]] as const) {
        const d = launchDirection(dx, dy, dz, speed, gravity);
        expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6);
        // Fly it: where is it when it has covered the ground between?
        const flat = Math.hypot(dx, dz), t = flat / (speed * Math.hypot(d.x, d.z));
        expect(speed * d.y * t - (gravity * t * t) / 2, `${id} at ${dx},${dy},${dz}`).toBeCloseTo(dy, 3);
        expect(Math.atan2(d.x, d.z)).toBeCloseTo(Math.atan2(dx, dz), 6);
        // It is the flat arc, not the mortar one.
        expect(d.y).toBeLessThan(0.75);
      }
    }
  });

  it('out of reach it just fires at the target and falls short', () => {
    const d = launchDirection(0, 0, 4000, WEAPONS.goo.speed, WEAPONS.goo.gravity);
    expect(d).toEqual({ x: 0, y: 0, z: 1 });
  });
});

describe('who holds which controller', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('solo: player one has the keyboard and mouse, and the first pad as well', () => {
    expect(assignPads([], false)).toEqual({ pads: [-1, -1], sharedKeys: false, p1: 'Keyboard and mouse', p2: '' });
    const one = assignPads(['Xbox controller'], false);
    expect(one.pads).toEqual([0, -1]);
    expect(one.p1).toBe('Keyboard and mouse, or Xbox controller');
    expect(assignPads(['Xbox controller', 'DualSense controller'], false).pads).toEqual([0, -1]);
  });

  it('two players, no pad: player two shares the keyboard', () => {
    const a = assignPads([], true);
    expect(a.pads).toEqual([-1, -1]);
    expect(a.sharedKeys).toBe(true);
    expect(a.p1).toBe('Keyboard and mouse');
    expect(a.p2).toContain('I J K L');
  });

  it('two players, one pad: player two gets it', () => {
    const a = assignPads(['DualSense controller'], true);
    expect(a.pads).toEqual([-1, 0]);
    expect(a.sharedKeys).toBe(false);
    expect(a.p1).toBe('Keyboard and mouse');
    expect(a.p2).toBe('DualSense controller');
  });

  it('two players, two pads or more: one each, in the order they were connected', () => {
    const a = assignPads(['Xbox controller', 'DualSense controller', 'Switch controller'], true);
    expect(a.pads).toEqual([0, 1]);
    expect(a.sharedKeys).toBe(false);
    expect(a.p1).toBe('Keyboard and mouse, or Xbox controller');
    expect(a.p2).toBe('DualSense controller');
  });

  it('the pad already in player two\'s hands stays there when another is plugged in', () => {
    // Player two held the only pad (place 0); a second one arrives.
    const a = assignPads(['Xbox controller', 'DualSense controller'], true, 0);
    expect(a.pads).toEqual([1, 0]);
    expect(a.p1).toBe('Keyboard and mouse, or DualSense controller');
    expect(a.p2).toBe('Xbox controller');
    expect(assignPads(['Xbox controller', 'DualSense controller'], true, 1).pads).toEqual([0, 1]);
    // A place that is not there any more is no claim.
    expect(assignPads(['Xbox controller', 'DualSense controller'], true, 5).pads).toEqual([0, 1]);
    expect(assignPads(['Xbox controller'], true, 3).pads).toEqual([-1, 0]);
  });

  it('tells two pads of one make apart', () => {
    const a = assignPads(['Xbox controller', 'Xbox controller'], true);
    expect(a.p1).toBe('Keyboard and mouse, or Xbox controller');
    expect(a.p2).toBe('second Xbox controller');
    const kept = assignPads(['Xbox controller', 'Xbox controller'], true, 0);
    expect(kept.p2).toBe('Xbox controller');
    expect(kept.p1).toBe('Keyboard and mouse, or second Xbox controller');
  });

  it('reads a controller\'s name out of what the browser calls it', () => {
    expect(padName('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('Xbox controller');
    expect(padName('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('Xbox controller');
    expect(padName('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('DualSense controller');
    expect(padName('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('PlayStation controller');
    expect(padName('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('Switch controller');
    expect(padName('046d-c21d-Logitech Gamepad F310')).toBe('Logitech Gamepad F310');
    expect(padName('')).toBe('Controller');
    expect(padName('(Vendor: 1234 Product: abcd)')).toBe('Controller');
    expect(padName('An Extremely Long-Winded Generic USB Joystick Adapter Deluxe').length).toBeLessThanOrEqual(28);
  });

  it('player two\'s keys are none of player one\'s, and every device names every action', () => {
    const letters = (s: string): string[] => s.split(/[\s/,]+/).filter((w) => /^[A-Z0-9.]$/.test(w));
    const one = new Set(Object.values(KEYS_P1).flatMap(letters));
    for (const [action, keys] of Object.entries(KEYS_P2)) {
      if (action === 'map' || action === 'pause') continue; // one map and one pause menu for the whole screen
      for (const k of letters(keys)) expect(one.has(k), `${action}: ${k}`).toBe(false);
    }
    expect(Object.keys(KEYS_PAD).sort()).toEqual(Object.keys(KEYS_P1).sort());
    expect(Object.keys(KEYS_P2).sort()).toEqual(Object.keys(KEYS_P1).sort());
    for (const v of Object.values(KEYS_PAD)) expect(v.length).toBeGreaterThan(0);
    expect(KEYS_P1.dest).toBe('Z');
    expect(KEYS_PAD.dest).toBe('R3');
  });

  /** A stand-in for the browser's list of gamepads. */
  const fakePads = (): { list: ({ id: string; index: number; connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[] } | null)[]; add(id: string, buttons?: number, mapping?: string): number } => {
    const list: ReturnType<typeof fakePads>['list'] = [];
    vi.stubGlobal('navigator', { getGamepads: () => list });
    return { list, add: (id, buttons = 17, mapping = 'standard') => list.push({ id, index: list.length, connected: true, mapping, axes: [0, 0, 0, 0], buttons: Array.from({ length: buttons }, () => ({ pressed: false, value: 0 })) }) - 1 };
  };
  const press = (b: { pressed: boolean; value: number } | undefined, on: boolean): void => { b!.pressed = on; b!.value = on ? 1 : 0; };

  it('finds pads as they come and go, in connection order, and skips things that are not gamepads', () => {
    const f = fakePads();
    const pads = new Pads();
    expect(pads.poll(0)).toEqual({ added: [], removed: [], unsupported: [] });
    f.add('Xbox 360 Controller (XInput STANDARD GAMEPAD)');
    f.add('Some Flight Pedals', 3); // too few buttons to play with
    expect(pads.poll(16)).toEqual({ added: ['Xbox controller'], removed: [], unsupported: ['Some Flight Pedals'] });
    f.add('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
    expect(pads.poll(32).added).toEqual(['DualSense controller']);
    expect(pads.names).toEqual(['Xbox controller', 'DualSense controller']);
    expect(pads.ids).toEqual([0, 2]);
    f.list[0] = null;
    expect(pads.poll(48)).toEqual({ added: [], removed: ['Xbox controller'], unsupported: [] });
    expect(pads.names).toEqual(['DualSense controller']);
    expect(pads.ids).toEqual([2]);
  });

  it('turns away a pad the browser does not report in the standard layout, and says so once', () => {
    const f = fakePads();
    const pads = new Pads();
    // How a DualShock shows up outside the standard mapping: triggers on axes 2 and 5, resting at -1.
    const i = f.add('054c-09cc-Wireless Controller', 13, '');
    f.list[i]!.axes = [0, 0, -1, 0, 0, -1];
    expect(pads.poll(0)).toEqual({ added: [], removed: [], unsupported: ['PlayStation controller'] });
    expect(pads.poll(16)).toEqual({ added: [], removed: [], unsupported: [] });
    expect(pads.names).toEqual([]);
    expect(pads.read(0, 0.016, 16).lookX).toBe(0);
    // Unplugged and plugged in again, it is mentioned again.
    f.list[i] = null;
    pads.poll(32);
    f.add('054c-09cc-Wireless Controller', 13, '');
    f.list[i] = f.list.pop()!; f.list[i]!.index = i;
    expect(pads.poll(48).unsupported).toEqual(['PlayStation controller']);
  });

  it('maps the sticks and buttons of a standard pad', () => {
    const f = fakePads();
    const i = f.add('Xbox Wireless Controller');
    const pads = new Pads();
    const g = f.list[i]!;
    pads.poll(0);
    g.axes = [0.1, -1, 1, 0]; // left stick forward (the nudge sideways is inside the dead zone), right stick hard right
    press(g.buttons[PAD.A], true); press(g.buttons[PAD.RT], true); press(g.buttons[PAD.X], true); press(g.buttons[PAD.UP], true);
    pads.poll(16);
    const c = pads.read(0, 0.016, 16);
    expect(c.moveX).toBe(0);
    expect(c.moveY).toBeCloseTo(1, 6);
    expect(c.stickX).toBeCloseTo(1, 6);
    expect(c.lookX).toBeGreaterThan(0.03);
    expect(c.lookY).toBe(0);
    expect([c.jump, c.fire, c.interact, c.useItem]).toEqual([true, true, true, true]);
    expect([c.altFire, c.swap, c.pause, c.map, c.sprint, c.wheel, c.destWheel]).toEqual([false, false, false, false, false, false, false]);
    expect(pads.pressed(0, PAD.A)).toBe(true);
    // Held buttons stay held; one-shot ones fire once.
    pads.poll(32);
    const again = pads.read(0, 0.016, 32);
    expect([again.jump, again.fire, again.interact, again.useItem]).toEqual([true, true, false, false]);
    expect(pads.pressed(0, PAD.A)).toBe(false);
    // A pad nobody holds reads as nothing at all.
    expect(anyInput(pads.read(1, 0.016, 32))).toBe(false);
  });

  it('tells a tap of a wheel button from a hold', () => {
    const f = fakePads();
    const g = f.list[f.add('Xbox Wireless Controller')]!;
    const pads = new Pads();
    pads.poll(0);
    // A tap of LB: next weapon, and the wheel never opens.
    press(g.buttons[PAD.LB], true); pads.poll(1000);
    expect(pads.read(0, 0.016, 1000).wheel).toBe(false);
    press(g.buttons[PAD.LB], false); pads.poll(1090);
    const tap = pads.read(0, 0.016, 1090);
    expect([tap.wheel, tap.nextWeapon]).toEqual([false, true]);
    pads.poll(1106);
    expect(pads.read(0, 0.016, 1106).nextWeapon).toBe(false);
    // Held: the wheel opens, and letting go is not a tap.
    press(g.buttons[PAD.LB], true); pads.poll(2000); pads.poll(2300);
    expect(pads.read(0, 0.016, 2300).wheel).toBe(true);
    press(g.buttons[PAD.LB], false); pads.poll(2400);
    const up = pads.read(0, 0.016, 2400);
    expect([up.wheel, up.nextWeapon]).toEqual([false, false]);
    // The right stick's click does the same for the destination wheel.
    press(g.buttons[PAD.R3], true); pads.poll(3000); press(g.buttons[PAD.R3], false); pads.poll(3080);
    expect(pads.read(0, 0.016, 3080).nextDest).toBe(true);
    press(g.buttons[PAD.R3], true); pads.poll(4000); pads.poll(4250);
    const held = pads.read(0, 0.016, 4250);
    expect([held.destWheel, held.nextDest]).toEqual([true, false]);
  });

  it('two devices in one player\'s hands add up, and one-shots are spent after a step', () => {
    const keys = emptyControls(), pad = emptyControls();
    keys.moveY = 1; keys.fire = true; keys.lookX = 0.01;
    pad.moveX = -0.6; pad.moveY = 0.3; pad.jump = true; pad.nextDest = true; pad.stickY = 1; pad.wheelStep = 1;
    const c = merge(keys, pad);
    expect([c.moveX, c.moveY]).toEqual([-0.6, 1]);
    expect([c.fire, c.jump, c.nextDest]).toEqual([true, true, true]);
    expect(c.stickY).toBe(1);
    expect(anyInput(c)).toBe(true);
    clearOneShots(c);
    expect([c.nextDest, c.wheelStep, c.lookX]).toEqual([false, 0, 0]);
    expect([c.fire, c.jump, c.moveY]).toEqual([true, true, 1]); // held things stay held
    expect(anyInput(emptyControls())).toBe(false);
  });
});
