import * as THREE from 'three';
import type { Block, Shape } from '../world/blocks';
import { toonInstanced } from './toon';

const GEOMS: Record<Shape, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  sphere: () => new THREE.SphereGeometry(0.5, 14, 10),
  cone: () => new THREE.ConeGeometry(0.5, 1, 14),
};

/**
 * Draws every block with a handful of instanced meshes (one per shape, lit and glowing),
 * plus one line mesh for the inked edges of boxes. Blocks can be hidden again (smashed).
 */
export class WorldMesh {
  readonly group = new THREE.Group();
  private readonly where = new Map<Block, { mesh: THREE.InstancedMesh; i: number; edge: number }>();
  private edges: THREE.LineSegments | null = null;

  constructor(blocks: Block[]) {
    const buckets = new Map<string, Block[]>();
    for (const b of blocks) {
      const key = `${b.shape ?? 'box'}:${b.glow ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(b);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    const edgePos: number[] = [];
    for (const [key, list] of buckets) {
      const [shape, glow] = key.split(':') as [Shape, string];
      const mat = glow === '1' ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : toonInstanced();
      const mesh = new THREE.InstancedMesh(GEOMS[shape](), mat, list.length);
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(b.color));
        let edge = -1;
        // Ink only boxes big enough to matter; thin decals would just flicker.
        if (shape === 'box' && Math.min(b.w, b.h, b.d) > 0.1) {
          edge = edgePos.length;
          pushBoxEdges(edgePos, b);
        }
        this.where.set(b, { mesh, i, edge });
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    this.edges = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1d1b2a }));
    this.edges.frustumCulled = false;
    this.group.add(this.edges);
  }

  /** Makes a block vanish (it was smashed). */
  hide(b: Block): void {
    const w = this.where.get(b);
    if (!w) return;
    w.mesh.setMatrixAt(w.i, new THREE.Matrix4().makeScale(0, 0, 0));
    w.mesh.instanceMatrix.needsUpdate = true;
    if (w.edge >= 0 && this.edges) {
      const pos = this.edges.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < 72; k++) (pos.array as Float32Array)[w.edge + k] = 0;
      pos.needsUpdate = true;
    }
    this.where.delete(b);
  }
}

function pushBoxEdges(out: number[], b: Block): void {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, y0 = b.y - b.h / 2, y1 = b.y + b.h / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
  for (const i of e) out.push(c[i]![0]!, c[i]![1]!, c[i]![2]!);
}
