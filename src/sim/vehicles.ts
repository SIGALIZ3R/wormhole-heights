import { moveBody, type Body, type GroundFn } from './collide';
import type { Block, BlockIndex } from '../world/blocks';
import { localize } from '../i18n';

/** The cars of the street, in the order the traffic models come in (TRAFFIC_KINDS in render/props.ts). */
export const ROAD_KINDS = ['sedan', 'hatchback', 'pickup', 'van', 'taxi', 'police', 'bus', 'icecream'] as const;
export type RoadKind = (typeof ROAD_KINDS)[number];
/** Working vehicles that stand about town as blocks and are driven as they stand (no traffic model): the fire engine, the removals lorry. */
export type HeavyKind = 'fireengine' | 'lorry';
export type VehicleKind = 'car' | 'board' | 'glorp' | 'saucer' | 'broom' | 'kitty' | RoadKind | HeavyKind;

export interface VehicleSpec {
  label: string;
  r: number; h: number;
  maxSpeed: number; accel: number;
  /** Steers like a car (throttle + wheel) instead of going where the stick points. */
  steers: boolean;
  jump: number;
  flies: boolean;
  seats: number;
  /** Height of the riders above the vehicle's feet. */
  seatY: number;
  camDist: number;
  /** How far right of and above the riders the view turns about, so the crosshair is never on the back of a head (0.9 and 0.6 if left out). */
  camShoulder?: number; camLift?: number;
  /** The model's length (along its heading) and width, for the box it is collided with while parked (a square of side 2r if left out). */
  len?: number; wide?: number;
  /** Flyers only: climb and sink speed in m/s (13 if left out). */
  climb?: number;
  /** How fast a stick-driven ride swings round to face where it is going, per second (8 if left out). */
  turn?: number;
  /** Flyers only: with somebody at the stick it lifts itself this far off whatever is under it, so getting on is taking off. */
  hover?: number;
  /** Flyers only: it goes where its rider looks, so pushing on while looking up climbs and looking down dives (Drive.lift). */
  noseFly?: boolean;
  /** Steering rides: braking in m/s² (30), yaw rate at full lock in rad/s (2.1), how fast a sideways slide is scrubbed off per second (7). */
  brake?: number; steerRate?: number; grip?: number;
  /** Steering rides: how far the body leans in a turn and dips under braking, 1 for an ordinary car. */
  lean?: number;
  /** How much it weighs next to an ordinary car (1): what it shrugs off in a crash, and what it does to what it hits. */
  mass?: number;
  /** A street car, drawn with the traffic model of this number (its place in ROAD_KINDS) in the paint the vehicle carries. */
  road?: number;
  /** The riders sit inside a closed body and are not drawn. */
  closed?: boolean;
  /** Sound effect for its horn, and the engine sound it borrows ('car' if left out for a road car). */
  horn?: string; engine?: string;
}

