import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { createCats } from '../../src/systems/cats';
import type { GameCtx, Hero } from '../../src/systems/system';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { DIMENSIONS } from '../../src/world/dimensions';

const CW = DIMENSIONS.find((d) => d.name === 'Cat World')!;

/** Cat World with nothing in it but the cats, on a flat floor, and one hero. */
function stage(): { cats: ReturnType<typeof createCats>; index: BlockIndex; hero: Hero } {
  const index = new BlockIndex([]), hero: Hero = { x: CW.arrive.x, y: 0, z: CW.arrive.z, vx: 0, vz: 0, r: 0.3, h: 1.95, riding: false };
  const none = (): void => {};
  const ctx = {
    scene: new THREE.Scene(), world: {} as GameCtx['world'], index, ground: () => 0, rng: new Rng(7), lite: false,
    fx: { explode: none, impact: none, hit: none, muzzle: none, portal: none, puff: none, update: none, shake: () => 0 },
    heroes: () => [hero], npcs: [], spawnNpc: () => { throw new Error('no'); }, play: none, emit: none, say: none, noises: [], dayTime: () => 0.4,
  } as unknown as GameCtx;
  return { cats: createCats(ctx), index, hero };
}
const catBlocks = (index: BlockIndex): Block[] => index.all.filter((b) => b.tag === 'cat');
const inside = (b: Block, h: Hero): boolean => Math.abs(b.x - h.x) < b.w / 2 + h.r && Math.abs(b.z - h.z) < b.d / 2 + h.r && b.y - b.h / 2 < h.y + h.h && b.y + b.h / 2 > h.y;

describe('the big cats in Cat World', () => {
  it('keep a fixed number of collision blocks however long they walk about', () => {
    const { cats, index } = stage();
    const at = cats.blockCount(), all = index.all.length;
    for (let i = 0; i < 60 * 120; i++) cats.step(1 / 60);
    expect(cats.blockCount()).toBeLessThanOrEqual(at + 3 * 4); // each cat holds 7 standing or 2 lying, never more
    expect(index.all.length - all).toBe(cats.blockCount() - at);
    expect(catBlocks(index).length).toBe(cats.blockCount());
  });

  it('never close their blocks round a hero standing under or beside them', () => {
    const { cats, index, hero } = stage();
    const rng = new Rng(3);
    for (let i = 0; i < 60 * 180; i++) {
      if (i % 120 === 0) {
        // Under a big cat (between its legs), or right beside it.
        const big = cats.list().filter((c) => c.size === 'big')[(i / 120) % 3]!;
        hero.x = big.x + rng.range(-3, 3); hero.z = big.z + rng.range(-3, 3);
        if (catBlocks(index).some((b) => inside(b, hero))) { hero.x = big.x + 12; hero.z = big.z; } // put it somewhere it fits
      }
      cats.step(1 / 60);
      const stuck = catBlocks(index).find((b) => inside(b, hero));
      expect(stuck, `step ${i}`).toBeUndefined();
    }
  });
});
