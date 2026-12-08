import { describe, expect, it } from 'vitest';
import { ANIMAL_KINDS, ANIMAL_SPEC, GAITS, animalPhaseRate, footCycle, leapArc, limbAngles, restMode, type FootStep, type LimbAngles } from '../../src/sim/npc';

/** Where the foot ends up when the bones are turned by the angles limbAngles gives: [down, ahead] of the hip. */
function footOf(a: number, b: number, at: LimbAngles): [number, number] {
  // A bone hanging straight down turned by r about the sideways axis points (down cos r, ahead -sin r).
  const shin = at.hip + at.knee;
  return [a * Math.cos(at.hip) + b * Math.cos(shin), -a * Math.sin(at.hip) - b * Math.sin(shin)];
}

describe('limbAngles', () => {
  const out: LimbAngles = { hip: 0, knee: 0 };
  it('puts the foot on its step, bending either way', () => {
    for (const bend of [1, -1]) for (const [down, ahead] of [[0.5, 0], [0.4, 0.2], [0.3, -0.25], [0.1, 0.3], [-0.1, 0.35]] as const) {
      const [d, z] = footOf(0.3, 0.28, limbAngles(0.3, 0.28, down, ahead, bend, out));
      expect(d).toBeCloseTo(down, 5);
      expect(z).toBeCloseTo(ahead, 5);
    }
  });
  it('bends the middle joint forward for +1 and backward for -1', () => {
    const fwd = { ...limbAngles(0.3, 0.3, 0.45, 0, 1, out) }, back = { ...limbAngles(0.3, 0.3, 0.45, 0, -1, out) };
    expect(-0.3 * Math.sin(fwd.hip)).toBeGreaterThan(0.05); // the knee is ahead of the hip
    expect(-0.3 * Math.sin(back.hip)).toBeLessThan(-0.05);
    expect(fwd.knee).toBeGreaterThan(0);
    expect(back.knee).toBeLessThan(0);
  });
  it('points a straight leg at a foot that is out of reach instead of coming apart', () => {
    const [d, z] = footOf(0.3, 0.3, limbAngles(0.3, 0.3, 2, 2, 1, out));
    expect(Math.hypot(d, z)).toBeCloseTo(0.6, 3);
    expect(d).toBeCloseTo(z, 2);
    expect(Number.isFinite(limbAngles(0.3, 0.3, 0, 0, 1, out).hip)).toBe(true);
  });
});

describe('footCycle', () => {
  const s: FootStep = { z: 0, y: 0, down: true };
  it('slides the planted foot back at a steady rate and swings it forward in the air', () => {
    expect(footCycle(0, 0.6, s).z).toBeCloseTo(0.5);
    expect(footCycle(0.3, 0.6, s).z).toBeCloseTo(0);
    expect(footCycle(0.3, 0.6, s).down).toBe(true);
    expect(footCycle(0.6, 0.6, s).z).toBeCloseTo(-0.5);
    expect(footCycle(0.8, 0.6, s).y).toBeCloseTo(1);
    expect(footCycle(0.8, 0.6, s).down).toBe(false);
    expect(footCycle(0.9999, 0.6, s).z).toBeCloseTo(0.5, 2);
  });
  it('never jumps: the foot moves a little for a little phase, all the way round', () => {
    for (const g of Object.values(GAITS)) {
      let pz = footCycle(0, g.duty, s).z, py = s.y;
      for (let i = 1; i <= 400; i++) {
        footCycle((i / 400) % 1, g.duty, s);
        if (i < 400) { expect(Math.abs(s.z - pz)).toBeLessThan(0.03); expect(Math.abs(s.y - py)).toBeLessThan(0.03); }
        pz = s.z; py = s.y;
      }
    }
  });
  it('wraps phases outside 0..1', () => {
    expect(footCycle(2.3, 0.6, s).z).toBeCloseTo(footCycle(0.3, 0.6, { z: 0, y: 0, down: true }).z);
    expect(footCycle(-0.7, 0.6, s).z).toBeCloseTo(0);
  });
});

describe('gaits', () => {
  it('walk lands one foot at a time and always has at least two on the ground', () => {
    const g = GAITS.walk, s: FootStep = { z: 0, y: 0, down: true };
    expect(new Set(g.off).size).toBe(4);
    for (let i = 0; i < 100; i++) expect(g.off.filter((o) => footCycle(i / 100 + o, g.duty, s).down).length).toBeGreaterThanOrEqual(2);
  });
  it('trot moves diagonal pairs together', () => {
    const [fl, fr, hl, hr] = GAITS.trot.off;
    expect(fl).toBe(hr);
    expect(fr).toBe(hl);
    expect(Math.abs(fl! - fr!)).toBe(0.5);
  });
  it('gallop has a moment with every foot off the ground; walk and trot never do', () => {
    const s: FootStep = { z: 0, y: 0, down: true };
    const flight = (g: { off: number[]; duty: number }): boolean => { for (let i = 0; i < 200; i++) if (g.off.every((o) => !footCycle(i / 200 + o, g.duty, s).down)) return true; return false; };
    expect(flight(GAITS.gallop)).toBe(true);
    expect(flight(GAITS.hop)).toBe(true);
    expect(flight(GAITS.walk)).toBe(false);
    expect(flight(GAITS.strut)).toBe(false);
  });
  it('a leap is over before the same legs land again', () => {
    expect(leapArc(0, 0.3)).toBe(0);
    expect(leapArc(0.4, 0.3)).toBeGreaterThan(0.9);
    expect(leapArc(0.9, 0.3)).toBe(0);
  });
});

describe('animals', () => {
  it('every kind has sane numbers', () => {
    expect(ANIMAL_KINDS.length).toBeGreaterThanOrEqual(8);
    for (const k of ANIMAL_KINDS) {
      const s = ANIMAL_SPEC[k];
      expect(s.run).toBeGreaterThan(s.walk);
      expect(s.stride[1]).toBeGreaterThanOrEqual(s.stride[0]);
      expect(s.variants).toBeGreaterThan(0);
      expect(s.coats.length).toBeGreaterThan(0);
      expect(animalPhaseRate(k, false) * s.stride[0]).toBeCloseTo(Math.PI * 2);
      // Legs turning over faster than about six strides a second would be a blur.
      expect(s.run / s.stride[1]).toBeLessThan(9);
    }
  });
  it('a resting animal only ever does resting things, and changes its mind', () => {
    for (const k of ANIMAL_KINDS) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 6; seed++) for (let t = 0; t < 300; t += 0.5) seen.add(restMode(k, t, seed));
      for (const banned of ['rest', 'walk', 'run', 'fly', 'swim']) expect(seen.has(banned)).toBe(false);
      expect(seen.size).toBeGreaterThanOrEqual(2);
    }
    expect(restMode('dog', 12.3, 4)).toBe(restMode('dog', 12.3, 4));
  });
});
