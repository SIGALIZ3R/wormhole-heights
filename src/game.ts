import * as THREE from 'three';
import { Sound, type Mood } from './audio/sound';
import { createFixedLoop } from './core/loop';
import { Rng } from './core/rng';
import { Keyboard, Pad, emptyControls, lockPointer, merge, type Controls } from './input/input';
import { ChaseCam } from './render/camera';
import { OUTFITS, animateCharacter, buildCharacter, type CharacterRig } from './render/characters';
import { DAY_LENGTH, applyTimeOfDay } from './render/daynight';
import { PAINTS, buildNpc, buildVehicle, type NpcRig, type VehicleRig } from './render/props';
import { buildScene } from './render/scene';
import { toon } from './render/toon';
import { WorldMesh } from './render/worldMesh';
import { raycast } from './sim/collide';
import { fire, stepShots, type Shot } from './sim/combat';
import { ITEMS, ITEM_IDS, addEffect, has, modify, strength, tickEffects, type ActiveEffect, type ItemId, type Modified } from './sim/effects';
import { WEAPONS, createInventory, grantWeapon, nextItem, nextWeapon, takeItem, tickInventory, tryFire, type Inventory } from './sim/inventory';
import { MISSIONS, advance, type GameEvent, type MissionState } from './sim/missions';
import { NPC_SPEC, createNpc, hurtNpc, stepNpc, type Npc, type NpcKind } from './sim/npc';
import { BASE_STATS, createPlayer, followIntent, stepPlayer, type Intent, type Player } from './sim/player';
import { PORTAL_COOLDOWN, createPair, place, tryTeleport, type Portal, type PortalPair } from './sim/portals';
import { VEHICLES, createVehicle, nearestVehicle, stepVehicle, type Drive, type Vehicle } from './sim/vehicles';
import { BlockIndex } from './world/blocks';
import { DIMENSIONS, dimensionAt } from './world/dimensions';
import { HOUSE_FLOOR, SPAWN } from './world/house';
import { C } from './world/palette';
import { HILL, LAKE, buildWorld } from './world/town';
import { SeatHud, Shell } from './ui/hud';
import { Minimap } from './ui/minimap';
import { clearSave, loadSave, storeSave } from './ui/storage';

const DT = 1 / 60;
const NAMES = { hank: 'Doc Hank', leo: 'Leo' } as const;
const PORTAL_COLORS = [C.portal, C.pink];

interface Actor {
  p: Player; rig: CharacterRig; inv: Inventory; effects: ActiveEffect[]; mod: Modified;
  /** Index into vehicles, or -1 on foot. */
  riding: number;
  pair: PortalPair; portalCd: number;
  /** 0 = free aim, otherwise 1 + index into the dial's destinations. */
  dial: number;
  blocked: boolean; place: string; dim: string; wasGrounded: boolean;
}

interface Seat { cam: ChaseCam; hud: SeatHud; c: Controls | null }

interface Pickup { kind: 'item' | 'star' | 'health'; id: ItemId; x: number; y: number; z: number; gone: number; mesh: THREE.Object3D }

