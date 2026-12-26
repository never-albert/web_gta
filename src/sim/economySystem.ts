import {
  MAX_VEHICLES,
  SEDAN_COOLDOWN_S,
  VEHICLE_ARCHETYPES,
} from './constants';
import type { PhysicsWorld } from './physicsWorld';
import type { SimPlayer, SimVehicle } from './simEntities';
import type { Vec3, VehicleArchetypeId } from './types';

export type ShopFailureReason = 'insufficient_funds' | 'cooldown' | 'blocked' | 'dead' | 'invalid';

export interface ShopPurchaseResult {
  ok: boolean;
  reason?: ShopFailureReason;
  vehicleId?: string;
}

export interface EconomyContext {
  physics: PhysicsWorld;
  vehicles: Map<string, SimVehicle>;
  players: ReadonlyMap<string, SimPlayer>;
  nowSec: number;
  spawnVehicle: (archetype: VehicleArchetypeId, pos: Vec3, yaw: number) => string;
  removeVehicle: (id: string) => void;
}

function buildCandidateOffsets(yaw: number): Array<{ x: number; z: number }> {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const offsets: Array<{ x: number; z: number }> = [
    { x: fx * 6, z: fz * 6 },
    { x: -rx * 6, z: -rz * 6 },
    { x: rx * 6, z: rz * 6 },
    { x: -fx * 6, z: -fz * 6 },
  ];
  for (const radius of [10, 14, 18]) {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      offsets.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
    }
  }
  return offsets;
}

export class EconomySystem {
  private lastFreeSpawnSec = new Map<string, number>();

  requestVehicleSpawn(
    player: SimPlayer,
    archetype: VehicleArchetypeId,
    ctx: EconomyContext,
  ): ShopPurchaseResult {
    if (archetype !== 'sedan' && archetype !== 'suv' && archetype !== 'sports') {
      return { ok: false, reason: 'invalid' };
    }
    if (player.dead) return { ok: false, reason: 'dead' };

    const spec = VEHICLE_ARCHETYPES[archetype];
    if (archetype === 'sedan') {
      const last = this.lastFreeSpawnSec.get(player.id);
      if (last !== undefined && ctx.nowSec - last < SEDAN_COOLDOWN_S) {
        return { ok: false, reason: 'cooldown' };
      }
    }
    if (player.cash < spec.cost) return { ok: false, reason: 'insufficient_funds' };

    const spot = this.findClearSpot(player, ctx);
    if (!spot) return { ok: false, reason: 'blocked' };

    if (ctx.vehicles.size >= MAX_VEHICLES) {
      const victim = this.findRecycleCandidate(ctx);
      if (!victim) return { ok: false, reason: 'blocked' };
      ctx.removeVehicle(victim.id);
    }

    player.cash -= spec.cost;
    if (archetype === 'sedan') this.lastFreeSpawnSec.set(player.id, ctx.nowSec);
    const vehicleId = ctx.spawnVehicle(archetype, spot.pos, spot.yaw);
    return { ok: true, vehicleId };
  }

  private findClearSpot(player: SimPlayer, ctx: EconomyContext): { pos: Vec3; yaw: number } | null {
    for (const off of buildCandidateOffsets(player.yaw)) {
      const x = player.pos.x + off.x;
      const z = player.pos.z + off.z;
      if (!ctx.physics.isPointClearOfBuildings(x, 1.0, z, 2.5)) continue;
      if (!ctx.physics.isPointClearOfProps(x, 1.0, z, 2.2)) continue;
      let overlaps = false;
      for (const v of ctx.vehicles.values()) {
        const tf = ctx.physics.getVehicleTransform(v.id);
        if (Math.hypot(tf.pos.x - x, tf.pos.z - z) < 4.6) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      for (const p of ctx.players.values()) {
        if (Math.hypot(p.pos.x - x, p.pos.z - z) < 2.2) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      return { pos: { x, y: 0.9, z }, yaw: player.yaw };
    }
    return null;
  }

  private findRecycleCandidate(ctx: EconomyContext): SimVehicle | null {
    const candidates = Array.from(ctx.vehicles.values())
      .filter((v) => v.archetype !== 'police' && v.seats[0] === null && v.seats[1] === null)
      .sort((a, b) => a.spawnedSeq - b.spawnedSeq);
    return candidates[0] ?? null;
  }
}
