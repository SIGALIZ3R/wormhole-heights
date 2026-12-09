import * as THREE from 'three';
import { Rng } from '../core/rng';
import { DAY_LENGTH } from '../render/daynight';
import { NPC_VARIANTS, animateAnimal, buildAnimal, flockBird, type AnimalRig } from '../render/props';
import { actKind, audienceOf, audienceSpots, onDuty } from '../sim/acts';
import { Crowd, buildWalkGraph, healGraph, onRoad, spawnPoints, standable, townWeight, type EmoteKind, type WalkGraph } from '../sim/life';
import { ANIMAL_SPEC, animalPhaseRate, type AnimalKind } from '../sim/npc';
import type { Block } from '../world/blocks';
import { SQUARE } from '../world/city';
import { CITY_STREETS, STREETS } from '../world/kit';
import { C } from '../world/palette';
import type { GameCtx, Hero, Noise, System } from './system';

/**
 * The town's people and its small animals. src/sim/life.ts decides what everybody is doing (errands along the pavements,
 * benches, queues, chats, running from bangs); this file puts the people into the world, shows what is on their minds in
 * a little bubble over their heads, and keeps the pigeons, cats, dogs and butterflies, which are nobody's business but ours.
 */

const CLOTHES = [C.red, C.blue, C.yellow, C.pink, C.teal, C.tangerine, C.violet, C.white, 0x5a9367, 0x3d3a5c, 0xb8664f, 0x90afc8, 0xe5cf88, 0x8a4f7d];
const SKINS = [C.lime, C.pink, C.teal, C.yellow, C.tangerine, 0x9be0d0, 0xc9a0f0];
/** Emote bubbles are drawn within this many metres of a camera; animals within the other. */
const EMOTE_REACH = 48, PET_REACH = 120;
const TAU = Math.PI * 2;
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap = (a: number): number => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

// --- Emotes ------------------------------------------------------------------------------------------------------------

