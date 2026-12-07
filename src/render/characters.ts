import * as THREE from 'three';
import type { CharacterId } from '../sim/player';
import { C } from '../world/palette';
import { addOutline, toon } from './toon';

/** Joints and face parts that only the animation touches. */
export interface CharacterFx {
  /** Chest, head and arms; pivots at the hips for lean and twist. */
  torso: THREE.Group;
  kneeL: THREE.Object3D; kneeR: THREE.Object3D; elbowL: THREE.Object3D; elbowR: THREE.Object3D;
  lids: THREE.Object3D[]; pupils: THREE.Object3D[]; brows: THREE.Object3D[];
  mouth: THREE.Object3D;
  moustache?: THREE.Object3D; antenna?: THREE.Object3D; bulb?: THREE.Object3D;
  /** Resting eyelid angle, arm spread, closed-mouth height and brow height. */
  lidOpen: number; armOut: number; mouthRest: number; browY: number;
  /** Offsets blinks and glances so the two characters do not move in sync. */
  seed: number;
}

/** What the right arm is doing with a weapon this frame. */
export interface ArmPose {
  /** 0 = arm at rest, 1 = levelled at the target. */
  aim: number;
  /** Elevation of the aim, radians, up positive. */
  pitch: number;
  /** 1 right after a shot, falling to 0. */
  recoil: number;
  /** Overhead swing for hand weapons, 0..1 through the stroke. */
  swing: number;
}

export interface CharacterRig {
  root: THREE.Group;
  /** Scaled by item effects. */
  body: THREE.Group;
  legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D;
  head: THREE.Object3D;
  fx?: CharacterFx;
  /** Sits in the right hand; a held weapon is parented here with its barrel along -y. */
  grip?: THREE.Object3D;
}

type Profile = [number, number][];

/** Adds a mesh; `detail` parts are too thin to carry their own ink shell. */
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, detail = false, glow = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color, glow));
  m.position.set(x, y, z);
  if (detail) m.userData.noOutline = true;
  parent.add(m);
  return m;
}

function shade(color: number, f: number): number {
  return new THREE.Color(color).multiplyScalar(f).getHex();
}

/**
 * A smooth surface of revolution through `pts` ([radius, y], bottom to top; phi 0 faces +z).
 * `band` keeps only a height range and `phi` only a wedge: scaled up a touch, those make
 * seams, pockets and patches that follow the body they sit on.
 */
function lathe(pts: Profile, band?: [number, number], phi?: [number, number]): THREE.LatheGeometry {
  const curve = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  let prof = curve.getSpacedPoints(64);
  if (band) prof = prof.filter((p) => p.y >= band[0] && p.y <= band[1]);
  for (const p of prof) p.x = Math.max(0, p.x);
  return phi ? new THREE.LatheGeometry(prof, Math.max(3, Math.round(phi[1] * 10)), phi[0], phi[1]) : new THREE.LatheGeometry(prof, 40);
}

const ball = (r: number): THREE.SphereGeometry => new THREE.SphereGeometry(r, 28, 20);
const capsule = (r: number, len: number): THREE.CapsuleGeometry => new THREE.CapsuleGeometry(r, len, 8, 20);
const ring = (r: number, tube: number): THREE.BufferGeometry => new THREE.TorusGeometry(r, tube, 10, 36).rotateX(Math.PI / 2);

/** A box with rounded corners and edges, centred. */
function pill(w: number, h: number, d: number, r = Math.min(w, h) * 0.3): THREE.BufferGeometry {
  const x = w / 2, y = h / 2, b = Math.min(r, d * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 8 })
    .translate(0, 0, -(d - 2 * b) / 2);
}

/** A two-part limb hanging from its top end; `joint` is the knee or elbow. */
function limb(upper: number, lower: number, r: number, color: number, lowerColor = color, lowerR = r): { root: THREE.Group; joint: THREE.Group } {
  const root = new THREE.Group();
  const joint = new THREE.Group();
  joint.position.y = -upper;
  put(root, capsule(r, upper), color, 0, -upper / 2, 0);
  put(joint, capsule(lowerR, lower), lowerColor, 0, -lower / 2, 0);
  root.add(joint);
  return { root, joint };
}

