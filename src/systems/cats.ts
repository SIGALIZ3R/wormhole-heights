import type * as THREE from 'three';
import { animateAnimal, buildAnimal, type AnimalRig } from '../render/props';
import { CAT_COUNT, CAT_SIZE, catRadius, createCat, stepCat, type Cat, type CatSize, type Range } from '../sim/cats';
import { ANIMAL_SPEC } from '../sim/npc';
import type { Block } from '../world/blocks';
import { CAT_MAT, DIMENSIONS } from '../world/dimensions';
import { C } from '../world/palette';
import type { GameCtx, Hero, System } from './system';

/**
 * The cats that roam Cat World by themselves (sim/cats.ts): big, medium and small, drawn with the town cat's rig scaled
 * up. A big cat is solid: four legs and a body of blocks in the collision index, moved as it walks, so a hero walks
 * between its legs and bumps into it (it is not for climbing: noClimb in game.ts). It never moves, turns or settles
 * its blocks onto a hero or a parked ride: it stands still instead. The small cats you can ride are rides, not these.
 */
export interface CatsSystem extends System {
  /** Every roaming cat, for tests: size, where, what it is doing. */
  /** How many collision blocks the big cats hold (for tests: it stays flat). */
  blockCount(): number;
  list(): { size: CatSize; x: number; z: number; yaw: number; mode: string; scale: number }[];
}

interface Kept { cat: Cat; rig: AnimalRig; blocks: Block[]; /** Lying or sitting: one low lump, no room under it. */ down: boolean; bx: number; bz: number; byaw: number }

