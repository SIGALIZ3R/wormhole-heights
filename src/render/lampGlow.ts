import * as THREE from 'three';
import type { Block } from '../world/blocks';
import { C } from '../world/palette';

/**
 * Pools of light on the ground under every street lamp and park globe, for after dark: the scene has two lights (sun and
 * sky), so a lamp head that only glows lights nothing. One instanced, additive disc per lamp, faded in by how dark it is.
 */
export interface LampGlow { mesh: THREE.InstancedMesh; /** Call each frame with the darkness (0 day .. 1 night) the view is drawn in. */ set(dark: number): void }

export function buildLampGlow(blocks: readonly Block[], ground: (x: number, z: number) => number): LampGlow {
  // A lamp head is a glowing lamp-coloured block hung well over head height: an arm's slab or a park globe.
  const heads = blocks.filter((b) => b.glow && b.ghost && b.color === C.lamp && (b.shape === 'round' || b.shape === 'sphere') && Math.abs(b.x) < 400 && b.y - ground(b.x, b.z) > 3 && b.y - ground(b.x, b.z) < 7 && b.w <= 1.2 && b.d <= 1.2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 }, uColor: { value: new THREE.Color(0xffd98a) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uAmt; uniform vec3 uColor; varying vec2 vUv; void main() { float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, r); gl_FragColor = vec4(uColor * a * a * uAmt, 1.0); }',
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, Math.max(1, heads.length));
  mesh.count = heads.length;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  heads.forEach((b, i) => {
    const size = b.shape === 'sphere' ? 9 : 13;
    // Just clear of the pavement, which stands 0.12 over the road.
    mesh.setMatrixAt(i, m.compose(p.set(b.x, ground(b.x, b.z) + 0.16, b.z), q, s.set(size, 1, size)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.userData.noInk = true;
  mesh.renderOrder = 1;
  mesh.name = 'lamp-glow';
  mesh.visible = false;
  return { mesh, set(dark) { const amt = Math.max(0, Math.min(1, (dark - 0.35) / 0.4)); mesh.visible = amt > 0.01 && heads.length > 0; mat.uniforms.uAmt!.value = amt * 0.42; } };
}