/** A mitten of three fingers and a thumb, hanging from the wrist. `side` is -1 left, 1 right. */
function hand(size: number, skin: number, side: number): THREE.Group {
  const g = new THREE.Group();
  put(g, ball(size), skin, 0, -size * 0.8, 0).scale.set(0.58, 1, 0.88);
  for (const k of [-1, 0, 1]) {
    const f = put(g, capsule(size * 0.25, size * 0.5), skin, -side * size * 0.12, -size * 1.7, k * size * 0.5, true);
    f.rotation.z = -side * 0.35;
  }
  const thumb = put(g, capsule(size * 0.27, size * 0.45), skin, -side * size * 0.2, -size * 0.75, size * 0.85, true);
  thumb.rotation.x = -0.8;
  return g;
}

/** A shoe hanging from the ankle, 0.08 above the ground. */
function shoe(len: number, w: number, upper: number, sole: number, cap: number, laces: boolean): THREE.Group {
  const g = new THREE.Group();
  const off = len * 0.2;
  put(g, capsule(w / 2, len - w).rotateX(Math.PI / 2), sole, 0, -0.058, off).scale.y = 0.044 / w;
  put(g, ball(1), upper, 0, -0.02, off - len * 0.04).scale.set(w * 0.47, 0.05, len * 0.44);
  put(g, ball(1), cap, 0, -0.035, off + len * 0.3).scale.set(w * 0.45, 0.038, len * 0.19);
  put(g, new THREE.CylinderGeometry(w * 0.4, w * 0.44, 0.07, 24), upper, 0, 0, 0);
  if (laces) for (const k of [0, 1, 2]) put(g, pill(w * 0.5, 0.012, 0.03, 0.005), C.white, 0, 0.032 - k * 0.004, off - len * 0.02 + k * len * 0.09, true).rotation.x = 0.15;
  return g;
}

interface Face { lids: THREE.Object3D[]; pupils: THREE.Object3D[]; brows: THREE.Object3D[] }

/** A big flat eye with a pupil and a hinged upper lid. */
function eye(head: THREE.Object3D, face: Face, side: number, x: number, y: number, z: number, r: number, pupil: number, lid: number): void {
  const g = new THREE.Group();
  g.position.set(side * x, y, z);
  g.rotation.y = side * 0.22;
  g.scale.set(1, 1.08, 0.75);
  put(g, ball(r), C.white);
  face.pupils.push(put(g, ball(r * pupil), C.black, 0, 0, r * (1.02 - pupil), true));
  put(g, ball(r * pupil * 0.3), C.white, r * 0.07, r * 0.08, r * 1.02, true);
  face.lids.push(put(g, new THREE.SphereGeometry(r * 1.07, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), lid, 0, 0, 0, true));
  head.add(g);
}

function ear(head: THREE.Object3D, side: number, x: number, y: number, r: number, skin: number): void {
  put(head, ball(r), skin, side * x, y, -0.01).scale.set(0.5, 1, 0.7);
  put(head, ball(r * 0.55), shade(skin, 0.78), side * (x + r * 0.2), y, 0.005, true).scale.set(0.5, 1, 0.7);
}

/** Unlockable colourways: [Hank suit, Leo hoodie, Leo trousers]. */
export const OUTFITS: Record<string, [number, number, number]> = {
  default: [C.tangerine, C.teal, C.violet],
  night: [0x2b2d5c, 0x1d1b2a, 0x4a7dff],
  candy: [C.pink, C.yellow, C.pink],
  gold: [0xe8b923, 0xfff1a8, 0xe8b923],
};

const HANK_TORSO: Profile = [[0, -0.08], [0.2, -0.07], [0.3, 0.02], [0.33, 0.15], [0.32, 0.28], [0.29, 0.4], [0.24, 0.5], [0.13, 0.56], [0, 0.57]];
const HANK_HEAD: Profile = [[0, -0.26], [0.12, -0.255], [0.2, -0.22], [0.245, -0.14], [0.25, -0.05], [0.235, 0.05], [0.21, 0.13], [0.16, 0.2], [0.08, 0.24], [0, 0.25]];
const LEO_TORSO: Profile = [[0, -0.06], [0.13, -0.05], [0.18, 0], [0.175, 0.15], [0.165, 0.3], [0.175, 0.42], [0.15, 0.5], [0.07, 0.54], [0, 0.545]];
const LEO_HEAD: Profile = [[0, -0.19], [0.1, -0.17], [0.16, -0.09], [0.18, 0.02], [0.17, 0.11], [0.12, 0.18], [0, 0.2]];

