import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng';
import { DAY_LENGTH } from '../render/daynight';
import { NPC_VARIANTS, animateAnimal, animateVehicle, buildAnimal, buildVehicle, flockBird, type VehicleRig } from '../render/props';
import { toon, toonVertex } from '../render/toon';
import {
  TIMETABLE, bankAngle, castNearest, gapAhead, isNight, junction, makePath, nearestS, newRace, nextStop, pathPos, pathTangent, pathTurn, periodAt, placeDice, stationShare, stepRace,
  stepRiders, wrapAngle, type FlightPath, type Junction, type RaceMove, type Rider, type StationRole, type Vec3,
} from '../sim/flight';
import { NPC_SPEC, animalPhaseRate, haltNpc, steerNpc, type Npc, type NpcPose } from '../sim/npc';
import { box } from '../world/blocks';
import { CASTLE } from '../world/castle';
import { C } from '../world/palette';
import type { Spot } from '../world/kit';
import type { GameCtx, Hero, Noise, System } from './system';

/**
 * Life at the academy. The castle is data (CASTLE: seats, work posts, lessons, walks, flight loops, rings) and this file
 * fills it with people, read at start-up so the castle can change without this file noticing:
 *  - a school day (sim/flight.ts TIMETABLE) whose bell moves everybody: lessons with a teacher at the front, meals in the
 *    refectory, readers in the library, loungers in the cloister, an assembly, the night watch;
 *  - walkers with somewhere to be on the grounds, the ramparts and the grand stair; a groundskeeper with a lantern and a cat;
 *  - broom riders on the flight loops, a flying lesson over the broom lawn, owls by day and bats by night, glow-moths after dark;
 *  - the ring race, with its sign, start gate, clock and prize.
 * The castle has several hundred places with somebody "in" them and a small cast of bodies: only the places near a hero
 * are given one (castNearest), and a wizard who has to be somewhere else simply pops over, in a puff.
 */

/** Beyond this from every hero the academy sleeps: nobody is steered, nothing of ours is drawn. */
const REACH = 320;
const ROBES = [C.violet, C.roof, C.teal, C.blue, C.roofTeal, 0x3d3a5c, C.red, C.wallViolet, 0x8a4f7d, C.roofSlate];
const SPARK = [0xfff2b0, 0xffd27a, 0xbfe9ff, 0xd9c2ff];
/** The looks buildNpc has for a wizard, in its order: apprentice, archmage, witch, gatekeeper. */
const LOOK = { student: [0, 0, 2, 0], staff: [1, 2, 3, 1, 3] };

type Role = 'student' | 'reader' | 'keeper' | 'warden';
type Mood = 'walk' | 'pause' | 'chat' | 'startle' | 'flee';

/** A way to walk: round and round a loop, or there and back. y is the floor walked on (null: the open ground). */
interface Track { name: string; loop: boolean; pts: [number, number | null, number][] }

interface Walker {
  n: Npc; role: Role; mood: Mood;
  track: Track;
  /** The walk point being headed for, and which way along the track. */
  at: number; dir: 1 | -1;
  /** Seconds left hurrying (the bell has gone), and until it will stop to greet a hero again. */
  hurry: number; greetCd: number;
  /** This one's own line along the path, so a group does not walk in single file. */
  ox: number; oz: number; pace: number;
  /** Seconds left in the mood; seconds until it will stop for a chat again. */
  t: number; chatCd: number; mate: Walker | null; talkT: number;
  /** Where the fright came from. */
  nx: number; nz: number;
  /** For noticing a walker pushing at a wall. */
  lastX: number; lastZ: number; stuckT: number;
  wasDead: boolean;
  /** Was lying limp last step after a ride knocked them flying (Npc.rag). */
  wasLimp: boolean;
  /** A book that floats along in front of a reader, or the keeper's lantern. */
  prop: THREE.Object3D | null; propSet: boolean;
}

interface Flyer extends Rider {
  n: Npc; rig: VehicleRig;
  /** The rider's own model, if we could find it, so it pitches and banks with the broom. */
  body: THREE.Object3D | null;
  path: number; base: number; lane: number; phase: number;
  mode: 'fly' | 'fall';
  /** Coming from somewhere else: another loop (a peel-off) or a spot on the ground (take-off), blended in over bd seconds. */
  from: { path: number; s: number } | Vec3 | null; bt: number; bd: number;
  peelCd: number; spook: number;
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
  /** The riderless broom on its way down. */
  fx: number; fy: number; fz: number; spinX: number; spinZ: number; fallT: number; landed: boolean;
  emit: number;
}

/** A place somebody can be put: a seat, a work post, a place in a lesson, a broom over the lawn. */
interface Station {
  x: number; y: number; z: number; yaw: number;
  i: number; room: string; role: StationRole; sit: boolean; inside: boolean; staff: boolean;
  /** Reads a floating book while sitting here. */
  book: boolean;
  who: Actor | null;
  /** Was within casting range at the last pass; seconds until somebody pops in (-1: nobody is coming); seconds it stays empty after a fright. */
  near: boolean; due: number; cool: number;
}

/** One of the cast: a body that is either parked out of the world or stands in a station. */
interface Actor {
  n: Npc; staff: boolean; st: Station | null; parked: boolean; seed: number;
  /** Seconds until it pops off again (-1: staying), left of a fright, until the next spark, until it greets again. */
  leave: number; scare: number; cast: number; greet: number; waveT: number;
  nx: number; ny: number; nz: number;
}

interface Bolt { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; color: number; puff: number }

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const paint = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
  const c = new THREE.Color(color), flat = g.index ? g.toNonIndexed() : g, n = flat.attributes.position!.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  flat.setAttribute('color', new THREE.BufferAttribute(a, 3));
  flat.deleteAttribute('uv');
  return flat;
};

/** An open book, spine down, pages fanned: it reads itself to whoever walks behind it. */
function buildBook(color: number): THREE.Object3D {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.018, 0.27), toon(color));
    cover.position.set(s * 0.094, 0.03, 0); cover.rotation.z = s * 0.32;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.25), toon(C.trim));
    pages.position.set(s * 0.09, 0.052, 0); pages.rotation.z = s * 0.32;
    g.add(cover, pages);
  }
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.16), toon(C.red));
  ribbon.position.set(0.01, 0.03, 0.2); ribbon.rotation.x = 0.5;
  g.add(ribbon);
  g.rotation.order = 'YXZ';
  return g;
}

/** The same book as one geometry, for the readers at their tables (one instanced mesh for all of them). */
function bookGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(paint(new THREE.BoxGeometry(0.2, 0.018, 0.27).rotateZ(s * 0.32).translate(s * 0.094, 0.03, 0), 0x7a3b2e));
    parts.push(paint(new THREE.BoxGeometry(0.18, 0.03, 0.25).rotateZ(s * 0.32).translate(s * 0.09, 0.052, 0), C.trim));
  }
  return mergeGeometries(parts)!;
}

/** A lantern that follows its owner about at shoulder height, with no hand on it. */
function buildLantern(): THREE.Object3D {
  const g = new THREE.Group(), iron = toon(C.metalDark);
  const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.15, 8), toon(0xffd27a, true));
  flame.userData.noInk = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.09, 8), iron), base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 8), iron);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.009, 5, 10), iron);
  cap.position.y = 0.12; base.position.y = -0.09; loop.position.y = 0.19;
  g.add(flame, cap, base, loop);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 4), iron);
    bar.position.set(Math.sin(i * Math.PI / 2 + 0.785) * 0.072, 0, Math.cos(i * Math.PI / 2 + 0.785) * 0.072);
    g.add(bar);
  }
  g.rotation.order = 'YXZ';
  return g;
}

