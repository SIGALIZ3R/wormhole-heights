import * as THREE from 'three';
import type { ItemId } from '../sim/effects';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon, toonVertex } from './toon';

/**
 * The things that lie about to be picked up: one small model per snack and a heart for health, about half a metre tall,
 * shaded and inked like everything else (so they dim at night with the street) over the same thin halo the weapons float on.
 * Built from the origin up; the caller spins and bobs the group.
 */

const CREAM = 0xf4ecd8, DARK = 0x2c2a3a, STEEL = 0xaeb4c2;

const mesh = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): THREE.Mesh => {
  const m = new THREE.Mesh(g, toon(color));
  m.position.set(x, y, z);
  return m;
};
const tube = (rt: number, rb: number, h: number, color: number, y: number, seg = 14): THREE.Mesh => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), color, 0, y, 0);
const tint = (color: number, k: number): number => new THREE.Color(color).multiplyScalar(k).getHex();

/** A straw leaning out of a cup. */
function straw(y: number, color: number): THREE.Mesh {
  const s = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), color, 0.05, y, 0);
  s.rotation.z = -0.28;
  return s;
}

const BUILD: Record<ItemId, (g: THREE.Group, c: number) => void> = {
  // Moon Malt: a stoneware mug with a head on it.
  brew: (g, c) => {
    g.add(tube(0.15, 0.13, 0.3, c, 0.15), tube(0.155, 0.155, 0.04, tint(c, 0.75), 0.04), tube(0.155, 0.155, 0.03, tint(c, 0.75), 0.26));
    const handle = mesh(new THREE.TorusGeometry(0.085, 0.026, 6, 12, Math.PI), tint(c, 0.8), 0.14, 0.16, 0);
    handle.rotation.z = -Math.PI / 2;
    g.add(handle);
    for (const [x, y, z, r] of [[0, 0.32, 0, 0.11], [0.07, 0.34, 0.04, 0.07], [-0.06, 0.35, -0.03, 0.075], [0.01, 0.4, -0.01, 0.06], [-0.13, 0.24, 0.05, 0.035]] as const) g.add(mesh(new THREE.SphereGeometry(r, 10, 7), CREAM, x, y, z));
  },
  // Kaleido Drops: a round apothecary bottle with a rubber dropper.
  drops: (g, c) => {
    const flask = mesh(new THREE.SphereGeometry(0.15, 14, 10), c, 0, 0.15, 0);
    flask.scale.y = 0.92;
    const label = tube(0.153, 0.153, 0.09, CREAM, 0.15);
    const bulb = mesh(new THREE.SphereGeometry(0.06, 10, 8), DARK, 0, 0.43, 0);
    bulb.scale.y = 1.35;
    g.add(flask, label, tube(0.05, 0.07, 0.08, c, 0.3), tube(0.062, 0.062, 0.035, DARK, 0.35), bulb);
  },
  // Couch Leaf: a preserving jar with a sprig in it.
  leaf: (g, c) => {
    g.add(tube(0.14, 0.14, 0.3, 0xcfe6dc, 0.15, 12), tube(0.15, 0.15, 0.05, STEEL, 0.325, 12), tube(0.06, 0.06, 0.03, STEEL, 0.365, 10), tube(0.143, 0.143, 0.1, CREAM, 0.12, 12));
    for (const [a, y, s] of [[0.3, 0.42, 1], [2.5, 0.46, 0.85], [4.4, 0.44, 0.9]] as const) {
      const leaf = mesh(new THREE.SphereGeometry(0.075, 8, 6), c, Math.cos(a) * 0.07, y, Math.sin(a) * 0.07);
      leaf.scale.set(s, 0.28, 0.55 * s);
      leaf.rotation.set(0.5, -a, 0.6);
      g.add(leaf);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 5), tint(c, 0.6), 0, 0.41, 0));
  },
  // Bulk Pill: one fat two-tone capsule, on the slant.
  bulk: (g, c) => {
    const pill = new THREE.Group();
    const half = (color: number, flip: number): THREE.Mesh => {
      const m = mesh(new THREE.CapsuleGeometry(0.105, 0.13, 5, 12), color, 0, flip * 0.09, 0);
      return m;
    };
    pill.add(half(c, 1), half(CREAM, -1), tube(0.108, 0.108, 0.025, tint(c, 0.7), 0));
    pill.position.y = 0.24; pill.rotation.z = 0.7;
    g.add(pill);
  },
  // Shrink Fizz: a drinks can with a ring pull and a bent straw.
  shrink: (g, c) => {
    g.add(tube(0.11, 0.11, 0.32, c, 0.18, 14), tube(0.095, 0.11, 0.03, STEEL, 0.355, 14), tube(0.11, 0.095, 0.03, STEEL, 0.015, 14), tube(0.113, 0.113, 0.07, CREAM, 0.2, 14));
    const pull = mesh(new THREE.TorusGeometry(0.03, 0.009, 5, 10), DARK, 0.03, 0.375, 0);
    pull.rotation.x = Math.PI / 2;
    g.add(pull, straw(0.47, CREAM));
  },
  // Turbo Slush: a paper cup, domed lid, a straw and far too much ice.
  turbo: (g, c) => {
    g.add(tube(0.15, 0.1, 0.32, CREAM, 0.16, 14), tube(0.153, 0.125, 0.1, c, 0.19, 14), tube(0.16, 0.16, 0.025, STEEL, 0.325, 14));
    const dome = mesh(new THREE.SphereGeometry(0.145, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, 0.335, 0);
    dome.scale.y = 0.75;
    g.add(dome, straw(0.5, 0xe5484d));
  },
};

