import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Block, Shape } from '../world/blocks';
import { toonInstanced, toonVertex } from './toon';

/** Gable roof: triangle in the y/z plane, ridge along x. Flat faces, unit bounds. */
function prism(): THREE.BufferGeometry {
  const A = [-0.5, -0.5, -0.5], B = [-0.5, -0.5, 0.5], R = [-0.5, 0.5, 0], a = [0.5, -0.5, -0.5], b = [0.5, -0.5, 0.5], r = [0.5, 0.5, 0];
  const tris = [[A, B, R], [a, r, b], [A, R, r], [A, r, a], [B, b, r], [B, r, R], [A, a, b], [A, b, B]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
  g.computeVertexNormals();
  return g;
}

/** Upper half of an ellipsoid with a closed flat base, unit bounds. */
function dome(): THREE.BufferGeometry {
  const top = new THREE.SphereGeometry(0.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1).translate(0, -0.5, 0);
  const base = new THREE.CircleGeometry(0.5, 32).rotateX(Math.PI / 2).translate(0, -0.5, 0);
  return mergeGeometries([top, base])!;
}

/** Unit-sized geometry per instanced shape; 'round' is built per block instead (see soften). */
const GEOMS: Record<Exclude<Shape, 'round'>, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
  sphere: () => new THREE.SphereGeometry(0.5, 32, 20),
  cone: () => new THREE.ConeGeometry(0.5, 1, 32),
  prismX: prism,
  prismZ: () => prism().rotateY(Math.PI / 2),
  dome,
};

/** Side of the square map cells the world is drawn in, metres. */
const CELL = 72;

type Slot = { mesh: THREE.InstancedMesh; i: number } | { soft: THREE.Mesh; from: number; count: number };

/**
 * Draws every block with a handful of instanced meshes (one per shape, lit and glowing).
 * Rounded boxes are merged into one mesh instead, so their corner radius stays true whatever the block's proportions.
 * Blocks can be hidden again (smashed). Ink lines come from the frame-wide InkPass.
 */
export class WorldMesh {
  readonly group = new THREE.Group();
  private readonly where = new Map<Block, Slot>();

  constructor(blocks: Block[]) {
    const buckets = new Map<string, Block[]>();
    for (const b of blocks) {
      // Split by map cell as well, so whole neighbourhoods outside the view are skipped.
      const key = `${b.shape ?? 'box'}:${b.glow ? 1 : 0}:${Math.floor(b.x / CELL)}:${Math.floor(b.z / CELL)}`;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(b);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    for (const [key, list] of buckets) {
      const [shape, glow] = key.split(':') as [Shape, string];
      if (shape === 'round') { this.soften(list, glow === '1'); continue; }
      const mat = glow === '1' ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : toonInstanced();
      const mesh = new THREE.InstancedMesh(GEOMS[shape](), mat, list.length);
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(b.color));
        this.where.set(b, { mesh, i });
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  /** One merged, vertex-coloured mesh of rounded boxes. */
  private soften(list: Block[], glow: boolean): void {
    const shapes = new Map<string, THREE.BufferGeometry>();
    const parts = list.map((b) => {
      const key = `${b.w}|${b.h}|${b.d}`;
      let g = shapes.get(key);
      if (!g) {
        const r = Math.min(0.3 * Math.min(b.w, b.h, b.d), 0.4);
        shapes.set(key, (g = new RoundedBoxGeometry(b.w, b.h, b.d, r > 0.12 ? 2 : 1, r)));
      }
      return g;
    });
    const total = parts.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), rgb = new Float32Array(total * 3);
    const geo = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonVertex());
    const col = new THREE.Color();
    let at = 0;
    list.forEach((b, k) => {
      const p = parts[k]!.getAttribute('position').array, n = parts[k]!.getAttribute('normal').array;
      const count = p.length / 3;
      col.setHex(b.color);
      for (let i = 0; i < count; i++) {
        const o = (at + i) * 3;
        pos[o] = p[i * 3]! + b.x; pos[o + 1] = p[i * 3 + 1]! + b.y; pos[o + 2] = p[i * 3 + 2]! + b.z;
        rgb[o] = col.r; rgb[o + 1] = col.g; rgb[o + 2] = col.b;
      }
      nor.set(n, at * 3);
      this.where.set(b, { soft: mesh, from: at, count });
      at += count;
    });
    for (const g of shapes.values()) g.dispose();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    geo.computeBoundingSphere();
    this.group.add(mesh);
  }

  /** Makes a block vanish (it was smashed). */
  hide(b: Block): void {
    const w = this.where.get(b);
    if (!w) return;
    if ('mesh' in w) {
      w.mesh.setMatrixAt(w.i, new THREE.Matrix4().makeScale(0, 0, 0));
      w.mesh.instanceMatrix.needsUpdate = true;
    } else {
      const pos = w.soft.geometry.getAttribute('position') as THREE.BufferAttribute;
      (pos.array as Float32Array).fill(0, w.from * 3, (w.from + w.count) * 3);
      pos.needsUpdate = true;
    }
    this.where.delete(b);
  }
}
