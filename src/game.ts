import * as THREE from 'three';
import { Sound, type Mood } from './audio/sound';
import { createFixedLoop } from './core/loop';
import { Rng } from './core/rng';
import { KEYS_P1, KEYS_P2, KEYS_PAD, Keyboard, PAD, Pads, anyInput, assignPads, clearOneShots, emptyControls, lockPointer, merge, type Controls, type KeyNames } from './input/input';
import { ChaseCam } from './render/camera';
import { OUTFITS, animateCharacter, buildCharacter, rideDrop, type CharacterRig } from './render/characters';
import { createFx } from './render/fx';
import { buildShot, buildWeapon } from './render/weapons';
import { DAY_LENGTH, applyTimeOfDay } from './render/daynight';
import { NPC_VARIANTS, PAINTS, animateAnimal, animateNpc, animateVehicle, buildAnimal, buildNpc, buildTrafficCar, buildVehicle, type AnimalRig, type NpcRig, type VehicleRig } from './render/props';
import { InkPass } from './render/ink';
import { buildLampGlow } from './render/lampGlow';
import { buildCarLights, type Lit } from './render/carLights';
import { lightsOn } from './sim/daylight';
import { buildWindowGlow } from './render/windowGlow';
import { buildFloorShade } from './render/floorShade';
import { buildHealthPickup, buildItemPickup } from './render/pickups';
import { makePortal, setPortalColor, updatePortals } from './render/portalFx';
import { buildScene } from './render/scene';
import { toon } from './render/toon';
import { WorldMesh } from './render/worldMesh';
import { raycast } from './sim/collide';
import { stepShots, volley, type Shot } from './sim/combat';
import { ITEMS, ITEM_IDS, addEffect, has, modify, strength, tickEffects, type ActiveEffect, type ItemId, type Modified } from './sim/effects';
import { WEAPONS, WEAPON_IDS, createInventory, grantWeapon, launchDirection, nextItem, nextWeapon, openWheel, selectWeapon, steerWheel, takeItem, tickInventory, tryFire, type Inventory, type WeaponId, type Wheel } from './sim/inventory';
import { JOBS_REV, MISSIONS, advance, restoreMission, type GameEvent, type MissionState } from './sim/missions';
import { NPC_SPEC, RUN_OVER, animalPhaseRate, createNpc, hurtNpc, runOver, separate, stepNpc, type Npc, type NpcKind } from './sim/npc';
import { BASE_STATS, BODY_SIZE, createPlayer, followIntent, stepPlayer, type Intent, type Player } from './sim/player';
import { climbFacing, findGrab, grab as takeHold, GRAB_AFTER, stepClimb } from './sim/climb';
import { PAIR_ID, PORTAL_COOLDOWN, createHints, createPair, destinationIndex, exitPortal, farEnd, findDestination, findEntry, hintOnArrive, hintOnFire, listDestinations, nextDestination, opensBothEnds, place, tryTeleport, type Arrival, type HintState, type Portal, type PortalPair } from './sim/portals';
import { CHAPTERS, STORY_REV, advanceStory, currentBeat, newStory, nextBeat, restoreStory, type StoryState } from './sim/story';
import { onRoad } from './sim/life';
import { createLife } from './systems/life';
import type { GameCtx, System } from './systems/system';
import { createTraffic, type TrafficSystem } from './systems/traffic';
import { createWizards } from './systems/wizards';
import { createCats } from './systems/cats';
import { createActs } from './systems/acts';
import { KITTY_SCALE, ROAD_KINDS, VEHICLES, crashDamage, createVehicle, findParkedCars, lookLift, nearestVehicle, stepVehicle, type Drive, type HeavyKind, type ParkedCar, type Vehicle, type VehicleKind } from './sim/vehicles';
import { BlockIndex, type Block } from './world/blocks';
import { BUNKER, bunkerAt, bunkerContent, floorRect, liftAt, liftExit, liftStops, openLift, rideView, steerLift, stepRide, type LiftState } from './world/bunker';
import { CASTLE } from './world/castle';
import { CAT_MAT, DIMENSIONS, dimensionAt } from './world/dimensions';
import { HOUSE_FLOOR, SPAWN } from './world/house';
import { C } from './world/palette';
import { CRAG, HILL, LAKE, buildWorld } from './world/town';
import { SeatHud, Shell, type WheelEntry } from './ui/hud';
import { Minimap } from './ui/minimap';
import { clearSave, loadSave, storeSave } from './ui/storage';
import { fill, placeName, t, tk } from './i18n';

const DT = 1 / 60;
/** Lamplight: what a lit room is washed in after dark. */
const INDOOR_LIGHT = new THREE.Color(0xfff0d6), INDOOR_BOUNCE = new THREE.Color(0x9a8c7c);
const NAMES = { bram: 'Bram', pip: 'Pip' } as const;
/** Each player's own portal colour, for a pair they place end by end. */
/** Each player's Wormhole Dialler: electric lime for player one, a cooler emerald for player two (render/portalFx.ts keeps every whirl green). */
const PORTAL_COLORS = [0x8cff3a, 0x2cf0a4];
/** A door to a dialled place opens no further than this from the gun, metres: on whatever the shot hits first, else on the ground there. */
const DOOR_REACH = 6;
/** How far the crosshair reaches when nothing is under it, metres. */
const AIM_RANGE = 160;
/** Creatures further than this from a camera are not drawn (people sitting or flying are, from much further: they are scenery). */
const NPC_DRAW = 85;
/** How each other world shows on the destination wheel and on its gate. */
const WORLD_LOOK: Record<string, { color: number; /** i18n key of its line on the wheel. */ blurb: string }> = {
  'Candy Wasteland': { color: 0xff6fb0, blurb: 'dest.world.candy' },
  'Topsy-Turvy Mall': { color: 0xf2b84b, blurb: 'dest.world.mall' },
  'Low-Gravity Moon': { color: 0x9fc4ff, blurb: 'dest.world.moon' },
  'Cat World': { color: 0xffa6c9, blurb: 'dest.world.cats' },
};
/** The standing gates on the home lot, one per world: a row down the east edge of the driveway facing it, the fourth just behind it by the garage. */
const GATE_ROW = { x: 19.3, z: [8.1, 11.3, 14.5, 4.9], yaw: -Math.PI / 2 } as const;
/** Where "Home" on the destination wheel opens, and where a world's teal gate lets you out: the front lawn, looking at the street. */
const HOME: Arrival = { get name() { return t('dest.home.name'); }, x: 0.5, y: 0, z: 11.5, yaw: 0, get blurb() { return t('dest.home.blurb'); }, color: C.teal };

interface Actor {
  p: Player; rig: CharacterRig; inv: Inventory; effects: ActiveEffect[]; mod: Modified;
  /** Index into vehicles, or -1 on foot. */
  riding: number;
  pair: PortalPair; portalCd: number;
  /** Where the gun is set to open its far end (a Destination id), and the setting the open pair was made with. */
  dest: string; linked: string;
  /** Colour of the open pair, and the heading a traveller leaves its far end on. */
  pairColor: number; exitYaw: number;
  hints: HintState;
  blocked: boolean; place: string; dim: string; wasGrounded: boolean;
  /** Seconds a follower has been kept from its leader (a wall, a staircase, a locked-off room between them). */
  lag: number;
  /** Arm pose: how long the gun stays up, the kick of the last shot, and the aim's elevation. */
  aimT: number; aim: number; recoil: number; aimPitch: number; swing: number;
  fireHeld: boolean; nextEnd: 'a' | 'b';
  held: THREE.Group | null; heldId: WeaponId | null;
  /** Being pulled into a portal (t < TRANSIT_IN) and popping out of the other side after. */
  transit: Transit | null;
  /** The weapon wheel or the destination wheel, while its button is held. */
  wheel: Wheel | null;
  /** In the bunker lift: its floor picker while that is open, then the ride it started. */
  lift: LiftState | null;
}

interface Transit { t: number; sx: number; sy: number; sz: number; px: number; py: number; pz: number; color: number; out: boolean; via: 'pair' | 'dial' | 'gate'; arrive: () => number | null }
const TRANSIT_IN = 0.34, TRANSIT_OUT = 0.3;
const SPEAKERS = { bram: (): string => 'Bram', pip: (): string => 'Pip', radio: (): string => t('speaker.radio') } as const;

interface Seat {
  cam: ChaseCam; hud: SeatHud; c: Controls | null;
  /** This player last touched a gamepad, so prompts name its buttons. */
  pad: boolean;
}

/** A standing portal that always leads to the same place. */
interface Gate { name: string; x: number; y: number; z: number; color: number; mesh: THREE.Group; arrive: (i: number) => number }

interface Pickup { kind: 'item' | 'star' | 'health' | 'weapon'; wid?: WeaponId; id: ItemId; x: number; y: number; z: number; gone: number; mesh: THREE.Object3D }

