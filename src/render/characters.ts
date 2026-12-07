import * as THREE from 'three';
import type { CharacterId } from '../sim/player';
import { C } from '../world/palette';
import { addOutline, toon } from './toon';

export interface CharacterRig {
  root: THREE.Group;
  /** Scaled by item effects. */
  body: THREE.Group;
  legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D;
  head: THREE.Object3D;
}

function part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color, glow));
  m.position.set(x, y, z);
  return m;
}

/** A limb that swings from its top end. */
function limb(len: number, radius: number, color: number, endColor: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(new THREE.CapsuleGeometry(radius, len - radius * 2, 4, 8), color, 0, -len / 2, 0));
  g.add(part(new THREE.SphereGeometry(radius * 1.25, 8, 6), endColor, 0, -len, 0.03));
  return g;
}

/**
 * Doc Hank: short and stocky, orange patched jumpsuit, welding goggles, grey buzz cut, big moustache.
 * Leo: tall and lanky, teal hoodie, bucket hat, gadget backpack.
 */
/** Unlockable colourways: [Hank suit, Leo hoodie, Leo trousers]. */
export const OUTFITS: Record<string, [number, number, number]> = {
  default: [C.tangerine, C.teal, C.violet],
  night: [0x2b2d5c, 0x1d1b2a, 0x4a7dff],
  candy: [C.pink, C.yellow, C.pink],
  gold: [0xe8b923, 0xfff1a8, 0xe8b923],
};

export function buildCharacter(id: CharacterId, outfit = 'default'): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hank = id === 'hank';
  const legLen = hank ? 0.5 : 0.85;
  const torsoH = hank ? 0.6 : 0.62;
  const torsoW = hank ? 0.62 : 0.4;
  const look = OUTFITS[outfit] ?? OUTFITS.default!;
  const suit = hank ? look[0] : look[1];
  const legs = hank ? look[0] : look[2];
  const skin = hank ? C.skin2 : C.skin1;
  const hip = legLen;
  const shoulder = hip + torsoH;

  const torso = part(new THREE.CapsuleGeometry(torsoW / 2, torsoH - 0.1, 4, 10), suit, 0, hip + torsoH / 2, 0);
  torso.scale.z = hank ? 0.95 : 0.7;
  body.add(torso);
  if (hank) {
    body.add(part(new THREE.BoxGeometry(0.2, 0.18, 0.05), C.violet, -0.12, hip + 0.22, 0.29)); // patch
    body.add(part(new THREE.BoxGeometry(0.66, 0.09, 0.62), C.woodDark, 0, hip + 0.06, 0)); // tool belt
    body.add(part(new THREE.BoxGeometry(0.12, 0.16, 0.1), C.metal, 0.26, hip + 0.02, 0.2));
  } else {
    body.add(part(new THREE.BoxGeometry(0.36, 0.46, 0.2), C.tangerine, 0, hip + 0.38, -0.24)); // backpack
    body.add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), C.metal, 0.12, hip + 0.75, -0.26)); // antenna
    body.add(part(new THREE.SphereGeometry(0.05, 8, 6), C.lime, 0.12, hip + 0.97, -0.26, true));
    body.add(part(new THREE.BoxGeometry(0.3, 0.14, 0.06), C.yellow, 0, hip + 0.2, 0.15)); // hoodie pocket
  }

  const head = new THREE.Group();
  head.position.set(0, shoulder + (hank ? 0.2 : 0.24), 0);
  const skull = part(new THREE.SphereGeometry(hank ? 0.27 : 0.23, 14, 10), skin, 0, 0, 0);
  if (!hank) skull.scale.y = 1.15;
  head.add(skull);
  if (hank) {
    const hair = part(new THREE.SphereGeometry(0.275, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), C.hair, 0, 0.02, -0.01);
    head.add(hair);
    head.add(part(new THREE.BoxGeometry(0.5, 0.1, 0.5), C.black, 0, 0.07, 0)); // goggle strap
    for (const s of [-1, 1]) {
      head.add(part(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12).rotateX(Math.PI / 2), C.metalDark, s * 0.11, 0.07, 0.24));
      head.add(part(new THREE.CylinderGeometry(0.07, 0.07, 0.09, 12).rotateX(Math.PI / 2), C.lime, s * 0.11, 0.07, 0.245, true));
    }
    head.add(part(new THREE.CapsuleGeometry(0.05, 0.22, 3, 6).rotateZ(Math.PI / 2), C.hair, 0, -0.08, 0.25)); // moustache
    head.add(part(new THREE.SphereGeometry(0.06, 8, 6), skin, 0, -0.01, 0.27)); // nose
  } else {
    head.add(part(new THREE.CylinderGeometry(0.2, 0.27, 0.18, 14), C.yellow, 0, 0.2, 0)); // bucket hat crown
    head.add(part(new THREE.CylinderGeometry(0.36, 0.38, 0.04, 16), C.yellow, 0, 0.12, 0)); // brim
    head.add(part(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.3), C.woodDark, 0, 0.14, -0.06)); // hair under hat
    for (const s of [-1, 1]) {
      head.add(part(new THREE.SphereGeometry(0.055, 8, 6), C.white, s * 0.09, 0.02, 0.2));
      head.add(part(new THREE.SphereGeometry(0.025, 6, 4), C.black, s * 0.09, 0.02, 0.25));
    }
    head.add(part(new THREE.SphereGeometry(0.04, 8, 6), skin, 0, -0.04, 0.23));
    head.add(part(new THREE.BoxGeometry(0.1, 0.02, 0.02), C.black, 0, -0.12, 0.21)); // mouth
  }
  body.add(head);

  const armLen = hank ? 0.5 : 0.7;
  const armL = limb(armLen, 0.075, suit, skin);
  const armR = limb(armLen, 0.075, suit, skin);
  armL.position.set(-(torsoW / 2 + 0.06), shoulder - 0.08, 0);
  armR.position.set(torsoW / 2 + 0.06, shoulder - 0.08, 0);
  const legL = limb(legLen, 0.095, legs, C.black);
  const legR = limb(legLen, 0.095, legs, C.black);
  legL.position.set(-torsoW / 4, hip + 0.04, 0);
  legR.position.set(torsoW / 4, hip + 0.04, 0);
  body.add(armL, armR, legL, legR);

  addOutline(root, 0.025);
  return { root, body, legL, legR, armL, armR, head };
}

/** Poses the rig for this frame. `speed` is horizontal speed, `air` whether off the ground. */
export function animateCharacter(rig: CharacterRig, phase: number, speed: number, air: boolean, time: number): void {
  const amp = Math.min(1, speed / 5) * 0.9;
  const s = Math.sin(phase);
  if (air) {
    rig.legL.rotation.x = 0.5; rig.legR.rotation.x = -0.3;
    rig.armL.rotation.x = -2.4; rig.armR.rotation.x = -2.4;
  } else {
    rig.legL.rotation.x = s * amp; rig.legR.rotation.x = -s * amp;
    rig.armL.rotation.x = -s * amp * 0.8; rig.armR.rotation.x = s * amp * 0.8;
  }
  rig.armL.rotation.z = -0.12; rig.armR.rotation.z = 0.12;
  rig.body.position.y = air ? 0 : Math.abs(Math.cos(phase)) * 0.05 * amp + Math.sin(time * 2.2) * 0.008;
  rig.head.rotation.z = Math.sin(time * 1.3) * 0.03;
}