export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  car: { label: 'the Rustbucket', r: 1.1, h: 1.5, maxSpeed: 24, accel: 14, steers: true, jump: 0, flies: false, seats: 2, seatY: 0.75, camDist: 8.5, camShoulder: 0, camLift: 1.3, len: 4.2, wide: 1.9 },
  board: { label: 'hoverboard', r: 0.45, h: 0.5, maxSpeed: 17, accel: 22, steers: false, jump: 9, flies: false, seats: 1, seatY: 0.42, camDist: 6, camShoulder: 0.55, camLift: 1.35, len: 1.4, wide: 0.6 },
  glorp: { label: 'the glorp', r: 0.9, h: 1.5, maxSpeed: 13, accel: 16, steers: false, jump: 15, flies: false, seats: 2, seatY: 1.45, camDist: 7.5, camShoulder: 0, camLift: 1.2, len: 2.6, wide: 1.4 },
  saucer: { label: 'the saucer', r: 1.9, h: 1.6, maxSpeed: 30, accel: 20, steers: false, jump: 0, flies: true, seats: 2, seatY: 0.75, camDist: 12, camShoulder: 0, camLift: 2.6 },
  // Flies like the saucer but is quicker on the stick, in the turn and in the climb.
  broom: { label: 'broomstick', r: 0.5, h: 0.6, maxSpeed: 27, accel: 26, steers: false, jump: 0, flies: true, seats: 2, seatY: 0.38, camDist: 6.5, camShoulder: 0.95, camLift: 0.75, len: 2.3, wide: 0.6, climb: 16, turn: 12, hover: 1.1, noseFly: true },
  // A small cat of Cat World, pony-sized, drawn with the cat rig (KITTY_SCALE times the town cat): quick, tight in the turn,
  // and Space jumps it 2 m up, over the water bowl's rim and up the cat tree's pads.
  kitty: { label: 'the kitty', r: 0.5, h: 1.1, maxSpeed: 15, accel: 30, steers: false, jump: 10, flies: false, seats: 2, seatY: 0.95, camDist: 6.5, camShoulder: 0.6, camLift: 1.1, len: 2, wide: 0.7, turn: 14, mass: 0.6 },
  // The street's own: every one of them can be taken. Quick ones turn and stop well, big ones do neither.
  sedan: road(0, 'the saloon', { maxSpeed: 26, accel: 13, len: 4.4, wide: 1.8, h: 1.45 }),
  hatchback: road(1, 'the hatchback', { maxSpeed: 24, accel: 14.5, steerRate: 2.5, len: 3.9, wide: 1.75, h: 1.45, mass: 0.85, horn: 'honk' }),
  pickup: road(2, 'the pickup', { maxSpeed: 23, accel: 11, steerRate: 1.9, grip: 6, len: 5, wide: 1.9, h: 1.7, mass: 1.3 }),
  van: road(3, 'the van', { maxSpeed: 20, accel: 9, steerRate: 1.7, brake: 22, lean: 1.5, len: 5, wide: 2, h: 2.1, mass: 1.6, camDist: 10.5, camLift: 1.9 }),
  taxi: road(4, 'the taxi', { maxSpeed: 27, accel: 14, steerRate: 2.3, len: 4.4, wide: 1.8, h: 1.55 }),
  police: road(5, 'the patrol car', { maxSpeed: 31, accel: 17, steerRate: 2.4, grip: 8.5, brake: 36, lean: 0.8, len: 4.6, wide: 1.85, h: 1.55, horn: 'siren' }),
  bus: road(6, 'the bus', { maxSpeed: 16, accel: 5.5, steerRate: 1.15, grip: 9, brake: 15, lean: 1.3, r: 1.25, len: 9, wide: 2.5, h: 3.2, mass: 4, camDist: 15, camLift: 3.2, horn: 'airhorn' }),
  // Scenery that works: these keep the blocks they were parked as for a body (Vehicle.blocks).
  fireengine: { ...road(0, 'the fire engine', { maxSpeed: 22, accel: 8, steerRate: 1.3, grip: 8, brake: 20, lean: 1.2, r: 1.25, len: 7.6, wide: 2.5, h: 2.6, mass: 3.5, camDist: 13.5, camLift: 2.9, horn: 'siren' }), road: undefined },
  lorry: { ...road(0, 'the removals lorry', { maxSpeed: 19, accel: 7, steerRate: 1.4, brake: 18, lean: 1.5, r: 1, len: 7.6, wide: 1.9, h: 2.9, mass: 2.6, camDist: 12.5, camLift: 3.1, horn: 'airhorn' }), road: undefined },
  icecream: road(7, 'the ice-cream van', { maxSpeed: 17, accel: 7, steerRate: 1.5, brake: 20, lean: 1.6, len: 5.4, wide: 2.1, h: 2.6, mass: 1.7, camDist: 11, camLift: 2.3, horn: 'jingle' }),
};
// The name a prompt shows ("E: ride the glorp") is read from the text table each time, in the player's language.
localize(VEHICLES, 'vehicle', ['label']);

function road(model: number, label: string, over: Partial<VehicleSpec>): VehicleSpec {
  return { label, r: 0.95, h: 1.45, maxSpeed: 24, accel: 13, steers: true, jump: 0, flies: false, seats: 2, seatY: 0.5, camDist: 9, camShoulder: 0, camLift: 1.5, len: 4.4, wide: 1.8, road: model, closed: true, horn: 'honk', engine: 'car', ...over };
}

/** True for a kind that came off the street (a parked car or one taken from the traffic). */
export const isRoadKind = (kind: VehicleKind): kind is RoadKind => VEHICLES[kind].road !== undefined;

