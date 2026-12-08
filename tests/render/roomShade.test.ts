import { describe, expect, it } from 'vitest';
import { floorPatches } from '../../src/render/floorShade';
import { isPane, outwardSide } from '../../src/render/windowGlow';
import { BlockIndex, box, type Block } from '../../src/world/blocks';
import { C } from '../../src/world/palette';
import { buildWorld } from '../../src/world/town';

/** A room: floor slab, ceiling, a sofa (base and back), a table top on thin legs, a rug, and a lamp hung from the ceiling. */
function room(): Block[] {
  const floor = box(0, -0.1, 0, 10, 0.2, 10, 0x888888), ceiling = box(0, 3.1, 0, 10, 0.2, 10, 0x888888);
  const base = box(-2, 0.25, 0, 2.2, 0.5, 0.9, 0x336699, { inside: true }), back = box(-2, 0.6, -0.35, 2.2, 1.2, 0.2, 0x336699, { inside: true });
  const top = box(2, 0.75, 0, 1.4, 0.08, 0.9, 0x996633), leg = box(1.4, 0.35, 0.4, 0.08, 0.7, 0.08, 0x996633);
  const rug = box(2, 0.02, 0, 3, 0.04, 2, 0xaa4444, { inside: true }), lamp = box(0, 2.7, 0, 0.5, 0.4, 0.5, 0xffffff, { inside: true });
  return [floor, ceiling, base, back, top, leg, rug, lamp];
}

describe('grounding shade under furniture', () => {
  it('lays one patch per piece on the floor below it, and none for rugs, legs or hung lamps', () => {
    const blocks = room(), p = floorPatches(blocks, new BlockIndex(blocks));
    expect(p.length).toBe(2);
    const sofa = p.find((q) => q.x === -2)!, table = p.find((q) => q.x === 2)!;
    expect(sofa.y).toBeCloseTo(0, 2);
    expect(sofa.w).toBeGreaterThan(2.2);
    // The table stands over the rug: its shade lies on the rug, and is fainter for the gap under the top.
    expect(table.y).toBeCloseTo(0.04, 2);
    expect(table.alpha).toBeLessThan(sofa.alpha);
  });
  it('leaves furniture under the open sky to the sun', () => {
    const blocks = room().filter((b) => b.y < 3).map((b) => ({ ...b, inside: false }));
    expect(floorPatches(blocks, new BlockIndex(blocks)).length).toBe(0);
  });
  it('grounds furniture all over the real town without running away', () => {
    const w = buildWorld(), p = floorPatches(w.blocks, new BlockIndex(w.blocks));
    expect(p.length).toBeGreaterThan(2000);
    expect(p.length).toBeLessThanOrEqual(9000);
    for (const q of p) expect(q.alpha > 0.3 && q.alpha <= 0.9 && q.w < 7 && q.d < 7).toBe(true);
  });
});

describe('windows lit after dark', () => {
  it('knows a pane from other glass-coloured things and finds the side that is out of doors', () => {
    const pane = box(0, 1.5, 5, 1.2, 1.2, 0.06, C.glass), roof = box(0, 3.1, 2, 8, 0.2, 6, 0x888888);
    expect(isPane(pane)).toBe(true);
    expect(isPane(box(0, 1.5, 5, 1.2, 1.2, 0.6, C.glass))).toBe(false);
    expect(isPane({ ...pane, glow: true })).toBe(false);
    expect(outwardSide(pane, new BlockIndex([pane, roof]))).toEqual({ nx: 0, nz: 1 });
    // No roof on either side (a greenhouse wall, a bus shelter): not a room's window.
    expect(outwardSide(pane, new BlockIndex([pane]))).toBeNull();
  });
});
