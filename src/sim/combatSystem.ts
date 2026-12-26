import {
  ARMOR_ABSORB_RATIO,
  EXPLOSION_DAMAGE,
  EXPLOSION_RADIUS,
  FRAG_REWARD,
  RESPAWN_DELAY_S,
  VEHICLE_ARCHETYPES,
  VEHICLE_RESPAWN_S,
} from './constants';
import type { PhysicsWorld } from './physicsWorld';
import type { SimPlayer, SimVehicle } from './simEntities';
import type { DamageCause, SimEvent, Vec3 } from './types';
import type { WeaponDef } from './weapons';

export interface CombatOfficer {
  id: string;
  pos: Vec3;
  hp: number;
  dead: boolean;
}

export interface CombatPedestrian {
  id: string;
  pos: Vec3;
  hp: number;
  dead: boolean;
}

export interface CombatJewelryCase {
  id: string;
  storeId: string;
  caseIndex: number;
  pos: Vec3;
  smashed: boolean;
}

export interface CombatContext {
  physics: PhysicsWorld;
  players: Map<string, SimPlayer>;
  vehicles: Map<string, SimVehicle>;
  getOfficers: () => CombatOfficer[];
  getPedestrians?: () => CombatPedestrian[];
  getJewelryCases?: () => CombatJewelryCase[];
  getVehicleIdByCollider: (handle: number) => string | undefined;
  emit: (ev: SimEvent) => void;
  damageOfficer: (
    officerId: string,
    damage: number,
    attackerId: string | null,
    cause: DamageCause,
  ) => void;
  damagePedestrian?: (
    pedestrianId: string,
    damage: number,
    attackerId: string | null,
    cause: DamageCause,
  ) => void;
  smashJewelryCase?: (
    caseId: string,
    attackerId: string | null,
    cause: DamageCause,
  ) => void;
  onPlayerHit: (victimId: string, attackerId: string, cause: DamageCause) => void;
  onPlayerKilled: (victimId: string, attackerId: string | null, cause: DamageCause) => void;
  onVehicleExploded: (vehicleId: string, attackerId: string | null) => void;
  respawnPlayer: (p: SimPlayer) => void;
  respawnVehicle: (v: SimVehicle) => void;
  getPlayerRespawnPoint: () => { pos: Vec3; yaw: number };
  getVehicleRespawnPoint: () => { pos: Vec3; yaw: number };
}

export function weaponLabelForCause(cause: DamageCause): string {
  switch (cause) {
    case 'pistol':
      return 'Pistol';
    case 'smg':
      return 'SMG';
    case 'shotgun':
      return 'Shotgun';
    case 'explosion':
      return 'Explosion';
    case 'car':
      return 'Car';
    case 'police':
      return 'Police';
    default:
      return 'Unknown';
  }
}

function raySphere(origin: Vec3, dir: Vec3, center: Vec3, radius: number): number | null {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = -b - sq;
  const t2 = -b + sq;
  if (t1 > 0.05) return t1;
  if (t2 > 0.05) return t2;
  return null;
}

export class CombatSystem {
  private readonly ctx: CombatContext;
  private pendingExplosions: Array<{ vehicleId: string; attackerId: string | null }> = [];
  private ramCooldowns = new Map<string, number>();
  private clock = 0;

  constructor(ctx: CombatContext) {
    this.ctx = ctx;
  }

  processGunfire(shooter: SimPlayer, rays: Vec3[], weapon: WeaponDef): void {
    const origin: Vec3 = { x: shooter.pos.x, y: shooter.pos.y + 0.6, z: shooter.pos.z };
    const tracers: Vec3[] = [];
    let primaryTo: Vec3 | null = null;

    for (const dir of rays) {
      const hit = this.traceRay(shooter, origin, dir, weapon.range);
      tracers.push(hit.point);
      if (!primaryTo) primaryTo = hit.point;
      if (hit.playerId) {
        this.applyPlayerDamage(hit.playerId, weapon.damage, shooter.id, weapon.id);
      } else if (hit.officerId) {
        this.ctx.damageOfficer(hit.officerId, weapon.damage, shooter.id, weapon.id);
      } else if (hit.pedestrianId) {
        this.ctx.damagePedestrian?.(hit.pedestrianId, weapon.damage, shooter.id, weapon.id);
      } else if (hit.jewelryCaseId) {
        this.ctx.smashJewelryCase?.(hit.jewelryCaseId, shooter.id, weapon.id);
      } else if (hit.vehicleId) {
        this.applyVehicleDamage(hit.vehicleId, weapon.damage, shooter.id, weapon.id);
      }
    }

    this.ctx.emit({
      type: 'gunshot',
      shooterId: shooter.id,
      weapon: weapon.id,
      from: origin,
      to: primaryTo ?? origin,
      tracers,
    });
  }