/** A thought bubble with one mark in it, drawn once per kind. Null where there is no canvas (tests). */
function emoteTexture(kind: EmoteKind): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  if (!g) return null;
  const ink = '#1d1b2a', fill = kind === 'alert' ? '#f1cf5e' : '#ffffff';
  g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = ink; g.fillStyle = fill;
  if (kind === 'alert') {
    // A spiky burst.
    g.beginPath();
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, r = i % 2 ? 30 : 43; g.lineTo(48 + Math.cos(a) * r, 46 + Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
  } else {
    // A round bubble with a tail.
    g.beginPath(); g.ellipse(48, 42, 40, 33, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(36, 70); g.lineTo(30, 90); g.lineTo(54, 73); g.closePath(); g.fill(); g.stroke();
    g.fillRect(34, 62, 22, 10);
  }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'dots') for (const x of [30, 48, 66]) { g.beginPath(); g.arc(x, 43, 6, 0, TAU); g.fill(); }
  else {
    g.font = `bold ${kind === 'note' ? 50 : 56}px "Trebuchet MS", "Arial Rounded MT Bold", sans-serif`;
    if (kind === 'note') g.fillStyle = '#7a5ec6';
    g.fillText(kind === 'alert' ? '!' : kind === 'query' ? '?' : kind === 'zed' ? 'z' : '♪', 48, kind === 'alert' ? 49 : 45);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- Animals -----------------------------------------------------------------------------------------------------------

interface Bird {
  /** Where it stands when it stands, relative to the flock's patch. */
  gx: number; gz: number; yaw: number;
  /** Pecking: a clock of its own. Hopping: seconds until the next little move. */
  clock: number; hop: number; hx: number; hz: number;
  /** Aloft: seconds flown, how long this flight lasts, and its own place on the wheel. */
  air: number; span: number; ang: number; rad: number; high: number; dir: number;
  shade: number;
}
interface Flock { x: number; z: number; y: number; birds: Bird[]; calm: number; first: number }

interface Pet {
  kind: AnimalKind;
  rig: AnimalRig;
  x: number; z: number; y: number; yaw: number;
  /** Graph node it is at, and the one it is walking to (-1: staying put). Pavement animals only. */
  at: number; to: number;
  /** Animals of the grass and the water keep within `roam` metres of (hx, hz) and head for (tx, tz). */
  field: boolean; water: boolean; hx: number; hz: number; roam: number; tx: number; tz: number;
  mode: 'walk' | 'sit' | 'run';
  t: number; phase: number; speed: number;
}

/** The park's duck pond (src/world/town.ts): an ellipse of ankle-deep water with a bridge across the middle. */
const POND = { x: 26, z: -106, rx: 7.4, rz: 4.7, y: 0.1 };

export function createLife(ctx: GameCtx): System {
  const { scene, world, index } = ctx, rng = new Rng(ctx.rng.int(1, 0x7fffffff));

  /** What feet stand on at (x, z): the ground, or a low wide slab on it (pavement, a deck). */
  const floorY = (x: number, z: number): number => {
    const g = world.ground(x, z);
    let y = g;
    index.query(x - 0.05, x + 0.05, z - 0.05, z + 0.05, (b) => {
      const top = b.y + b.h / 2;
      if (b.tag === 'traffic' || b.w < 1.5 || b.d < 1.5 || top > g + 0.6 || top <= y) return;
      if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) y = top;
    });
    return y;
  };

  // --- The pavements, and the people on them ---------------------------------------------------------------------------
  const clear = standable(index, world.ground);
  // The city's pavements too, across the river: people walk there, and stop for the acts on its square.
  const graph: WalkGraph = buildWalkGraph([...STREETS, ...CITY_STREETS]);
  healGraph(graph, clear);

  /** Cars near enough to matter, and how fast each is going: asked of the collision index, since traffic is not ours. */
  const cars: { b: Block; px: number; pz: number; vx: number; vz: number }[] = [];
  let carScan = 0;
  const traffic = (ax: number, az: number, bx2: number, bz2: number): boolean => {
    const dx = bx2 - ax, dz = bz2 - az, len2 = dx * dx + dz * dz || 1;
    for (const c of cars) {
      const sp = Math.hypot(c.vx, c.vz);
      // Where the car is now and where it will be over the next couple of seconds: is any of that on the crossing?
      for (let t = 0; t <= (sp > 0.4 ? 2.4 : 0); t += 0.4) {
        const x = c.b.x + c.vx * t, z = c.b.z + c.vz * t, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
        if (Math.hypot(ax + dx * k - x, az + dz * k - z) < Math.max(c.b.w, c.b.d) / 2 + 0.9) return true;
      }
    }
    return false;
  };

  // Each street act on the city square has a few places in front of it for passers-by to stop and watch, while it is on.
  const audience = world.acts.flatMap((a) => { const k = actKind(a.name); return k ? audienceSpots(k, a) : []; });
  const open = (name: string): boolean => { const k = audienceOf(name); return !k || onDuty(k, ctx.dayTime?.() ?? 0.5); };
  const crowd = new Crowd(graph, rng, { seats: world.seats, stalls: [...world.stalls, ...audience], doors: world.doors, clear, floor: floorY, traffic, range: ctx.lite ? 100 : 140, open });
  const share = ctx.lite ? 1 / 3 : 1;
  const variantOf = (kind: 'human' | 'alien'): number => rng.int(0, NPC_VARIANTS[kind] * 4 - 1);
  // Somebody behind every counter first: a stall or a shop with nobody serving is a prop.
  let outdoors = 0;
  for (const post of crowd.posts()) {
    const n = ctx.spawnNpc('human', post.x, post.z, rng.pick(CLOTHES), variantOf('human'));
    crowd.addVendor(n, post);
    if (!post.inside) outdoors++;
  }
  // And somebody in the cafes, the waiting rooms and the pews (one indoor seat in three, never two side by side), and a
  // customer at about every other shop counter, where there is floor to stand on.
  {
    const taken: { x: number; z: number }[] = [], budget = Math.round(18 * share);
    for (const seat of crowd.regulars()) {
      if (!seat.seated) {
        if (rng.next() < 0.55 && clear(seat.x, seat.z)) crowd.addVendor(ctx.spawnNpc('human', seat.x, seat.z, rng.pick(CLOTHES), variantOf('human')), seat);
        continue;
      }
      if (taken.length >= budget) continue;
      if (rng.next() > 0.38 || taken.some((t) => Math.hypot(t.x - seat.x, t.z - seat.z) < 1.1)) continue;
      taken.push(seat);
      crowd.addVendor(ctx.spawnNpc('human', seat.x, seat.z, rng.pick(CLOTHES), variantOf('human')), seat);
    }
  }
  // Benches are for sitting on: about one seat in four has somebody on it from the start, busier places first.
  {
    let left = Math.round(30 * share);
    for (const seat of crowd.benches()) {
      if (left <= 0) break;
      if (rng.next() > 0.12 + 0.1 * townWeight(seat.x, seat.z)) continue;
      left--;
      crowd.addVendor(ctx.spawnNpc('human', seat.x, seat.z, rng.pick(CLOTHES), variantOf('human')), seat);
    }
  }
  const humans = Math.max(0, Math.round(110 * share) - outdoors), aliens = Math.round(20 * share);
  for (const [x, z] of spawnPoints(graph, rng, humans)) {
    const n = ctx.spawnNpc('human', x, z, rng.pick(CLOTHES), variantOf('human'));
    n.homeX = x; n.homeZ = z;
    crowd.add(n);
  }
  // And a few more out in the city round its square, where the town's own people seldom walk that far.
  {
    const near = graph.nodes.filter((nd) => nd.links.some((l) => !l.crossing) && !onRoad(nd.x, nd.z) && Math.hypot(nd.x - SQUARE.x, nd.z - SQUARE.z) < 110);
    for (let i = 0; i < Math.round(24 * share) && near.length; i++) {
      const nd = rng.pick(near), x = nd.x + rng.range(-0.4, 0.4), z = nd.z + rng.range(-0.4, 0.4);
      const n = ctx.spawnNpc('human', x, z, rng.pick(CLOTHES), variantOf('human'));
      n.homeX = x; n.homeZ = z;
      crowd.add(n);
    }
  }
  // The visitors keep near where they landed, if that is anywhere in town; the rest are tourists.
  const landed = world.hangouts.filter((h) => h.alien && graph.nearest(h.x, h.z, 70) >= 0);
  const tourists = spawnPoints(graph, rng, aliens);
  for (let i = 0; i < aliens; i++) {
    let [x, z] = tourists[i] ?? [0, 0];
    const h = landed.length && i % 2 === 0 ? landed[(i >> 1) % landed.length]! : null;
    if (h) {
      const node = graph.nodes[graph.nearest(h.x + rng.range(-25, 25), h.z + rng.range(-25, 25), 90)];
      if (node && !onRoad(node.x, node.z)) { x = node.x + rng.range(-0.4, 0.4); z = node.z + rng.range(-0.4, 0.4); }
    } else if (!tourists[i]) continue;
    const n = ctx.spawnNpc('alien', x, z, rng.pick(SKINS), variantOf('alien'));
    n.homeX = x; n.homeZ = z;
    crowd.add(n, true);
  }

  // --- Emote bubbles ---------------------------------------------------------------------------------------------------
  const KINDS: EmoteKind[] = ['alert', 'note', 'dots', 'query', 'zed'];
  const emoteMats = new Map<EmoteKind, THREE.SpriteMaterial>();
  for (const k of KINDS) { const map = emoteTexture(k); if (map) emoteMats.set(k, new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); }
  const bubbles: THREE.Sprite[] = [];
  if (emoteMats.size) for (let i = 0; i < (ctx.lite ? 10 : 26); i++) {
    const s = new THREE.Sprite(emoteMats.get('dots'));
    s.userData.noInk = true; s.visible = false; s.renderOrder = 5;
    scene.add(s); bubbles.push(s);
  }

  /** floorY, counting paving that is only drawn (a plaza's flagstones are not collided with): slow, for setting things down once. */
  const pavedY = (x: number, z: number): number => {
    const g = world.ground(x, z);
    let y = floorY(x, z);
    for (const b of world.blocks) {
      const top = b.y + b.h / 2;
      if (top <= y || top > g + 0.4 || b.w < 2 || b.d < 2 || Math.abs(x - b.x) > b.w / 2 || Math.abs(z - b.z) > b.d / 2) continue;
      if (!b.shape || b.shape === 'box') y = top;
    }
    return y;
  };

  // --- Pigeons ---------------------------------------------------------------------------------------------------------
  // Flocks settle in front of benches (where the crumbs are), well apart from one another, busier places first.
  const flocks: Flock[] = [];
  {
    const spots = world.seats.map((s) => ({ x: s.x + Math.sin(s.yaw) * 2.6, z: s.z + Math.cos(s.yaw) * 2.6, w: townWeight(s.x, s.z) + rng.next() * 0.6 }))
      .filter((s) => !onRoad(s.x, s.z, 1.5) && clear(s.x, s.z) && clear(s.x + 1, s.z) && clear(s.x - 1, s.z) && clear(s.x, s.z + 1) && clear(s.x, s.z - 1))
      .sort((a, b) => b.w - a.w);
    const want = ctx.lite ? 3 : 9;
    for (const s of spots) {
      if (flocks.length >= want) break;
      if (flocks.some((f) => Math.hypot(f.x - s.x, f.z - s.z) < 45)) continue;
      const birds: Bird[] = [];
      for (let i = 0, n = rng.int(5, 8); i < n; i++) {
        const a = rng.range(0, TAU), r = rng.range(0.2, 1.5);
        birds.push({
          gx: Math.sin(a) * r, gz: Math.cos(a) * r, yaw: rng.range(0, TAU), clock: rng.range(0, 9), hop: rng.range(1, 5), hx: 0, hz: 0,
          air: -1, span: 0, ang: 0, rad: 0, high: 0, dir: 1, shade: rng.next(),
        });
      }
      flocks.push({ x: s.x, z: s.z, y: pavedY(s.x, s.z), birds, calm: 0, first: 0 });
    }
  }
  let birdCount = 0;
  for (const f of flocks) { f.first = birdCount; birdCount += f.birds.length; }
  // One body and two wings a bird, all of a flock's birds in two draw calls. A wing is hinged at its origin, reaching along +x.
  const fb = flockBird();
  const birdBody = new THREE.InstancedMesh(fb.body, fb.material, Math.max(1, birdCount));
  const birdWing = new THREE.InstancedMesh(fb.wing, fb.material, Math.max(1, birdCount * 2));
  const GREYS = [0x8d96a3, 0x767e8c, 0xa7aeb8, 0xd9d6cf, 0x6b6470];
  {
    const col = new THREE.Color();
    let i = 0;
    for (const f of flocks) for (const b of f.birds) {
      const c = GREYS[Math.floor(b.shade * GREYS.length) % GREYS.length]!;
      birdBody.setColorAt(i, col.set(c));
      birdWing.setColorAt(i * 2, col.set(c).multiplyScalar(0.78)); birdWing.setColorAt(i * 2 + 1, col);
      i++;
    }
  }
  for (const m of [birdBody, birdWing]) { m.frustumCulled = false; m.count = birdCount; m.visible = birdCount > 0; scene.add(m); }

  /** Sends a flock up: away from (x, z), each bird on its own wheel so they scatter and gather again. */
  const flush = (f: Flock, x: number, z: number): void => {
    if (f.calm > 0) return;
    f.calm = 1;
    const away = Math.atan2(f.x - x, f.z - z);
    for (const b of f.birds) {
      if (b.air >= 0) continue;
      b.air = -rng.range(0, 0.35); // a ragged start: not all on the same frame
      if (b.air === 0) b.air = -0.01;
      b.span = rng.range(9, 15); b.rad = rng.range(5, 10); b.high = rng.range(5.5, 10); b.dir = rng.next() < 0.5 ? 1 : -1;
      b.ang = away + rng.range(-0.7, 0.7) - b.dir * Math.PI / 2;
      b.clock = rng.range(0, 6);
    }
  };

  // --- Cats and dogs ---------------------------------------------------------------------------------------------------
  const pets: Pet[] = [];
  const addPet = (kind: AnimalKind, x: number, z: number, more: Partial<Pet> = {}): void => {
    const spec = ANIMAL_SPEC[kind], rig = buildAnimal(kind, rng.pick(spec.coats), rng.int(0, spec.variants - 1), ctx.lite);
    rig.root.visible = false;
    rig.root.name = `animal:${kind}`;
    rig.root.position.set(x, more.y ?? world.ground(x, z), z);
    scene.add(rig.root);
    pets.push({ kind, rig, x, z, y: world.ground(x, z), yaw: rng.range(0, TAU), at: -1, to: -1, field: false, water: false, hx: x, hz: z, roam: 0, tx: x, tz: z, mode: 'sit', t: rng.range(0, 6), phase: 0, speed: 0, ...more });
  };
  {
    // On the pavements: cats and dogs, and the odd pet the visitors brought with them.
    const cast: AnimalKind[] = ['cat', 'dog', 'cat', 'dog', 'snorf', 'dog', 'cat', 'wobbit', 'dog', 'cat', 'dog'];
    spawnPoints(graph, rng, ctx.lite ? 3 : cast.length).forEach(([x, z], i) => {
      const at = graph.nearest(x, z);
      if (at >= 0) addPet(cast[i % cast.length]!, graph.nodes[at]!.x, graph.nodes[at]!.z, { at });
    });
    // On the grass of the park: squirrels and rabbits, each with a patch of its own.
    const park = world.places.find((p) => p.name === 'Park') ?? { x: -5, z: -110 }, want = ctx.lite ? 2 : 7;
    for (let tries = 0, n = 0; n < want && tries < want * 14; tries++) {
      const x = park.x + rng.range(-40, 40), z = park.z + rng.range(-32, 32);
      if (onRoad(x, z, 3) || !clear(x, z) || Math.hypot((x - POND.x) / (POND.rx + 1.5), (z - POND.z) / (POND.rz + 1.5)) < 1) continue;
      addPet(n % 2 ? 'rabbit' : 'squirrel', x, z, { field: true, roam: 7 });
      n++;
    }
    // On the duck pond: ducks.
    for (let i = 0; i < (ctx.lite ? 2 : 5); i++) {
      const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * 0.8;
      addPet('duck', POND.x + Math.cos(a) * POND.rx * r, POND.z + Math.sin(a) * POND.rz * r, { field: true, water: true, y: POND.y });
    }
  }
  /** Somewhere else for an animal of the grass or the water to go: in its patch, on clear ground (or on the pond), away from (fx, fz) if given. */
  const fieldTarget = (p: Pet, fx?: number, fz?: number): void => {
    for (let i = 0; i < 8; i++) {
      let x: number, z: number;
      if (p.water) { const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * 0.82; x = POND.x + Math.cos(a) * POND.rx * r; z = POND.z + Math.sin(a) * POND.rz * r; if (Math.abs(x - POND.x) < 1.4) continue; if ((x - POND.x) * (p.x - POND.x) < 0) continue; }
      else { const a = rng.range(0, TAU), r = rng.range(1.5, p.roam); x = p.hx + Math.sin(a) * r; z = p.hz + Math.cos(a) * r; if (!clear(x, z) || onRoad(x, z, 2)) continue; }
      if (fx !== undefined && fz !== undefined && Math.hypot(x - fx, z - fz) < Math.hypot(p.x - fx, p.z - fz) && i < 7) continue;
      p.tx = x; p.tz = z;
      return;
    }
    p.tx = p.x; p.tz = p.z;
  };

  // --- Butterflies -----------------------------------------------------------------------------------------------------
  // In the park and wherever else is green and open; each one loops about a point of its own.
  const flutter: { x: number; y: number; z: number; a: number; r: number; w: number; tint: number }[] = [];
  {
    const park = world.places.find((p) => p.name === 'Park') ?? { x: -5, z: -110 }, want = ctx.lite ? 6 : 18;
    for (let tries = 0; flutter.length < want && tries < want * 12; tries++) {
      const x = park.x + rng.range(-42, 42), z = park.z + rng.range(-34, 34);
      if (onRoad(x, z, 3) || !clear(x, z)) continue;
      flutter.push({ x, y: world.ground(x, z) + rng.range(0.5, 1.7), z, a: rng.range(0, TAU), r: rng.range(0.8, 2.6), w: rng.range(0.5, 1.1) * (rng.next() < 0.5 ? 1 : -1), tint: rng.pick([0xf1cf5e, 0xffffff, 0xf08b4c, 0x9fd3ff, 0xec80ae]) });
    }
  }
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.03, 0.11, 0, -0.09, 0.1, 0, 0.07, 0, 0, -0.03, 0.1, 0, 0.07, 0, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const flutterMesh = new THREE.InstancedMesh(wingGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), Math.max(1, flutter.length * 2));
  flutterMesh.userData.noInk = true; flutterMesh.frustumCulled = false; flutterMesh.count = flutter.length * 2; flutterMesh.visible = flutter.length > 0;
  { const col = new THREE.Color(); flutter.forEach((f, i) => { flutterMesh.setColorAt(i * 2, col.set(f.tint)); flutterMesh.setColorAt(i * 2 + 1, col); }); }
  scene.add(flutterMesh);

  let dayTime = 0.4, dark = 0, tick = 0, heroes: Hero[] = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const startled: Noise[] = [];
  const TUCK = new THREE.Vector3(0.8, 1, 0.62), E2 = new THREE.Euler(0, 0, 0, 'YXZ'), W = new THREE.Matrix4(), R = new THREE.Matrix4();

  /** Where a pet goes next: along a pavement, never over a road. `from` (x, z) is what it is running from, if anything. */
  const nextNode = (p: Pet, fromX?: number, fromZ?: number): number => {
    const links = graph.nodes[p.at]?.links.filter((l) => !l.crossing) ?? [];
    if (!links.length) return -1;
    if (fromX === undefined || fromZ === undefined) return rng.pick(links).to;
    let best = -1, far = -Infinity;
    for (const l of links) { const n = graph.nodes[l.to]!, d = Math.hypot(n.x - fromX, n.z - fromZ); if (d > far) { far = d; best = l.to; } }
    return best;
  };

  return {
    step(dt: number): void {
      dayTime = ctx.dayTime ? ctx.dayTime() : (dayTime + dt / DAY_LENGTH) % 1;
      dark = 1 - Math.max(0, Math.min(1, Math.sin((dayTime - 0.25) * Math.PI * 2) * 2.2 + 0.35));
      heroes = ctx.heroes();
      // Cars: which blocks they are is looked up now and then; how fast they go, every step.
      if ((carScan -= dt) <= 0) {
        carScan = 2;
        const known = new Map(cars.map((c) => [c.b, c] as const));
        cars.length = 0;
        for (const b of index.all) if (b.tag === 'traffic') cars.push(known.get(b) ?? { b, px: b.x, pz: b.z, vx: 0, vz: 0 });
      }
      for (const c of cars) {
        const vx = (c.b.x - c.px) / dt, vz = (c.b.z - c.pz) / dt;
        // A car put back on the road somewhere else has not driven there.
        if (Math.hypot(vx, vz) < 30) { c.vx += (vx - c.vx) * 0.2; c.vz += (vz - c.vz) * 0.2; } else c.vx = c.vz = 0;
        c.px = c.b.x; c.pz = c.b.z;
      }

      for (const ev of crowd.step(dt, heroes, ctx.noises)) {
        let near = Infinity;
        for (const h of heroes) near = Math.min(near, Math.hypot(h.x - ev.x, h.z - ev.z));
        if (ev.type === 'scream' ? near < 70 : near < 28) ctx.play(ev.type);
      }

      // Pigeons: up at a bang or at anybody coming at them, round and round, and down again when it has gone quiet.
      tick++;
      for (const f of flocks) {
        let near = Infinity;
        for (const h of heroes) near = Math.min(near, Math.hypot(h.x - f.x, h.z - f.z));
        if (near > 200) continue;
        f.calm = Math.max(0, f.calm - dt);
        for (const s of ctx.noises) if (Math.hypot(s.x - f.x, s.z - f.z) < s.loud * 1.3) { f.calm = 0; flush(f, s.x, s.z); }
        for (const h of heroes) {
          const d = Math.hypot(h.x - f.x, h.z - f.z), sp = Math.hypot(h.vx, h.vz);
          if (Math.abs(h.y - f.y) < 3 && (d < 2.6 || (d < 5.5 && sp > 2.5))) flush(f, h.x, h.z);
        }
        for (const p of pets) if (p.kind === 'dog' && p.mode !== 'sit' && Math.hypot(p.x - f.x, p.z - f.z) < 2.6) flush(f, p.x, p.z);
        if (tick % 30 === 0) for (const p of crowd.people) { const b = p.npc.body; if (!p.npc.dead && p.npc.pose === 'panic' && Math.hypot(b.x - f.x, b.z - f.z) < 2.5) flush(f, b.x, b.z); }
        for (const b of f.birds) {
          b.clock += dt;
          if (b.air < 0 && b.air > -0.5) { b.air += dt; if (b.air >= 0) b.air = 1e-4; continue; }
          if (b.air > 0) {
            b.air += dt;
            // Somebody still standing where they want to land: stay up a little longer.
            if (b.air > b.span - 3 && b.air < b.span - 2.9 && near < 3.5 && b.span < 40) b.span += 4;
            if (b.air >= b.span) { b.air = -1; b.yaw = rng.range(0, TAU); const a = rng.range(0, TAU), r = rng.range(0.2, 1.5); b.gx = Math.sin(a) * r; b.gz = Math.cos(a) * r; b.hop = rng.range(1, 4); }
            continue;
          }
          // On the ground: a couple of steps now and then, pecking in between.
          b.hop -= dt;
          if (b.hop <= 0) {
            b.hop = rng.range(1.2, 5);
            const a = b.yaw + rng.range(-1.2, 1.2), d = rng.range(0.15, 0.5), gx = b.gx + Math.sin(a) * d, gz = b.gz + Math.cos(a) * d;
            if (Math.hypot(gx, gz) < 1.7 && clear(f.x + gx, f.z + gz)) { b.hx = gx; b.hz = gz; b.yaw = a; } else b.yaw += Math.PI * rng.range(0.6, 1.4);
          } else if (b.hx || b.hz) {
            const k = Math.min(1, dt * 5);
            b.gx += (b.hx - b.gx) * k; b.gz += (b.hz - b.gz) * k;
            if (Math.hypot(b.hx - b.gx, b.hz - b.gz) < 0.01) b.hx = b.hz = 0;
          }
        }
      }

      // Cats and dogs keep to the pavements: a wander, a sit, and a bolt down the street when something goes bang.
      startled.length = 0;
      for (const s of ctx.noises) startled.push(s);
      for (const p of pets) {
        let near = Infinity;
        for (const h of heroes) near = Math.min(near, Math.hypot(h.x - p.x, h.z - p.z));
        if (near > 160) continue;
        for (const s of startled) if (p.mode !== 'run' && Math.hypot(s.x - p.x, s.z - p.z) < s.loud * 0.9) { p.mode = 'run'; p.t = rng.range(4, 7); if (p.field) fieldTarget(p, s.x, s.z); else p.to = nextNode(p, s.x, s.z); }
        if (p.field) {
          // Grass and water: a potter from spot to spot inside its own patch, and away from anybody who comes close.
          const spec = ANIMAL_SPEC[p.kind];
          let who: Hero | undefined;
          for (const h of heroes) if (Math.hypot(h.x - p.x, h.z - p.z) < (p.water ? 2.5 : 4) && Math.abs(h.y - p.y) < 3) who = h;
          if (who && p.mode !== 'run') { p.mode = 'run'; p.t = rng.range(1.5, 3); fieldTarget(p, who.x, who.z); }
          p.t -= dt;
          if (p.mode === 'sit') { p.speed = 0; if (p.t <= 0) { p.mode = 'walk'; p.t = rng.range(4, 10); fieldTarget(p); } continue; }
          const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
          if (d < 0.2 || p.t <= 0) { p.mode = 'sit'; p.t = p.water ? rng.range(2, 7) : rng.range(4, 14); continue; }
          p.speed = p.mode === 'run' ? spec.run : spec.walk;
          const stepLen = Math.min(d, p.speed * dt);
          p.x += (dx / d) * stepLen; p.z += (dz / d) * stepLen;
          p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 7);
          p.phase += stepLen * animalPhaseRate(p.kind, p.mode === 'run');
          continue;
        }
        // A cat does not care to be walked up to.
        if (p.kind === 'cat' && p.mode === 'sit' && near < 1.6) { const h = heroes[0]; p.mode = 'run'; p.t = 2.2; p.to = nextNode(p, h?.x, h?.z); }
        p.t -= dt;
        if (p.mode === 'sit') {
          p.speed = 0;
          if (p.t <= 0) { p.mode = 'walk'; p.t = rng.range(10, 30); p.to = nextNode(p); }
          continue;
        }
        const T = graph.nodes[p.to];
        if (!T) { p.mode = 'sit'; p.t = rng.range(3, 9); continue; }
        const dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz);
        p.speed = p.mode === 'run' ? ANIMAL_SPEC[p.kind].run : ANIMAL_SPEC[p.kind].walk;
        if (d < 0.25) {
          const was = p.at;
          p.at = p.to;
          if (p.t <= 0) { p.mode = 'sit'; p.t = p.kind === 'cat' ? rng.range(8, 26) : rng.range(3, 9); p.to = -1; continue; }
          // On down the street rather than back the way it came, where there is a choice.
          let nxt = nextNode(p);
          for (let i = 0; i < 3 && nxt === was; i++) nxt = nextNode(p);
          p.to = nxt;
          continue;
        }
        const stepLen = Math.min(d, p.speed * dt);
        p.x += (dx / d) * stepLen; p.z += (dz / d) * stepLen;
        p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 9);
        p.phase += stepLen * animalPhaseRate(p.kind, p.mode === 'run');
      }
    },

    render(time: number, _frameSeconds: number, eyes: readonly THREE.Vector3[]): void {
      const eyeDist = (x: number, z: number): number => { let d = Infinity; for (const e of eyes) d = Math.min(d, Math.hypot(e.x - x, e.z - z)); return d; };

      // Bubbles over the heads of whoever has something on their mind, nearest first come, first served.
      let used = 0;
      if (bubbles.length) for (const p of crowd.people) {
        if (used >= bubbles.length) break;
        const n = p.npc, b = n.body;
        if (p.emoteT <= 0 || n.dead || eyeDist(b.x, b.z) > EMOTE_REACH) continue;
        const mat = emoteMats.get(p.emote);
        if (!mat) continue;
        const s = bubbles[used++]!, age = Math.min(p.emoteT, 0.25) / 0.25, pop = 0.62 * n.scale * (0.6 + 0.4 * smooth(age)) * (1 + 0.05 * Math.sin(time * 9 + b.x));
        s.material = mat;
        s.visible = true;
        s.scale.set(pop, pop, 1);
        s.position.set(b.x, b.y + (n.pose === 'sit' ? 1.5 : n.pose === 'cower' ? 1.35 : 1.95) * n.scale + 0.42 + Math.sin(time * 3 + b.z) * 0.03, b.z);
      }
      for (let i = used; i < bubbles.length; i++) bubbles[i]!.visible = false;

      // Pigeons.
      if (birdCount) {
        let i = 0;
        for (const f of flocks) {
          const seen = eyeDist(f.x, f.z) < (ctx.lite ? 90 : 170);
          for (const b of f.birds) {
            const id = i++;
            if (!seen) { birdBody.setMatrixAt(id, ZERO); birdWing.setMatrixAt(id * 2, ZERO); birdWing.setMatrixAt(id * 2 + 1, ZERO); continue; }
            let x = f.x + b.gx, y = f.y, z = f.z + b.gz, yaw = b.yaw, pitch = 0, flap = 0, fold = 1;
            if (b.air > 0) {
              // Up off the patch onto a wheel over it, and off the wheel back onto the patch: k is how far aloft.
              const k = Math.min(smooth(b.air / 1.6), smooth((b.span - b.air) / 2.4)), a = b.ang + b.dir * b.air * (5.2 / b.rad);
              const wx = Math.sin(a) * b.rad, wz = Math.cos(a) * b.rad;
              x = f.x + b.gx * (1 - k) + wx * k; z = f.z + b.gz * (1 - k) + wz * k;
              y = f.y + b.high * k + Math.sin(b.air * 1.7 + b.ang) * 0.5 * k;
              yaw = a + b.dir * Math.PI / 2;
              pitch = b.air < 1.6 ? -0.5 * (1 - k) : b.span - b.air < 2.4 ? 0.3 * (1 - k) : 0;
              flap = Math.sin(b.air * 26 + b.ang * 7) * 0.95; fold = 0;
            } else {
              // Peck: head down for a moment a few times every few seconds. Hop: a little bounce while moving.
              const c = b.clock % 4.3, peck = c < 1.5 ? Math.max(0, Math.sin(c * Math.PI * 4)) : 0;
              pitch = peck * 0.75;
              if (b.hx || b.hz) y += Math.abs(Math.sin(b.clock * 16)) * 0.035;
            }
            E.set(pitch, yaw, 0); Q.setFromEuler(E);
            M.compose(V.set(x, y, z), Q, S);
            birdBody.setMatrixAt(id, M);
            for (let w = 0; w < 2; w++) {
              // Folded: laid back along the body. Flying: out to the side and beating. The right wing is the left turned about.
              E2.set(fold * (w ? -1.5 : 1.5), w ? Math.PI - fold * 1.47 : fold * 1.47, fold ? 0 : flap);
              W.makeRotationFromEuler(E2);
              if (fold) W.scale(TUCK);
              W.setPosition((w ? -1 : 1) * (fold ? 0.064 : 0.05), fold ? 0.115 : 0.13, fold ? 0.055 : 0.01);
              birdWing.setMatrixAt(id * 2 + w, W.premultiply(M));
            }
          }
        }
        birdBody.instanceMatrix.needsUpdate = true; birdWing.instanceMatrix.needsUpdate = true;
      }

      // Cats, dogs and the rest: the animator does the gait, the bob, the sitting down and what to do with a quiet minute.
      for (const p of pets) {
        const seen = eyeDist(p.x, p.z) < (ANIMAL_SPEC[p.kind].h < 0.4 ? PET_REACH * 0.6 : PET_REACH);
        p.rig.root.visible = seen;
        if (!seen) continue;
        const y = p.water ? POND.y : floorY(p.x, p.z);
        p.y += (y - p.y) * 0.3;
        p.rig.root.position.set(p.x, p.y, p.z);
        p.rig.root.rotation.y = p.yaw;
        animateAnimal(p.rig, p.water ? 'swim' : p.mode === 'sit' ? 'rest' : p.mode, p.phase, time);
      }

      // Butterflies: out by day, each on a wobbling loop, wings clapping.
      if (flutter.length) {
        const out = dark < 0.5;
        flutterMesh.visible = out;
        if (out) {
          flutter.forEach((f, i) => {
            if (eyeDist(f.x, f.z) > 90) { flutterMesh.setMatrixAt(i * 2, ZERO); flutterMesh.setMatrixAt(i * 2 + 1, ZERO); return; }
            const a = f.a + time * f.w, x = f.x + Math.sin(a) * f.r + Math.sin(time * 2.3 + f.a) * 0.3, z = f.z + Math.cos(a * 0.8) * f.r, y = f.y + Math.sin(time * 3.1 + f.a * 3) * 0.25;
            const yaw = Math.atan2(Math.cos(a) * f.w, -Math.sin(a * 0.8) * 0.8 * f.w), clap = 0.15 + Math.abs(Math.sin(time * 17 + f.a * 5)) * 1.15;
            E.set(0, yaw, 0); Q.setFromEuler(E);
            M.compose(V.set(x, y, z), Q, S);
            for (let w = 0; w < 2; w++) {
              R.makeRotationZ(w ? Math.PI - clap : clap);
              flutterMesh.setMatrixAt(i * 2 + w, R.premultiply(M));
            }
          });
          flutterMesh.instanceMatrix.needsUpdate = true;
        }
      }
    },
  };
}