export interface Vehicle {
  kind: VehicleKind;
  body: Body;
  yaw: number;
  /** Signed speed along yaw, for steering vehicles. */
  speed: number;
  /** Player indices; the first one drives. */
  riders: number[];
  /** Distance travelled, for wheel spin and leg gallop. */
  phase: number;
  jumpHeld: boolean;
  /** A street car's paint. */
  color?: number;
  /** A vehicle that is drawn as the very blocks it was parked as: those blocks, and the heading they were laid at. */
  blocks?: { list: readonly Block[]; yaw: number; x: number; y: number; z: number };
  /** How fast it is turning, rad/s (positive is a left turn), and how fast it slides sideways to its right, m/s. */
  yawRate: number; slip: number;
  /** For drawing, smoothed: lean about its length (positive tips it to its right), nose up, and the body's bob on its springs (metres, and its speed). */
  roll: number; pitch: number; bounce: number; bounceV: number;
  /** Tyres sliding this step (handbrake, or more turn than grip). */
  skid: boolean;
  /** Speed a wall took off it this step, m/s; 0 on a step without a knock. */
  impact: number;
  /** Something overhead stopped a flyer that was told to climb. */
  capped: boolean;
  /** 100 new; a street car smokes under 55 and is finished at 0. */
  health: number;
}

/** What the driver asks for. mx/mz are a world-space direction (camera-relative stick). */
export interface Drive {
  mx: number; mz: number;
  /** Stick as raw throttle/steer for steering vehicles. */
  throttle: number; steer: number;
  up: boolean; down: boolean; jump: boolean; boost: boolean;
  /** Steering rides: the handbrake (the back steps out). Left out, `jump` pulls it on rides that cannot jump. */
  handbrake?: boolean;
  /** Flyers: how hard to climb (1) or dive (-1) besides up and down: the rider's look, for rides that fly where they look. */
  lift?: number;
}

/** No flyer climbs past this: the academy's crag is 68 m high and its towers stand well above that. */
/** How many times the town cat a rideable kitty is drawn. */
export const KITTY_SCALE = 3.2;
export const FLIGHT_CEILING = 230;
/** Older name for FLIGHT_CEILING. */
export const SAUCER_CEILING = FLIGHT_CEILING;

export function createVehicle(kind: VehicleKind, x: number, y: number, z: number, yaw = 0): Vehicle {
  const s = VEHICLES[kind];
  return {
    kind, body: { x, y, z, vx: 0, vy: 0, vz: 0, r: s.r, h: s.h, grounded: false }, yaw, speed: 0, riders: [], phase: 0, jumpHeld: false,
    yawRate: 0, slip: 0, roll: 0, pitch: 0, bounce: 0, bounceV: 0, skid: false, impact: 0, capped: false, health: 100,
  };
}

const FEELER: Body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, h: 1, grounded: true };
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The floor under a body: the ground, or the top of whatever solid thing it is over (a roof, a wall walk, a car). */
export function floorUnder(b: Body, index: BlockIndex, ground: GroundFn): number {
  let floor = ground(b.x, b.z);
  index.query(b.x - b.r, b.x + b.r, b.z - b.r, b.z + b.r, (blk) => {
    const top = blk.y + blk.h / 2;
    if (top > floor && top <= b.y + 0.5 && Math.abs(b.x - blk.x) < blk.w / 2 + b.r && Math.abs(b.z - blk.z) < blk.d / 2 + b.r) floor = top;
  });
  return floor;
}

