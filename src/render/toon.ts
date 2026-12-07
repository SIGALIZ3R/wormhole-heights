import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Two flat tones with a soft band between them: cel shading without harsh steps. */
function gradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const n = 64;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const s = THREE.MathUtils.smoothstep((i + 0.5) / n, 0.5, 0.57);
    const v = Math.round(255 * (0.6 + 0.4 * s));
    data.set([v, v, v, 255], i * 4);
  }
  gradient = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.LinearFilter;
  gradient.needsUpdate = true;
  return gradient;
}

const cache = new Map<string, THREE.Material>();

export function toon(color: number, glow = false): THREE.Material {
  const key = `${color}:${glow}`;
  let m = cache.get(key);
  if (!m) {
    m = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() });
    cache.set(key, m);
  }
  return m;
}

export function toonInstanced(): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradientMap() });
}

/** Toon material coloured per vertex (ground, merged world geometry). */
export function toonVertex(): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradientMap(), vertexColors: true });
}

/**
 * Kept for callers: the ink line is now drawn for the whole frame by InkPass (ink.ts),
 * so nothing is added here. Set `userData.noInk` on an object to keep it line-free.
 */
export function addOutline(_root: THREE.Object3D, _thickness = 0.035): void {}