export function startGame(app: HTMLElement, ui: HTMLElement): void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.autoClear = false;
  app.append(renderer.domElement);

  const world = buildWorld();
  const index = new BlockIndex(world.blocks);
  const kit = buildScene(world);
  const scene = kit.scene;
  const worldMesh = new WorldMesh(world.blocks);
  scene.add(worldMesh.group);
  const rng = new Rng(99);
  const sound = new Sound();
  const save = loadSave();
  const mission: MissionState = { index: save?.mission ?? 0, progress: save?.progress ?? 0 };
  const unlocks: string[] = save?.unlocks ?? [];
  let outfit = save?.outfit ?? 'default';
  let paint = save?.paint ?? 'default';
  let stars = save?.stars ?? 0;
  sound.volume = save?.volume ?? 0.7;

  // --- The two heroes ----------------------------------------------------
  const actors: Actor[] = (['hank', 'leo'] as const).map((id, i) => {
    const p = createPlayer(id, SPAWN.x + i * 1.5, SPAWN.y, SPAWN.z - i);
    const rig = buildCharacter(id, outfit);
    scene.add(rig.root);
    const inv = save?.inventories[i] ?? createInventory();
    return { p, rig, inv, effects: [], mod: modify(BASE_STATS[id], []), riding: -1, pair: createPair(), portalCd: 0, dial: 0, blocked: false, place: 'Garage lab', dim: '', wasGrounded: true };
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
  ];
  let vehicleRigs: VehicleRig[] = vehicles.map((v) => buildVehicle(v.kind, paint));
  vehicleRigs.forEach((r) => scene.add(r.root));
  const vehicleCd = vehicles.map(() => 0);

  // --- Creatures ---------------------------------------------------------
  const npcs: Npc[] = [];
  const npcRigs: NpcRig[] = [];
  const spawnNpc = (kind: NpcKind, x: number, z: number, color: number): void => {
    const n = createNpc(kind, x, world.ground(x, z) + 0.3, z, color);
    n.wait = rng.range(0, 4);
    const rig = buildNpc(kind, color);
    scene.add(rig.root);
    npcs.push(n); npcRigs.push(rig);
  };
  const clothes = [C.red, C.blue, C.yellow, C.pink, C.teal, C.tangerine, C.violet, C.white];
  const alienSkins = [C.lime, C.pink, C.teal, C.yellow, C.tangerine];
  for (const h of world.hangouts) for (let i = 0; i < 3; i++) spawnNpc(h.alien ? 'alien' : 'human', h.x + rng.range(-6, 6), h.z + rng.range(-6, 6), rng.pick(h.alien ? alienSkins : clothes));
  for (let i = 0; i < 6; i++) spawnNpc('robot', 150 + rng.range(-26, 26), 160 + rng.range(-18, 22), C.metal);
  for (let i = 0; i < 6; i++) spawnNpc('slug', -160 + rng.range(-14, 14), 130 + rng.range(-14, 14), C.lime);
  const [candy, mall, moon] = DIMENSIONS as [typeof DIMENSIONS[0], typeof DIMENSIONS[0], typeof DIMENSIONS[0]];
  for (let i = 0; i < 5; i++) spawnNpc('slug', candy.x + rng.range(-60, 60), candy.z + rng.range(-70, 20), C.pink);
  for (let i = 0; i < 5; i++) spawnNpc('robot', mall.x + rng.range(-50, 50), mall.z + rng.range(-50, 10), C.metal);
  for (let i = 0; i < 5; i++) spawnNpc('slug', moon.x + rng.range(-70, 70), moon.z + rng.range(-70, 20), C.concrete);
  for (let i = 0; i < 4; i++) spawnNpc('alien', candy.x + rng.range(-20, 20), candy.z + 50 + rng.range(-8, 8), rng.pick(alienSkins));

  // --- Things to pick up -------------------------------------------------
  const pickups: Pickup[] = [];
  const addPickup = (kind: Pickup['kind'], id: ItemId, x: number, z: number, y?: number): void => {
    const g = new THREE.Group();
    if (kind === 'item') {
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 10), toon(ITEMS[id].color)));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), toon(0xffffff, true));
      cap.position.y = 0.3;
      g.add(cap);
    } else if (kind === 'star') g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.32), toon(C.yellow, true)));
    else g.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), toon(C.pink, true)));
    const py = y ?? world.ground(x, z) + 0.9;
    g.position.set(x, py, z);
    scene.add(g);
    pickups.push({ kind, id, x, y: py, z, gone: 0, mesh: g });
  };
  ITEM_IDS.forEach((id, i) => addPickup('item', id, 9.5 + i * 1.5, 8.5)); // a starter row on the driveway
  for (const pl of world.places) {
    for (let i = 0; i < 2; i++) addPickup('item', rng.pick(ITEM_IDS), pl.x + rng.range(-7, 7), pl.z + rng.range(-5, 5));
    addPickup('health', 'brew', pl.x + rng.range(-5, 5), pl.z + rng.range(-5, 5));
  }
  addPickup('item', 'bulk', -38, 104, 0.4); // inside the vault only a shrunken visitor reaches
  addPickup('item', 'turbo', -37, 104.6, 0.4);
  for (const d of DIMENSIONS) {
    for (let i = 0; i < 6; i++) addPickup('item', rng.pick(ITEM_IDS), d.x + rng.range(-50, 50), d.z + rng.range(-50, 50));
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

  // --- Portals, gates home, shots ---------------------------------------
  const makePortalMesh = (color: number): THREE.Group => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.14, 8, 28), toon(color, true)));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.12, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    g.add(disc);
    const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 6, 20, Math.PI * 1.4), toon(C.portalCore, true));
    swirl.name = 'swirl';
    g.add(swirl);
    g.visible = false;
    scene.add(g);
    return g;
  };
  const portalMeshes = actors.map((_, i) => ({ a: makePortalMesh(PORTAL_COLORS[i]!), b: makePortalMesh(PORTAL_COLORS[i]!) }));
  const showPortal = (owner: number, end: 'a' | 'b', p: Portal, yaw: number): void => {
    const mesh = portalMeshes[owner]![end];
    mesh.visible = true;
    mesh.position.set(p.x, p.y, p.z);
    if (p.nx || p.nz) mesh.lookAt(p.x + p.nx, p.y, p.z + p.nz); else mesh.rotation.set(0, yaw, 0);
  };
  // In every pocket dimension a violet gate stands by the arrival point and leads back to the driveway.
  const gates = DIMENSIONS.map((d) => {
    const g = makePortalMesh(C.violet);
    g.visible = true;
    g.position.set(d.arrive.x - 6, d.arrive.y + 1.4, d.arrive.z + 6);
    g.rotation.y = Math.PI / 4;
    return { x: d.arrive.x - 6, y: d.arrive.y + 1.4, z: d.arrive.z + 6, mesh: g };
  });
  const dialStops = [...world.places.map((p) => ({ name: p.name, x: p.x, z: p.z })), ...DIMENSIONS.map((d) => ({ name: d.name, x: d.arrive.x, z: d.arrive.z }))];
  const shots: Shot[] = [];
  const shotMeshes = new Map<Shot, THREE.Mesh>();
  const shotGeo = new THREE.SphereGeometry(0.16, 8, 6);
  // Friends only a Kaleido tripper can see.
  const visions = [C.pink, C.yellow, C.lime, C.blue, C.tangerine].map((col) => { const r = buildNpc('alien', col); r.root.visible = false; scene.add(r.root); return r; });

  // --- Screen ------------------------------------------------------------
  const keyboard = new Keyboard(renderer.domElement);
  const pads = [new Pad(0), new Pad(1)];
  const setPaused = (on: boolean): void => {
    paused = on;
    shell.setPaused(on);
    if (on) document.exitPointerLock?.(); else lockPointer(renderer.domElement);
  };
  const cycle = (current: string, all: string[], prefix: string): string => {
    const open = all.filter((k) => k === 'default' || unlocks.includes(`${prefix}:${k}`));
    return open[(open.indexOf(current) + 1) % open.length]!;
  };
  const shell = new Shell(ui, () => { sound.start(); lockPointer(renderer.domElement); }, {
    onResume: () => setPaused(false),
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
    onReset: () => { clearSave(); location.reload(); },
  }, sound.volume);
  const seats: Seat[] = [0, 1].map(() => ({ cam: new ChaseCam(), hud: new SeatHud(shell.seats), c: null }));
  seats[0]!.cam.yaw = 0; // look out of the garage door towards the street
  const minimap = new Minimap(ui, world);
  const setCoop = (on: boolean): void => {
    coop = on;
    if (on) seats[1]!.cam.yaw = seats[0]!.cam.yaw; else active = 0;
    shell.setSplit(on);
    resize();
    seats[0]!.hud.say(on ? 'Two players: Doc Hank left, Leo right' : 'Solo: Tab switches character');
  };

  const say = (i: number, text: string): void => seats[coop ? i : 0]!.hud.say(text);
  const emit = (e: GameEvent): void => {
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
  const persist = (): void => storeSave({ mission: mission.index, progress: mission.progress, inventories: actors.map((a) => a.inv), stars, unlocks, outfit, paint, volume: sound.volume });

  const seatOf = (actor: number): Seat => seats[coop ? actor : 0]!;
  const controlled = (actor: number): boolean => coop || actor === active;

  const leave = (i: number): void => {
    const a = actors[i]!;
    const v = vehicles[a.riding];
    if (!v) return;
    v.riders.splice(v.riders.indexOf(i), 1);
    a.riding = -1;
    const b = a.p.body;
    b.x = v.body.x + Math.cos(v.yaw) * -(v.body.r + 0.8) * (i === 0 ? 1 : -1);
    b.z = v.body.z + Math.sin(v.yaw) * (v.body.r + 0.8) * (i === 0 ? 1 : -1);
    b.y = v.body.y + 0.3;
    b.vx = b.vy = b.vz = 0;
  };
  const board = (i: number, vi: number): void => {
    const v = vehicles[vi]!;
    if (v.riders.length >= VEHICLES[v.kind].seats) return;
    v.riders.push(i);
    actors[i]!.riding = vi;
    sound.play('enter');
    emit({ type: 'ride', kind: v.kind });
  };
  const respawn = (i: number, why: string): void => {
    const a = actors[i]!;
    if (a.riding >= 0) leave(i);
    a.p.body.x = SPAWN.x + i * 1.5; a.p.body.y = SPAWN.y + 0.2; a.p.body.z = SPAWN.z;
    a.p.body.vx = a.p.body.vy = a.p.body.vz = 0;
    a.p.health = 100;
    a.effects.length = 0;
    say(i, why);
  };

  const aimDir = new THREE.Vector3();
  const shoot = (i: number, end: 'a' | 'b'): void => {
    const a = actors[i]!;
    if (!tryFire(a.inv)) return;
    const cam = seatOf(i).cam.camera;
    cam.getWorldDirection(aimDir);
    const b = a.p.body;
    const ox = b.x, oy = b.y + b.h * 0.8, oz = b.z;
    // Aim at whatever is under the crosshair, not parallel to the camera.
    const hit = raycast(cam.position.x, cam.position.y, cam.position.z, aimDir.x, aimDir.y, aimDir.z, 160, index, world.ground);
    const far = hit ? Math.max(hit.dist, 6) : 160;
    const tx = cam.position.x + aimDir.x * far - ox, ty = cam.position.y + aimDir.y * far - oy, tz = cam.position.z + aimDir.z * far - oz;
    const len = Math.hypot(tx, ty, tz) || 1;
    const shot = fire(a.inv.weapon, i, end, ox + (tx / len) * 0.7, oy, oz + (tz / len) * 0.7, tx / len, ty / len, tz / len, a.mod.damage);
    shots.push(shot);
    const mesh = new THREE.Mesh(shotGeo, toon(a.inv.weapon === 'portal' ? PORTAL_COLORS[i]! : WEAPONS[a.inv.weapon].color, true));
    scene.add(mesh);
    shotMeshes.set(shot, mesh);
    a.p.facing = Math.atan2(tx, tz);
    sound.play(a.inv.weapon === 'portal' ? 'portal' : a.inv.weapon === 'goo' ? 'goo' : a.inv.weapon === 'freeze' ? 'freeze' : a.inv.weapon === 'shrinkray' ? 'shrink' : 'zap');
  };

  const readSeats = (): void => {
    const kb = keyboard.read();
    if (!coop) seats[0]!.c = merge(kb, pads[0]!.read());
    else if (pads[1]!.connected) { seats[0]!.c = merge(kb, pads[0]!.read()); seats[1]!.c = pads[1]!.read(); } else { seats[0]!.c = kb; seats[1]!.c = merge(pads[0]!.read(), keyboard.readP2()); }
    if (keyboard.take('Digit2')) setCoop(!coop);
    keyboard.endFrame();
  };

  // --- One simulation step ----------------------------------------------
  const step = (): void => {
    if (!seats[0]!.c) readSeats();
    if (seats[0]!.c!.pause || seats[1]!.c?.pause) setPaused(!paused);
    if (seats[0]!.c!.map) minimap.toggle();
    if (paused || !shell.started) { clearOneShots(); return; }
    time += DT;
    dayTime = (dayTime + DT / DAY_LENGTH) % 1;

    if (!coop && seats[0]!.c!.swap) {
      active = 1 - active;
      const a = actors[active]!;
      const v = vehicles[a.riding];
      if (v && v.riders[0] !== active) v.riders.reverse(); // whoever you play takes the wheel
      sound.play('swap');
      say(active, `Now playing ${NAMES[a.p.id]}`);
      emit({ type: 'swap' });
    }

    let worldSpeed = 1;
    const drives: (Drive | null)[] = vehicles.map(() => null);
    actors.forEach((a, i) => {
      const seat = seatOf(i);
      const c = controlled(i) ? seat.c ?? emptyControls() : emptyControls();
      if (controlled(i)) seat.cam.look(c.lookX, c.lookY);
      const f = seat.cam.forward();
      const mine: Intent = { mx: f.x * c.moveY - f.z * c.moveX, mz: f.z * c.moveY + f.x * c.moveX, jump: c.jump, sprint: c.sprint };
      const b = a.p.body;

      // Timers and what the snacks are doing to you.
      for (const id of tickEffects(a.effects, DT)) say(i, `${ITEMS[id].name} wore off`);
      tickInventory(a.inv, DT);
      a.portalCd = Math.max(0, a.portalCd - DT);
      a.p.health = Math.min(100, a.p.health + 1.5 * DT);
      a.mod = modify(BASE_STATS[a.p.id], a.effects);
      const dim = dimensionAt(b.x, b.z);
      if (dim) a.mod.stats.gravity *= dim.gravity;
      worldSpeed = Math.min(worldSpeed, a.mod.worldSpeed);

      if (controlled(i)) {
        if (c.nextItem) nextItem(a.inv);
        if (c.nextWeapon) { nextWeapon(a.inv); say(i, WEAPONS[a.inv.weapon].name); }
        if (c.dial) { a.dial = (a.dial + 1) % (dialStops.length + 1); say(i, a.dial ? `Portal dial: ${dialStops[a.dial - 1]!.name}` : 'Portal dial: free aim'); }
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
        if (a.riding < 0) {
          if (c.fire) shoot(i, 'a');
          else if (c.altFire && a.inv.weapon === 'portal' && a.dial === 0) shoot(i, 'b');
        }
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
      const intent = controlled(i) ? mine : followIntent(a.p, actors[active]!.p, a.blocked);
      const res = stepPlayer(a.p, intent, a.mod.stats, DT, index, world.ground);
      a.blocked = res.hitWall;
      if (a.mod.stats.smash) {
        for (const blk of res.touched) {
          if (!blk.breakable || !index.all.includes(blk)) continue;
          index.remove(blk); worldMesh.hide(blk);
          sound.play('smash');
          emit({ type: 'smash' });
        }
      }
      if (controlled(i)) {
        if (c.jump && !a.wasGrounded && b.vy > 5 && a.p.airTime < 0.05) sound.play('jump');
        if (b.grounded && !a.wasGrounded) sound.play('land');
      }
      a.wasGrounded = b.grounded;
      if (!controlled(i)) {
        // A follower that got left far behind catches up off-screen.
        const lead = actors[active]!.p.body;
        if (Math.hypot(lead.x - b.x, lead.z - b.z) > 30 || Math.abs(lead.y - b.y) > 14) { b.x = lead.x - f.x * 2; b.z = lead.z - f.z * 2; b.y = lead.y + 0.5; b.vy = 0; }
      }
    });

    // Rides: driven ones follow their driver, the rest coast to a stop.
    vehicles.forEach((v, vi) => {
      const far = actors.every((a) => Math.hypot(a.p.body.x - v.body.x, a.p.body.z - v.body.z) > 150);
      if (far && !v.riders.length) return;
      stepVehicle(v, drives[vi]!, DT, index, world.ground);
      vehicleCd[vi] = Math.max(0, vehicleCd[vi]! - DT);
      v.riders.forEach((r, seatNo) => {
        const b = actors[r]!.p.body;
        const side = VEHICLES[v.kind].seats > 1 && v.kind !== 'glorp' ? (seatNo === 0 ? -0.45 : 0.45) : 0;
        const back = v.kind === 'glorp' ? (seatNo === 0 ? 0.2 : -0.6) : v.kind === 'car' ? 0.1 : 0;
        b.x = v.body.x + Math.cos(v.yaw) * -side + Math.sin(v.yaw) * back;
        b.z = v.body.z + Math.sin(v.yaw) * side + Math.cos(v.yaw) * back;
        b.y = v.body.y + VEHICLES[v.kind].seatY;
        b.vx = v.body.vx; b.vz = v.body.vz; b.vy = 0; b.grounded = true;
        actors[r]!.p.facing = v.yaw;
      });
      if (v.kind === 'saucer' && v.riders.length) emit({ type: 'altitude', metres: v.body.y - world.ground(v.body.x, v.body.z) });
      if (!beaming[vi] || !v.riders.length) beaming[vi] = false;
    });

    // Portals: both guns' pairs work for everyone, on foot or driving.
    const pairs = actors.map((a) => a.pair);
    actors.forEach((a, i) => {
      if (a.riding >= 0 || a.portalCd > 0) return;
      for (const pair of pairs) {
        const out = tryTeleport(pair, a.p.body, a.p.facing);
        if (!out) continue;
        a.p.facing = out.yaw;
        a.portalCd = PORTAL_COOLDOWN;
        if (controlled(i)) { seatOf(i).cam.yaw = out.yaw; sound.play('warp'); emit({ type: 'portal' }); }
        break;
      }
      for (const g of gates) {
        if (Math.hypot(a.p.body.x - g.x, a.p.body.y + a.p.body.h / 2 - g.y, a.p.body.z - g.z) > 1.5) continue;
        a.p.body.x = 13 + i; a.p.body.y = 0.4; a.p.body.z = 13; a.portalCd = PORTAL_COOLDOWN;
        if (controlled(i)) { sound.play('warp'); say(i, 'Home again'); }
      }
    });
    vehicles.forEach((v, vi) => {
      if (!v.riders.length || vehicleCd[vi]! > 0) return;
      for (const pair of pairs) {
        const out = tryTeleport(pair, v.body, v.yaw);
        if (!out) continue;
        v.yaw = out.yaw;
        vehicleCd[vi] = PORTAL_COOLDOWN;
        seatOf(v.riders[0]!).cam.yaw = out.yaw;
        sound.play('warp');
        emit({ type: 'portal' });
        break;
      }
    });

    // Creatures near anyone get simulated; the slow-motion snack slows them, not you.
    const targets = actors.map((a) => ({ x: a.p.body.x, y: a.p.body.y, z: a.p.body.z }));
    npcs.forEach((n) => {
      if (targets.every((t) => Math.hypot(t.x - n.body.x, t.z - n.body.z) > 110)) return;
      // The saucer's beam hoists whoever stands under it.
      n.lifted = false;
      vehicles.forEach((v, vi) => {
        if (!beaming[vi] || n.dead) return;
        if (Math.hypot(v.body.x - n.body.x, v.body.z - n.body.z) < 2.6 && n.body.y < v.body.y) {
          n.lifted = true;
          if (n.body.y > v.body.y - 1.4) {
            hurtNpc(n, 999);
            sound.play('pop');
            emit({ type: 'defeat', kind: n.kind });
          }
        }
      });
      const hit = stepNpc(n, DT * worldSpeed, index, world.ground, rng, targets);
      if (hit) {
        const a = actors[hit.hit]!;
        a.p.health -= hit.damage * (has(a.effects, 'bulk') ? 0.4 : 1);
        seatOf(hit.hit).hud.flashHurt();
        sound.play('hurt');
        if (a.p.health <= 0) respawn(hit.hit, 'Ouch. Patched up back at the lab.');
      }
    });

    for (const ev of stepShots(shots, DT, index, world.ground, npcs)) {
      const mesh = shotMeshes.get(ev.shot);
      if (mesh) { scene.remove(mesh); shotMeshes.delete(ev.shot); }
      const a = actors[ev.shot.owner]!;
      if (ev.type === 'surface' && ev.shot.kind === 'portal') {
        const yaw = a.p.facing + Math.PI;
        showPortal(ev.shot.owner, ev.shot.end, place(a.pair, ev.shot.end, ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz), yaw);
        if (ev.shot.end === 'a' && a.dial > 0) {
          const stop = dialStops[a.dial - 1]!;
          showPortal(ev.shot.owner, 'b', place(a.pair, 'b', stop.x, world.ground(stop.x, stop.z), stop.z, 0, 1, 0), 0);
        }
        sound.play('pop');
      } else if (ev.type === 'npc') {
        sound.play('pop');
        if (ev.killed) emit({ type: 'defeat', kind: ev.npc.kind });
      }
    }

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
      if (here && a.place !== here.name) { a.place = here.name; if (controlled(i)) { say(i, here.name); emit({ type: 'place', name: here.name }); } } else if (!here && a.place && !world.places.some((pl) => pl.name === a.place && Math.hypot(pl.x - b.x, pl.z - b.z) < 30)) a.place = '';
      const dim = dimensionAt(b.x, b.z)?.name ?? '';
      if (dim !== a.dim) { a.dim = dim; if (dim && controlled(i)) { say(i, `Welcome to the ${dim}. The violet gate leads home.`); emit({ type: 'dimension', name: dim }); } }
      if (b.y < -60) respawn(i, 'The void spits you back out at the lab.');
      if (!dim) { const e = world.extent - 2; b.x = Math.max(-e, Math.min(e, b.x)); b.z = Math.max(-e, Math.min(e, b.z)); }
    });
    for (const pk of pickups) if (pk.gone > 0 && pk.gone !== Infinity) pk.gone = Math.max(0, pk.gone - DT);

    saveTimer += DT;
    if (saveTimer > 10) { saveTimer = 0; persist(); }
    clearOneShots();
  };
  const beaming: boolean[] = vehicles.map(() => false);
  const clearOneShots = (): void => {
    for (const s of seats) {
      if (!s.c) continue;
      s.c.swap = s.c.interact = s.c.useItem = s.c.nextItem = s.c.nextWeapon = s.c.pause = s.c.map = s.c.dial = false;
      s.c.lookX = s.c.lookY = 0;
    }
  };

  // --- Drawing -----------------------------------------------------------
  const moodFor = (a: Actor): Mood => {
    if (a.dim === 'Candy Wasteland') return 'candy';
    if (a.dim === 'Upside-Down Mall') return 'mall';
    if (a.dim === 'Low-Gravity Moon') return 'moon';
    if (vehicles[a.riding]?.kind === 'saucer') return 'flight';
    const b = a.p.body;
    return b.x > -8.5 && b.x < 18.5 && b.z > -6.5 && b.z < 6.5 ? 'lab' : 'town';
  };

  const render = (_alpha: number, frameSeconds: number): void => {
    for (const s of seats) s.c = null;
    actors.forEach((a) => {
      const rig = a.rig, b = a.p.body;
      const v = vehicles[a.riding];
      rig.root.position.set(b.x, b.y, b.z);
      rig.root.rotation.y = a.p.facing;
      rig.body.scale.setScalar(a.mod.stats.scale);
      animateCharacter(rig, a.p.walkPhase, v ? 0 : Math.hypot(b.vx, b.vz), !v && !b.grounded, time);
      if (v && v.kind !== 'board') { rig.legL.rotation.x = rig.legR.rotation.x = -1.45; rig.root.position.y -= v.kind === 'glorp' ? 0.2 : 0.35; }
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
      rig.inner.rotation.z = n.kind === 'robot' ? Math.sin(n.walkPhase) * 0.08 : 0;
      rig.legs.forEach((leg, k) => (leg.rotation.x = Math.sin(n.walkPhase + k * Math.PI) * 0.7));
      const tintHex = n.frozen > 0 ? 0x8fd8ff : n.gooed > 0 ? 0x9be03a : n.color;
      for (const mat of rig.tint) if (mat.color.getHex() !== tintHex) mat.color.setHex(tintHex);
    });
    for (const [shot, mesh] of shotMeshes) mesh.position.set(shot.x, shot.y, shot.z);
    for (const pk of pickups) {
      pk.mesh.rotation.y = time * 2;
      pk.mesh.position.y = pk.y + Math.sin(time * 3 + pk.x) * 0.12;
    }
    for (const pm of [...portalMeshes.flatMap((m) => [m.a, m.b]), ...gates.map((g) => g.mesh)]) pm.getObjectByName('swirl')!.rotation.z = time * 5;

    const w = app.clientWidth, h = app.clientHeight;
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    const views = coop ? [0, 1] : [0];
    views.forEach((si) => {
      const seat = seats[si]!;
      const ai = coop ? si : active;
      const a = actors[ai]!;
      const b = a.p.body;
      const v = vehicles[a.riding];
      const dist = v ? VEHICLES[v.kind].camDist : 5.2 * Math.max(0.6, Math.min(2.4, a.mod.stats.scale));
      const brew = strength(a.effects, 'brew');
      seat.cam.roll = Math.sin(time * 1.4) * 0.12 * brew;
      const fov = 62 + 14 * strength(a.effects, 'turbo') + Math.sin(time * 3) * 4 * strength(a.effects, 'drops');
      if (Math.abs(seat.cam.camera.fov - fov) > 0.05) { seat.cam.camera.fov = fov; seat.cam.camera.updateProjectionMatrix(); }
      const ty = v ? v.body.y + VEHICLES[v.kind].seatY + 0.9 : b.y + b.h * 0.9;
      seat.cam.update(v ? v.body.x : b.x, ty, v ? v.body.z : b.z, frameSeconds, index, world.ground, dist);

      const dim = DIMENSIONS.find((d) => d.name === a.dim);
      if (dim) { kit.sky.set(dim.sky); (scene.fog as THREE.Fog).color.set(dim.sky); kit.sun.intensity = 1.7; kit.hemi.intensity = 1.2; } else applyTimeOfDay(kit, dayTime);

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

      const x0 = coop ? (si * w) / 2 : 0, vw = coop ? w / 2 : w;
      renderer.setViewport(x0, 0, vw, h);
      renderer.setScissor(x0, 0, vw, h);
      renderer.render(scene, seat.cam.camera);

      const m = MISSIONS[mission.index];
      const near = a.riding < 0 ? nearestVehicle(vehicles, b.x, b.y, b.z) : -1;
      seat.hud.update({
        name: NAMES[a.p.id], health: a.p.health, energy: a.inv.energy, effects: a.effects,
        mission: m ? `<b>${m.title}</b><br>${m.brief}${m.goal > 1 ? ` (${mission.progress}/${m.goal})` : ''}` : `<b>All missions done.</b><br>The town is yours. Stardust: ${stars}`,
        kit: `${ITEMS[a.inv.item].name} ×${a.inv.items[a.inv.item]}<br>${WEAPONS[a.inv.weapon].name}${a.inv.weapon === 'portal' ? `<br><small>dial: ${a.dial ? dialStops[a.dial - 1]!.name : 'free aim'}</small>` : ''}`,
        prompt: v ? (v.kind === 'saucer' ? 'E: get out · Space up · C down · hold fire: beam' : 'E: get off') : near >= 0 ? `E: ride ${VEHICLES[vehicles[near]!.kind].label}` : '',
      });
      seat.hud.trip({ drops: strength(a.effects, 'drops'), leaf: strength(a.effects, 'leaf'), brew, turbo: strength(a.effects, 'turbo') }, time);
    });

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

  // For browser tests: a peek at the simulation, and a way to skip long walks.
  (window as unknown as { __wh: unknown }).__wh = {
    get active() { return actors[active]!.p.id; },
    get coop() { return coop; },
    get mission() { return mission.index; },
    get players() { return actors.map((a) => ({ id: a.p.id, x: a.p.body.x, y: a.p.body.y, z: a.p.body.z, grounded: a.p.body.grounded, riding: vehicles[a.riding]?.kind ?? null, effects: a.effects.map((e) => e.id), dim: a.dim, portals: (a.pair.a ? 1 : 0) + (a.pair.b ? 1 : 0), weapon: a.inv.weapon })); },
    warp(i: number, x: number, y: number, z: number) { const b = actors[i]!.p.body; b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; },
    look(yaw: number, pitch: number) { seats[0]!.cam.yaw = yaw; seats[0]!.cam.pitch = pitch; },
  };

  createFixedLoop({ step, render, dt: DT }).start();
}