/** Words painted on a board. Null where there is no canvas (tests). */
function board(lines: [string, number][], w: number, h: number, bg: string, fg: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = Math.max(4, h * 0.03); g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const total = lines.reduce((a, l) => a + l[1] * 1.25, 0);
  let y = (h - total) / 2;
  for (const [text, size] of lines) {
    g.font = `bold ${size}px "Trebuchet MS", "Arial Rounded MT Bold", sans-serif`;
    g.fillText(text, w / 2, y + size * 0.62, w * 0.9);
    y += size * 1.25;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** What the staff say to a hero who walks up, by job. */
const GREETINGS: [RegExp, string[]][] = [
  [/cook|scullion/i, ['Cook: "Out of my kitchen, unless you can peel."', 'Cook: "Soup is at the bell and not before."']],
  [/guard|porter/i, ['Porter: "Visitors sign the book. There is no book."', 'Guard: "Nothing to see down here. Officially."']],
  [/matron/i, ['Matron: "If it glows, do not lick it."']],
  [/garden|paddock/i, ['Gardener: "Mind the thistles. They mind you."']],
  [/master|coach|flying/i, ['Coach: "Elbows in, chin up, and do not look down!"', 'Coach: "A broom knows when you are nervous."']],
  [/owl/i, ['Owl keeper: "No post for you. The owls checked twice."']],
  [/quarter|armour/i, ['Quartermaster: "Bring it back in one piece. Or in a bag."']],
  [/./, ['Professor: "Late! Find a seat or become one."', 'Professor: "Questions at the end. There is no end."', 'Professor: "Wands away, please, we have guests."']],
];

export function createWizards(ctx: GameCtx): System {
  const rng = new Rng(7719), lite = ctx.lite;
  const paths: FlightPath[] = [];
  for (const loop of CASTLE.flight) { try { paths.push(makePath(loop)); } catch { /* a loop of fewer than three points is no loop */ } }
  /** links[a][b]: where a rider on loop a can swerve onto loop b. */
  const links: (Junction | null)[][] = paths.map((a, i) => paths.map((b, j) => (i === j ? null : junction(a, b))));
  const rings = CASTLE.rings;

  // Where people walk: the loop round the grounds, and the castle's own routes on its floors, walls and stairs.
  const tracks: Track[] = [];
  if (CASTLE.walk.length > 1) tracks.push({ name: 'Grounds', loop: true, pts: CASTLE.walk.map(([x, z]): [number, number | null, number] => [x, null, z]) });
  for (const r of CASTLE.routes ?? []) if (r.pts.length > 1) tracks.push({ name: r.name, loop: r.loop, pts: r.pts.map(([x, y, z]): [number, number | null, number] => [x, y, z]) });

  // Where people sit, work and learn.
  const stations: Station[] = [];
  const place = (s: Spot, room: string, role: StationRole, sit: boolean, staff: boolean, inside = !!s.inside): Station => {
    const i = stations.length, y = s.y ?? ctx.ground(s.x, s.z) + (sit ? 0.48 : 0);
    const st: Station = { i, x: s.x, y, z: s.z, yaw: s.yaw, room, role, sit, inside, staff, book: sit && /library|history|gallery|common/i.test(room) && placeDice(i, 99) < 0.7, who: null, near: false, due: -1, cool: 0 };
    stations.push(st);
    return st;
  };
  for (const s of CASTLE.seats ?? []) place(s, s.name ?? 'Seat', 'seat', true, /staff|top table|dais/i.test(s.name ?? ''));
  for (const s of CASTLE.posts ?? []) place(s, s.name ?? 'Post', 'post', false, true);
  for (const c of CASTLE.classes ?? []) {
    place(c.teacher, c.name, 'teacher', false, true, c.teacher.inside ?? true);
    for (const p of c.seats) place(p, c.name, 'pupil', (p.y ?? 0) > (c.teacher.y ?? 0) + 0.2, false, p.inside ?? true);
  }
  // The flying lesson: over the lawn the 'Broom lawn' bench looks out on, a teacher on the grass and a row of pupils in the air.
  const hovers: { st: Station; rig: VehicleRig }[] = [];
  {
    const lawn = (CASTLE.seats ?? []).find((s) => /broom lawn/i.test(s.name ?? ''));
    if (lawn && !lite) {
      const fx = Math.sin(lawn.yaw), fz = Math.cos(lawn.yaw), mx = lawn.x + fx * 6, mz = lawn.z + fz * 6, y = (lawn.y ?? ctx.ground(lawn.x, lawn.z) + 0.48) - 0.48;
      place({ x: mx - fx * 2.4, z: mz - fz * 2.4, yaw: lawn.yaw, y }, 'Flying lesson', 'teacher', false, true, false);
      for (const a of [-1.05, -0.35, 0.35, 1.05]) {
        const x = mx + (fx * Math.cos(a) + fz * Math.sin(a)) * 3.3, z = mz + (fz * Math.cos(a) - fx * Math.sin(a)) * 3.3;
        const st = place({ x, z, yaw: Math.atan2(mx - fx * 2.4 - x, mz - fz * 2.4 - z), y }, 'Broom lawn', 'hover', false, false, false);
        const rig = buildVehicle('broom');
        rig.root.rotation.order = 'YXZ'; rig.root.visible = false;
        ctx.scene.add(rig.root);
        hovers.push({ st, rig });
      }
    }
  }
  const S = stations.length;

  // The circle that holds everything of ours, for the one distance test that decides whether the academy is awake.
  let cx = CASTLE.arrive.x, cz = CASTLE.arrive.z, cr = 30;
  {
    const all: [number, number][] = [
      ...tracks.flatMap((t) => t.pts.map((p): [number, number] => [p[0], p[2]])), ...CASTLE.flight.flat().map((p): [number, number] => [p[0], p[2]]),
      ...rings.map((r): [number, number] => [r.x, r.z]), ...CASTLE.brooms.map((b): [number, number] => [b.x, b.z]), ...stations.map((s): [number, number] => [s.x, s.z]),
    ];
    if (all.length) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of all) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      cx = (x0 + x1) / 2; cz = (z0 + z1) / 2;
      cr = all.reduce((a, p) => Math.max(a, Math.hypot(p[0] - cx, p[1] - cz)), 0);
    }
  }
  const awakeFor = (x: number, z: number): boolean => Math.hypot(x - cx, z - cz) < cr + REACH;

  /** Makes a wizard and, when the game adds exactly one object to the scene for it, hands that model back too. */
  const spawn = (x: number, z: number, color: number, variant: number): { n: Npc; model: THREE.Object3D | null } => {
    const before = ctx.scene.children.length;
    const n = ctx.spawnNpc('wizard', x, z, color, variant);
    return { n, model: ctx.scene.children.length === before + 1 ? ctx.scene.children[before]! : null };
  };
  const looks = Math.max(1, NPC_VARIANTS.wizard);
  const look = (list: number[], i: number): number => (list[i % list.length]! % looks) + looks * (Math.floor(i / list.length) % 4);
  const face = (n: Npc, x: number, z: number): void => { if (Math.hypot(x - n.body.x, z - n.body.z) > 0.05) n.facing = Math.atan2(x - n.body.x, z - n.body.z); };

  // --- The school day --------------------------------------------------------
  /** Time of day (0 midnight, 0.5 noon). game.ts keeps the real one; we follow it through the test hook when there is one, and count for ourselves when not. */
  let clock = 0.4, simT = 0, awake = false, popCd = 0, sayCd = 0, sparkCd = 0;
  const realClock = (): void => { if (ctx.dayTime) clock = ctx.dayTime(); };
  realClock();
  let period = periodAt(clock);
  const occ = new Uint8Array(S);
  const fillOcc = (): void => { const kind = TIMETABLE[period]!.kind; stations.forEach((st, i) => (occ[i] = placeDice(i, period) < stationShare(kind, st.room, st.role) ? 1 : 0)); };
  fillOcc();

  const pop = (x: number, y: number, z: number, color: number): void => {
    ctx.fx.puff(x, y, z, 0xe9e2ff, 0.6); ctx.fx.puff(x, y + 0.5, z, color, 0.45); ctx.fx.hit(x, y + 0.2, z, color);
    if (popCd <= 0) { popCd = 0.22; ctx.play('pop'); }
  };

  // --- The cast: seated, posted and teaching ---------------------------------
  /** Places within BIND of a hero can have somebody (indoors: a little past where game.ts stops drawing people under a roof); outdoors, SEEN_OUT is as far as a seated figure is drawn. */
  const BIND_IN = lite ? 30 : 62, BIND_OUT = lite ? 60 : 140, SEEN_OUT = lite ? 40 : 126;
  const nStudents = S ? (lite ? 10 : 38) : 0, nStaff = S ? (lite ? 4 : 10) : 0;
  /** Storeys: a place this far above or below a hero is on another floor and gets nobody (a little further before it loses whoever it has). */
  const FLOOR_IN = 12, FLOOR_OUT = 17;
  const actors: Actor[] = [];
  for (let i = 0; i < nStudents + nStaff; i++) {
    const staff = i >= nStudents, k = staff ? i - nStudents : i;
    const { n } = spawn(CASTLE.arrive.x, CASTLE.arrive.z, staff ? [0x3d3a5c, C.roofSlate, C.hedge, 0x5b3f6e, C.woodDark][k % 5]! : ROBES[k % ROBES.length]!, look(staff ? LOOK.staff : LOOK.student, k));
    // Out of the world until a place near a hero needs somebody.
    n.dead = true; n.respawn = 1e9; n.driven = true; n.busy = true;
    actors.push({ n, staff, st: null, parked: true, seed: rng.range(0, 50), leave: -1, scare: 0, cast: 0, greet: rng.range(0, 6), waveT: 0, nx: 0, ny: 0, nz: 0 });
  }
  const free = (staff: boolean): Actor | null => actors.find((a) => a.parked && a.staff === staff) ?? null;
  const holdY = (st: Station): number => (st.sit ? st.y - 0.48 : st.y);
  const seat = (a: Actor, st: Station, puff: boolean): void => {
    const n = a.n, b = n.body;
    a.parked = false; a.st = st; st.who = a; st.due = -1; a.leave = -1; a.scare = 0; a.waveT = 0;
    n.dead = false; n.respawn = 0; n.health = NPC_SPEC.wizard.health; n.scale = 1; n.frozen = n.gooed = n.shrunk = n.stagger = 0; n.reel = n.lifted = n.going = false;
    n.driven = true; n.busy = true;
    b.x = st.x; b.y = holdY(st); b.z = st.z; b.vx = b.vy = b.vz = 0;
    n.homeX = st.x; n.homeZ = st.z; n.facing = st.yaw; n.pose = st.sit ? 'sit' : st.role === 'hover' ? 'fly' : 'idle';
    if (puff) pop(b.x, b.y + 0.9, b.z, n.color);
  };
  const park = (a: Actor, puff: boolean): void => {
    const n = a.n;
    if (a.st) { a.st.who = null; if (puff && !n.dead) pop(n.body.x, n.body.y + 0.9, n.body.z, n.color); }
    a.st = null; a.parked = true; a.leave = -1;
    n.dead = true; n.respawn = 1e9;
  };

  const rank = new Float32Array(S), wantS = new Uint8Array(S), wantT = new Uint8Array(S), held = new Uint8Array(S), chosen = new Uint8Array(S), nearNow = new Uint8Array(S), seenNow = new Uint8Array(S);
  /** Too far indoors to be watched closely (walls, mostly): whoever is there can be swapped for somebody nearer without ceremony. */
  const QUIET = lite ? 12 : 34;
  /** Decides who is where. `silent`: nobody is watching (the academy has just woken), so everyone is simply put in place. */
  const pass = (heroes: Hero[], silent: boolean): void => {
    for (let i = 0; i < S; i++) {
      const st = stations[i]!;
      let r = Infinity;
      nearNow[i] = seenNow[i] = 0;
      for (const h of heroes) {
        const hd = Math.hypot(h.x - st.x, h.z - st.z), vd = Math.abs(h.y - st.y);
        r = Math.min(r, hd + 2 * vd);
        if (hd < (st.inside ? BIND_IN : BIND_OUT) && vd < (st.who ? FLOOR_OUT : FLOOR_IN)) nearNow[i] = 1;
        if (hd < (st.inside ? QUIET : SEEN_OUT) && vd < FLOOR_OUT) seenNow[i] = 1;
      }
      rank[i] = r;
      const w = nearNow[i] && occ[i] && st.cool <= 0;
      wantS[i] = w && !st.staff ? 1 : 0; wantT[i] = w && st.staff ? 1 : 0; held[i] = st.who ? 1 : 0;
    }
    chosen.fill(0);
    const cast = [...castNearest(rank, wantS, held, nStudents), ...castNearest(rank, wantT, held, nStaff)];
    for (const i of cast) chosen[i] = 1;
    for (const a of actors) {
      if (!a.st) continue;
      const i = a.st.i;
      if (chosen[i]) { a.leave = -1; continue; }
      if (silent || !seenNow[i]) park(a, false);
      else if (!occ[i] && a.leave < 0) a.leave = rng.range(0.6, 9);
    }
    for (const i of cast) {
      const st = stations[i]!;
      if (st.who) continue;
      if (silent || !seenNow[i] || !st.near) { const a = free(st.staff); if (a) seat(a, st, false); } else if (st.due < 0) st.due = rng.range(0.4, 10);
    }
    for (let i = 0; i < S; i++) { const st = stations[i]!; st.near = !!nearNow[i]; if (!chosen[i]) st.due = -1; }
  };

  // Sparks thrown by the staff at whoever is making the noise: bright, loud and quite harmless.
  const bolts: Bolt[] = [];
  const throwSpark = (x: number, y: number, z: number, tx: number, ty: number, tz: number): void => {
    if (bolts.length >= 10) return;
    const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz) || 1, v = 15;
    bolts.push({ x, y, z, vx: (dx / d) * v, vy: (dy / d) * v, vz: (dz / d) * v, life: Math.min(1.5, Math.max(0.25, (d - 1) / v)), color: rng.pick(SPARK), puff: 0 });
    ctx.fx.hit(x, y, z, 0xfff2b0);
    if (sparkCd <= 0) { sparkCd = 0.7; ctx.play('sparkle'); }
  };
  const stepBolts = (dt: number): void => {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const s = bolts[i]!;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.life -= dt; s.puff -= dt;
      if (s.puff <= 0) { s.puff = 0.035; ctx.fx.puff(s.x, s.y + Math.sin(s.life * 30) * 0.15, s.z, s.color, 0.16); }
      if (s.life <= 0) { ctx.fx.hit(s.x, s.y, s.z, s.color); ctx.fx.puff(s.x, s.y, s.z, 0xffffff, 0.5); bolts.splice(i, 1); }
    }
  };

  let passT = 0;
  const stepCast = (dt: number, heroes: Hero[]): void => {
    passT -= dt;
    if (passT <= 0) { passT = 0.4; pass(heroes, false); }
    for (const st of stations) {
      if (st.cool > 0) st.cool -= dt;
      if (st.due >= 0) { st.due -= dt; if (st.due < 0) { st.due = -1; if (!st.who) { const a = free(st.staff); if (a) seat(a, st, true); } } }
    }
    for (const a of actors) {
      if (a.parked) continue;
      const n = a.n, st = a.st!, b = n.body;
      // Defeated: it burst where it was (game.ts does that) and its place stays empty for a while.
      if (n.dead) { st.who = null; st.cool = 25; a.st = null; a.parked = true; n.respawn = 1e9; continue; }
      if (a.leave >= 0) { a.leave -= dt; if (a.leave < 0) { park(a, true); continue; } }
      a.greet = Math.max(0, a.greet - dt);
      const t = simT + a.seed;
      let y = holdY(st);
      if (st.role === 'hover') { const up = Math.max(0, Math.sin(t * 0.19)); y += 1.5 + Math.sin(t * 0.8) * 0.4 + up * up * up * 2.4; }
      b.x = st.x; b.y = y; b.z = st.z; b.vx = b.vy = b.vz = 0; b.grounded = st.role !== 'hover';
      if (n.frozen > 0 || n.gooed > 0) continue;
      if (a.scare <= 0) for (const s of ctx.noises) if (Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) < s.loud) { a.scare = rng.range(2.5, 4.5); a.cast = rng.range(0.15, 0.6); a.nx = s.x; a.ny = s.y; a.nz = s.z; break; }
      const bold = st.staff && !st.sit;
      if (n.stagger > 0 && a.leave < 0) {
        // Hit: a pupil is gone in a puff, a teacher gives as good as a teacher is allowed to.
        if (!bold) { a.leave = 0.3; st.cool = 30; }
        else if (a.scare < 1) {
          let best = Infinity;
          for (const h of heroes) { const d = Math.hypot(h.x - b.x, h.z - b.z); if (d < best) { best = d; a.nx = h.x; a.ny = h.y; a.nz = h.z; } }
          a.scare = 3; a.cast = 0.1;
        }
      }
      if (a.scare > 0) {
        a.scare -= dt;
        if (bold) {
          face(n, a.nx, a.nz); n.pose = 'wave';
          a.cast -= dt;
          if (a.cast <= 0) { a.cast = rng.range(0.45, 0.85); throwSpark(b.x + Math.sin(n.facing) * 0.5, b.y + 1.75 * n.scale, b.z + Math.cos(n.facing) * 0.5, a.nx, a.ny + 1.1, a.nz); }
        } else n.pose = 'cower';
        continue;
      }
      // Somebody at work looks up when a hero walks in.
      if (bold) {
        const h = heroes.find((q) => Math.hypot(q.x - b.x, q.z - b.z) < 4.5 && Math.abs(q.y - b.y) < 2);
        if (h && a.greet <= 0) {
          a.greet = rng.range(14, 24); a.waveT = 2.2;
          if (sayCd <= 0) { sayCd = 22; ctx.say(rng.pick(GREETINGS.find(([re]) => re.test(st.room))![1]), 3.6); }
        }
        if (a.waveT > 0) { a.waveT -= dt; if (h) face(n, h.x, h.z); n.pose = 'wave'; continue; }
      }
      switch (st.role) {
        case 'seat': n.pose = 'sit'; n.facing = st.yaw + Math.sin(t * 0.37) * 0.22; break;
        case 'pupil':
          n.facing = st.yaw + Math.sin(t * 0.3) * 0.12;
          n.pose = st.sit ? 'sit' : Math.floor(t / 5) % 4 === 0 ? 'talk' : 'idle';
          break;
        case 'hover': n.pose = 'fly'; n.facing = st.yaw + Math.sin(t * 0.5) * 0.4; break;
        case 'teacher': { const u = t % 9; n.pose = u < 5.5 ? 'talk' : u < 7 ? 'wave' : 'idle'; n.facing = st.yaw + Math.sin(t * 0.45) * 0.5; break; }
        default: n.pose = Math.floor(t / 6) % 3 === 0 ? 'talk' : 'idle'; n.facing = st.yaw + Math.sin(t * 0.21) * 0.6;
      }
    }
  };

  // --- Walkers ---------------------------------------------------------------
  const walkers: Walker[] = [];
  const stopAt = (w: Walker, i: number): [number, number] => { const p = w.track.pts[i]!; return [p[0] + w.ox, p[2] + w.oz]; };
  const advance = (w: Walker): void => { [w.at, w.dir] = nextStop(w.at, w.dir, w.track.pts.length, w.track.loop); };
  const putOn = (w: Walker, i: number): void => {
    const p = w.track.pts[i]!, b = w.n.body;
    b.x = p[0] + w.ox; b.z = p[2] + w.oz; b.y = (p[1] ?? ctx.ground(b.x, b.z)) + 0.08; b.vx = b.vy = b.vz = 0;
    w.n.homeX = b.x; w.n.homeZ = b.z;
  };
  const addWalker = (track: Track, role: Role, at: number, k: number): void => {
    const ground = track.pts[0]![1] === null, tidy = role === 'keeper' || role === 'warden', wide = ground ? 0.9 : 0.3;
    const ox = tidy ? 0 : rng.range(-wide, wide), oz = tidy ? 0 : rng.range(-wide, wide), p = track.pts[at]!;
    const color = role === 'keeper' ? C.hedge : role === 'warden' ? 0x3d3a5c : ROBES[k % ROBES.length]!;
    const { n } = spawn(p[0] + ox, p[2] + oz, color, role === 'keeper' || role === 'warden' ? 3 : look(LOOK.student, k));
    n.busy = true; n.wait = 0;
    const w: Walker = {
      n, role, mood: 'walk', track, at, dir: k % 2 ? 1 : -1, hurry: 0, greetCd: rng.range(0, 10), ox, oz,
      pace: role === 'keeper' ? 0.55 : role === 'warden' ? 0.7 : role === 'reader' ? 0.6 : rng.range(0.82, 1.08),
      t: 0, chatCd: rng.range(4, 25), mate: null, talkT: 0, nx: 0, nz: 0, lastX: n.body.x, lastZ: n.body.z, stuckT: 0, wasDead: false, wasLimp: false, prop: null, propSet: false,
    };
    if (role === 'keeper') w.dir = 1;
    putOn(w, at); advance(w);
    w.lastX = n.body.x; w.lastZ = n.body.z;
    if (role === 'reader') w.prop = buildBook(ROBES[(k + 3) % ROBES.length]!);
    if (tidy) w.prop = buildLantern();
    if (w.prop) { w.prop.visible = false; ctx.scene.add(w.prop); }
    walkers.push(w);
  };
  {
    /** How many walk each track, and as what: the walls get the night watch, the stairs and courts get pupils. */
    const roster = (name: string): [number, Role] => (/north rampart/i.test(name) ? [2, 'warden'] : /rampart|wall/i.test(name) ? [1, 'warden'] : /upper court|stair/i.test(name) ? [3, 'student'] : /assembly/i.test(name) ? [0, 'student'] : /stars/i.test(name) ? [1, 'reader'] : [1, 'student']);
    let k = 0;
    tracks.forEach((track, ti) => {
      const n = track.pts.length, ground = track.pts[0]![1] === null;
      const [count, role] = ground ? [lite ? 4 : 8, 'student' as Role] : lite ? [ti % 3 === 1 ? 1 : 0, roster(track.name)[1]] : roster(track.name);
      for (let i = 0; i < count; i++) addWalker(track, ground ? (i === 0 ? 'keeper' : i % 4 === 3 ? 'reader' : 'student') : role, Math.min(n - 1, Math.floor(((i + 0.5) * n) / count)), k++);
    });
  }
  const keeper = walkers.find((w) => w.role === 'keeper') ?? null;

  const stand = (w: Walker, mood: Mood, t: number, pose: NpcPose = 'idle'): void => { w.mood = mood; w.t = t; haltNpc(w.n); w.n.pose = pose; };
  const stroll = (w: Walker): void => { w.mood = 'walk'; w.mate = null; w.stuckT = 0; w.lastX = w.n.body.x; w.lastZ = w.n.body.z; if (w.n.pose !== 'walk') w.n.pose = 'idle'; };
  const nearestStop = (w: Walker, x: number, y: number, z: number): number => {
    let best = 0, bd = Infinity;
    w.track.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[2] - z) + (p[1] === null ? 0 : Math.abs(p[1] - y) * 2); if (d < bd) { bd = d; best = i; } });
    return best;
  };

  const startle = (w: Walker, noise: Noise, d: number): void => {
    if (w.mate) { const m = w.mate; w.mate = null; m.mate = null; if (m.mood === 'chat') stroll(m); }
    w.nx = noise.x; w.nz = noise.z;
    face(w.n, noise.x, noise.z);
    // Close by, a scholar ducks behind his own sleeves; further off he only stares before he runs.
    stand(w, 'startle', d < 9 ? rng.range(1.2, 2.2) : rng.range(0.3, 0.7), d < 9 ? 'cower' : 'idle');
  };

  const stepWalker = (w: Walker, dt: number, heroes: Hero[]): void => {
    const n = w.n, b = n.body, P = w.track.pts.length;
    if (n.dead) { w.wasDead = true; if (w.mate) { const m = w.mate; w.mate = null; m.mate = null; if (m.mood === 'chat') stroll(m); } return; }
    if (w.wasDead) {
      // Back from a burst: stepNpc puts a body on the open ground, which is no use to somebody who lives on a wall.
      w.wasDead = false; w.propSet = false; n.busy = true;
      w.at = nearestStop(w, b.x, w.track.pts[w.at]![1] ?? b.y, b.z); putOn(w, w.at); advance(w); stroll(w);
    }
    // Knocked flying by a ride: nothing to do until they are up. Up again off their route (down off a rampart, away
    // over the crag), they cannot walk back to it: they pop back onto the nearest stop, in a puff.
    if (n.rag) { w.wasLimp = true; return; }
    if (w.wasLimp) {
      w.wasLimp = false;
      const at = nearestStop(w, b.x, b.y, b.z), p = w.track.pts[at]!, [sx, sz] = stopAt(w, at), sy = p[1] ?? ctx.ground(sx, sz);
      if (Math.abs(sy - b.y) > 1.2 || Math.hypot(sx - b.x, sz - b.z) > 15) {
        pop(b.x, b.y + 0.9, b.z, n.color);
        w.at = at; putOn(w, at); advance(w);
        pop(b.x, b.y + 0.9, b.z, n.color);
      }
      stroll(w);
    }
    w.chatCd = Math.max(0, w.chatCd - dt); w.hurry = Math.max(0, w.hurry - dt); w.greetCd = Math.max(0, w.greetCd - dt);
    if (w.mood !== 'startle' && w.mood !== 'flee') {
      for (const s of ctx.noises) {
        const d = Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z);
        if (d < s.loud) { startle(w, s, d); break; }
      }
    }
    if ((w.mood === 'walk' || w.mood === 'flee') && P > 1) {
      // Pushing at a wall, or at each other in a doorway: turn round and try the other way.
      w.stuckT += dt;
      if (w.stuckT > 2.5) {
        if (Math.hypot(b.x - w.lastX, b.z - w.lastZ) < 0.5 && n.frozen <= 0 && n.gooed <= 0) { w.dir = w.dir > 0 ? -1 : 1; advance(w); }
        w.stuckT = 0; w.lastX = b.x; w.lastZ = b.z;
      }
    }
    switch (w.mood) {
      case 'walk': {
        if (P < 2) { stand(w, 'pause', 4); break; }
        const [tx, tz] = stopAt(w, w.at);
        if (Math.hypot(tx - b.x, tz - b.z) < 1.1) {
          advance(w);
          if (w.hurry > 0) break;
          if (w.role === 'keeper') stand(w, 'pause', rng.range(3, 5.5));
          else if (w.role === 'warden') { if (rng.next() < 0.5) stand(w, 'pause', rng.range(2, 5)); }
          else { if (w.track.loop && rng.next() < 0.08) w.dir = w.dir > 0 ? -1 : 1; if (rng.next() < 0.3) stand(w, 'pause', rng.range(2, 6)); }
          break;
        }
        // A hero close by gets a wave from anyone without their nose in a book.
        if (w.greetCd <= 0 && w.role !== 'reader' && w.hurry <= 0) {
          const h = heroes.find((q) => Math.hypot(q.x - b.x, q.z - b.z) < 4.5 && Math.abs(q.y - b.y) < 2);
          if (h) { w.greetCd = rng.range(18, 35); face(n, h.x, h.z); stand(w, 'pause', 1.8, 'wave'); break; }
        }
        steerNpc(n, tx, tz, w.hurry > 0 ? 1.85 : w.pace);
        break;
      }
      case 'pause': {
        w.t -= dt;
        const h = heroes.find((q) => Math.hypot(q.x - b.x, q.z - b.z) < 6 && Math.abs(q.y - b.y) < 3);
        if (h && w.role !== 'reader') { face(n, h.x, h.z); n.pose = 'wave'; } else if (n.pose === 'wave') n.pose = 'idle';
        if (w.t <= 0) stroll(w);
        break;
      }
      case 'chat': {
        const m = w.mate;
        if (!m || m.n.dead || m.mood !== 'chat') { w.chatCd = rng.range(20, 45); stroll(w); break; }
        face(n, m.n.body.x, m.n.body.z);
        w.t -= dt; w.talkT -= dt;
        // One holds forth, the other waits for a gap; only the first of the pair keeps the clock.
        if (w.talkT <= 0 && walkers.indexOf(w) < walkers.indexOf(m)) {
          w.talkT = rng.range(1.6, 3.4);
          const mine = n.pose !== 'talk';
          n.pose = mine ? 'talk' : 'idle'; m.n.pose = mine ? 'idle' : 'talk';
        }
        if (w.t <= 0) {
          w.chatCd = rng.range(25, 50); m.chatCd = rng.range(25, 50);
          m.mate = null; stand(m, 'pause', 1.2, 'wave');
          stroll(w);
        }
        break;
      }
      case 'startle':
        w.t -= dt;
        if (w.t <= 0) {
          // Off to whichever neighbouring stop lies further from the bang.
          const here = nearestStop(w, b.x, b.y, b.z), [a] = nextStop(here, 1, P, w.track.loop), [c] = nextStop(here, -1, P, w.track.loop);
          const pa = w.track.pts[a]!, pc = w.track.pts[c]!, da = Math.hypot(pa[0] - w.nx, pa[2] - w.nz), dc = Math.hypot(pc[0] - w.nx, pc[2] - w.nz);
          w.dir = da >= dc ? 1 : -1; w.at = da >= dc ? a : c;
          w.mood = 'flee'; w.t = rng.range(3.5, 5.5); w.stuckT = 0; w.lastX = b.x; w.lastZ = b.z;
        }
        break;
      case 'flee': {
        w.t -= dt;
        if (P < 2 || w.t <= 0) { stand(w, 'pause', rng.range(1.5, 3)); break; }
        const [tx, tz] = stopAt(w, w.at);
        if (Math.hypot(tx - b.x, tz - b.z) < 1.4) advance(w);
        steerNpc(n, tx, tz, 2.3, 'panic');
        break;
      }
    }
  };

  const meet = (): void => {
    for (let i = 0; i < walkers.length; i++) {
      const a = walkers[i]!;
      if (a.mood !== 'walk' || a.role === 'keeper' || a.role === 'warden' || a.chatCd > 0 || a.hurry > 0 || a.n.dead) continue;
      for (let j = i + 1; j < walkers.length; j++) {
        const b = walkers[j]!;
        if (b.mood !== 'walk' || b.role === 'keeper' || b.role === 'warden' || b.chatCd > 0 || b.n.dead) continue;
        const d = Math.hypot(a.n.body.x - b.n.body.x, a.n.body.z - b.n.body.z);
        if (d > 2.6 || d < 1.1 || Math.abs(a.n.body.y - b.n.body.y) > 1) continue;
        const t = rng.range(5, 10);
        a.mate = b; b.mate = a;
        face(a.n, b.n.body.x, b.n.body.z); face(b.n, a.n.body.x, a.n.body.z);
        stand(a, 'chat', t, 'talk'); stand(b, 'chat', t + 1, 'idle');
        a.talkT = rng.range(1.6, 3); b.talkT = 0;
        break;
      }
    }
  };

  /** The bell: a new period. Whoever is walking hurries, whoever has to be somewhere else goes there (see pass). */
  const ringBell = (heroes: Hero[]): void => {
    fillOcc();
    const close = heroes.some((h) => Math.hypot(h.x - cx, h.z - cz) < cr + 40);
    if (close) { ctx.play('bell'); ctx.say(`The academy bell: ${TIMETABLE[period]!.name.toLowerCase()}`, 3.5); }
    for (const w of walkers) {
      if (w.role === 'keeper' || w.role === 'warden' || w.n.dead || w.mood === 'startle' || w.mood === 'flee') continue;
      if (w.mate) { w.mate.mate = null; w.mate = null; }
      w.hurry = rng.range(10, 18);
      stroll(w);
    }
    passT = 0;
  };

  // --- Flyers --------------------------------------------------------------
  const flyers: Flyer[] = [];
  const onPath: Flyer[][] = paths.map(() => []);
  const nFly = paths.length ? (lite ? 3 : 10) : 0;
  const tmp: Vec3 = [0, 0, 0], tmp2: Vec3 = [0, 0, 0], tan: Vec3 = [0, 0, 1];
  {
    const total = paths.reduce((a, p) => a + p.length, 0);
    for (let i = 0; i < nFly; i++) {
      // Spread along all the loops laid end to end, so a long loop gets more riders than a short one.
      let u = ((i + 0.5) / nFly) * total, pi = 0;
      while (pi < paths.length - 1 && u > paths[pi]!.length) { u -= paths[pi]!.length; pi++; }
      const p = pathPos(paths[pi]!, u, tmp);
      const { n, model } = spawn(p[0], p[2], ROBES[(i * 3 + 1) % ROBES.length]!, (i + 2) % looks);
      n.driven = true; n.pose = 'fly'; n.body.y = p[1]; n.body.grounded = false;
      const rig = buildVehicle('broom');
      rig.root.rotation.order = 'YXZ'; rig.root.visible = false;
      ctx.scene.add(rig.root);
      if (model) model.rotation.order = 'YXZ';
      const base = rng.range(11, 17);
      flyers.push({
        n, rig, body: model, path: pi, s: u, v: base * 0.8, cruise: base, base, lane: rng.range(-1.6, 1.6), phase: rng.range(0, 6.28), mode: 'fly', from: null, bt: 0, bd: 1,
        peelCd: rng.range(8, 30), spook: 0, x: p[0], y: p[1], z: p[2], yaw: 0, pitch: 0, roll: 0, fx: 0, fy: 0, fz: 0, spinX: 0, spinZ: 0, fallT: 0, landed: false, emit: 0,
      });
    }
  }

  /** Where flyer f is at s on a loop: the loop's line, moved sideways into the flyer's own lane, with its bob. Leaves the heading in `tan`. */
  const lane = (path: FlightPath, s: number, f: Flyer, out: Vec3): Vec3 => {
    pathPos(path, s, out); pathTangent(path, s, tan);
    const hl = Math.hypot(tan[0], tan[2]) || 1, side = f.lane + Math.sin(f.phase * 0.37) * 0.5;
    out[0] += (tan[2] / hl) * side; out[1] += Math.sin(f.phase) * 0.22; out[2] -= (tan[0] / hl) * side;
    return out;
  };

  const fall = (f: Flyer): void => {
    f.mode = 'fall'; f.fallT = 0; f.landed = false; f.from = null;
    f.fx = Math.sin(f.yaw) * f.v * 0.7; f.fz = Math.cos(f.yaw) * f.v * 0.7; f.fy = 3;
    f.spinX = rng.range(3, 7) * (rng.next() < 0.5 ? -1 : 1); f.spinZ = rng.range(2, 6) * (rng.next() < 0.5 ? -1 : 1);
    // The next rider walks out to a broom stand and takes off from there.
    const st = CASTLE.brooms.length ? rng.pick(CASTLE.brooms) : CASTLE.arrive;
    f.n.homeX = st.x + Math.cos(st.yaw) * 1.4; f.n.homeZ = st.z - Math.sin(st.yaw) * 1.4;
    f.n.respawn = rng.range(9, 15);
  };

  const takeOff = (f: Flyer): void => {
    const b = f.n.body;
    f.mode = 'fly'; f.from = [b.x, b.y + 0.3, b.z]; f.bt = 0; f.bd = 5;
    let best = 0, bestD = Infinity, bestS = 0;
    paths.forEach((p, i) => { const s = nearestS(p, b.x, b.y + 15, b.z, 4); pathPos(p, s, tmp); const d = Math.hypot(tmp[0] - b.x, tmp[2] - b.z) + rng.range(0, 25); if (d < bestD) { bestD = d; best = i; bestS = s; } });
    f.path = best; f.s = bestS; f.v = 2; f.spook = 0; f.peelCd = rng.range(15, 40);
    f.x = b.x; f.y = b.y; f.z = b.z; f.pitch = -0.5; f.roll = 0;
    f.n.pose = 'fly'; f.n.driven = true;
    ctx.fx.puff(b.x, b.y + 0.2, b.z, 0xe8dcc0, 1.2);
  };

  const stepFlyers = (dt: number): void => {
    for (const list of onPath) list.length = 0;
    for (const f of flyers) {
      const n = f.n;
      if (f.mode === 'fly' && n.dead) fall(f);
      if (f.mode === 'fall') {
        if (!n.dead) takeOff(f);
        else {
          f.fallT += dt;
          if (!f.landed) {
            f.fy -= 14 * dt; f.fx *= 1 - 0.6 * dt; f.fz *= 1 - 0.6 * dt;
            f.x += f.fx * dt; f.y += f.fy * dt; f.z += f.fz * dt;
            f.pitch += f.spinX * dt; f.roll += f.spinZ * dt;
            const g = ctx.ground(f.x, f.z);
            if (f.y <= g - 0.26) { f.y = g - 0.26; f.landed = true; f.fallT = 0; f.pitch = 0; f.roll = 0.5; ctx.fx.puff(f.x, g + 0.1, f.z, 0xd8ccb0, 0.9); }
          }
          continue;
        }
      }
      f.spook = Math.max(0, f.spook - dt); f.peelCd = Math.max(0, f.peelCd - dt);
      if (f.spook <= 0) for (const s of ctx.noises) if (Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z) < s.loud * 1.5) { f.spook = 3.5; break; }
      f.cruise = n.frozen > 0 || n.gooed > 0 ? 0 : f.base * (f.spook > 0 ? 1.45 : 1) * (n.scale < 1 ? 0.7 : 1);
      onPath[f.path]!.push(f);
    }
    onPath.forEach((list, pi) => {
      if (!list.length) return;
      const path = paths[pi]!, ideal = path.length / list.length;
      // Whoever has open sky ahead hurries and whoever is closing up dawdles, so a loop's riders spread round it instead of queueing behind the slowest.
      list.forEach((f, i) => { const { gap } = gapAhead(path, list, i); if (gap !== Infinity) f.cruise *= Math.max(0.72, Math.min(1.3, 0.65 + (0.35 * gap) / ideal)); });
      stepRiders(path, list, dt);
    });
    for (const f of flyers) {
      if (f.mode !== 'fly') continue;
      const n = f.n, b = n.body, p = paths[f.path]!;
      // Changing loops where two of them brush past each other, if there is room to drop in.
      if (!f.from && f.peelCd <= 0) {
        for (let o = 0; o < paths.length; o++) {
          const j = links[f.path]![o];
          if (!j) continue;
          const past = (f.s - j.sa + p.length) % p.length;
          if (past > f.v * dt + 1e-6) continue;
          f.peelCd = rng.range(6, 12);
          if (rng.next() > 0.45) break;
          const q = paths[o]!;
          if (onPath[o]!.some((r) => Math.min((r.s - j.sb + q.length) % q.length, (j.sb - r.s + q.length) % q.length) < 16)) break;
          f.from = { path: f.path, s: f.s }; f.bt = 0; f.bd = 2.8;
          f.path = o; f.s = (j.sb + past) % q.length; f.peelCd = rng.range(25, 60);
          onPath[o]!.push(f); // counted on both loops for the rest of this step, which only makes the others more careful
          break;
        }
      }
      const path = paths[f.path]!;
      f.phase += dt * (1.7 + f.base * 0.04);
      let floor = 2.4, k = 1;
      if (f.from) {
        f.bt += dt;
        k = smooth(f.bt / f.bd);
        if (Array.isArray(f.from)) { tmp2[0] = f.from[0]; tmp2[1] = f.from[1]; tmp2[2] = f.from[2]; floor = 0.3; } else { f.from.s += f.v * dt; lane(paths[f.from.path]!, f.from.s, f, tmp2); }
        if (f.bt >= f.bd) f.from = null;
      }
      lane(path, f.s, f, tmp);
      let y = tmp2[1] + (tmp[1] - tmp2[1]) * k;
      const x = k < 1 ? tmp2[0] + (tmp[0] - tmp2[0]) * k : tmp[0], z = k < 1 ? tmp2[2] + (tmp[2] - tmp2[2]) * k : tmp[2];
      if (k >= 1) y = tmp[1];
      y = Math.max(y, ctx.ground(x, z) + floor);
      const dx = x - f.x, dy = y - f.y, dz = z - f.z, d = Math.hypot(dx, dy, dz);
      if (d > 1e-5 && d < 5) {
        f.yaw += wrapAngle(Math.atan2(dx, dz) - f.yaw) * Math.min(1, 7 * dt);
        // Nose up is a negative turn about x.
        f.pitch += (-Math.max(-0.7, Math.min(0.7, Math.asin(Math.max(-1, Math.min(1, dy / d))))) - f.pitch) * Math.min(1, 5 * dt);
      } else if (d >= 5) { f.yaw = Math.atan2(tan[0], tan[2]); }
      const hurt = n.stagger > 0 ? Math.sin(f.phase * 23) * 0.5 : 0;
      f.roll += (bankAngle(pathTurn(path, f.s), f.v) + hurt - f.roll) * Math.min(1, 3.5 * dt);
      f.x = x; f.y = y; f.z = z;
      b.vx = dt > 0 ? dx / dt : 0; b.vy = 0; b.vz = dt > 0 ? dz / dt : 0;
      b.x = x; b.y = y; b.z = z; b.grounded = false;
      n.facing = f.yaw; n.pose = 'fly';
    }
  };

  // Sparkles shed by the brooms: one pooled mesh, a ring buffer of motes.
  const MOTES = Math.max(1, nFly * 18);
  const mote = { x: new Float32Array(MOTES), y: new Float32Array(MOTES), z: new Float32Array(MOTES), life: new Float32Array(MOTES), next: 0 };
  const moteMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), MOTES);
  moteMesh.userData.noInk = true; moteMesh.frustumCulled = false; moteMesh.visible = false;
  const col = new THREE.Color(), mat = new THREE.Matrix4(), quat = new THREE.Quaternion(), vPos = new THREE.Vector3(), vScale = new THREE.Vector3(), eul = new THREE.Euler();
  for (let i = 0; i < MOTES; i++) { moteMesh.setColorAt(i, col.setHex(SPARK[i % SPARK.length]!)); moteMesh.setMatrixAt(i, mat.makeScale(0, 0, 0)); }
  if (nFly) ctx.scene.add(moteMesh);

  // --- The ring race ---------------------------------------------------------
  const RING = { idle: 0x9a7ff0, first: 0xf6b24a, next: 0xfff0a0, done: 0x2f8f88, ahead: 0xc9a7ff };
  const ringMeshes: { hoop: THREE.Mesh; mat: THREE.MeshBasicMaterial; film: THREE.Mesh; filmMat: THREE.MeshBasicMaterial; flash: number }[] = [];
  const ringGroup = new THREE.Group();
  ringGroup.visible = false;
  for (const r of rings) {
    const m = new THREE.MeshBasicMaterial({ color: RING.idle });
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r.r, Math.max(0.14, r.r * 0.055), 8, 40), m);
    const fm = new THREE.MeshBasicMaterial({ color: RING.next, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const film = new THREE.Mesh(new THREE.CircleGeometry(r.r * 0.95, 32), fm);
    hoop.userData.noInk = film.userData.noInk = true;
    hoop.position.set(r.x, r.y, r.z); hoop.rotation.y = r.yaw;
    film.position.copy(hoop.position); film.rotation.y = r.yaw; film.visible = false;
    ringGroup.add(hoop, film);
    ringMeshes.push({ hoop, mat: m, film, filmMat: fm, flash: 0 });
  }
  if (rings.length) ctx.scene.add(ringGroup);

  // The start: two striped masts either side of the first ring with a banner between their tops, and a signboard on the
  // field below that says what the rings are for. The masts and the sign's post are solid.
  const start = rings[0] ?? null, startG = start ? ctx.ground(start.x, start.z) : 0;
  let signX = 0, signZ = 0;
  if (start) {
    const lx = Math.cos(start.yaw), lz = -Math.sin(start.yaw), off = start.r + 1, top = start.y + start.r + 1.6, parts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const px = start.x + lx * off * s, pz = start.z + lz * off * s, g = ctx.ground(px, pz), h = top - g, bands = Math.max(2, Math.round(h / 1.4));
      for (let i = 0; i < bands; i++) parts.push(paint(new THREE.CylinderGeometry(0.2, 0.2, h / bands, 10).translate(px, g + (i + 0.5) * (h / bands), pz), i % 2 ? C.trim : C.violet));
      parts.push(paint(new THREE.SphereGeometry(0.36, 10, 8).translate(px, top + 0.25, pz), 0xf6b24a));
      ctx.index.add(box(px, g + h / 2, pz, 0.44, h, 0.44, C.violet, { tag: 'ring-gate' }));
    }
    parts.push(paint(new THREE.BoxGeometry(off * 2, 1.15, 0.1).rotateY(start.yaw).translate(start.x, top - 0.7, start.z), C.violet));
    // The sign stands on the field between where a portal drops you and the nearest broom, facing the arrival.
    const field = CASTLE.places.find((p) => Math.hypot(p.x - start.x, p.z - start.z) < 30) ?? { x: start.x, z: start.z };
    const broom = CASTLE.brooms.reduce<{ x: number; z: number } | null>((b, q) => (Math.hypot(q.x - field.x, q.z - field.z) < 40 && Math.abs(q.y - startG) < 6 && (!b || Math.hypot(q.x - field.x, q.z - field.z) < Math.hypot(b.x - field.x, b.z - field.z)) ? q : b), null) ?? { x: field.x + 6, z: field.z };
    const bd = Math.hypot(broom.x - field.x, broom.z - field.z) || 1, ux = (broom.x - field.x) / bd, uz = (broom.z - field.z) / bd;
    signX = field.x + ux * Math.min(5, bd * 0.6) - uz * 2.2; signZ = field.z + uz * Math.min(5, bd * 0.6) + ux * 2.2;
    const sg = ctx.ground(signX, signZ), syaw = Math.atan2(field.x - signX, field.z - signZ);
    for (const s of [-1, 1]) parts.push(paint(new THREE.BoxGeometry(0.16, 2.7, 0.16).translate(s * 1.25, 1.35, 0).rotateY(syaw).translate(signX, sg, signZ), C.woodDark));
    parts.push(paint(new THREE.BoxGeometry(3, 1.7, 0.12).translate(0, 2.05, 0).rotateY(syaw).translate(signX, sg, signZ), C.wood));
    parts.push(paint(new THREE.BoxGeometry(3.3, 0.16, 0.5).translate(0, 3, 0).rotateY(syaw).translate(signX, sg, signZ), C.roofSlate));
    ctx.index.add(box(signX, sg + 1.5, signZ, Math.abs(Math.cos(syaw)) * 2.7 + 0.3, 3, Math.abs(Math.sin(syaw)) * 2.7 + 0.3, C.wood, { tag: 'ring-sign' }));
    ringGroup.add(new THREE.Mesh(mergeGeometries(parts)!, toonVertex()));
    const words = board([['RING RACE', 92], ['Borrow a broom.', 50], ['Fly through the golden ring', 50], [`and take all ${rings.length} against the clock.`, 44]], 768, 432, '#f3e9c8', '#3d2a5c');
    const flag = board([['START', 150]], 1024, 160, '#5b3f9e', '#ffe9a0');
    if (words) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.55), new THREE.MeshBasicMaterial({ map: words }));
      face.userData.noInk = true;
      face.position.set(signX + Math.sin(syaw) * 0.07, sg + 2.05, signZ + Math.cos(syaw) * 0.07); face.rotation.y = syaw;
      ringGroup.add(face);
    }
    if (flag) for (const s of [0, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(off * 2 - 0.3, 1), new THREE.MeshBasicMaterial({ map: flag }));
      face.userData.noInk = true;
      const a = start.yaw + s * Math.PI;
      face.position.set(start.x + Math.sin(a) * 0.06, top - 0.7, start.z + Math.cos(a) * 0.06); face.rotation.y = a;
      ringGroup.add(face);
    }
  }

  const race = newRace();
  const prev: { x: number; y: number; z: number; ok: boolean }[] = [], moves: RaceMove[] = [];
  const secs = (t: number): string => `${t.toFixed(1)} s`;
  let tick = 0, promptCd = 4, fireworks = 0, fireT = 0, fireAt = 0;

  const stepRing = (dt: number, heroes: Hero[]): void => {
    const N = rings.length;
    moves.length = heroes.length; prev.length = heroes.length;
    heroes.forEach((h, i) => {
      const p = prev[i] ?? (prev[i] = { x: h.x, y: h.y, z: h.z, ok: false });
      // The middle of the rider, not their feet; a jump of metres in one step is a portal, not a pass.
      const y = h.y + h.h * 0.5, moved = Math.hypot(h.x - p.x, y - p.y, h.z - p.z);
      moves[i] = { riding: h.riding, flying: h.riding && Math.hypot(h.vx, h.vz) > 4 && p.ok && moved < 4, ax: p.x, ay: p.y, az: p.z, bx: h.x, by: y, bz: h.z };
      p.x = h.x; p.y = y; p.z = h.z; p.ok = true;
    });
    for (const e of stepRace(race, rings, dt, moves)) {
      if (e.type === 'ring') {
        const r = rings[e.ring]!;
        ringMeshes[e.ring]!.flash = 1;
        ctx.play('sparkle');
        ctx.fx.puff(r.x, r.y, r.z, RING.next, 1.6);
        if (e.ring + 1 < N) { ctx.say(e.ring === 0 ? `Ring race! Ring 1 of ${N}: follow the bright ring` : `Ring ${e.ring + 1} of ${N} · ${secs(race.time)}`, 2); tick = 1.6; }
      } else if (e.type === 'finish') {
        // The prize is stardust: game.ts adds `stars` when it hears of it.
        const stars = e.best ? 5 : 2;
        ctx.say(N === 1 ? 'Through the ring!' : e.best ? (e.before === Infinity ? `All ${N} rings in ${secs(e.time)}! +${stars} stardust` : `All ${N} rings in ${secs(e.time)}: a new best! +${stars} stardust`) : `All ${N} rings in ${secs(e.time)} (best ${secs(e.before)}) +${stars} stardust`, 6);
        ctx.play('win');
        ctx.emit({ type: 'rings', stars } as never);
        ringMeshes.forEach((m) => (m.flash = 1));
        fireworks = 3.2; fireT = 0; fireAt = N - 1;
      } else ctx.say(e.why === 'slow' ? 'Too slow: the rings went out' : 'Ring race abandoned', 3);
    }
    if (race.racer >= 0) {
      // The clock on screen, once a second between rings.
      tick -= dt;
      if (tick <= 0) { tick = 1; ctx.say(`Ring ${race.next + 1} of ${N} · ${race.time.toFixed(0)} s`, 1.25); }
    } else if (start && N > 1) {
      // Somebody near the start who is not racing is told what the rings are for, now and then.
      promptCd -= dt;
      if (promptCd <= 0) {
        promptCd = 1;
        for (const h of heroes) {
          if (!h.riding && Math.min(Math.hypot(h.x - signX, h.z - signZ), Math.hypot(h.x - start.x, h.z - start.z)) < 14 && Math.abs(h.y - startG) < 5) { ctx.say('Ring race: borrow a broom and fly through the golden ring', 5); promptCd = 50; break; }
          if (h.riding && Math.hypot(h.x - start.x, h.y - start.y, h.z - start.z) < 40) { ctx.say(`Ring race: fly through the golden ring to start the clock${race.best < Infinity ? ` (best ${secs(race.best)})` : ''}`, 4); promptCd = 35; break; }
        }
      }
    }
    if (fireworks > 0) {
      fireworks -= dt; fireT -= dt;
      if (fireT <= 0) {
        fireT = 0.16;
        const r = rings[fireAt]!;
        ctx.fx.portal(r.x + rng.range(-9, 9), r.y + rng.range(1, 9), r.z + rng.range(-9, 9), rng.pick(SPARK));
      }
    }
  };

  // --- Small company: the groundskeeper's snorf, owls and bats, glow-moths -----
  const cat = keeper && !lite ? { rig: buildAnimal('snorf', 0x8a6f9c, 0), x: keeper.n.body.x, y: keeper.n.body.y, z: keeper.n.body.z, yaw: 0, phase: 0, set: false } : null;
  if (cat) { cat.rig.root.visible = false; ctx.scene.add(cat.rig.root); }

  interface Bird { path: number; s0: number; v: number; a: number; b: number; bat: boolean; size: number }
  const birds: Bird[] = [];
  if (paths.length) {
    const nOwl = lite ? 4 : 12, nBat = lite ? 4 : 16;
    for (let i = 0; i < nOwl + nBat; i++) {
      const bat = i >= nOwl, pi = paths.length > 1 && bat ? 1 + (i % (paths.length - 1)) : i % paths.length;
      birds.push({ path: pi, s0: rng.range(0, paths[pi]!.length), v: (bat ? rng.range(9, 13) : rng.range(5.5, 8.5)) * (i % 2 ? 1 : -1), a: rng.range(0, 6.28), b: rng.range(0, 6.28), bat, size: bat ? rng.range(1.5, 2.1) : rng.range(2.6, 3.4) });
    }
  }
  const fb = flockBird();
  const birdBody = new THREE.InstancedMesh(fb.body, fb.material, Math.max(1, birds.length)), birdWing = new THREE.InstancedMesh(fb.wing, fb.material, Math.max(1, birds.length * 2));
  {
    const c = new THREE.Color(), OWL = [0xb89a6a, 0xe9e2d0, 0x8a7458, 0xcfc4b0];
    birds.forEach((b, i) => {
      c.set(b.bat ? 0x2a2433 : OWL[i % OWL.length]!);
      birdBody.setColorAt(i, c); birdWing.setColorAt(i * 2, c); birdWing.setColorAt(i * 2 + 1, c);
    });
    for (const m of [birdBody, birdWing]) { m.frustumCulled = false; m.visible = false; if (birds.length) ctx.scene.add(m); }
  }

  interface Candle { x: number; y: number; z: number; a: number; b: number; c: number }
  const candles: Candle[] = [];
  {
    const want = lite ? 8 : 40, spots: [number, number, number][] = [];
    for (const t of tracks) if (/grounds|court|stair|stars|viaduct/i.test(t.name)) for (const p of t.pts) spots.push([p[0], p[1] ?? ctx.ground(p[0], p[2]), p[2]]);
    for (let i = 0; i < want && spots.length; i++) {
      const p = spots[Math.floor((i * spots.length) / want) % spots.length]!;
      candles.push({ x: p[0], y: p[1] + rng.range(2.5, 3.3), z: p[2], a: rng.range(0, 6.28), b: rng.range(0, 6.28), c: rng.range(0, 6.28) });
    }
  }
  const wax = new THREE.InstancedMesh(paint(new THREE.CylinderGeometry(0.055, 0.065, 0.4, 7), 0xf3ead2), toonVertex(), Math.max(1, candles.length));
  const flame = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 6, 5).scale(1, 1.8, 1).translate(0, 0.33, 0), new THREE.MeshBasicMaterial({ color: 0xc8f7b0 }), Math.max(1, candles.length));
  const halo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8).translate(0, 0.33, 0), new THREE.MeshBasicMaterial({ color: 0x9be88a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), Math.max(1, candles.length));
  flame.userData.noInk = halo.userData.noInk = true;
  for (const m of [wax, flame, halo]) { m.frustumCulled = false; m.visible = false; if (candles.length) ctx.scene.add(m); }

  // The books the seated readers hold in the air in front of them.
  const books = new THREE.InstancedMesh(bookGeometry(), toonVertex(), Math.max(1, nStudents));
  books.frustumCulled = false; books.visible = false;
  if (nStudents) ctx.scene.add(books);

  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), M = new THREE.Matrix4(), W = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), E2 = new THREE.Euler();
  const bp: Vec3 = [0, 0, 0], bt: Vec3 = [0, 0, 1];

  return {
    step(dt: number): void {
      const heroes = ctx.heroes();
      clock = (clock + dt / DAY_LENGTH) % 1;
      realClock();
      const now = heroes.some((h) => awakeFor(h.x, h.z));
      if (!now) {
        if (awake) {
          awake = false;
          for (const w of walkers) { haltNpc(w.n); if (w.mate) w.mate = null; if (w.mood === 'chat') stroll(w); }
          for (const a of actors) if (!a.parked) park(a, false);
          for (const st of stations) { st.near = false; st.due = -1; }
        }
        period = periodAt(clock);
        return;
      }
      simT += dt; popCd -= dt; sayCd -= dt; sparkCd -= dt;
      const per = periodAt(clock);
      if (!awake) { awake = true; period = per; fillOcc(); pass(heroes, true); passT = 0.4; }
      else if (per !== period) { period = per; ringBell(heroes); }
      stepCast(dt, heroes);
      stepBolts(dt);
      for (const w of walkers) stepWalker(w, dt, heroes);
      meet();
      if (nFly) stepFlyers(dt);
      if (rings.length) stepRing(dt, heroes);
    },

    render(time: number, frameSeconds: number, eyes: readonly THREE.Vector3[]): void {
      const seen = eyes.some((e) => awakeFor(e.x, e.z));
      const eyeDist = (x: number, z: number): number => { let d = Infinity; for (const e of eyes) d = Math.min(d, Math.hypot(e.x - x, e.z - z)); return d; };
      for (const w of walkers) {
        if (!w.prop) continue;
        const n = w.n, b = n.body, show = seen && !n.dead && eyeDist(b.x, b.z) < (lite ? 30 : 110);
        w.prop.visible = show;
        if (!show) { w.propSet = false; continue; }
        // The book keeps half a pace ahead at reading height; a lantern hangs over its owner's right shoulder.
        const book = w.role === 'reader', fwd = book ? 0.5 : 0.1, right = book ? 0 : -0.45, up = (book ? 1.18 : 1.72) * n.scale;
        const tx = b.x + Math.sin(n.facing) * fwd + Math.cos(n.facing) * right, tz = b.z + Math.cos(n.facing) * fwd - Math.sin(n.facing) * right;
        const ty = b.y + up + Math.sin(time * 2.1 + w.ox * 9) * 0.035;
        const k = w.propSet ? Math.min(1, frameSeconds * (book ? 7 : 4)) : 1;
        w.propSet = true;
        w.prop.position.set(w.prop.position.x + (tx - w.prop.position.x) * k, w.prop.position.y + (ty - w.prop.position.y) * k, w.prop.position.z + (tz - w.prop.position.z) * k);
        w.prop.rotation.y += wrapAngle(n.facing - w.prop.rotation.y) * k;
        w.prop.rotation.x = book ? -0.55 + Math.sin(time * 1.3 + w.oz * 7) * 0.05 : Math.sin(time * 1.6) * 0.12;
        w.prop.scale.setScalar(n.scale);
      }

      // The snorf trots after the groundskeeper and sits down whenever he stops.
      if (cat && keeper) {
        const n = keeper.n, b = n.body, show = seen && !n.dead && eyeDist(b.x, b.z) < 90;
        cat.rig.root.visible = show;
        if (!show) cat.set = false;
        else {
          const tx = b.x - Math.sin(n.facing) * 1.1 + Math.cos(n.facing) * 0.5, tz = b.z - Math.cos(n.facing) * 1.1 - Math.sin(n.facing) * 0.5;
          let dx = tx - cat.x, dz = tz - cat.z, d = Math.hypot(dx, dz);
          if (!cat.set || d > 10) { cat.x = tx; cat.z = tz; cat.yaw = n.facing; cat.set = true; dx = dz = d = 0; }
          const run = d > 3, go = d > 0.35, sp = Math.min(d, (run ? 4.5 : 1.25) * frameSeconds);
          if (go) { cat.x += (dx / d) * sp; cat.z += (dz / d) * sp; cat.yaw += wrapAngle(Math.atan2(dx, dz) - cat.yaw) * Math.min(1, frameSeconds * 8); cat.phase += sp * animalPhaseRate('cat', run); }
          cat.y += (b.y - cat.y) * Math.min(1, frameSeconds * 10);
          cat.rig.root.position.set(cat.x, cat.y, cat.z); cat.rig.root.rotation.y = cat.yaw;
          animateAnimal(cat.rig, go ? (run ? 'run' : 'walk') : keeper.mood === 'pause' ? 'rest' : 'stand', cat.phase, time);
        }
      }

      // Seated readers' books, and the brooms under the flying lesson.
      let anyBook = false;
      for (let i = 0; i < nStudents; i++) {
        const a = actors[i]!, st = a.st, n = a.n, b = n.body;
        if (!seen || !st || !st.book || n.dead || n.pose !== 'sit' || eyeDist(b.x, b.z) > 45) { books.setMatrixAt(i, ZERO); continue; }
        anyBook = true;
        E.set(-0.6 + Math.sin(time * 1.3 + a.seed) * 0.05, n.facing, 0); Q.setFromEuler(E);
        books.setMatrixAt(i, M.compose(V.set(b.x + Math.sin(n.facing) * 0.42, b.y + 0.98 + Math.sin(time * 2 + a.seed) * 0.03, b.z + Math.cos(n.facing) * 0.42), Q, SC.setScalar(n.scale)));
      }
      books.visible = anyBook; books.instanceMatrix.needsUpdate = true;
      for (const h of hovers) {
        const a = h.st.who, root = h.rig.root, show = seen && !!a && !a.n.dead && eyeDist(h.st.x, h.st.z) < 150;
        root.visible = show;
        if (!show || !a) continue;
        const b = a.n.body, t = time + a.seed;
        root.position.set(b.x, b.y, b.z);
        root.rotation.set(Math.sin(t * 1.1) * 0.08, a.n.facing, Math.sin(t * 0.9) * 0.1);
        root.scale.setScalar(a.n.scale);
        animateVehicle(h.rig, t, 1);
      }

      // Owls by day and night, bats only after dark: they keep to the flight loops, which are known to clear the stone.
      if (birds.length) {
        const night = isNight(clock);
        let any = false;
        birds.forEach((bd, i) => {
          const path = paths[bd.path]!, s = bd.s0 + bd.v * time;
          let show = seen && (night || !bd.bat);
          if (show) { pathPos(path, s, bp); show = eyeDist(bp[0], bp[2]) < (lite ? 90 : 260); }
          if (!show) { birdBody.setMatrixAt(i, ZERO); birdWing.setMatrixAt(i * 2, ZERO); birdWing.setMatrixAt(i * 2 + 1, ZERO); return; }
          any = true;
          pathTangent(path, s, bt);
          const dir = bd.v < 0 ? -1 : 1, hl = Math.hypot(bt[0], bt[2]) || 1;
          const side = Math.sin(time * 0.23 + bd.a) * 1.8 + (bd.bat ? Math.sin(time * 3.1 + bd.b) * 0.5 : 0);
          const y = bp[1] + (bd.bat ? Math.sin(time * 2.3 + bd.b) * 1.1 - 1 : 2.3 + Math.sin(time * 0.4 + bd.b));
          // An owl beats a few times and glides; a bat never stops.
          const flap = bd.bat ? Math.sin(time * 21 + bd.a) * 0.95 : Math.sin(time * 6.5 + bd.a) * 0.6 * (0.55 + 0.45 * Math.sin(time * 0.5 + bd.b));
          E.set(0, Math.atan2(bt[0] * dir, bt[2] * dir), 0); Q.setFromEuler(E);
          M.compose(V.set(bp[0] + (bt[2] / hl) * side, y, bp[2] - (bt[0] / hl) * side), Q, SC.setScalar(bd.size));
          birdBody.setMatrixAt(i, M);
          for (let w = 0; w < 2; w++) {
            E2.set(0, w ? Math.PI : 0, flap);
            W.makeRotationFromEuler(E2); W.setPosition((w ? -1 : 1) * 0.05, 0.13, 0.01);
            birdWing.setMatrixAt(i * 2 + w, W.premultiply(M));
          }
        });
        birdBody.visible = birdWing.visible = any;
        birdBody.instanceMatrix.needsUpdate = true; birdWing.instanceMatrix.needsUpdate = true;
      }

      // Glow-moths: pale green motes that wander the courts and the stairs, bright after dark and all but gone by day.
      if (candles.length) {
        const night = isNight(clock);
        let any = false;
        Q.identity();
        candles.forEach((c, i) => {
          const x = c.x + Math.sin(time * 0.31 + c.a) * 1.3, z = c.z + Math.cos(time * 0.27 + c.b) * 1.3, y = c.y + Math.sin(time * 0.7 + c.c) * 0.22;
          if (!seen || eyeDist(x, z) > (lite ? 30 : 95)) { wax.setMatrixAt(i, ZERO); flame.setMatrixAt(i, ZERO); halo.setMatrixAt(i, ZERO); return; }
          any = true;
          wax.setMatrixAt(i, ZERO);
          flame.setMatrixAt(i, M.compose(V.set(x, y, z), Q, SC.setScalar((night ? 0.7 : 0.3) + Math.sin(time * 13 + c.a) * 0.12)));
          // The glow swells after dark.
          halo.setMatrixAt(i, M.compose(V.set(x, y, z), Q, SC.setScalar((night ? 1.1 : 0.25) + Math.sin(time * 9 + c.b) * 0.08)));
        });
        wax.visible = false; flame.visible = halo.visible = any;
        wax.instanceMatrix.needsUpdate = true; flame.instanceMatrix.needsUpdate = true; halo.instanceMatrix.needsUpdate = true;
      }

      let motes = false;
      for (const f of flyers) {
        const n = f.n, root = f.rig.root;
        const show = seen && (f.mode === 'fly' ? !n.dead : f.fallT < (f.landed ? 9 : 30));
        // A broom is a twig from far off: only the rider is drawn out there.
        root.visible = show && eyeDist(f.x, f.z) < 190;
        if (f.body && f.mode === 'fly') { f.body.rotation.x = f.pitch; f.body.rotation.z = f.roll; }
        if (!show) continue;
        root.position.set(f.x, f.y, f.z);
        root.rotation.set(f.pitch, f.yaw, f.roll);
        root.scale.setScalar(n.scale);
        animateVehicle(f.rig, time + f.phase, f.mode === 'fly' ? f.v : 0);
        if (f.mode !== 'fly' || f.v < 3) continue;
        // Shed a mote from the twigs every so often.
        f.emit += frameSeconds;
        if (f.emit > 0.075) {
          f.emit = 0;
          const i = mote.next; mote.next = (i + 1) % MOTES;
          const back = 1.15 * n.scale, c = Math.cos(f.pitch);
          mote.x[i] = f.x - Math.sin(f.yaw) * c * back + (Math.sin(time * 31 + i) * 0.14);
          mote.y[i] = f.y + 0.34 * n.scale + Math.sin(f.pitch) * back + Math.sin(time * 47 + i * 2) * 0.14;
          mote.z[i] = f.z - Math.cos(f.yaw) * c * back + (Math.cos(time * 29 + i) * 0.14);
          mote.life[i] = 1;
        }
      }
      if (nFly) {
        for (let i = 0; i < MOTES; i++) {
          let l = mote.life[i]!;
          if (l <= 0) continue;
          l = mote.life[i] = Math.max(0, l - frameSeconds / 1.1);
          mote.y[i]! -= frameSeconds * 0.45;
          if (l > 0) motes = true;
          const s = l <= 0 ? 0 : 0.16 * Math.sqrt(l) * (0.65 + 0.35 * Math.sin(time * 18 + i * 1.7));
          eul.set(time * 3 + i, time * 2 + i * 0.7, 0);
          moteMesh.setMatrixAt(i, mat.compose(vPos.set(mote.x[i]!, mote.y[i]!, mote.z[i]!), quat.setFromEuler(eul), vScale.set(s * 0.6, s * 1.5, s * 0.6)));
        }
        moteMesh.visible = seen && motes;
        if (moteMesh.visible || motes) moteMesh.instanceMatrix.needsUpdate = true;
      }

      if (rings.length) {
        ringGroup.visible = seen;
        if (seen) {
          const racing = race.racer >= 0;
          ringMeshes.forEach((m, i) => {
            m.flash = Math.max(0, m.flash - frameSeconds * 1.6);
            const next = racing ? i === race.next : i === 0, pulse = 0.5 + 0.5 * Math.sin(time * (racing ? 7 : 2.4) + i * 0.6);
            const base = racing ? (i < race.next ? RING.done : next ? RING.next : RING.ahead) : next ? RING.first : RING.idle;
            m.mat.color.setHex(base);
            // The ring to take glows up to white and breathes; the others sit back.
            if (next) m.mat.color.lerp(col.setHex(0xffffff), 0.15 + pulse * 0.35); else m.mat.color.multiplyScalar(racing && i < race.next ? 0.75 : 0.8 + pulse * 0.08);
            if (m.flash > 0) m.mat.color.lerp(col.setHex(0xffffff), m.flash);
            m.hoop.scale.setScalar(1 + (next ? pulse * 0.04 : 0) + m.flash * 0.18);
            m.film.visible = next || m.flash > 0;
            m.filmMat.opacity = (next ? 0.1 + pulse * 0.08 : 0) + m.flash * 0.35;
          });
        }
      }
    },
  };
}
