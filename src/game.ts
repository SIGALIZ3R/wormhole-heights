import * as THREE from 'three';
import { createFixedLoop } from './core/loop';
import { Keyboard, Pad, lockPointer, merge, type Controls } from './input/input';
import { ChaseCam } from './render/camera';
import { animateCharacter, buildCharacter, type CharacterRig } from './render/characters';
import { buildScene } from './render/scene';
import { WorldMesh } from './render/worldMesh';
import { BASE_STATS, createPlayer, followIntent, stepPlayer, type Intent, type Player } from './sim/player';
import { BlockIndex } from './world/blocks';
import { SPAWN } from './world/house';
import { buildWorld } from './world/town';
import { Hud } from './ui/hud';

const DT = 1 / 60;
const NAMES = { hank: 'Doc Hank', leo: 'Leo' } as const;

export function startGame(app: HTMLElement, ui: HTMLElement): void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  app.append(renderer.domElement);

  const world = buildWorld();
  const index = new BlockIndex(world.blocks);
  const kit = buildScene(world);
  const worldMesh = new WorldMesh(world.blocks);
  kit.scene.add(worldMesh.group);

  const players: Player[] = [createPlayer('hank', SPAWN.x, SPAWN.y, SPAWN.z), createPlayer('leo', SPAWN.x + 1.5, SPAWN.y, SPAWN.z - 1)];
  const rigs: CharacterRig[] = players.map((p) => buildCharacter(p.id));
  for (const r of rigs) kit.scene.add(r.root);
  const blocked = [false, false];
  let active = 0;

  const cam = new ChaseCam();
  cam.yaw = 0; // look out of the garage door towards the street
  const keyboard = new Keyboard(renderer.domElement);
  const pad = new Pad(0);
  const hud = new Hud(ui, () => lockPointer(renderer.domElement));

  let frame: Controls | null = null;
  let time = 0;

  const step = (): void => {
    const c = frame ?? (frame = merge(keyboard.read(), pad.read()));
    time += DT;
    if (c.swap) {
      active = 1 - active;
      hud.say(`Now playing ${NAMES[players[active]!.id]}`);
    }
    cam.look(c.lookX, c.lookY);
    const f = cam.forward();
    const mine: Intent = { mx: f.x * c.moveY - f.z * c.moveX, mz: f.z * c.moveY + f.x * c.moveX, jump: c.jump, sprint: c.sprint };
    players.forEach((p, i) => {
      const intent = i === active ? mine : followIntent(p, players[active]!, blocked[i]!);
      const res = stepPlayer(p, intent, BASE_STATS[p.id], DT, index, world.ground);
      blocked[i] = res.hitWall;
      // A follower that got left far behind catches up off-screen.
      if (i !== active) {
        const lead = players[active]!.body;
        if (Math.hypot(lead.x - p.body.x, lead.z - p.body.z) > 30 || Math.abs(lead.y - p.body.y) > 12) {
          p.body.x = lead.x - f.x * 2; p.body.z = lead.z - f.z * 2; p.body.y = lead.y + 0.5; p.body.vy = 0;
        }
      }
      const e = world.extent - 2;
      p.body.x = Math.max(-e, Math.min(e, p.body.x));
      p.body.z = Math.max(-e, Math.min(e, p.body.z));
    });
    // One-shot buttons belong to the first step of a frame only.
    c.swap = c.interact = c.useItem = c.nextItem = c.nextWeapon = c.pause = c.map = false;
    c.lookX = c.lookY = 0;
  };

  const render = (_alpha: number, frameSeconds: number): void => {
    frame = null;
    players.forEach((p, i) => {
      const rig = rigs[i]!;
      rig.root.position.set(p.body.x, p.body.y, p.body.z);
      rig.root.rotation.y = p.facing;
      animateCharacter(rig, p.walkPhase, Math.hypot(p.body.vx, p.body.vz), !p.body.grounded, time);
    });
    const p = players[active]!;
    cam.update(p.body.x, p.body.y + p.body.h * 0.9, p.body.z, frameSeconds, index, world.ground);
    hud.setActive(NAMES[p.id], p.id === 'hank' ? 'Inventor, grump, owner of the garage' : 'Apprentice, optimist, carrier of the backpack');
    renderer.render(kit.scene, cam.camera);
  };

  const resize = (): void => {
    renderer.setSize(app.clientWidth, app.clientHeight, false);
    cam.camera.aspect = app.clientWidth / Math.max(1, app.clientHeight);
    cam.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // For browser tests: a read-only peek at the simulation.
  (window as unknown as { __wh: unknown }).__wh = {
    get active() { return players[active]!.id; },
    get players() { return players.map((p) => ({ id: p.id, x: p.body.x, y: p.body.y, z: p.body.z, grounded: p.body.grounded })); },
  };

  createFixedLoop({ step, render, dt: DT }).start();
}