export function stepVehicle(v: Vehicle, drive: Drive | null, dt: number, index: BlockIndex, ground: GroundFn): void {
  const s = VEHICLES[v.kind];
  const b = v.body;
  const boost = drive?.boost ? 1.35 : 1;
  const yawWas = v.yaw, yWas = b.y, groundedWas = b.grounded;
  let squat = 0;
  v.skid = false; v.impact = 0; v.capped = false;
  if (s.steers) {
    // A car: the engine and brakes work along its length, the tyres scrub off whatever slides sideways, and the handbrake lets go of them.
    const th = drive?.throttle ?? 0, hand = !!drive && (drive.handbrake ?? (s.jump === 0 && drive.jump)), top = s.maxSpeed * boost, brake = s.brake ?? 30;
    let fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let vf = b.vx * fx + b.vz * fz, vl = b.vx * -fz + b.vz * fx;
    const vfWas = vf, slow = (rate: number): void => { vf -= Math.sign(vf) * Math.min(Math.abs(vf), rate * dt); };
    if (!drive) slow(4 + Math.abs(vf) * 0.9);
    else if (th > 0) { if (vf < -0.4) slow(brake * th); else vf += s.accel * th * boost * Math.max(0, 1 - (vf / top) ** 2) * dt; }
    else if (th < 0) { if (vf > 0.4) slow(brake * -th); else vf = Math.max(-top * 0.4, vf + s.accel * 0.7 * th * dt); }
    else slow(1.4 + Math.abs(vf) * 0.22);
    if (hand) slow(brake * 0.5);
    if (vf > top) vf = Math.max(top, vf - 8 * dt);
    // The wheel does less the faster it goes, and nothing standing still.
    const sp = Math.abs(vf), bite = Math.min(1, sp / 5) / (1 + sp / (s.maxSpeed * 0.9));
    v.yaw -= (drive?.steer ?? 0) * (s.steerRate ?? 2.1) * bite * (hand ? 1.4 : 1) * (vf < 0 ? -1 : 1) * dt;
    // Carry the motion over to the new heading: what is now sideways is a slide.
    const wx = fx * vf - fz * vl, wz = fz * vf + fx * vl;
    fx = Math.sin(v.yaw); fz = Math.cos(v.yaw);
    vf = wx * fx + wz * fz; vl = wx * -fz + wz * fx;
    vl *= Math.exp(-(s.grip ?? 7) * (hand ? 0.16 : 1) * dt);
    v.skid = b.grounded && (Math.abs(vl) > 3 || (hand && sp > 5));
    b.vx = fx * vf - fz * vl; b.vz = fz * vf + fx * vl;
    v.speed = vf; v.slip = vl;
    squat = (vf - vfWas) / dt;
  } else {
    const mx = drive?.mx ?? 0, mz = drive?.mz ?? 0;
    const k = Math.min(1, (s.accel / s.maxSpeed) * dt * (drive ? 2 : 1.2));
    b.vx += (mx * s.maxSpeed * boost - b.vx) * k;
    b.vz += (mz * s.maxSpeed * boost - b.vz) * k;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 1) {
      let diff = Math.atan2(b.vx, b.vz) - v.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * Math.min(1, (s.turn ?? 8) * dt);
    }
    v.speed = sp;
  }

  let rising = false;
  if (s.flies) {
    // Driven: holds its height unless told to climb or sink. Empty: settles gently to the ground.
    const climb = s.climb ?? 13;
    const lift = drive ? clamp((drive.up ? 1 : 0) - (drive.down ? 1 : 0) + (drive.lift ?? 0), -1, 1) : 0;
    let want = drive ? lift * climb : -4;
    // Somebody at the stick: it will not sit on the floor (unless held down), so getting on is already taking off.
    if (drive && !drive.down && s.hover) {
      const low = floorUnder(b, index, ground) + s.hover - b.y;
      if (low > 0) want = Math.max(want, Math.min(climb * 0.5, low * 3));
    }
    b.vy += (want - b.vy) * Math.min(1, (5 * climb / 13) * dt);
    if (b.y > FLIGHT_CEILING && b.vy > 0) b.vy = 0;
    rising = lift > 0.4 && b.y <= FLIGHT_CEILING && b.vy > 0;
  } else {
    const pressed = !!drive?.jump && !v.jumpHeld;
    if (pressed && b.grounded && s.jump > 0) { b.vy = s.jump; b.grounded = false; }
    b.vy -= 24 * dt;
    if (b.vy < -45) b.vy = -45;
  }
  v.jumpHeld = !!drive?.jump;

  const before = Math.hypot(b.vx, b.vz);
  // A car is longer than the circle it is collided as: a feeler the width of the car at whichever end leads stops its nose
  // (or its tail, backing up) at a wall, instead of half a bonnet going through it.
  let nosed = false;
  if (s.steers && s.len !== undefined && s.wide !== undefined && s.len > s.wide + 0.6 && before > 0) {
    const off = ((s.len - s.wide) / 2) * (v.speed < 0 ? -1 : 1), f = FEELER;
    f.x = b.x + Math.sin(v.yaw) * off; f.y = b.y; f.z = b.z + Math.cos(v.yaw) * off;
    f.vx = b.vx; f.vy = 0; f.vz = b.vz; f.r = s.wide / 2; f.h = b.h; f.grounded = b.grounded;
    if (moveBody(f, dt, index, ground).hitWall) { nosed = true; b.vx = f.vx; b.vz = f.vz; }
  }
  const res = moveBody(b, dt, index, ground);
  if (rising && b.vy === 0) v.capped = true;
  if (s.steers) {
    // What a wall took off it is the knock; what is left carries on along the wall.
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    if (res.hitWall || nosed) {
      v.impact = Math.max(0, before - Math.hypot(b.vx, b.vz));
      // A hard one throws it back a little instead of leaving it nose to the wall.
      if (v.impact > 5) { b.vx -= fx * Math.sign(v.speed) * Math.min(2.5, v.impact * 0.15); b.vz -= fz * Math.sign(v.speed) * Math.min(2.5, v.impact * 0.15); }
    }
    v.speed = b.vx * fx + b.vz * fz; v.slip = b.vx * -fz + b.vz * fx;
  }
  v.phase += Math.hypot(b.vx, b.vz) * dt;

  // How it sits, for whoever draws it: lean, nose, and the bob of its springs.
  let turn = v.yaw - yawWas;
  if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
  v.yawRate = turn / dt;
  const ease = (rate: number): number => Math.min(1, rate * dt);
  if (s.steers) {
    const lean = s.lean ?? 1;
    // The body rolls out of the turn and with the slide, squats under power and dives under the brakes.
    v.roll += (clamp((v.yawRate * v.speed * 0.011 + v.slip * 0.018) * lean, -0.16, 0.16) - v.roll) * ease(7);
    v.pitch += (clamp(squat * 0.0035 * lean, -0.075, 0.055) - v.pitch) * ease(7);
    // A kerb (or anything else stepped onto or off) kicks the springs.
    const dy = b.y - yWas;
    if (b.grounded && groundedWas && Math.abs(dy) > 0.04 && Math.abs(dy) < 0.6) v.bounceV += clamp(-dy * 14, -2.4, 2.4) * Math.min(1, Math.abs(v.speed) / 3);
    else if (b.grounded && !groundedWas) v.bounceV -= 1.6;
    v.bounceV += (-140 * v.bounce - 11 * v.bounceV) * dt;
    v.bounce = clamp(v.bounce + v.bounceV * dt, -0.16, 0.16);
  } else if (s.flies) {
    // Banks into the turn (the inside shoulder dips) and puts its nose where it is going.
    const sp = Math.hypot(b.vx, b.vz);
    v.roll += (clamp(-v.yawRate * Math.max(6, sp) * 0.03, -0.75, 0.75) * (drive ? 1 : 0) - v.roll) * ease(5);
    v.pitch += (clamp(Math.atan2(b.vy, Math.max(9, sp)) * 0.85, -0.6, 0.6) - v.pitch) * ease(6);
  }
}

