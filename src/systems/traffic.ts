import * as THREE from 'three';
import { Rng } from '../core/rng';
import { DAY_LENGTH } from '../render/daynight';
import { TRAFFIC_KINDS, buildTrafficCar, type VehicleRig } from '../render/props';
import type { WeaponId } from '../sim/inventory';
import { onRoad } from '../sim/life';
import { hurtNpc, steerNpc, type Npc } from '../sim/npc';
import { ROADS, Traffic, buildLanes, type Blocker, type Car, type CarSpec } from '../sim/traffic';
import type { Block } from '../world/blocks';
import { C } from '../world/palette';
import type { GameCtx, System } from './system';
import { t, type Key } from '../i18n';

/**
 * Cars, vans, taxis and buses on the streets. src/sim/traffic.ts does the driving; this file gives each car a model, an
 * invisible block in the collision index (so heroes bump into it, stand on it and can shoot it), smoke when it is hurt
 * and a bang when it is finished, and tells the drivers who is on foot in the road.
 *
 * Any of them can be taken (TrafficSystem.near and take): the car leaves the lanes where it stands, its driver climbs out
 * and legs it, and game.ts gives the hero a car of their own with the same model, paint and dents. A fresh one joins the
 * traffic out of sight a little later. Cars the heroes leave standing in the road are `blockers`: drivers stop for them
 * and edge round.
 */

/** A car taken out of the traffic, as the game needs it to build the hero's own. */
export interface TakenCar { kind: number; color: number; x: number; y: number; z: number; yaw: number; health: number }

export interface TrafficSystem extends System {
  /** The id of the car on the road nearest (x, y, z), its box no farther than `reach` away; -1 if there is none. */
  near(x: number, y: number, z: number, reach?: number): number;
  /** Which model car `id` is: its place in TRAFFIC_KINDS. */
  kindOf(id: number): number;
  /** Takes car `id` off the road for a hero. Null if it is not there to take. */
  take(id: number): TakenCar | null;
  /** Cars standing in the road that are not ours (what the heroes left there). Replace the list whenever it changes. */
  setBlockers(list: readonly Blocker[]): void;
  /** Something heavy ran into one of our cars at `impact` m/s: true if `block` is ours. */
  bump(block: Block, impact: number): boolean;
  /** Every car on the road right now, for tests. */
  cars(): { id: number; kind: number; x: number; z: number; yaw: number; v: number; len: number; wide: number }[];
}

/** What a driver shouts after a hero who took the car (text keys, read when said). */
const PROTESTS: Key[] = ['traffic.protest1', 'traffic.protest2', 'traffic.protest3', 'traffic.protest4', 'traffic.protest5', 'traffic.protest6'];

/** Cars this far from every hero stand still and are not drawn. */
const REACH = 220;
const PAINT = [0xc8553d, 0x3f7cac, 0xe8c547, 0x5a9367, 0xf2efe6, 0x8e6bbf, 0x2f3b52, 0xe07a5f, 0x4fb0a5, 0xb8bcc4, 0x7a4a36, 0xd65d7a];
const BLAST = 7.5;

interface Drawn {
  car: Car; rig: VehicleRig; block: Block;
  /** Pools of light on the road ahead and the brake lights' glow, for after dark. */
  beam: THREE.Mesh; brake: THREE.Mesh;
  /** Smoothed for drawing: nose up or down on the hill, body roll in a turn, the dip of braking. */
  pitch: number; roll: number; dive: number;
  y: number; yawWas: number;
  smoke: number;
  /** In the index right now. */
  filed: boolean;
}

