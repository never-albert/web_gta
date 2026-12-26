import {
  PEDESTRIAN_ALERT_RADIUS,
  PEDESTRIAN_FLEE_SPEED,
  PEDESTRIAN_HP,
  PEDESTRIAN_PANIC_S,
  PEDESTRIAN_RESPAWN_S,
  PEDESTRIANS_PER_BLOCK,
} from './constants';
import type { PhysicsWorld } from './physicsWorld';
import type { SimVehicle } from './simEntities';
import type {
  DamageCause,
  PedestrianState,
  PedestrianStateKind,
  Vec3,
} from './types';
import type { BlockMeta, CityData } from '../world/cityGenerator';
import { vehicleOverlapsCircle } from '../world/props';
import { createPrng } from '../world/prng';

const PED_COLORS = [
  0xf97316, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xeab308, 0xef4444, 0x3b82f6, 0x22c55e,
  0xf8fafc, 0x94a3b8, 0xf43f5e, 0x0ea5e9,
];

interface InternalPedestrian {
  id: string;
  pos: Vec3;
  yaw: number;
  color: number;
  state: PedestrianStateKind;
  hp: number;
  speed: number;
  blockIndex: number;
  ringR: number;
  cornerIndex: number;
  dir: 1 | -1;
  target: Vec3;
  panicTimer: number;
  deadTimer: number;
  threatX: number;
  threatZ: number;
}

export interface CombatPedestrian {
  id: string;
  pos: Vec3;
  hp: number;
  dead: boolean;
}

function ringCorner(block: BlockMeta, r: number, index: number): Vec3 {
  const i = ((index % 4) + 4) % 4;
  const sx = i === 0 || i === 3 ? -1 : 1;
  const sz = i < 2 ? -1 : 1;
  return { x: block.x + sx * r, y: 1.0, z: block.z + sz * r };
}

export class PedestrianSystem {
  private readonly blocks: BlockMeta[];
  private readonly physics: PhysicsWorld;
  private readonly onKilled: (
    ped: PedestrianState,
    attackerId: string | null,
    cause: DamageCause,
  ) => void;
  private readonly pedestrians: InternalPedestrian[] = [];

