import * as THREE from 'three';
import { Rng } from '../core/rng';
import { NPC_VARIANTS, animateVehicle, buildVehicle, type VehicleRig } from '../render/props';
import { toon } from '../render/toon';
import { bankAngle, gapAhead, junction, makePath, nearestS, pathPos, pathTangent, pathTurn, stepRiders, wrapAngle, type FlightPath, type Junction, type Rider, type Vec3 } from '../sim/flight';
import { haltNpc, steerNpc, type Npc, type NpcPose } from '../sim/npc';
import { CASTLE } from '../world/castle';
import { C } from '../world/palette';
import type { GameCtx, Hero, Noise, System } from './system';

/**
 * Life at the academy: scholars who stroll its grounds with somewhere to be, riders who fly its loops on brooms, and a
 * course of rings for whoever borrows a broom. Everything is laid out by CASTLE (walk loop, flight loops, broom spots,
 * rings) and read at start-up, so the castle can move without this file noticing.
 */

/** Beyond this from every hero the academy sleeps: nobody is steered, nothing of ours is drawn. */
const REACH = 320;
const ROBES = [C.violet, C.roof, C.teal, C.blue, C.roofTeal, 0x3d3a5c, C.red, C.wallViolet, 0x8a4f7d, C.roofSlate];
const SPARK = [0xfff2b0, 0xffd27a, 0xbfe9ff, 0xd9c2ff];

type Role = 'student' | 'reader' | 'keeper';
type Mood = 'walk' | 'pause' | 'chat' | 'class' | 'gather' | 'startle' | 'flee';

interface Walker {
  n: Npc; role: Role; mood: Mood;
  /** The walk point being headed for, and which way round the loop. */
  at: number; dir: 1 | -1;
  /** This one's own line along the path, so a group does not walk in single file. */
  ox: number; oz: number; pace: number;
  /** Seconds left in the mood; seconds until it will stop for a chat again. */
  t: number; chatCd: number; mate: Walker | null; talkT: number;
  /** Where the fright came from. */
  nx: number; nz: number;
  /** For noticing a walker pushing at a wall. */
  lastX: number; lastZ: number; stuckT: number;
  wasDead: boolean;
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

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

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

/** The groundskeeper's lantern: it follows him about at shoulder height, with no hand on it. */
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

export function createWizards(ctx: GameCtx): System {
  const rng = new Rng(7719);
  const walk = CASTLE.walk, W = walk.length;
  const paths: FlightPath[] = [];
  for (const loop of CASTLE.flight) { try { paths.push(makePath(loop)); } catch { /* a loop of fewer than three points is no loop */ } }
  /** links[a][b]: where a rider on loop a can swerve onto loop b. */
  const links: (Junction | null)[][] = paths.map((a, i) => paths.map((b, j) => (i === j ? null : junction(a, b))));
  const rings = CASTLE.rings;

  // The circle that holds everything of ours, for the one distance test that decides whether the academy is awake.
  let cx = CASTLE.arrive.x, cz = CASTLE.arrive.z, cr = 30;
  {
    const all: [number, number][] = [...walk, ...CASTLE.flight.flat().map((p): [number, number] => [p[0], p[2]]), ...rings.map((r): [number, number] => [r.x, r.z]), ...CASTLE.brooms.map((b): [number, number] => [b.x, b.z])];
    if (all.length) {
      cx = all.reduce((a, p) => a + p[0], 0) / all.length; cz = all.reduce((a, p) => a + p[1], 0) / all.length;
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

  // --- Walkers -------------------------------------------------------------
  const walkers: Walker[] = [];
  const nWalk = W ? (ctx.lite ? 5 : 12) : 0;
  const spot = (w: Walker, i: number): [number, number] => { const p = walk[((i % W) + W) % W]!; return [p[0] + w.ox, p[1] + w.oz]; };
  for (let i = 0; i < nWalk; i++) {
    const role: Role = i === 0 ? 'keeper' : i % 4 === 3 ? 'reader' : 'student';
    const at = Math.floor((i * W) / nWalk) % W, p = walk[at]!;
    const ox = role === 'keeper' ? 0 : rng.range(-0.9, 0.9), oz = role === 'keeper' ? 0 : rng.range(-0.9, 0.9);
    const color = role === 'keeper' ? C.hedge : ROBES[i % ROBES.length]!;
    const { n } = spawn(p[0] + ox, p[1] + oz, color, role === 'keeper' ? 0 : i % looks);
    n.busy = true; n.wait = 0;
    const w: Walker = {
      n, role, mood: 'walk', at: (at + 1) % W, dir: role === 'keeper' || i % 2 ? 1 : -1, ox, oz,
      pace: role === 'keeper' ? 0.55 : role === 'reader' ? 0.6 : rng.range(0.82, 1.08),
      t: 0, chatCd: rng.range(4, 25), mate: null, talkT: 0, nx: 0, nz: 0, lastX: n.body.x, lastZ: n.body.z, stuckT: 0, wasDead: false, prop: null, propSet: false,
    };
    if (w.dir < 0) w.at = (at - 1 + W) % W;
    if (role === 'reader') w.prop = buildBook(ROBES[(i + 3) % ROBES.length]!);
    if (role === 'keeper') w.prop = buildLantern();
    if (w.prop) { w.prop.visible = false; ctx.scene.add(w.prop); }
    walkers.push(w);
  }

  const face = (n: Npc, x: number, z: number): void => { if (Math.hypot(x - n.body.x, z - n.body.z) > 0.05) n.facing = Math.atan2(x - n.body.x, z - n.body.z); };
  const stand = (w: Walker, mood: Mood, t: number, pose: NpcPose = 'idle'): void => { w.mood = mood; w.t = t; haltNpc(w.n); w.n.pose = pose; };
  const stroll = (w: Walker): void => { w.mood = 'walk'; w.mate = null; w.stuckT = 0; w.lastX = w.n.body.x; w.lastZ = w.n.body.z; if (w.n.pose !== 'walk') w.n.pose = 'idle'; };
  const nearestPoint = (x: number, z: number): number => { let b = 0, bd = Infinity; walk.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } }); return b; };