/** A soft-edged quad of light lying on the road in front of the car: two overlapping ovals drawn into one little texture. */
function beamTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  for (const cx of [20, 44]) {
    const grad = g.createRadialGradient(cx, 44, 1, cx, 34, 30);
    grad.addColorStop(0, 'rgba(255,244,200,0.85)'); grad.addColorStop(1, 'rgba(255,244,200,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createTraffic(ctx: GameCtx): TrafficSystem {
  const { scene, index, world, fx } = ctx;
  const stops = world.stalls.filter((s) => (s.name ?? '').startsWith('Bus stop'));
  const sim = new Traffic(buildLanes(ROADS, stops), new Rng(ctx.rng.int(1, 0x7fffffff)));
  /** The road's own surface: the ground, or a low wide slab laid over it (the hill road's ramp, a bridge deck). */
  const roadY = (x: number, z: number): number => {
    const g = world.ground(x, z);
    let y = g;
    index.query(x - 0.1, x + 0.1, z - 0.1, z + 0.1, (b) => {
      const top = b.y + b.h / 2;
      if (b.tag === 'traffic' || b.w < 3 || b.d < 3 || top > g + 0.6 || top <= y) return;
      if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) y = top;
    });
    return y;
  };
  sim.ground = roadY;

  const count = ctx.lite ? 10 : 28;
  const kindOf = (name: (typeof TRAFFIC_KINDS)[number]): number => Math.max(0, TRAFFIC_KINDS.indexOf(name));
  // A couple of buses and taxis whatever the count, one of each oddity, and ordinary cars for the rest.
  const specials = ['bus', 'taxi', 'bus', 'taxi', 'police', 'icecream', 'taxi', 'bus'] as const, plain = ['sedan', 'hatchback', 'pickup', 'sedan', 'van', 'hatchback'] as const;
  const beamTex = beamTexture();
  const beamGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), brakeGeo = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI);
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: 0xfff1c4, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const size = new THREE.Vector3(), bounds = new THREE.Box3();
  const drawn: Drawn[] = [], byBlock = new Map<Block, Drawn>();

  for (let i = 0; i < count; i++) {
    const name = i < (ctx.lite ? 3 : specials.length) ? specials[i]! : plain[i % plain.length]!;
    const kind = kindOf(name), color = name === 'taxi' ? 0xf0c030 : name === 'bus' ? ctx.rng.pick([0xc8553d, 0x3f7cac, 0x5a9367]) : ctx.rng.pick(PAINT);
    const rig = buildTrafficCar(kind, color);
    rig.root.rotation.order = 'YXZ';
    rig.root.updateMatrixWorld(true);
    bounds.setFromObject(rig.root).getSize(size);
    const spec: CarSpec = {
      len: Math.max(2.6, Math.min(9, size.z)), wide: Math.max(1.4, Math.min(2.5, size.x)), high: Math.max(1.1, Math.min(3.4, size.y)),
      bus: name === 'bus', pace: name === 'bus' ? 0.8 : name === 'police' ? 1.05 : ctx.rng.range(0.84, 1.02),
    };
    const car = sim.add(spec, kind, color);
    const beam = new THREE.Mesh(beamGeo, beamMat), brake = new THREE.Mesh(brakeGeo, brakeMat);
    beam.scale.set(spec.wide * 1.9, 1, 7); beam.position.set(0, 0.05, spec.len / 2 + 3.2);
    brake.scale.set(spec.wide * 0.86, 0.14, 1); brake.position.set(0, Math.min(0.95, spec.high * 0.5), -spec.len / 2 - 0.03);
    for (const m of [beam, brake]) { m.userData.noInk = true; m.visible = false; m.renderOrder = 2; rig.root.add(m); }
    rig.root.visible = false;
    scene.add(rig.root);
    const block: Block = { x: car.x, y: 0, z: car.z, w: spec.wide, h: spec.high, d: spec.len, color: C.metal, tag: 'traffic' };
    const d: Drawn = { car, rig, block, beam, brake, pitch: 0, roll: 0, dive: 0, y: roadY(car.x, car.z), yawWas: car.yaw, smoke: 0, filed: false };
    drawn.push(d); byBlock.set(block, d);
    settle(d);
  }

  /** Moves a car's collision block to where the car is: the box around it for the way it is facing. */
  function settle(d: Drawn): void {
    const { car, block } = d, s = Math.abs(Math.sin(car.yaw)), c = Math.abs(Math.cos(car.yaw));
    block.w = s * car.spec.len + c * car.spec.wide; block.d = c * car.spec.len + s * car.spec.wide; block.h = car.spec.high;
    const y = d.y + car.spec.high / 2 + 0.02;
    if (d.filed) index.move(block, car.x, y, car.z); else { block.x = car.x; block.y = y; block.z = car.z; index.add(block); d.filed = true; }
  }
  function unfile(d: Drawn): void { if (d.filed) { index.remove(d.block); d.filed = false; } }

  /** Loud things of ours, kept for two steps so every system gets to hear them whatever order game.ts runs us in. */
  const bangs: { x: number; y: number; z: number; loud: number; steps: number }[] = [];
  const walkers: Npc[] = [];
  let dayTime = 0.4, tick = 0, dark = 0;

  function destroy(d: Drawn): void {
    const { car } = d, y = d.y + car.spec.high * 0.45;
    fx.explode('car', car.x, y, car.z, car.color, Math.max(1, car.spec.len / 4.2));
    ctx.play('boom');
    bangs.push({ x: car.x, y, z: car.z, loud: 70, steps: 2 });
    unfile(d);
    d.rig.root.visible = false;
    // Whoever was standing next to it goes flying, or does not get up.
    for (const n of ctx.npcs) {
      if (n.dead) continue;
      const dx = n.body.x - car.x, dz = n.body.z - car.z, dist = Math.hypot(dx, dz);
      if (dist > BLAST || Math.abs(n.body.y - d.y) > 4) continue;
      const k = 1 - dist / BLAST, l = dist || 1;
      if (hurtNpc(n, 20 + 90 * k, (dx / l) * (4 + 7 * k), (dz / l) * (4 + 7 * k))) {
        fx.explode(n.kind, n.body.x, n.body.y + 0.8 * n.scale, n.body.z, n.color, n.scale);
        ctx.emit({ type: 'defeat', kind: n.kind });
      } else fx.hit(n.body.x, n.body.y + 1, n.body.z, n.color);
    }
  }

  let blockers: readonly Blocker[] = [];
  /** Drivers who were turned out of their cars: they run for a few seconds, then belong to the pavement. A handful at most. */
  const drivers: { n: Npc; t: number }[] = [];
  function turnOut(car: Car, y: number): void {
    const fxx = Math.sin(car.yaw), fzz = Math.cos(car.yaw);
    // Out of the left-hand door (traffic keeps right), then away from the car and back the way it came.
    const dx = car.x + fzz * (car.spec.wide / 2 + 0.75), dz = car.z - fxx * (car.spec.wide / 2 + 0.75);
    let d = drivers.length < 8 ? null : drivers.reduce((a, b) => (a.t > b.t ? a : b));
    const heroes = ctx.heroes();
    if (d && heroes.some((h) => Math.hypot(h.x - d!.n.body.x, h.z - d!.n.body.z) < 70)) return; // every one of them is still in sight: this car drove itself
    if (!d) { d = { n: ctx.spawnNpc('human', dx, dz, ctx.rng.pick(PAINT)), t: 0 }; drivers.push(d); }
    const n = d.n, b = n.body;
    b.x = dx; b.z = dz; b.y = y + 0.1; b.vx = b.vy = b.vz = 0;
    n.dead = false; n.health = 40; n.busy = true; n.wait = 0; n.facing = Math.atan2(fzz, -fxx);
    steerNpc(n, dx + fzz * 9 - fxx * 16, dz - fxx * 9 - fzz * 16, 2.5, 'panic');
    d.t = 0;
    ctx.say(t(car.spec.bus ? 'traffic.not_your_stop' : ctx.rng.pick(PROTESTS)), 3);
    ctx.play('scream');
  }

  return {
    near(x: number, y: number, z: number, reach = 2.6): number {
      let best = -1, bestD = reach;
      for (const d of drawn) {
        const { car } = d;
        // Only a car that has stopped (for the hero in the road, a queue, a red light) can be got into: nobody boards one going past.
        if (car.gone > 0 || !d.filed || Math.abs(d.y - y) > 2.5 || Math.abs(car.v) > 1.2) continue;
        const dist = Math.hypot(Math.max(0, Math.abs(x - car.x) - d.block.w / 2), Math.max(0, Math.abs(z - car.z) - d.block.d / 2));
        if (dist < bestD) { bestD = dist; best = car.id; }
      }
      return best;
    },
    kindOf: (id: number): number => drawn[id]?.car.kind ?? 0,
    take(id: number): TakenCar | null {
      const d = drawn[id];
      if (!d || d.car.gone > 0) return null;
      const { car } = d, out: TakenCar = { kind: car.kind, color: car.color, x: car.x, y: d.y, z: car.z, yaw: car.yaw, health: car.health };
      if (!sim.take(car)) return null;
      unfile(d);
      d.rig.root.visible = false;
      turnOut(car, d.y);
      bangs.push({ x: car.x, y: d.y + 1, z: car.z, loud: 9, steps: 2 });
      return out;
    },
    setBlockers(list: readonly Blocker[]): void { blockers = list; },
    bump(block: Block, impact: number): boolean {
      const d = byBlock.get(block);
      if (!d) return false;
      if (d.car.gone > 0 || impact < 3) return true;
      bangs.push({ x: d.car.x, y: d.y + 1, z: d.car.z, loud: 14, steps: 2 });
      // Stopped dead for a moment (the driver is checking the paint), and the worse for it.
      d.car.frozen = Math.max(d.car.frozen, 1.2);
      if (sim.hurt(d.car, (impact - 3) * 2.4)) destroy(d);
      return true;
    },
    cars: () => drawn.filter((d) => d.car.gone <= 0).map((d) => ({ id: d.car.id, kind: d.car.kind, x: d.car.x, z: d.car.z, yaw: d.car.yaw, v: d.car.v, len: d.car.spec.len, wide: d.car.spec.wide })),

    step(dt: number): void {
      for (let i = drivers.length - 1; i >= 0; i--) {
        const d = drivers[i]!;
        d.t += dt;
        // Far enough: they stop running and are one more person in town, at home where they ended up.
        if (d.n.busy && (d.t > 9 || !d.n.going)) { d.n.busy = false; d.n.going = false; d.n.homeX = d.n.body.x; d.n.homeZ = d.n.body.z; d.n.tx = d.n.homeX; d.n.tz = d.n.homeZ; d.n.pose = 'idle'; }
      }
      dayTime = (dayTime + dt / DAY_LENGTH) % 1;
      dark = 1 - Math.max(0, Math.min(1, Math.sin((dayTime - 0.25) * Math.PI * 2) * 2.2 + 0.35));
      for (let i = bangs.length - 1; i >= 0; i--) { const b = bangs[i]!; ctx.noises.push({ x: b.x, y: b.y, z: b.z, loud: b.loud }); if (--b.steps <= 0) bangs.splice(i, 1); }
      // Who is on foot in the road: looked up a few times a second, the list itself is read every step.
      if (tick++ % 6 === 0) {
        walkers.length = 0;
        for (const n of ctx.npcs) if (!n.dead && !n.lifted && onRoad(n.body.x, n.body.z, 1.2, ROADS)) walkers.push(n);
      }
      const heroes = ctx.heroes();
      for (const ev of sim.step(dt, heroes, walkers, REACH, blockers)) {
        if (ev.type === 'honk') ctx.play('honk');
        else { const d = drawn[ev.car.id]!; d.y = roadY(ev.car.x, ev.car.z); d.pitch = d.roll = d.dive = 0; d.yawWas = ev.car.yaw; d.smoke = 0; }
      }
      for (const d of drawn) {
        const { car } = d;
        if (car.gone > 0) { unfile(d); continue; }
        if (!car.active && d.filed && d.block.x === car.x && d.block.z === car.z) continue;
        // Height and tilt from the road under the two axles.
        const fxx = Math.sin(car.yaw), fzz = Math.cos(car.yaw), wb = car.spec.len * 0.32;
        const yf = roadY(car.x + fxx * wb, car.z + fzz * wb), yr = roadY(car.x - fxx * wb, car.z - fzz * wb), k = Math.min(1, dt * 10);
        d.y += ((yf + yr) / 2 - d.y) * k;
        d.pitch += (Math.atan2(yf - yr, wb * 2) - d.pitch) * k;
        let turn = car.yaw - d.yawWas;
        if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
        d.yawWas = car.yaw;
        d.roll += (Math.max(-0.07, Math.min(0.07, (turn / Math.max(dt, 1e-4)) * car.v * 0.012)) - d.roll) * Math.min(1, dt * 6);
        d.dive += ((car.braking && car.v > 0.5 ? 0.028 : 0) - d.dive) * Math.min(1, dt * 7);
        settle(d);
        for (const w of d.rig.spin) w.rotation.x += (car.v * dt) / 0.34;
        // Hurt: smoke from under the bonnet, thicker and darker the worse it is.
        if (car.health < 55) {
          d.smoke -= dt;
          if (d.smoke <= 0) {
            d.smoke = car.health < 25 ? 0.12 : 0.3;
            fx.puff(car.x + fxx * car.spec.len * 0.34, d.y + car.spec.high * 0.62, car.z + fzz * car.spec.len * 0.34, car.health < 25 ? 0x2a2a2e : 0x8d8d92, car.health < 25 ? 0.75 : 0.5);
          }
        }
      }
    },

    render(_time: number, _frameSeconds: number, eyes: readonly THREE.Vector3[]): void {
      const far = ctx.lite ? 150 : 240, lit = dark > 0.45;
      for (const d of drawn) {
        const { car } = d, root = d.rig.root;
        let near = Infinity;
        for (const e of eyes) near = Math.min(near, Math.hypot(e.x - car.x, e.z - car.z));
        root.visible = car.gone <= 0 && near < far;
        if (!root.visible) continue;
        root.position.set(car.x, d.y, car.z);
        root.rotation.set(-d.pitch + d.dive, car.yaw, d.roll);
        d.beam.visible = lit && !!beamTex && near < 120;
        d.brake.visible = car.braking && (lit || car.v < 0.3) && near < 120;
      }
    },

    shot(block: Block, damage: number, weapon: WeaponId): boolean {
      const d = byBlock.get(block);
      if (!d) return false;
      const { car } = d;
      if (car.gone > 0) return true;
      if (weapon === 'portal') return true;
      if (weapon === 'freeze') car.frozen = Math.max(car.frozen, 4);
      if (weapon === 'goo') car.gooed = Math.max(car.gooed, 6);
      bangs.push({ x: car.x, y: d.y + 1, z: car.z, loud: 16, steps: 2 });
      const hurt = Math.max(damage, weapon === 'wrench' ? 12 : 4) * (weapon === 'rocket' ? 2.5 : 1);
      if (sim.hurt(car, hurt)) destroy(d); else ctx.play('hit');
      return true;
    },
  };
}