/**
 * How hard a ride that flies where its rider looks should climb (1) or dive (-1): `push` is the stick (1 forward, -1 back)
 * and `pitch` how far the rider looks down, in radians, from the view's resting tilt. Looking about level does nothing.
 */
export function lookLift(push: number, pitch: number): number {
  const up = -pitch, a = Math.abs(up);
  return a < 0.14 ? 0 : clamp(push, -1, 1) * Math.sign(up) * Math.min(1, (a - 0.14) / 0.55);
}

/** How hard a knock is: nothing under a nudge, then health off the car and a dent's worth of noise. Heavy things shrug more off. */
export function crashDamage(kind: VehicleKind, impact: number): number {
  return impact < 3 ? 0 : ((impact - 3) * 2.2) / (VEHICLES[kind].mass ?? 1);
}

/** A parked car as the world's blocks describe it. */
export interface ParkedCar {
  /** The block tagged 'car' (its body), and every block of the car: body, cabin, lamps, wheels. */
  body: Block; blocks: Block[];
  /** Where it stands (the middle of its body, the road under its wheels) and which way its nose points. */
  x: number; y: number; z: number; yaw: number;
  kind: RoadKind | HeavyKind; color: number;
  /** False for a wreck on its belly, or one whose lamps are gone: nobody drives those. */
  runs: boolean;
  /** It is driven as the blocks it stands as (a fire engine, a lorry), not swapped for a street model. */
  own?: boolean;
  /** Said when it is taken: what had to be done first (a dust sheet pulled off). */
  note?: string;
}