  let bell = rng.range(35, 60), classAt = 0, awake = false;

  const ringBell = (heroes: Hero[]): void => {
    bell = rng.range(70, 110);
    if (W < 3) return;
    classAt = (classAt + 2 + rng.int(0, Math.max(0, W - 4))) % W;
    if (heroes.some((h) => Math.hypot(h.x - cx, h.z - cz) < cr + 60)) ctx.play('bell');
    for (const w of walkers) {
      if (w.role === 'keeper' || w.n.dead || w.mood === 'startle' || w.mood === 'flee') continue;
      if (w.mate) { w.mate.mate = null; w.mate = null; }
      // Late already: the short way round, at a trot. The point it was heading for decides where it is on the loop.
      const here = nearestPoint(w.n.body.x, w.n.body.z), ahead = (classAt - here + W) % W;
      w.dir = ahead <= W / 2 ? 1 : -1;
      w.at = here === classAt ? here : (here + w.dir + W) % W;
      w.mood = 'class'; w.t = 45; w.stuckT = 0;
    }
  };

  const startle = (w: Walker, noise: Noise, d: number): void => {
    if (w.mate) { const m = w.mate; w.mate = null; m.mate = null; if (m.mood === 'chat') stroll(m); }
    w.nx = noise.x; w.nz = noise.z;
    face(w.n, noise.x, noise.z);
    // Close by, a scholar ducks behind his own sleeves; further off he only stares before he runs.
    stand(w, 'startle', d < 9 ? rng.range(1.2, 2.2) : rng.range(0.3, 0.7), d < 9 ? 'cower' : 'idle');
  };

