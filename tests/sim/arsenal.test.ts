import { describe, expect, it } from 'vitest';
import { BlockIndex } from '../../src/world/blocks';
import { stepShots, volley } from '../../src/sim/combat';
import { WEAPONS, WEAPON_IDS, createInventory, grantWeapon, nextWeapon, selectWeapon } from '../../src/sim/inventory';
import { createNpc } from '../../src/sim/npc';
import { createPair, exitPortal, findEntry, place, touches } from '../../src/sim/portals';
import { CHAPTERS, advanceStory, currentBeat, nextBeat, storyDone, type StoryState } from '../../src/sim/story';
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
    const s: StoryState = { chapter: 0, beat: 0, progress: 0 };
    let guard = 0;
    while (!storyDone(s) && guard++ < 500) {
      const b = currentBeat(s)!;
      if ('say' in b) { nextBeat(s); continue; }
      const events = [{ type: 'portal' } as const, { type: 'weapon', id: 'scatter' } as const, { type: 'defeat', kind: 'robot' } as const];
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
