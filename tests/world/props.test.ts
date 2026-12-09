import { describe, expect, it } from 'vitest';
import type { Block } from '../../src/world/blocks';
import { C } from '../../src/world/palette';
import { Rng } from '../../src/core/rng';
import { bench, lamp } from '../../src/world/kit';
import { PROP_KINDS, bollard, cabinet, hydrant, phoneBooth, postBox, stopSign, streetTree, trafficLight } from '../../src/world/streetlife';
import { buildWorld } from '../../src/world/town';

const world = buildWorld();
const groups = new Map<string, Block[]>();
for (const b of world.blocks) if (b.tag?.startsWith('prop:')) { const g = groups.get(b.tag); if (g) g.push(b); else groups.set(b.tag, [b]); }

describe('loose street props a ride can knock flying', () => {
  it('are plentiful, of the light kinds only', () => {
    const kinds = new Set([...groups.keys()].map((t) => t.split(':')[1]));
    expect(groups.size).toBeGreaterThan(150);
    for (const k of kinds) expect(PROP_KINDS as readonly string[]).toContain(k);
    for (const k of ['bin', 'cone', 'sign', 'wheelie']) expect(kinds.has(k), k).toBe(true);
  });

  it('are each small: a few blocks within a couple of metres, nothing heavier than a road sign', () => {
    for (const [tag, g] of groups) {
      expect(g.length, tag).toBeLessThanOrEqual(24);
      const x0 = Math.min(...g.map((b) => b.x - b.w / 2)), x1 = Math.max(...g.map((b) => b.x + b.w / 2));
      const z0 = Math.min(...g.map((b) => b.z - b.d / 2)), z1 = Math.max(...g.map((b) => b.z + b.d / 2));
      const y0 = Math.min(...g.map((b) => b.y - b.h / 2)), y1 = Math.max(...g.map((b) => b.y + b.h / 2));
      expect(Math.max(x1 - x0, z1 - z0), `${tag} footprint`).toBeLessThan(2.6);
      expect(y1 - y0, `${tag} height`).toBeLessThan(3.3);
      for (const b of g) expect(b.w * b.d, `${tag} block`).toBeLessThan(1.5);
    }
  });

  it('never carry anything structural: no lamp heads, no cars, nothing big, and every block of a piece shares the tag', () => {
    for (const g of groups.values()) for (const b of g) {
      expect(b.glow && b.color === C.lamp && b.h > 0.2).toBeFalsy();
      expect(b.w * b.h * b.d).toBeLessThan(2.5);
    }
    // What a car must not flatten is never a prop: built here from the same prefabs the street uses.
    const rng = new Rng(1);
    for (const [name, blocks] of [['hydrant', hydrant()], ['post box', postBox()], ['bollard', bollard()], ['lamp post', lamp(0, 0, 1, 0)], ['park globe', lamp(0, 0)], ['bench', bench()], ['stop sign', stopSign(rng)], ['traffic light', trafficLight(true)], ['street tree', streetTree(rng)], ['phone booth', phoneBooth()], ['cabinet', cabinet()]] as const)
      for (const b of blocks) expect(b.tag?.startsWith('prop:') ?? false, name).toBe(false);
    // And in the built town, no prop block is part of a parked car (those carry car tags, which a prop never overwrites).
    expect(world.blocks.filter((b) => b.tag === 'car' || b.tag?.startsWith('car:') || b.tag === 'part').length).toBeGreaterThan(10);
  });
});
