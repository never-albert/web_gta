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

export class CameraController {
  private currentPos = new THREE.Vector3(0, 6, 10);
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
    const targetY = player.pos.y + (driving ? 1.4 : 1.35);

    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const dirX = Math.sin(yaw) * cosPitch;
    const dirY = sinPitch;
    const dirZ = Math.cos(yaw) * cosPitch;

    let clampedDist = baseDist;
    const probeY = Math.max(0.8, targetY + dirY * baseDist * 0.5);
    for (const b of city.buildings) {
      const hit = rayIntersectsBox2D(
        player.pos.x,
        player.pos.z,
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

    const desiredX = player.pos.x + dirX * clampedDist;
    const desiredY = Math.max(0.6, targetY + dirY * clampedDist);
    const desiredZ = player.pos.z + dirZ * clampedDist;

    if (!this.initialized) {
      this.currentPos.set(desiredX, desiredY, desiredZ);
      this.initialized = true;
    } else {
      const smooth = 1 - Math.exp(-16 * dt);
      this.currentPos.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), smooth);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(player.pos.x, targetY, player.pos.z);
  }
}
