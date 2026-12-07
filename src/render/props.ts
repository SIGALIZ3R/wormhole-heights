import * as THREE from 'three';
import type { NpcKind } from '../sim/npc';
import type { VehicleKind } from '../sim/vehicles';
import { C } from '../world/palette';
import { addOutline, toon } from './toon';

function m(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, glow = false): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toon(color, glow));
  mesh.position.set(x, y, z);
  return mesh;
}

export interface VehicleRig { root: THREE.Group; spin: THREE.Object3D[]; legs: THREE.Object3D[]; beam?: THREE.Mesh }

/** All four rides are this game's own designs, built from primitives. Forward is +z. */
/** Unlockable saucer colours: [hull, trim]. */
export const PAINTS: Record<string, [number, number]> = { default: [C.lime, C.tangerine], sunset: [C.tangerine, C.pink], void: [0x2b2d5c, C.portal] };

export function buildVehicle(kind: VehicleKind, paint = 'default'): VehicleRig {
  const [hullColor, trimColor] = PAINTS[paint] ?? PAINTS.default!;
  const root = new THREE.Group();
  const spin: THREE.Object3D[] = [];
  const legs: THREE.Object3D[] = [];
  let beam: THREE.Mesh | undefined;
  if (kind === 'car') {
    // The Rustbucket: a stubby open-top pickup with mismatched panels and a bathtub for a bed.
    root.add(m(new THREE.BoxGeometry(2, 0.6, 4), C.wallBrick, 0, 0.75, 0));
    root.add(m(new THREE.BoxGeometry(1.9, 0.5, 1.2), C.teal, 0, 1.2, 1.3)); // bonnet
    root.add(m(new THREE.BoxGeometry(2, 0.5, 0.15), C.yellow, 0, 1.3, -1.9)); // tailgate
    root.add(m(new THREE.BoxGeometry(1.8, 0.7, 0.1), C.glass, 0, 1.55, 0.7)); // windscreen
    root.add(m(new THREE.BoxGeometry(1.7, 0.45, 1.5), C.white, 0, 1.15, -1.1)); // bathtub
    for (const s of [-1, 1]) {
      root.add(m(new THREE.SphereGeometry(0.2, 10, 8), C.yellow, s * 0.65, 1.05, 1.95, true));
      for (const z of [1.25, -1.25]) {
        const w = m(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 14).rotateZ(Math.PI / 2), C.black, s * 1.05, 0.48, z);
        w.add(m(new THREE.CylinderGeometry(0.2, 0.2, 0.37, 8).rotateZ(Math.PI / 2), C.metal));
        spin.push(w);
        root.add(w);
      }
    }
    root.add(m(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6), C.metalDark, 0.8, 1.6, -1.6));
    root.add(m(new THREE.SphereGeometry(0.16, 8, 6), C.lime, 0.8, 2.25, -1.6, true));
  } else if (kind === 'board') {
    root.add(m(new THREE.BoxGeometry(0.6, 0.1, 1.7), C.pink, 0, 0.35, 0));
    root.add(m(new THREE.BoxGeometry(0.5, 0.04, 1.2), C.yellow, 0, 0.42, 0));
    for (const z of [0.6, -0.6]) root.add(m(new THREE.CylinderGeometry(0.22, 0.3, 0.14, 12), C.teal, 0, 0.22, z, true));
  } else if (kind === 'glorp') {
    // A glorp: a round purple six-legged grazer with two eye stalks and a stubby tail.
    const bodyMesh = m(new THREE.SphereGeometry(0.9, 16, 12), C.violet, 0, 1.05, 0);
    bodyMesh.scale.set(1, 0.8, 1.35);
    root.add(bodyMesh);
    root.add(m(new THREE.SphereGeometry(0.5, 12, 10), C.violet, 0, 1.35, 1.25));
    root.add(m(new THREE.SphereGeometry(0.28, 10, 8), C.pink, 0, 1.2, 1.7)); // snout
    for (const s of [-1, 1]) {
      root.add(m(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), C.violet, s * 0.25, 1.95, 1.3));
      root.add(m(new THREE.SphereGeometry(0.15, 8, 6), C.white, s * 0.25, 2.3, 1.3));
      root.add(m(new THREE.SphereGeometry(0.07, 6, 4), C.black, s * 0.25, 2.32, 1.42));
      for (const z of [0.8, 0, -0.8]) {
        const leg = new THREE.Group();
        leg.position.set(s * 0.65, 0.75, z);
        leg.add(m(new THREE.CapsuleGeometry(0.13, 0.5, 3, 6), C.violet, 0, -0.35, 0));
        leg.add(m(new THREE.SphereGeometry(0.18, 8, 6), C.pink, 0, -0.68, 0.04));
        legs.push(leg);
        root.add(leg);
      }
    }
    root.add(m(new THREE.BoxGeometry(0.9, 0.12, 0.9), C.tangerine, 0, 1.75, 0)); // saddle
    root.add(m(new THREE.SphereGeometry(0.2, 8, 6), C.pink, 0, 1.2, -1.3)); // tail
  } else {
    // The saucer: a lime ring around a violet bubble cockpit, on three ball feet, with a tail fin.
    const hull = m(new THREE.SphereGeometry(1.9, 20, 12), hullColor, 0, 0.75, 0);
    hull.scale.y = 0.3;
    root.add(hull);
    root.add(m(new THREE.TorusGeometry(1.9, 0.16, 8, 24).rotateX(Math.PI / 2), trimColor, 0, 0.75, 0));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshToonMaterial({ color: C.violet, transparent: true, opacity: 0.55 }));
    dome.position.y = 0.95;
    dome.userData.noOutline = true;
    root.add(dome);
    for (let i = 0; i < 3; i++) root.add(m(new THREE.SphereGeometry(0.26, 8, 6), C.metal, Math.sin((i * Math.PI * 2) / 3) * 1.2, 0.26, Math.cos((i * Math.PI * 2) / 3) * 1.2));
    for (let i = 0; i < 8; i++) root.add(m(new THREE.SphereGeometry(0.1, 6, 4), C.yellow, Math.sin((i * Math.PI) / 4) * 1.55, 0.98, Math.cos((i * Math.PI) / 4) * 1.55, true));
    root.add(m(new THREE.BoxGeometry(0.1, 0.8, 0.9), trimColor, 0, 1.3, -1.5)); // fin
    beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 2.2, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: C.portal, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    beam.userData.noOutline = true;
    beam.visible = false;
    root.add(beam);
  }
  addOutline(root, 0.04);
  return { root, spin, legs, beam };
}

