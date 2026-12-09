/**
 * When the town's lights are on: street lamps, lit windows, porch and shop lights, car lights. One clock for all of them,
 * so they switch together. `t` is the time of day as the game keeps it (0 midnight, 0.25 dawn, 0.5 noon, 0.75 dusk).
 */

/** Fully on from dusk until dawn, faded over FADE either side: on for about half the day. */
export const LIGHTS_ON = 0.76;
export const LIGHTS_OFF = 0.24;
/** How long the switch-over takes, as a share of the day (0.04 of an eight-minute day is about 19 seconds). */
export const FADE = 0.04;

/** How far the lights are on at time of day `t`: 0 off, 1 fully on. */
export function lightsOn(t: number): number {
  const d = ((t % 1) + 1) % 1;
  // Distance into the night: positive after LIGHTS_ON, wrapping through midnight until LIGHTS_OFF.
  if (d >= LIGHTS_ON || d <= LIGHTS_OFF) return 1;
  if (d > LIGHTS_ON - FADE) return smooth((d - (LIGHTS_ON - FADE)) / FADE);
  if (d < LIGHTS_OFF + FADE) return smooth(1 - (d - LIGHTS_OFF) / FADE);
  return 0;
}

const smooth = (x: number): number => x * x * (3 - 2 * x);
