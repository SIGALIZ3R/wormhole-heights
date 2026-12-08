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
function dome(around: number, up: number): THREE.BufferGeometry {
  const top = new THREE.SphereGeometry(0.5, around, up, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1).translate(0, -0.5, 0);
  const base = new THREE.CircleGeometry(0.5, around).rotateX(Math.PI / 2).translate(0, -0.5, 0);
  return mergeGeometries([top, base])!;
}

/**
 * Unit-sized geometry per instanced shape; 'round' is built per block instead (see soften).
 * `light` is the cheaper cut for furniture and clutter, which are small on screen and many.
 */
const GEOMS: Record<Exclude<Shape, 'round'>, (light: boolean) => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: (light) => new THREE.CylinderGeometry(0.5, 0.5, 1, light ? 10 : 18),
  sphere: (light) => (light ? new THREE.SphereGeometry(0.5, 10, 7) : new THREE.SphereGeometry(0.5, 14, 8)),
  cone: (light) => new THREE.ConeGeometry(0.5, 1, light ? 10 : 18),
  prismX: prism,
  prismZ: () => prism().rotateY(Math.PI / 2),
  dome: (light) => (light ? dome(12, 5) : dome(24, 9)),
};

/** The three ways a block is drawn: structure (always), outdoor detail (close up), interiors (closer still). */
type Tier = 0 | 1 | 2;
const STRUCTURE = 0, DETAIL = 1, INSIDE = 2;
/** Side of the square map cells each tier is drawn in, metres. Small cells for what is culled by distance. */
const CELL = [96, 36, 24] as const;
/** How near a camera must be to a chunk's bounding sphere for it to be drawn, metres. */
const REACH = [Infinity, 105, 48] as const;

type Slot = { mesh: THREE.InstancedMesh; i: number } | { soft: THREE.Mesh; from: number; count: number };
/** A piece of the world that is only drawn near a camera: bounding sphere and the distance it shows up at. */
interface Chunk { obj: THREE.Object3D; x: number; y: number; z: number; reach: number; r: number }

/**
 * Draws every block with instanced meshes: one per shape, lit or glowing, per map cell.
 * Rounded boxes are merged into one mesh per cell instead, so their corner radius stays true whatever the block's proportions.
 * Blocks flagged `inside` or `detail` get their own smaller cells and lighter geometry, and cull() hides those far from the camera.
 * Blocks can be hidden again (smashed). Ink lines come from the frame-wide InkPass.
 */
export class WorldMesh {
  readonly group = new THREE.Group();
  private readonly where = new Map<Block, Slot>();
  private readonly chunks: Chunk[] = [];
  private readonly geoms = new Map<string, THREE.BufferGeometry>();
  /** Shared by every chunk: lit and glowing, coloured per instance and per vertex. */
  private readonly mats = { lit: toonInstanced(), glow: new THREE.MeshBasicMaterial({ color: 0xffffff }), softLit: toonVertex(), softGlow: new THREE.MeshBasicMaterial({ vertexColors: true }) };

  constructor(blocks: Block[]) {
    const buckets = new Map<string, Block[]>();
    for (const b of blocks) {
      // Split by map cell as well, so whole neighbourhoods outside the view (or out of reach) are skipped.
      const tier: Tier = b.inside ? INSIDE : b.detail ? DETAIL : STRUCTURE, cell = CELL[tier];
      const key = `${tier}:${b.shape ?? 'box'}:${b.glow ? 1 : 0}:${Math.floor(b.x / cell)}:${Math.floor(b.z / cell)}`;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(b);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    const col = new THREE.Color();
    for (const [key, list] of buckets) {
      const [t, shape, glow] = key.split(':') as [string, Shape, string];
      const tier = Number(t) as Tier;
      if (shape === 'round') { this.soften(list, glow === '1', tier).name = key; continue; }
      const mesh = new THREE.InstancedMesh(this.geom(shape, tier !== STRUCTURE), glow === '1' ? this.mats.glow : this.mats.lit, list.length);
      list.forEach((b, i) => {
        m.compose(p.set(b.x, b.y, b.z), q, s.set(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(b.color));
        this.where.set(b, { mesh, i });
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = key;
      this.keep(mesh, mesh.boundingSphere!, tier);
    }
  }

  /** One geometry per shape and weight, shared by all its chunks. */
  private geom(shape: Exclude<Shape, 'round'>, light: boolean): THREE.BufferGeometry {
    const key = `${shape}:${light ? 1 : 0}`;
    let g = this.geoms.get(key);
    if (!g) this.geoms.set(key, (g = GEOMS[shape](light)));
    return g;
  }

  /** Adds a finished chunk to the scene and, if its tier is culled by distance, to the list cull() walks. */
  private keep(obj: THREE.Object3D, ball: THREE.Sphere, tier: Tier): void {
    this.group.add(obj);
    if (tier !== STRUCTURE) this.chunks.push({ obj, x: ball.center.x, y: ball.center.y, z: ball.center.z, reach: REACH[tier], r: ball.radius });
  }

  /** One merged, vertex-coloured mesh of rounded boxes. */
  private soften(list: Block[], glow: boolean, tier: Tier): THREE.Mesh {
    const shapes = new Map<string, THREE.BufferGeometry>();
    const parts = list.map((b) => {
      const key = `${b.w}|${b.h}|${b.d}`;
      let g = shapes.get(key);
      if (!g) {
        const r = Math.min(0.3 * Math.min(b.w, b.h, b.d), 0.4);
        shapes.set(key, (g = new RoundedBoxGeometry(b.w, b.h, b.d, tier === STRUCTURE && r > 0.3 ? 2 : 1, r)));
      }
      return g;
    });
    const total = parts.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), rgb = new Float32Array(total * 3);
    const geo = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(geo, glow ? this.mats.softGlow : this.mats.softLit);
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
    this.keep(mesh, geo.boundingSphere!, tier);
    return mesh;
  }

  /**
   * Shows interiors only within 48 m of `eye` and outdoor detail within 105 m (measured to each chunk's bounding sphere).
   * Call it with the camera's position before drawing each view; until the first call everything is visible.
   * `k` scales both distances: the ink pass draws with less, since a far-off bin's outline is thinner than a pixel.
   */
  cull(eye: THREE.Vector3, k = 1): void {
    for (const c of this.chunks) {
      const dx = eye.x - c.x, dy = eye.y - c.y, dz = eye.z - c.z, far = c.reach * k + c.r;
      c.obj.visible = dx * dx + dy * dy + dz * dz <= far * far;
    }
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