  private traceRay(
    shooter: SimPlayer,
    origin: Vec3,
    dir: Vec3,
    maxDist: number,
  ): {
    point: Vec3;
    playerId?: string;
    officerId?: string;
    pedestrianId?: string;
    jewelryCaseId?: string;
    vehicleId?: string;
  } {
    const worldHit = this.ctx.physics.castRay(origin, dir, maxDist);
    let bestDist = worldHit.hit ? worldHit.toi : maxDist;
    let vehicleId: string | undefined;
    if (worldHit.hit && worldHit.colliderHandle !== null) {
      vehicleId = this.ctx.getVehicleIdByCollider(worldHit.colliderHandle);
    }
    let playerId: string | undefined;
    let officerId: string | undefined;
    let pedestrianId: string | undefined;
    let jewelryCaseId: string | undefined;

    for (const p of this.ctx.players.values()) {
      if (p.id === shooter.id || p.dead) continue;
      if (shooter.vehicleId !== null && p.vehicleId === shooter.vehicleId) continue;
      const t = raySphere(origin, dir, { x: p.pos.x, y: p.pos.y + 0.2, z: p.pos.z }, 0.7);
      if (t !== null && t < bestDist) {
        bestDist = t;
        playerId = p.id;
        officerId = undefined;
        pedestrianId = undefined;
        jewelryCaseId = undefined;
        vehicleId = undefined;
      }
    }

    for (const o of this.ctx.getOfficers()) {
      if (o.dead) continue;
      const t = raySphere(origin, dir, { x: o.pos.x, y: o.pos.y + 0.2, z: o.pos.z }, 0.7);
      if (t !== null && t < bestDist) {
        bestDist = t;
        officerId = o.id;
        playerId = undefined;
        pedestrianId = undefined;
        jewelryCaseId = undefined;
        vehicleId = undefined;
      }
    }

    for (const ped of this.ctx.getPedestrians?.() ?? []) {
      if (ped.dead) continue;
      const t = raySphere(origin, dir, { x: ped.pos.x, y: ped.pos.y + 0.2, z: ped.pos.z }, 0.7);
      if (t !== null && t < bestDist) {
        bestDist = t;
        pedestrianId = ped.id;
        playerId = undefined;
        officerId = undefined;
        jewelryCaseId = undefined;
        vehicleId = undefined;
      }
    }

    for (const c of this.ctx.getJewelryCases?.() ?? []) {
      if (c.smashed) continue;
      const t = raySphere(origin, dir, c.pos, 0.65);
      if (t !== null && t < bestDist) {
        bestDist = t;
        jewelryCaseId = c.id;
        playerId = undefined;
        officerId = undefined;
        pedestrianId = undefined;
        vehicleId = undefined;
      }
    }

    return {
      point: {
        x: origin.x + dir.x * bestDist,
        y: origin.y + dir.y * bestDist,
        z: origin.z + dir.z * bestDist,
      },
      playerId,
      officerId,
      pedestrianId,
      jewelryCaseId,
      vehicleId,
    };
  }

  applyVehicleDamage(
    vehicleId: string,
    damage: number,
    attackerId: string | null,
    _cause: DamageCause,
  ): void {
    const v = this.ctx.vehicles.get(vehicleId);
    if (!v || v.burned || v.hp <= 0) return;
    v.hp = Math.max(0, v.hp - damage);
    if (v.hp <= 0) {
      v.hp = 0;
      this.queueExplosion(vehicleId, attackerId);
    }
  }

  private queueExplosion(vehicleId: string, attackerId: string | null): void {
    if (this.pendingExplosions.some((e) => e.vehicleId === vehicleId)) return;
    this.pendingExplosions.push({ vehicleId, attackerId });
  }

