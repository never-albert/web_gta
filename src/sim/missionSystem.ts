import { MISSION_COOLDOWN_S, MISSION_RADIUS, WORLD_HALF_EXTENT } from './constants';
import type { SimPlayer } from './simEntities';
import type { MissionEvent, MissionType, PlayerMissionState, Vec3 } from './types';
import type { CityData } from '../world/cityGenerator';
import { createPrng } from '../world/prng';

export interface MissionDef {
  type: MissionType;
  title: string;
  checkpoints: number;
  timeLimit: number;
  reward: number;
}

export const MISSION_DEFS: Record<MissionType, MissionDef> = {
  courier: { type: 'courier', title: 'Courier Run', checkpoints: 1, timeLimit: 60, reward: 250 },
  hot_delivery: { type: 'hot_delivery', title: 'Hot Delivery', checkpoints: 2, timeLimit: 75, reward: 300 },
  checkpoint_rush: {
    type: 'checkpoint_rush',
    title: 'Checkpoint Rush',
    checkpoints: 3,
    timeLimit: 90,
    reward: 400,
  },
};

const MISSION_ORDER: MissionType[] = ['courier', 'hot_delivery', 'checkpoint_rush'];

function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function buildCheckpointPool(city: CityData): Vec3[] {
  const raw: Vec3[] = [];
  for (const n of city.roadNodes) raw.push({ x: n.x, y: 1.0, z: n.z });
  for (const p of city.parks) {
    const off = Math.min(8, p.size / 3);
    raw.push({ x: p.x + off, y: 1.0, z: p.z + off });
  }
  const beach = city.beach;
  raw.push({ x: beach.x, y: 1.0, z: beach.pierZ });
  raw.push({ x: beach.x, y: 1.0, z: beach.pierZ - 60 });
  raw.push({ x: beach.x, y: 1.0, z: beach.pierZ + 60 });
  const stunt = city.blocks.find((b) => b.district === 'stunt');
  if (stunt) raw.push({ x: stunt.x, y: 1.0, z: stunt.z });

  const out: Vec3[] = [];
  for (const p of raw) {
    if (Math.abs(p.x) > WORLD_HALF_EXTENT - 4 || Math.abs(p.z) > WORLD_HALF_EXTENT - 4) continue;
    if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 8)) continue;
    out.push(p);
  }
  return out;
}

export class MissionSystem {
  private readonly pool: Vec3[];
  private readonly seed: number;
  private readonly missions = new Map<string, PlayerMissionState>();
  private readonly seq = new Map<string, number>();

  constructor(city: CityData) {
    this.pool = buildCheckpointPool(city);
    this.seed = city.seed;
  }

  ensurePlayer(playerId: string, playerPos: Vec3): void {
    if (!this.missions.has(playerId)) this.assign(playerId, playerPos);
  }

  removePlayer(playerId: string): void {
    this.missions.delete(playerId);
    this.seq.delete(playerId);
  }

  getMissions(): PlayerMissionState[] {
    return Array.from(this.missions.values());
  }

  getMission(playerId: string): PlayerMissionState | undefined {
    return this.missions.get(playerId);
  }

  private assign(playerId: string, playerPos: Vec3): void {
    const n = this.seq.get(playerId) ?? 0;
    this.seq.set(playerId, n + 1);
    const def = MISSION_DEFS[MISSION_ORDER[n % MISSION_ORDER.length]];
    const rng = createPrng((this.seed ^ hashString(playerId) ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0);

    const shuffled = [...this.pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const checkpoints: Vec3[] = [];
    for (const c of shuffled) {
      if (checkpoints.length >= def.checkpoints) break;
      if (Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 25) continue;
      if (checkpoints.some((cp) => Math.hypot(cp.x - c.x, cp.z - c.z) < 20)) continue;
      checkpoints.push({ x: c.x, y: c.y, z: c.z });
    }
    if (checkpoints.length < def.checkpoints) {
      for (const c of shuffled) {
        if (checkpoints.length >= def.checkpoints) break;
        if (checkpoints.some((cp) => Math.hypot(cp.x - c.x, cp.z - c.z) < 1)) continue;
        checkpoints.push({ x: c.x, y: c.y, z: c.z });
      }
    }

    this.missions.set(playerId, {
      playerId,
      type: def.type,
      title: def.title,
      checkpoints,
      checkpointIndex: 0,
      timeLeft: def.timeLimit,
      reward: def.reward,
      status: 'active',
      cooldown: 0,
    });
  }

  tick(
    dt: number,
    players: Map<string, SimPlayer>,
    emit: (ev: MissionEvent) => void,
  ): void {
    for (const [playerId, mission] of this.missions) {
      const p = players.get(playerId);
      if (!p) continue;

      if (mission.status !== 'active') {
        mission.cooldown -= dt;
        if (mission.cooldown <= 0) this.assign(playerId, p.pos);
        continue;
      }
      if (p.dead) continue;

      mission.timeLeft -= dt;
      if (mission.timeLeft <= 0) {
        mission.timeLeft = 0;
        mission.status = 'failed';
        mission.cooldown = MISSION_COOLDOWN_S;
        emit({ type: 'mission', playerId, outcome: 'failed', title: mission.title, reward: 0 });
        continue;
      }

      const target = mission.checkpoints[mission.checkpointIndex];
      if (!target) continue;
      const dist = Math.hypot(p.pos.x - target.x, p.pos.z - target.z);
      if (dist <= MISSION_RADIUS && Math.abs(p.pos.y - target.y) <= 4) {
        mission.checkpointIndex += 1;
        if (mission.checkpointIndex >= mission.checkpoints.length) {
          p.cash += mission.reward;
          mission.status = 'completed';
          mission.cooldown = MISSION_COOLDOWN_S;
          emit({
            type: 'mission',
            playerId,
            outcome: 'completed',
            title: mission.title,
            reward: mission.reward,
          });
        }
      }
    }
  }
}