  const stepWalker = (w: Walker, dt: number, heroes: Hero[]): void => {
    const n = w.n, b = n.body;
    if (n.dead) { w.wasDead = true; if (w.mate) { const m = w.mate; w.mate = null; m.mate = null; if (m.mood === 'chat') stroll(m); } return; }
    if (w.wasDead) { w.wasDead = false; w.propSet = false; w.at = nearestPoint(b.x, b.z); n.busy = true; stroll(w); }
    w.chatCd = Math.max(0, w.chatCd - dt);
    if (w.mood !== 'startle' && w.mood !== 'flee') {
      for (const s of ctx.noises) {
        const d = Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z);
        if (d < s.loud) { startle(w, s, d); break; }
      }
    }
    const moving = w.mood === 'walk' || w.mood === 'class' || w.mood === 'flee';
    if (moving && W > 1) {
      // Pushing at a wall, or at each other in a doorway: turn round and try the other way.
      w.stuckT += dt;
      if (w.stuckT > 2.5) {
        if (Math.hypot(b.x - w.lastX, b.z - w.lastZ) < 0.5 && n.frozen <= 0 && n.gooed <= 0) { w.dir = w.dir > 0 ? -1 : 1; w.at = (w.at + w.dir + W) % W; if (w.mood === 'class') stroll(w); }
        w.stuckT = 0; w.lastX = b.x; w.lastZ = b.z;
      }
    }
    switch (w.mood) {
      case 'walk': {
        if (W < 2) { stand(w, 'pause', 4); break; }
        const [tx, tz] = spot(w, w.at);
        if (Math.hypot(tx - b.x, tz - b.z) < 1.1) {
          w.at = (w.at + w.dir + W) % W;
          if (w.role === 'keeper') stand(w, 'pause', rng.range(3, 5.5));
          else { if (rng.next() < 0.08) w.dir = w.dir > 0 ? -1 : 1; if (rng.next() < 0.3) stand(w, 'pause', rng.range(2, 6)); }
          break;
        }
        steerNpc(n, tx, tz, w.pace);
        break;
      }
      case 'pause': {
        w.t -= dt;
        // Somebody strange on the lawn gets a wave.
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
      case 'class': {
        w.t -= dt;
        // At the door everyone finds their own place to stand, in a loose ring round it.
        const k = walkers.indexOf(w), last = w.at === classAt, gr = 1.3 + (k % 3) * 0.85, p0 = walk[classAt]!;
        const [tx, tz] = last ? [p0[0] + Math.sin(k * 2.4) * gr, p0[1] + Math.cos(k * 2.4) * gr] : spot(w, w.at), d = Math.hypot(tx - b.x, tz - b.z);
        if (last ? d < 0.5 : d < 1.4) {
          if (w.at === classAt) { const p = walk[classAt]!; face(n, p[0], p[1]); stand(w, 'gather', rng.range(6, 11), rng.next() < 0.4 ? 'talk' : 'idle'); break; }
          w.at = (w.at + w.dir + W) % W;
        }
        if (w.t <= 0) { stroll(w); break; }
        steerNpc(n, tx, tz, 1.9);
        break;
      }
      case 'gather':
        w.t -= dt;
        if (w.t <= 0) { w.chatCd = rng.range(5, 20); stroll(w); }
        break;
      case 'startle':
        w.t -= dt;
        if (w.t <= 0) {
          // Off to whichever neighbouring point lies further from the bang.
          const here = nearestPoint(b.x, b.z), a = (here + 1) % W, c = (here - 1 + W) % W;
          const da = W ? Math.hypot(walk[a]![0] - w.nx, walk[a]![1] - w.nz) : 0, dc = W ? Math.hypot(walk[c]![0] - w.nx, walk[c]![1] - w.nz) : 0;
          w.dir = da >= dc ? 1 : -1; w.at = da >= dc ? a : c;
          w.mood = 'flee'; w.t = rng.range(3.5, 5.5); w.stuckT = 0; w.lastX = b.x; w.lastZ = b.z;
        }
        break;
      case 'flee': {
        w.t -= dt;
        if (W < 2 || w.t <= 0) { stand(w, 'pause', rng.range(1.5, 3)); break; }
        const [tx, tz] = spot(w, w.at);
        if (Math.hypot(tx - b.x, tz - b.z) < 1.4) w.at = (w.at + w.dir + W) % W;
        steerNpc(n, tx, tz, 2.3, 'panic');
        break;
      }
    }
  };

