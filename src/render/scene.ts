import * as THREE from 'three';
import type { World } from '../world/town';
import { C } from '../world/palette';
import { toon } from './toon';

export interface SceneKit {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: THREE.Color;
}

export function buildScene(world: World): SceneKit {
  const scene = new THREE.Scene();
  const sky = new THREE.Color(0x8fd8ff);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 90, 330);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7fb0, 1.5);
  const sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
  sun.position.set(40, 80, 30);
  scene.add(hemi, sun);

  // Ground follows the same height function the simulation uses.
  const size = world.extent * 2;
  const seg = 130;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, world.ground(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, toon(C.grass));
  scene.add(ground);
  return { scene, sun, hemi, sky };
}
