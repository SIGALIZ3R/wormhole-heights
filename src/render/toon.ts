import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Three hard light bands: the cartoon look. */
function gradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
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

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1d1b2a, side: THREE.BackSide });

/** Adds a black shell around every mesh in the group: the ink line. */
export function addOutline(root: THREE.Object3D, thickness = 0.035): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.userData.noOutline) meshes.push(o as THREE.Mesh); });
  for (const m of meshes) {
    m.geometry.computeBoundingSphere();
    const r = m.geometry.boundingSphere?.radius || 1;
    const shell = new THREE.Mesh(m.geometry, outlineMat);
    shell.scale.setScalar(1 + thickness / r);
    shell.userData.noOutline = true;
    m.add(shell);
  }
}
