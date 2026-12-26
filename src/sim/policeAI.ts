import {
  MAX_POLICE_UNITS,
  OFFICER_DESPAWN_S,
  POLICE_OFFICER_DAMAGE,
  POLICE_OFFICER_HP,
  POLICE_OFFICER_RANGE,
  POLICE_RESPONSE_DELAY_BY_STARS,
  POLICE_SPAWN_INTERVAL_S,
  POLICE_SPAWN_MAX_DIST,
  POLICE_SPAWN_MIN_DIST,
  POLICE_TAKEDOWN_REWARD,
} from './constants';
import { weaponLabelForCause, type CombatSystem } from './combatSystem';
import type { PhysicsWorld } from './physicsWorld';
import type { SimPlayer, SimVehicle } from './simEntities';
import type { DamageCause, PoliceOfficerState, Quat, SimEvent, Vec3 } from './types';
import type { WantedSystem } from './wantedSystem';
import type { CityData, RoadNode } from '../world/cityGenerator';
import { findRoadPath } from '../world/pathfinding';

interface CruiserBrain {
  path: Vec3[];
  pathIndex: number;
  repathTimer: number;
  lastTargetX: number;
  lastTargetZ: number;
  deployed: boolean;
  stuckTimer: number;
  reverseTimer: number;
  input: { throttle: number; steer: number; handbrake: boolean };
}

export interface PoliceAIContext {
  city: CityData;
  physics: PhysicsWorld;
  players: Map<string, SimPlayer>;
  vehicles: Map<string, SimVehicle>;
  wanted: WantedSystem;
  combat: CombatSystem;
  emit: (ev: SimEvent) => void;
  spawnPoliceCruiser: (pos: Vec3, yaw: number) => string;
  removeVehicle: (id: string) => void;
  isPointClear: (x: number, y: number, z: number, r: number) => boolean;
}

function rotateForward(q: Quat): Vec3 {
  return {
    x: 2 * (q.x * q.z + q.w * q.y),
    y: 2 * (q.y * q.z - q.w * q.x),
    z: 1 - 2 * (q.x * q.x + q.y * q.y),
  };
}

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function isBetweenNodes(pos: Vec3, a: Vec3, b: Vec3): boolean {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return false;
  const t = ((pos.x - a.x) * abx + (pos.z - a.z) * abz) / lenSq;
  if (t <= 0.05 || t >= 0.95) return false;
  const projX = a.x + abx * t;
  const projZ = a.z + abz * t;
  return Math.hypot(pos.x - projX, pos.z - projZ) < 9;
}

export class PoliceAI {
  private readonly ctx: PoliceAIContext;
  private officers: PoliceOfficerState[] = [];
  private brains = new Map<string, CruiserBrain>();
  private fireTimers = new Map<string, number>();
  private spawnTimer = 0;
  private alertTimer = -1;
  private officerSeq = 0;

  constructor(ctx: PoliceAIContext) {
    this.ctx = ctx;
  }

  getOfficers(): PoliceOfficerState[] {
    return this.officers;
  }

  isAiControlled(vehicleId: string): boolean {
    return this.brains.has(vehicleId);
  }

  getAiInput(vehicleId: string): { throttle: number; steer: number; handbrake: boolean } | null {
    return this.brains.get(vehicleId)?.input ?? null;
  }

  onVehicleStolen(vehicleId: string, thiefId: string): void {
    const v = this.ctx.vehicles.get(vehicleId);
    if (v) v.aiControlled = false;
    this.brains.delete(vehicleId);
    this.ctx.wanted.recordCrime(thiefId, 'police_car_theft');
  }

  onVehicleRemoved(vehicleId: string): void {
    this.brains.delete(vehicleId);
  }

  onVehicleExploded(vehicleId: string): void {
    const v = this.ctx.vehicles.get(vehicleId);
    if (v) v.aiControlled = false;
    this.brains.delete(vehicleId);
  }

