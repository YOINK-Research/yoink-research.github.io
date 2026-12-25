import type * as THREE from 'three';
import type { Frame, Stage } from '../Stage';

export interface Act {
  /** Fetches and builds. Safe to call early; never blocks the frame loop for long. */
  load(stage: Stage): Promise<void>;
  /** Pure function of the frame: same input, same picture, in either scroll direction. */
  update(f: Frame, stage: Stage): void;
  /** Draws into the stage's HDR target. */
  render(stage: Stage): void;
  resize?(f: Frame, stage: Stage): void;
  ready: boolean;
}

/** Heading/pitch/roll in degrees. pitch -90 looks straight down with north (-z) up. */
export function aim(cam: THREE.Camera, x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
  const D = Math.PI / 180;
  cam.position.set(x, y, z);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(pitch * D, -yaw * D, roll * D);
  cam.updateMatrixWorld();
}
