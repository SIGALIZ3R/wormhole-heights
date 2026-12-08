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
  | { type: 'gone'; shot: Shot }
  /** An explosion went off; `hit` lists who it caught and whether that finished them. */
  | { type: 'blast'; shot: Shot; x: number; y: number; z: number; radius: number; hit: { npc: Npc; killed: boolean }[] };

export function fire(kind: WeaponId, owner: number, end: 'a' | 'b', x: number, y: number, z: number, dx: number, dy: number, dz: number, damageScale: number): Shot {
  const w = WEAPONS[kind];
  return { kind, owner, end, x, y, z, vx: dx * w.speed, vy: dy * w.speed, vz: dz * w.speed, life: w.range / w.speed, damage: w.damage * damageScale };
}

/**
 * One pull of the trigger: a single shot, or a cone of pellets laid out on a fixed spiral
 * so the same aim always gives the same pattern.
 */
export function volley(kind: WeaponId, owner: number, end: 'a' | 'b', x: number, y: number, z: number, dx: number, dy: number, dz: number, damageScale: number, seed = 0): Shot[] {
  const w = WEAPONS[kind];
  const n = w.pellets ?? 1;
  const spread = w.spread ?? 0;
  if (!spread) return [fire(kind, owner, end, x, y, z, dx, dy, dz, damageScale)];
  // Two directions at right angles to the aim.
  const hx = dz, hz = -dx, hl = Math.hypot(hx, hz) || 1;
  const rx = hx / hl, rz = hz / hl;
  const ux = -dy * rz, uy = dz * rx - dx * rz, uz = dy * rx;
  const out: Shot[] = [];
  for (let i = 0; i < n; i++) {
    const k = i + seed;
    const rad = spread * (n === 1 ? ((k * 0.618) % 1) : Math.sqrt((i + 0.5) / n));
    const ang = k * 2.39996;
    const a = Math.cos(ang) * rad, b = Math.sin(ang) * rad;
    const vx = dx + rx * a + ux * b, vy = dy + uy * b, vz = dz + rz * a + uz * b;
    const l = Math.hypot(vx, vy, vz);
    out.push(fire(kind, owner, end, x, y, z, vx / l, vy / l, vz / l, damageScale));
  }
  return out;
}

/** Applies what a weapon does to a creature. */
export function strike(shot: Shot, n: Npc): boolean {
  switch (shot.kind) {
    case 'goo': n.gooed = 6; break;
    case 'freeze': n.frozen = 5; break;
    case 'shrinkray': n.scale = 0.4; n.shrunk = 10; break;
    default: break;
  }
  // The knock goes the way the shot was flying.
  return shot.damage > 0 ? hurtNpc(n, shot.damage, shot.vx, shot.vz) : false;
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
    if (done) {
      events.push(done);
      shots.splice(i, 1);
      const blast = WEAPONS[s.kind].blast;
      if (blast && done.type !== 'gone') {
        const bx = done.type === 'surface' ? done.x : done.npc.body.x, by = done.type === 'surface' ? done.y : done.npc.body.y + done.npc.body.h / 2, bz = done.type === 'surface' ? done.z : done.npc.body.z;
        const hit: { npc: Npc; killed: boolean }[] = [];
        for (const n of npcs) {
          if (n.dead || (done.type === 'npc' && n === done.npc)) continue;
          const d = Math.hypot(n.body.x - bx, n.body.y + n.body.h / 2 - by, n.body.z - bz);
          if (d < blast) hit.push({ npc: n, killed: hurtNpc(n, s.damage * (1 - (d / blast) * 0.6)) });
        }
        events.push({ type: 'blast', shot: s, x: bx, y: by, z: bz, radius: blast, hit });
      }
    }
  }
  return events;
}
