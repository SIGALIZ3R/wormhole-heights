import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ANIMAL_KINDS, ANIMAL_SPEC, animalPhaseRate, type AnimalMode } from '../../src/sim/npc';
import { animateAnimal, animateVehicle, buildAnimal, buildVehicle } from '../../src/render/props';

const bones = (root: THREE.Object3D): THREE.Bone[] => { const out: THREE.Bone[] = []; root.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(o as THREE.Bone); }); return out; };
const V = new THREE.Vector3();

describe('animal rigs', () => {
  it('build as one skinned mesh for every kind and variant', () => {
    for (const kind of ANIMAL_KINDS) for (let v = 0; v < ANIMAL_SPEC[kind].variants; v++) {
      const rig = buildAnimal(kind, undefined, v);
      let meshes = 0, tris = 0;
      rig.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; tris += m.geometry.index!.count / 3; } });
      expect(meshes).toBe(1);
      expect(tris).toBeLessThan(4500);
      expect(rig.tint.length).toBe(1);
    }
  });

  it('shares geometry between rigs of the same look', () => {
    const a = buildAnimal('cat', 0x111111, 1), b = buildAnimal('cat', 0xffffff, 1);
    const geo = (r: { root: THREE.Object3D }): THREE.BufferGeometry => { let g!: THREE.BufferGeometry; r.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) g = (o as THREE.Mesh).geometry; }); return g; };
    expect(geo(a)).toBe(geo(b));
    expect(a.tint[0]).not.toBe(b.tint[0]);
  });

  it('keep their feet on the ground and never under it, in every mode', () => {
    const modes: AnimalMode[] = ['stand', 'walk', 'run', 'sit', 'sniff', 'scratch', 'lie', 'peck', 'rest'];
    for (const kind of ANIMAL_KINDS) for (let v = 0; v < ANIMAL_SPEC[kind].variants; v++) {
      const rig = buildAnimal(kind, undefined, v);
      const all = bones(rig.root), paws = all.filter((b) => b.children.length === 0 && b.parent && (b.parent as THREE.Bone).isBone && (b.parent.parent as THREE.Bone)?.isBone && b.position.y < 0 && b.parent.position.y < 0);
      expect(paws.length).toBeGreaterThanOrEqual(2);
      let time = 100;
      for (const mode of modes) {
        const rate = animalPhaseRate(kind, mode === 'run') * (mode === 'run' ? ANIMAL_SPEC[kind].run : ANIMAL_SPEC[kind].walk);
        let lowest = Infinity;
        for (let i = 0; i < 60; i++) {
          time += 1 / 30;
          animateAnimal(rig, mode, i * (rate / 30), time);
          rig.root.updateMatrixWorld(true);
          if (i < 30) continue;
          for (const b of all) { b.getWorldPosition(V); if (!Number.isFinite(V.x + V.y + V.z)) throw new Error(kind + ' ' + mode + ': a joint went to infinity'); } // let the pose settle
          let low = Infinity;
          for (const p of paws) { p.getWorldPosition(V); if (V.y < -0.012) throw new Error(kind + ' ' + v + ' ' + mode + ': a foot is ' + V.y.toFixed(3) + ' m under the ground'); low = Math.min(low, V.y); }
          lowest = Math.min(lowest, low);
        }
        // Somewhere in the cycle a foot is down: ankles ride a few centimetres over the sole at most.
        expect(lowest).toBeLessThan(0.09);
      }
    }
  }, 60000);

  it('a flying bird tucks its feet up under it', () => {
    const rig = buildAnimal('pigeon');
    for (let i = 0; i < 60; i++) animateAnimal(rig, 'fly', 0, 50 + i / 30);
    rig.root.updateMatrixWorld(true);
    const ys = bones(rig.root).filter((b) => b.children.length === 0 && (b.parent?.parent as THREE.Bone)?.isBone && b.position.y < 0).map((b) => b.getWorldPosition(V).y);
    expect(ys.length).toBe(2);
    expect(Math.min(...ys)).toBeGreaterThan(0.04);
  });
});

describe('the glorp', () => {
  it('walks on six jointed legs whose feet stay on the ground', () => {
    const rig = buildVehicle('glorp');
    expect(rig.legs.length).toBe(0); // the game's own leg swing has nothing to turn: animateVehicle walks it
    const feet = bones(rig.root).filter((b) => b.children.length === 0 && b.parent && (b.parent as THREE.Bone).isBone && (b.parent.parent as THREE.Bone)?.isBone && b.position.y < -0.2 && b.parent.position.y < -0.2);
    expect(feet.length).toBe(6);
    for (const speed of [0, 2, 6, 12]) {
      let down = 0, n = 0;
      for (let i = 0; i < 120; i++) {
        animateVehicle(rig, 10 + speed * 100 + i / 60, speed);
        rig.root.updateMatrixWorld(true);
        if (i < 30) continue;
        for (const f of feet) { f.getWorldPosition(V); expect(V.y).toBeGreaterThan(0.05); expect(V.y).toBeLessThan(0.5); n++; if (V.y < 0.13) down++; }
      }
      expect(down / n).toBeGreaterThan(0.2);
    }
  });
});