/** The street model nearest to a parked body of this length and height (world/kit.ts car(): saloon, hatchback, estate, pickup, van, bubble car, coupe). */
export function roadKindFor(len: number, bodyHigh: number): RoadKind {
  if (bodyHigh > 0.74) return 'van';
  if (len > 4.7) return 'pickup';
  return len < 4 ? 'hatchback' : 'sedan';
}

/**
 * Finds every parked car in a list of blocks. world/kit.ts car() lays a car down as its body (tagged 'car') followed at once by
 * its cabin, lamps and wheels, so a car is that block and the run of blocks after it that lie within its outline.
 */
export function findParkedCars(blocks: readonly Block[]): ParkedCar[] {
  const out: ParkedCar[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const body = blocks[i]!;
    if (body.tag?.startsWith('car:')) {
      // A special: its first block is tagged 'car:<what>' and every other block of it 'part' (world prefabs do this).
      const what = body.tag.slice(4), mine: Block[] = [body];
      for (let j = i + 1; j < blocks.length && blocks[j]!.tag === 'part'; j++) mine.push(blocks[j]!);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity;
      for (const k of mine) { x0 = Math.min(x0, k.x - k.w / 2); x1 = Math.max(x1, k.x + k.w / 2); z0 = Math.min(z0, k.z - k.d / 2); z1 = Math.max(z1, k.z + k.d / 2); y0 = Math.min(y0, k.y - k.h / 2); }
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2, alongX = x1 - x0 > z1 - z0, cab = mine[1] ?? body;
      // The second block is the cab: it says which end is the front.
      const yaw = alongX ? (cab.x >= x ? Math.PI / 2 : -Math.PI / 2) : cab.z >= z ? 0 : Math.PI;
      const heavy = what === 'fireengine' || what === 'lorry';
      out.push({ body, blocks: mine, x, y: y0, z, yaw, kind: heavy ? what : 'sedan', color: body.color, runs: true, own: heavy, note: what === 'tarped' ? 'vehicle.note.tarped' : undefined });
      continue;
    }
    if (body.tag !== 'car') continue;
    const mine: Block[] = [body], base = body.y - body.h / 2;
    let lx = 0, lz = 0, lamps = 0, wheels = 0;
    for (let j = i + 1; j < blocks.length && j < i + 40; j++) {
      const k = blocks[j]!;
      if (k.tag === 'car' || Math.abs(k.x - body.x) > body.w / 2 + 0.4 || Math.abs(k.z - body.z) > body.d / 2 + 0.4 || k.y < base - 0.7 || k.y > base + 2.4) break;
      mine.push(k);
      if (k.glow && k.ghost && k.y < base + 0.6) { lx += k.x - body.x; lz += k.z - body.z; lamps++; }
      if (k.shape === 'sphere' && k.ghost && k.h > 0.5 && k.h < 0.8) wheels++;
    }
    const alongX = body.w > body.d, len = Math.max(body.w, body.d);
    // The headlamps say which end is the front; without them, guess along the body.
    const yaw = lamps ? (alongX ? (lx > 0 ? Math.PI / 2 : -Math.PI / 2) : lz > 0 ? 0 : Math.PI) : alongX ? Math.PI / 2 : 0;
    out.push({ body, blocks: mine, x: body.x, y: base - (wheels >= 4 ? 0.26 : 0), z: body.z, yaw, kind: roadKindFor(len, body.h), color: body.color, runs: wheels >= 4 && lamps > 0 });
  }
  return out;
}

/** Index of the nearest vehicle with a free seat within reach, or -1. */
export function nearestVehicle(list: Vehicle[], x: number, y: number, z: number, reach = 3.2): number {
  let best = -1, bestD = Infinity;
  list.forEach((v, i) => {
    if (v.riders.length >= VEHICLES[v.kind].seats) return;
    const d = Math.hypot(v.body.x - x, v.body.z - z) - v.body.r;
    if (d < reach && Math.abs(v.body.y - y) < 3 && d < bestD) { best = i; bestD = d; }
  });
  return best;
}
