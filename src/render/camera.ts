import * as THREE from 'three';
import { raycast, type GroundFn } from '../sim/collide';
import type { BlockIndex } from '../world/blocks';

/** One player's third-person camera. */
export class ChaseCam {
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  yaw = Math.PI;
  pitch = 0.28;
  distance = 5.2;
  private current = 5.2;
  /** Extra roll and sway from item effects, radians. */
  roll = 0;

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = Math.min(1.35, Math.max(-0.6, this.pitch + dy));
  }

  /** Forward on the ground plane. */
  forward(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  /** Where the camera is aiming, as a unit vector. */
  aim(out: THREE.Vector3): THREE.Vector3 {
    return this.camera.getWorldDirection(out);
  }

  update(tx: number, ty: number, tz: number, dt: number, index: BlockIndex, ground: GroundFn, wanted = this.distance): void {
    const cp = Math.cos(this.pitch);
    const dx = -Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp;
    const hit = raycast(tx, ty, tz, dx, dy, dz, wanted, index, ground);
    const free = hit ? Math.max(0.5, hit.dist - 0.25) : wanted;
    // Snap in when something is in the way, ease back out when it clears.
    this.current = free < this.current ? free : this.current + (free - this.current) * Math.min(1, 6 * dt);
    this.camera.position.set(tx + dx * this.current, ty + dy * this.current, tz + dz * this.current);
    this.camera.lookAt(tx, ty, tz);
    if (this.roll) this.camera.rotateZ(this.roll);
  }
}
