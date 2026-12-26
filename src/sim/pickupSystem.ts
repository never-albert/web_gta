import {
  ARMOR_PICKUP_AMOUNT,
  HEALTH_PICKUP_HEAL,
  MAX_ARMOR,
  PICKUP_RADIUS,
  PICKUP_RESPAWN_S,
} from './constants';
import type { SimPlayer } from './simEntities';
import type { PickupEvent, PickupKind, PickupState, Vec3 } from './types';
import type { CityData } from '../world/cityGenerator';

export interface PickupSpawn {
  kind: PickupKind;
  pos: Vec3;
}

export function createPickupSpawns(
  city: CityData,
  isClear: (x: number, y: number, z: number, r: number) => boolean,
): PickupSpawn[] {
  const raw: PickupSpawn[] = [];
  const push = (kind: PickupKind, x: number, z: number): void => {
    if (isClear(x, 1.0, z, 0.8)) {
      raw.push({ kind, pos: { x, y: 1.0, z } });
      return;
    }
    let best = city.roadNodes[0];
    let bestDist = Infinity;
    for (const n of city.roadNodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    if (best) raw.push({ kind, pos: { x: best.x, y: 1.0, z: best.z } });
  };

  for (const park of city.parks) {
    const off = Math.min(8, park.size / 3);
    push('health', park.x + off, park.z + off);
  }

  const beach = city.beach;
  push('health', beach.x + 8, beach.pierZ + 20);
  push('armor', beach.x - 4, beach.pierZ - 20);

  const stunt = city.blocks.find((b) => b.district === 'stunt');
  if (stunt) push('armor', stunt.x, stunt.z);

  const industrial = city.blocks.find((b) => b.district === 'industrial');
  if (industrial) push('health', industrial.x + 2, industrial.z + 14);

  const commercial = city.blocks.find((b) => b.district === 'commercial');
  if (commercial) push('health', commercial.x, commercial.z);

  const suburbs = city.blocks.find((b) => b.district === 'suburbs');
  if (suburbs) push('health', suburbs.x, suburbs.z);

  const centerNode = city.roadNodes.find((n) => Math.abs(n.x) < 1 && Math.abs(n.z) < 1);
  if (centerNode) push('armor', centerNode.x, centerNode.z);

  const out: PickupSpawn[] = [];
  for (const spawn of raw) {
    if (out.some((o) => Math.hypot(o.pos.x - spawn.pos.x, o.pos.z - spawn.pos.z) < 6)) continue;
    out.push(spawn);
  }
  return out;
}

export class PickupSystem {
  private readonly pickups: PickupState[];

  constructor(spawns: PickupSpawn[]) {
    this.pickups = spawns.map((spawn, idx) => ({
      id: `pickup_${idx + 1}`,
      kind: spawn.kind,
      pos: { ...spawn.pos },
      active: true,
      respawnTimer: 0,
    }));
  }

  getPickups(): PickupState[] {
    return this.pickups;
  }

  tick(
    dt: number,
    players: Map<string, SimPlayer>,
    emit: (ev: PickupEvent) => void,
  ): void {
    for (const pickup of this.pickups) {
      if (!pickup.active) {
        pickup.respawnTimer -= dt;
        if (pickup.respawnTimer <= 0) {
          pickup.active = true;
          pickup.respawnTimer = 0;
        }
        continue;
      }
      for (const p of players.values()) {
        if (p.dead) continue;
        const dist = Math.hypot(p.pos.x - pickup.pos.x, p.pos.z - pickup.pos.z);
        if (dist > PICKUP_RADIUS || Math.abs(p.pos.y - pickup.pos.y) > 2.5) continue;
        if (pickup.kind === 'health') {
          if (p.hp >= 100) continue;
          p.hp = Math.min(100, p.hp + HEALTH_PICKUP_HEAL);
        } else {
          if (p.armor >= MAX_ARMOR) continue;
          p.armor = Math.min(MAX_ARMOR, p.armor + ARMOR_PICKUP_AMOUNT);
        }
        pickup.active = false;
        pickup.respawnTimer = PICKUP_RESPAWN_S;
        emit({ type: 'pickup', playerId: p.id, kind: pickup.kind, pos: { ...pickup.pos } });
        break;
      }
    }
  }
}
