import * as THREE from 'three';

/** A car (or any ride) that shines: where it stands, which way its nose points, how long it is. */
export interface Lit { x: number; y: number; z: number; yaw: number; len: number; wide: number }

/**
 * Car lights after dark: a long soft wash of headlight on the road ahead of every lit car and a small red glow behind
 * it. No real lights: one instanced, additive mesh (two quads a car), refilled every frame from the cars near the
 * cameras, faded in with the town's lights. The lamps on the car bodies are their own glowing blocks.
 */
export interface CarLights {
  mesh: THREE.InstancedMesh;
  /** Cars lit in the last update. */
  shown: number;
  /** Lays out this frame's lights: `cars` in any order (the first `max` are lit), `on` 0 off .. 1 on. */
  update(cars: readonly Lit[], on: number): void;
}

const HEAD = new THREE.Color(0xfff0c8), TAIL = new THREE.Color(0xff3020);

export function buildCarLights(max = 48): CarLights {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 2 * 3);
  for (let i = 0; i < max; i++) { HEAD.toArray(tint, i * 6); TAIL.toArray(tint, i * 6 + 3); }
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 } },
    vertexShader: 'attribute vec3 tint; varying vec2 vUv; varying vec3 vTint; void main() { vUv = uv; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    // Brightest at the bumper end (v = 1), spreading and fading away from the car; soft at the sides.
    fragmentShader: 'uniform float uAmt; varying vec2 vUv; varying vec3 vTint; void main() { float along = 1.0 - vUv.y; float w = 0.35 + 0.65 * along; float side = smoothstep(1.0, 0.2, abs(vUv.x - 0.5) * 2.0 / w); float a = side * smoothstep(1.0, 0.1, along) * smoothstep(0.0, 0.08, along); gl_FragColor = vec4(vTint * a * uAmt, 1.0); }',
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max * 2);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.userData.noInk = true;
  mesh.renderOrder = 1;
  mesh.name = 'car-lights';
  mesh.visible = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const out: CarLights = {
    mesh, shown: 0,
    update(cars, on) {
      const amt = Math.max(0, Math.min(1, on)), n = amt > 0.01 ? Math.min(max, cars.length) : 0;
      for (let i = 0; i < n; i++) {
        const c = cars[i]!, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), half = c.len / 2;
        // The quad's bright end (uv v = 1, local -z) is turned to face the car: the wash ahead and the glow behind both start at it.
        const reach = 11, tail = 2.6;
        q.setFromAxisAngle(up, c.yaw);
        mesh.setMatrixAt(i * 2, m.compose(p.set(c.x + fx * (half + reach / 2), c.y + 0.15, c.z + fz * (half + reach / 2)), q, s.set(c.wide * 2.2, 1, reach)));
        q.setFromAxisAngle(up, c.yaw + Math.PI);
        mesh.setMatrixAt(i * 2 + 1, m.compose(p.set(c.x - fx * (half + tail / 2), c.y + 0.15, c.z - fz * (half + tail / 2)), q, s.set(c.wide * 1.3, 1, tail)));
      }
      mesh.count = n * 2;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
      mat.uniforms.uAmt!.value = amt * 0.55;
      out.shown = n;
    },
  };
  return out;
}
