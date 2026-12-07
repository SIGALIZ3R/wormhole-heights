import { describe, expect, it } from 'vitest';
import { moveBody, raycast, type Body } from '../../src/sim/collide';
import { BlockIndex, box, wall } from '../../src/world/blocks';

const flat = (): number => 0;
const body = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, r: 0.3, h: 1.8, grounded: false });

describe('moveBody', () => {
  it('lands on the ground and stays there', () => {
    const b = body(0, 2, 0);
    const index = new BlockIndex([]);
    for (let i = 0; i < 120; i++) { b.vy -= 22 / 60; moveBody(b, 1 / 60, index, flat); }
    expect(b.y).toBe(0);
    expect(b.grounded).toBe(true);
  });

  it('is stopped by a wall and slides along it', () => {
    const index = new BlockIndex([box(2, 1.5, 0, 0.5, 3, 20, 0)]);
    const b = body(0, 0, 0);
    b.grounded = true;
    for (let i = 0; i < 120; i++) { b.vx = 5; b.vz = 2; moveBody(b, 1 / 60, index, flat); }
    expect(b.x).toBeCloseTo(2 - 0.25 - 0.3, 5);
    expect(b.z).toBeGreaterThan(3);
  });

  it('steps up a low ledge but not a high one', () => {
    const index = new BlockIndex([box(2, 0.15, 0, 2, 0.3, 4, 0), box(6, 0.5, 0, 2, 1, 4, 0)]);
    const b = body(0, 0, 0);
    b.grounded = true;
    for (let i = 0; i < 30; i++) { b.vx = 4; moveBody(b, 1 / 60, index, flat); }
    expect(b.y).toBeCloseTo(0.3, 5);
    for (let i = 0; i < 120; i++) { b.vx = 4; b.vy -= 22 / 60; moveBody(b, 1 / 60, index, flat); }
    expect(b.x).toBeLessThan(5 - 0.29);
    expect(b.y).toBe(0);
  });

  it('walks through a door gap and bumps its head on a ceiling', () => {
    const index = new BlockIndex([...wall('x', 3, -5, 5, 0, 3, 0.2, 0, [{ from: -0.6, to: 0.6, top: 2.2 }]), box(0, 3.1, 0, 10, 0.2, 10, 0)]);
    const b = body(0, 0, 0);
    b.grounded = true;
    for (let i = 0; i < 90; i++) { b.vz = 4; moveBody(b, 1 / 60, index, flat); }
    expect(b.z).toBeGreaterThan(4);
    const j = body(2, 0, 0);
    j.vy = 12;
    for (let i = 0; i < 20; i++) moveBody(j, 1 / 60, index, flat);
    expect(j.y + j.h).toBeLessThanOrEqual(3.0 + 1e-6);
  });
});

describe('raycast', () => {
  it('reports the nearest block and its face', () => {
    const index = new BlockIndex([box(5, 1, 0, 1, 2, 1, 0), box(9, 1, 0, 1, 2, 1, 0)]);
    const hit = raycast(0, 1, 0, 1, 0, 0, 50, index);
    expect(hit?.dist).toBeCloseTo(4.5, 6);
    expect(hit?.nx).toBe(-1);
    expect(raycast(0, 1, 0, -1, 0, 0, 50, index)).toBeNull();
  });
  it('hits the ground when aimed down', () => {
    const hit = raycast(0, 2, 0, 0.6, -0.8, 0, 50, new BlockIndex([]), flat);
    expect(hit?.block).toBeNull();
    expect(hit!.dist).toBeGreaterThan(2);
    expect(hit!.dist).toBeLessThan(3);
  });
});
