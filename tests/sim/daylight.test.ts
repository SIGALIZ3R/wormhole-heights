import { describe, expect, it } from 'vitest';
import { FADE, LIGHTS_OFF, LIGHTS_ON, lightsOn } from '../../src/sim/daylight';

describe('when the lights are on', () => {
  it('fully on from dusk through midnight to dawn, off at noon', () => {
    for (const t of [0, 0.1, 0.2, LIGHTS_OFF, LIGHTS_ON, 0.8, 0.9, 0.999]) expect(lightsOn(t)).toBe(1);
    for (const t of [LIGHTS_OFF + FADE, 0.35, 0.5, 0.65, LIGHTS_ON - FADE]) expect(lightsOn(t)).toBe(0);
  });

  it('is on for about half the day', () => {
    let sum = 0;
    for (let i = 0; i < 1000; i++) sum += lightsOn(i / 1000);
    expect(sum / 1000).toBeGreaterThan(0.45);
    expect(sum / 1000).toBeLessThan(0.55);
  });

  it('fades smoothly at each end and never jumps', () => {
    expect(lightsOn(LIGHTS_ON - FADE / 2)).toBeCloseTo(0.5, 5);
    expect(lightsOn(LIGHTS_OFF + FADE / 2)).toBeCloseTo(0.5, 5);
    let was = lightsOn(0);
    for (let i = 1; i <= 2000; i++) { const now = lightsOn(i / 2000); expect(Math.abs(now - was)).toBeLessThan(0.02); was = now; }
  });

  it('takes any time of day, wrapping round', () => {
    expect(lightsOn(1.5)).toBe(lightsOn(0.5));
    expect(lightsOn(-0.1)).toBe(lightsOn(0.9));
  });
});
