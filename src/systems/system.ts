import type * as THREE from 'three';
import type { Rng } from '../core/rng';
import type { GroundFn } from '../sim/collide';
import type { WeaponId } from '../sim/inventory';
import type { GameEvent } from '../sim/missions';
import type { Npc, NpcKind } from '../sim/npc';
import type { Block, BlockIndex } from '../world/blocks';
import type { World } from '../world/town';

/**
 * Contracts between game.ts and the self-contained systems (street life, traffic, wizards, effects).
 * A system owns its own simulation state and its own three.js objects; game.ts only calls step and render.
 */

/** One hero as the systems see them: feet position, velocity and size. */
export interface Hero {
  x: number; y: number; z: number;
  vx: number; vz: number;
  r: number; h: number;
  /** Sitting in or on a ride. */
  riding: boolean;
}

/** Something loud that just happened; creatures in earshot may react. */
export interface Noise { x: number; y: number; z: number; /** Radius it carries, metres. */ loud: number }

/** What blows up decides what flies out of it. */
export type BlastKind = NpcKind | 'prop' | 'rocket' | 'car';

/** Short-lived visual effects. Implemented in src/render/fx.ts. */
export interface Fx {
  /** A creature or thing comes apart at (x, y, z) (its middle): chunks in `color`, smoke, a flash, a mark on the ground. */
  explode(kind: BlastKind, x: number, y: number, z: number, color: number, scale?: number): void;
  /** A shot lands on a surface whose normal is (nx, ny, nz). */
  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: number, weapon?: WeaponId): void;
  /** A creature is hit but survives. */
  hit(x: number, y: number, z: number, color: number): void;
  /** Flash and sparks at a gun's muzzle, pointing along (dx, dy, dz). */
  muzzle(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number, weapon: WeaponId): void;
  /** A ring of light and motes where a portal opens or someone comes out of one. */
  portal(x: number, y: number, z: number, color: number): void;
  /** A plain soft puff (footstep dust, landing, exhaust). */
  puff(x: number, y: number, z: number, color: number, size?: number): void;
  /** Advances every live effect by dt seconds of game time. */
  update(dt: number): void;
  /** How hard the camera at (x, y, z) should shake right now, 0..1. */
  shake(x: number, y: number, z: number): number;
}

export interface GameCtx {
  scene: THREE.Scene;
  world: World;
  index: BlockIndex;
  ground: GroundFn;
  rng: Rng;
  /** Software rendering: keep counts and draw distances small. */
  lite: boolean;
  fx: Fx;
  /** The two heroes as of this step. */
  heroes(): Hero[];
  /** Every shootable creature. game.ts steps, draws and damages them; add to it only through spawnNpc. */
  npcs: Npc[];
  /** Makes a creature (simulation and model) standing on the ground at (x, z). */
  spawnNpc(kind: NpcKind, x: number, z: number, color: number, variant?: number): Npc;
  /** Plays a named sound effect; names the mixer does not know are ignored. */
  play(sfx: string): void;
  emit(e: GameEvent): void;
  /** A line of text on every player's screen for a few seconds. */
  say(text: string, seconds?: number): void;
  /** Loud things from this step (shots, blasts). Read it in step(); game.ts empties it after every system has run. */
  noises: Noise[];
  /** Time of day, 0..1 (0.25 sunrise, 0.5 noon). Absent in tests: keep a clock of your own then. */
  dayTime?(): number;
}

export interface System {
  /** One fixed simulation step of dt seconds. */
  step(dt: number): void;
  /** Once per drawn frame, before drawing. `eyes` are the positions of the cameras drawing this frame (one, or two in split-screen). */
  render(time: number, frameSeconds: number, eyes: readonly THREE.Vector3[]): void;
  /** A shot landed on `block`. Return true if the block is yours and you dealt with it (a traffic car taking damage). */
  shot?(block: Block, damage: number, weapon: WeaponId): boolean;
}
