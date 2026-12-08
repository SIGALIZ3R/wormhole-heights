import { describe, expect, it } from 'vitest';
import { LightGrid, clusterLights, snapFocus, sunPath } from '../../src/render/lookMath';

describe('sunPath', () => {
  it('is a unit vector that never sinks low enough to stretch shadows across the town', () => {
    for (let t = 0; t < 1; t += 0.01) {
      const s = sunPath(t);
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 6);
      expect(s.y).toBeGreaterThan(0.2);
    }
  });

  it('never stands straight overhead, so walls keep a lit and a shaded side at noon', () => {
    expect(sunPath(0.5).y).toBeLessThan(0.9);
  });

  it('has no shadow at the moment the sun hands over to the moon, and full shadows at noon and midnight', () => {
    expect(sunPath(0.25).shadow).toBe(0);
    expect(sunPath(0.75).shadow).toBe(0);
    expect(sunPath(0.5).shadow).toBe(1);
    expect(sunPath(0).shadow).toBe(1);
  });

  it('moves smoothly through the day (no jump while shadows are showing)', () => {
    for (let t = 0; t < 1; t += 0.002) {
      const a = sunPath(t), b = sunPath(t + 0.002);
      if (Math.min(a.shadow, b.shadow) > 0) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.02);
    }
  });
});

describe('snapFocus', () => {
  const dir = (() => { const s = sunPath(0.4); return { x: s.x, y: s.y, z: s.z }; })();
  const texel = 128 / 4096;

  it('moves the focus by less than a texel and leaves its depth along the light alone', () => {
    const f = { x: 12.3456, y: 1.7, z: -48.21 }, s = snapFocus(f, dir, texel);
    expect(Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z)).toBeLessThan(texel);
    expect(s.x * dir.x + s.y * dir.y + s.z * dir.z).toBeCloseTo(f.x * dir.x + f.y * dir.y + f.z * dir.z, 6);
  });

  it('gives the same answer for every focus inside one texel, and steps by whole texels', () => {
    const a = snapFocus({ x: 5, y: 0, z: 5 }, dir, texel);
    expect(snapFocus(a, dir, texel)).toEqual(expect.objectContaining({ x: expect.closeTo(a.x, 9), y: expect.closeTo(a.y, 9), z: expect.closeTo(a.z, 9) }));
    const b = snapFocus({ x: a.x + 0.001, y: a.y, z: a.z + 0.001 }, dir, texel);
    // The nudge only shows along the light (depth is not snapped): across it the map has not moved.
    const nb = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, nAlong = nb.x * dir.x + nb.y * dir.y + nb.z * dir.z;
    expect(Math.hypot(nb.x - dir.x * nAlong, nb.y - dir.y * nAlong, nb.z - dir.z * nAlong)).toBeLessThan(1e-9);
    const c = snapFocus({ x: a.x + 3.3, y: a.y, z: a.z - 7.1 }, dir, texel);
    // In the plane across the light the two differ by whole texels.
    const d = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }, along = d.x * dir.x + d.y * dir.y + d.z * dir.z;
    const across = Math.sqrt(Math.max(0, d.x * d.x + d.y * d.y + d.z * d.z - along * along));
    expect(across).toBeGreaterThan(1);
    const rl = Math.hypot(dir.x, dir.y), r = { x: -dir.y / rl, y: dir.x / rl };
    const steps = (d.x * r.x + d.y * r.y) / texel;
    expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
  });

  it('copes with a light lying along z', () => {
    const s = snapFocus({ x: 1.01, y: 2.02, z: 3.03 }, { x: 0, y: 0, z: 1 }, 0.5);
    expect(s).toEqual({ x: 1, y: 2, z: 3.03 });
  });
});

describe('lamp light', () => {
  const tube = (x: number, color = 0xffe0a0, indoor = true) => ({ x, y: 2.6, z: 0, w: 1.2, h: 0.08, d: 0.2, color, indoor });

  it('gathers the tubes of one fitting into one source, in their colour at full strength', () => {
    const out = clusterLights([tube(0.2), tube(1.4), tube(2.6)]);
    expect(out).toHaveLength(1);
    expect(out[0]!.x).toBeCloseTo(1.4, 5);
    expect(Math.max(out[0]!.r, out[0]!.g, out[0]!.b)).toBeCloseTo(1, 6);
    expect(out[0]!.b).toBeLessThan(out[0]!.r);
  });

  it('keeps indoor and outdoor glow apart, and far-apart lamps apart', () => {
    expect(clusterLights([tube(0.2), tube(0.4, 0xffe0a0, false)])).toHaveLength(2);
    expect(clusterLights([tube(0.2), tube(30)])).toHaveLength(2);
  });

  it('picks the nearest few, fades them out with distance and leaves outdoor ones off by day', () => {
    const src = clusterLights([tube(0), tube(9), tube(18), tube(60), tube(4, 0x66ccff, false)]);
    const grid = new LightGrid(src);
    const day = grid.pick(0, 2, 0, 2, 26, 0);
    expect(day).toHaveLength(2);
    expect(day.every((o) => o.s.indoor)).toBe(true);
    expect(day[0]!.s.x).toBeLessThan(day[1]!.s.x);
    expect(day[0]!.k).toBe(1);
    const night = grid.pick(0, 2, 0, 6, 26, 1);
    expect(night.some((o) => !o.s.indoor)).toBe(true);
    expect(night.some((o) => o.s.x > 50)).toBe(false);
    const edge = grid.pick(-7.5, 2, 0, 6, 26, 0).find((o) => o.s.x > 17)!;
    expect(edge.k).toBeGreaterThan(0);
    expect(edge.k).toBeLessThan(0.2);
  });

  it('counts height double, so the lamp on the floor above is not picked', () => {
    const grid = new LightGrid(clusterLights([{ x: 0, y: 16, z: 0, w: 1, h: 0.1, d: 1, color: 0xffffff, indoor: true }]));
    expect(grid.pick(0, 1.5, 0, 6, 26, 0)).toHaveLength(0);
    expect(grid.pick(0, 12, 0, 6, 26, 0)).toHaveLength(1);
  });
});