/** Returns a painter for details that hug a lathed body: (colour, height band, wedge, lift). */
function hugger(parent: THREE.Object3D, profile: Profile, flat: number) {
  return (color: number, band: [number, number], phi?: [number, number], lift = 1.03): THREE.Mesh => {
    const m = put(parent, lathe(profile, band, phi), color, 0, 0, 0, true);
    m.scale.set(lift, lift, lift * flat);
    return m;
  };
}

/** Doc Hank: short and stocky, patched jumpsuit with rolled sleeves, tool belt, goggles on the forehead, walrus moustache. */
function buildHank(body: THREE.Group, suit: number): Omit<CharacterRig, 'root' | 'body'> {
  const skin = C.skin2, seam = shade(suit, 0.72), flat = 0.86;
  const torso = new THREE.Group();
  torso.position.y = 0.44;
  body.add(torso);
  put(torso, lathe(HANK_TORSO), suit).scale.z = flat;
  const on = hugger(torso, HANK_TORSO, flat);
  on(seam, [-0.02, 0.5], [-0.035, 0.07], 1.02); // zip
  for (const a of [Math.PI / 2, -Math.PI / 2]) on(seam, [-0.06, 0.4], [a - 0.02, 0.04], 1.015); // side seams
  on(seam, [0.47, 0.545], undefined, 1.06); // collar
  on(C.violet, [0.26, 0.38], [0.3, 0.5]); // chest patch
  on(seam, [0.25, 0.37], [-0.8, 0.45], 1.025); // chest pocket
  on(C.wallCream, [0.24, 0.4], [Math.PI - 0.55, 1.1]); // name panel on the back
  on(C.teal, [-0.05, 0.03], [Math.PI + 0.5, 0.45]); // seat patch
  on(C.woodDark, [0.06, 0.125], undefined, 1.045); // tool belt
  put(torso, pill(0.08, 0.075, 0.03, 0.015), C.metal, 0, 0.09, 0.3, true);
  const pouch = put(torso, pill(0.12, 0.14, 0.07, 0.03), C.wood, 0.22, 0.03, 0.225);
  pouch.rotation.y = 0.75;
  put(torso, pill(0.125, 0.05, 0.075, 0.02), C.woodDark, 0.22, 0.08, 0.225, true).rotation.y = 0.75;
  put(torso, new THREE.CylinderGeometry(0.014, 0.014, 0.17, 12), C.metal, -0.27, -0.03, 0.17, true);
  put(torso, new THREE.TorusGeometry(0.028, 0.012, 8, 20, Math.PI * 1.5).rotateZ(Math.PI * 0.75), C.metal, -0.27, -0.135, 0.17, true);
  put(torso, new THREE.CylinderGeometry(0.02, 0.02, 0.14, 12), C.red, -0.2, -0.01, -0.225, true); // screwdriver handle at the back

  const head = new THREE.Group();
  head.position.y = 0.75;
  torso.add(head);
  put(head, lathe(HANK_HEAD), skin);
  const hair = put(head, lathe(HANK_HEAD, [0.03, 0.3]), C.hair, 0, 0, 0, true); // buzz cut
  hair.scale.setScalar(1.025);
  hair.rotation.x = -0.32;
  const face: Face = { lids: [], pupils: [], brows: [] };
  for (const s of [-1, 1]) {
    eye(head, face, s, 0.082, 0, 0.208, 0.06, 0.26, shade(skin, 0.88));
    ear(head, s, 0.25, -0.03, 0.07, skin);
    const brow = put(head, capsule(0.027, 0.085).rotateZ(Math.PI / 2), shade(C.hair, 0.7), s * 0.085, 0.072, 0.232);
    brow.rotation.set(0, s * 0.3, s * 0.38);
    face.brows.push(brow);
    // Goggles pushed up on the forehead.
    const cup = new THREE.Group();
    cup.position.set(s * 0.088, 0.168, 0.17);
    cup.rotation.set(-0.45, s * 0.3, 0);
    put(cup, new THREE.CylinderGeometry(0.072, 0.08, 0.07, 28).rotateX(Math.PI / 2), C.metalDark);
    put(cup, new THREE.CylinderGeometry(0.056, 0.056, 0.075, 28).rotateX(Math.PI / 2), 0x2f5d50, 0, 0, 0.002, true);
    put(cup, ball(0.014), C.white, -0.02, 0.022, 0.036, true);
    head.add(cup);
  }
  put(head, ring(0.192, 0.024), C.black, 0, 0.165, -0.015).scale.y = 1.5; // goggle strap
  put(head, pill(0.05, 0.04, 0.05, 0.012), C.metalDark, 0, 0.17, 0.2, true); // bridge
  put(head, ball(0.066), shade(skin, 0.94), 0, -0.075, 0.25).scale.set(1.1, 0.95, 0.9); // nose
  const moustache = new THREE.Group();
  moustache.position.set(0, -0.125, 0.225);
  for (const s of [-1, 1]) {
    const lobe = put(moustache, ball(1), C.hair, s * 0.075, -0.012, 0);
    lobe.scale.set(0.105, 0.056, 0.06);
    lobe.rotation.set(0, s * 0.35, -s * 0.5);
    put(moustache, ball(1), C.hair, s * 0.15, -0.07, -0.035, true).scale.set(0.035, 0.05, 0.035); // drooping tip
  }
  head.add(moustache);
  const mouth = put(head, ball(1), 0x4a2326, 0, -0.205, 0.195, true);
  mouth.scale.set(0.06, 0.035, 0.03);

  const arm = (s: number) => {
    const a = limb(0.22, 0.2, 0.088, suit, skin, 0.07);
    a.root.position.set(s * 0.29, 0.455, 0);
    put(a.joint, ring(0.078, 0.03), seam, 0, 0.015, 0); // rolled sleeve
    const h = hand(0.078, skin, s);
    h.position.y = -0.2;
    a.joint.add(h);
    torso.add(a.root);
    return a;
  };
  const leg = (s: number) => {
    const l = limb(0.2, 0.18, 0.105, suit);
    l.root.position.set(s * 0.14, 0.46, 0);
    put(l.joint, ring(0.1, 0.022), seam, 0, -0.13, 0, true); // cuff
    if (s < 0) put(l.joint, pill(0.11, 0.1, 0.03, 0.025), C.teal, 0, -0.01, 0.095, true); // knee patch
    const boot = shoe(0.3, 0.17, C.woodDark, C.black, C.metalDark, false);
    boot.position.y = -0.18;
    l.joint.add(boot);
    body.add(l.root);
    return l;
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  return {
    legL: lL.root, legR: lR.root, armL: aL.root, armR: aR.root, head,
    fx: { torso, kneeL: lL.joint, kneeR: lR.joint, elbowL: aL.joint, elbowR: aR.joint, ...face, mouth, moustache, lidOpen: -0.2, armOut: 0.17, mouthRest: 0.3, browY: 0.072, seed: 0 },
  };
}

/** Leo: tall and lanky, hoodie, bucket hat, big sneakers, gadget backpack with a blinking antenna. */
function buildLeo(body: THREE.Group, hoodie: number, trousers: number): Omit<CharacterRig, 'root' | 'body'> {
  const skin = C.skin1, trim = shade(hoodie, 0.74), flat = 0.72;
  const torso = new THREE.Group();
  torso.position.y = 0.82;
  body.add(torso);
  put(torso, lathe(LEO_TORSO), hoodie).scale.z = flat;
  const on = hugger(torso, LEO_TORSO, flat);
  on(trim, [-0.045, 0.03], undefined, 1.035); // hem
  on(trim, [0.06, 0.23], [-0.75, 1.5]); // kangaroo pocket
  for (const a of [Math.PI / 2, -Math.PI / 2]) on(trim, [0.02, 0.36], [a - 0.03, 0.06], 1.015); // side seams
  for (const a of [0.42, -0.67]) on(shade(C.tangerine, 0.72), [0.2, 0.53], [a, 0.25], 1.05); // backpack straps
  put(torso, ball(1), hoodie, 0, 0.53, -0.07).scale.set(0.17, 0.085, 0.13); // hood
  put(torso, ring(0.075, 0.03), trim, 0, 0.535, 0.01).rotation.x = 0.25; // collar
  put(torso, new THREE.CylinderGeometry(0.05, 0.055, 0.12, 20), skin, 0, 0.575, 0); // neck
  for (const s of [-1, 1]) {
    put(torso, capsule(0.007, 0.11), C.white, s * 0.04, 0.43, 0.128, true); // drawstring
    put(torso, capsule(0.011, 0.015), C.yellow, s * 0.04, 0.365, 0.129, true);
  }

  const pack = new THREE.Group();
  pack.position.set(0, 0.3, -0.21);
  torso.add(pack);
  put(pack, pill(0.3, 0.36, 0.17, 0.08), C.tangerine);
  put(pack, pill(0.31, 0.13, 0.18, 0.05), shade(C.tangerine, 0.78), 0, 0.125, 0);
  put(pack, pill(0.19, 0.13, 0.05, 0.035), shade(C.tangerine, 0.86), 0, -0.07, -0.085);
  put(pack, pill(0.11, 0.045, 0.02, 0.012), C.portal, 0, -0.06, -0.108, true, true); // readout
  put(pack, pill(0.04, 0.03, 0.02, 0.008), C.metal, 0, 0.09, -0.09, true); // buckle
  put(pack, new THREE.CylinderGeometry(0.035, 0.035, 0.16, 16), C.metalDark, -0.17, -0.06, 0.01); // canister
  put(pack, ball(0.035), C.blue, -0.17, 0.02, 0.01, true);
  const antenna = new THREE.Group();
  antenna.position.set(0.1, 0.18, 0);
  put(antenna, new THREE.CylinderGeometry(0.008, 0.013, 0.34, 10), C.metal, 0, 0.17, 0, true);
  put(antenna, ring(0.03, 0.007), C.metalDark, 0, 0.2, 0, true);
  put(antenna, ring(0.022, 0.007), C.metalDark, 0, 0.25, 0, true);
  put(antenna, ball(0.03), shade(C.lime, 0.45), 0, 0.36, 0);
  const bulb = put(antenna, ball(0.036), C.lime, 0, 0.36, 0, true, true);
  pack.add(antenna);

  const head = new THREE.Group();
  head.position.y = 0.745;
  torso.add(head);
  put(head, lathe(LEO_HEAD), skin);
  const hair = put(head, lathe(LEO_HEAD, [-0.04, 0.3]), C.woodDark, 0, 0, 0, true);
  hair.scale.setScalar(1.035);
  hair.rotation.x = -0.55;
  const face: Face = { lids: [], pupils: [], brows: [] };
  for (const s of [-1, 1]) {
    eye(head, face, s, 0.07, 0, 0.13, 0.062, 0.3, shade(skin, 0.9));
    ear(head, s, 0.18, -0.02, 0.05, skin);
    const brow = put(head, capsule(0.009, 0.06).rotateZ(Math.PI / 2), C.woodDark, s * 0.072, 0.088, 0.168, true);
    brow.rotation.set(0, s * 0.3, -s * 0.16);
    face.brows.push(brow);
    put(head, ball(1), C.woodDark, s * 0.06, 0.115, 0.15, true).scale.set(0.05, 0.03, 0.03); // fringe under the hat
    for (const [fx, fy] of [[0.1, -0.055], [0.125, -0.04], [0.118, -0.075]] as const) {
      put(head, ball(0.008), shade(skin, 0.72), s * fx, fy, Math.sqrt(0.172 ** 2 - fx * fx) - 0.004, true).scale.z = 0.4; // freckles
    }
  }
  put(head, ball(0.028), shade(skin, 0.94), 0, -0.07, 0.172).scale.set(1, 0.9, 1.1); // nose
  const arc = Math.PI * 0.62;
  put(head, new THREE.TorusGeometry(0.05, 0.007, 8, 20, arc).rotateZ(-Math.PI / 2 - arc / 2), C.black, 0, -0.075, 0.156, true).rotation.x = 0.25; // smile
  const mouth = put(head, ball(1), 0x4a2326, 0, -0.135, 0.11, true);
  mouth.scale.set(0.04, 0.035, 0.03);
  const hat = new THREE.Group();
  hat.rotation.x = -0.1;
  const crown: Profile = [[0.2, 0.1], [0.2, 0.16], [0.185, 0.21], [0.12, 0.235], [0, 0.24]];
  put(hat, lathe(crown), C.yellow);
  put(hat, lathe(crown, [0.105, 0.145]), shade(C.yellow, 0.72), 0, 0, 0, true).scale.set(1.025, 1, 1.025);
  put(hat, lathe([[0.19, 0.118], [0.3, 0.068], [0.318, 0.074], [0.31, 0.088], [0.2, 0.142]]), C.yellow); // brim
  put(hat, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), C.metal, 0.14, 0.2, 0.13, true).rotation.set(0.9, 0, -0.5); // eyelet
  head.add(hat);

  const arm = (s: number) => {
    const a = limb(0.3, 0.28, 0.052, hoodie);
    a.root.position.set(s * 0.2, 0.44, 0);
    put(a.joint, new THREE.CylinderGeometry(0.058, 0.055, 0.05, 20), trim, 0, -0.26, 0, true); // cuff
    const h = hand(0.052, skin, s);
    h.position.y = -0.28;
    a.joint.add(h);
    torso.add(a.root);
    return a;
  };
  const leg = (s: number) => {
    const l = limb(0.38, 0.36, 0.068, trousers);
    l.root.position.set(s * 0.085, 0.82, 0);
    put(l.joint, new THREE.CylinderGeometry(0.074, 0.074, 0.045, 20), shade(trousers, 0.74), 0, -0.3, 0, true); // turn-up
    const sneaker = shoe(0.34, 0.15, C.red, C.white, C.white, true);
    sneaker.position.y = -0.36;
    l.joint.add(sneaker);
    body.add(l.root);
    return l;
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  return {
    legL: lL.root, legR: lR.root, armL: aL.root, armR: aR.root, head,
    fx: { torso, kneeL: lL.joint, kneeR: lR.joint, elbowL: aL.joint, elbowR: aR.joint, ...face, mouth, antenna, bulb, lidOpen: -0.95, armOut: 0.1, mouthRest: 0.001, browY: 0.088, seed: 1.7 },
  };
}

export function buildCharacter(id: CharacterId, outfit = 'default'): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const look = OUTFITS[outfit] ?? OUTFITS.default!;
  const parts = id === 'hank' ? buildHank(body, look[0]) : buildLeo(body, look[1], look[2]);
  addOutline(root, 0.018);
  const grip = new THREE.Group();
  grip.position.set(0, id === 'hank' ? -0.3 : -0.36, 0.02);
  parts.fx?.elbowR.add(grip);
  return { root, body, ...parts, grip };
}

