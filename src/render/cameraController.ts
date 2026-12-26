import * as THREE from 'three';
import type { WorldSnapshot } from '../sim/types';
import type { BuildingDef, CityData } from '../world/cityGenerator';

function rayIntersectsBox2D(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  b: BuildingDef,
  camY: number,
): number | null {
  if (camY > b.height + 0.5) return null;
  const minX = b.x - b.width / 2 - 0.35;
  const maxX = b.x + b.width / 2 + 0.35;
  const minZ = b.z - b.depth / 2 - 0.35;
  const maxZ = b.z + b.depth / 2 + 0.35;

  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin;
}

const TARGET_FOLLOW_RATE = 24;
const DIST_PULL_IN_RATE = 22;
const DIST_EASE_OUT_RATE = 7;
const TELEPORT_DISTANCE = 12;

export class CameraController {
  private currentTarget = new THREE.Vector3(0, 1.35, 0);
  private currentDist = 5.4;
  private initialized = false;

  update(
    camera: THREE.PerspectiveCamera,
    snapshot: WorldSnapshot,
    localPlayerId: string,
    yaw: number,
    pitch: number,
    city: CityData,
    dt: number,
  ): void {
    const player = snapshot.players.find((p) => p.id === localPlayerId);
    if (!player) return;

    const driving = player.vehicleId !== null;
    const baseDist = driving ? 8.2 : 5.4;
    const targetOffsetY = driving ? 1.4 : 1.35;
    const rawX = player.pos.x;
    const rawY = player.pos.y + targetOffsetY;
    const rawZ = player.pos.z;

    if (!this.initialized) {
      this.currentTarget.set(rawX, rawY, rawZ);
      this.currentDist = baseDist;
      this.initialized = true;
    } else {
      const jumped =
        Math.hypot(rawX - this.currentTarget.x, rawZ - this.currentTarget.z) > TELEPORT_DISTANCE ||
        Math.abs(rawY - this.currentTarget.y) > 6;
      if (jumped) {
        this.currentTarget.set(rawX, rawY, rawZ);
        this.currentDist = baseDist;
      } else {
        const smooth = 1 - Math.exp(-TARGET_FOLLOW_RATE * Math.max(0, dt));
        this.currentTarget.x += (rawX - this.currentTarget.x) * smooth;
        this.currentTarget.y += (rawY - this.currentTarget.y) * smooth;
        this.currentTarget.z += (rawZ - this.currentTarget.z) * smooth;
      }
    }

    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const dirX = Math.sin(yaw) * cosPitch;
    const dirY = sinPitch;
    const dirZ = Math.cos(yaw) * cosPitch;

    let clampedDist = baseDist;
    const probeY = Math.max(0.8, this.currentTarget.y + dirY * baseDist * 0.5);
    for (const b of city.buildings) {
      const hit = rayIntersectsBox2D(
        this.currentTarget.x,
        this.currentTarget.z,
        dirX,
        dirZ,
        clampedDist,
        b,
        probeY,
      );
      if (hit !== null && hit < clampedDist) {
        clampedDist = Math.max(1.2, hit - 0.25);
      }
    }

    const distRate = clampedDist < this.currentDist ? DIST_PULL_IN_RATE : DIST_EASE_OUT_RATE;
    const distSmooth = 1 - Math.exp(-distRate * Math.max(0, dt));
    this.currentDist += (clampedDist - this.currentDist) * distSmooth;

    const camX = this.currentTarget.x + dirX * this.currentDist;
    const camY = Math.max(0.6, this.currentTarget.y + dirY * this.currentDist);
    const camZ = this.currentTarget.z + dirZ * this.currentDist;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z);
  }
}
