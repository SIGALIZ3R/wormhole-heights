import * as THREE from 'three';
import { raycast } from '../sim/collide';
import type { Block, BlockIndex } from '../world/blocks';
import { C } from '../world/palette';

/**
 * Lit windows after dark: a warm pane over the outside face of most of the town's windows (the academy's too), faded in by how
 * dark it is, so the home streets read as lived in at night and not as rows of dark boxes. One instanced mesh; from
 * indoors nothing changes (the panes face out).
 */
export interface WindowGlow { mesh: THREE.InstancedMesh; /** How many windows light up. */ count: number; /** Call each frame with how far the lights are on (0 off .. 1 on, sim/daylight.ts lightsOn) where the view is. */ set(on: number): void }

/** Which side of a pane is outdoors: the one with no roof over a point a metre from the glass. 0 if both or neither are roofed. */
export function outwardSide(b: Block, index: BlockIndex): { nx: number; nz: number } | null {
  const alongX = b.w >= b.d, nx = alongX ? 0 : 1, nz = alongX ? 1 : 0;
  const roofed = (s: number): boolean => !!raycast(b.x + nx * s, b.y, b.z + nz * s, 0, 1, 0, 9, index);
  const a = roofed(1), c = roofed(-1);
  if (a === c) return null;
  return a ? { nx: -nx, nz: -nz } : { nx, nz };
}

/** True for a block that is a window's glass: a thin upright sheet of window glass of some size. */
export const isPane = (b: Block): boolean => b.color === C.glass && !b.glow && Math.min(b.w, b.d) <= 0.14 && Math.max(b.w, b.d) >= 0.5 && Math.max(b.w, b.d) <= 4.2 && b.h >= 0.5 && b.h <= 2.6 && (b.shape ?? 'box') === 'box';

export function buildWindowGlow(blocks: readonly Block[], index: BlockIndex, share = 0.85): WindowGlow {
  const panes: { b: Block; nx: number; nz: number; tone: number }[] = [];
  for (const b of blocks) {
    if (!isPane(b) || Math.abs(b.x) > 400 || Math.abs(b.z) > 400) continue;
    // The same windows every night: picked by where they are, room by room (panes of one window share a cell).
    const h = Math.sin(Math.floor(b.x / 2.5) * 127.1 + Math.floor(b.z / 2.5) * 311.7 + Math.floor(b.y / 2.4) * 74.7) * 43758.5453, pick = h - Math.floor(h);
    if (pick > share) continue;
    const out = outwardSide(b, index);
    if (out) panes.push({ b, ...out, tone: pick / share });
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 } },
    vertexShader: 'attribute vec3 tint; varying vec2 vUv; varying vec3 vTint; void main() { vUv = uv; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    // Brighter low down, where the lamp is; a curtain line across the top.
    fragmentShader: 'uniform float uAmt; varying vec2 vUv; varying vec3 vTint; void main() { float k = mix(1.0, 0.72, smoothstep(0.2, 1.0, vUv.y)) * (1.0 - 0.25 * step(0.86, vUv.y)); gl_FragColor = vec4(vTint * k, uAmt); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  const tint = new Float32Array(Math.max(1, panes.length) * 3);
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, panes.length));
  mesh.count = panes.length;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const TONES = [0xffd98a, 0xffc978, 0xffe6b0, 0xf6c08a];
  panes.forEach(({ b, nx, nz, tone }, i) => {
    const thick = Math.min(b.w, b.d), len = Math.max(b.w, b.d);
    q.setFromAxisAngle(up, Math.atan2(nx, nz));
    mesh.setMatrixAt(i, m.compose(p.set(b.x + nx * (thick / 2 + 0.035), b.y, b.z + nz * (thick / 2 + 0.035)), q, s.set(len, b.h, 1)));
    col.setHex(TONES[Math.floor(tone * TONES.length) % TONES.length]!);
    tint[i * 3] = col.r; tint[i * 3 + 1] = col.g; tint[i * 3 + 2] = col.b;
  });
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.userData.noInk = true;
  mesh.renderOrder = 1;
  mesh.name = 'window-glow';
  mesh.visible = false;
  return { mesh, count: panes.length, set(on) { const amt = Math.max(0, Math.min(1, on)); mesh.visible = amt > 0.01 && panes.length > 0; mat.uniforms.uAmt!.value = amt * 0.92; } };
}