/** Poses the rig for this frame. `speed` is horizontal speed, `air` whether off the ground. */
export function animateCharacter(rig: CharacterRig, phase: number, speed: number, air: boolean, time: number, pose?: ArmPose): void {
  const run = Math.min(1, speed / 5);
  const amp = run * 0.9;
  const s = Math.sin(phase), c = Math.cos(phase);
  const fx = rig.fx;
  const seed = fx?.seed ?? 0;
  const breath = Math.sin(time * 1.9 + seed);
  const out = fx?.armOut ?? 0.12;
  const flail = Math.sin(time * 9 + seed);
  if (air) {
    rig.legL.rotation.x = -0.8 + flail * 0.06; rig.legR.rotation.x = 0.4 - flail * 0.06;
    rig.armL.rotation.x = -2.5 + flail * 0.1; rig.armR.rotation.x = -2.15 - flail * 0.1;
    rig.armL.rotation.z = -out - 0.4; rig.armR.rotation.z = out + 0.4;
  } else {
    rig.legL.rotation.x = s * amp; rig.legR.rotation.x = -s * amp;
    rig.armL.rotation.x = -s * amp * 0.85; rig.armR.rotation.x = s * amp * 0.85;
    rig.armL.rotation.z = -out - breath * 0.015; rig.armR.rotation.z = out + breath * 0.015;
  }
  rig.body.position.y = air ? 0 : Math.abs(c) * 0.06 * amp + breath * 0.006 * (1 - run);
  const lean = air ? -0.12 : run * 0.2 + breath * 0.008;
  const twist = air ? 0 : s * amp * 0.22;
  const glance = Math.sin(time * 0.37 + seed) * (1 - run);
  rig.head.rotation.set(
    -lean * 0.6 + (air ? -0.12 : Math.cos(phase * 2) * 0.04 * run + breath * 0.012),
    -twist * 0.8 + (air ? 0 : glance * 0.2),
    Math.sin(time * 1.3 + seed) * 0.03,
  );
  if (!fx) return;
  fx.torso.rotation.set(lean, twist, air ? 0 : Math.sin(time * 0.9 + seed) * 0.014 * (1 - run));
  fx.torso.scale.y = 1 + breath * 0.008 * (1 - run);
  // A knee folds while its leg swings forward; an elbow tightens as its arm comes forward.
  fx.kneeL.rotation.x = air ? 1.3 : amp * (0.2 + 1.2 * Math.max(0, -c));
  fx.kneeR.rotation.x = air ? 0.55 : amp * (0.2 + 1.2 * Math.max(0, c));
  fx.elbowL.rotation.x = air ? -0.4 : -(0.12 + run * 0.95 + Math.max(0, s) * amp * 0.5);
  fx.elbowR.rotation.x = air ? -0.4 : -(0.12 + run * 0.95 + Math.max(0, -s) * amp * 0.5);
  const bt = (time + seed * 1.3) % 3.6;
  const blink = bt < 0.16 ? 1 - Math.abs(bt - 0.08) / 0.08 : 0;
  const open = air ? Math.min(fx.lidOpen, -0.7) : fx.lidOpen;
  for (const lid of fx.lids) lid.rotation.x = open + (Math.PI / 2 - open) * blink;
  for (const p of fx.pupils) p.position.x = air ? 0 : glance * 0.008;
  for (const b of fx.brows) b.position.y = fx.browY + (air ? 0.018 : -blink * 0.006);
  const gape = air ? 1 : run * 0.45 * (0.5 + 0.5 * Math.sin(phase * 2));
  fx.mouth.scale.y = 0.035 * (fx.mouthRest + (1 - fx.mouthRest) * gape);
  if (fx.moustache) fx.moustache.rotation.x = breath * 0.03 - Math.abs(c) * 0.08 * amp - (air ? 0.2 : 0);
  if (fx.antenna) fx.antenna.rotation.set(air ? 0.35 : -run * 0.3 + c * 0.08 * amp, 0, Math.sin(time * 2.1) * 0.04);
  if (fx.bulb) fx.bulb.visible = (time * 1.4) % 1 < 0.5;
  if (pose && (pose.aim > 0.001 || pose.swing > 0)) {
    const k = pose.aim, mix = (a: number, b: number): number => a + (b - a) * k;
    if (pose.swing > 0) {
      // Wind up over the shoulder, then chop down through the target.
      const t = pose.swing;
      rig.armR.rotation.x = -2.9 + 2.5 * t * t;
      rig.armR.rotation.z = 0.25;
      fx.elbowR.rotation.x = -0.9 + 0.8 * t;
      fx.torso.rotation.y = 0.45 - 0.9 * t;
      fx.torso.rotation.x += 0.25 * t;
    } else {
      rig.armR.rotation.x = mix(rig.armR.rotation.x, -Math.PI / 2 - pose.pitch - pose.recoil * 0.35);
      rig.armR.rotation.z = mix(rig.armR.rotation.z, 0.04);
      fx.elbowR.rotation.x = mix(fx.elbowR.rotation.x, -0.08 - pose.recoil * 0.5);
      fx.torso.rotation.y = mix(fx.torso.rotation.y, -0.22);
      rig.head.rotation.y = mix(rig.head.rotation.y, 0.12);
      rig.head.rotation.x = mix(rig.head.rotation.x, -pose.pitch * 0.5);
      for (const b of fx.brows) b.position.y -= 0.01 * k;
    }
  }
}
