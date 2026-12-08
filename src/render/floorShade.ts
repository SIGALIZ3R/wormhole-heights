import * as THREE from 'three';
import { raycast } from '../sim/collide';
import type { Block, BlockIndex } from '../world/blocks';

/**
 * Grounding shade under furniture: a soft dark patch on the floor under every piece of indoor furniture, a little
 * wider than the piece. Indoors no sun reaches the floor, so without it a sofa or a counter reads as pasted onto the
 * room. (The lit frame is bright and compressed afterwards, so a patch has to be strong to read at all.) Worked out once from the blocks; one instanced mesh of flat quads, no lights and no shadow map involved.
 */
export interface FloorShade { mesh: THREE.InstancedMesh; count: number }


export interface Patch { x: number; y: number; z: number; w: number; d: number; alpha: number; rim: number }

/** The patches for a set of blocks: exported for the unit test. */
export function floorPatches(blocks: readonly Block[], index: BlockIndex, max = 9000): Patch[] {
  // A flat thing lying on the floor (a rug, a mat): shade falls on it, it throws none. A table top is as thin but stands clear.
  const lying = new Map<Block, boolean>();
  const flat = (b: Block): boolean => {
    if (b.h > 0.12 || Math.min(b.w, b.d) < 0.8) return false;
    let v = lying.get(b);
    if (v === undefined) lying.set(b, (v = !!raycast(b.x, b.y - b.h / 2 + 0.01, b.z, 0, -1, 0, 0.07, index, undefined, (o) => o === b)));
    return v;
  };
  /** A piece of furniture by its size, as against the room it stands in (floors, walls). */
  const piece = (b: Block): boolean => Math.max(b.w, b.d) <= 5 && b.h <= 2.4 && !flat(b);
  const cand = blocks.filter((b) => piece(b) && !b.ghost && !b.glow && !b.breakable && Math.max(b.w, b.d) >= 0.3 && Math.min(b.w, b.d) >= 0.14)
    .sort((a, b) => b.w * b.d - a.w * a.d);
  const out: Patch[] = [], cells = new Map<string, Patch[]>();
  // Floor finishes are drawn-only sheets over the slab (boards, tiles, rugs): the shade has to lie on top of those.
  const finish = new Map<string, Block[]>();
  for (const b of blocks) {
    if (!b.ghost || b.glow || b.h > 0.12 || Math.min(b.w, b.d) < 0.3 || Math.max(b.w, b.d) > 40) continue;
    for (let i = Math.floor((b.x - b.w / 2) / 6); i <= Math.floor((b.x + b.w / 2) / 6); i++) for (let j = Math.floor((b.z - b.d / 2) / 6); j <= Math.floor((b.z + b.d / 2) / 6); j++) {
      const k = `${i},${j}`;
      let l = finish.get(k);
      if (!l) finish.set(k, (l = []));
      l.push(b);
    }
  }
  const top = (x: number, y: number, z: number): number => {
    let t = y;
    for (const f of finish.get(key(x, z)) ?? []) { const ft = f.y + f.h / 2; if (ft > t && ft < y + 0.16 && Math.abs(f.x - x) <= f.w / 2 && Math.abs(f.z - z) <= f.d / 2) t = ft; }
    return t;
  };
  const key = (x: number, z: number): string => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  for (const b of cand) {
    if (out.length >= max) break;
    const bottom = b.y - b.h / 2;
    // The floor under it: the first structure (or rug) below, looking through other furniture.
    const hit = raycast(b.x, bottom + 0.05, b.z, 0, -1, 0, 1.0, index, undefined, (o) => o === b || piece(o));
    if (!hit || !hit.block) continue;
    const gap = Math.max(0, hit.dist - 0.05), y = top(b.x, bottom - gap, b.z);
    if (gap > 0.9) continue;
    // Indoors only: flagged so, or with a ceiling over it. Out of doors the sun's own shadows do this.
    if (!b.inside && !raycast(b.x, b.y + b.h / 2 + 0.05, b.z, 0, 1, 0, 7, index, undefined, (o) => o === b || piece(o))) continue;
    const rim = 0.34 + gap * 0.3;
    const p: Patch = { x: b.x, y, z: b.z, w: b.w + rim * 2, d: b.d + rim * 2, alpha: 0.86 * (1 - gap / 3), rim };
    // One patch per piece: a part whose patch lies within a bigger part's (a sofa's back over its base) adds nothing.
    let covered = false;
    const cx = Math.floor(b.x / 6), cz = Math.floor(b.z / 6);
    for (let i = cx - 1; i <= cx + 1 && !covered; i++) for (let j = cz - 1; j <= cz + 1 && !covered; j++) for (const q of cells.get(`${i},${j}`) ?? []) {
      if (Math.abs(q.y - y) < 0.2 && Math.abs(q.x - p.x) + p.w / 2 <= q.w / 2 + 0.06 && Math.abs(q.z - p.z) + p.d / 2 <= q.d / 2 + 0.06) { covered = true; break; }
    }
    if (covered) continue;
    out.push(p);
    const k = key(b.x, b.z);
    let list = cells.get(k);
    if (!list) cells.set(k, (list = []));
    list.push(p);
  }
  return out;
}

export function buildFloorShade(blocks: readonly Block[], index: BlockIndex): FloorShade {
  const patches = floorPatches(blocks, index);
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const data = new Float32Array(Math.max(1, patches.length) * 3);
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'attribute vec3 shade; varying vec2 vUv; varying vec3 vS; void main() { vUv = uv; vS = shade; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    // Full strength under the piece, fading over the rim (given per patch as a share of each side).
    fragmentShader: 'varying vec2 vUv; varying vec3 vS; void main() { vec2 e = min(vUv, 1.0 - vUv) / vS.yz; float a = smoothstep(0.0, 1.0, min(e.x, 1.0)) * smoothstep(0.0, 1.0, min(e.y, 1.0)); gl_FragColor = vec4(0.02, 0.0, 0.06, a * vS.x); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, patches.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  patches.forEach((c, i) => {
    mesh.setMatrixAt(i, m.compose(p.set(c.x, c.y + 0.022, c.z), q, s.set(c.w, 1, c.d)));
    data[i * 3] = c.alpha; data[i * 3 + 1] = Math.min(0.5, (c.rim * 1.25) / c.w); data[i * 3 + 2] = Math.min(0.5, (c.rim * 1.25) / c.d);
  });
  geo.setAttribute('shade', new THREE.InstancedBufferAttribute(data, 3));
  mesh.count = patches.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.userData.noInk = true;
  mesh.renderOrder = 1;
  mesh.name = 'floor-shade';
  mesh.visible = patches.length > 0;
  return { mesh, count: patches.length };
}