  damageOfficer(
    officerId: string,
    damage: number,
    attackerId: string | null,
    cause: DamageCause,
  ): void {
    const officer = this.officers.find((o) => o.id === officerId);
    if (!officer || officer.dead) return;
    officer.hp = Math.max(0, officer.hp - damage);
    if (officer.hp > 0) return;
    officer.dead = true;
    officer.deadTimer = 0;
    if (!attackerId) return;
    const attacker = this.ctx.players.get(attackerId);
    if (!attacker) return;
    attacker.cash += POLICE_TAKEDOWN_REWARD;
    if (!attacker.dead) this.ctx.wanted.recordCrime(attackerId, 'police_kill');
    this.ctx.emit({
      type: 'killfeed',
      killerId: attacker.id,
      killerName: attacker.name,
      victimId: null,
      victimName: 'Police',
      weaponLabel: weaponLabelForCause(cause),
    });
  }

  prePhysics(dt: number): void {
    const wantedPlayers = this.getWantedPlayers();
    if (wantedPlayers.length === 0) {
      this.despawnAll();
      return;
    }

    let maxWanted = 0;
    for (const p of wantedPlayers) {
      maxWanted = Math.max(maxWanted, this.ctx.wanted.getStars(p.id));
    }
    const targetCruisers = maxWanted >= 4 ? 3 : maxWanted >= 2 ? 2 : 1;
    const targetOfficers = maxWanted >= 5 ? 3 : maxWanted >= 3 ? 2 : 1;

    if (this.alertTimer < 0) {
      const stars = Math.max(1, Math.min(5, maxWanted));
      this.alertTimer = POLICE_RESPONSE_DELAY_BY_STARS[stars] ?? 4.5;
    }
    if (this.alertTimer > 0) {
      this.alertTimer = Math.max(0, this.alertTimer - dt);
    }

    for (const id of Array.from(this.brains.keys())) {
      const v = this.ctx.vehicles.get(id);
      if (!v || !v.aiControlled) this.brains.delete(id);
    }

    const totalUnits = this.countPoliceVehicles() + this.officers.length;
    const activeCruisers = this.brains.size;

    this.spawnTimer -= dt;
    if (
      this.alertTimer <= 0 &&
      this.spawnTimer <= 0 &&
      activeCruisers < targetCruisers &&
      totalUnits < MAX_POLICE_UNITS
    ) {
      const spawnTarget = this.pickSpawnTarget(wantedPlayers);
      if (spawnTarget) {
        const node = this.findSpawnNode(spawnTarget.pos);
        if (node) {
          const yaw = Math.atan2(spawnTarget.pos.x - node.x, spawnTarget.pos.z - node.z);
          const id = this.ctx.spawnPoliceCruiser({ x: node.x, y: 0.9, z: node.z }, yaw);
          const v = this.ctx.vehicles.get(id);
          if (v) v.aiControlled = true;
          this.brains.set(id, {
            path: [],
            pathIndex: 0,
            repathTimer: 0,
            lastTargetX: 0,
            lastTargetZ: 0,
            deployed: false,
            stuckTimer: 0,
            reverseTimer: 0,
            input: { throttle: 0, steer: 0, handbrake: false },
          });
          this.spawnTimer = POLICE_SPAWN_INTERVAL_S;
        }
      }
    }

    let aliveOfficers = this.officers.filter((o) => !o.dead).length;

    for (const [id, brain] of this.brains) {
      const v = this.ctx.vehicles.get(id);
      if (!v || v.burned || !v.aiControlled) {
        brain.input = { throttle: 0, steer: 0, handbrake: false };
        continue;
      }
      const target = this.pickNearestWanted(v, wantedPlayers);
      if (!target) {
        brain.input = { throttle: 0, steer: 0, handbrake: true };
        continue;
      }
      const tf = this.ctx.physics.getVehicleTransform(id);
      const dx = target.pos.x - tf.pos.x;
      const dz = target.pos.z - tf.pos.z;
      const dist = Math.hypot(dx, dz);

      if (brain.deployed) {
        brain.input = { throttle: 0, steer: 0, handbrake: true };
        continue;
      }

      if (dist <= 24) {
        if (dist <= 16) {
          brain.input = { throttle: v.speed > 1.5 ? -1 : 0, steer: 0, handbrake: v.speed > 6 };
          const totalNow = this.countPoliceVehicles() + this.officers.length;
          if (aliveOfficers < targetOfficers && totalNow < MAX_POLICE_UNITS) {
            this.deployOfficer(tf.pos, target);
            aliveOfficers += 1;
            brain.deployed = true;
            brain.input = { throttle: 0, steer: 0, handbrake: true };
          }
          continue;
        }
        if (v.speed > 3.5) {
          brain.stuckTimer = 0;
          brain.input = { throttle: -1, steer: 0, handbrake: v.speed > 8 };
          continue;
        }
        const desiredYaw = Math.atan2(dx, dz);
        const forward = rotateForward(tf.rot);
        const currentYaw = Math.atan2(forward.x, forward.z);
        const err = wrapAngle(desiredYaw - currentYaw);
        brain.input = {
          throttle: 0.5,
          steer: Math.max(-1, Math.min(1, -err * 2.2)),
          handbrake: false,
        };
        if (v.speed < 1.5) brain.stuckTimer += dt;
        else brain.stuckTimer = 0;
        if (brain.stuckTimer > 1.0) {
          brain.stuckTimer = 0;
          const totalNow = this.countPoliceVehicles() + this.officers.length;
          if (aliveOfficers < targetOfficers && totalNow < MAX_POLICE_UNITS) {
            this.deployOfficer(tf.pos, target);
            aliveOfficers += 1;
            brain.deployed = true;
            brain.input = { throttle: 0, steer: 0, handbrake: true };
          }
        }
        continue;
      }

      let waypoint: Vec3;
      let nextWaypoint: Vec3 | null = null;
      if (dist <= 25) {
        waypoint = target.pos;
      } else {
        brain.repathTimer -= dt;
        const targetMoved =
          Math.hypot(target.pos.x - brain.lastTargetX, target.pos.z - brain.lastTargetZ) > 12;
        if (brain.path.length === 0 || brain.repathTimer <= 0 || targetMoved) {
          const path = findRoadPath(this.ctx.city.roadNodes, tf.pos, target.pos);
          brain.path = path;
          brain.pathIndex = 0;
          if (path.length > 1) {
            const nearFirst = Math.hypot(path[0].x - tf.pos.x, path[0].z - tf.pos.z) < 8;
            const onFirstSegment = isBetweenNodes(tf.pos, path[0], path[1]);
            if (nearFirst || onFirstSegment) brain.pathIndex = 1;
          }
          brain.repathTimer = 1.0;
          brain.lastTargetX = target.pos.x;
          brain.lastTargetZ = target.pos.z;
        }
        while (brain.pathIndex < brain.path.length - 1) {
          const wp = brain.path[brain.pathIndex];
          if (Math.hypot(wp.x - tf.pos.x, wp.z - tf.pos.z) < 7) brain.pathIndex++;
          else break;
        }
        waypoint =
          brain.pathIndex >= brain.path.length - 1
            ? target.pos
            : (brain.path[brain.pathIndex] ?? target.pos);
        if (brain.pathIndex + 1 < brain.path.length) {
          nextWaypoint = brain.path[brain.pathIndex + 1];
        }
      }

      const wdx = waypoint.x - tf.pos.x;
      const wdz = waypoint.z - tf.pos.z;
      const desiredYaw = Math.atan2(wdx, wdz);
      const forward = rotateForward(tf.rot);
      const currentYaw = Math.atan2(forward.x, forward.z);
      const err = wrapAngle(desiredYaw - currentYaw);
      const steer = Math.max(-1, Math.min(1, -err * 2.2));
      const absErr = Math.abs(err);

      if (brain.reverseTimer > 0) {
        brain.reverseTimer -= dt;
        brain.input = { throttle: -1, steer: -steer, handbrake: false };
        continue;
      }

      let throttle = 1;
      if (absErr > 0.9) {
        throttle = v.speed > 10 ? -0.8 : 0.35;
      } else if (absErr > 0.4) {
        throttle = v.speed > 18 ? 0.1 : 0.6;
      }
      if (dist <= 30) throttle = Math.min(throttle, 0.75);

      if (nextWaypoint) {
        const seg1x = waypoint.x - tf.pos.x;
        const seg1z = waypoint.z - tf.pos.z;
        const seg2x = nextWaypoint.x - waypoint.x;
        const seg2z = nextWaypoint.z - waypoint.z;
        const turn = Math.abs(wrapAngle(Math.atan2(seg2x, seg2z) - Math.atan2(seg1x, seg1z)));
        const dWp = Math.hypot(seg1x, seg1z);
        if (turn > 0.5 && dWp < 18) {
          const limit = turn > 1.2 ? 10 : 14;
          throttle = v.speed > limit ? Math.min(throttle, -0.4) : Math.min(throttle, 0.7);
        }
      }

      if (v.speed < 1.5 && throttle > 0.2) brain.stuckTimer += dt;
      else brain.stuckTimer = 0;
      if (brain.stuckTimer > 1.2) {
        brain.stuckTimer = 0;
        brain.reverseTimer = 1.0;
      }

      brain.input = {
        throttle,
        steer,
        handbrake: absErr > 1.4 && v.speed > 12,
      };
    }
  }