  applyPlayerDamage(
    victimId: string,
    damage: number,
    attackerId: string | null,
    cause: DamageCause,
  ): void {
    const victim = this.ctx.players.get(victimId);
    if (!victim || victim.dead) return;

    let remaining = damage;
    if (victim.armor > 0) {
      const absorbed = Math.min(victim.armor, remaining * ARMOR_ABSORB_RATIO);
      victim.armor -= absorbed;
      remaining -= absorbed;
    }
    victim.hp = Math.max(0, victim.hp - remaining);
    victim.lastDamageAt = this.clock;
    const attacker = attackerId ? this.ctx.players.get(attackerId) : undefined;
    const isSelf = attackerId !== null && attackerId === victimId;

    if (attackerId && !isSelf) {
      this.ctx.onPlayerHit(victimId, attackerId, cause);
    }

    if (victim.hp > 0) return;

    victim.dead = true;
    victim.hp = 0;
    victim.armor = 0;
    victim.deaths += 1;
    victim.respawnTimer = RESPAWN_DELAY_S;

    if (victim.vehicleId !== null && victim.seatIndex !== null) {
      const veh = this.ctx.vehicles.get(victim.vehicleId);
      if (veh && veh.seats[victim.seatIndex] === victim.id) {
        veh.seats[victim.seatIndex] = null;
      }
    }
    victim.vehicleId = null;
    victim.seatIndex = null;

    if (attacker && !isSelf) {
      attacker.frags += 1;
      attacker.cash += FRAG_REWARD;
    }

    const weaponLabel = weaponLabelForCause(cause);
    if (attacker && !isSelf) {
      this.ctx.emit({
        type: 'killfeed',
        killerId: attacker.id,
        killerName: attacker.name,
        victimId: victim.id,
        victimName: victim.name,
        weaponLabel,
      });
    } else {
      const policeKill =
        !isSelf &&
        attackerId === null &&
        (cause === 'pistol' || cause === 'smg' || cause === 'shotgun' || cause === 'car' || cause === 'police');
      this.ctx.emit({
        type: 'killfeed',
        killerId: null,
        killerName: policeKill ? 'Police' : '',
        victimId: victim.id,
        victimName: victim.name,
        weaponLabel,
      });
    }

    this.ctx.onPlayerKilled(victimId, attackerId, cause);
  }

  processExplosions(): void {
    let guard = 0;
    while (this.pendingExplosions.length > 0 && guard++ < 100) {
      const { vehicleId, attackerId } = this.pendingExplosions.shift()!;
      const v = this.ctx.vehicles.get(vehicleId);
      if (!v || v.burned) continue;

      v.burned = true;
      v.hp = 0;
      v.respawnTimer = VEHICLE_RESPAWN_S;
      const tf = this.ctx.physics.getVehicleTransform(vehicleId);
      const center: Vec3 = { ...tf.pos };

      const occupantIds = v.seats.filter((s): s is string => s !== null);
      v.seats = [null, null];
      for (const oid of occupantIds) {
        const p = this.ctx.players.get(oid);
        if (p) {
          p.vehicleId = null;
          p.seatIndex = null;
        }
      }

      this.ctx.emit({
        type: 'explosion',
        vehicleId,
        pos: center,
        radius: EXPLOSION_RADIUS,
      });

      for (const other of Array.from(this.ctx.vehicles.values())) {
        if (other.id === vehicleId || other.burned) continue;
        const otf = this.ctx.physics.getVehicleTransform(other.id);
        const dist = Math.hypot(otf.pos.x - center.x, otf.pos.y - center.y, otf.pos.z - center.z);
        if (dist >= EXPLOSION_RADIUS) continue;
        const falloff = Math.max(0, 1 - dist / EXPLOSION_RADIUS);
        const dmg = EXPLOSION_DAMAGE * falloff;
        if (dmg > 0) this.applyVehicleDamage(other.id, dmg, attackerId, 'explosion');
        const nx = dist > 0.01 ? (otf.pos.x - center.x) / dist : 1;
        const nz = dist > 0.01 ? (otf.pos.z - center.z) / dist : 0;
        this.ctx.physics.applyVehicleImpulse(other.id, {
          x: nx * 9 * falloff,
          y: 2.5 * falloff,
          z: nz * 9 * falloff,
        });
      }

      for (const p of Array.from(this.ctx.players.values())) {
        if (p.dead) continue;
        const dist = Math.hypot(p.pos.x - center.x, p.pos.y - center.y, p.pos.z - center.z);
        if (dist >= EXPLOSION_RADIUS) continue;
        const dmg = EXPLOSION_DAMAGE * Math.max(0, 1 - dist / EXPLOSION_RADIUS);
        if (dmg > 0) this.applyPlayerDamage(p.id, dmg, attackerId, 'explosion');
      }

      for (const o of Array.from(this.ctx.getOfficers())) {
        if (o.dead) continue;
        const dist = Math.hypot(o.pos.x - center.x, o.pos.y - center.y, o.pos.z - center.z);
        if (dist >= EXPLOSION_RADIUS) continue;
        const dmg = EXPLOSION_DAMAGE * Math.max(0, 1 - dist / EXPLOSION_RADIUS);
        if (dmg > 0) this.ctx.damageOfficer(o.id, dmg, attackerId, 'explosion');
      }

      for (const ped of Array.from(this.ctx.getPedestrians?.() ?? [])) {
        if (ped.dead) continue;
        const dist = Math.hypot(ped.pos.x - center.x, ped.pos.y - center.y, ped.pos.z - center.z);
        if (dist >= EXPLOSION_RADIUS) continue;
        const dmg = EXPLOSION_DAMAGE * Math.max(0, 1 - dist / EXPLOSION_RADIUS);
        if (dmg > 0) this.ctx.damagePedestrian?.(ped.id, dmg, attackerId, 'explosion');
      }

      this.ctx.onVehicleExploded(vehicleId, attackerId);
    }
  }

