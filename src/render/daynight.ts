import * as THREE from 'three';
import type { SceneKit } from './scene';

const DAY = new THREE.Color(0x8fd8ff), DUSK = new THREE.Color(0xff9a6b), NIGHT = new THREE.Color(0x1a1840);
const tmp = new THREE.Color();

/** Full day in seconds of play. */
export const DAY_LENGTH = 480;

/** 0 = midnight, 0.5 = noon. Returns how dark it is, 0..1, for anything that wants to glow at night. */
export function applyTimeOfDay(kit: SceneKit, t: number, tint?: THREE.Color): number {
  const sunHeight = Math.sin((t - 0.25) * Math.PI * 2); // -1 midnight .. 1 noon
  const light = Math.min(1, Math.max(0, sunHeight * 2.2 + 0.35));
  const dusk = Math.max(0, 1 - Math.abs(sunHeight) * 3.5);
  tmp.copy(NIGHT).lerp(DAY, light).lerp(DUSK, dusk * 0.6);
  if (tint) tmp.lerp(tint, 0.6);
  kit.sky.copy(tmp);
  (kit.scene.fog as THREE.Fog).color.copy(tmp);
  kit.sun.intensity = 0.25 + light * 2.0;
  kit.hemi.intensity = 0.55 + light * 1.0;
  kit.sun.position.set(Math.cos((t - 0.25) * Math.PI * 2) * 80, 20 + Math.max(0, sunHeight) * 80, 30);
  return 1 - light;
}
