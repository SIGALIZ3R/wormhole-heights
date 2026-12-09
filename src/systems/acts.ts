import * as THREE from 'three';
import { tk } from '../i18n';
import { toon } from '../render/toon';
import { ACT_LINES, actKind, nearestAct, actPlaces, makePerformer, onDuty, restPlace, tendPerformer, type ActKind, type Performer, type Place } from '../sim/acts';
import { C } from '../world/palette';
import type { GameCtx, System } from './system';

/**
 * The street entertainers on the city square (sim/acts.ts decides when and where): a townsperson on each marked spot,
 * doing its act, with a few props made of plain shapes. Props and their animation only run while a camera is near;
 * the performers themselves are drawn and posed like everybody else (game.ts), so a car still throws them limp.
 */

export interface ActsSystem extends System {
  /** For tests: every performer, its act, where it is, where it belongs and what it is doing. */
  /** For tests: how many townsfolk stand watching each act right now (still, within a few metres, not performers). */
  watching(): Partial<Record<ActKind, number>>;
  list(): { kind: ActKind; part: number; x: number; y: number; z: number; homeX: number; homeZ: number; state: string; pose: string; index: number }[];
}

/** Each act's clothes, so they read apart from the crowd and from each other: the statue is all one metal. */
const OUTFIT: Record<ActKind, readonly number[]> = {
  band: [0x2b2440, 0xd8344f, 0xf2c84b], juggler: [0xff7a2a], drummer: [0x3fa9ff], dancer: [0xff5fb8], statue: [0xb07a3c], mime: [0xf6f1e6], fiddler: [0x6a3d7d], caricaturist: [0x5a9367],
};
/**
 * Which of the town's people plays each part (render/props.ts PEOPLE: 0 jogger, 1 postie, 4 gran, 6 clerk, 7 punk,
 * 8 builder, 9 gardener): grown-ups only, so the juggling and the fiddle sit at the right height.
 */
const WHO: Record<ActKind, readonly number[]> = { band: [7, 8, 0], juggler: [0], drummer: [8], dancer: [7], statue: [9], mime: [6], fiddler: [4], caricaturist: [1] };
const INK = 0x1d1b2a;
/** Props and their animation are drawn within this many metres of a camera. */
const REACH = 70;
/** One act says a line at most this often (seconds), and any act at most this often. */
const ACT_COOLDOWN = 30, ANY_COOLDOWN = 9;

const mesh = (geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, glow = false): THREE.Mesh => {
  const m = new THREE.Mesh(geo, toon(color, glow));
  m.position.set(x, y, z);
  return m;
};
const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh => mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z);
const cyl = (r: number, h: number, color: number, x: number, y: number, z: number, top = r): THREE.Mesh => mesh(new THREE.CylinderGeometry(top, r, h, 12).translate(0, h / 2, 0), color, x, y, z);
/** An upturned hat on the paving for coins: every busker has one. */
const hat = (z = 0.95): THREE.Object3D[] => [cyl(0.16, 0.1, INK, 0, 0, z, 0.13), cyl(0.24, 0.015, INK, 0, 0, z), cyl(0.05, 0.03, 0xf2c84b, 0.05, 0.02, z)];

interface Kept {
  p: Performer;
  /** Props that stand at the place (stowed out of hours) and the packed case it sits on then. */
  gear: THREE.Group; packed: THREE.Group;
  /** Props that move with the act: carried ones follow the performer, the juggler's balls fly. */
  carried: THREE.Group | null; parts: THREE.Object3D[];
}

