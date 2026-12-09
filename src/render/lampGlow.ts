import * as THREE from 'three';
import type { Block } from '../world/blocks';
import { C } from '../world/palette';

/**
 * Pools of light on the ground under every street lamp and park globe, for after dark: the scene has two lights (sun and
 * sky), so a lamp head that only glows lights nothing. One instanced, additive disc per lamp, faded in with the town's
 * lights (sim/daylight.ts lightsOn). `extra` adds pools that have no lamp head among the blocks: porch lights by the
 * front doors of homes, shop fronts, each with its own size (metres across) and colour.
 */
export interface LampGlow {
  mesh: THREE.InstancedMesh;
  /** How many street lamps and globes have a pool. */
  lamps: number;
  /** Porch and shop-front pools. */
  extras: number;
  /** Call each frame with how far the lights are on (0 off .. 1 on) where the view is. */
  set(on: number): void;
}
export interface GlowSpot { x: number; z: number; size: number; color: number }

export function buildLampGlow(blocks: readonly Block[], ground: (x: number, z: number) => number, extra: readonly GlowSpot[] = []): LampGlow {
  // A lamp head is a glowing lamp-coloured block hung well over head height: an arm's slab or a park globe.
  const heads = blocks.filter((b) => b.glow && b.ghost && b.color === C.lamp && (b.shape === 'round' || b.shape === 'sphere') && Math.abs(b.x) < 600 && b.y - ground(b.x, b.z) > 3 && b.y - ground(b.x, b.z) < 7 && b.w <= 1.2 && b.d <= 1.2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 } },
    vertexShader: 'attribute vec3 tint; varying vec2 vUv; varying vec3 vTint; void main() { vUv = uv; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    // A bright core that falls off softly, so the street under a lamp reads as lit at midnight without a hard edge.
    fragmentShader: 'uniform float uAmt; varying vec2 vUv; varying vec3 vTint; void main() { float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, r); gl_FragColor = vec4(vTint * (a * a * 0.75 + pow(a, 5.0) * 0.5) * uAmt, 1.0); }',
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const all = heads.length + extra.length, geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, all));
  mesh.count = all;
  const tint = new Float32Array(Math.max(1, all) * 3), col = new THREE.Color();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const put = (i: number, x: number, z: number, size: number, color: number): void => {
    // Just clear of the pavement, which stands 0.12 over the road.
    mesh.setMatrixAt(i, m.compose(p.set(x, ground(x, z) + 0.16, z), q, s.set(size, 1, size)));
    col.setHex(color); tint[i * 3] = col.r; tint[i * 3 + 1] = col.g; tint[i * 3 + 2] = col.b;
  };
  heads.forEach((b, i) => put(i, b.x, b.z, b.shape === 'sphere' ? 11 : 16, 0xffd98a));
  extra.forEach((e, i) => put(heads.length + i, e.x, e.z, e.size, e.color));
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.userData.noInk = true;
  mesh.renderOrder = 1;
  mesh.name = 'lamp-glow';
  mesh.visible = false;
  return { mesh, lamps: heads.length, extras: extra.length, set(on) { const amt = Math.max(0, Math.min(1, on)); mesh.visible = amt > 0.01 && all > 0; mat.uniforms.uAmt!.value = amt * 0.62; } };
}