export function createCats(ctx: GameCtx): CatsSystem {
  const { rng, index, ground, scene } = ctx;
  const world = DIMENSIONS.find((d) => d.name === 'Cat World');
  const kept: Kept[] = [];
  if (!world) return { step() { /* no Cat World */ }, render() { /* nothing to draw */ }, blockCount: () => 0, list: () => [] };
  const mine = new Set<Block>();
  const range: Range = {
    x: world.x, z: world.z, r: world.half - 10,
    free(x, z, r) {
      let ok = true;
      const g = ground(x, z);
      index.query(x - r, x + r, z - r, z + r, (b) => {
        if (!ok || b.ghost || mine.has(b) || b.tag === 'water') return;
        if (b.y + b.h / 2 < g + 0.5 || b.y - b.h / 2 > g + 2.5) return; // floor patches, and what hangs high
        if (Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r) ok = false;
      });
      // The waiting mat stays the small rideable cats' own.
      return ok && Math.hypot(x - CAT_MAT.x, z - CAT_MAT.z) > CAT_MAT.r + r + 1;
    },
  };

  /** Where a big cat's blocks go: four legs and the body standing, one lump sitting or lying, turned to its heading. */
  const plan = (k: Kept): Block[] => {
    const c = k.cat, s = CAT_SIZE[c.size].scale, g = ground(c.x, c.z), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const at = (side: number, along: number): [number, number] => [c.x + fz * side + fx * along, c.z - fx * side + fz * along];
    const down = c.mode === 'sit' || c.mode === 'lie' || c.mode === 'scratch';
    const belly = 0.14 * s, back = 0.3 * s, leg = 0.032 * s, half = 0.07 * s;
    const want: [number, number, number, number, number][] = down
      ? [[0, -0.1 * s, g + 0.11 * s, 0.17 * s, 0.22 * s], [0, 0.08 * s, g + (c.mode === 'sit' ? 0.17 : 0.11) * s, 0.15 * s, c.mode === 'sit' ? 0.34 * s : 0.22 * s]]
      : [
          [-half, 0.15 * s, g + belly / 2, leg, belly], [half, 0.15 * s, g + belly / 2, leg, belly], [-half, -0.13 * s, g + belly / 2, leg, belly], [half, -0.13 * s, g + belly / 2, leg, belly],
          [0, -0.12 * s, g + (belly + back) / 2, 0.15 * s, back - belly], [0, 0.04 * s, g + (belly + back) / 2, 0.15 * s, back - belly], [0, 0.2 * s, g + (belly + back) / 2 + 0.03 * s, 0.15 * s, back - belly + 0.06 * s],
        ];
    return want.map(([side, along, y, w, h]) => { const [x, z] = at(side, along); return { x, y, z, w, h, d: w, color: C.wood, tag: 'cat' }; });
  };
  const overlaps = (b: Block, x: number, y: number, z: number, r: number, h: number): boolean =>
    Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r && b.y - b.h / 2 < y + h && b.y + b.h / 2 > y;
  /** Whether new blocks would close round a hero (on foot or riding) or a parked ride. */
  const blocked = (blocks: Block[], heroes: readonly Hero[]): boolean => blocks.some((b) => {
    if (heroes.some((h) => h.riding ? overlaps(b, h.x, h.y - 1.2, h.z, h.r + 0.5, h.h + 1.2) : overlaps(b, h.x, h.y, h.z, h.r + 0.05, h.h))) return true;
    let hit = false;
    index.query(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, (o) => { if (!hit && o.tag === 'ride' && overlaps(b, o.x, o.y - o.h / 2, o.z, o.w / 2, o.h)) hit = true; });
    return hit;
  });
  /** Puts the cat's blocks where it now is. False (nothing moved) when that would trap someone. */
  const shape = (k: Kept, heroes: readonly Hero[] = []): boolean => {
    const c = k.cat, next = plan(k);
    if (blocked(next, heroes)) return false;
    for (const b of k.blocks) { index.remove(b); mine.delete(b); }
    k.blocks.length = 0;
    for (const b of next) { k.blocks.push(b); mine.add(b); index.add(b); }
    k.down = c.mode === 'sit' || c.mode === 'lie' || c.mode === 'scratch'; k.bx = c.x; k.bz = c.z; k.byaw = c.yaw;
    return true;
  };

  const add = (size: CatSize): void => {
    for (let tries = 0; tries < 40; tries++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(10, range.r - 8), x = world.x + Math.sin(a) * d, z = world.z + Math.cos(a) * d;
      if (Math.hypot(x - world.arrive.x, z - world.arrive.z) < 16 || !range.free(x, z, catRadius(size))) continue;
      const cat = createCat(size, x, z, rng.range(0, Math.PI * 2));
      cat.t = rng.range(0, 5);
      const spec = ANIMAL_SPEC.cat, rig = buildAnimal('cat', rng.pick(spec.coats), rng.int(0, spec.variants - 1), ctx.lite);
      rig.root.visible = false;
      rig.root.name = `cat:${size}`;
      rig.inner.scale.setScalar(CAT_SIZE[size].scale);
      scene.add(rig.root);
      const k: Kept = { cat, rig, blocks: [], down: false, bx: x, bz: z, byaw: 0 };
      if (size === 'big') shape(k);
      kept.push(k);
      return;
    }
  };
  for (const size of ['big', 'medium', 'small'] as const) for (let i = 0; i < CAT_COUNT[size][ctx.lite ? 1 : 0]; i++) add(size);

  return {
    step(dt) {
      const heroes = ctx.heroes().filter((h) => Math.abs(h.x - world.x) < world.half + 20 && Math.abs(h.z - world.z) < world.half + 20);
      if (!heroes.length) return; // nobody here: the cats keep still
      for (const k of kept) {
        stepCat(k.cat, dt, rng, range, heroes);
        if (k.cat.size !== 'big') continue;
        const c = k.cat, down = c.mode === 'sit' || c.mode === 'lie' || c.mode === 'scratch';
        if ((down !== k.down || Math.hypot(c.x - k.bx, c.z - k.bz) > 0.25 || Math.abs(c.yaw - k.byaw) > 0.12) && !shape(k, heroes)) {
          // Someone is in the way of where it would put its feet or settle: it stays as it was, standing.
          c.x = k.bx; c.z = k.bz; c.yaw = k.byaw;
          if (down && !k.down) c.mode = 'stand';
        }
      }
    },
    render(time, _frame, eyes: readonly THREE.Vector3[]) {
      for (const k of kept) {
        const c = k.cat, rig = k.rig;
        const seen = eyes.some((e) => Math.hypot(e.x - c.x, e.z - c.z) < (c.size === 'big' ? 220 : 120));
        rig.root.visible = seen;
        if (!seen) continue;
        rig.root.position.set(c.x, ground(c.x, c.z), c.z);
        rig.root.rotation.y = c.yaw;
        animateAnimal(rig, c.mode, c.phase, time);
      }
    },
    blockCount: () => mine.size,
    list: () => kept.map((k) => ({ size: k.cat.size, x: k.cat.x, z: k.cat.z, yaw: k.cat.yaw, mode: k.cat.mode, scale: CAT_SIZE[k.cat.size].scale })),
  };
}
