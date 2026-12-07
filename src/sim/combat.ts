import { raycast, type GroundFn } from './collide';
import { WEAPONS, type WeaponId } from './inventory';
import { hurtNpc, type Npc } from './npc';
import type { Block, BlockIndex } from '../world/blocks';

export interface Shot {
  kind: WeaponId;
  /** Which player fired, and for the portal gun which end this is. */
  owner: number; end: 'a' | 'b';
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  damage: number;
}

export type ShotEvent =
  | { type: 'surface'; shot: Shot; x: number; y: number; z: number; nx: number; ny: number; nz: number; block: Block | null }
  | { type: 'npc'; shot: Shot; npc: Npc; killed: boolean }
  | { type: 'gone'; shot: Shot };

export function fire(kind: WeaponId, owner: number, end: 'a' | 'b', x: number, y: number, z: number, dx: number, dy: number, dz: number, damageScale: number): Shot {
  const w = WEAPONS[kind];
  return { kind, owner, end, x, y, z, vx: dx * w.speed, vy: dy * w.speed, vz: dz * w.speed, life: 3, damage: w.damage * damageScale };
}

/** Applies what a weapon does to a creature. */
export function strike(shot: Shot, n: Npc): boolean {
  switch (shot.kind) {
    case 'goo': n.gooed = 6; break;
    case 'freeze': n.frozen = 5; break;
    case 'shrinkray': n.scale = 0.4; n.shrunk = 10; break;
    default: break;
  }
  return shot.damage > 0 ? hurtNpc(n, shot.damage) : false;
}

/** Moves every shot one step and reports what each one hit. Spent shots are removed from the list. */
export function stepShots(shots: Shot[], dt: number, index: BlockIndex, ground: GroundFn, npcs: Npc[]): ShotEvent[] {
  const events: ShotEvent[] = [];
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]!;
    s.vy -= WEAPONS[s.kind].gravity * dt;
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const dist = speed * dt;
    const dx = s.vx / speed, dy = s.vy / speed, dz = s.vz / speed;
    let done: ShotEvent | null = null;
    // Creatures first: nearest one whose body the segment passes through. The portal gun ignores them.
    if (s.kind !== 'portal') {
      let bestT = Infinity;
      for (const n of npcs) {
        if (n.dead) continue;
        const cx = n.body.x - s.x, cy = n.body.y + n.body.h / 2 - s.y, cz = n.body.z - s.z;
        const t = Math.max(0, Math.min(dist, cx * dx + cy * dy + cz * dz));
        const px = cx - dx * t, py = cy - dy * t, pz = cz - dz * t;
        const rad = Math.max(n.body.r, n.body.h / 2) + 0.25;
        if (px * px + py * py + pz * pz < rad * rad && t < bestT) { bestT = t; done = { type: 'npc', shot: s, npc: n, killed: false }; }
      }
      if (done && done.type === 'npc') {
        const wall = raycast(s.x, s.y, s.z, dx, dy, dz, bestT, index, ground);
        if (wall) done = null; else done.killed = strike(s, done.npc);
      }
    }
    if (!done) {
      const hit = raycast(s.x, s.y, s.z, dx, dy, dz, dist, index, ground);
      if (hit) done = { type: 'surface', shot: s, x: s.x + dx * hit.dist, y: s.y + dy * hit.dist, z: s.z + dz * hit.dist, nx: hit.nx, ny: hit.ny, nz: hit.nz, block: hit.block };
    }
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    s.life -= dt;
    if (!done && s.life <= 0) done = { type: 'gone', shot: s };
    if (done) { events.push(done); shots.splice(i, 1); }
  }
  return events;
}