  postPhysics(dt: number): void {
    const wantedPlayers = this.getWantedPlayers();
    let maxWanted = 0;
    for (const p of wantedPlayers) {
      maxWanted = Math.max(maxWanted, this.ctx.wanted.getStars(p.id));
    }
    const interval = maxWanted >= 3 ? 0.8 : 1.2;

    for (let i = this.officers.length - 1; i >= 0; i--) {
      const o = this.officers[i];
      if (o.dead) {
        o.deadTimer += dt;
        if (o.deadTimer >= OFFICER_DESPAWN_S) {
          this.officers.splice(i, 1);
          this.fireTimers.delete(o.id);
        }
        continue;
      }

      let target: SimPlayer | null = null;
      let best = Infinity;
      for (const p of wantedPlayers) {
        const d = Math.hypot(p.pos.x - o.pos.x, p.pos.z - o.pos.z);
        if (d < best) {
          best = d;
          target = p;
        }
      }
      if (!target) continue;

      const dx = target.pos.x - o.pos.x;
      const dz = target.pos.z - o.pos.z;
      const dist = Math.hypot(dx, dz) || 1;
      o.yaw = Math.atan2(-dx, -dz);

      if (dist > 9) {
        const step = 4.2 * dt;
        const nx = o.pos.x + (dx / dist) * step;
        if (this.ctx.isPointClear(nx, 1.0, o.pos.z, 0.4)) o.pos.x = nx;
        const nz = o.pos.z + (dz / dist) * step;
        if (this.ctx.isPointClear(o.pos.x, 1.0, nz, 0.4)) o.pos.z = nz;
      }

      const ft = Math.max(0, (this.fireTimers.get(o.id) ?? 0) - dt);
      this.fireTimers.set(o.id, ft);
      if (
        ft <= 0 &&
        dist <= POLICE_OFFICER_RANGE &&
        target.vehicleId === null &&
        this.hasLineOfSight(o, target)
      ) {
        this.fireTimers.set(o.id, interval);
        const from: Vec3 = { x: o.pos.x, y: o.pos.y + 0.6, z: o.pos.z };
        const to: Vec3 = { x: target.pos.x, y: target.pos.y + 0.25, z: target.pos.z };
        this.ctx.emit({
          type: 'gunshot',
          shooterId: o.id,
          weapon: 'pistol',
          from,
          to,
          tracers: [to],
        });
        this.ctx.combat.applyPlayerDamage(target.id, POLICE_OFFICER_DAMAGE, null, 'pistol');
      }
    }
  }