  constructor(
    city: CityData,
    physics: PhysicsWorld,
    onKilled: (ped: PedestrianState, attackerId: string | null, cause: DamageCause) => void,
  ) {
    this.blocks = city.blocks;
    this.physics = physics;
    this.onKilled = onKilled;
    const rng = createPrng((city.seed ^ 0x7ed35a11) >>> 0);
    let seq = 0;

    for (let bi = 0; bi < city.blocks.length; bi++) {
      const block = city.blocks[bi];
      for (let i = 0; i < PEDESTRIANS_PER_BLOCK; i++) {
        const ringR = 20.6 + (i % 2) * 0.7;
        const dir: 1 | -1 = (bi + i) % 2 === 0 ? 1 : -1;
        const startCorner = (bi + i * 2) % 4;
        let cornerIndex = startCorner;
        let pos: Vec3 | null = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          const idx = (startCorner + attempt) % 4;
          const c = ringCorner(block, ringR, idx);
          if (physics.isPointClearOfObstacles(c.x, 1.0, c.z, 0.35)) {
            pos = c;
            cornerIndex = idx;
            break;
          }
        }
        if (!pos) continue;
        const target = ringCorner(block, ringR, cornerIndex + dir);
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        this.pedestrians.push({
          id: `ped_${++seq}`,
          pos,
          yaw: Math.atan2(-dx, -dz),
          color: PED_COLORS[Math.floor(rng() * PED_COLORS.length)],
          state: 'walk',
          hp: PEDESTRIAN_HP,
          speed: 1.4 + rng() * 1.0,
          blockIndex: bi,
          ringR,
          cornerIndex,
          dir,
          target,
          panicTimer: 0,
          deadTimer: 0,
          threatX: 0,
          threatZ: 0,
        });
      }
    }
  }

  getPedestrians(): PedestrianState[] {
    return this.pedestrians.map((p) => this.toState(p));
  }

  getCombatPedestrians(): CombatPedestrian[] {
    return this.pedestrians.map((p) => ({
      id: p.id,
      pos: { ...p.pos },
      hp: p.hp,
      dead: p.state === 'dead',
    }));
  }

  alert(pos: Vec3, radius: number = PEDESTRIAN_ALERT_RADIUS): void {
    for (const ped of this.pedestrians) {
      if (ped.state === 'dead') continue;
      if (Math.hypot(ped.pos.x - pos.x, ped.pos.z - pos.z) > radius) continue;
      ped.state = 'flee';
      ped.panicTimer = PEDESTRIAN_PANIC_S;
      ped.threatX = pos.x;
      ped.threatZ = pos.z;
    }
  }

  damagePedestrian(
    id: string,
    damage: number,
    attackerId: string | null,
    cause: DamageCause,
  ): void {
    const ped = this.pedestrians.find((p) => p.id === id);
    if (!ped || ped.state === 'dead') return;
    ped.hp -= damage;
    if (ped.hp > 0) {
      ped.state = 'flee';
      ped.panicTimer = PEDESTRIAN_PANIC_S;
      return;
    }
    ped.hp = 0;
    ped.state = 'dead';
    ped.deadTimer = 0;
    this.onKilled(this.toState(ped), attackerId, cause);
  }

  tick(dt: number, vehicles: Map<string, SimVehicle>, physics: PhysicsWorld): void {
    const movingVehicles: Array<{ v: SimVehicle; pos: Vec3; rot: { x: number; y: number; z: number; w: number } }> = [];
    for (const v of vehicles.values()) {
      if (v.burned || v.speed < 3) continue;
      const tf = physics.getVehicleTransform(v.id);
      movingVehicles.push({ v, pos: tf.pos, rot: tf.rot });
    }

    for (const ped of this.pedestrians) {
      if (ped.state === 'dead') {
        ped.deadTimer += dt;
        if (ped.deadTimer >= PEDESTRIAN_RESPAWN_S) this.respawn(ped);
        continue;
      }

      for (const mv of movingVehicles) {
        if (mv.v.speed < 8) continue;
        if (Math.hypot(mv.pos.x - ped.pos.x, mv.pos.z - ped.pos.z) < 11) {
          ped.state = 'flee';
          ped.panicTimer = Math.max(ped.panicTimer, 2.5);
          ped.threatX = mv.pos.x;
          ped.threatZ = mv.pos.z;
        }
      }

      if (ped.state === 'flee') {
        ped.panicTimer -= dt;
        if (ped.panicTimer <= 0) {
          ped.state = 'walk';
          this.resumeRing(ped);
        } else {
          const dx = ped.pos.x - ped.threatX;
          const dz = ped.pos.z - ped.threatZ;
          const len = Math.hypot(dx, dz) || 1;
          const nx = dx / len;
          const nz = dz / len;
          const moved = this.movePed(ped, nx, nz, PEDESTRIAN_FLEE_SPEED, dt, true);
          if (!moved) this.movePed(ped, -nz, nx, PEDESTRIAN_FLEE_SPEED, dt, true);
        }
      } else {
        const block = this.blocks[ped.blockIndex];
        const dx = ped.target.x - ped.pos.x;
        const dz = ped.target.z - ped.pos.z;
        if (Math.hypot(dx, dz) < 0.6) {
          ped.cornerIndex = (ped.cornerIndex + ped.dir + 4) % 4;
          ped.target = ringCorner(block, ped.ringR, ped.cornerIndex + ped.dir);
        } else {
          const onLeft = Math.abs(ped.pos.x - (block.x - ped.ringR)) < 0.8;
          const onRight = Math.abs(ped.pos.x - (block.x + ped.ringR)) < 0.8;
          const onTop = Math.abs(ped.pos.z - (block.z - ped.ringR)) < 0.8;
          const onBottom = Math.abs(ped.pos.z - (block.z + ped.ringR)) < 0.8;
          const targetOnSameEdge =
            (onLeft && Math.abs(ped.target.x - (block.x - ped.ringR)) < 0.01) ||
            (onRight && Math.abs(ped.target.x - (block.x + ped.ringR)) < 0.01) ||
            (onTop && Math.abs(ped.target.z - (block.z - ped.ringR)) < 0.01) ||
            (onBottom && Math.abs(ped.target.z - (block.z + ped.ringR)) < 0.01);
          const moved = this.movePed(ped, dx, dz, ped.speed, dt, !targetOnSameEdge);
          if (!moved) {
            ped.cornerIndex = (ped.cornerIndex + ped.dir + 4) % 4;
            ped.target = ringCorner(block, ped.ringR, ped.cornerIndex + ped.dir);
          }
        }
      }

      for (const mv of movingVehicles) {
        if (vehicleOverlapsCircle(mv.pos, mv.rot, ped.pos.x, ped.pos.z, 0.45, 2.0)) {
          this.damagePedestrian(ped.id, 100, mv.v.seats[0] ?? null, 'car');
          physics.dampVehicleVelocity(mv.v.id, 0.94);
          break;
        }
      }
    }
  }

  private movePed(
    ped: InternalPedestrian,
    dx: number,
    dz: number,
    speed: number,
    dt: number,
    checkObstacles: boolean,
  ): boolean {
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return false;
    const nx = dx / len;
    const nz = dz / len;
    const step = speed * dt;
    const r = 0.35;
    let moved = false;
    const nextX = ped.pos.x + nx * step;
    if (!checkObstacles || this.physics.isPointClearOfObstacles(nextX, 1.0, ped.pos.z, r)) {
      ped.pos.x = nextX;
      moved = true;
    }
    const nextZ = ped.pos.z + nz * step;
    if (!checkObstacles || this.physics.isPointClearOfObstacles(ped.pos.x, 1.0, nextZ, r)) {
      ped.pos.z = nextZ;
      moved = true;
    }
    if (moved) ped.yaw = Math.atan2(-nx, -nz);
    return moved;
  }

  private resumeRing(ped: InternalPedestrian): void {
    const block = this.blocks[ped.blockIndex];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < 4; i++) {
      const c = ringCorner(block, ped.ringR, i);
      const d = Math.hypot(c.x - ped.pos.x, c.z - ped.pos.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ped.cornerIndex = bestIdx;
    ped.target = ringCorner(block, ped.ringR, bestIdx + ped.dir);
  }

  private respawn(ped: InternalPedestrian): void {
    const block = this.blocks[ped.blockIndex];
    for (let attempt = 0; attempt < 4; attempt++) {
      const idx = (ped.cornerIndex + attempt) % 4;
      const c = ringCorner(block, ped.ringR, idx);
      if (!this.physics.isPointClearOfObstacles(c.x, 1.0, c.z, 0.35)) continue;
      ped.pos = c;
      ped.cornerIndex = idx;
      ped.target = ringCorner(block, ped.ringR, idx + ped.dir);
      const dx = ped.target.x - ped.pos.x;
      const dz = ped.target.z - ped.pos.z;
      ped.yaw = Math.atan2(-dx, -dz);
      ped.state = 'walk';
      ped.hp = PEDESTRIAN_HP;
      ped.deadTimer = 0;
      ped.panicTimer = 0;
      return;
    }
    ped.state = 'walk';
    ped.hp = PEDESTRIAN_HP;
    ped.deadTimer = 0;
  }

  private toState(p: InternalPedestrian): PedestrianState {
    return {
      id: p.id,
      pos: { ...p.pos },
      yaw: p.yaw,
      state: p.state,
      color: p.color,
    };
  }
}