export interface NpcRig { root: THREE.Group; inner: THREE.Group; legs: THREE.Object3D[]; tint: THREE.MeshToonMaterial[] }

/** Townsfolk are pear-shaped people with dot eyes; aliens are one-eyed blobs; robots are bins on a wheel; slugs are slugs. */
export function buildNpc(kind: NpcKind, color: number): NpcRig {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const legs: THREE.Object3D[] = [];
  const own = (c: number): THREE.MeshToonMaterial => (toon(c) as THREE.MeshToonMaterial).clone();
  const tint: THREE.MeshToonMaterial[] = [];
  const add = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, tinted = false, glow = false): THREE.Mesh => {
    const mesh = m(geo, c, x, y, z, glow);
    if (tinted) { const mat = own(c); mesh.material = mat; tint.push(mat); }
    inner.add(mesh);
    return mesh;
  };
  if (kind === 'human') {
    const torso = add(new THREE.CapsuleGeometry(0.3, 0.45, 4, 10), color, 0, 0.95, 0, true);
    torso.scale.set(1, 1, 0.8);
    add(new THREE.SphereGeometry(0.22, 12, 8), (color * 7) % 2 ? C.skin1 : C.skin2, 0, 1.52, 0);
    add(new THREE.SphereGeometry(0.23, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), [C.woodDark, C.black, C.tangerine, C.yellow][(color >> 3) % 4]!, 0, 1.55, -0.02);
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.03, 6, 4), C.black, s * 0.08, 1.54, 0.2);
      const leg = new THREE.Group();
      leg.position.set(s * 0.14, 0.6, 0);
      leg.add(m(new THREE.CapsuleGeometry(0.09, 0.4, 3, 6), C.metalDark, 0, -0.3, 0));
      legs.push(leg);
      inner.add(leg);
    }
  } else if (kind === 'alien') {
    const blob = add(new THREE.SphereGeometry(0.45, 14, 10), color, 0, 0.6, 0, true);
    blob.scale.y = 1.25;
    add(new THREE.SphereGeometry(0.2, 10, 8), C.white, 0, 0.85, 0.34);
    add(new THREE.SphereGeometry(0.09, 8, 6), C.black, 0, 0.85, 0.5);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 5), color, 0, 1.3, 0, true);
    add(new THREE.SphereGeometry(0.07, 6, 4), C.yellow, 0, 1.5, 0, false, true);
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.2, 0.25, 0);
      leg.add(m(new THREE.SphereGeometry(0.13, 8, 6), color, 0, -0.14, 0.05));
      legs.push(leg);
      inner.add(leg);
    }
  } else if (kind === 'robot') {
    add(new THREE.CylinderGeometry(0.42, 0.5, 1.0, 10), C.metal, 0, 0.95, 0, true);
    add(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), C.metalDark, 0, 1.45, 0, true);
    add(new THREE.BoxGeometry(0.5, 0.14, 0.1), C.red, 0, 1.3, 0.42, false, true); // visor
    add(new THREE.SphereGeometry(0.3, 10, 8), C.black, 0, 0.3, 0); // ball wheel
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.12, 0.6, 0.12), C.metalDark, s * 0.56, 0.95, 0.1, true);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 4), C.metalDark, 0.2, 1.9, 0);
  } else {
    const slug = add(new THREE.CapsuleGeometry(0.4, 0.9, 4, 10).rotateX(Math.PI / 2), C.lime, 0, 0.42, 0, true);
    slug.scale.y = 0.8;
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 5), C.lime, s * 0.18, 0.85, 0.6, true);
      add(new THREE.SphereGeometry(0.1, 6, 4), C.red, s * 0.18, 1.08, 0.6, false, true);
    }
    add(new THREE.BoxGeometry(0.4, 0.05, 0.05), C.black, 0, 0.35, 0.85); // grumpy mouth
  }
  addOutline(root, 0.025);
  return { root, inner, legs, tint };
}