  private hasLineOfSight(officer: PoliceOfficerState, target: SimPlayer): boolean {
    const from: Vec3 = { x: officer.pos.x, y: officer.pos.y + 0.6, z: officer.pos.z };
    const to: Vec3 = { x: target.pos.x, y: target.pos.y + 0.25, z: target.pos.z };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };
    const hit = this.ctx.physics.castRay(from, dir, dist);
    return !hit.hit || hit.toi >= dist - 0.8;
  }

  private deployOfficer(cruiserPos: Vec3, target: SimPlayer): void {
    const dx = target.pos.x - cruiserPos.x;
    const dz = target.pos.z - cruiserPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const sideX = -dz / d;
    const sideZ = dx / d;
    let ox = cruiserPos.x + sideX * 2.4;
    let oz = cruiserPos.z + sideZ * 2.4;
    if (!this.ctx.isPointClear(ox, 1.0, oz, 0.4)) {
      ox = cruiserPos.x - sideX * 2.4;
      oz = cruiserPos.z - sideZ * 2.4;
    }
    if (!this.ctx.isPointClear(ox, 1.0, oz, 0.4)) {
      ox = cruiserPos.x;
      oz = cruiserPos.z;
    }
    const id = `off_${++this.officerSeq}`;
    const yaw = Math.atan2(-(target.pos.x - ox), -(target.pos.z - oz));
    this.officers.push({
      id,
      pos: { x: ox, y: 1.0, z: oz },
      yaw,
      hp: POLICE_OFFICER_HP,
      dead: false,
      deadTimer: 0,
    });
    this.fireTimers.set(id, 0.6);
  }

  private getWantedPlayers(): SimPlayer[] {
    const out: SimPlayer[] = [];
    for (const p of this.ctx.players.values()) {
      if (!p.dead && this.ctx.wanted.getStars(p.id) > 0) out.push(p);
    }
    return out;
  }

  private pickSpawnTarget(wantedPlayers: SimPlayer[]): SimPlayer {
    let best = wantedPlayers[0];
    let bestStars = this.ctx.wanted.getStars(best.id);
    for (const p of wantedPlayers) {
      const s = this.ctx.wanted.getStars(p.id);
      if (s > bestStars || (s === bestStars && p.id < best.id)) {
        best = p;
        bestStars = s;
      }
    }
    return best;
  }

  private pickNearestWanted(v: SimVehicle, wantedPlayers: SimPlayer[]): SimPlayer | null {
    const tf = this.ctx.physics.getVehicleTransform(v.id);
    let best: SimPlayer | null = null;
    let bestDist = Infinity;
    for (const p of wantedPlayers) {
      const d = Math.hypot(p.pos.x - tf.pos.x, p.pos.z - tf.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private findSpawnNode(targetPos: Vec3): RoadNode | null {
    const nodes = this.ctx.city.roadNodes;
    const distTo = (n: RoadNode) => Math.hypot(n.x - targetPos.x, n.z - targetPos.z);
    const inRange = nodes.filter((n) => {
      const d = distTo(n);
      return d >= POLICE_SPAWN_MIN_DIST && d <= POLICE_SPAWN_MAX_DIST;
    });
    let pool: RoadNode[];
    if (inRange.length > 0) {
      pool = inRange;
    } else {
      const outside = nodes
        .filter((n) => distTo(n) >= POLICE_SPAWN_MIN_DIST - 15)
        .sort((a, b) => distTo(a) - distTo(b));
      pool =
        outside.length > 0
          ? outside.slice(0, 8)
          : [...nodes].sort((a, b) => distTo(b) - distTo(a)).slice(0, 8);
    }
    for (const n of pool) {
      if (this.isNodeFree(n.x, n.z)) return n;
    }
    const sorted = [...nodes].sort((a, b) => distTo(b) - distTo(a));
    for (const n of sorted) {
      if (this.isNodeFree(n.x, n.z)) return n;
    }
    return null;
  }

  private isNodeFree(x: number, z: number): boolean {
    for (const v of this.ctx.vehicles.values()) {
      const tf = this.ctx.physics.getVehicleTransform(v.id);
      if (Math.hypot(tf.pos.x - x, tf.pos.z - z) < 5.5) return false;
    }
    return true;
  }

  private countPoliceVehicles(): number {
    let count = 0;
    for (const v of this.ctx.vehicles.values()) {
      if (v.archetype === 'police') count++;
    }
    return count;
  }

  private despawnAll(): void {
    const toRemove: string[] = [];
    for (const v of this.ctx.vehicles.values()) {
      if (v.archetype !== 'police') continue;
      if (v.seats[0] === null && v.seats[1] === null) {
        toRemove.push(v.id);
      } else {
        v.aiControlled = false;
        this.brains.delete(v.id);
      }
    }
    for (const id of toRemove) this.ctx.removeVehicle(id);
    this.brains.clear();
    this.officers.length = 0;
    this.fireTimers.clear();
    this.spawnTimer = 0;
    this.alertTimer = -1;
  }
}
