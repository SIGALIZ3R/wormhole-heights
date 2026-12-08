/**
 * The lift, as plain logic (no three.js, no DOM): where it stops, the floor picker, and the timing of a ride.
 * game.ts feeds it one player's controls and does what it says (sounds, the picker wheel, moving the hero).
 */

/** One place the lift stops: the garage (level 0) or a bunker floor (level 1..10). */
export interface LiftStop {
  /** 0 for the garage, else the floor's id. Also its index in the list of stops and on the picker wheel. */
  level: number;
  /** "G", "B1".."B10": what the counter shows. */
  label: string;
  name: string; blurb: string; color: number; icon: string;
  /** Centre of the cabin floor, and the way its door faces (yaw 0 looks along +z). */
  x: number; y: number; z: number; yaw: number;
  /** Who counts as standing in the lift: within `half` either side of the centre line, from `back` behind the centre to `front` ahead of it. */
  half: number; back: number; front: number;
}

/** The stop a body with its feet at (x, y, z) is standing in, or null. */
export function liftAt(stops: readonly LiftStop[], x: number, y: number, z: number): LiftStop | null {
  for (const s of stops) {
    if (Math.abs(y - s.y) > 1.2) continue;
    const dx = x - s.x, dz = z - s.z;
    if (dx * dx + dz * dz > 36) continue;
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
    const along = dx * sn + dz * cs, across = dx * cs - dz * sn;
    if (Math.abs(across) <= s.half && along >= -s.back && along <= s.front) return s;
  }
  return null;
}

/** Where someone stepping out of the lift at a stop is put: `out` metres ahead of the cabin's centre, `side` to its right. */
export function liftExit(s: LiftStop, out: number, side = 0): { x: number; z: number } {
  const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
  return { x: s.x + sn * out + cs * side, z: s.z + cs * out - sn * side };
}

/** Seconds: doors closing, the least a ride takes, what each floor passed adds, the most it takes, doors opening. */
export const RIDE = { close: 0.55, base: 1.1, perFloor: 0.24, max: 2.6, open: 0.55 } as const;

export interface LiftState {
  phase: 'pick' | 'ride';
  /** Level the rider got in at, level picked (lit on the wheel while picking), number of stops. */
  from: number; sel: number; n: number;
  /** Seconds in this phase. */
  t: number;
  /** Picker pointer, as on the other wheels (inside the unit circle, x right, y down). */
  px: number; py: number;
  /** Which way the move keys were last pushed (-1, 0, 1) and when they next repeat. */
  dir: number; repeat: number;
  /** Ride: how long the cabin travels, the level its counter shows, and whether the rider has been moved yet. */
  travel: number; shown: number; moved: boolean;
}

/** What a player is doing with their controls while the picker is open. */
export interface LiftInput {
  /** Relative pointing (mouse, turn keys) and where a thumbstick points, as for the other wheels. */
  lookX: number; lookY: number; stickX: number; stickY: number;
  /** The move keys or the left stick: forward and left step up towards the garage, back and right step down. */
  moveX: number; moveY: number;
  /** One-shot nudge (scroll wheel, a tap): -1 or 1. */
  nudge: number;
  confirm: boolean; cancel: boolean;
}

export function openLift(from: number, n: number): LiftState {
  return { phase: 'pick', from, sel: from, n, t: 0, px: 0, py: 0, dir: 0, repeat: 0, travel: 0, shown: from, moved: false };
}

/** The wedge a direction points at (x right, y down) on a wheel of n: entry 0 at the top, the rest clockwise. */
function sector(x: number, y: number, n: number): number {
  const turn = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
  return Math.round((turn / (Math.PI * 2)) * n) % n;
}

/**
 * One step with the picker open. Returns 'go' when a floor other than the one the lift is at was confirmed (the ride
 * has begun: call stepRide from now on), 'close' when the picker was dismissed, else 'open'.
 */
export function steerLift(s: LiftState, dt: number, c: LiftInput): 'open' | 'go' | 'close' {
  s.t += dt;
  if (Math.hypot(c.stickX, c.stickY) > 0.5) {
    s.px = c.stickX; s.py = c.stickY;
    s.sel = sector(c.stickX, c.stickY, s.n);
  } else if (c.lookX || c.lookY) {
    s.px += c.lookX * 4; s.py += c.lookY * 4;
    const len = Math.hypot(s.px, s.py);
    if (len > 1) { s.px /= len; s.py /= len; }
    if (len > 0.3) s.sel = sector(s.px, s.py, s.n);
  }
  // The move keys step round the ring, and keep stepping while held.
  const push = Math.abs(c.moveY) > 0.5 ? -Math.sign(c.moveY) : Math.abs(c.moveX) > 0.5 ? Math.sign(c.moveX) : 0;
  let step = c.nudge ? Math.sign(c.nudge) : 0;
  if (push !== s.dir) { s.dir = push; s.repeat = 0.36; step = step || push; }
  else if (push) { s.repeat -= dt; if (s.repeat <= 0) { s.repeat = 0.13; step = step || push; } }
  if (step) { s.sel = (((s.sel + step) % s.n) + s.n) % s.n; s.px = s.py = 0; }
  // A moment's grace, so the press that opened the picker cannot also answer it.
  if (s.t < 0.15) return 'open';
  if (c.cancel) return 'close';
  if (!c.confirm) return 'open';
  if (s.sel === s.from) return 'close';
  s.phase = 'ride'; s.t = 0; s.shown = s.from; s.moved = false;
  s.travel = Math.min(RIDE.max, RIDE.base + RIDE.perFloor * Math.abs(s.sel - s.from));
  return 'go';
}

/**
 * One step of a ride. `arrive` is true on the one step the rider should be moved to the picked stop (the doors are shut
 * and the cabin has got there), `tick` when the counter moved on a level, `done` when the doors are open again.
 */
export function stepRide(s: LiftState, dt: number): { arrive: boolean; tick: boolean; done: boolean } {
  s.t += dt;
  const k = Math.min(1, Math.max(0, (s.t - RIDE.close) / s.travel));
  // Ease in and out, like a cabin pulling away and settling.
  const e = k * k * (3 - 2 * k), was = s.shown;
  s.shown = Math.round(s.from + (s.sel - s.from) * e);
  const arrive = !s.moved && k >= 1;
  if (arrive) s.moved = true;
  return { arrive, tick: s.shown !== was, done: s.t >= RIDE.close + s.travel + RIDE.open };
}

/** What a ride looks like right now: how far the doors are shut (0 open, 1 shut), whether the cabin is moving, and which way (1 is down). */
export function rideView(s: LiftState): { doors: number; moving: boolean; dir: number; level: number } {
  const ease = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
  const out = s.t - RIDE.close - s.travel;
  const doors = out > 0 ? 1 - ease(out / RIDE.open) : ease(s.t / RIDE.close);
  return { doors, moving: s.t > RIDE.close && out < 0, dir: Math.sign(s.sel - s.from), level: s.shown };
}
