import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ChaseCam } from '../../src/render/camera';
import { BlockIndex } from '../../src/world/blocks';

const empty = new BlockIndex([]);
const flat = (): number => 0;

describe('the first-person camera', () => {
  it('sits at the eyes, aims from them, and the crosshair is straight down the lens', () => {
    const cam = new ChaseCam();
    cam.yaw = 0.7; cam.pitch = -0.3;
    cam.updateEye(3, 1.6, -2, 1 / 60);
    expect(cam.camera.position.toArray()).toEqual([3, 1.6, -2]);
    expect(cam.pivot.toArray()).toEqual([3, 1.6, -2]);
    expect(cam.eye.toArray()).toEqual([3, 1.6, -2]);
    expect(cam.reach).toBe(0);
    cam.camera.updateMatrixWorld();
    const lens = cam.camera.getWorldDirection(new THREE.Vector3()), aim = cam.aim(new THREE.Vector3());
    expect(lens.distanceTo(aim)).toBeLessThan(1e-6);
  });

  it('goes back over the shoulder without swinging out from the eyes', () => {
    const cam = new ChaseCam();
    cam.yaw = 0; cam.pitch = 0.24;
    for (let i = 0; i < 60; i++) cam.update(0, 1.8, 0, 1 / 60, empty, flat);
    const behind = cam.camera.position.clone();
    cam.updateEye(0, 1.6, 0, 1 / 60);
    cam.update(0, 1.8, 0, 1 / 60, empty, flat);
    expect(cam.camera.position.distanceTo(behind)).toBeLessThan(0.05);
    expect(cam.reach).toBeGreaterThan(3);
  });
});