  const meet = (): void => {
    for (let i = 0; i < walkers.length; i++) {
      const a = walkers[i]!;
      if (a.mood !== 'walk' || a.role === 'keeper' || a.chatCd > 0 || a.n.dead) continue;
      for (let j = i + 1; j < walkers.length; j++) {
        const b = walkers[j]!;
        if (b.mood !== 'walk' || b.role === 'keeper' || b.chatCd > 0 || b.n.dead) continue;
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

  // --- Flyers --------------------------------------------------------------
  const flyers: Flyer[] = [];
  const onPath: Flyer[][] = paths.map(() => []);
  const nFly = paths.length ? (ctx.lite ? 3 : 8) : 0;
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

  // --- The ring race -------------------------------------------------------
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

  /** racer: index into heroes() of whoever is on the course, -1 when nobody is. next: the ring they must take now. */
  const race = { racer: -1, next: 0, time: 0, since: 0, best: Infinity };
  const prev: { x: number; y: number; z: number; ok: boolean }[] = [];
  const secs = (t: number): string => `${t.toFixed(1)} s`;

  /** Did the move from (ax, ay, az) to (bx, by, bz) go through ring i's hoop (either way)? */
  const through = (i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    const r = rings[i]!, nx = Math.sin(r.yaw), nz = Math.cos(r.yaw);
    const d0 = (ax - r.x) * nx + (az - r.z) * nz, d1 = (bx - r.x) * nx + (bz - r.z) * nz;
    if (d0 === d1 || d0 * d1 > 0) return false;
    const t = d0 / (d0 - d1);
    return Math.hypot(ax + (bx - ax) * t - r.x, ay + (by - ay) * t - r.y, az + (bz - az) * t - r.z) <= r.r + 0.35;
  };

  const stepRace = (dt: number, heroes: Hero[]): void => {
    const N = rings.length;
    if (race.racer >= 0) {
      race.time += dt; race.since += dt;
      const h = heroes[race.racer];
      if (!h || !h.riding || race.since > 30) { ctx.say(h && h.riding ? 'Too slow: the rings went out' : 'Ring race abandoned', 3); race.racer = -1; race.next = 0; }
    }
    heroes.forEach((h, i) => {
      const p = prev[i] ?? (prev[i] = { x: h.x, y: h.y, z: h.z, ok: false });
      // The middle of the rider, not their feet; a jump of metres in one step is a portal, not a pass.
      const y = h.y + h.h * 0.5, moved = Math.hypot(h.x - p.x, y - p.y, h.z - p.z);
      const flying = h.riding && Math.hypot(h.vx, h.vz) > 4 && p.ok && moved < 4;
      if (flying && (race.racer < 0 || race.racer === i)) {
        const want = race.racer === i ? race.next : 0;
        // Back through the first ring with only that one taken: start again, the clock too.
        const restart = race.racer === i && race.next === 1 && race.since > 1 && through(0, p.x, p.y, p.z, h.x, y, h.z);
        if (restart || through(want, p.x, p.y, p.z, h.x, y, h.z)) {
          const hit = restart ? 0 : want, r = rings[hit]!;
          ringMeshes[hit]!.flash = 1;
          ctx.play('sparkle');
          ctx.fx.puff(r.x, r.y, r.z, RING.next, 1.6);
          if (hit === 0) { race.racer = i; race.time = 0; }
          race.next = hit + 1; race.since = 0;
          if (race.next >= N) {
            const t = race.time, best = t < race.best;
            ctx.say(N === 1 ? 'Through the ring!' : best ? (race.best === Infinity ? `All ${N} rings in ${secs(t)}!` : `All ${N} rings in ${secs(t)}: a new best!`) : `All ${N} rings in ${secs(t)} (best ${secs(race.best)})`, 5);
            if (best) race.best = t;
            ctx.emit({ type: 'rings' } as never);
            ringMeshes.forEach((m) => (m.flash = 1));
            race.racer = -1; race.next = 0;
          } else ctx.say(hit === 0 ? `Ring race! Ring 1 of ${N}` : `Ring ${hit + 1} of ${N}`, 2);
        }
      }
      p.x = h.x; p.y = y; p.z = h.z; p.ok = true;
    });
    prev.length = heroes.length;
  };

  return {
    step(dt: number): void {
      const heroes = ctx.heroes();
      const now = heroes.some((h) => awakeFor(h.x, h.z));
      if (!now) {
        if (awake) { awake = false; for (const w of walkers) { haltNpc(w.n); if (w.mate) w.mate = null; if (w.mood === 'chat') stroll(w); } }
        return;
      }
      awake = true;
      bell -= dt;
      if (bell <= 0) ringBell(heroes);
      for (const w of walkers) stepWalker(w, dt, heroes);
      meet();
      if (nFly) stepFlyers(dt);
      if (rings.length) stepRace(dt, heroes);
    },

    render(time: number, frameSeconds: number, eyes: readonly THREE.Vector3[]): void {
      const seen = eyes.some((e) => awakeFor(e.x, e.z));
      for (const w of walkers) {
        if (!w.prop) continue;
        const n = w.n, b = n.body, show = seen && !n.dead && eyes.some((e) => Math.hypot(e.x - b.x, e.z - b.z) < 110);
        w.prop.visible = show;
        if (!show) { w.propSet = false; continue; }
        // The book keeps half a pace ahead at reading height; the lantern hangs over the keeper's right shoulder.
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

      let motes = false;
      for (const f of flyers) {
        const n = f.n, root = f.rig.root;
        const show = seen && (f.mode === 'fly' ? !n.dead : f.fallT < (f.landed ? 9 : 30));
        root.visible = show;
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