let paint: THREE.Material | null = null;
const baked = new Map<string, THREE.BufferGeometry>();
/**
 * Welds a model's parts into one vertex-coloured mesh (one draw call each, however many there are lying about), built
 * once per `key` and shared.
 */
function bake(key: string, make: () => THREE.Object3D): THREE.Mesh {
  let geo = baked.get(key);
  if (!geo) {
    const root = make();
    root.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const placed = m.geometry.clone().applyMatrix4(m.matrixWorld), g = placed.index ? placed.toNonIndexed() : placed, c = (m.material as THREE.MeshToonMaterial).color, count = g.getAttribute('position').count;
      const rgb = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) c.toArray(rgb, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      g.deleteAttribute('uv');
      parts.push(g);
    });
    geo = mergeGeometries(parts)!;
    baked.set(key, geo);
  }
  return new THREE.Mesh(geo, (paint ??= toonVertex()));
}

/** A snack as it lies in the world. */
export function buildItemPickup(id: ItemId, color: number): THREE.Group {
  const out = new THREE.Group();
  out.add(bake(`${id}:${color}`, () => { const g = new THREE.Group(); BUILD[id](g, color); g.position.y = -0.22; return g; }), halo(color, 0.34));
  return out;
}

function heartGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.24);
  s.bezierCurveTo(-0.34, 0.0, -0.3, 0.3, -0.13, 0.3);
  s.bezierCurveTo(-0.05, 0.3, 0, 0.24, 0, 0.17);
  s.bezierCurveTo(0, 0.24, 0.05, 0.3, 0.13, 0.3);
  s.bezierCurveTo(0.3, 0.3, 0.34, 0.0, 0, -0.24);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.05);
  return geo;
}

/** Health: a plump heart, stood on its point. */
export function buildHealthPickup(color: number): THREE.Group {
  const out = new THREE.Group();
  out.add(bake(`heart:${color}`, () => {
    const g = new THREE.Group();
    const shine = mesh(new THREE.SphereGeometry(0.045, 8, 6), 0xffffff, -0.13, 0.2, 0.1);
    shine.scale.set(1, 1.5, 0.4); shine.rotation.z = 0.5;
    g.add(mesh(heartGeo(), color, 0, 0.06, 0), shine);
    return g;
  }), halo(color, 0.36));
  return out;
}

/** The thin ring a pickup floats over, so it reads as "take me" from across a street. Not inked. */
function halo(color: number, r: number): THREE.Mesh {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 28).rotateX(Math.PI / 2), toon(color, true));
  ring.position.y = -0.3;
  ring.userData.noInk = true;
  return ring;
}
