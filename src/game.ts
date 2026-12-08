import * as THREE from 'three';
import { Sound, type Mood } from './audio/sound';
import { createFixedLoop } from './core/loop';
import { Rng } from './core/rng';
import { KEYS_P1, KEYS_P2, KEYS_PAD, Keyboard, PAD, Pads, anyInput, assignPads, clearOneShots, emptyControls, lockPointer, merge, type Controls, type KeyNames } from './input/input';
import { ChaseCam } from './render/camera';
import { OUTFITS, animateCharacter, buildCharacter, type CharacterRig } from './render/characters';
import { createFx } from './render/fx';
import { buildShot, buildWeapon } from './render/weapons';
import { DAY_LENGTH, applyTimeOfDay } from './render/daynight';
import { NPC_VARIANTS, PAINTS, animateNpc, animateVehicle, buildNpc, buildVehicle, type NpcRig, type VehicleRig } from './render/props';
import { InkPass } from './render/ink';
import { buildLampGlow } from './render/lampGlow';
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
import { NPC_SPEC, createNpc, hurtNpc, separate, stepNpc, type Npc, type NpcKind } from './sim/npc';
import { BASE_STATS, BODY_SIZE, createPlayer, followIntent, stepPlayer, type Intent, type Player } from './sim/player';
import { PAIR_ID, PORTAL_COOLDOWN, createHints, createPair, destinationIndex, exitPortal, farEnd, findDestination, findEntry, hintOnArrive, hintOnFire, listDestinations, nextDestination, opensBothEnds, place, tryTeleport, type Arrival, type HintState, type Portal, type PortalPair } from './sim/portals';
import { CHAPTERS, STORY_REV, advanceStory, currentBeat, newStory, nextBeat, restoreStory, type StoryState } from './sim/story';
import { onRoad } from './sim/life';
import { createLife } from './systems/life';
import type { GameCtx, System } from './systems/system';
import { createTraffic } from './systems/traffic';
import { createWizards } from './systems/wizards';
import { VEHICLES, createVehicle, nearestVehicle, stepVehicle, type Drive, type Vehicle } from './sim/vehicles';
import { BlockIndex, type Block } from './world/blocks';
import { CASTLE } from './world/castle';
import { DIMENSIONS, dimensionAt } from './world/dimensions';
import { HOUSE_FLOOR, SPAWN } from './world/house';
import { C } from './world/palette';
import { CRAG, HILL, LAKE, buildWorld } from './world/town';
import { SeatHud, Shell, type WheelEntry } from './ui/hud';
import { Minimap } from './ui/minimap';
import { clearSave, loadSave, storeSave } from './ui/storage';

const DT = 1 / 60;
/** Lamplight: what a lit room is washed in after dark. */
const INDOOR_LIGHT = new THREE.Color(0xfff0d6), INDOOR_BOUNCE = new THREE.Color(0x9a8c7c);
const NAMES = { mick: 'Mick', forty: 'Forty' } as const;
/** Each player's own portal colour, for a pair they place end by end. */
const PORTAL_COLORS = [0xff8a3d, 0x9b6cff];
/** A door to a dialled place opens no further than this from the gun, metres: on whatever the shot hits first, else on the ground there. */
const DOOR_REACH = 6;
/** How far the crosshair reaches when nothing is under it, metres. */
const AIM_RANGE = 160;
/** Creatures further than this from a camera are not drawn (people sitting or flying are, from much further: they are scenery). */
const NPC_DRAW = 85;
/** How each other world shows on the destination wheel and on its gate. */
const WORLD_LOOK: Record<string, { color: number; blurb: string }> = {
  'Candy Wasteland': { color: 0xff6fb0, blurb: 'Sugar dunes and a river of syrup' },
  'Upside-Down Mall': { color: 0xb6f25c, blurb: 'Closed for ever. Mind the staff' },
  'Low-Gravity Moon': { color: 0x9fc4ff, blurb: 'Big jumps, slow falls' },
};
/** The three standing gates on the home lot: a row down the east edge of the driveway, facing it, one per world. */
const GATE_ROW = { x: 19.3, z: [8.1, 11.3, 14.5], yaw: -Math.PI / 2 } as const;
/** Where "Home" on the destination wheel opens, and where a world's teal gate lets you out: the front lawn, looking at the street. */
const HOME: Arrival = { name: 'Home', x: 0.5, y: 0, z: 11.5, yaw: 0, blurb: 'The front lawn', color: C.teal };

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
  /** Arm pose: how long the gun stays up, the kick of the last shot, and the aim's elevation. */
  aimT: number; aim: number; recoil: number; aimPitch: number; swing: number;
  fireHeld: boolean; nextEnd: 'a' | 'b';
  held: THREE.Group | null; heldId: WeaponId | null;
  /** Being pulled into a portal (t < TRANSIT_IN) and popping out of the other side after. */
  transit: Transit | null;
  /** The weapon wheel or the destination wheel, while its button is held. */
  wheel: Wheel | null;
}