  tick(dt: number): void {
    this.clock += dt;

    for (const v of Array.from(this.ctx.vehicles.values())) {
      if (v.burned || v.speed <= 8) continue;
      const tf = this.ctx.physics.getVehicleTransform(v.id);
      for (const p of Array.from(this.ctx.players.values())) {
        if (p.dead || p.vehicleId !== null) continue;
        const dist = Math.hypot(p.pos.x - tf.pos.x, p.pos.z - tf.pos.z);
        if (dist > 2.7 || Math.abs(p.pos.y - tf.pos.y) > 2.2) continue;
        const key = `${v.id}:${p.id}`;
        const readyAt = this.ramCooldowns.get(key) ?? 0;
        if (this.clock < readyAt) continue;
        this.ramCooldowns.set(key, this.clock + 0.6);
        const dmg = Math.round((v.speed - 6) * 4.5);
        if (dmg > 0) this.applyPlayerDamage(p.id, dmg, v.seats[0] ?? null, 'car');
      }
      for (const o of Array.from(this.ctx.getOfficers())) {
        if (o.dead) continue;
        const dist = Math.hypot(o.pos.x - tf.pos.x, o.pos.z - tf.pos.z);
        if (dist > 2.7 || Math.abs(o.pos.y - tf.pos.y) > 2.2) continue;
        const key = `${v.id}:${o.id}`;
        const readyAt = this.ramCooldowns.get(key) ?? 0;
        if (this.clock < readyAt) continue;
        this.ramCooldowns.set(key, this.clock + 0.6);
        const dmg = Math.round((v.speed - 6) * 4.5);
        if (dmg > 0) this.ctx.damageOfficer(o.id, dmg, v.seats[0] ?? null, 'car');
      }
    }

    for (const p of this.ctx.players.values()) {
      if (!p.dead) continue;
      p.respawnTimer -= dt;
      if (p.respawnTimer > 0) continue;
      const spawn = this.ctx.getPlayerRespawnPoint();
      p.dead = false;
      p.hp = 100;
      p.armor = 0;
      p.respawnTimer = 0;
      p.pos = { ...spawn.pos };
      p.yaw = spawn.yaw;
      p.velY = 0;
      p.grounded = true;
      p.vehicleId = null;
      p.seatIndex = null;
      this.ctx.respawnPlayer(p);
    }

    for (const v of this.ctx.vehicles.values()) {
      if (!v.burned) continue;
      v.respawnTimer -= dt;
      if (v.respawnTimer > 0) continue;
      const spawn = this.ctx.getVehicleRespawnPoint();
      v.burned = false;
      v.hp = VEHICLE_ARCHETYPES[v.archetype].maxHp;
      v.respawnTimer = 0;
      v.speed = 0;
      v.drifting = false;
      this.ctx.physics.setVehiclePosition(v.id, spawn.pos);
      const cy = Math.cos(spawn.yaw * 0.5);
      const sy = Math.sin(spawn.yaw * 0.5);
      this.ctx.physics.setVehicleRotation(v.id, { x: 0, y: sy, z: 0, w: cy });
      this.ctx.respawnVehicle(v);
    }
  }
}