export function startGame(app: HTMLElement, ui: HTMLElement): void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // No graphics card (software rendering), or ?lite in the address: draw small and skip the ink pass so the game stays playable.
  // ?full keeps full quality whatever the renderer (for screenshots).
  const gl = renderer.getContext();
  const gpu = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  const query = new URLSearchParams(location.search);
  const lite = !query.has('full') && (query.has('lite') || /swiftshader|llvmpipe|software/i.test(gpu));
  renderer.setPixelRatio(lite ? 0.5 : Math.min(window.devicePixelRatio, 2));
  renderer.autoClear = false;
  // Counted over the whole frame (every view, colour and ink passes), for window.__wh.draw.
  renderer.info.autoReset = false;
  app.append(renderer.domElement);
  const ink = new InkPass(renderer);
  ink.enabled = !lite;

  const world = buildWorld();
  const index = new BlockIndex(world.blocks);
  /** The bunker: where its lift stops (the garage, then B1 to B10) and what lives on its floors. */
  const stops = liftStops();
  const bunkerLife = bunkerContent();
  const kit = buildScene(world);
  const scene = kit.scene;
  const worldMesh = new WorldMesh(world.blocks, lite);
  worldMesh.group.name = 'world';
  scene.add(worldMesh.group);
  // Street lamps and park globes, and a porch light at every home's front door and a lit shop front at every shop's.
  const lampGlow = buildLampGlow(world.blocks, world.ground, [
    ...world.homes.map((h) => ({ x: h.x, z: h.z, size: 6, color: 0xffc27a })),
    ...world.doors.map((d) => ({ x: d.x, z: d.z, size: 9, color: 0xffe2b0 })),
  ]);
  scene.add(lampGlow.mesh);
  /** Headlight washes and tail-light glows on the road: one instanced draw, so lite mode keeps them too (fewer of them). */
  const carLights: ReturnType<typeof buildCarLights> | null = buildCarLights(lite ? 16 : 48);
  if (carLights) scene.add(carLights.mesh);
  /** This frame's lit cars, nearest a camera first; the objects are reused frame to frame. */
  const litPool: (Lit & { d: number })[] = [], litCars: (Lit & { d: number })[] = [];
  const byNear = (a: { d: number }, b: { d: number }): number => a.d - b.d;
  /** Lit windows along the home streets after dark. */
  const windowGlow = buildWindowGlow(world.blocks, index);
  scene.add(windowGlow.mesh);
  /** Grounding shade on the floor under indoor furniture. */
  const floorShade = buildFloorShade(world.blocks, index);
  scene.add(floorShade.mesh);
  /** How far each seat's view has eased over to indoor light, 0..1. */
  const indoorK = [0, 0];
  const rng = new Rng(99);
  const sound = new Sound();
  const save = loadSave();
  const mission: MissionState = restoreMission(save?.mission ?? 0, save?.progress ?? 0, save ? save.jobs : JOBS_REV, save?.seen, save?.skip);
  const story: StoryState = save ? restoreStory(save.story) : newStory();
  let storyWait = 3;
  const unlocks: string[] = save?.unlocks ?? [];
  let outfit = save?.outfit ?? 'default';
  let paint = save?.paint ?? 'default';
  let stars = save?.stars ?? 0;
  sound.volume = save?.volume ?? 0.7;

  // --- Where portals can lead ---------------------------------------------
  const placeAt = (name: string): { x: number; z: number; y?: number } => world.places.find((pl) => pl.name === name) ?? { x: 0, z: 30 };
  /** A fast-travel stop at a named place; (fx, fz) is where that is if the map no longer has a place of that name. */
  const travel = (name: string, at: string, yaw: number, blurb: string, fx: number, fz: number): Arrival => {
    const pl: { x: number; z: number; y?: number } = world.places.find((q) => q.name === at) ?? { x: fx, z: fz };
    return { name, x: pl.x, y: pl.y ?? world.ground(pl.x, pl.z), z: pl.z, yaw, get blurb() { return tk(blurb); } };
  };
  const dests = listDestinations(
    HOME,
    DIMENSIONS.map((d) => ({ name: d.name, x: d.arrive.x, y: d.arrive.y, z: d.arrive.z, yaw: Math.PI, color: WORLD_LOOK[d.name]?.color ?? C.pink, get blurb() { return tk(WORLD_LOOK[d.name]?.blurb ?? 'dest.world.fallback'); } })),
    [
      travel('Main Street', 'Diner', -Math.PI / 2, 'dest.place.main', -58, 31),
      { name: CASTLE.name, ...CASTLE.arrive, get blurb() { return t('dest.place.academy'); } },
      travel('Observatory', 'Observatory', Math.PI, 'dest.place.observatory', HILL.x, HILL.z),
      travel('Lake pier', 'Lake pier', -Math.PI / 2, 'dest.place.lake', LAKE.x + 44, LAKE.z),
      travel('Junkyard', 'Junkyard', 0, 'dest.place.junkyard', 150, 124),
    ],
  );

  // --- The two heroes ----------------------------------------------------
  const actors: Actor[] = (['bram', 'pip'] as const).map((id, i) => {
    const p = createPlayer(id, SPAWN.x + i * 1.5, SPAWN.y, SPAWN.z - i);
    const rig = buildCharacter(id, outfit);
    rig.root.name = `hero:${id}`;
    scene.add(rig.root);
    const inv = save?.inventories[i] ?? createInventory();
    grantWeapon(inv, 'wrench'); // saves from before the wrench existed
    return {
      p, rig, inv, effects: [], mod: modify(BASE_STATS[id], []), riding: -1, pair: createPair(), portalCd: 0,
      dest: findDestination(dests, save?.dests?.[i] ?? PAIR_ID).id, linked: PAIR_ID, pairColor: PORTAL_COLORS[i]!, exitYaw: 0, hints: createHints(),
      blocked: false, place: 'Garage lab', dim: '', wasGrounded: true, lag: 0,
      aimT: 0, aim: 0, recoil: 0, aimPitch: 0, swing: 0, fireHeld: false, nextEnd: 'a', held: null, heldId: null, transit: null, wheel: null, lift: null,
    };
  });
  let active = 0;
  let coop = false;
  let paused = false;
  let time = 0;
  let dayTime = 0.4;
  let saveTimer = 0;

  // --- Rides -------------------------------------------------------------
  const vehicles: Vehicle[] = [
    createVehicle('car', 13, 0, 11),
    createVehicle('saucer', 5.5, 0, 13),
    createVehicle('board', 16, HOUSE_FLOOR, 3),
    createVehicle('glorp', LAKE.x + 56, 0, LAKE.z - 9, 1),
    createVehicle('glorp', -150, 0, 118, 2),
    createVehicle('car', -66, 0, 172, Math.PI / 2),
    createVehicle('board', 58, 0, 132),
    createVehicle('saucer', HILL.x - 12, world.ground(HILL.x - 12, HILL.z + 14), HILL.z + 14),
    // A broomstick left on the lawn by the garage, so flying is found on day one; the academy's wait where the castle says they do.
    createVehicle('broom', 9.4, 0, 10.8, 0.5),
    ...CASTLE.brooms.map((b) => createVehicle('broom', b.x, Math.max(b.y, world.ground(b.x, b.z)), b.z, b.yaw)),
    ...bunkerLife.rides.map((r) => createVehicle(r.kind, r.x, r.y, r.z, r.yaw ?? 0)),
    // Small cats waiting to be ridden on their mat in Cat World, in a ring facing out.
    ...[0, 1, 2, 3].map((i) => { const a = (i / 4) * Math.PI * 2 + 0.4, x = CAT_MAT.x + Math.sin(a) * 2.8, z = CAT_MAT.z + Math.cos(a) * 2.8; return createVehicle('kitty', x, world.ground(x, z), z, a); }),
  ];
  /** A ride's model: a car off the street wears its traffic model in its own paint, the rest are one of a kind. */
  /** The cat rig under each ridden kitty (sim/vehicles.ts 'kitty'), by the ride rig's root. */
  const kittyRigs = new Map<THREE.Object3D, AnimalRig>();
  const rigFor = (v: Vehicle): VehicleRig => {
    if (v.kind === 'kitty') {
      const cat = buildAnimal('cat', [0xe9a45c, 0x8d8d92, 0xf3efe5, 0x2c2b36][vehicles.indexOf(v) % 4], vehicles.indexOf(v), lite);
      cat.inner.scale.setScalar(KITTY_SCALE);
      cat.root.rotation.order = 'YXZ'; cat.root.name = 'ride:kitty';
      kittyRigs.set(cat.root, cat);
      return { root: cat.root, spin: [], legs: [], tint: cat.tint };
    }
    if (v.blocks) {
      // Driven as it stood: the same blocks, drawn about the vehicle's own middle and turned back to face +z.
      const own = v.blocks, mesh = new WorldMesh(own.list.map((k) => ({ ...k, x: k.x - own.x, y: k.y - own.y, z: k.z - own.z, inside: false, detail: false, tag: undefined })), lite, false);
      const root = new THREE.Group();
      mesh.group.rotation.y = -own.yaw;
      root.add(mesh.group);
      root.rotation.order = 'YXZ'; root.name = `ride:${v.kind}`;
      return { root, spin: [], legs: [] };
    }
    const road = VEHICLES[v.kind].road, r = road === undefined ? buildVehicle(v.kind as Exclude<VehicleKind, HeavyKind>, paint) : buildTrafficCar(road, v.color);
    r.root.rotation.order = 'YXZ'; r.root.name = `ride:${v.kind}`;
    return r;
  };
  let vehicleRigs: VehicleRig[] = vehicles.map(rigFor);
  vehicleRigs.forEach((r) => scene.add(r.root));
  const vehicleCd = vehicles.map(() => 0);
  /**
   * A parked ride is as solid as a parked car: its box (as long and wide as the model, turned the way it stands) is filed for
   * collision while nobody is on it and taken out while it is ridden, so it never bumps into itself.
   */
  const rideBlocks: Block[] = vehicles.map((v) => ({ x: v.body.x, y: v.body.y, z: v.body.z, w: 1, h: VEHICLES[v.kind].h, d: 1, color: C.metal, tag: 'ride' }));
  const unpark = (vi: number): void => index.remove(rideBlocks[vi]!);
  const park = (vi: number): void => {
    const v = vehicles[vi]!, blk = rideBlocks[vi]!, sp = VEHICLES[v.kind];
    const len = sp.len ?? sp.r * 2, wide = sp.wide ?? sp.r * 2, sn = Math.abs(Math.sin(v.yaw)), cs = Math.abs(Math.cos(v.yaw));
    index.remove(blk);
    blk.w = sn * len + cs * wide; blk.d = cs * len + sn * wide;
    blk.x = v.body.x; blk.y = v.body.y + sp.h / 2; blk.z = v.body.z;
    index.add(blk);
  };
  /** Anyone on foot who is left standing inside a ride's box (they just got off it, or it turned) is put beside it. */
  const standClear = (vi: number, deep = 0): void => {
    const blk = rideBlocks[vi]!;
    for (const a of actors) {
      const b = a.p.body;
      if (a.riding >= 0 || a.transit || b.y >= blk.y + blk.h / 2 - 0.05 || b.y + b.h <= blk.y - blk.h / 2) continue;
      const px = blk.w / 2 + b.r + 0.02 - Math.abs(b.x - blk.x), pz = blk.d / 2 + b.r + 0.02 - Math.abs(b.z - blk.z);
      // `deep`: only a body that is well inside counts (the every-step sweep must not fight ordinary contact with the side).
      if (px <= deep || pz <= deep) continue;
      if (px < pz) b.x += (b.x < blk.x ? -px : px); else b.z += (b.z < blk.z ? -pz : pz);
      b.vx = b.vz = 0;
    }
  };
  vehicles.forEach((_, vi) => park(vi));

  // --- Every car in town can be taken: the parked ones (blocks until somebody gets in) and the traffic's -------------
  const parkedByBody = new Map(findParkedCars(world.blocks).map((pc) => [pc.body, pc] as const));
  /** Cars the heroes have taken, oldest first. Only so many stand about town: past that the oldest one out of sight is towed. */
  const taken: number[] = [], freeSlots: number[] = [];
  const MAX_TAKEN = 16;
  const inLimbo = (v: Vehicle): boolean => v.body.y < -5000;
  /** Takes a ride out of the world for good (towed, or blown up); its place in the lists is used again. */
  const scrap = (vi: number): void => {
    const v = vehicles[vi]!;
    for (const r of [...v.riders]) leave(r);
    unpark(vi);
    v.body.x = 1e6; v.body.y = -1e4; v.body.vx = v.body.vy = v.body.vz = 0; v.speed = 0;
    scene.remove(vehicleRigs[vi]!.root);
    const k = taken.indexOf(vi);
    if (k >= 0) { taken.splice(k, 1); freeSlots.push(vi); }
  };
  /** Stands a car off the street in the world as a ride of the heroes' own. */
  const addVehicle = (kind: VehicleKind, x: number, y: number, z: number, yaw: number, color?: number, own?: readonly Block[]): number => {
    if (taken.length >= MAX_TAKEN) {
      // Over the limit the oldest empty one goes: one out of sight if there is one, else the oldest of all, in a puff
      // (it is towed either way: the list never grows past the limit).
      const empty = taken.filter((t) => !vehicles[t]!.riders.length);
      const old = empty.find((t) => actors.every((a) => Math.hypot(a.p.body.x - vehicles[t]!.body.x, a.p.body.z - vehicles[t]!.body.z) > 110)) ?? empty[0];
      if (old !== undefined) { const ob = vehicles[old]!.body; if (actors.some((a) => Math.hypot(a.p.body.x - ob.x, a.p.body.z - ob.z) <= 110)) fx.puff(ob.x, ob.y + 0.8, ob.z, 0xd9d2c4, 1.4); scrap(old); }
    }
    const v = createVehicle(kind, x, y, z, yaw);
    v.color = color;
    if (own) v.blocks = { list: own, yaw, x, y, z };
    const rig = rigFor(v), blk: Block = { x, y, z, w: 1, h: VEHICLES[kind].h, d: 1, color: C.metal, tag: 'ride' };
    let vi = freeSlots.pop();
    if (vi === undefined) { vi = vehicles.length; vehicles.push(v); vehicleRigs.push(rig); vehicleCd.push(0); rideBlocks.push(blk); }
    else { vehicles[vi] = v; vehicleRigs[vi] = rig; vehicleCd[vi] = 0; rideBlocks[vi] = blk; }
    scene.add(rig.root);
    taken.push(vi);
    return vi;
  };
  /** What on the street a hero standing at `b` could get into: a car in the traffic (its id), or a parked one. */
  const streetCar = (b: { x: number; y: number; z: number }): { id: number; parked: ParkedCar | null; kind: VehicleKind; dead?: boolean } | null => {
    let best: ParkedCar | null = null, bestD = 2.6, scrapD = 1.5;
    index.query(b.x - 8, b.x + 8, b.z - 8, b.z + 8, (blk) => {
      const pc = blk.tag ? parkedByBody.get(blk) : undefined;
      if (!pc || Math.abs(pc.y - b.y) > 2) return;
      const d = Math.hypot(Math.max(0, Math.abs(b.x - blk.x) - blk.w / 2), Math.max(0, Math.abs(b.z - blk.z) - blk.d / 2));
      // A wreck on its belly is no ride, but standing right at one says so (below) rather than nothing at all.
      if (!pc.runs) { scrapD = Math.min(scrapD, d); return; }
      if (d < bestD) { bestD = d; best = pc; }
    });
    const pc = best as ParkedCar | null;
    // A car that has stopped for somebody in the road stands a good three metres off: that is within reach. Only a parked
    // car the hero is right beside comes before one in the traffic.
    const id = pc && bestD < 1.2 ? -1 : traffic.near(b.x, b.y, b.z, 3.6);
    if (id >= 0) return { id, parked: null, kind: ROAD_KINDS[traffic.kindOf(id)] ?? 'sedan' };
    if (pc) return { id: -1, parked: pc, kind: pc.kind };
    return scrapD < 1.5 ? { id: -1, parked: null, kind: 'sedan', dead: true } : null;
  };
  let scrapSaid = -99;
  let cameraFixtures: { remove: (b: Block) => void } | null = null;
  /** Takes a block out of the world for good: out of the collision index, the picture, and the camera's own index of things a lens can end up in. */
  const removeBlock = (blk: Block): void => { index.remove(blk); worldMesh.hide(blk); cameraFixtures?.remove(blk); kit.look.forget(blk); };
  /** Hero i gets into the nearest car on the street, parked or driving: it becomes a ride of theirs, and nothing of it is left behind. */
  const takeCar = (i: number): boolean => {
    if (actors[i]!.transit) return false;
    const c = streetCar(actors[i]!.p.body);
    if (!c) return false;
    if (c.dead) { if (time - scrapSaid > 2.5) { scrapSaid = time; say(i, t('msg.scrap'), 2.5); sound.play('thud'); } return false; }
    let vi: number;
    if (c.parked) {
      const pc = c.parked;
      for (const blk of pc.blocks) removeBlock(blk);
      parkedByBody.delete(pc.body);
      vi = addVehicle(pc.kind, pc.x, pc.y, pc.z, pc.yaw, pc.color, pc.own ? pc.blocks : undefined);
      if (pc.note) say(i, tk(pc.note), 3);
      // The parked body is built of world blocks and the one that drives off is a car model: a puff of dust over the hand-over.
      if (!pc.own) for (const k of [-1, 0, 1]) fx.puff(pc.x + Math.sin(pc.yaw) * k * 1.2, pc.y + 0.7, pc.z + Math.cos(pc.yaw) * k * 1.2, 0xd9d2c4, 1.1);
    } else {
      const t = traffic.take(c.id);
      if (!t) return false;
      vi = addVehicle(c.kind, t.x, t.y, t.z, t.yaw, t.color);
      vehicles[vi]!.health = t.health;
    }
    board(i, vi);
    return true;
  };
  /** Horn sounds the mixer has; a car whose own is not there yet (VehicleSpec.horn) makes do with the plain one. */
  const HORNS = new Set(['honk', 'siren', 'airhorn', 'jingle']);
  const honk = (v: Vehicle): void => {
    const horn = VEHICLES[v.kind].horn ?? 'honk';
    sound.play(HORNS.has(horn) ? horn : 'honk');
    noises.push({ x: v.body.x + Math.sin(v.yaw) * 7, y: v.body.y, z: v.body.z + Math.cos(v.yaw) * 7, loud: 17 });
  };
  /** Timers per ride (tyre smoke, engine smoke, the warning that runs ahead of a fast car, a blocked climb) and what has been explained already. */
  const skidT: number[] = [], smokeT: number[] = [], scareT: number[] = [], cappedT: number[] = [];
  const hinted = new Set<string>();
  let cappedSaid = -99;
  /** Light kerb furniture a ride can knock flying (world/streetlife.ts loose()): every block of each piece, by its tag. */
  const props = new Map<string, Block[]>();
  for (const blk of world.blocks) if (blk.tag?.startsWith('prop:')) { const g = props.get(blk.tag); if (g) g.push(blk); else props.set(blk.tag, [blk]); }
  let knocked = 0;
  const hitProps = new Set<string>();
  /**
   * Before a ridden ride moves: any loose prop it is about to touch at speed (RUN_OVER or more) is knocked away whole,
   * so the ride drives on through as if it were not there (no stop, no crash damage). Slower, the prop stays solid.
   */
  const sweepProps = (v: Vehicle): void => {
    const sp = VEHICLES[v.kind], b = v.body, speed = sp.steers ? Math.abs(v.speed) : Math.hypot(b.vx, b.vz);
    if (speed < RUN_OVER) return;
    const fxx = Math.sin(v.yaw), fzz = Math.cos(v.yaw), len = sp.len ?? sp.r * 2, wide = sp.wide ?? sp.r * 2;
    const ahead = speed * DT * 2 + 0.4, reach = len / 2 + ahead + 1.5, top = b.y + Math.max(sp.h, sp.seatY + 1.2);
    hitProps.clear();
    index.query(b.x - reach, b.x + reach, b.z - reach, b.z + reach, (blk) => {
      if (!blk.tag?.startsWith('prop:') || blk.y - blk.h / 2 > top || blk.y + blk.h / 2 < b.y + 0.05) return;
      const dx = blk.x - b.x, dz = blk.z - b.z, ext = Math.max(blk.w, blk.d) / 2;
      if (Math.abs(dx * fxx + dz * fzz) <= len / 2 + ahead + ext && Math.abs(dx * -fzz + dz * fxx) <= wide / 2 + ext) hitProps.add(blk.tag);
    });
    for (const tag of hitProps) {
      const group = props.get(tag)!;
      props.delete(tag);
      let cx = 0, cy = 0, cz = 0, big = group[0]!;
      for (const blk of group) { cx += blk.x; cy += blk.y; cz += blk.z; if (blk.w * blk.h * blk.d > big.w * big.h * big.d) big = blk; removeBlock(blk); }
      cx /= group.length; cy /= group.length; cz /= group.length;
      fx.explode('prop', cx, cy, cz, big.color, 0.8);
      fx.puff(cx, cy, cz, 0xd9d5cc, 0.5);
      sound.play('clank');
      noises.push({ x: cx, y: cy, z: cz, loud: 16 });
      const driver = v.riders[0];
      if (driver !== undefined && controlled(driver)) { const cam = seatOf(driver).cam; cam.shake = Math.max(cam.shake, 0.2); }
      knocked++;
    }
  };
  /**
   * People and creatures in a ridden ride's way (any ride: cars, lorries, the board, the glorp, brooms, the saucer).
   * A bump is a shove; at speed they are thrown limp (runOver in sim/npc.ts). Animals are not Npcs and are never hit.
   */
  const runDown = (v: Vehicle): void => {
    const sp = VEHICLES[v.kind], b = v.body, driver = v.riders[0]!;
    const speed = sp.steers ? Math.abs(v.speed) : Math.hypot(b.vx, b.vz);
    if (speed <= 3) return;
    const fxx = Math.sin(v.yaw), fzz = Math.cos(v.yaw);
    const ux = sp.steers ? fxx * Math.sign(v.speed) : b.vx / speed, uz = sp.steers ? fzz * Math.sign(v.speed) : b.vz / speed;
    const len = sp.len ?? sp.r * 2, wide = sp.wide ?? sp.r * 2, reach = Math.max(len, wide), top = b.y + Math.max(sp.h, sp.seatY + 1.2);
    for (const n of npcs) {
      const nb = n.body, dx = nb.x - b.x, dz = nb.z - b.z;
      if (n.dead || n.rag || n.lifted || n.stagger > 0 || Math.abs(dx) > reach || Math.abs(dz) > reach || nb.y > top || nb.y + nb.h < b.y) continue;
      if (Math.abs(dx * fxx + dz * fzz) > len / 2 + nb.r || Math.abs(dx * -fzz + dz * fxx) > wide / 2 + nb.r) continue;
      const out = runOver(n, ux, uz, speed, sp.mass ?? 1, dx * -uz + dz * ux > 0 ? 1 : -1);
      if (out === 'dead') { burstNpc(n); continue; }
      if (out === 'none') continue; // already shoved by this bump
      fx.hit(nb.x, nb.y + nb.h / 2, nb.z, n.color);
      if (out !== 'thrown') { sound.play('hit'); continue; }
      sound.play('thud'); sound.play('hit');
      noises.push({ x: nb.x, y: nb.y, z: nb.z, loud: 14 });
      if (controlled(driver)) { const cam = seatOf(driver).cam; cam.shake = Math.max(cam.shake, Math.min(0.5, 0.15 + speed * 0.015)); }
    }
  };
  /** What a driven ride does to the world this step: tyre smoke, knocks and sparks, people in its way. */
  const rideFx = (v: Vehicle, vi: number): void => {
    const sp = VEHICLES[v.kind], b = v.body, driver = v.riders[0]!;
    runDown(v);
    if (sp.flies) {
      cappedT[vi] = v.capped ? (cappedT[vi] ?? 0) + DT : 0;
      if (cappedT[vi]! > 0.6 && time - cappedSaid > 7) { cappedSaid = time; say(driver, t('msg.capped'), 3.5); }
      return;
    }
    if (!sp.steers) return;
    const fxx = Math.sin(v.yaw), fzz = Math.cos(v.yaw), len = sp.len ?? 4, wide = sp.wide ?? 1.8, speed = Math.abs(v.speed), dir = v.speed < 0 ? -1 : 1;
    const nx = b.x + fxx * dir * len * 0.5, nz = b.z + fzz * dir * len * 0.5;
    if (v.skid) {
      skidT[vi] = (skidT[vi] ?? 0) - DT;
      if (skidT[vi]! <= 0) {
        skidT[vi] = 0.06;
        for (const side of [-1, 1]) fx.puff(b.x - fxx * len * 0.36 + fzz * side * wide * 0.42, b.y + 0.1, b.z - fzz * len * 0.36 - fxx * side * wide * 0.42, 0xd9d5cc, 0.16);
        sound.play('skid');
      }
    }
    if (v.impact > 3) {
      fx.impact(nx, b.y + 0.55, nz, -fxx * dir, 0.25, -fzz * dir, v.color ?? C.rust, 'wrench');
      if (v.impact > 8) { fx.hit(nx, b.y + 0.7, nz, v.color ?? C.rust); fx.puff(nx, b.y + 0.9, nz, 0x8d8d92, 0.7); }
      sound.play(v.impact > 8 ? 'smash' : 'clank');
      noises.push({ x: nx, y: b.y, z: nz, loud: Math.min(40, 10 + v.impact * 1.5) });
      // Whatever it ran into, if that was somebody else's car, feels it too.
      index.query(nx - 1.4, nx + 1.4, nz - 1.4, nz + 1.4, (blk) => { if (blk.tag === 'traffic') traffic.bump(blk, v.impact * (sp.mass ?? 1)); });
      if (sp.road !== undefined) v.health -= crashDamage(v.kind, v.impact);
    }
    if (sp.road !== undefined && v.health < 55) {
      smokeT[vi] = (smokeT[vi] ?? 0) - DT;
      if (smokeT[vi]! <= 0) { smokeT[vi] = v.health < 25 ? 0.12 : 0.3; fx.puff(b.x + fxx * len * 0.34, b.y + sp.h * 0.62, b.z + fzz * len * 0.34, v.health < 25 ? 0x2a2a2e : 0x8d8d92, v.health < 25 ? 0.75 : 0.5); }
    }
    if (sp.road !== undefined && v.health <= 0) {
      // Finished: everybody out (singed), and the car goes the way cars go.
      fx.explode('car', b.x, b.y + sp.h * 0.45, b.z, v.color ?? C.rust, Math.max(1, len / 4.2));
      blasts++;
      sound.play('boom');
      noises.push({ x: b.x, y: b.y, z: b.z, loud: 70 });
      for (const r of [...v.riders]) { actors[r]!.p.health = Math.max(5, actors[r]!.p.health - 30); if (controlled(r)) seatOf(r).hud.flash(0xff5a36); }
      scrap(vi);
      return;
    }
    if (speed > 5) {
      // Loud enough coming that people get off the road ahead of it.
      scareT[vi] = (scareT[vi] ?? 0) - DT;
      if (scareT[vi]! <= 0) { scareT[vi] = 0.2; const lead = 3 + speed * 0.45; noises.push({ x: b.x + fxx * dir * lead, y: b.y, z: b.z + fzz * dir * lead, loud: 6 + speed * 0.3 }); }
    }
  };

  // --- Portals: each gun's pair, and the standing gates -------------------
  const makePortalMesh = (color: number, end = 0): THREE.Group => {
    const g = makePortal(color, end);
    g.visible = false;
    scene.add(g);
    return g;
  };
  const portalMeshes = actors.map((_, i) => ({ a: makePortalMesh(PORTAL_COLORS[i]!), b: makePortalMesh(PORTAL_COLORS[i]!, 1) }));
  const showPortal = (owner: number, end: 'a' | 'b', p: Portal, yaw: number, color: number): void => {
    const mesh = portalMeshes[owner]![end];
    setPortalColor(mesh, color);
    mesh.visible = true;
    mesh.position.set(p.x, p.y, p.z);
    if (p.nx || p.nz) mesh.lookAt(p.x + p.nx, p.y, p.z + p.nz); else mesh.rotation.set(0, yaw, 0);
  };
  const closePortals = (owner: number): void => {
    const a = actors[owner]!;
    a.pair.a = a.pair.b = null;
    portalMeshes[owner]!.a.visible = portalMeshes[owner]!.b.visible = false;
  };
  /** True if something solid stands in the upright box of half-width r on the floor at (x, y, z). Kerbs and low steps do not count. */
  const crowded = (x: number, y: number, z: number, r: number): boolean => {
    let hit = false;
    index.query(x - r, x + r, z - r, z + r, (b) => {
      if (Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r && b.y + b.h / 2 > y + 0.5 && b.y - b.h / 2 < y + 2.7) hit = true;
    });
    return hit;
  };
  /** The floor at (x, z) for something meant to stand at height y: a slab or a deck there if there is one, else whatever lies below, down to the land. */
  const floorAt = (x: number, z: number, y: number): number => {
    const land = world.ground(x, z), top = Math.max(y, land) + 2.2;
    const down = raycast(x, top, z, 0, -1, 0, top - land, index);
    return down ? top - down.dist : land;
  };
  /**
   * The nearest clear patch of floor to (x, z) for a portal to stand on, at about height y (the land, when not given)
   * and at least `apart` from every spot in `taken`. The map changes; this keeps doors out of walls, off roofs and on the ground.
   */
  const freeSpot = (x: number, z: number, y?: number, taken: { x: number; z: number }[] = [], apart = 2.4): { x: number; y: number; z: number } => {
    for (let ring = 0; ring <= 9; ring++) {
      const n = Math.max(1, ring * 6);
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2, px = x + Math.sin(ang) * ring * 0.8, pz = z + Math.cos(ang) * ring * 0.8;
        const want = Math.max(y ?? -Infinity, world.ground(px, pz)), py = floorAt(px, pz, want);
        // More than a step up is a roof, an awning or a wall top: no place for a door.
        if (py > want + 1.2 || crowded(px, py, pz, 1.05) || taken.some((t) => Math.hypot(t.x - px, t.z - pz) < apart)) continue;
        return { x: px, y: py, z: pz };
      }
    }
    return { x, y: Math.max(y ?? -Infinity, world.ground(x, z)), z };
  };
  // --- Effects -------------------------------------------------------------
  const fx = createFx(scene, world.ground, lite, (x, y, z) => {
    const h = raycast(x, y + 0.3, z, 0, -1, 0, 60, index, world.ground);
    return h ? y + 0.3 - h.dist : world.ground(x, z);
  });

  // --- Creatures ---------------------------------------------------------
  const npcs: Npc[] = [];
  const npcRigs: NpcRig[] = [];
  /** The one way a creature comes into the world: simulation and model together, standing on whatever floor is at (x, z). */
  const spawnNpc = (kind: NpcKind, x: number, z: number, color: number, variant = Math.floor(rng.range(0, NPC_VARIANTS[kind] * 4))): Npc => {
    const n = createNpc(kind, x, world.ground(x, z) + 0.3, z, color);
    n.wait = rng.range(0, 4);
    n.variant = variant;
    const rig = buildNpc(kind, color, variant);
    rig.root.visible = false;
    rig.root.name = `npc:${kind}`;
    scene.add(rig.root);
    npcs.push(n); npcRigs.push(rig);
    return n;
  };
  /** A wild one, put down on the nearest clear floor to where it was wanted (the worlds are full of solid things now). */
  const loose = (kind: NpcKind, x: number, z: number, color: number): void => { const at = freeSpot(x, z); const n = spawnNpc(kind, at.x, at.z, color); n.homeX = at.x; n.homeZ = at.z; };
  const alienSkins = [C.lime, C.pink, C.teal, C.yellow, C.tangerine];
  // The town's own people, its traffic and the academy's wizards are systems (below); these are the ones that bite.
  for (let i = 0; i < 6; i++) loose('robot', 150 + rng.range(-26, 26), 160 + rng.range(-18, 22), C.metal);
  for (let i = 0; i < 6; i++) loose('slug', -160 + rng.range(-14, 14), 130 + rng.range(-14, 14), C.lime);
  const [candy, mall, moon] = DIMENSIONS as [typeof DIMENSIONS[0], typeof DIMENSIONS[0], typeof DIMENSIONS[0]];
  for (let i = 0; i < 5; i++) loose('slug', candy.x + rng.range(-60, 60), candy.z + rng.range(-70, 20), C.pink);
  for (let i = 0; i < 5; i++) loose('robot', mall.x + rng.range(-50, 50), mall.z + rng.range(-50, 10), C.metal);
  for (let i = 0; i < 5; i++) loose('slug', moon.x + rng.range(-70, 70), moon.z + rng.range(-70, 20), C.concrete);
  for (let i = 0; i < 4; i++) loose('alien', candy.x + rng.range(-20, 20), candy.z + 50 + rng.range(-8, 8), rng.pick(alienSkins));
  // The bunker's residents, as each floor's file asks: one with a pose is posted exactly there, the rest wander as their kind does.
  for (const s of bunkerLife.spawns) {
    const n = spawnNpc(s.kind, s.x, s.z, s.color ?? (s.kind === 'robot' ? C.metal : rng.pick(alienSkins)), s.variant);
    n.homeX = s.x; n.homeZ = s.z; n.body.y = s.y + (s.pose ? 0 : 0.3);
    // Down here the hostile ones guard their own corner: nobody is hunted the length of a hall from the lift doors.
    n.leash = 11;
    if (s.pose) { n.driven = true; n.pose = s.pose; n.facing = s.yaw ?? 0; }
  }

  // --- Things to pick up -------------------------------------------------
  const pickups: Pickup[] = [];
  const addPickup = (kind: Pickup['kind'], id: ItemId, x: number, z: number, y?: number, wid?: WeaponId): void => {
    const g = new THREE.Group();
    if (kind === 'item') g.add(buildItemPickup(id, ITEMS[id].color));
    else if (kind === 'weapon') {
      const model = buildWeapon(wid!, WEAPONS[wid!].color);
      model.scale.setScalar(2.4);
      model.rotation.x = -Math.PI / 2;
      g.add(model);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 8, 32).rotateX(Math.PI / 2), toon(WEAPONS[wid!].color, true));
      halo.position.y = -0.45; halo.userData.noInk = true;
      g.add(halo);
    } else if (kind === 'star') g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.32), toon(C.yellow, true)));
    else g.add(buildHealthPickup(0xf0607a));
    const py = y ?? world.ground(x, z) + 0.9;
    g.position.set(x, py, z);
    g.name = `pickup:${kind}`;
    scene.add(g);
    pickups.push({ kind, id, wid, x, y: py, z, gone: wid && actors[0]!.inv.weapons.includes(wid) ? Infinity : 0, mesh: g });
  };
  /** A pickup on the nearest clear floor to (x, z) at about height y: on a shop's floor, a tower's roof, never inside a counter. */
  const drop = (kind: Pickup['kind'], id: ItemId, x: number, z: number, y?: number, wid?: WeaponId): void => {
    const at = freeSpot(x, z, y);
    addPickup(kind, id, at.x, at.z, at.y + (kind === 'weapon' ? 1.1 : 0.9), wid);
  };
  /** A few steps in through a shop's front door (the fallback is for a map that has lost the shop). */
  const inside = (shop: string, deep: number, fx0: number, fz0: number): [number, number] => {
    const d = world.doors.find((q) => q.name === shop);
    return d ? [d.x + Math.sin(d.yaw) * (1.5 + deep), d.z + Math.cos(d.yaw) * (1.5 + deep)] : [fx0, fz0];
  };
  ITEM_IDS.forEach((id, i) => addPickup('item', id, 9.5 + i * 1.5, 8.5)); // a starter row on the driveway
  // Weapons lie around for whoever goes looking (in the shops that would stock them, and up at the academy); the rest are rewards for jobs.
  const hall = world.places.find((pl) => pl.name === 'Refectory');
  const weaponSpots: [WeaponId, number, number, number?][] = [
    ['scatter', ...inside('Pawn shop', 4, placeAt('Junkyard').x + 3, placeAt('Junkyard').z + 2)], ['arc', ...inside('Arcade', 4.5, -72, 54)],
    ['rocket', placeAt('Observatory').x + 3, placeAt('Observatory').z + 3], ['goo', placeAt('Crash site').x - 3, placeAt('Crash site').z + 2],
    ['freeze', DIMENSIONS[2]!.arrive.x + 7, DIMENSIONS[2]!.arrive.z - 6], ['shrinkray', DIMENSIONS[1]!.arrive.x + 6, DIMENSIONS[1]!.arrive.z - 5],
  ];
  for (const [wid, x, z, y] of weaponSpots) drop('weapon', 'brew', x, z, y, wid);
  // Snacks on shop floors, and the academy keeps its own stock.
  (['Pizza place', 'Diner', 'Supermarket', 'Hardware', 'Bakery', 'Post office', 'Library', 'Bar'] as const).forEach((shop, i) => {
    const [x, z] = inside(shop, 3.5, -58, 31);
    drop('item', ITEM_IDS[i % ITEM_IDS.length]!, x, z, 0.2);
  });
  if (hall) { drop('item', 'turbo', hall.x - 4, hall.z, hall.y); drop('item', 'drops', hall.x - 9, hall.z + 2, hall.y); drop('health', 'brew', hall.x - 6, hall.z - 2, hall.y); }
  for (const pl of world.places) {
    for (let i = 0; i < 2; i++) drop('item', rng.pick(ITEM_IDS), pl.x + rng.range(-7, 7), pl.z + rng.range(-5, 5), pl.y);
    drop('health', 'brew', pl.x + rng.range(-5, 5), pl.z + rng.range(-5, 5), pl.y);
  }
  addPickup('item', 'bulk', -38, 104, 0.4); // inside the vault only a shrunken visitor reaches
  addPickup('item', 'turbo', -37, 104.6, 0.4);
  for (const d of DIMENSIONS) {
    for (let i = 0; i < 6; i++) drop('item', rng.pick(ITEM_IDS), d.x + rng.range(-50, 50), d.z + rng.range(-50, 50));
    for (let i = 0; i < 8; i++) addPickup('star', 'drops', d.x + rng.range(-60, 60), d.z + rng.range(-60, 60));
    addPickup('health', 'brew', d.arrive.x + 4, d.arrive.z);
  }
  for (const p of bunkerLife.pickups) addPickup(p.kind, p.id ?? 'brew', p.x, p.z, p.y === undefined ? undefined : p.y + (p.kind === 'weapon' ? 1.1 : 0.9), p.wid);
  addPickup('star', 'drops', candy.x + 20, candy.z - 10, 29.5);
  addPickup('star', 'drops', moon.x - 20, moon.z - 20, 2 + 18 * 3.2 + 3);
  for (let i = 0; i < 50; i++) {
    const x = rng.range(-230, 230), z = rng.range(-230, 230);
    addPickup('star', 'drops', x, z, world.ground(x, z) + 1.2 + (i % 5 === 0 ? 4 : 0));
  }
  for (let i = 0; i < 8; i++) addPickup('star', 'drops', rng.range(-12, 22), rng.range(8, 30));
  // Stardust up the crag road and round the academy's wards.
  for (let i = 0; i < 14; i++) {
    const x = CRAG.x + rng.range(-60, 60), z = CRAG.z + rng.range(-60, 60);
    addPickup('star', 'drops', x, z, world.ground(x, z) + 1.4);
  }

  /** A standing gate: the tear itself between two slim pylons on a base plate, so it reads as built, not shot. */
  const gates: Gate[] = [];
  const addGate = (label: () => string, x: number, z: number, yaw: number, color: number, arrive: Gate['arrive']): void => {
    const spot = freeSpot(x, z, undefined, gates, 3.1);
    const frame = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3, 0.08, 0.9), toon(C.metalDark));
    plate.position.y = 0.04;
    frame.add(plate);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3, 10), toon(C.metalDark));
      post.position.set(s * 1.36, 1.5, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), toon(color, true));
      bulb.position.set(s * 1.36, 3.08, 0);
      bulb.userData.noInk = true;
      frame.add(post, bulb);
    }
    frame.position.set(spot.x, spot.y, spot.z);
    frame.rotation.y = yaw;
    scene.add(frame);
    const mesh = makePortalMesh(color);
    mesh.visible = true;
    mesh.position.set(spot.x, spot.y + 1.45, spot.z);
    mesh.rotation.y = yaw;
    gates.push({ get name() { return label(); }, x: spot.x, y: spot.y + 1.45, z: spot.z, color, mesh, arrive });
  };
  const land = (i: number, x: number, y: number, z: number): void => {
    const b = actors[i]!.p.body;
    b.x = x; b.y = y + 0.4; b.z = z; b.vx = b.vz = 0; b.vy = 4.5;
  };
  // On the home lot one gate per world; in every world a teal gate by the arrival point that leads back to the driveway.
  DIMENSIONS.forEach((d, k) => {
    addGate(() => placeName(d.name), GATE_ROW.x, GATE_ROW.z[k % GATE_ROW.z.length]!, GATE_ROW.yaw, WORLD_LOOK[d.name]?.color ?? C.pink, (i) => { land(i, d.arrive.x + (i ? 1.4 : -0.2), d.arrive.y, d.arrive.z - 1.5); return Math.PI; });
    addGate(() => HOME.name, d.arrive.x - 6, d.arrive.z + 6, Math.PI / 4, C.teal, (i) => { land(i, HOME.x + (i ? 1.3 : -1.3), HOME.y, HOME.z + 3); if (controlled(i)) say(i, t('msg.home_again')); return HOME.yaw ?? 0; });
  });
  const shots: Shot[] = [];
  const shotMeshes = new Map<Shot, THREE.Object3D>();
  // Friends only a Kaleido tripper can see.
  const visions = [C.pink, C.yellow, C.lime, C.blue, C.tangerine].map((col) => { const r = buildNpc('alien', col); r.root.visible = false; scene.add(r.root); return r; });

  // --- Screen ------------------------------------------------------------
  const keyboard = new Keyboard(renderer.domElement);
  const pads = new Pads();
  let assign = assignPads([], false);
  /** The browser's number for the pad in player two's hands (-1: none), so it stays theirs when another is plugged in. */
  let p2Pad = -1;
  let pausedAt = 0;
  const setPaused = (on: boolean): void => {
    paused = on;
    pausedAt = performance.now();
    shell.setPaused(on);
    if (on) document.exitPointerLock?.(); else lockPointer(renderer.domElement);
  };
  const cycle = (current: string, all: string[], prefix: string): string => {
    const open = all.filter((k) => k === 'default' || unlocks.includes(`${prefix}:${k}`));
    return open[(open.indexOf(current) + 1) % open.length]!;
  };
  const shell = new Shell(ui, (two) => { sound.start(); lockPointer(renderer.domElement); if (two && !coop) setCoop(true); }, {
    onResume: () => setPaused(false),
    onPause: () => setPaused(true),
    onCoop: () => { setCoop(!coop); return coop; },
    onVolume: (v) => sound.setVolume(v),
    onMusic: () => (sound.musicOn = !sound.musicOn),
    onOutfit: () => {
      outfit = cycle(outfit, Object.keys(OUTFITS), 'outfit');
      actors.forEach((a) => { scene.remove(a.rig.root); a.rig = buildCharacter(a.p.id, outfit); scene.add(a.rig.root); });
      return outfit;
    },
    onPaint: () => {
      paint = cycle(paint, Object.keys(PAINTS), 'paint');
      vehicleRigs.forEach((r) => scene.remove(r.root));
      vehicleRigs = vehicles.map(rigFor);
      vehicleRigs.forEach((r, k) => { if (!inLimbo(vehicles[k]!)) scene.add(r.root); });
      return paint;
    },
    onReset: () => { wiped = true; clearSave(); location.reload(); },
  }, sound.volume, { outfit, paint });
  const seats: Seat[] = [0, 1].map(() => ({ cam: new ChaseCam(), hud: new SeatHud(shell.seats), c: null, pad: false }));
  // What a lens can end up inside although nobody bumps into it: door leaves, hanging lamps, fans, signs. Not flat decals,
  // not thin wires and trim, not tree crowns (a camera may pass through leaves).
  const fixtureOf = new Map<Block, Block>();
  for (const k of world.blocks) {
    if (!k.ghost || k.h < 0.08 || (!k.inside && k.w * k.h * k.d > 2)) continue;
    const [, mid] = [k.w, k.h, k.d].sort((p, q) => p - q);
    if (mid! >= 0.35) fixtureOf.set(k, { ...k, ghost: false });
  }
  const fixtures = new BlockIndex([...fixtureOf.values()]);
  // A block that leaves the world (a car driven off, a crate smashed) leaves this index too.
  cameraFixtures = { remove: (k) => { const f = fixtureOf.get(k); if (f) { fixtures.remove(f); fixtureOf.delete(k); } } };
  for (const st of seats) st.cam.fixtures = fixtures;
  seats[0]!.cam.yaw = 0; // look out of the garage door towards the street
  const minimap = new Minimap(ui, world);

  const seatOf = (actor: number): Seat => seats[coop ? actor : 0]!;
  const controlled = (actor: number): boolean => coop || actor === active;
  const say = (i: number, text: string, seconds?: number): void => seats[coop ? i : 0]!.hud.say(text, seconds);
  /** The key or button names this seat's player is using right now, for prompts and hints. */
  const keysOf = (si: number): KeyNames => (seats[si]!.pad ? KEYS_PAD : si === 1 && assign.sharedKeys ? KEYS_P2 : KEYS_P1);
  const worldHint = (i: number): string => t('msg.world_hint', { dest: keysOf(coop ? i : 0).dest });
  /** Story lines and briefs name keys as {dest} and {swap}; this puts in the ones this seat's player has. */
  const inKeys = (si: number, text: string): string => fill(text, { dest: keysOf(si).dest, swap: keysOf(si).swap || KEYS_P1.swap });

  /** Works out who holds which device and tells the menus. Call whenever a pad comes or goes or the mode changes. */
  const syncPlayers = (): void => {
    assign = assignPads(pads.names, coop, coop ? pads.ids.indexOf(p2Pad) : -1);
    p2Pad = pads.ids[assign.pads[1]] ?? -1;
    seats[1]!.pad = assign.pads[1] >= 0;
    if (assign.pads[0] < 0) seats[0]!.pad = false;
    shell.setPlayers({ coop, p1: assign.p1, p2: assign.p2, pads: pads.names });
  };
  const setCoop = (on: boolean): void => {
    coop = on;
    if (on) { seats[1]!.cam.yaw = seats[0]!.cam.yaw; seats[1]!.cam.snap(); } else { active = 0; p2Pad = -1; }
    actors.forEach((a) => (a.wheel = null));
    syncPlayers();
    shell.setSplit(on);
    resize();
    if (!on) { seats[0]!.hud.say(t('coop.solo', { swap: keysOf(0).swap })); return; }
    // With a player on each hero nobody can "switch character": the job that asks for it counts as done.
    emit({ type: 'swap' });
    // Said last, so it is what stays on screen: who has which half and which device.
    seats[0]!.hud.say(assign.pads[0] >= 0 ? t('coop.p1_pad', { pad: pads.names[assign.pads[0]]! }) : t('coop.p1_keys'), 7);
    seats[1]!.hud.say(assign.sharedKeys ? t('coop.p2_keys') : t('coop.p2_pad', { pad: pads.names[assign.pads[1]]! }), 9);
  };
  /** A pad arrived or left: hand the devices out again and say what changed. */
  const padsChanged = (added: string[], removed: string[]): void => {
    const held = p2Pad;
    syncPlayers();
    if (!shell.started) return;
    if (added.length) {
      const name = added[added.length - 1]!;
      if (!coop) seats[0]!.hud.say(pads.names.length > 1 ? t('pad.join', { pad: name }) : t('pad.connected'), 6);
      else if (held < 0) seats[1]!.hud.say(t('pad.p2_has'), 6);
      if (coop && assign.pads[0] >= 0) seats[0]!.hud.say(t('pad.p1_too', { pad: pads.names[assign.pads[0]]! }), 5);
    } else if (removed.length && coop) {
      if (p2Pad === held) seats[0]!.hud.say(t('pad.p1_unplugged', { pad: removed[0]! }), 5);
      else seats[1]!.hud.say(assign.sharedKeys ? t('pad.p2_unplugged_keys') : t('pad.p2_unplugged_other'), 6);
    } else if (removed.length) seats[0]!.hud.say(t('pad.unplugged', { pad: removed[0]! }), 4);
  };

  const emit = (e: GameEvent): void => {
    if (advanceStory(story, e)) {
      nextBeat(story);
      storyWait = 1.2;
      sound.play('win');
      persist();
    }
    const done = advance(mission, e);
    if (!done) return;
    const got: string[] = [];
    for (const a of actors) {
      for (const [id, n] of Object.entries(done.reward.items ?? {}) as [ItemId, number][]) a.inv.items[id] += n;
      if (done.reward.weapon) grantWeapon(a.inv, done.reward.weapon);
    }
    for (const [id, n] of Object.entries(done.reward.items ?? {}) as [ItemId, number][]) got.push(t('msg.reward_items', { n, item: ITEMS[id].name }));
    if (done.reward.weapon) got.push(WEAPONS[done.reward.weapon].name);
    if (done.reward.unlock) { unlocks.push(done.reward.unlock); got.push(t('msg.reward_unlock', { what: tk(`unlock.${done.reward.unlock.split(':')[0]}`), name: done.reward.unlock.split(':')[1]! })); }
    sound.play('win');
    seats.forEach((s) => s.hud.say(t('msg.job_done', { job: done.title, got: got.join(', ') }), 5));
    persist();
  };
  /** "Start over" was chosen: nothing may write the old game back on the way out. */
  let wiped = false;
  const persist = (): void => void (wiped || storeSave({
    story: { ...story, rev: STORY_REV }, mission: mission.index, progress: mission.progress, jobs: JOBS_REV, seen: mission.seen ?? [], skip: mission.skip ?? [],
    inventories: actors.map((a) => a.inv), dests: actors.map((a) => a.dest), stars, unlocks, outfit, paint, volume: sound.volume,
  }));
  /** Downtown places count as shops for the window-shopping job: anything with a named front door, or on Main Street's blocks. */
  const isShop = (pl: { name: string; x: number; z: number }): boolean => world.doors.some((d) => d.name === pl.name) || (Math.abs(pl.x + 60) < 45 && pl.z > 22 && pl.z < 210);

  // --- The town's people, its traffic and the academy's wizards: each runs itself, given this much of the game ---
  const noises: GameCtx['noises'] = [];
  const ctx: GameCtx = {
    scene, world, index, ground: world.ground, rng: new Rng(1207), lite, fx,
    heroes: () => actors.map((a) => ({ x: a.p.body.x, y: a.p.body.y, z: a.p.body.z, vx: a.p.body.vx, vz: a.p.body.vz, r: a.p.body.r, h: a.p.body.h, riding: a.riding >= 0 })),
    npcs, spawnNpc,
    play: (sfx) => sound.play(sfx),
    // The academy's ring race pays its prize in stardust (systems/wizards.ts): not a mission event, so it stops here.
    emit: (e) => { const prize = e as unknown as { type: string; stars?: number }; if (prize.type === 'rings') { stars += prize.stars ?? 0; persist(); return; } emit(e); },
    say: (text, seconds) => seats.forEach((st, k) => { if (coop || k === 0) st.hud.say(text, seconds); }),
    noises,
    dayTime: () => dayTime,
  };
  scene.matrixWorldAutoUpdate = false;
  scene.updateMatrixWorld(true);
  // A skeleton is likewise worked out once a view, not once a pass (colour, outline, shadow and roof map all show the same pose).
  const boneStamp = { n: 0 };
  {
    const proto = THREE.Skeleton.prototype as THREE.Skeleton & { __once?: boolean }, update = proto.update;
    if (!proto.__once) {
      proto.__once = true;
      proto.update = function (this: THREE.Skeleton & { __stamp?: number }): void { if (this.__stamp === boneStamp.n) return; this.__stamp = boneStamp.n; update.call(this); };
    }
  }
  const streetLife = createLife(ctx), traffic: TrafficSystem = createTraffic(ctx);
  const cats = createCats(ctx);
  const acts = createActs(ctx);
  const systems: System[] = [streetLife, traffic, createWizards(ctx), cats, acts];
  // What a hero cannot climb (sim/climb.ts): glass, furniture and fittings indoors, and the big cats (they move).
  const GLASS = new Set<number>([C.glass, C.glassDark, 0x9cc3cf, 0x8fb1b5]);
  const noClimb = (blk: Block): boolean => !!blk.inside || GLASS.has(blk.color) || blk.tag === 'cat';
  /** How many things have blown up so far (for the browser tests). */
  let blasts = 0;
  /** A creature that has just been finished comes apart where it stood: nobody simply vanishes. */
  const burstNpc = (n: Npc): void => {
    const b = n.body;
    fx.explode(n.kind, b.x, b.y + b.h / 2, b.z, n.color, Math.max(0.5, n.scale));
    blasts++;
    noises.push({ x: b.x, y: b.y, z: b.z, loud: 30 });
    sound.play(n.kind === 'robot' ? 'clank' : n.kind === 'slug' ? 'splat' : 'pop2');
    sound.play('kill');
    emit({ type: 'defeat', kind: n.kind });
  };

  const leave = (i: number): void => {
    const a = actors[i]!;
    const vi = a.riding, v = vehicles[vi];
    if (!v) return;
    v.riders.splice(v.riders.indexOf(i), 1);
    a.riding = -1;
    const b = a.p.body, sp0 = VEHICLES[v.kind];
    // Everybody gets out on the same side (the driver's), clear of the body's box; whoever is second stands a step
    // further back along it. Out on opposite sides, the one who follows walked straight into the car to rejoin the other.
    const out = Math.max(v.body.r, (sp0.wide ?? 0) / 2 + a.p.body.r) + 0.55, sx = -Math.cos(v.yaw), sz = Math.sin(v.yaw);
    b.x = v.body.x + sx * out; b.z = v.body.z + sz * out;
    if (actors.some((o) => o !== a && o.riding < 0 && Math.hypot(o.p.body.x - b.x, o.p.body.z - b.z) < 0.9)) { b.x -= Math.sin(v.yaw) * 1.15; b.z -= Math.cos(v.yaw) * 1.15; }
    b.y = v.body.y + 0.3;
    b.vx = b.vy = b.vz = 0;
    // Out of a car door into a wall or a hedge: the nearest clear spot instead.
    if (!VEHICLES[v.kind].flies && crowded(b.x, v.body.y, b.z, 0.5)) { const at = freeSpot(b.x, b.z, v.body.y, [{ x: v.body.x, z: v.body.z }], Math.max(VEHICLES[v.kind].len ?? 0, v.body.r * 2) / 2 + 0.7); b.x = at.x; b.z = at.z; b.y = at.y + 0.05; }
    if (!v.riders.length) { park(vi); standClear(vi); }
  };
  const board = (i: number, vi: number): void => {
    const v = vehicles[vi]!;
    // Somebody half way through a portal finishes that trip first.
    if (v.riders.length >= VEHICLES[v.kind].seats || actors[i]!.transit) return;
    unpark(vi);
    v.riders.push(i);
    actors[i]!.riding = vi;
    sound.play('enter');
    emit({ type: 'ride', kind: v.kind });
    const sp = VEHICLES[v.kind];
    if (v.riders[0] !== i || !controlled(i)) return;
    if (sp.flies) {
      // Getting on is taking off: it lifts clear of the ground by itself, in a ring of dust.
      const g = world.ground(v.body.x, v.body.z);
      if (v.body.y - g < 1.5) for (let k = 0; k < 6; k++) fx.puff(v.body.x + Math.cos(k * 1.05) * 0.9, g + 0.15, v.body.z + Math.sin(k * 1.05) * 0.9, 0xd9d2c4, 0.45);
      sound.play('whoosh');
    }
    const keys = keysOf(coop ? i : 0), what = sp.flies ? 'fly' : sp.steers ? 'drive' : '';
    if (what && !hinted.has(what)) {
      hinted.add(what);
      say(i, t(what === 'fly' ? sp.noseFly ? 'ride.hint_broom' : 'ride.hint_fly' : 'ride.hint_drive', { jump: keys.jump, down: keys.down, move: keys.move, fire: keys.fire }), 7);
    }
  };
  /**
   * Keeps a body on the map it is on: inside the town's bounds, or on the island of the pocket world it is nearest to
   * (an island ends in a sheer drop into nothing; one step past it used to count as "the town" and land you at its east edge).
   * True if a pocket world's edge stopped it.
   */
  const keepIn = (b: { x: number; z: number; vx: number; vz: number }): boolean => {
    // A floor of the bunker is a sealed hall: its walls do the stopping, this only backs them up.
    const deck = bunkerAt(b.x, b.z);
    if (deck) {
      const r = floorRect(deck);
      b.x = Math.max(r.minX + 1.2, Math.min(r.maxX - 1.2, b.x)); b.z = Math.max(r.minZ + 0.3, Math.min(r.maxZ - 1.2, b.z));
      return false;
    }
    // Main world or pocket world? Since the city pushed maxX to 540 this line is at 840, only 70 m short of the nearest pocket
    // world (Candy Wasteland's edge at about 910; the bunker halls start at 1000). Revisit it if the map grows east again.
    if (b.x < world.bounds.maxX + 300) {
      const e = world.bounds;
      b.x = Math.max(e.minX + 2, Math.min(e.maxX - 2, b.x)); b.z = Math.max(e.minZ + 2, Math.min(e.maxZ - 2, b.z));
      return false;
    }
    // Out past a hall's walls (a glitch, a warp): back into the nearest hall, not across the void to a pocket world.
    let hall = BUNKER.floors[0]!, hallD = Infinity;
    for (const f of BUNKER.floors) { const r = floorRect(f), dd = Math.hypot(Math.max(r.minX - b.x, 0, b.x - r.maxX), Math.max(r.minZ - b.z, 0, b.z - r.maxZ)); if (dd < hallD) { hallD = dd; hall = f; } }
    let d = DIMENSIONS[0]!;
    for (const o of DIMENSIONS) if (Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(d.x - b.x, d.z - b.z)) d = o;
    if (hallD < Math.hypot(d.x - b.x, d.z - b.z) - d.half) {
      const r = floorRect(hall);
      b.x = Math.max(r.minX + 1.2, Math.min(r.maxX - 1.2, b.x)); b.z = Math.max(r.minZ + 0.3, Math.min(r.maxZ - 1.2, b.z));
      b.vx = b.vz = 0;
      return false;
    }
    const lim = d.half - 1.5, x = Math.max(d.x - lim, Math.min(d.x + lim, b.x)), z = Math.max(d.z - lim, Math.min(d.z + lim, b.z));
    if (x === b.x && z === b.z) return false;
    if (x !== b.x) b.vx = 0;
    if (z !== b.z) b.vz = 0;
    b.x = x; b.z = z;
    return true;
  };
  /** Says, now and then, why a pocket world's edge will not let you past. */
  const edgeSaid = [-99, -99];
  const edge = (i: number): void => {
    if (!controlled(i) || time - edgeSaid[i]! < 8) return;
    edgeSaid[i] = time;
    say(i, t('msg.world_edge'), 4);
  };
  // --- The lift to the bunker -------------------------------------------------------------------------------------
  /** Puts hero i in the cabin at a stop, facing out of its door; playing alone, the companion steps out just ahead. */
  const arriveLift = (i: number, level: number): void => {
    const st = stops[level]!;
    const put = (k: number, x: number, z: number): void => {
      const o = actors[k]!, ob = o.p.body;
      if (o.riding >= 0) leave(k);
      o.transit = null;
      ob.x = x; ob.y = st.y + 0.05; ob.z = z; ob.vx = ob.vy = ob.vz = 0;
      o.p.facing = st.yaw;
    };
    // Two players who ride together stand side by side in the cabin, not in one another.
    const mate = coop ? actors[1 - i]!.p.body : null, shared = !!mate && Math.hypot(mate.x - st.x, mate.z - st.z) < 1.2 && Math.abs(mate.y - st.y) < 1.5;
    const side = shared || (coop && actors[1 - i]!.lift?.phase === 'ride' && actors[1 - i]!.lift!.sel === level) ? (i ? 0.62 : -0.62) : 0;
    put(i, st.x + Math.cos(st.yaw) * side, st.z - Math.sin(st.yaw) * side);
    if (controlled(i)) seatOf(i).cam.yaw = st.yaw;
    if (!coop) { const e = liftExit(st, st.front - 0.2, 0.3), at = freeSpot(e.x, e.z, st.y); put(1 - i, at.x, at.z); actors[1 - i]!.lift = null; }
    sound.play('thud');
    if (controlled(i)) say(i, level ? `${st.label} · ${st.name}` : t('lift.garage'), 3.5);
  };
  /** One step for a hero whose controls belong to the lift: the floor picker, then the ride. */
  const runLift = (i: number, c: Controls, seat: Seat): void => {
    const a = actors[i]!, s = a.lift!, b = a.p.body;
    // The ride belongs to whoever is being played: swapped away from (Tab), it is off.
    if (!controlled(i)) { a.lift = null; return; }
    if (s.phase === 'pick') {
      const was = s.sel;
      const res = steerLift(s, DT, { lookX: c.lookX, lookY: c.lookY, stickX: c.stickX, stickY: c.stickY, moveX: c.moveX, moveY: c.moveY, nudge: c.wheelStep || (c.nextWeapon ? 1 : c.prevWeapon ? -1 : 0), confirm: c.interact, cancel: c.down });
      if (s.sel !== was) sound.play('ui');
      if (res === 'close' || !controlled(i) || !liftAt(stops, b.x, b.y, b.z)) a.lift = null;
      else if (res === 'go') sound.play('door');
      return;
    }
    const res = stepRide(s, DT), view = rideView(s);
    if (view.moving && controlled(i)) seat.cam.shake = Math.max(seat.cam.shake, 0.14);
    if (res.tick && controlled(i)) sound.play('ui');
    if (res.arrive) { arriveLift(i, s.sel); sound.play('door'); }
    if (res.done) a.lift = null;
  };
  const respawn = (i: number, why: string): void => {
    const a = actors[i]!;
    if (a.riding >= 0) leave(i);
    a.transit = null;
    a.p.climb = null; a.p.climbPush = 0; // dying mid-haul does not finish the haul after waking up in the lab
    a.lift = null; // a ride in the lift ends here too: nobody is carried off to a floor after waking up in the lab
    a.p.body.x = SPAWN.x + i * 1.5; a.p.body.y = SPAWN.y + 0.2; a.p.body.z = SPAWN.z;
    a.p.body.vx = a.p.body.vy = a.p.body.vz = 0;
    a.p.health = 100;
    a.effects.length = 0;
    say(i, why);
  };

  /**
   * Puts a seat's camera on a hero: over the right shoulder, on foot and on a ride.
   * The same call aims a shot (dt = 0) and draws a frame, so what the crosshair covers is what gets hit.
   */
  const frameCam = (seat: Seat, ai: number, dt: number): void => {
    const a = actors[ai]!, b = a.p.body, v = vehicles[a.riding];
    // First person: the lens is at the hero's eyes, on foot or in the saddle (sitting, the eyes are lower down the body).
    if (seat.cam.firstPerson) { seat.cam.updateEye(b.x, b.y + b.h * (v ? 0.62 : 0.9), b.z, dt); return; }
    // On a ride the view sits up and to the right of the riders, as it does on foot: the crosshair is on the road ahead, not on a head.
    if (v) { const sp = VEHICLES[v.kind]; seat.cam.update(v.body.x, v.body.y + sp.seatY + 0.9, v.body.z, dt, index, world.ground, sp.camDist, sp.camShoulder ?? 0.9, sp.camLift ?? 0.6); return; }
    // A taller hero gets a little more room; a shrunk or bulked one keeps the same picture at their size.
    const s = Math.max(0.6, Math.min(2.4, a.mod.stats.scale));
    // On a wall the view pulls back and up a little, to see the hero against it and the way up.
    const cl = a.p.climb ? 1 : 0;
    seat.cam.update(b.x, b.y + b.h, b.z, dt, index, world.ground, (3.6 + 1.1 * BODY_SIZE[a.p.id].h) * s * (1 + 0.35 * cl), 0.55 * s, (0.25 + 0.9 * cl) * s);
  };

  const aimDir = new THREE.Vector3();
  let volleys = 0;
  const shoot = (i: number, end: 'a' | 'b'): void => {
    const a = actors[i]!;
    if (!tryFire(a.inv)) return;
    const id = a.inv.weapon, spec = WEAPONS[id];
    const b = a.p.body, seat = seatOf(i);
    // Aim from where the camera is now, not where the last drawn frame left it.
    frameCam(seat, i, 0);
    const eye = seat.cam.pivot;
    seat.cam.aim(aimDir);
    // What the crosshair covers: the nearest surface along the middle of the screen, or a creature standing in front of it.
    const wall = raycast(eye.x, eye.y, eye.z, aimDir.x, aimDir.y, aimDir.z, AIM_RANGE, index, world.ground);
    let far = wall ? wall.dist : AIM_RANGE;
    if (id !== 'portal') {
      for (const n of npcs) {
        if (n.dead) continue;
        const cx = n.body.x - eye.x, cy = n.body.y + n.body.h / 2 - eye.y, cz = n.body.z - eye.z;
        const t = cx * aimDir.x + cy * aimDir.y + cz * aimDir.z;
        if (t <= 0.2 || t >= far) continue;
        const rad = Math.max(n.body.r, n.body.h / 2) + 0.25;
        if (Math.hypot(cx - aimDir.x * t, cy - aimDir.y * t, cz - aimDir.z * t) < rad) far = t;
      }
    }
    const tx = eye.x + aimDir.x * far, ty = eye.y + aimDir.y * far, tz = eye.z + aimDir.z * far;
    // The shot leaves from the gun hand, on the right: a point inside the body's own space, so it never starts behind a wall
    // however close the hero stands to one, and flies to the spot under the crosshair.
    const side = Math.min(b.r * 0.85, 0.3);
    let sx = b.x - Math.cos(seat.cam.yaw) * side, sy = b.y + b.h * (a.p.id === 'pip' ? 0.58 : 0.72), sz = b.z + Math.sin(seat.cam.yaw) * side;
    let dx = tx - sx, dy = ty - sy, dz = tz - sz, len = Math.hypot(dx, dy, dz);
    // Something low stands between hand and target that the eye sees over (a counter, a fence): fire along the line of sight instead.
    if (len < 0.3 || raycast(sx, sy, sz, dx / len, dy / len, dz / len, len - 0.3, index)) {
      sx = eye.x; sy = eye.y; sz = eye.z;
      dx = aimDir.x * far; dy = aimDir.y * far; dz = aimDir.z * far; len = far;
    }
    const dir = launchDirection(dx, dy, dz, spec.speed, spec.gravity);
    const color = id === 'portal' ? PORTAL_COLORS[i]! : spec.color;
    for (const shot of volley(id, i, end, sx, sy, sz, dir.x, dir.y, dir.z, a.mod.damage, volleys++)) {
      // A dialled door opens right in front of whoever asked for it, never at the far end of the street.
      if (id === 'portal' && opensBothEnds(a.dest)) shot.life = Math.min(shot.life, DOOR_REACH / spec.speed);
      shots.push(shot);
      if (id === 'wrench') continue; // a swing has nothing in the air
      const mesh = buildShot(id, color);
      mesh.position.set(shot.x, shot.y, shot.z);
      mesh.lookAt(shot.x + shot.vx, shot.y + shot.vy, shot.z + shot.vz);
      scene.add(mesh);
      shotMeshes.set(shot, mesh);
    }
    a.p.facing = Math.atan2(dx, dz);
    a.aimT = id === 'wrench' ? 0 : 0.9; a.recoil = 1; a.aimPitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    // The flash sits at the muzzle, a forearm ahead of the hand, but never past what is being shot at.
    const reach = Math.max(0, Math.min(0.6, len - 0.15));
    if (id === 'wrench') a.swing = 0.001; else fx.muzzle(sx + dir.x * reach, sy + dir.y * reach, sz + dir.z * reach, dir.x, dir.y, dir.z, color, id);
    if (id === 'rocket') seat.cam.shake = Math.max(seat.cam.shake, 0.35);
    // Everyone in earshot hears a gun go off; a swung wrench and the portal gun's cough carry less far.
    noises.push({ x: sx, y: sy, z: sz, loud: id === 'wrench' ? 4 : id === 'portal' ? 9 : id === 'rocket' ? 24 : 16 });
    sound.play(id === 'portal' ? 'portal' : id === 'goo' ? 'goo' : id === 'freeze' ? 'freeze' : id === 'shrinkray' ? 'shrink' : id === 'wrench' ? 'whoosh' : id === 'rocket' ? 'pop' : 'zap');
  };
  /** One pull of the trigger, or of the second-end button. A linked pair opens one end per pull; a dialled gun opens both at once. */
  const pull = (i: number, second: boolean): void => {
    const a = actors[i]!;
    const paired = a.inv.weapon === 'portal' && !opensBothEnds(a.dest);
    if (second) { if (paired) { shoot(i, 'b'); a.nextEnd = 'a'; } return; }
    const end = paired ? a.nextEnd : 'a';
    const before = a.inv.cooldown;
    shoot(i, end);
    if (paired && a.inv.cooldown > before) a.nextEnd = end === 'a' ? 'b' : 'a';
  };
  /** Sets where a player's gun leads and puts the gun in their hand. */
  const pickDest = (i: number, id: string): void => {
    const a = actors[i]!, d = findDestination(dests, id);
    a.dest = d.id;
    selectWeapon(a.inv, 'portal');
    a.nextEnd = 'a';
    sound.play('swap');
    say(i, d.kind === 'pair' ? t('dial.pair') : t('dial.dest', { dest: d.name }), 4);
  };
  /** Starts the pull into a portal; `arrive` moves the body and returns the heading it leaves on. */
  const enter = (i: number, px: number, py: number, pz: number, color: number, via: Transit['via'], arrive: Transit['arrive']): void => {
    const a = actors[i]!, b = a.p.body;
    a.transit = { t: 0, sx: b.x, sy: b.y, sz: b.z, px, py: py - b.h / 2, pz, color, out: false, via, arrive };
    a.portalCd = TRANSIT_IN + PORTAL_COOLDOWN;
    b.vx = b.vy = b.vz = 0;
    if (controlled(i)) sound.play('warp');
  };

  /**
   * Leaves a portal's far end on `heading`, unless that would land the traveller in or beyond something solid: then the
   * way they came, then either side, and failing all four they simply stand in the doorway.
   */
  const comeOut = (to: Portal, b: Actor['p']['body'], heading: number, speed: number): number => {
    const standing = to.nx === 0 && to.nz === 0;
    for (const h of standing ? [heading, heading + Math.PI, heading + Math.PI / 2, heading - Math.PI / 2] : [heading]) {
      const yaw = exitPortal(to, b, h, speed).yaw;
      const dx = b.x - to.x, dz = b.z - to.z, len = Math.hypot(dx, dz) || 1;
      if (!crowded(b.x, b.y - 0.4, b.z, b.r) && !raycast(to.x, to.y, to.z, dx / len, 0, dz / len, len + b.r, index)) return yaw;
    }
    if (!standing) return Math.atan2(to.nx, to.nz);
    b.x = to.x; b.z = to.z; b.vx = b.vz = 0;
    return heading;
  };

  let lastRead = performance.now();
  let joinUntil = 0;
  const readSeats = (): void => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastRead) / 1000);
    lastRead = now;
    const change = pads.poll(now);
    if (change.added.length || change.removed.length) padsChanged(change.added, change.removed);
    if (change.unsupported.length && shell.started) seats[0]!.hud.say(t('pad.unsupported', { pad: change.unsupported[0]! }), 8);
    const kb = keyboard.read(dt);
    const mine = assign.pads[0] >= 0 ? pads.read(assign.pads[0], dt, now) : null;
    // Prompts follow whichever device player one touched last.
    if (mine && anyInput(mine)) seats[0]!.pad = true; else if (anyInput(kb)) seats[0]!.pad = false;
    seats[0]!.c = mine ? merge(kb, mine) : kb;
    seats[1]!.c = !coop ? null : assign.pads[1] >= 0 ? pads.read(assign.pads[1], dt, now) : keyboard.readP2(dt);
    if (keyboard.take('Digit2') && shell.started) setCoop(!coop);
    // Solo with a spare controller: Start on it asks to join, a second press within a few seconds does.
    if (!coop && shell.started && !paused) {
      for (let s = 1; s < pads.names.length; s++) {
        if (!pads.pressed(s, PAD.START)) continue;
        // Whoever pressed it keeps that pad as player two.
        if (now < joinUntil) { p2Pad = pads.ids[s]!; setCoop(true); joinUntil = 0; break; }
        joinUntil = now + 6000;
        seats[0]!.hud.say(t('pad.press_again'), 6);
      }
    }
    // Esc usually reaches us as the browser letting go of the mouse (which pauses); where it arrives as a key, treat it the same, once.
    if (keyboard.take('Escape') && shell.started && performance.now() - pausedAt > 300) setPaused(!paused);
    keyboard.endFrame();
  };

  // --- One simulation step ----------------------------------------------
  /** Where the hero you are not playing stands: beside the one you are, on the side away from the camera's shoulder, so he never blocks the view. Undefined where a wall is in the way. */
  function heelSpot(): { x: number; z: number } | undefined {
    const lead = actors[active]!.p.body, f = seatOf(active).cam.forward();
    const sx = f.z * 1.7 - f.x * 0.2, sz = -f.x * 1.7 - f.z * 0.2, len = Math.hypot(sx, sz);
    if (raycast(lead.x, lead.y + 0.6, lead.z, sx / len, 0, sz / len, len + 0.5, index)) return undefined;
    return { x: lead.x + sx, z: lead.z + sz };
  }

  const step = (): void => {
    if (!seats[0]!.c) readSeats();
    // On the title screen nothing is live yet: a stray P (or Start on a pad) must not leave the game paused under it.
    if (!shell.started) { endStep(); return; }
    if (seats.some((s) => s.c?.pause)) setPaused(!paused);
    if (seats.some((s) => s.c?.map)) minimap.toggle();
    if (paused) { endStep(); return; }
    for (const s of seats) if (s.c?.view) { s.cam.firstPerson = !s.cam.firstPerson; s.cam.snap(); }
    time += DT;
    dayTime = (dayTime + DT / DAY_LENGTH) % 1;

    // (Not half way between floors: the doors are shut and the other hero is in the cabin too.)
    if (!coop && seats[0]!.c!.swap && actors[active]!.lift?.phase !== 'ride') {
      active = 1 - active;
      const a = actors[active]!;
      const v = vehicles[a.riding];
      if (v && v.riders[0] !== active) v.riders.reverse(); // whoever you play takes the wheel
      actors[1 - active]!.wheel = null;
      sound.play('swap');
      say(active, t('msg.now_playing', { name: NAMES[a.p.id] }));
      emit({ type: 'swap' });
    }

    let worldSpeed = 1;
    const drives: (Drive | null)[] = vehicles.map(() => null);
    actors.forEach((a, i) => {
      const seat = seatOf(i);
      const held = controlled(i) ? seat.c ?? emptyControls() : emptyControls();
      // In the lift the controls go to the floor picker (and nowhere during the ride): the hero stands still meanwhile.
      if (a.lift) runLift(i, held, seat);
      const c = a.lift ? emptyControls() : held;
      if (a.lift?.phase === 'pick' && !coop) worldSpeed = Math.min(worldSpeed, 0.2);
      const open = c.wheel ? 'weapon' : c.destWheel ? 'portal' : null;
      if (controlled(i) && !open) seat.cam.look(c.lookX, c.lookY);
      const f = seat.cam.forward();
      const mine: Intent = { mx: f.x * c.moveY - f.z * c.moveX, mz: f.z * c.moveY + f.x * c.moveX, jump: c.jump, sprint: c.sprint };
      const b = a.p.body;

      // Timers and what the snacks are doing to you.
      for (const id of tickEffects(a.effects, DT)) say(i, t('msg.wore_off', { item: ITEMS[id].name }));
      tickInventory(a.inv, DT);
      a.portalCd = Math.max(0, a.portalCd - DT);
      a.aimT = Math.max(0, a.aimT - DT);
      a.aim += ((a.aimT > 0 ? 1 : 0) - a.aim) * Math.min(1, DT * (a.aimT > 0 ? 22 : 7));
      a.recoil = Math.max(0, a.recoil - DT * 5);
      if (a.swing > 0) a.swing = a.swing + DT * 4 >= 1 ? 0 : a.swing + DT * 4;
      a.p.health = Math.min(100, a.p.health + 1.5 * DT);
      a.mod = modify(BASE_STATS[a.p.id], a.effects);
      const dim = dimensionAt(b.x, b.z);
      if (dim) a.mod.stats.gravity *= dim.gravity;
      worldSpeed = Math.min(worldSpeed, a.mod.worldSpeed);

      if (controlled(i)) {
        if (c.nextItem) nextItem(a.inv);
        if (c.nextWeapon || c.prevWeapon) { nextWeapon(a.inv, c.prevWeapon ? -1 : 1); say(i, WEAPONS[a.inv.weapon].name); }
        if (c.nextDest) pickDest(i, nextDestination(dests, a.dest).id);
        // The wheels (weapons, portal destinations): hold to open (the world slows), point to choose, let go to take it.
        if (open) {
          const w = a.wheel?.kind === open ? a.wheel : (a.wheel = open === 'weapon' ? openWheel(open, WEAPON_IDS.length, WEAPON_IDS.indexOf(a.inv.weapon)) : openWheel(open, dests.length, destinationIndex(dests, a.dest)));
          steerWheel(w, DT, c.lookX, c.lookY, c.stickX, c.stickY, c.wheelStep);
          if (!coop) worldSpeed = Math.min(worldSpeed, 0.2);
        } else if (a.wheel) {
          const w = a.wheel;
          a.wheel = null;
          if (w.kind === 'portal') pickDest(i, dests[w.sel]!.id);
          else if (w.sel !== w.from) say(i, selectWeapon(a.inv, WEAPON_IDS[w.sel]!) ? WEAPONS[a.inv.weapon].name : t('msg.not_found'));
        }
        if (c.useItem) {
          const id = takeItem(a.inv);
          if (id) { addEffect(a.effects, id); sound.play('gulp'); say(i, t('msg.item_used', { item: ITEMS[id].name, blurb: ITEMS[id].blurb })); emit({ type: 'item', id }); } else say(i, t('msg.none_left', { item: ITEMS[a.inv.item].name }));
        }
        if (c.interact) {
          // Standing in a lift cabin, E calls up the floor picker; anywhere else it is for rides.
          const stop = a.riding < 0 && !a.transit ? liftAt(stops, b.x, b.y, b.z) : null;
          if (stop) { a.lift = openLift(stop.level, stops.length); a.wheel = null; sound.play('ui'); }
          else if (a.riding >= 0) {
            const v = vehicles[a.riding]!;
            leave(i);
            if (!coop) for (const r of [...v.riders]) leave(r);
          } else {
            const vi = nearestVehicle(vehicles, b.x, b.y, b.z);
            if (vi >= 0) board(i, vi); else takeCar(i);
          }
        }
        if (a.riding < 0 && !a.transit && !a.wheel) {
          const fresh = !a.fireHeld || !!WEAPONS[a.inv.weapon].auto;
          if (c.fire && fresh) pull(i, false); else if (c.altFire && !a.fireHeld) pull(i, true);
        }
        a.fireHeld = c.fire || c.altFire;
      } else {
        // The companion hops in with you and hops out when you do.
        const lead = actors[active]!;
        if (lead.riding >= 0 && a.riding < 0 && Math.hypot(lead.p.body.x - b.x, lead.p.body.z - b.z) < 16) board(i, lead.riding);
        else if (lead.riding < 0 && a.riding >= 0) leave(i);
      }

      if (a.riding >= 0) {
        const v = vehicles[a.riding]!;
        a.p.climb = null;
        if (v.riders[0] === i && controlled(i)) drives[a.riding] = { mx: mine.mx, mz: mine.mz, throttle: c.moveY, steer: c.moveX, up: c.up, down: c.down, jump: c.jump, boost: c.sprint, lift: VEHICLES[v.kind].noseFly ? lookLift(c.moveY, seat.cam.pitch - 0.24) : 0 };
        if (v.riders[0] === i && controlled(i) && v.kind === 'saucer') beaming[a.riding] = c.fire;
        if (v.riders[0] === i && controlled(i) && VEHICLES[v.kind].steers) {
          if (c.fire && !hornHeld[i]) honk(v);
          hornHeld[i] = c.fire;
          // Hands off the mouse, the view swings round behind the car, as a chase camera does.
          lookIdle[i] = Math.abs(c.lookX) + Math.abs(c.lookY) > 1e-4 ? 0 : lookIdle[i]! + DT;
          if (lookIdle[i]! > 1 && v.speed > 2) { let d = v.yaw - seat.cam.yaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; seat.cam.yaw += d * Math.min(1, 2.2 * DT); }
        }
        return;
      }
      if (a.transit && !a.transit.out) {
        // Sucked in: slide to the middle of the hole, then come out of the other side.
        const tr = a.transit;
        tr.t += DT;
        const k = Math.min(1, tr.t / TRANSIT_IN), e = k * k;
        b.x = tr.sx + (tr.px - tr.sx) * e; b.y = tr.sy + (tr.py - tr.sy) * e; b.z = tr.sz + (tr.pz - tr.sz) * e;
        b.vx = b.vy = b.vz = 0;
        if (k >= 1) {
          const from = dimensionAt(tr.px, tr.pz)?.name ?? '';
          const yaw = tr.arrive();
          tr.out = true; tr.t = 0;
          if (yaw !== null) { a.p.facing = yaw; if (controlled(i)) seat.cam.yaw = yaw; }
          fx.portal(b.x, b.y + b.h / 2, b.z, tr.color);
          if (controlled(i)) {
            seat.hud.flash(tr.color);
            sound.play('pop');
            emit({ type: 'portal', via: tr.via });
            // Hopping about one world on a pair of their own, again: time to say that there are others.
            if (hintOnArrive(a.hints, tr.via === 'pair', from, dimensionAt(b.x, b.z)?.name ?? '')) say(i, worldHint(i), 5);
          }
        }
        return;
      }
      if (a.transit) { a.transit.t += DT; if (a.transit.t >= TRANSIT_OUT) a.transit = null; }
      if (a.p.climb && (a.transit || a.lift)) a.p.climb = null;
      if (a.p.climb) {
        // On a wall (sim/climb.ts): W/S up and down, A/D along it, Space kicks off backwards, C lets go. A hero who is
        // not being steered (the companion, after a swap) lets go.
        const cl = a.p.climb, on = controlled(i), pressed = c.jump && !a.p.jumpHeld;
        a.p.jumpHeld = c.jump;
        const r = stepClimb(b, cl, { up: on ? c.moveY : 0, side: on ? c.moveX : 0, jump: on && pressed, drop: !on || c.down }, DT, index, world.ground, noClimb);
        a.p.facing = climbFacing(cl);
        if (r !== 'climbing' && r !== 'mantling') {
          a.p.climb = null;
          a.p.airTime = 1; // no ground jump straight off the wall's foot
          if (r === 'jumped') { a.p.facing += Math.PI; sound.play('jump'); }
          if (r === 'mantled') sound.play('land');
        }
        a.wasGrounded = b.grounded; a.blocked = false;
        return;
      }
      const intent = controlled(i) ? mine : followIntent(a.p, actors[active]!.p, a.blocked, heelSpot());
      const res = stepPlayer(a.p, intent, a.mod.stats, DT, index, world.ground);
      a.blocked = res.hitWall;
      // Pushing on into a wall too tall to step over, the hands take hold of it after a moment.
      const grab = controlled(i) && !a.mod.stats.smash ? findGrab(b, intent.mx, intent.mz, index, noClimb) : null;
      a.p.climbPush = grab ? a.p.climbPush + DT : 0;
      if (grab && a.p.climbPush >= GRAB_AFTER) { a.p.climb = grab; a.p.climbPush = 0; takeHold(b, grab); a.p.facing = climbFacing(grab); }
      // Nobody is walked through: a body in the way stops a hero, and gives a little if it can.
      separate(b, npcs, index);
      if (a.mod.stats.smash) {
        for (const blk of res.touched) {
          if (!blk.breakable || !index.has(blk)) continue;
          removeBlock(blk);
          fx.explode('prop', blk.x, blk.y, blk.z, blk.color, Math.max(0.5, Math.min(2, Math.max(blk.w, blk.h, blk.d) / 1.2)));
          blasts++;
          sound.play('smash');
          emit({ type: 'smash' });
        }
      }
      if (controlled(i)) {
        if (c.jump && !a.wasGrounded && b.vy > 5 && a.p.airTime < 0.05) sound.play('jump');
        if (b.grounded && !a.wasGrounded) { sound.play('land'); if (a.p.airTime > 0.35) fx.puff(b.x, b.y + 0.1, b.z, 0xd9d2c4, 0.5); }
      }
      a.wasGrounded = b.grounded;
      if (!controlled(i)) {
        // A follower that got left far behind catches up off-screen.
        const lead = actors[active]!.p.body;
        const gap = Math.hypot(lead.x - b.x, lead.z - b.z), drop = Math.abs(lead.y - b.y);
        if (gap > 30 || drop > 14) { const h = heelSpot() ?? { x: lead.x - f.x * 2, z: lead.z - f.z * 2 }; b.x = h.x; b.z = h.z; b.y = lead.y + 0.5; b.vy = 0; a.lag = 0; }
        // It walks straight at its leader and knows no way round: kept away for a few seconds by a wall, a flight of
        // stairs or a floor in between, it turns up beside them instead (out of the picture where it can).
        a.lag = lead.grounded && (gap > 5.5 || drop > 1.5) ? a.lag + DT : gap < 3.5 && drop < 1 ? 0 : a.lag;
        if (a.lag > 2.6) {
          a.lag = 0;
          let best: { x: number; z: number } | null = null, bestScore = -Infinity;
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2, r = k % 2 ? 1.9 : 1.3, dx = Math.sin(ang), dz = Math.cos(ang), px = lead.x + dx * r, pz = lead.z + dz * r;
            if (Math.abs(floorAt(px, pz, lead.y) - lead.y) > 0.4 || crowded(px, lead.y, pz, b.r + 0.08) || raycast(lead.x, lead.y + 0.9, lead.z, dx, 0, dz, r + 0.3, index)) continue;
            // Behind the lens is best, off to the side next.
            const score = -(dx * f.x + dz * f.z) + (k % 2 ? 0 : 0.2);
            if (score > bestScore) { bestScore = score; best = { x: px, z: pz }; }
          }
          if (best) { fx.puff(b.x, b.y + b.h / 2, b.z, 0xd9d2c4, 0.6); b.x = best.x; b.z = best.z; b.y = lead.y + 0.05; b.vx = b.vy = b.vz = 0; }
        }
      }
    });

    // Rides: driven ones follow their driver, the rest coast to a stop.
    // (Twice a second the traffic is told which of them stand empty in the road, so it stops for them and goes round.)
    if (stepNo++ % 30 === 0) traffic.setBlockers(vehicles.filter((v) => !v.riders.length && !VEHICLES[v.kind].flies && !inLimbo(v) && onRoad(v.body.x, v.body.z, 1)).map((v) => ({ x: v.body.x, z: v.body.z, yaw: v.yaw, len: VEHICLES[v.kind].len ?? v.body.r * 2, wide: VEHICLES[v.kind].wide ?? v.body.r * 2 })));
    vehicles.forEach((v, vi) => {
      const far = actors.every((a) => Math.hypot(a.p.body.x - v.body.x, a.p.body.z - v.body.z) > 150);
      if (far && !v.riders.length) return;
      if (!v.riders.length) {
        // Parked: it only needs a step while it is still rolling, or settling out of the air.
        const vb = v.body;
        beaming[vi] = false;
        // Nobody stays inside a parked ride's box, however they got there (jumped at it, were put there, it rolled over them).
        if (!far) standClear(vi, 0.12);
        if (vb.grounded && Math.abs(vb.vx) + Math.abs(vb.vz) < 0.02 && Math.abs(v.speed) < 0.02) return;
        unpark(vi);
        stepVehicle(v, null, DT, index, world.ground);
        park(vi);
        return;
      }
      sweepProps(v);
      stepVehicle(v, drives[vi]!, DT, index, world.ground);
      if (keepIn(v.body)) edge(v.riders[0]!);
      rideFx(v, vi);
      if (!v.riders.length) return; // it blew up under them
      vehicleCd[vi] = Math.max(0, vehicleCd[vi]! - DT);
      v.riders.forEach((r, seatNo) => {
        const b = actors[r]!.p.body;
        // Side by side in a car or a saucer; one behind the other astride a glorp or a broom.
        const tandem = v.kind === 'glorp' || v.kind === 'broom' || v.kind === 'kitty';
        const side = VEHICLES[v.kind].seats > 1 && !tandem ? (seatNo === 0 ? -0.45 : 0.45) : 0;
        const back = v.kind === 'glorp' || v.kind === 'kitty' ? (seatNo === 0 ? 0.2 : -0.6) : v.kind === 'broom' ? (seatNo === 0 ? 0.28 : -0.42) : v.kind === 'car' ? 0.1 : 0;
        b.x = v.body.x + Math.cos(v.yaw) * -side + Math.sin(v.yaw) * back;
        b.z = v.body.z + Math.sin(v.yaw) * side + Math.cos(v.yaw) * back;
        b.y = v.body.y + VEHICLES[v.kind].seatY + (VEHICLES[v.kind].flies ? Math.sin(v.pitch) * back : 0);
        b.vx = v.body.vx; b.vz = v.body.vz; b.vy = 0; b.grounded = true;
        actors[r]!.p.facing = v.yaw;
      });
      if (v.kind === 'saucer' && v.riders.length) emit({ type: 'altitude', metres: v.body.y - world.ground(v.body.x, v.body.z) });
      if (!beaming[vi] || !v.riders.length) beaming[vi] = false;
    });

    // Portals: both guns' pairs and every gate work for everyone on foot; pairs also swallow whatever is being driven.
    actors.forEach((a, i) => {
      if (a.riding >= 0 || a.portalCd > 0 || a.transit || a.lift?.phase === 'ride') return;
      const b = a.p.body;
      for (const o of actors) {
        const e = findEntry(o.pair, b);
        if (!e) continue;
        const speed = Math.hypot(b.vx, b.vz), dialled = o.linked !== PAIR_ID;
        // A dialled far end turns you to face the place you asked for; any other exit keeps your heading.
        const heading = dialled && e.to === o.pair.b ? o.exitYaw : a.p.facing;
        enter(i, e.from.x, e.from.y, e.from.z, o.pairColor, dialled ? 'dial' : 'pair', () => comeOut(e.to, b, heading, speed));
        return;
      }
      for (const g of gates) {
        if (Math.hypot(b.x - g.x, b.z - g.z) > 1.1 || b.y > g.y + 1.2 || b.y + b.h < g.y - 1.4) continue;
        enter(i, g.x, g.y, g.z, g.color, 'gate', () => g.arrive(i));
        return;
      }
    });
    vehicles.forEach((v, vi) => {
      if (!v.riders.length || vehicleCd[vi]! > 0) return;
      for (const o of actors) {
        const out = tryTeleport(o.pair, v.body, v.yaw);
        if (!out) continue;
        v.yaw = out.yaw;
        vehicleCd[vi] = PORTAL_COOLDOWN;
        seatOf(v.riders[0]!).cam.yaw = out.yaw;
        sound.play('warp');
        emit({ type: 'portal', via: o.linked === PAIR_ID ? 'pair' : 'dial' });
        break;
      }
    });

    // Creatures near anyone get simulated; the slow-motion snack slows them, not you.
    const targets = actors.map((a) => ({ x: a.p.body.x, y: a.p.body.y, z: a.p.body.z }));
    npcs.forEach((n) => {
      if (targets.every((t) => Math.hypot(t.x - n.body.x, t.z - n.body.z) > (n.driven ? 420 : 150))) return;
      // The saucer's beam hoists whoever stands under it.
      n.lifted = false;
      vehicles.forEach((v, vi) => {
        if (!beaming[vi] || n.dead) return;
        if (Math.hypot(v.body.x - n.body.x, v.body.z - n.body.z) < 2.6 && n.body.y < v.body.y) {
          n.lifted = true;
          if (n.body.y > v.body.y - 1.4) {
            if (hurtNpc(n, 999)) burstNpc(n);
          }
        }
      });
      const hit = stepNpc(n, DT * worldSpeed, index, world.ground, rng, targets);
      if (hit && actors[hit.hit]!.lift?.phase !== 'ride') { // behind the lift's shut doors nobody is bitten
        const a = actors[hit.hit]!;
        a.p.health -= hit.damage * (has(a.effects, 'bulk') ? 0.4 : 1);
        seatOf(hit.hit).hud.flashHurt();
        if (controlled(hit.hit)) seatOf(hit.hit).cam.shake = Math.max(seatOf(hit.hit).cam.shake, 0.45);
        sound.play('hurt');
        if (a.p.health <= 0) respawn(hit.hit, t('msg.patched_up'));
      }
    });

    for (const ev of stepShots(shots, DT, index, world.ground, npcs)) {
      const mesh = shotMeshes.get(ev.shot);
      if (mesh) { scene.remove(mesh); shotMeshes.delete(ev.shot); }
      const owner = ev.shot.owner, a = actors[owner]!;
      const col = ev.shot.kind === 'portal' ? PORTAL_COLORS[owner]! : WEAPONS[ev.shot.kind].color;
      if (ev.shot.kind === 'portal' && (ev.type === 'surface' || (ev.type === 'gone' && opensBothEnds(a.dest)))) {
        const d = findDestination(dests, a.dest), both = opensBothEnds(d.id);
        // Where the door goes: on the surface that was hit; a shot that ran out of reach stands it on the floor below where it stopped.
        let hit = ev.type === 'surface' ? { x: ev.x, y: ev.y, z: ev.z, nx: ev.nx, ny: ev.ny, nz: ev.nz } : null;
        if (!hit) {
          const sh = ev.shot, down = raycast(sh.x, sh.y, sh.z, 0, -1, 0, 80, index, world.ground);
          hit = { x: sh.x, y: down ? sh.y - down.dist : world.ground(sh.x, sh.z), z: sh.z, nx: 0, ny: 1, nz: 0 };
        }
        if (hit.ny > 0.7) {
          // On a floor the door needs elbow room: shuffled clear of any wall or counter, a traveller cannot be thrown into one.
          const clear = freeSpot(hit.x, hit.z, hit.y);
          if (Math.hypot(clear.x - hit.x, clear.z - hit.z) < 3 && Math.abs(clear.y - hit.y) < 0.6) { hit.x = clear.x; hit.y = clear.y; hit.z = clear.z; }
        }
        // Ends made under another setting do not belong to this pair: a fresh setting starts a fresh pair.
        if (a.linked !== d.id) { closePortals(owner); a.linked = d.id; }
        a.pairColor = both ? d.color : PORTAL_COLORS[owner]!;
        const yaw = a.p.facing + Math.PI;
        // Find the floor under a wall hit, so the hole opens where feet can reach it.
        const wx = hit.x + hit.nx * 0.45, wz = hit.z + hit.nz * 0.45;
        const drop = raycast(wx, hit.y, wz, 0, -1, 0, 6, index, world.ground);
        const end = both ? 'a' : ev.shot.end;
        showPortal(owner, end, place(a.pair, end, hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, drop ? hit.y - drop.dist : undefined), yaw, a.pairColor);
        const there = farEnd(d, owner, actors.length);
        if (there) {
          // One shot is the whole trip: the far end opens at the destination at the same moment.
          const spot = freeSpot(there.x, there.z, there.y);
          a.exitYaw = there.yaw;
          showPortal(owner, 'b', place(a.pair, 'b', spot.x, spot.y, spot.z, 0, 1, 0), there.yaw, a.pairColor);
          say(owner, t('portal.door_open', { dest: d.name }), 4);
        } else if (!(end === 'a' ? a.pair.b : a.pair.a)) {
          say(owner, t('portal.one_end') + (hintOnFire(a.hints, d.id) ? ` ${worldHint(owner)}.` : ''), 6);
        }
        fx.portal(hit.x, hit.y, hit.z, a.pairColor);
        if (there) { const o = a.pair.b; if (o) fx.portal(o.x, o.y, o.z, a.pairColor); }
        sound.play('pop');
      } else if (ev.type === 'surface') {
        // A moving car, or anything else a system owns, takes the hit itself.
        const blk = ev.block;
        if (blk) for (const sys of systems) if (sys.shot?.(blk, ev.shot.damage, ev.shot.kind)) break;
        if (ev.shot.kind !== 'wrench' || blk) fx.impact(ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz, col, ev.shot.kind);
        if (blk && ev.shot.kind === 'wrench') sound.play('thud');
      } else if (ev.type === 'npc') {
        const nb = ev.npc.body;
        if (ev.killed) burstNpc(ev.npc); else { fx.hit(nb.x, nb.y + nb.h / 2, nb.z, col); sound.play('hit'); }
        if (controlled(owner)) seatOf(owner).hud.hit(ev.killed);
      } else if (ev.type === 'blast') {
        fx.explode('rocket', ev.x, ev.y, ev.z, col, ev.radius / 5.5);
        blasts++;
        noises.push({ x: ev.x, y: ev.y, z: ev.z, loud: 60 });
        sound.play('boom');
        if (ev.hit.length && controlled(owner)) seatOf(owner).hud.hit(ev.hit.some((h) => h.killed));
        for (const h of ev.hit) if (h.killed) burstNpc(h.npc); else fx.hit(h.npc.body.x, h.npc.body.y + h.npc.body.h / 2, h.npc.body.z, col);
      }
    }

    // The town, the traffic and the wizards hear this step's noise and take their turn; then the noise is gone.
    for (const sys of systems) sys.step(DT * worldSpeed);
    noises.length = 0;

    // Pickups, places, dimensions, the void.
    actors.forEach((a, i) => {
      const b = a.p.body;
      for (const pk of pickups) {
        if (pk.gone > 0) continue;
        if (Math.abs(pk.x - b.x) > 1.4 + b.r || Math.abs(pk.z - b.z) > 1.4 + b.r || pk.y < b.y - 0.8 || pk.y > b.y + b.h + 0.8) continue;
        if (pk.kind === 'star') {
          if (!has(a.effects, 'drops')) continue;
          stars++; pk.gone = Infinity;
          emit({ type: 'star' });
          say(i, t('msg.stardust', { n: stars }));
        } else if (pk.kind === 'weapon') {
          for (const o of actors) grantWeapon(o.inv, pk.wid!);
          selectWeapon(a.inv, pk.wid!);
          pk.gone = Infinity;
          seats.forEach((st, si) => st.hud.say(t('msg.found_weapon', { weapon: WEAPONS[pk.wid!].name, blurb: WEAPONS[pk.wid!].blurb, key: keysOf(si).weapon }), 5));
          sound.play('win');
          emit({ type: 'weapon', id: pk.wid! });
          persist();
        } else if (pk.kind === 'health') {
          if (a.p.health > 99) continue;
          a.p.health = Math.min(100, a.p.health + 45); pk.gone = 60;
        } else {
          a.inv.items[pk.id]++; pk.gone = 45;
          if (a.inv.items[a.inv.item] === 0) a.inv.item = pk.id;
          say(i, t('msg.picked_up', { item: ITEMS[pk.id].name }));
        }
        sound.play('pickup');
      }
      const here = world.places.find((pl) => Math.hypot(pl.x - b.x, pl.z - b.z) < 14);
      if (here && a.place !== here.name) { a.place = here.name; if (controlled(i)) { say(i, placeName(here.name)); emit({ type: 'place', name: here.name, shop: isShop(here) }); } } else if (!here && a.place && !world.places.some((pl) => pl.name === a.place && Math.hypot(pl.x - b.x, pl.z - b.z) < 30)) a.place = '';
      if (a.riding < 0 && !a.transit && keepIn(b)) edge(i);
      // A floor of the bunker counts as a world of its own, like the pocket worlds (the lift announces it).
      const deck = bunkerAt(b.x, b.z);
      const dim = deck?.name ?? dimensionAt(b.x, b.z)?.name ?? '';
      if (dim !== a.dim) {
        const was = a.dim;
        a.dim = dim;
        if (deck) { /* nothing to say */ } else if (dim && controlled(i)) { say(i, t('msg.welcome_world', { world: placeName(dim) }), 4); emit({ type: 'dimension', name: dim }); } else if (was && !dim && controlled(i) && DIMENSIONS.some((d) => d.name === was)) emit({ type: 'home' });
      }
      if (b.y < -60) respawn(i, t('msg.void'));
    });
    for (const pk of pickups) if (pk.gone > 0 && pk.gone !== Infinity) pk.gone = Math.max(0, pk.gone - DT);

    // Story: spoken lines play one after another; a goal waits for the player.
    storyWait = Math.max(0, storyWait - DT);
    const beat = currentBeat(story);
    if (beat && 'say' in beat && storyWait === 0) {
      const secs = Math.max(2.6, beat.say.length * 0.065);
      seats.forEach((st, k) => { if (coop || k === 0) st.hud.subtitle(SPEAKERS[beat.who](), inKeys(k, beat.say), secs); });
      storyWait = secs + 0.4;
      nextBeat(story);
    }

    saveTimer += DT;
    if (saveTimer > 10) { saveTimer = 0; persist(); }
    endStep();
  };
  const beaming: boolean[] = vehicles.map(() => false);
  const hornHeld = [false, false], lookIdle = [9, 9];
  let stepNo = 0;
  /** One-shot presses and mouse travel are spent by the first step that sees them. */
  const endStep = (): void => { for (const s of seats) if (s.c) clearOneShots(s.c); };

  // --- Drawing -----------------------------------------------------------
  const moodFor = (a: Actor): Mood => {
    const deck = BUNKER.floors.find((q) => q.name === a.dim);
    if (deck) return deck.mood as Mood;
    if (a.dim === 'Candy Wasteland') return 'candy';
    if (a.dim === 'Topsy-Turvy Mall') return 'mall';
    if (a.dim === 'Low-Gravity Moon') return 'moon';
    if (vehicles[a.riding]?.kind === 'saucer') return 'flight';
    const b = a.p.body;
    // Up the crag, or anywhere north of the town's edge, the academy's waltz takes over.
    if (b.z < -252 || Math.hypot(b.x - CRAG.x, b.z - CRAG.z) < CRAG.r) return 'castle';
    return b.x > -8.5 && b.x < 18.5 && b.z > -6.5 && b.z < 6.5 ? 'lab' : 'town';
  };
  /** The part of the map a point is in: a world's name, the nearest named place, or just the town. */
  const areaName = (x: number, z: number): string => {
    const d = bunkerAt(x, z) ?? dimensionAt(x, z);
    if (d) return placeName(d.name);
    let best = 'Wormhole Heights', bestD = 45;
    for (const pl of world.places) { const dd = Math.hypot(pl.x - x, pl.z - z); if (dd < bestD) { bestD = dd; best = pl.name; } }
    return placeName(best);
  };
  /** What the sign over one end of a pair says: where walking into it takes you. */
  const endLabel = (o: Actor, end: 'a' | 'b'): string | null => {
    const here = o.pair[end], there = o.pair[end === 'a' ? 'b' : 'a'];
    if (!here) return null;
    if (!there) return t('portal.not_linked');
    if (o.linked !== PAIR_ID) return end === 'a' ? findDestination(dests, o.linked).name : t('portal.back_to', { place: areaName(there.x, there.z) });
    const far = (dimensionAt(here.x, here.z)?.name ?? '') !== (dimensionAt(there.x, there.z)?.name ?? '');
    return far ? areaName(there.x, there.z) : `${areaName(there.x, there.z)} · ${Math.round(Math.hypot(there.x - here.x, there.y - here.y, there.z - here.z))} m`;
  };
  /**
   * How far off a creature is still drawn. Flyers are scenery and show from across the map; people sitting outdoors from
   * further than walkers (a bench is read from a distance); whoever is posted indoors only from where the room itself is drawn.
   */
  const posted = new WeakMap<Npc, { x: number; z: number; roofed: boolean }>();
  const npcReach = (n: Npc): number => {
    if (n.pose === 'fly') return 380;
    if (!n.driven) return NPC_DRAW;
    let at = posted.get(n);
    if (!at || Math.abs(at.x - n.body.x) + Math.abs(at.z - n.body.z) > 1.5) posted.set(n, (at = { x: n.body.x, z: n.body.z, roofed: !!raycast(n.body.x, n.body.y + n.body.h + 0.05, n.body.z, 0, 1, 0, 12, index) }));
    return at.roofed ? 52 : 120;
  };
  const inkHid: THREE.Object3D[] = [];
  /**
   * Draws a hero see-through (alpha under 1) or solid again. A rig's materials are made its own the first time, so no
   * creature that shares them fades with it; while see-through the hero is left out of the outline pass.
   */
  const fadeMats = new WeakMap<THREE.Object3D, { mats: Set<THREE.Material>; alpha: number; held: THREE.Object3D | null }>();
  const fade = (a: Actor, alpha: number): void => {
    const root = a.rig.root;
    let f = fadeMats.get(root);
    if (!f) { if (alpha >= 1) return; fadeMats.set(root, (f = { mats: new Set(), alpha: 1, held: null })); }
    if (f.mats.size === 0 || f.held !== a.held) {
      // (Again when the weapon in hand changes: the new one has to thin out with its owner.)
      const own = new Map<THREE.Material, THREE.Material>(), mats = f.mats, live = f.alpha < 1;
      f.held = a.held;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material) || mats.has(mesh.material) || mesh.material.transparent) return;
        let m = own.get(mesh.material);
        if (!m) { m = mesh.material.clone(); own.set(mesh.material, m); mats.add(m); if (live) { m.transparent = true; m.opacity = f!.alpha; } }
        mesh.material = m;
      });
    }
    if (Math.abs(f.alpha - alpha) < 0.01) return;
    const was = f.alpha < 1, now = alpha < 1;
    f.alpha = alpha;
    root.userData.noInk = now;
    for (const m of f.mats) { m.opacity = alpha; if (was !== now) { m.transparent = now; m.needsUpdate = true; } }
  };
  const ndc = new THREE.Vector3();
  /** True if something solid stands between a camera and a point. */
  const walled = (e: THREE.Vector3, x: number, y: number, z: number): boolean => {
    const dx = x - e.x, dy = y - e.y, dz = z - e.z, len = Math.hypot(dx, dy, dz);
    return len > 0.8 && !!raycast(e.x, e.y, e.z, dx / len, dy / len, dz / len, len - 0.6, index, world.ground);
  };
  /**
   * Floats a line of text `rise` metres over a door at (x, y, z) for one seat. It goes away when the door is behind the camera,
   * off the view, far off, or out of sight behind a wall (both the door and the spot over it: a lamp post in the way hides nothing).
   */
  const tag = (seat: Seat, id: string, text: string | null, x: number, y: number, z: number, rise: number): void => {
    const cam = seat.cam.camera;
    if (text) {
      ndc.set(x, y + rise, z);
      if (ndc.distanceTo(cam.position) > 90 || (walled(cam.position, x, y + rise, z) && walled(cam.position, x, y, z))) text = null; else ndc.project(cam);
    }
    if (!text || ndc.z > 1 || Math.abs(ndc.x) > 1.05 || Math.abs(ndc.y) > 1.05) { seat.hud.label(id, null); return; }
    seat.hud.label(id, text, ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  };
  /** Named things worth walking to from where a hero stands, nearest first, for the compass strip. */
  const marksFor = (a: Actor): { name: string; bearing: number; dist: number }[] => {
    const b = a.p.body, out: { name: string; bearing: number; dist: number }[] = [];
    const mark = (name: string, x: number, z: number): void => { const dx = x - b.x, dz = z - b.z; out.push({ name, bearing: Math.atan2(dx, dz), dist: Math.hypot(dx, dz) }); };
    const here = a.dim, inHere = (x: number, z: number): boolean => ((bunkerAt(x, z) ?? dimensionAt(x, z))?.name ?? '') === here;
    // The lift: the way out of a bunker floor, and in town the way down.
    const lift = stops.find((st) => inHere(st.x, st.z));
    if (lift) mark(t(here ? 'compass.lift' : 'compass.bunker_lift'), lift.x, lift.z);
    // Not the place they are standing in: that is no direction to go.
    if (!here) for (const pl of world.places) if (pl.name !== a.place) mark(pl.name, pl.x, pl.z);
    // The row of gates on the home lot is one landmark; a world's own gate is its way home.
    const gate = gates.find((g) => inHere(g.x, g.z));
    if (gate) mark(t(here ? 'compass.gate_home' : 'compass.world_gates'), gate.x, gate.z);
    for (const o of actors) for (const end of ['a', 'b'] as const) { const p = o.pair[end]; if (p && inHere(p.x, p.z)) mark(t('compass.door', { where: endLabel(o, end) ?? '' }), p.x, p.z); }
    return out.sort((p, q) => p.dist - q.dist).slice(0, 8);
  };
  const weaponEntries = (a: Actor): WheelEntry[] => WEAPON_IDS.map((id) => ({ id, name: WEAPONS[id].name, blurb: WEAPONS[id].blurb, color: WEAPONS[id].color, owned: a.inv.weapons.includes(id) }));
  const destEntries = (i: number): WheelEntry[] => dests.map((d) => ({ id: d.id, name: d.name, blurb: d.blurb, color: d.kind === 'pair' ? PORTAL_COLORS[i]! : d.color, owned: true }));

  const render = (_alpha: number, frameSeconds: number): void => {
    for (const s of seats) s.c = null;
    const camEyes = (coop ? [0, 1] : [0]).map((si) => seats[si]!.cam.camera.position);
    // Car lights near the cameras: the traffic, and every ridden ride (a parked car shows none).
    const lit = lightsOn(dayTime);
    if (carLights) {
      litCars.length = 0;
      // Within 130 m of a camera; d is the distance to the nearest one, so the cap keeps the closest cars lit.
      const add = (x: number, y: number, z: number, yaw: number, len: number, wide: number): void => {
        let d = Infinity;
        for (const e of camEyes) d = Math.min(d, Math.max(Math.abs(x - e.x), Math.abs(z - e.z)));
        if (d >= 130) return;
        const o = litPool[litCars.length] ?? (litPool[litCars.length] = { x: 0, y: 0, z: 0, yaw: 0, len: 0, wide: 0, d: 0 });
        o.x = x; o.y = y; o.z = z; o.yaw = yaw; o.len = len; o.wide = wide; o.d = d;
        litCars.push(o);
      };
      if (lit > 0.01) {
        // Only what drives on the ground: a broom or the saucer up in the air would drag a pool of road light through the sky.
        for (const v of vehicles) { const sp = VEHICLES[v.kind]; if (v.riders.length && !sp.flies) add(v.body.x, v.body.y, v.body.z, v.yaw, sp.len ?? sp.r * 2, sp.wide ?? sp.r * 2); }
        for (const c of traffic.cars()) add(c.x, world.ground(c.x, c.z), c.z, c.yaw, c.len, c.wide);
        litCars.sort(byNear);
      }
      carLights.update(litCars, lit);
    }
    actors.forEach((a) => {
      const rig = a.rig, b = a.p.body;
      const v = vehicles[a.riding];
      rig.root.position.set(b.x, b.y, b.z);
      // Astride something that flies, they bank and tip with it.
      const tilt = v && VEHICLES[v.kind].flies ? (v.kind === 'saucer' ? 0.35 : 1) : 0;
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.set(v ? -v.pitch * tilt : 0, a.p.facing, v ? v.roll * tilt : 0);
      rig.body.scale.setScalar(a.mod.stats.scale);
      animateCharacter(rig, a.p.walkPhase, v ? 0 : Math.hypot(b.vx, b.vz), !v && !b.grounded && !a.p.climb, time, { aim: v ? 0 : a.aim, pitch: a.aimPitch, recoil: a.recoil, swing: v ? 0 : a.swing, ride: v ? (v.kind === 'kitty' ? 'glorp' : v.kind) : null, climb: !v && a.p.climb ? { phase: a.p.climb.phase, mantle: a.p.climb.mantle } : null });
      // The weapon in hand follows the selection; it is drawn only while it is up or swinging, and always for the portal gun.
      if (rig.grip && (a.heldId !== a.inv.weapon || a.held?.parent !== rig.grip)) {
        a.held?.removeFromParent();
        a.held = buildWeapon(a.inv.weapon, a.inv.weapon === 'portal' ? PORTAL_COLORS[actors.indexOf(a)]! : WEAPONS[a.inv.weapon].color);
        a.heldId = a.inv.weapon;
        rig.grip.add(a.held);
      }
      if (a.held) a.held.visible = !v;
      // Through a portal: spin and shrink into the hole, then swell back out of the other one.
      const tr = a.transit;
      const k = tr ? (tr.out ? Math.min(1, tr.t / TRANSIT_OUT) : 1 - Math.min(1, tr.t / TRANSIT_IN)) : 1;
      rig.root.scale.setScalar(tr ? Math.max(0.04, k * k * (3 - 2 * k)) : 1);
      if (tr) { rig.root.rotation.y += (1 - k) * 9; rig.root.position.y += (1 - k) * b.h * 0.35; }
      if (v && v.kind !== 'board') {
        // Sitting: the body's feet are at the seat, so the model drops by the length of its own legs (Bram's are twice Pip's).
        // animateCharacter has already seated the limbs for this ride (the ride pose); rideDrop is how far down the seat is.
        rig.root.position.y -= rideDrop(rig, v.kind === 'kitty' ? 'glorp' : v.kind);
      }
      // Brew makes you lean; turbo makes you blur forward.
      rig.body.rotation.z = Math.sin(time * 2.3) * 0.25 * strength(a.effects, 'brew');
      rig.body.rotation.x = 0.25 * strength(a.effects, 'turbo') * Math.min(1, Math.hypot(b.vx, b.vz) / 6);
    });
    vehicles.forEach((v, i) => {
      const rig = vehicleRigs[i]!;
      const hover = v.kind === 'board' ? 0.12 + Math.sin(time * 4 + i) * 0.05 : v.kind === 'saucer' ? Math.sin(time * 2 + i) * 0.08 : 0;
      const tilt = v.kind === 'saucer' ? 0.35 : 1;
      rig.root.position.set(v.body.x, v.body.y + hover + v.bounce, v.body.z);
      rig.root.rotation.set(-v.pitch * tilt, v.yaw, v.roll * tilt + (v.kind === 'saucer' || v.kind === 'board' ? -Math.sin(time * 1.5) * 0.04 : 0));
      for (const w of rig.spin) w.rotation.x = v.phase / (VEHICLES[v.kind].road === undefined ? 0.48 : 0.34);
      animateVehicle(rig, time, v.speed);
      const cat = kittyRigs.get(rig.root);
      if (cat) {
        // A ridden cat walks and runs by its speed (its stride is its own size's); left alone it sits and waits.
        const sp = Math.hypot(v.body.vx, v.body.vz), mode = !v.body.grounded ? 'run' : sp > 7 ? 'run' : sp > 0.6 ? 'walk' : v.riders.length ? 'stand' : 'sit';
        animateAnimal(cat, mode, (v.phase / KITTY_SCALE) * animalPhaseRate('cat', mode === 'run'), time);
      }
      rig.legs.forEach((leg, k) => (leg.rotation.x = Math.sin(v.phase * 1.6 + (k % 2 ? Math.PI : 0) + Math.floor(k / 2)) * Math.min(0.8, v.speed / 6)));
      if (rig.beam) {
        rig.beam.visible = !!beaming[i];
        const drop = Math.max(1, v.body.y - world.ground(v.body.x, v.body.z));
        rig.beam.scale.y = drop;
        rig.beam.position.y = -drop / 2 + 0.5;
      }
    });
    npcs.forEach((n, i) => {
      const rig = npcRigs[i]!;
      // Posed only where some camera can see them: there are hundreds, and nobody watches the far side of town.
      let seen = false;
      if (!n.dead) { const far = npcReach(n) * (lite ? 0.3 : 1) + 4; for (const e of camEyes) if (Math.hypot(n.body.x - e.x, n.body.z - e.z) < far) { seen = true; break; } }
      rig.root.visible = seen;
      if (!seen) return;
      rig.root.position.set(n.body.x, n.body.y, n.body.z);
      rig.root.rotation.y = n.facing;
      rig.inner.scale.setScalar(n.scale);
      // (Lying still after a tumble, the limbs stop flopping: the puppet is held at one moment of its limp pose.)
      animateNpc(rig, n.rag ? 'limp' : n.pose, n.walkPhase, n.rag?.rest ? 0 : time);
      // Run over: the whole body tumbles end over end about its middle, and lies flat near the ground once it stops.
      const rag = n.rag;
      if (rag) {
        const h = n.body.h, a = rag.angle, low = Math.abs(Math.sin(a)), mid = h / 2 + (Math.min(0.32, n.body.r) - h / 2) * low;
        rig.root.rotation.y = rag.heading;
        rig.inner.rotation.x = a;
        rig.inner.position.set(0, mid - (h / 2) * Math.cos(a), -(h / 2) * Math.sin(a));
      } else if (rig.inner.rotation.x !== 0) { rig.inner.rotation.x = 0; rig.inner.position.set(0, 0, 0); }
      const tintHex = n.frozen > 0 ? 0x8fd8ff : n.gooed > 0 ? 0x9be03a : n.color;
      for (const mat of rig.tint) if (mat.color.getHex() !== tintHex) mat.color.setHex(tintHex);
    });
    for (const [shot, mesh] of shotMeshes) { mesh.position.set(shot.x, shot.y, shot.z); mesh.lookAt(shot.x + shot.vx, shot.y + shot.vy, shot.z + shot.vz); }
    for (const pk of pickups) {
      pk.mesh.rotation.y = time * (pk.kind === 'weapon' ? 1.1 : 2);
      pk.mesh.position.y = pk.y + Math.sin(time * 3 + pk.x) * 0.12;
    }
    updatePortals(time);
    // Effects and the systems' own models move on game time: they hold still while the game is paused.
    const live = paused || !shell.started ? 0 : frameSeconds;
    const views = coop ? [0, 1] : [0];
    const eyes = views.map((si) => seats[si]!.cam.camera.position);
    fx.update(live);
    for (const sys of systems) sys.render(time, live, eyes);
    for (const si of views) { const cam = seats[si]!.cam, e = cam.camera.position; cam.shake = Math.max(cam.shake, fx.shake(e.x, e.y, e.z)); }

    const w = app.clientWidth, h = app.clientHeight;
    renderer.info.reset();
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    views.forEach((si) => {
      const seat = seats[si]!;
      const ai = coop ? si : active;
      const a = actors[ai]!;
      const b = a.p.body;
      const v = vehicles[a.riding];
      const brew = strength(a.effects, 'brew');
      seat.cam.roll = Math.sin(time * 1.4) * 0.12 * brew;
      const tw = a.transit ? (a.transit.out ? 1 - a.transit.t / TRANSIT_OUT : a.transit.t / TRANSIT_IN) : 0;
      const fov = 62 + 14 * strength(a.effects, 'turbo') + Math.sin(time * 3) * 4 * strength(a.effects, 'drops') + 26 * Math.max(0, Math.min(1, tw));
      if (Math.abs(seat.cam.camera.fov - fov) > 0.05) { seat.cam.camera.fov = fov; seat.cam.camera.updateProjectionMatrix(); }
      frameCam(seat, ai, frameSeconds);
      seat.cam.camera.updateMatrixWorld();
      // Backed into a corner the lens ends up inside its own hero: leave them out of this view rather than look through a head.
      // (And nobody is seen through the roof of a closed car.)
      const squeeze = seat.cam.reach / Math.max(0.6, a.mod.stats.scale);
      // In first person the hero is never drawn in their own view (the other half of a split screen still sees them).
      const fp = seat.cam.firstPerson;
      actors.forEach((o, k) => { const ov = vehicles[o.riding]; o.rig.root.visible = !(k === ai && (fp || (!v && squeeze < 0.8))) && !(ov && VEHICLES[ov.kind].closed); });
      // In a small room the lens cannot get back and its own hero would fill the picture: he thins out to a ghost of
      // himself (no outline, the room seen through him) from two metres in, and is gone under 0.8.
      fade(a, v || fp ? 1 : Math.max(0.16, Math.min(1, (squeeze - 0.8) / 1.25)));

      const dim = DIMENSIONS.find((d) => d.name === a.dim), deck = BUNKER.floors.find((q) => q.name === a.dim);
      if (deck) {
        // A bunker floor has no sky and no time of day: it is lit as its floor data says (world/bunker/layout.ts FloorLight).
        const lt = deck.light;
        kit.sky.set(lt.sky); (scene.fog as THREE.Fog).color.set(lt.sky);
        kit.hemi.color.set(lt.ambient); kit.hemi.groundColor.set(lt.bounce); kit.hemi.intensity = lt.ambientK;
        kit.sun.color.set(lt.key); kit.sun.intensity = lt.keyK; kit.sun.position.set(30, 80, 45);
        lampGlow.set(0); windowGlow.set(0); if (carLights) carLights.mesh.visible = false;
      } else if (dim) { kit.sky.set(dim.sky); (scene.fog as THREE.Fog).color.set(dim.sky); kit.sun.color.set(0xffe9c4); kit.sun.position.set(40, 80, 30); kit.sun.intensity = 1.7; kit.hemi.color.set(0xcfe4f7); kit.hemi.groundColor.set(0x8a8478); kit.hemi.intensity = 1.2; lampGlow.set(0); windowGlow.set(0); if (carLights) carLights.mesh.visible = false; } else {
        const dark = applyTimeOfDay(kit, dayTime);
        // Every light in town is on the one clock (sim/daylight.ts): lamps, porches, shop fronts, windows, car lights.
        lampGlow.set(lit); windowGlow.set(lit); if (carLights) carLights.mesh.visible = carLights.shown > 0;
        // Under a roof the lights are on: whoever is indoors after dark sees the room, not a navy silhouette of it.
        const roofed = !!raycast(b.x, b.y + b.h + 0.05, b.z, 0, 1, 0, 14, index);
        const k = (indoorK[si] = Math.max(0, Math.min(1, indoorK[si]! + (roofed ? 1 : -1) * frameSeconds * 2.5))) * dark;
        if (k > 0.001) {
          // (Warm and a step under daylight, so the lamps' own pools carry the room and it does not look like noon.)
          kit.hemi.intensity += (0.5 - kit.hemi.intensity) * k;
          kit.sun.intensity += (0.3 - kit.sun.intensity) * k;
          kit.hemi.color.lerp(INDOOR_LIGHT, k * 0.85); kit.hemi.groundColor.lerp(INDOOR_BOUNCE, k * 0.85); kit.sun.color.lerp(INDOOR_LIGHT, k * 0.7);
        }
      }

      // Stardust and imaginary friends exist only for someone on Kaleido Drops.
      const tripping = has(a.effects, 'drops');
      for (const pk of pickups) pk.mesh.visible = pk.gone === 0 && (pk.kind !== 'star' || tripping);
      visions.forEach((vr, k) => {
        vr.root.visible = tripping;
        const ang = time * 0.7 + k * 1.26;
        vr.root.position.set(b.x + Math.cos(ang) * (4 + k), b.y + 1.5 + Math.sin(time * 2 + k) * 1.2, b.z + Math.sin(ang) * (4 + k));
        vr.root.rotation.y = -ang;
        vr.inner.scale.setScalar(1 + Math.sin(time * 3 + k) * 0.3);
      });

      // Far-off creatures, rides, pickups, furniture and clutter are not worth drawing (much nearer without a graphics card).
      const cp = seat.cam.camera.position;
      // Two views are each half as wide and cost a frame each: both see a little less far.
      const reach = lite ? 0.3 : coop ? 0.8 : 1, nearK = lite ? 0.4 : coop ? 0.82 : 1;
      worldMesh.cull(cp, nearK);
      npcs.forEach((n, k) => { npcRigs[k]!.root.visible = !n.dead && Math.hypot(n.body.x - cp.x, n.body.z - cp.z) < npcReach(n) * reach; });
      // The scene's world matrices are ours to keep (scene.matrixWorldAutoUpdate is off): three would walk every bone of
      // every creature in town for each of a frame's three or four passes. Once a view, and only what that view shows.
      vehicles.forEach((vh, k) => { vehicleRigs[k]!.root.visible = Math.hypot(vh.body.x - cp.x, vh.body.z - cp.z) < (VEHICLES[vh.kind].flies ? 220 : 150) * reach; });
      for (const pk of pickups) if (pk.mesh.visible && Math.hypot(pk.x - cp.x, pk.z - cp.z) > 90 * reach) pk.mesh.visible = false;
      const x0 = coop ? (si * w) / 2 : 0, vw = coop ? w / 2 : w;
      // The outline pass draws the scene again: leave out what is too far for its line to show (clutter and furniture
      // past two thirds of their reach, creatures and pickups past 50 m), and put it back for the next view.
      ink.trim = (on) => {
        worldMesh.cull(cp, on ? 0.66 * nearK : nearK);
        if (on) {
          npcs.forEach((n, k) => { const r = npcRigs[k]!.root; if (r.visible && n.pose !== 'fly' && Math.hypot(n.body.x - cp.x, n.body.z - cp.z) > 38) { r.visible = false; inkHid.push(r); } });
          for (const pk of pickups) if (pk.mesh.visible && Math.hypot(pk.x - cp.x, pk.z - cp.z) > 40) { pk.mesh.visible = false; inkHid.push(pk.mesh); }
        } else { for (const o of inkHid) o.visible = true; inkHid.length = 0; }
      };
      for (const o of scene.children) if (o.visible && o !== worldMesh.group) o.updateMatrixWorld();
      boneStamp.n++;
      ink.render(scene, seat.cam.camera, x0, 0, vw, h);

      // Signs over every open door and standing gate, saying where it leads.
      actors.forEach((o, k) => { for (const end of ['a', 'b'] as const) { const p = o.pair[end]; tag(seat, `p${k}${end}`, endLabel(o, end), p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, 1.75); } });
      gates.forEach((g, k) => tag(seat, `g${k}`, g.name, g.x, g.y, g.z, 1.9));

      const m = MISSIONS[mission.index];
      const sb = currentBeat(story);
      const storyLine = sb && 'goal' in sb ? `<b>${t('hud.story', { chapter: CHAPTERS[story.chapter]!.title })}</b><br>${inKeys(si, sb.goal)}${sb.count > 1 ? ` (${story.progress}/${sb.count})` : ''}<br>` : '';
      const wh = a.wheel, lf = a.lift;
      if (lf?.phase === 'pick') seat.hud.wheel(stops.map((st) => ({ id: st.icon, name: st.level ? `${st.label} ${st.name.replace(/^The /, '')}` : st.name, blurb: st.level === lf.from ? t('lift.here') : tk(st.blurb), color: st.color, owned: true })), lf.sel, 'lift');
      else seat.hud.wheel(wh ? (wh.kind === 'weapon' ? weaponEntries(a) : destEntries(ai)) : null, wh?.sel ?? -1, wh?.kind ?? 'weapon');
      if (lf?.phase === 'ride') { const rv = rideView(lf), st = stops[rv.level]!; seat.hud.lift({ doors: rv.doors, label: st.label, name: st.name, dir: rv.dir, moving: rv.moving, color: st.color }); } else seat.hud.lift(null);
      const inLift = a.riding < 0 && !lf && !!liftAt(stops, b.x, b.y, b.z);
      const near = a.riding < 0 ? nearestVehicle(vehicles, b.x, b.y, b.z) : -1;
      const street = a.riding < 0 && near < 0 && !lf && !inLift ? streetCar(b) : null;
      const gate = a.riding < 0 ? gates.find((g) => Math.hypot(g.x - b.x, g.z - b.z) < 4.5 && Math.abs(g.y - b.y) < 4) : undefined;
      const dest = findDestination(dests, a.dest);
      seat.hud.update({
        name: NAMES[a.p.id], health: a.p.health, energy: a.inv.energy, effects: a.effects,
        mission: storyLine ? `${storyLine.replace(/<br>$/, '')}<div style="margin-top:5px;opacity:.72;font-size:11px">${m ? t('hud.side_job', { job: m.title, brief: inKeys(si, m.brief) }) : t('hud.side_job_none')}</div>` : m ? `<b>${m.title}</b><br>${inKeys(si, m.brief)}${m.goal > 1 ? ` (${mission.progress}/${m.goal})` : ''}` : `<b>${t('hud.all_done')}</b><br>${t('hud.all_done_more', { n: stars })}`,
        // Prompts are written with player one's keys; the HUD redraws them for a gamepad (pad) or for player two's keys (hints).
        hints: keysOf(si) === KEYS_P2 ? { use: KEYS_P2.use, item: KEYS_P2.item, weapon: KEYS_P2.weapon, dial: KEYS_P2.dest, ride: KEYS_P2.ride } : undefined,
        kit: `${ITEMS[a.inv.item].name} ×${a.inv.items[a.inv.item]}<br>${WEAPONS[a.inv.weapon].name}${a.inv.weapon === 'portal' ? `<br><small>${t('hud.dial', { dest: dest.name })}</small>` : ''}`,
        prompt: lf ? '' : inLift ? t('prompt.lift') : v ? (VEHICLES[v.kind].flies ? t('prompt.fly') + (v.kind === 'saucer' ? t('prompt.beam') : '') : VEHICLES[v.kind].steers ? t('prompt.drive') : t('prompt.get_off')) : near >= 0 ? t('prompt.ride', { ride: VEHICLES[vehicles[near]!.kind].label }) : street ? (street.dead ? t('prompt.scrap') : t('prompt.take', { ride: VEHICLES[street.kind].label })) : gate ? t('prompt.gate', { gate: gate.name }) : '',
        weaponId: a.inv.weapon, itemId: a.inv.item, itemCount: a.inv.items[a.inv.item], destination: dest.id, pad: seat.pad,
        compass: { yaw: seat.cam.yaw, marks: marksFor(a) },
      });
      seat.hud.trip({ drops: strength(a.effects, 'drops'), leaf: strength(a.effects, 'leaf'), brew, turbo: strength(a.effects, 'turbo') }, time);
    });
    actors.forEach((o) => { o.rig.root.visible = true; fade(o, 1); });

    shell.setHelp(!coop && time < 60);
    const lead = actors[coop ? 0 : active]!;
    sound.setMood(moodFor(lead));
    sound.setTrip(strength(lead.effects, 'leaf'), Math.max(strength(lead.effects, 'brew'), strength(lead.effects, 'drops')));
    const lv = vehicles[lead.riding];
    sound.engine(lv ? VEHICLES[lv.kind].engine ?? lv.kind : null, lv ? Math.min(1, Math.hypot(lv.body.vx, lv.body.vz) / VEHICLES[lv.kind].maxSpeed) : 0);
    // The map is of the town: it shows while somebody being played is there, centred on them, and not over the lift's picker or doors.
    const mapFor = (coop ? actors : [lead]).find((a) => !a.dim && !a.lift), mapSeat = mapFor ? seatOf(actors.indexOf(mapFor)) : seats[0]!;
    minimap.canvas.style.display = mapFor ? '' : 'none';
    if (mapFor) {
      minimap.draw(mapFor.p.body.x, mapFor.p.body.z, mapSeat.cam.yaw, [
        ...vehicles.filter((v) => !inLimbo(v)).map((v) => ({ x: v.body.x, z: v.body.z, color: v.kind === 'saucer' ? '#b8f24a' : '#ffffff', r: 5 })),
        ...npcs.filter((n) => !n.dead && NPC_SPEC[n.kind].hostile).map((n) => ({ x: n.body.x, z: n.body.z, color: '#e5484d', r: 4 })),
        ...actors.map((a, i) => ({ x: a.p.body.x, z: a.p.body.z, color: i === 0 ? '#3fa9ff' : '#ff5fb8', r: 8 })),
      ]);
    }
  };

  const resize = (): void => {
    const w = app.clientWidth, h = Math.max(1, app.clientHeight);
    renderer.setSize(w, h, false);
    seats.forEach((s, i) => {
      s.cam.camera.aspect = (coop ? w / 2 : w) / h;
      s.cam.camera.updateProjectionMatrix();
      s.hud.layout(coop ? i / 2 : 0, coop ? 0.5 : 1, coop || i === 0);
    });
  };
  window.addEventListener('resize', resize);
  window.addEventListener('beforeunload', persist);
  resize();
  syncPlayers();

  const cost = { acc: 0, step: 0, render: 0, frame: 0 };
  // For browser tests: a peek at the simulation, and a way to skip long walks.
  (window as unknown as { __wh: unknown }).__wh = {
    get active() { return actors[active]!.p.id; },
    get coop() { return coop; },
    get mission() { return mission.index; },
    /** Time of day, 0 to 1 (midnight is 0): tests set it to look at the night. */
    get time() { return dayTime; },
    /** Simulation steps so far (60 a second of game time): browser tests hold keys by this, not by the wall clock. */
    get steps() { return stepNo; },
    set time(t: number) { dayTime = ((t % 1) + 1) % 1; },
    /** Milliseconds per drawn frame, smoothed: the simulation steps, the drawing (script side only), and frame to frame. */
    get cost() { return { step: +cost.step.toFixed(2), render: +cost.render.toFixed(2), frame: +cost.frame.toFixed(2) }; },
    get draw() { return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, views: coop ? 2 : 1, lite }; },
    get story() { return { ...story }; },
    give(id: WeaponId) { for (const a of actors) grantWeapon(a.inv, id); selectWeapon(actors[active]!.inv, id); },
    get npcs() { return npcs.filter((n) => !n.dead).length; },
    /** The cats roaming Cat World (systems/cats.ts). */
    get cats() { return cats.list(); },
    /** The street entertainers on the city square (systems/acts.ts). */
    get acts() { return acts.list(); },
    /** How many townsfolk stand watching each act. */
    get audience() { return acts.watching(); },
    /** Loose street props: how many still stand, how many rides have knocked flying, and where the standing ones are. */
    get props() { return { standing: props.size, knocked, list: [...props.entries()].map(([tag, g]) => ({ tag, kind: tag.split(':')[1]!, x: g[0]!.x, y: g[0]!.y - g[0]!.h / 2, z: g[0]!.z })) }; },
    /** Puts the ride hero i is on at (x, z), facing yaw, at rest (for tests). */
    warpRide(i: number, x: number, z: number, yaw: number) { const v = vehicles[actors[i]!.riding]; if (!v) return; v.body.x = x; v.body.z = z; v.body.y = world.ground(x, z); v.body.vx = v.body.vy = v.body.vz = 0; v.speed = 0; v.yaw = yaw; },
    /** Creatures lying or flying limp after being run over (sim/npc.ts Ragdoll). */
    get ragdolls() { return npcs.filter((n) => n.rag && !n.dead).map((n) => ({ kind: n.kind, x: n.body.x, y: n.body.y, z: n.body.z, rest: n.rag!.rest, angle: n.rag!.angle, health: n.health })); },
    get players() { return actors.map((a) => ({ id: a.p.id, x: a.p.body.x, y: a.p.body.y, z: a.p.body.z, grounded: a.p.body.grounded, riding: vehicles[a.riding]?.kind ?? null, effects: a.effects.map((e) => e.id), dim: a.dim, portals: (a.pair.a ? 1 : 0) + (a.pair.b ? 1 : 0), weapon: a.inv.weapon, weapons: a.inv.weapons, transit: !!a.transit, dest: a.dest, climbing: a.p.climb ? (a.p.climb.mantle >= 0 ? 'mantle' : 'wall') : null })); },
    warp(i: number, x: number, y: number, z: number) { actors[i]!.p.climb = null; const b = actors[i]!.p.body; b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; },
    look(yaw: number, pitch: number) { seats[0]!.cam.yaw = yaw; seats[0]!.cam.pitch = pitch; },
    /** The active player's portal destination id, and every id the wheel offers. */
    get dest() { return actors[active]!.dest; },
    get dests() { return dests.map((d) => d.id); },
    setDest(id: string) { pickDest(active, id); },
    coopOn(on: boolean) { if (on !== coop) setCoop(on); },
    /** One shot from the active player, as if the trigger had been pulled. */
    fire() { pull(active, false); },
    /** The bunker: every floor with its origin and where its lift cabin is, and the garage end of the lift. */
    get floors() { return BUNKER.floors.map((f) => { const st = stops[f.id]!; return { id: f.id, label: f.label, name: f.name, x: f.x, y: f.y, z: f.z, h: f.h, lift: { x: st.x, y: st.y, z: st.z, yaw: st.yaw } }; }); },
    get garageLift() { const st = stops[0]!; return { x: st.x, y: st.y, z: st.z, yaw: st.yaw }; },
    /** Puts the active hero (and the companion) in the lift at floor id (0 is the garage), as a ride would. */
    goFloor(id: number) { if (stops[id]) { actors[active]!.lift = null; arriveLift(active, id); } },
    /** What the lift is doing for each hero: null, the picker ('pick', with the level lit) or a ride. */
    get lifts() { return actors.map((a) => a.lift && { phase: a.lift.phase, from: a.lift.from, sel: a.lift.sel, shown: a.lift.shown }); },
    get gates() { return gates.map((g) => ({ name: g.name, x: g.x, y: g.y, z: g.z })); },
    /** Each player's open portal ends (null where one is not open) and what the sign over each says. */
    get ends() { return actors.map((a) => ({ a: a.pair.a && { x: a.pair.a.x, y: a.pair.a.y, z: a.pair.a.z, label: endLabel(a, 'a') }, b: a.pair.b && { x: a.pair.b.x, y: a.pair.b.y, z: a.pair.b.z, label: endLabel(a, 'b') } })); },
    get devices() { return { pads: pads.names, p1: assign.p1, p2: assign.p2, sharedKeys: assign.sharedKeys }; },
    /** Where each seat's camera is, what it turns about, and how far it has been squeezed in. */
    get cams() { return seats.map((s) => ({ eye: s.cam.eye.toArray(), pivot: s.cam.pivot.toArray(), reach: s.cam.reach, yaw: s.cam.yaw, pitch: s.cam.pitch, view: s.cam.firstPerson ? 'first' : 'chase' })); },
    get shots() { return shots.map((s) => ({ kind: s.kind, x: s.x, y: s.y, z: s.z })); },
    /** How many explosions there have been, and where every ride and front door is. */
    get blasts() { return blasts; },
    /** How many windows light up after dark. */
    get litWindows() { return windowGlow.count; },
    /** The town's lights: how far on (0..1), how many lamp pools, porch and shop-front pools, and cars lit this frame. */
    get lights() { return { on: lightsOn(dayTime), lamps: lampGlow.lamps, fronts: lampGlow.extras, windows: windowGlow.count, cars: carLights?.shown ?? 0, glowing: lampGlow.mesh.visible }; },
    /** How many pieces of indoor furniture have a shade patch under them. */
    get floorShades() { return floorShade.count; },
    /** The scene itself, for poking at from the console. */
    scene,
    get camera() { return seats[0]!.cam.camera; },
    get rides() { return vehicles.filter((v) => !inLimbo(v)).map((v) => ({ kind: v.kind, x: v.body.x, y: v.body.y, z: v.body.z, yaw: v.yaw, speed: v.speed, health: v.health, riders: v.riders.length, len: VEHICLES[v.kind].len ?? v.body.r * 2, wide: VEHICLES[v.kind].wide ?? v.body.r * 2, h: v.body.h })); },
    /** The cars driving about (by id), the parked ones that can be driven off, and what the nearest car to player i would be called. */
    get cars() { return traffic.cars(); },
    get parkedCars() { return [...parkedByBody.values()].filter((p) => p.runs).map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, kind: p.kind })); },
    streetCar(i: number) { const c = streetCar(actors[i]!.p.body); return c && { kind: c.kind, parked: !!c.parked, id: c.id }; },
    /** Named places (town, castle) and the pocket worlds, for getting about in tests. */
    get places() { return world.places.map((p) => ({ name: p.name, x: p.x, y: p.y ?? world.ground(p.x, p.z), z: p.z })); },
    get worlds() { return DIMENSIONS.map((d) => ({ name: d.name, x: d.x, z: d.z, half: d.half })); },
    get doors() { return world.doors.map((d) => ({ name: d.name ?? '', x: d.x, z: d.z, yaw: d.yaw })); },
    get homes() { return world.homes.map((d) => ({ x: d.x, z: d.z, yaw: d.yaw })); },
    /** Outdoor seats (benches, mostly): where they are and which way they face. */
    get benches() { return world.seats.filter((d) => !d.inside && !d.name).map((d) => ({ x: d.x, z: d.z, yaw: d.yaw })); },
    /** True if player i has a roof or a ceiling over their head. */
    indoors(i: number) { const b = actors[i]!.p.body; return !!raycast(b.x, b.y + b.h + 0.05, b.z, 0, 1, 0, 14, index); },
    /** True on a carriageway (or within a metre of one): where the traffic drives. */
    road(x: number, z: number) { return onRoad(x, z, 1); },
    /** Puts a creature on the ground at (x, z), as the game itself would. */
    /** Stands a creature at (x, z); returns its id for npc(). */
    spawn(kind: NpcKind, x: number, z: number) { const n = spawnNpc(kind, x, z, C.red, 0); n.wait = 60; return npcs.indexOf(n); },
    /** One creature by the id spawn() gave. */
    npc(id: number) { const n = npcs[id]; return n ? { kind: n.kind, x: n.body.x, y: n.body.y, z: n.body.z, health: n.health, dead: n.dead, rag: n.rag ? (n.rag.rest ? 'lying' : 'flying') : null } : null; },
    /** Parked cars (their bodies). */
    get parked() { return index.all.filter((b) => b.tag === 'car').map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d })); },
    /** The moving cars' boxes right now. */
    get traffic() { return index.all.filter((b) => b.tag === 'traffic').map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.w, d: b.d })); },
    get seats() { return seats.filter((s) => s.hud.el.style.display !== 'none').length; },
    get paused() { return paused; },
    /** The live creature nearest player i: what it is and where. */
    nearest(i: number, kind?: NpcKind) { const b = actors[i]!.p.body; let best: Npc | null = null, d = Infinity; for (const n of npcs) { if (n.dead || n.driven || (kind && n.kind !== kind)) continue; const dd = Math.hypot(n.body.x - b.x, n.body.z - b.z); if (dd < d) { d = dd; best = n; } } return best && { kind: best.kind, x: best.body.x, y: best.body.y + best.body.h / 2, z: best.body.z, dist: d, health: best.health }; },
    /** Points the active player's camera so the crosshair is on (x, y, z). */
    aimAt(x: number, y: number, z: number) { const seat = seatOf(active); for (let k = 0; k < 4; k++) { frameCam(seat, active, 0); const e = seat.cam.pivot, dx = x - e.x, dy = y - e.y, dz = z - e.z; seat.cam.yaw = Math.atan2(dx, dz); seat.cam.pitch = -Math.atan2(dy, Math.hypot(dx, dz)); } },
    /** Solid blocks whose box overlaps the upright box of half-width r at (x, y..y+h, z): what stands in a hero's way there. */
    solidAt(x: number, y: number, z: number, r = 0.3, h = 1.9) { let n = 0; index.query(x - r, x + r, z - r, z + r, (b) => { if (Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r && b.y + b.h / 2 > y + 0.5 && b.y - b.h / 2 < y + h) n++; }); return n; },
  };

  // Without a graphics card frames are slow: let the simulation catch up further so the game keeps real time.
  createFixedLoop({
    step: () => { const t = performance.now(); step(); cost.acc += performance.now() - t; },
    render: (alpha, frameSeconds) => {
      const t = performance.now();
      render(alpha, frameSeconds);
      cost.step += (cost.acc - cost.step) * 0.1; cost.render += (performance.now() - t - cost.render) * 0.1; cost.frame += (frameSeconds * 1000 - cost.frame) * 0.1; cost.acc = 0;
    },
    dt: DT, maxFrameSeconds: lite ? 0.6 : 0.1,
  }).start();
}