export function createActs(ctx: GameCtx): ActsSystem {
  const { scene, rng } = ctx;
  const kept: Kept[] = [];
  const lastLine = new Map<ActKind, number>();
  let clock = 0, anyLine = -ANY_COOLDOWN;
  const dayTime = (): number => ctx.dayTime?.() ?? 0.5;

  /** Room to sit at (x, z) on a floor at height y: nothing solid there from the knees to over the head. */
  const clear = (x: number, z: number, y: number): boolean => {
    let ok = true;
    ctx.index.query(x - 0.45, x + 0.45, z - 0.45, z + 0.45, (b) => {
      if (!ok || b.ghost) return;
      const lo = b.y - b.h / 2, hi = b.y + b.h / 2;
      if (hi > y + 0.2 && lo < y + 1.7 && Math.abs(b.x - x) < b.w / 2 + 0.45 && Math.abs(b.z - z) < b.d / 2 + 0.45) ok = false;
    });
    return ok;
  };
  const group = (at: Place): THREE.Group => { const g = new THREE.Group(); g.position.set(at.x, at.y, at.z); g.rotation.y = at.yaw; g.visible = false; scene.add(g); return g; };

  /** The props that stand at one performer's place. Local +z is the way the performer faces. */
  const gearFor = (kind: ActKind, part: number): THREE.Object3D[] => {
    switch (kind) {
      case 'band':
        if (part === 1) return [cyl(0.22, 0.48, C.metalDark, 0, 0, -0.1), cyl(0.32, 0.5, 0xd8344f, 0, 0.05, 0.62), cyl(0.18, 0.16, 0xe8e2d6, 0.45, 0.55, 0.35), cyl(0.04, 1.2, C.metalDark, -0.55, 0, 0.35), cyl(0.28, 0.02, 0xf2c84b, -0.55, 1.2, 0.35)];
        if (part === 2) return [cyl(0.015, 1.45, C.metalDark, 0.18, 0, 0.42), cyl(0.15, 0.02, C.metalDark, 0.18, 0, 0.42), cyl(0.035, 0.12, INK, 0.18, 1.45, 0.42)];
        return [box(0.6, 0.7, 0.4, INK, -0.9, 0, -0.3), box(0.5, 0.06, 0.02, 0x8a8a8a, -0.9, 0.5, -0.09)];
      case 'juggler': return hat();
      case 'drummer': return [cyl(0.2, 0.45, 0x3a6fd8, 0, 0, -0.08, 0.17), cyl(0.18, 0.38, 0xff7a2a, -0.24, 0, 0.5, 0.21), cyl(0.18, 0.32, 0xf2c84b, 0.26, 0, 0.52, 0.21), ...hat(1.1)];
      case 'dancer': return [box(0.5, 0.3, 0.2, INK, 1.0, 0, 0.3), cyl(0.07, 0.02, 0x5fe0e0, 0.88, 0.15, 0.405), cyl(0.07, 0.02, 0x5fe0e0, 1.12, 0.15, 0.405), ...hat()];
      case 'statue': return [box(0.7, 0.04, 0.7, 0x8a8a8a, 0, 0, 0), ...hat(0.8)];
      case 'mime': return hat();
      case 'fiddler': return [box(0.7, 0.1, 0.3, 0x3d2819, 0, 0, 0.75), box(0.62, 0.02, 0.24, 0xb8344f, 0, 0.1, 0.75)];
      case 'caricaturist': {
        // An easel to the performer's side, its board towards them, and the sitter's stool across from it.
        const easel = new THREE.Group();
        for (const [x, z, tilt] of [[-0.3, 0, 0.12], [0.3, 0, 0.12], [0, 0.35, -0.3]] as const) { const leg = cyl(0.02, 1.6, C.woodDark, x, 0, z); leg.rotation.x = tilt; easel.add(leg); }
        easel.add(box(0.8, 0.6, 0.03, 0xf6f1e6, 0, 0.95, 0.1), box(0.5, 0.35, 0.01, 0xd8344f, 0, 1.06, 0.12));
        easel.position.set(-0.7, 0, 0.5); easel.rotation.y = Math.PI + 0.9;
        return [easel, cyl(0.18, 0.5, C.woodDark, 0.2, 0, 1.6), box(0.5, 0.35, 0.03, 0xf2c84b, 0.9, 0, 0.2)];
      }
    }
  };
  /** What the performer holds or keeps in the air, by act: positioned every frame in act(). */
  const carriedFor = (kind: ActKind, part: number): THREE.Object3D[] => {
    if (kind === 'juggler') return [0xff5fb8, 0xf2c84b, 0x5fe0e0].map((c) => mesh(new THREE.SphereGeometry(0.07, 10, 8), c));
    if (kind === 'fiddler') {
      const fiddle = box(0.18, 0.42, 0.07, 0x9a5a2a, 0, 0, 0), bow = cyl(0.008, 0.62, 0xe8e2d6, 0, 0, 0);
      bow.rotation.z = Math.PI / 2;
      return [fiddle, bow];
    }
    if (kind === 'band' && part === 0) {
      const g = new THREE.Group();
      g.add(box(0.34, 0.3, 0.08, 0xff5fb8, 0, -0.32, 0), box(0.26, 0.16, 0.08, 0xff5fb8, 0, -0.04, 0), box(0.06, 0.55, 0.04, C.woodDark, 0, 0.1, 0.01), box(0.09, 0.12, 0.04, INK, 0, 0.65, 0.01));
      g.rotation.z = 1.1;
      return [g];
    }
    return [];
  };

  for (const s of ctx.world.acts) {
    const kind = actKind(s.name);
    if (!kind) continue;
    actPlaces(kind, s).forEach((at, part) => {
      const colors = OUTFIT[kind];
      const n = ctx.spawnNpc('human', at.x, at.z, colors[part % colors.length]!, WHO[kind][part % WHO[kind].length]!);
      // The stage is a platform: stand them on it, not inside it.
      n.body.y = Math.max(n.body.y, at.y + 0.05);
      const p = makePerformer(kind, part, n, at, restPlace(at, (x, z) => clear(x, z, at.y)));
      const gear = group(at), packed = group(p.rest);
      gear.add(...gearFor(kind, part));
      packed.add(box(0.7, 0.42, 0.45, kind === 'statue' ? 0x8a8a8a : 0x3d2819, 0, 0, 0), box(0.72, 0.04, 0.47, 0xf2c84b, 0, 0.2, 0));
      const items = carriedFor(kind, part);
      let carried: THREE.Group | null = null;
      if (items.length) { carried = group(at); carried.add(...items); }
      kept.push({ p, gear, packed, carried, parts: items });
    });
  }

  /** Puts the carried props where the act wants them this moment, in the performer's own frame. */
  const animate = (k: Kept, t: number): void => {
    const { p, carried, parts } = k;
    if (!carried) return;
    const b = p.npc.body;
    carried.position.set(b.x, b.y, b.z);
    carried.rotation.y = p.npc.facing;
    if (p.kind === 'juggler') {
      // A cascade: each ball rises from one hand and drops into the other, the three a third of a throw apart.
      parts.forEach((ball, i) => {
        const run = t * 1.6 + i / 3, ph = run % 1, side = Math.floor(run) % 2 ? 1 : -1;
        ball.position.set(side * (0.26 - ph * 0.52), 1.02 + Math.sin(ph * Math.PI) * 0.78, 0.36);
      });
    } else if (p.kind === 'fiddler') {
      const bow = Math.sin(t * 3.2);
      parts[0]!.position.set(0.2, 1.3, 0.22); parts[0]!.rotation.set(-1.2, 0, 0.5);
      parts[1]!.position.set(0.05 - bow * 0.18, 1.36, 0.34); parts[1]!.rotation.set(0, 0.3, Math.PI / 2 + 0.25);
    } else if (p.kind === 'band') {
      parts[0]!.position.set(0, 1.0, 0.2);
    }
  };

  return {
    step(dt) {
      clock += dt;
      const t = dayTime(), heroes = ctx.heroes();
      const acting = kept.map((k) => (tendPerformer(k.p, t, dt) === 'act' ? k.p.npc.body : null));
      // A hero walking up gets a line from the act nearest them: one act at a time, and not the same act again for a while.
      if (clock - anyLine < ANY_COOLDOWN) return;
      const i = nearestAct(acting, heroes);
      const kind = kept[i]?.p.kind;
      if (!kind || clock - (lastLine.get(kind) ?? -ACT_COOLDOWN) < ACT_COOLDOWN) return;
      anyLine = clock; lastLine.set(kind, clock);
      ctx.say(tk(`act.${kind}.${rng.int(1, ACT_LINES)}`), 4);
    },
    render(time, _frame, eyes) {
      for (const k of kept) {
        const at = k.p.at, close = eyes.some((e) => Math.hypot(e.x - at.x, e.z - at.z) < REACH);
        const on = onDuty(k.p.kind, dayTime()), acting = k.p.state === 'act';
        k.gear.visible = close && on;
        k.packed.visible = close && !on;
        if (k.carried) {
          k.carried.visible = close && acting;
          if (close && acting) animate(k, time);
        }
      }
    },
    watching() {
      const out: Partial<Record<ActKind, number>> = {}, mine = new Set(kept.map((k) => k.p.npc));
      for (const k of kept) {
        if (k.p.part) continue;
        const at = k.p.at, r = k.p.kind === 'band' ? 9 : 4.5;
        out[k.p.kind] = ctx.npcs.filter((n) => !mine.has(n) && !n.dead && !n.rag && Math.hypot(n.body.x - at.x, n.body.z - at.z) < r && Math.hypot(n.body.vx, n.body.vz) < 0.3).length;
      }
      return out;
    },
    list: () => kept.map((k) => ({ kind: k.p.kind, part: k.p.part, x: k.p.npc.body.x, y: k.p.npc.body.y, z: k.p.npc.body.z, homeX: k.p.at.x, homeZ: k.p.at.z, state: k.p.state, pose: k.p.npc.rag ? 'limp' : k.p.npc.pose, index: ctx.npcs.indexOf(k.p.npc) })),
  };
}