interface Transit { t: number; sx: number; sy: number; sz: number; px: number; py: number; pz: number; color: number; out: boolean; via: 'pair' | 'dial' | 'gate'; arrive: () => number | null }
const TRANSIT_IN = 0.34, TRANSIT_OUT = 0.3;
const SPEAKERS = { mick: 'Mick', forty: 'Forty', radio: 'Radio' } as const;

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
  const kit = buildScene(world);
  const scene = kit.scene;
  const worldMesh = new WorldMesh(world.blocks);
  worldMesh.group.name = 'world';
  scene.add(worldMesh.group);
  const lampGlow = buildLampGlow(world.blocks, world.ground);
  scene.add(lampGlow.mesh);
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
    return { name, x: pl.x, y: pl.y ?? world.ground(pl.x, pl.z), z: pl.z, yaw, blurb };
  };
  const dests = listDestinations(
    HOME,
    DIMENSIONS.map((d) => ({ name: d.name, x: d.arrive.x, y: d.arrive.y, z: d.arrive.z, yaw: Math.PI, ...(WORLD_LOOK[d.name] ?? { color: C.pink, blurb: 'Another world' }) })),
    [
      travel('Main Street', 'Diner', -Math.PI / 2, 'Downtown, outside the diner', -58, 31),
      { name: CASTLE.name, ...CASTLE.arrive, blurb: 'The wizard school on the crag' },
      travel('Observatory', 'Observatory', Math.PI, 'Top of the hill', HILL.x, HILL.z),
      travel('Lake pier', 'Lake pier', -Math.PI / 2, 'Down by the water', LAKE.x + 44, LAKE.z),
      travel('Junkyard', 'Junkyard', 0, 'Scrap, and what guards it', 150, 124),
    ],
  );

  // --- The two heroes ----------------------------------------------------
  const actors: Actor[] = (['mick', 'forty'] as const).map((id, i) => {
    const p = createPlayer(id, SPAWN.x + i * 1.5, SPAWN.y, SPAWN.z - i);
    const rig = buildCharacter(id, outfit);
    rig.root.name = `hero:${id}`;
    scene.add(rig.root);
    const inv = save?.inventories[i] ?? createInventory();
    grantWeapon(inv, 'wrench'); // saves from before the wrench existed
    return {
      p, rig, inv, effects: [], mod: modify(BASE_STATS[id], []), riding: -1, pair: createPair(), portalCd: 0,
      dest: findDestination(dests, save?.dests?.[i] ?? PAIR_ID).id, linked: PAIR_ID, pairColor: PORTAL_COLORS[i]!, exitYaw: 0, hints: createHints(),
      blocked: false, place: 'Garage lab', dim: '', wasGrounded: true,
      aimT: 0, aim: 0, recoil: 0, aimPitch: 0, swing: 0, fireHeld: false, nextEnd: 'a', held: null, heldId: null, transit: null, wheel: null,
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
  ];
  let vehicleRigs: VehicleRig[] = vehicles.map((v) => buildVehicle(v.kind, paint));
  vehicleRigs.forEach((r, i) => { r.root.name = `ride:${vehicles[i]!.kind}`; scene.add(r.root); });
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
  const standClear = (vi: number): void => {
    const blk = rideBlocks[vi]!;
    for (const a of actors) {
      const b = a.p.body;
      if (a.riding >= 0 || b.y >= blk.y + blk.h / 2 - 0.05 || b.y + b.h <= blk.y - blk.h / 2) continue;
      const px = blk.w / 2 + b.r + 0.02 - Math.abs(b.x - blk.x), pz = blk.d / 2 + b.r + 0.02 - Math.abs(b.z - blk.z);
      if (px <= 0 || pz <= 0) continue;
      if (px < pz) b.x += (b.x < blk.x ? -px : px); else b.z += (b.z < blk.z ? -pz : pz);
    }
  };
  vehicles.forEach((_, vi) => park(vi));

  // --- Portals: each gun's pair, and the standing gates -------------------
  const makePortalMesh = (color: number): THREE.Group => {
    const g = makePortal(color);
    g.visible = false;
    scene.add(g);
    return g;
  };
  const portalMeshes = actors.map((_, i) => ({ a: makePortalMesh(PORTAL_COLORS[i]!), b: makePortalMesh(PORTAL_COLORS[i]!) }));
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
  const hall = world.places.find((pl) => pl.name === 'Great Hall');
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
  const addGate = (name: string, x: number, z: number, yaw: number, color: number, arrive: Gate['arrive']): void => {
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
    gates.push({ name, x: spot.x, y: spot.y + 1.45, z: spot.z, color, mesh, arrive });
  };
  const land = (i: number, x: number, y: number, z: number): void => {
    const b = actors[i]!.p.body;
    b.x = x; b.y = y + 0.4; b.z = z; b.vx = b.vz = 0; b.vy = 4.5;
  };
  // On the home lot one gate per world; in every world a teal gate by the arrival point that leads back to the driveway.
  DIMENSIONS.forEach((d, k) => {
    addGate(d.name, GATE_ROW.x, GATE_ROW.z[k % GATE_ROW.z.length]!, GATE_ROW.yaw, WORLD_LOOK[d.name]?.color ?? C.pink, (i) => { land(i, d.arrive.x + (i ? 1.4 : -0.2), d.arrive.y, d.arrive.z - 1.5); return Math.PI; });
    addGate('Home', d.arrive.x - 6, d.arrive.z + 6, Math.PI / 4, C.teal, (i) => { land(i, HOME.x + (i ? 1.3 : -1.3), HOME.y, HOME.z + 3); if (controlled(i)) say(i, 'Home again'); return HOME.yaw ?? 0; });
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
      vehicleRigs = vehicles.map((v) => buildVehicle(v.kind, paint));
      vehicleRigs.forEach((r) => scene.add(r.root));
      return paint;
    },
    onReset: () => { wiped = true; clearSave(); location.reload(); },
  }, sound.volume, { outfit, paint });
  const seats: Seat[] = [0, 1].map(() => ({ cam: new ChaseCam(), hud: new SeatHud(shell.seats), c: null, pad: false }));
  // What a lens can end up inside although nobody bumps into it: door leaves, hanging lamps, fans, signs. Not flat decals,
  // not thin wires and trim, not tree crowns (a camera may pass through leaves).
  const fixtures = new BlockIndex(world.blocks.filter((k) => {
    if (!k.ghost || k.h < 0.08 || (!k.inside && k.w * k.h * k.d > 2)) return false;
    const [, mid] = [k.w, k.h, k.d].sort((p, q) => p - q);
    return mid! >= 0.35;
  }).map((k) => ({ ...k, ghost: false })));
  for (const st of seats) st.cam.fixtures = fixtures;
  seats[0]!.cam.yaw = 0; // look out of the garage door towards the street
  const minimap = new Minimap(ui, world);

  const seatOf = (actor: number): Seat => seats[coop ? actor : 0]!;
  const controlled = (actor: number): boolean => coop || actor === active;
  const say = (i: number, text: string, seconds?: number): void => seats[coop ? i : 0]!.hud.say(text, seconds);
  /** The key or button names this seat's player is using right now, for prompts and hints. */
  const keysOf = (si: number): KeyNames => (seats[si]!.pad ? KEYS_PAD : si === 1 && assign.sharedKeys ? KEYS_P2 : KEYS_P1);
  const worldHint = (i: number): string => `Hold ${keysOf(coop ? i : 0).dest} to pick another world`;
  /** Story lines and briefs name player one's key for the destination wheel; this puts in the one this seat's player has. */
  const inKeys = (si: number, text: string): string => (keysOf(si) === KEYS_P1 ? text : text.replace(/(hold) Z/gi, `$1 ${keysOf(si).dest}`));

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
    if (!on) { seats[0]!.hud.say(`Solo: ${keysOf(0).swap} switches character`); return; }
    // With a player on each hero nobody can "switch character": the job that asks for it counts as done.
    emit({ type: 'swap' });
    // Said last, so it is what stays on screen: who has which half and which device.
    seats[0]!.hud.say(`Mick, left half: ${assign.pads[0] >= 0 ? `keyboard and mouse, or the ${pads.names[assign.pads[0]]}` : 'keyboard and mouse'}`, 7);
    seats[1]!.hud.say(assign.sharedKeys ? 'Forty, right half: I J K L move · U O turn · Enter fire · N jump. Or plug in a controller' : `Forty, right half: the ${pads.names[assign.pads[1]]}`, 9);
  };
  /** A pad arrived or left: hand the devices out again and say what changed. */
  const padsChanged = (added: string[], removed: string[]): void => {
    const held = p2Pad;
    syncPlayers();
    if (!shell.started) return;
    if (added.length) {
      const name = added[added.length - 1]!;
      if (!coop) seats[0]!.hud.say(pads.names.length > 1 ? `${name} connected: press Start on it to join as Forty` : `Controller connected: press 2 for two players`, 6);
      else if (held < 0) seats[1]!.hud.say('Player two now has the controller', 6);
      if (coop && assign.pads[0] >= 0) seats[0]!.hud.say(`Player one can use the ${pads.names[assign.pads[0]]} too`, 5);
    } else if (removed.length && coop) {
      if (p2Pad === held) seats[0]!.hud.say(`${removed[0]} unplugged: player one is on keyboard and mouse`, 5);
      else seats[1]!.hud.say(assign.sharedKeys ? 'Controller unplugged: player two is on the keyboard (I J K L, U O, Enter)' : 'Controller unplugged: player two has the other one', 6);
    } else if (removed.length) seats[0]!.hud.say(`${removed[0]} unplugged`, 4);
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
    for (const [id, n] of Object.entries(done.reward.items ?? {}) as [ItemId, number][]) got.push(`${n}× ${ITEMS[id].name}`);
    if (done.reward.weapon) got.push(WEAPONS[done.reward.weapon].name);
    if (done.reward.unlock) { unlocks.push(done.reward.unlock); got.push(`new ${done.reward.unlock.replace(':', ': ')} (pause menu)`); }
    sound.play('win');
    seats.forEach((s) => s.hud.say(`Done: ${done.title}! You get ${got.join(', ')}`, 5));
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
    emit: (e) => emit(e),
    say: (text, seconds) => seats.forEach((st, k) => { if (coop || k === 0) st.hud.say(text, seconds); }),
    noises,
  };
  const systems: System[] = [createLife(ctx), createTraffic(ctx), createWizards(ctx)];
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
    const b = a.p.body;
    b.x = v.body.x + Math.cos(v.yaw) * -(v.body.r + 0.8) * (i === 0 ? 1 : -1);
    b.z = v.body.z + Math.sin(v.yaw) * (v.body.r + 0.8) * (i === 0 ? 1 : -1);
    b.y = v.body.y + 0.3;
    b.vx = b.vy = b.vz = 0;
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
  };
  /**
   * Keeps a body on the map it is on: inside the town's bounds, or on the island of the pocket world it is nearest to
   * (an island ends in a sheer drop into nothing; one step past it used to count as "the town" and land you at its east edge).
   * True if a pocket world's edge stopped it.
   */
  const keepIn = (b: { x: number; z: number; vx: number; vz: number }): boolean => {
    if (b.x < world.bounds.maxX + 300) {
      const e = world.bounds;
      b.x = Math.max(e.minX + 2, Math.min(e.maxX - 2, b.x)); b.z = Math.max(e.minZ + 2, Math.min(e.maxZ - 2, b.z));
      return false;
    }
    let d = DIMENSIONS[0]!;
    for (const o of DIMENSIONS) if (Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(d.x - b.x, d.z - b.z)) d = o;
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
    say(i, 'The edge of this world: nothing out there. The teal gate leads home', 4);
  };
  const respawn = (i: number, why: string): void => {
    const a = actors[i]!;
    if (a.riding >= 0) leave(i);
    a.transit = null;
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
    // On a ride the view sits up and to the right of the riders, as it does on foot: the crosshair is on the road ahead, not on a head.
    if (v) { const sp = VEHICLES[v.kind]; seat.cam.update(v.body.x, v.body.y + sp.seatY + 0.9, v.body.z, dt, index, world.ground, sp.camDist, sp.camShoulder ?? 0.9, sp.camLift ?? 0.6); return; }
    // A taller hero gets a little more room; a shrunk or bulked one keeps the same picture at their size.
    const s = Math.max(0.6, Math.min(2.4, a.mod.stats.scale));
    seat.cam.update(b.x, b.y + b.h, b.z, dt, index, world.ground, (3.6 + 1.1 * BODY_SIZE[a.p.id].h) * s, 0.55 * s, 0.25 * s);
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
    let sx = b.x - Math.cos(seat.cam.yaw) * side, sy = b.y + b.h * (a.p.id === 'forty' ? 0.58 : 0.72), sz = b.z + Math.sin(seat.cam.yaw) * side;
    let dx = tx - sx, dy = ty - sy, dz = tz - sz, len = Math.hypot(dx, dy, dz);
    // Something low stands between hand and target that the eye sees over (a counter, a fence): fire along the line of sight instead.
    if (len < 0.3 || raycast(sx, sy, sz, dx / len, dy / len, dz / len, len - 0.3, index)) {
      sx = eye.x; sy = eye.y; sz = eye.z;
      dx = aimDir.x * far; dy = aimDir.y * far; dz = aimDir.z * far; len = far;
    }
    const dir = launchDirection(dx, dy, dz, spec.speed, spec.gravity);
    const color = id === 'portal' ? (opensBothEnds(a.dest) ? findDestination(dests, a.dest).color : PORTAL_COLORS[i]!) : spec.color;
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
    say(i, d.kind === 'pair' ? 'Portal gun: linked pair. Fire twice, then walk into either door' : `Portal gun: ${d.name}. Fire once and walk in`, 4);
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
    if (change.unsupported.length && shell.started) seats[0]!.hud.say(`${change.unsupported[0]}: the browser does not report this controller's layout, so it cannot be used. Try Chrome, or connect it another way`, 8);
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
        seats[0]!.hud.say('Player two: press Start again to join as Forty', 6);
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
    time += DT;
    dayTime = (dayTime + DT / DAY_LENGTH) % 1;

    if (!coop && seats[0]!.c!.swap) {
      active = 1 - active;
      const a = actors[active]!;
      const v = vehicles[a.riding];
      if (v && v.riders[0] !== active) v.riders.reverse(); // whoever you play takes the wheel
      actors[1 - active]!.wheel = null;
      sound.play('swap');
      say(active, `Now playing ${NAMES[a.p.id]}`);
      emit({ type: 'swap' });
    }

    let worldSpeed = 1;
    const drives: (Drive | null)[] = vehicles.map(() => null);
    actors.forEach((a, i) => {
      const seat = seatOf(i);
      const c = controlled(i) ? seat.c ?? emptyControls() : emptyControls();
      const open = c.wheel ? 'weapon' : c.destWheel ? 'portal' : null;
      if (controlled(i) && !open) seat.cam.look(c.lookX, c.lookY);
      const f = seat.cam.forward();
      const mine: Intent = { mx: f.x * c.moveY - f.z * c.moveX, mz: f.z * c.moveY + f.x * c.moveX, jump: c.jump, sprint: c.sprint };
      const b = a.p.body;

      // Timers and what the snacks are doing to you.
      for (const id of tickEffects(a.effects, DT)) say(i, `${ITEMS[id].name} wore off`);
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
          else if (w.sel !== w.from) say(i, selectWeapon(a.inv, WEAPON_IDS[w.sel]!) ? WEAPONS[a.inv.weapon].name : 'Not found yet');
        }
        if (c.useItem) {
          const id = takeItem(a.inv);
          if (id) { addEffect(a.effects, id); sound.play('gulp'); say(i, `${ITEMS[id].name}: ${ITEMS[id].blurb}`); emit({ type: 'item', id }); } else say(i, `No ${ITEMS[a.inv.item].name} left`);
        }
        if (c.interact) {
          if (a.riding >= 0) {
            const v = vehicles[a.riding]!;
            leave(i);
            if (!coop) for (const r of [...v.riders]) leave(r);
          } else {
            const vi = nearestVehicle(vehicles, b.x, b.y, b.z);
            if (vi >= 0) board(i, vi);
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
        if (v.riders[0] === i && controlled(i)) drives[a.riding] = { mx: mine.mx, mz: mine.mz, throttle: c.moveY, steer: c.moveX, up: c.up, down: c.down, jump: c.jump, boost: c.sprint };
        if (v.riders[0] === i && controlled(i) && v.kind === 'saucer') beaming[a.riding] = c.fire;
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
      const intent = controlled(i) ? mine : followIntent(a.p, actors[active]!.p, a.blocked, heelSpot());
      const res = stepPlayer(a.p, intent, a.mod.stats, DT, index, world.ground);
      a.blocked = res.hitWall;
      // Nobody is walked through: a body in the way stops a hero, and gives a little if it can.
      separate(b, npcs, index);
      if (a.mod.stats.smash) {
        for (const blk of res.touched) {
          if (!blk.breakable || !index.has(blk)) continue;
          index.remove(blk); worldMesh.hide(blk);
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
        if (Math.hypot(lead.x - b.x, lead.z - b.z) > 30 || Math.abs(lead.y - b.y) > 14) { const h = heelSpot() ?? { x: lead.x - f.x * 2, z: lead.z - f.z * 2 }; b.x = h.x; b.z = h.z; b.y = lead.y + 0.5; b.vy = 0; }
      }
    });

    // Rides: driven ones follow their driver, the rest coast to a stop.
    vehicles.forEach((v, vi) => {
      const far = actors.every((a) => Math.hypot(a.p.body.x - v.body.x, a.p.body.z - v.body.z) > 150);
      if (far && !v.riders.length) return;
      if (!v.riders.length) {
        // Parked: it only needs a step while it is still rolling, or settling out of the air.
        const vb = v.body;
        beaming[vi] = false;
        if (vb.grounded && Math.abs(vb.vx) + Math.abs(vb.vz) < 0.02 && Math.abs(v.speed) < 0.02) return;
        unpark(vi);
        stepVehicle(v, null, DT, index, world.ground);
        park(vi);
        return;
      }
      stepVehicle(v, drives[vi]!, DT, index, world.ground);
      if (keepIn(v.body)) edge(v.riders[0]!);
      vehicleCd[vi] = Math.max(0, vehicleCd[vi]! - DT);
      v.riders.forEach((r, seatNo) => {
        const b = actors[r]!.p.body;
        // Side by side in a car or a saucer; one behind the other astride a glorp or a broom.
        const tandem = v.kind === 'glorp' || v.kind === 'broom';
        const side = VEHICLES[v.kind].seats > 1 && !tandem ? (seatNo === 0 ? -0.45 : 0.45) : 0;
        const back = v.kind === 'glorp' ? (seatNo === 0 ? 0.2 : -0.6) : v.kind === 'broom' ? (seatNo === 0 ? 0.28 : -0.42) : v.kind === 'car' ? 0.1 : 0;
        b.x = v.body.x + Math.cos(v.yaw) * -side + Math.sin(v.yaw) * back;
        b.z = v.body.z + Math.sin(v.yaw) * side + Math.cos(v.yaw) * back;
        b.y = v.body.y + VEHICLES[v.kind].seatY;
        b.vx = v.body.vx; b.vz = v.body.vz; b.vy = 0; b.grounded = true;
        actors[r]!.p.facing = v.yaw;
      });
      if (v.kind === 'saucer' && v.riders.length) emit({ type: 'altitude', metres: v.body.y - world.ground(v.body.x, v.body.z) });
      if (!beaming[vi] || !v.riders.length) beaming[vi] = false;
    });

    // Portals: both guns' pairs and every gate work for everyone on foot; pairs also swallow whatever is being driven.
    actors.forEach((a, i) => {
      if (a.riding >= 0 || a.portalCd > 0 || a.transit) return;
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
      if (hit) {
        const a = actors[hit.hit]!;
        a.p.health -= hit.damage * (has(a.effects, 'bulk') ? 0.4 : 1);
        seatOf(hit.hit).hud.flashHurt();
        if (controlled(hit.hit)) seatOf(hit.hit).cam.shake = Math.max(seatOf(hit.hit).cam.shake, 0.45);
        sound.play('hurt');
        if (a.p.health <= 0) respawn(hit.hit, 'Ouch. Patched up back at the lab.');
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
          say(owner, `Door to ${d.name} open. Walk in`, 4);
        } else if (!(end === 'a' ? a.pair.b : a.pair.a)) {
          say(owner, `One end open. Fire again for the other end, then walk in.${hintOnFire(a.hints, d.id) ? ` ${worldHint(owner)}.` : ''}`, 6);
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
          say(i, `Stardust: ${stars}`);
        } else if (pk.kind === 'weapon') {
          for (const o of actors) grantWeapon(o.inv, pk.wid!);
          selectWeapon(a.inv, pk.wid!);
          pk.gone = Infinity;
          seats.forEach((st, si) => st.hud.say(`Found the ${WEAPONS[pk.wid!].name}: ${WEAPONS[pk.wid!].blurb}. Hold ${keysOf(si).weapon} for the wheel.`, 5));
          sound.play('win');
          emit({ type: 'weapon', id: pk.wid! });
          persist();
        } else if (pk.kind === 'health') {
          if (a.p.health > 99) continue;
          a.p.health = Math.min(100, a.p.health + 45); pk.gone = 60;
        } else {
          a.inv.items[pk.id]++; pk.gone = 45;
          if (a.inv.items[a.inv.item] === 0) a.inv.item = pk.id;
          say(i, `Picked up ${ITEMS[pk.id].name}`);
        }
        sound.play('pickup');
      }
      const here = world.places.find((pl) => Math.hypot(pl.x - b.x, pl.z - b.z) < 14);
      if (here && a.place !== here.name) { a.place = here.name; if (controlled(i)) { say(i, here.name); emit({ type: 'place', name: here.name, shop: isShop(here) }); } } else if (!here && a.place && !world.places.some((pl) => pl.name === a.place && Math.hypot(pl.x - b.x, pl.z - b.z) < 30)) a.place = '';
      if (a.riding < 0 && !a.transit && keepIn(b)) edge(i);
      const dim = dimensionAt(b.x, b.z)?.name ?? '';
      if (dim !== a.dim) {
        const was = a.dim;
        a.dim = dim;
        if (dim && controlled(i)) { say(i, `Welcome to the ${dim}. The teal gate leads home.`, 4); emit({ type: 'dimension', name: dim }); } else if (was && controlled(i)) emit({ type: 'home' });
      }
      if (b.y < -60) respawn(i, 'The void spits you back out at the lab.');
    });
    for (const pk of pickups) if (pk.gone > 0 && pk.gone !== Infinity) pk.gone = Math.max(0, pk.gone - DT);

    // Story: spoken lines play one after another; a goal waits for the player.
    storyWait = Math.max(0, storyWait - DT);
    const beat = currentBeat(story);
    if (beat && 'say' in beat && storyWait === 0) {
      const secs = Math.max(2.6, beat.say.length * 0.065);
      seats.forEach((st, k) => { if (coop || k === 0) st.hud.subtitle(SPEAKERS[beat.who], inKeys(k, beat.say), secs); });
      storyWait = secs + 0.4;
      nextBeat(story);
    }

    saveTimer += DT;
    if (saveTimer > 10) { saveTimer = 0; persist(); }
    endStep();
  };
  const beaming: boolean[] = vehicles.map(() => false);
  /** One-shot presses and mouse travel are spent by the first step that sees them. */
  const endStep = (): void => { for (const s of seats) if (s.c) clearOneShots(s.c); };

  // --- Drawing -----------------------------------------------------------
  const moodFor = (a: Actor): Mood => {
    if (a.dim === 'Candy Wasteland') return 'candy';
    if (a.dim === 'Upside-Down Mall') return 'mall';
    if (a.dim === 'Low-Gravity Moon') return 'moon';
    if (vehicles[a.riding]?.kind === 'saucer') return 'flight';
    const b = a.p.body;
    // Up the crag, or anywhere north of the town's edge, the academy's waltz takes over.
    if (b.z < -252 || Math.hypot(b.x - CRAG.x, b.z - CRAG.z) < CRAG.r) return 'castle';
    return b.x > -8.5 && b.x < 18.5 && b.z > -6.5 && b.z < 6.5 ? 'lab' : 'town';
  };
  /** The part of the map a point is in: a world's name, the nearest named place, or just the town. */
  const areaName = (x: number, z: number): string => {
    const d = dimensionAt(x, z);
    if (d) return d.name;
    let best = 'Wormhole Heights', bestD = 45;
    for (const pl of world.places) { const dd = Math.hypot(pl.x - x, pl.z - z); if (dd < bestD) { bestD = dd; best = pl.name; } }
    return best;
  };
  /** What the sign over one end of a pair says: where walking into it takes you. */
  const endLabel = (o: Actor, end: 'a' | 'b'): string | null => {
    const here = o.pair[end], there = o.pair[end === 'a' ? 'b' : 'a'];
    if (!here) return null;
    if (!there) return 'Not linked yet: fire again';
    if (o.linked !== PAIR_ID) return end === 'a' ? findDestination(dests, o.linked).name : `Back to ${areaName(there.x, there.z)}`;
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
    const here = a.dim, inHere = (x: number, z: number): boolean => (dimensionAt(x, z)?.name ?? '') === here;
    // Not the place they are standing in: that is no direction to go.
    if (!here) for (const pl of world.places) if (pl.name !== a.place) mark(pl.name, pl.x, pl.z);
    // The row of gates on the home lot is one landmark; a world's own gate is its way home.
    const gate = gates.find((g) => inHere(g.x, g.z));
    if (gate) mark(here ? 'Gate home' : 'World gates', gate.x, gate.z);
    for (const o of actors) for (const end of ['a', 'b'] as const) { const p = o.pair[end]; if (p && inHere(p.x, p.z)) mark(`Door: ${endLabel(o, end) ?? ''}`, p.x, p.z); }
    return out.sort((p, q) => p.dist - q.dist).slice(0, 8);
  };
  const weaponEntries = (a: Actor): WheelEntry[] => WEAPON_IDS.map((id) => ({ id, name: WEAPONS[id].name, blurb: WEAPONS[id].blurb, color: WEAPONS[id].color, owned: a.inv.weapons.includes(id) }));
  const destEntries = (i: number): WheelEntry[] => dests.map((d) => ({ id: d.id, name: d.name, blurb: d.blurb, color: d.kind === 'pair' ? PORTAL_COLORS[i]! : d.color, owned: true }));

  const render = (_alpha: number, frameSeconds: number): void => {
    for (const s of seats) s.c = null;
    actors.forEach((a) => {
      const rig = a.rig, b = a.p.body;
      const v = vehicles[a.riding];
      rig.root.position.set(b.x, b.y, b.z);
      rig.root.rotation.y = a.p.facing;
      rig.body.scale.setScalar(a.mod.stats.scale);
      animateCharacter(rig, a.p.walkPhase, v ? 0 : Math.hypot(b.vx, b.vz), !v && !b.grounded, time, { aim: v ? 0 : a.aim, pitch: a.aimPitch, recoil: a.recoil, swing: v ? 0 : a.swing });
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
        // Sitting: the body's feet are at the seat, so the model drops by the length of its own legs (Mick's are twice Forty's).
        const g = rig.fx?.gait, hip = g ? g.thigh + g.shin + g.ankle : 0.75, astride = v.kind === 'broom';
        rig.legL.rotation.set(astride ? -0.55 : -1.45, 0, astride ? 0.3 : 0);
        rig.legR.rotation.set(astride ? -0.55 : -1.45, 0, astride ? -0.3 : 0);
        if (rig.fx) rig.fx.kneeL.rotation.x = rig.fx.kneeR.rotation.x = astride ? 1.25 : 1.4;
        rig.root.position.y -= hip - (astride ? 0.14 : v.kind === 'glorp' ? 0.55 : 0.4);
      }
      // Brew makes you lean; turbo makes you blur forward.
      rig.body.rotation.z = Math.sin(time * 2.3) * 0.25 * strength(a.effects, 'brew');
      rig.body.rotation.x = 0.25 * strength(a.effects, 'turbo') * Math.min(1, Math.hypot(b.vx, b.vz) / 6);
    });
    vehicles.forEach((v, i) => {
      const rig = vehicleRigs[i]!;
      const hover = v.kind === 'board' ? 0.12 + Math.sin(time * 4 + i) * 0.05 : v.kind === 'saucer' ? Math.sin(time * 2 + i) * 0.08 : 0;
      rig.root.position.set(v.body.x, v.body.y + hover, v.body.z);
      rig.root.rotation.set(0, v.yaw, v.kind === 'saucer' || v.kind === 'board' ? -Math.sin(time * 1.5) * 0.04 : 0);
      for (const w of rig.spin) w.rotation.x = v.phase / 0.48;
      animateVehicle(rig, time, v.speed);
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
      rig.root.visible = !n.dead;
      if (n.dead) return;
      rig.root.position.set(n.body.x, n.body.y, n.body.z);
      rig.root.rotation.y = n.facing;
      rig.inner.scale.setScalar(n.scale);
      animateNpc(rig, n.pose, n.walkPhase, time);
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
      const tk = a.transit ? (a.transit.out ? 1 - a.transit.t / TRANSIT_OUT : a.transit.t / TRANSIT_IN) : 0;
      const fov = 62 + 14 * strength(a.effects, 'turbo') + Math.sin(time * 3) * 4 * strength(a.effects, 'drops') + 26 * Math.max(0, Math.min(1, tk));
      if (Math.abs(seat.cam.camera.fov - fov) > 0.05) { seat.cam.camera.fov = fov; seat.cam.camera.updateProjectionMatrix(); }
      frameCam(seat, ai, frameSeconds);
      seat.cam.camera.updateMatrixWorld();
      // Backed into a corner the lens ends up inside its own hero: leave them out of this view rather than look through a head.
      actors.forEach((o, k) => { o.rig.root.visible = !(k === ai && !v && seat.cam.reach < 1.15 * Math.max(0.6, a.mod.stats.scale)); });

      const dim = DIMENSIONS.find((d) => d.name === a.dim);
      if (dim) { kit.sky.set(dim.sky); (scene.fog as THREE.Fog).color.set(dim.sky); kit.sun.intensity = 1.7; kit.hemi.intensity = 1.2; lampGlow.set(0); } else {
        const dark = applyTimeOfDay(kit, dayTime);
        lampGlow.set(dark);
        // Under a roof the lights are on: whoever is indoors after dark sees the room, not a navy silhouette of it.
        const roofed = !!raycast(b.x, b.y + b.h + 0.05, b.z, 0, 1, 0, 14, index);
        const k = (indoorK[si] = Math.max(0, Math.min(1, indoorK[si]! + (roofed ? 1 : -1) * frameSeconds * 2.5))) * dark;
        if (k > 0.001) {
          kit.hemi.intensity += (Math.max(kit.hemi.intensity, 1.25) - kit.hemi.intensity) * k;
          kit.sun.intensity += (Math.max(kit.sun.intensity, 0.75) - kit.sun.intensity) * k;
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
      const reach = lite ? 0.3 : 1;
      worldMesh.cull(cp);
      npcs.forEach((n, k) => { npcRigs[k]!.root.visible = !n.dead && Math.hypot(n.body.x - cp.x, n.body.z - cp.z) < npcReach(n) * reach; });
      vehicles.forEach((vh, k) => { vehicleRigs[k]!.root.visible = Math.hypot(vh.body.x - cp.x, vh.body.z - cp.z) < (VEHICLES[vh.kind].flies ? 220 : 150) * reach; });
      for (const pk of pickups) if (pk.mesh.visible && Math.hypot(pk.x - cp.x, pk.z - cp.z) > 90 * reach) pk.mesh.visible = false;
      const x0 = coop ? (si * w) / 2 : 0, vw = coop ? w / 2 : w;
      // The outline pass draws the scene again: leave out what is too far for its line to show (clutter and furniture
      // past two thirds of their reach, creatures and pickups past 50 m), and put it back for the next view.
      ink.trim = (on) => {
        worldMesh.cull(cp, on ? 0.66 : 1);
        if (on) {
          npcs.forEach((n, k) => { const r = npcRigs[k]!.root; if (r.visible && n.pose !== 'fly' && Math.hypot(n.body.x - cp.x, n.body.z - cp.z) > 50) { r.visible = false; inkHid.push(r); } });
          for (const pk of pickups) if (pk.mesh.visible && Math.hypot(pk.x - cp.x, pk.z - cp.z) > 40) { pk.mesh.visible = false; inkHid.push(pk.mesh); }
        } else { for (const o of inkHid) o.visible = true; inkHid.length = 0; }
      };
      ink.render(scene, seat.cam.camera, x0, 0, vw, h);

      // Signs over every open door and standing gate, saying where it leads.
      actors.forEach((o, k) => { for (const end of ['a', 'b'] as const) { const p = o.pair[end]; tag(seat, `p${k}${end}`, endLabel(o, end), p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, 1.75); } });
      gates.forEach((g, k) => tag(seat, `g${k}`, g.name, g.x, g.y, g.z, 1.9));

      const m = MISSIONS[mission.index];
      const sb = currentBeat(story);
      const storyLine = sb && 'goal' in sb ? `<b>Story · ${CHAPTERS[story.chapter]!.title}</b><br>${inKeys(si, sb.goal)}${sb.count > 1 ? ` (${story.progress}/${sb.count})` : ''}<br>` : '';
      const wh = a.wheel;
      seat.hud.wheel(wh ? (wh.kind === 'weapon' ? weaponEntries(a) : destEntries(ai)) : null, wh?.sel ?? -1, wh?.kind ?? 'weapon');
      const near = a.riding < 0 ? nearestVehicle(vehicles, b.x, b.y, b.z) : -1;
      const gate = a.riding < 0 ? gates.find((g) => Math.hypot(g.x - b.x, g.z - b.z) < 4.5 && Math.abs(g.y - b.y) < 4) : undefined;
      const dest = findDestination(dests, a.dest);
      seat.hud.update({
        name: NAMES[a.p.id], health: a.p.health, energy: a.inv.energy, effects: a.effects,
        mission: storyLine ? `${storyLine.replace(/<br>$/, '')}<div style="margin-top:5px;opacity:.72;font-size:11px">Side job: ${m ? `${m.title}: ${inKeys(si, m.brief)}` : 'none left'}</div>` : m ? `<b>${m.title}</b><br>${inKeys(si, m.brief)}${m.goal > 1 ? ` (${mission.progress}/${m.goal})` : ''}` : `<b>All jobs done.</b><br>The town is yours. Stardust: ${stars}`,
        // Prompts are written with player one's keys; the HUD redraws them for a gamepad (pad) or for player two's keys (hints).
        hints: keysOf(si) === KEYS_P2 ? { use: KEYS_P2.use, item: KEYS_P2.item, weapon: KEYS_P2.weapon, dial: KEYS_P2.dest, ride: KEYS_P2.ride } : undefined,
        kit: `${ITEMS[a.inv.item].name} ×${a.inv.items[a.inv.item]}<br>${WEAPONS[a.inv.weapon].name}${a.inv.weapon === 'portal' ? `<br><small>dial: ${dest.name}</small>` : ''}`,
        prompt: v ? (VEHICLES[v.kind].flies ? `E: get off · Space: up · C: down${v.kind === 'saucer' ? ' · F: hold for the beam' : ''}` : 'E: get off') : near >= 0 ? `E: ride ${VEHICLES[vehicles[near]!.kind].label}` : gate ? `Walk in: ${gate.name}` : '',
        weaponId: a.inv.weapon, itemId: a.inv.item, itemCount: a.inv.items[a.inv.item], destination: dest.id, pad: seat.pad,
        compass: { yaw: seat.cam.yaw, marks: marksFor(a) },
      });
      seat.hud.trip({ drops: strength(a.effects, 'drops'), leaf: strength(a.effects, 'leaf'), brew, turbo: strength(a.effects, 'turbo') }, time);
    });
    actors.forEach((o) => (o.rig.root.visible = true));

    shell.setHelp(!coop && time < 60);
    const lead = actors[coop ? 0 : active]!;
    sound.setMood(moodFor(lead));
    sound.setTrip(strength(lead.effects, 'leaf'), Math.max(strength(lead.effects, 'brew'), strength(lead.effects, 'drops')));
    const lv = vehicles[lead.riding];
    sound.engine(lv ? lv.kind : null, lv ? Math.min(1, Math.hypot(lv.body.vx, lv.body.vz) / VEHICLES[lv.kind].maxSpeed) : 0);
    minimap.canvas.style.display = lead.dim ? 'none' : '';
    if (!lead.dim) {
      minimap.draw(lead.p.body.x, lead.p.body.z, seats[0]!.cam.yaw, [
        ...vehicles.map((v) => ({ x: v.body.x, z: v.body.z, color: v.kind === 'saucer' ? '#b8f24a' : '#ffffff', r: 5 })),
        ...npcs.filter((n) => !n.dead && NPC_SPEC[n.kind].hostile).map((n) => ({ x: n.body.x, z: n.body.z, color: '#e5484d', r: 4 })),
        ...actors.map((a, i) => ({ x: a.p.body.x, z: a.p.body.z, color: i === 0 ? '#ff8a3d' : '#23b5af', r: 8 })),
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

  // For browser tests: a peek at the simulation, and a way to skip long walks.
  (window as unknown as { __wh: unknown }).__wh = {
    get active() { return actors[active]!.p.id; },
    get coop() { return coop; },
    get mission() { return mission.index; },
    /** Time of day, 0 to 1 (midnight is 0): tests set it to look at the night. */
    get time() { return dayTime; },
    set time(t: number) { dayTime = ((t % 1) + 1) % 1; },
    get draw() { return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, views: coop ? 2 : 1, lite }; },
    get story() { return { ...story }; },
    give(id: WeaponId) { for (const a of actors) grantWeapon(a.inv, id); selectWeapon(actors[active]!.inv, id); },
    get npcs() { return npcs.filter((n) => !n.dead).length; },
    get players() { return actors.map((a) => ({ id: a.p.id, x: a.p.body.x, y: a.p.body.y, z: a.p.body.z, grounded: a.p.body.grounded, riding: vehicles[a.riding]?.kind ?? null, effects: a.effects.map((e) => e.id), dim: a.dim, portals: (a.pair.a ? 1 : 0) + (a.pair.b ? 1 : 0), weapon: a.inv.weapon, weapons: a.inv.weapons, transit: !!a.transit, dest: a.dest })); },
    warp(i: number, x: number, y: number, z: number) { const b = actors[i]!.p.body; b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; },
    look(yaw: number, pitch: number) { seats[0]!.cam.yaw = yaw; seats[0]!.cam.pitch = pitch; },
    /** The active player's portal destination id, and every id the wheel offers. */
    get dest() { return actors[active]!.dest; },
    get dests() { return dests.map((d) => d.id); },
    setDest(id: string) { pickDest(active, id); },
    coopOn(on: boolean) { if (on !== coop) setCoop(on); },
    /** One shot from the active player, as if the trigger had been pulled. */
    fire() { pull(active, false); },
    get gates() { return gates.map((g) => ({ name: g.name, x: g.x, y: g.y, z: g.z })); },
    /** Each player's open portal ends (null where one is not open) and what the sign over each says. */
    get ends() { return actors.map((a) => ({ a: a.pair.a && { x: a.pair.a.x, y: a.pair.a.y, z: a.pair.a.z, label: endLabel(a, 'a') }, b: a.pair.b && { x: a.pair.b.x, y: a.pair.b.y, z: a.pair.b.z, label: endLabel(a, 'b') } })); },
    get devices() { return { pads: pads.names, p1: assign.p1, p2: assign.p2, sharedKeys: assign.sharedKeys }; },
    /** Where each seat's camera is, what it turns about, and how far it has been squeezed in. */
    get cams() { return seats.map((s) => ({ eye: s.cam.eye.toArray(), pivot: s.cam.pivot.toArray(), reach: s.cam.reach, yaw: s.cam.yaw, pitch: s.cam.pitch })); },
    get shots() { return shots.map((s) => ({ kind: s.kind, x: s.x, y: s.y, z: s.z })); },
    /** How many explosions there have been, and where every ride and front door is. */
    get blasts() { return blasts; },
    /** The scene itself, for poking at from the console. */
    scene,
    get camera() { return seats[0]!.cam.camera; },
    get rides() { return vehicles.map((v) => ({ kind: v.kind, x: v.body.x, y: v.body.y, z: v.body.z })); },
    get doors() { return world.doors.map((d) => ({ name: d.name ?? '', x: d.x, z: d.z, yaw: d.yaw })); },
    get homes() { return world.homes.map((d) => ({ x: d.x, z: d.z, yaw: d.yaw })); },
    /** Outdoor seats (benches, mostly): where they are and which way they face. */
    get benches() { return world.seats.filter((d) => !d.inside && !d.name).map((d) => ({ x: d.x, z: d.z, yaw: d.yaw })); },
    /** True if player i has a roof or a ceiling over their head. */
    indoors(i: number) { const b = actors[i]!.p.body; return !!raycast(b.x, b.y + b.h + 0.05, b.z, 0, 1, 0, 14, index); },
    /** True on a carriageway (or within a metre of one): where the traffic drives. */
    road(x: number, z: number) { return onRoad(x, z, 1); },
    /** Puts a creature on the ground at (x, z), as the game itself would. */
    spawn(kind: NpcKind, x: number, z: number) { const n = spawnNpc(kind, x, z, C.red, 0); n.wait = 60; },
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
  createFixedLoop({ step, render, dt: DT, maxFrameSeconds: lite ? 0.6 : 0.1 }).start();
}
