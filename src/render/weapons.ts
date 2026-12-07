import * as THREE from 'three';
import type { WeaponId } from '../sim/inventory';
import { toon } from './toon';

function add(g: THREE.Group, geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, glow = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color, glow));
  m.position.set(x, y, z);
  if (glow) m.userData.noInk = true;
  g.add(m);
  return m;
}

const tube = (r0: number, r1: number, len: number, seg = 20): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(Math.PI / 2);
const grip = (g: THREE.Group, color: number, z = -0.02): void => { add(g, new THREE.CapsuleGeometry(0.022, 0.07, 4, 10), color, 0, -0.055, z).rotation.x = 0.25; };

/**
 * A hand-sized model of each weapon, built barrel-forward (+z, top +y) and then turned so the barrel
 * runs along -y: parented to a character's grip it points wherever the forearm points.
 * `glow` is the colour of its lit parts (each player's portal colour for the portal gun).
 */
export function buildWeapon(id: WeaponId, glow: number): THREE.Group {
  const g = new THREE.Group();
  const steel = 0x8f99a8, dark = 0x3a3f4c, brass = 0xc9a25a, wood = 0x8a5a36;
  switch (id) {
    case 'portal': {
      // A home-made rift torch: brass tube, coil cage, tuning dial, a lit ring at the mouth.
      add(g, tube(0.04, 0.045, 0.2), brass, 0, 0.01, 0.09);
      add(g, tube(0.052, 0.052, 0.03), dark, 0, 0.01, 0.0);
      for (let i = 0; i < 4; i++) add(g, new THREE.TorusGeometry(0.056, 0.008, 8, 24), steel, 0, 0.01, 0.06 + i * 0.035);
      add(g, new THREE.TorusGeometry(0.06, 0.016, 10, 28), glow, 0, 0.01, 0.2, true);
      add(g, new THREE.SphereGeometry(0.035, 16, 12), glow, 0, 0.01, 0.19, true);
      add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), dark, 0, 0.065, 0.04);
      add(g, new THREE.BoxGeometry(0.008, 0.012, 0.03), glow, 0, 0.08, 0.04, true);
      add(g, new THREE.SphereGeometry(0.03, 14, 10), glow, 0, 0.02, -0.03, true).scale.set(1, 1, 0.7);
      grip(g, wood);
      break;
    }
    case 'wrench': {
      add(g, tube(0.016, 0.02, 0.42, 12), steel, 0, 0, 0.17);
      const jaw = add(g, new THREE.TorusGeometry(0.05, 0.02, 8, 20, Math.PI * 1.45), steel, 0, 0, 0.41);
      jaw.rotation.set(0, Math.PI / 2, Math.PI * 0.28);
      add(g, tube(0.024, 0.024, 0.1, 12), 0xb5483a, 0, 0, 0.0);
      break;
    }
    case 'laser': {
      add(g, tube(0.03, 0.022, 0.2), 0xb5483a, 0, 0.015, 0.09);
      add(g, new THREE.SphereGeometry(0.04, 16, 12), 0xb5483a, 0, 0.015, -0.01);
      for (let i = 0; i < 3; i++) add(g, new THREE.TorusGeometry(0.032 - i * 0.003, 0.007, 8, 20), steel, 0, 0.015, 0.1 + i * 0.035);
      add(g, new THREE.SphereGeometry(0.02, 12, 10), glow, 0, 0.015, 0.2, true);
      add(g, new THREE.BoxGeometry(0.012, 0.03, 0.08), dark, 0, 0.055, 0.03);
      grip(g, dark);
      break;
    }
    case 'arc': {
      add(g, tube(0.035, 0.035, 0.16), dark, 0, 0.015, 0.06);
      for (const s of [-1, 1]) add(g, tube(0.008, 0.004, 0.2, 8), brass, s * 0.035, 0.015, 0.2).rotation.y = -s * 0.12;
      add(g, new THREE.SphereGeometry(0.022, 12, 10), glow, 0, 0.015, 0.29, true);
      add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.09, 16), glow, 0, 0.07, 0.04, true);
      add(g, new THREE.CylinderGeometry(0.034, 0.034, 0.02, 16), steel, 0, 0.12, 0.04);
      grip(g, wood);
      break;
    }
    case 'scatter': {
      for (const s of [-1, 1]) add(g, tube(0.024, 0.027, 0.34, 16), steel, s * 0.026, 0.02, 0.17);
      add(g, new THREE.BoxGeometry(0.075, 0.06, 0.12), dark, 0, 0.015, 0.0);
      add(g, new THREE.BoxGeometry(0.05, 0.045, 0.14), wood, 0, -0.005, -0.12).rotation.x = -0.25;
      add(g, new THREE.BoxGeometry(0.06, 0.03, 0.1), wood, 0, -0.015, 0.14);
      for (const s of [-1, 1]) add(g, new THREE.SphereGeometry(0.014, 10, 8), glow, s * 0.026, 0.02, 0.34, true);
      grip(g, wood, -0.03);
      break;
    }
    case 'goo': {
      add(g, tube(0.04, 0.055, 0.2), 0x4f7a3a, 0, 0.02, 0.1);
      add(g, new THREE.TorusGeometry(0.056, 0.012, 8, 24), dark, 0, 0.02, 0.2);
      add(g, new THREE.SphereGeometry(0.07, 18, 14), glow, 0, 0.095, 0.02, true).scale.y = 0.9;
      add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.04, 12), steel, 0, 0.04, 0.02);
      grip(g, dark);
      break;
    }
    case 'freeze': {
      add(g, tube(0.028, 0.028, 0.18), 0xdfe9f2, 0, 0.015, 0.08);
      add(g, new THREE.ConeGeometry(0.06, 0.1, 20, 1, true).rotateX(-Math.PI / 2), 0xdfe9f2, 0, 0.015, 0.21);
      add(g, new THREE.SphereGeometry(0.024, 12, 10), glow, 0, 0.015, 0.19, true);
      add(g, new THREE.CapsuleGeometry(0.03, 0.08, 4, 12), 0x4a7dff, 0, 0.065, 0.03).rotation.x = Math.PI / 2;
      grip(g, dark);
      break;
    }
    case 'shrinkray': {
      add(g, tube(0.045, 0.02, 0.24), 0x5a4fb0, 0, 0.015, 0.1);
      for (let i = 0; i < 3; i++) add(g, new THREE.TorusGeometry(0.05 - i * 0.012, 0.006, 8, 24), glow, 0, 0.015, 0.14 + i * 0.05, true);
      add(g, new THREE.SphereGeometry(0.045, 16, 12), dark, 0, 0.015, -0.02);
      grip(g, dark);
      break;
    }
    case 'rocket': {
      add(g, tube(0.06, 0.06, 0.46, 20), 0x6d7a4a, 0, 0.03, 0.12);
      add(g, new THREE.TorusGeometry(0.062, 0.012, 8, 24), dark, 0, 0.03, 0.35);
      add(g, new THREE.TorusGeometry(0.062, 0.012, 8, 24), dark, 0, 0.03, -0.11);
      add(g, tube(0.04, 0.04, 0.06, 16), glow, 0, 0.03, 0.34, true);
      add(g, new THREE.BoxGeometry(0.02, 0.05, 0.05), steel, 0, 0.1, 0.1);
      grip(g, wood);
      break;
    }
  }
  const out = new THREE.Group();
  g.rotation.x = Math.PI / 2;
  out.add(g);
  return out;
}
