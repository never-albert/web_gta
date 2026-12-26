import {
  DAY_LENGTH_S,
  DT,
  ENTER_VEHICLE_RADIUS,
  EVASION_REWARD,
  HEALTH_REGEN_DELAY_S,
  HEALTH_REGEN_PER_S,
  PEDESTRIAN_ALERT_RADIUS,
  PLAYER_SPEEDS,
  STARTING_CASH,
  START_TIME_OF_DAY,
  VEHICLE_ARCHETYPES,
  WORLD_HALF_EXTENT,
} from './constants';
import { CombatSystem, weaponLabelForCause, type CombatContext } from './combatSystem';
import { EconomySystem, type ShopPurchaseResult } from './economySystem';
import { GarageSystem } from './garageSystem';
import { JewelrySystem } from './jewelrySystem';
import { MissionSystem } from './missionSystem';
import { PedestrianSystem } from './pedestrianSystem';
import { PhysicsWorld } from './physicsWorld';
import { createPickupSpawns, PickupSystem } from './pickupSystem';
import { PoliceAI } from './policeAI';
import { PropSystem } from './propSystem';
import { StoreSystem } from './storeSystem';
import { applyArcadeVehicleControl } from './vehiclePhysics';
import { WantedSystem } from './wantedSystem';
import {
  clampWeaponSlot,
  createWeaponInventory,
  startReload,
  tickWeaponInventory,
  tryFireWeapon,
  type PlayerWeaponInventory,
} from './weapons';
import {
  InputButton,
  type PlayerInput,
  type PlayerState,
  type Quat,
  type SimEvent,
  type Vec3,
  type VehicleArchetypeId,
  type VehicleState,
  type WorldSnapshot,
} from './types';
import type { SimPlayer, SimVehicle } from './simEntities';
import { generateCity, type CityData } from '../world/cityGenerator';
import { createPrng } from '../world/prng';

const PLAYER_COLORS = [
  0x2563eb,
  0x16a34a,
  0xdc2626,
  0x9333ea,
  0xea580c,
  0x0891b2,
  0xdb2777,
  0x4f46e5,
];

interface InternalPlayer extends SimPlayer {
  color: number;
  input: PlayerInput;
  prevInteract: boolean;
  inventory: PlayerWeaponInventory;
  weaponSlot: number;
}

interface InternalVehicle extends SimVehicle {
  policeTheftRecorded: boolean;
}

function emptyInput(): PlayerInput {
  return { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 };
}

function rotateHorizontal(v: Vec3, q: Quat): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export class HostSimulation {
  private readonly city: CityData;
  private readonly physics: PhysicsWorld;
  private readonly players = new Map<string, InternalPlayer>();
  private readonly vehicles = new Map<string, InternalVehicle>();
  private readonly wanted = new WantedSystem();
  private readonly economy = new EconomySystem();
  private readonly pickups: PickupSystem;
  private readonly missions: MissionSystem;
  private readonly combat: CombatSystem;
  private readonly policeAI: PoliceAI;
  private readonly props: PropSystem;
  private readonly stores: StoreSystem;
  private readonly jewelry: JewelrySystem;
  private readonly garages: GarageSystem;
  private readonly pedestrians: PedestrianSystem;
  private readonly combatRng: () => number;
  private readonly respawnRng: () => number;
  private events: SimEvent[] = [];
  private timeOfDay = START_TIME_OF_DAY;
  private tickCount = 0;
  private nextColorIndex = 0;
  private nextVehicleSeq = 0;
  private vehicleRespawnCursor = 0;

  private constructor(city: CityData, physics: PhysicsWorld) {
    this.city = city;
    this.physics = physics;
    this.combatRng = createPrng((city.seed ^ 0x51f15e) >>> 0);
    this.respawnRng = createPrng((city.seed ^ 0x9e3779b9) >>> 0);
    this.pickups = new PickupSystem(
      createPickupSpawns(city, (x, y, z, r) => physics.isPointClearOfObstacles(x, y, z, r)),
    );
    this.missions = new MissionSystem(city);
    this.props = new PropSystem(city);
    this.stores = new StoreSystem(city);
    this.jewelry = new JewelrySystem(city);
    this.garages = new GarageSystem(city);
    this.pedestrians = new PedestrianSystem(city, physics, (ped, attackerId, cause) => {
      if (!attackerId) return;
      const attacker = this.players.get(attackerId);
      if (!attacker) return;
      if (!attacker.dead) this.wanted.recordCrime(attackerId, 'pedestrian_kill');
      this.events.push({
        type: 'killfeed',
        killerId: attacker.id,
        killerName: attacker.name,
        victimId: null,
        victimName: 'Pedestrian',
        weaponLabel: weaponLabelForCause(cause),
      });
      void ped;
    });
    this.combat = new CombatSystem(this.createCombatContext());
    this.policeAI = new PoliceAI({
      city,
      physics,
      players: this.players,
      vehicles: this.vehicles,
      wanted: this.wanted,
      combat: this.combat,
      emit: (ev) => {
        this.events.push(ev);
      },
      spawnPoliceCruiser: (pos, yaw) => this.spawnVehicle('police', pos, yaw, true),
      removeVehicle: (id) => this.removeVehicle(id),
      isPointClear: (x, y, z, r) => this.physics.isPointClearOfObstacles(x, y, z, r),
    });
    this.spawnInitialVehicles();
  }

  static async create(citySeed: number): Promise<HostSimulation> {
    const city = generateCity(citySeed);
    const physics = await PhysicsWorld.create(city);
    return new HostSimulation(city, physics);
  }

  private createCombatContext(): CombatContext {
    return {
      physics: this.physics,
      players: this.players,
      vehicles: this.vehicles,
      getOfficers: () => this.policeAI.getOfficers(),
      getPedestrians: () => this.pedestrians.getCombatPedestrians(),
      getJewelryCases: () => this.jewelry.getCombatCases(),
      getVehicleIdByCollider: (handle) => this.physics.getVehicleIdByCollider(handle),
      emit: (ev) => {
        this.events.push(ev);
      },
      damageOfficer: (officerId, damage, attackerId, cause) =>
        this.policeAI.damageOfficer(officerId, damage, attackerId, cause),
      damagePedestrian: (pedestrianId, damage, attackerId, cause) =>
        this.pedestrians.damagePedestrian(pedestrianId, damage, attackerId, cause),
      smashJewelryCase: (caseId, attackerId, cause) => {
        this.jewelry.smashCase(caseId, attackerId, cause, this.players, (ev) => {
          this.events.push(ev);
          const p = this.players.get(ev.playerId);
          if (p && !p.dead) this.wanted.recordCrime(ev.playerId, 'jewelry_heist');
        });
      },
      onPlayerHit: (_victimId, attackerId, _cause) => {
        const attacker = this.players.get(attackerId);
        if (attacker && !attacker.dead) this.wanted.recordCrime(attackerId, 'assault');
      },
      onPlayerKilled: (victimId, attackerId, _cause) => {
        this.wanted.resetWanted(victimId);
        if (attackerId && attackerId !== victimId) {
          const attacker = this.players.get(attackerId);
          if (attacker && !attacker.dead) this.wanted.recordCrime(attackerId, 'murder');
        }
      },
      onVehicleExploded: (vehicleId) => {
        const v = this.vehicles.get(vehicleId);
        if (v && v.archetype === 'police') {
          this.policeAI.onVehicleExploded(vehicleId);
          this.removeVehicle(vehicleId);
        }
      },
      respawnPlayer: (p) => {
        const ip = p as InternalPlayer;
        ip.armor = 0;
        ip.inventory = createWeaponInventory();
        ip.weaponSlot = clampWeaponSlot(ip.input.weaponSlot);
        ip.prevInteract = (ip.input.buttons & InputButton.INTERACT) !== 0;
      },
      respawnVehicle: (v) => {
        v.speed = 0;
        v.drifting = false;
        const iv = v as InternalVehicle;
        iv.policeTheftRecorded = false;
        iv.color = undefined;
      },
      getPlayerRespawnPoint: () => this.findPlayerRespawnPoint(),
      getVehicleRespawnPoint: () => this.findVehicleRespawnPoint(),
    };
  }

  private spawnInitialVehicles(): void {
    this.city.vehicleSpawns.forEach((sp) => {
      this.spawnVehicle(sp.archetype, { x: sp.x, y: sp.y, z: sp.z }, sp.yaw);
    });
  }

  private spawnVehicle(
    archetype: VehicleArchetypeId,
    pos: Vec3,
    yaw: number,
    aiControlled = false,
  ): string {
    const seq = ++this.nextVehicleSeq;
    const id = `veh_${seq}`;
    this.physics.addVehicle(id, archetype, pos, yaw);
    const vehicle: InternalVehicle = {
      id,
      archetype,
      hp: VEHICLE_ARCHETYPES[archetype].maxHp,
      burned: false,
      respawnTimer: 0,
      seats: [null, null],
      speed: 0,
      drifting: false,
      spawnedSeq: seq,
      aiControlled,
      policeTheftRecorded: false,
    };
    this.vehicles.set(id, vehicle);
    return id;
  }

  private removeVehicle(id: string): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    for (let i = 0; i < 2; i++) {
      const occ = v.seats[i];
      if (!occ) continue;
      const p = this.players.get(occ);
      if (p && p.vehicleId === id) {
        p.vehicleId = null;
        p.seatIndex = null;
      }
    }
    this.physics.removeVehicle(id);
    this.vehicles.delete(id);
    this.policeAI?.onVehicleRemoved(id);
  }

  getCity(): CityData {
    return this.city;
  }

  isPointClearOfBuildings(x: number, y: number, z: number, radius: number): boolean {
    return this.physics.isPointClearOfBuildings(x, y, z, radius);
  }

  isPointClearOfObstacles(x: number, y: number, z: number, radius: number): boolean {
    return this.physics.isPointClearOfObstacles(x, y, z, radius);
  }

  addPlayer(id: string, name: string): PlayerState {
    const existing = this.players.get(id);
    if (existing) return this.toPlayerState(existing);

    const spawn = this.findPlayerJoinSpawn();
    const color = PLAYER_COLORS[this.nextColorIndex % PLAYER_COLORS.length];
    this.nextColorIndex++;

    const player: InternalPlayer = {
      id,
      name: name.slice(0, 20) || 'Player',
      pos: { x: spawn.x, y: spawn.y, z: spawn.z },
      yaw: spawn.yaw,
      hp: 100,
      speed: 0,
      dead: false,
      respawnTimer: 0,
      vehicleId: null,
      seatIndex: null,
      cash: STARTING_CASH,
      frags: 0,
      deaths: 0,
      armor: 0,
      velY: 0,
      grounded: true,
      color,
      input: emptyInput(),
      prevInteract: false,
      inventory: createWeaponInventory(),
      weaponSlot: 0,
    };
    this.players.set(id, player);
    this.missions.ensurePlayer(id, player.pos);
    return this.toPlayerState(player);
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (p.vehicleId !== null && p.seatIndex !== null) {
      const veh = this.vehicles.get(p.vehicleId);
      if (veh && veh.seats[p.seatIndex] === id) {
        veh.seats[p.seatIndex] = null;
      }
    }
    this.wanted.resetWanted(id);
    this.missions.removePlayer(id);
    this.players.delete(id);
  }

  setPlayerInput(id: string, input: PlayerInput): void {
    const p = this.players.get(id);
    if (!p) return;
    p.input = input;
  }

  teleportPlayerForTest(id: string, pos: Vec3): void {
    const p = this.players.get(id);
    if (p) p.pos = { ...pos };
  }

  teleportVehicleForTest(id: string, pos: Vec3, yaw?: number): void {
    this.physics.setVehiclePosition(id, pos);
    if (yaw !== undefined) {
      this.physics.setVehicleRotation(id, {
        x: 0,
        y: Math.sin(yaw * 0.5),
        z: 0,
        w: Math.cos(yaw * 0.5),
      });
    }
  }

  damagePlayerForTest(
    victimId: string,
    damage: number,
    attackerId: string | null,
    cause: 'pistol' | 'smg' | 'shotgun' | 'explosion' | 'car' | 'police',
  ): void {
    this.combat.applyPlayerDamage(victimId, damage, attackerId, cause);
  }

  damageVehicleForTest(
    vehicleId: string,
    damage: number,
    attackerId: string | null,
    cause: 'pistol' | 'smg' | 'shotgun' | 'explosion' | 'car' | 'police',
  ): void {
    this.combat.applyVehicleDamage(vehicleId, damage, attackerId, cause);
  }

  addCashForTest(playerId: string, amount: number): void {
    const p = this.players.get(playerId);
    if (p) p.cash += amount;
  }

  setWantedForTest(playerId: string, stars: number): void {
    this.wanted.setStars(playerId, stars);
  }

  isVehicleAiControlledForTest(vehicleId: string): boolean {
    return this.policeAI.isAiControlled(vehicleId);
  }

  requestVehicleSpawn(playerId: string, archetype: VehicleArchetypeId): ShopPurchaseResult {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'invalid' };
    return this.economy.requestVehicleSpawn(p, archetype, {
      physics: this.physics,
      vehicles: this.vehicles,
      players: this.players,
      nowSec: this.tickCount * DT,
      spawnVehicle: (arch, pos, yaw) => this.spawnVehicle(arch, pos, yaw),
      removeVehicle: (id) => this.removeVehicle(id),
    });
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  tick(dt: number = DT): void {
    this.tickCount++;
    const eventStart = this.events.length;
    this.combat.processExplosions();
    const sortedIds = Array.from(this.players.keys()).sort();

    for (const id of sortedIds) {
      const p = this.players.get(id)!;
      const interactDown = (p.input.buttons & InputButton.INTERACT) !== 0;
      const interactPressed = interactDown && !p.prevInteract;
      p.prevInteract = interactDown;
      if (p.dead || !interactPressed) continue;
      if (p.vehicleId !== null) {
        if (this.garages.isPlayerInGarageZone(p, this.vehicles, this.physics)) continue;
        this.tryExitVehicle(p);
      } else if (
        !this.stores.isPlayerInStoreZone(p) &&
        !this.jewelry.isPlayerInJewelryZone(p)
      ) {
        this.tryEnterNearestVehicle(p);
      }
    }

    for (const id of sortedIds) {
      const p = this.players.get(id)!;
      if (!p.dead && p.vehicleId === null) {
        this.stepOnFootPlayer(p, dt);
      }
    }

    for (const id of sortedIds) {
      const p = this.players.get(id)!;
      if (p.dead) continue;
      const slot = clampWeaponSlot(p.input.weaponSlot);
      if (slot !== p.weaponSlot) {
        p.weaponSlot = slot;
        if (p.inventory.ammo[slot] === 0 && p.inventory.reloadTimer <= 0) {
          startReload(p.inventory, slot);
        }
      }
      tickWeaponInventory(p.inventory, dt);
      if ((p.input.buttons & InputButton.FIRE) !== 0) {
        const res = tryFireWeapon(
          p.inventory,
          p.weaponSlot,
          p.input.yaw,
          p.input.pitch,
          p.vehicleId !== null,
          this.combatRng,
        );
        if (res.fired) this.combat.processGunfire(p, res.rays, res.weapon);
      }
    }

    this.policeAI.prePhysics(dt);

    for (const veh of this.vehicles.values()) {
      if (veh.burned) {
        veh.speed = 0;
        veh.drifting = false;
        continue;
      }
      let driveInput = { throttle: 0, steer: 0, handbrake: false };
      if (veh.aiControlled) {
        driveInput = this.policeAI.getAiInput(veh.id) ?? {
          throttle: 0,
          steer: 0,
          handbrake: true,
        };
      } else {
        const driverId = veh.seats[0];
        const driver = driverId ? this.players.get(driverId) : undefined;
        if (driver && !driver.dead) {
          driveInput = {
            throttle: driver.input.moveZ,
            steer: driver.input.moveX,
            handbrake: (driver.input.buttons & InputButton.HANDBRAKE) !== 0,
          };
        }
      }
      const res = applyArcadeVehicleControl(this.physics, veh.id, veh.archetype, driveInput, dt);
      veh.speed = res.speed;
      veh.drifting = res.drifting;
    }

    this.physics.step(dt);

    for (const veh of this.vehicles.values()) {
      const tf = this.physics.getVehicleTransform(veh.id);
      veh.seats.forEach((occupantId, seatIdx) => {
        if (!occupantId) return;
        const p = this.players.get(occupantId);
        if (!p) {
          veh.seats[seatIdx] = null;
          return;
        }
        p.pos = { x: tf.pos.x, y: tf.pos.y + 0.5, z: tf.pos.z };
        p.speed = veh.speed;
      });
    }

    this.props.tick(this.vehicles, this.physics, (ev) => {
      this.events.push(ev);
    });
    this.pedestrians.tick(dt, this.vehicles, this.physics);
    this.policeAI.postPhysics(dt);
    this.combat.tick(dt);
    this.combat.processExplosions();

    const playerPositions = new Map<string, Vec3>();
    for (const p of this.players.values()) playerPositions.set(p.id, p.pos);
    const policePositions: Vec3[] = [];
    for (const v of this.vehicles.values()) {
      if (v.archetype === 'police' && v.aiControlled && !v.burned) {
        policePositions.push(this.physics.getVehicleTransform(v.id).pos);
      }
    }
    for (const o of this.policeAI.getOfficers()) {
      if (!o.dead) policePositions.push(o.pos);
    }
    const { evadedPlayerIds } = this.wanted.tick(dt, playerPositions, policePositions);
    for (const id of evadedPlayerIds) {
      const p = this.players.get(id);
      if (!p) continue;
      p.cash += EVASION_REWARD;
      this.events.push({
        type: 'wanted_evaded',
        playerId: p.id,
        playerName: p.name,
        reward: EVASION_REWARD,
      });
    }

    this.pickups.tick(dt, this.players, (ev) => {
      this.events.push(ev);
    });
    this.missions.tick(dt, this.players, (ev) => {
      this.events.push(ev);
    });
    this.stores.tick(dt, this.players, (ev) => {
      this.events.push(ev);
      const p = this.players.get(ev.playerId);
      if (p && !p.dead) this.wanted.recordCrime(ev.playerId, 'store_robbery');
    });
    this.jewelry.tick(dt, this.players, (ev) => {
      this.events.push(ev);
      const p = this.players.get(ev.playerId);
      if (p && !p.dead) this.wanted.recordCrime(ev.playerId, 'jewelry_heist');
    });
    this.garages.tick(
      dt,
      this.players,
      this.vehicles,
      this.physics,
      (playerId) => this.wanted.getStars(playerId),
      (ev) => {
        this.events.push(ev);
        if (ev.clearedWanted) this.wanted.resetWanted(ev.playerId);
      },
    );

    const nowSec = this.tickCount * DT;
    for (const p of this.players.values()) {
      if (p.dead || p.hp >= 100) continue;
      if (nowSec - (p.lastDamageAt ?? -999) > HEALTH_REGEN_DELAY_S) {
        p.hp = Math.min(100, p.hp + HEALTH_REGEN_PER_S * dt);
      }
    }

    for (let i = eventStart; i < this.events.length; i++) {
      const ev = this.events[i];
      if (ev.type === 'gunshot') {
        this.pedestrians.alert(ev.from, PEDESTRIAN_ALERT_RADIUS);
      } else if (ev.type === 'explosion') {
        this.pedestrians.alert(ev.pos, 40);
      }
    }

    this.timeOfDay = (this.timeOfDay + dt / DAY_LENGTH_S) % 1;
  }

  private tryEnterNearestVehicle(p: InternalPlayer): void {
    let bestVeh: InternalVehicle | null = null;
    let bestDist = ENTER_VEHICLE_RADIUS;

    for (const veh of this.vehicles.values()) {
      if (veh.burned) continue;
      if (veh.seats[0] !== null && veh.seats[1] !== null) continue;
      const tf = this.physics.getVehicleTransform(veh.id);
      const dist = Math.hypot(tf.pos.x - p.pos.x, tf.pos.z - p.pos.z);
      if (dist <= bestDist) {
        bestDist = dist;
        bestVeh = veh;
      }
    }

    if (!bestVeh) return;
    if (bestVeh.archetype === 'police' && !bestVeh.policeTheftRecorded) {
      bestVeh.policeTheftRecorded = true;
      this.policeAI.onVehicleStolen(bestVeh.id, p.id);
    }
    const seatIndex = bestVeh.seats[0] === null ? 0 : 1;
    bestVeh.seats[seatIndex] = p.id;
    p.vehicleId = bestVeh.id;
    p.seatIndex = seatIndex;
    p.velY = 0;
  }

  private tryExitVehicle(p: InternalPlayer): void {
    if (!p.vehicleId || p.seatIndex === null) return;
    const veh = this.vehicles.get(p.vehicleId);
    const tf = this.physics.getVehicleTransform(p.vehicleId);
    if (veh && veh.seats[p.seatIndex] === p.id) {
      veh.seats[p.seatIndex] = null;
    }
    p.vehicleId = null;
    p.seatIndex = null;

    const candidateLocalOffsets: Vec3[] = [
      { x: -2.2, y: 0, z: 0 },
      { x: 2.2, y: 0, z: 0 },
      { x: 0, y: 0, z: -3.2 },
      { x: 0, y: 0, z: 3.2 },
      { x: 0, y: 1.8, z: 0 },
    ];

    for (const localOff of candidateLocalOffsets) {
      const worldOff = rotateHorizontal(localOff, tf.rot);
      const cx = tf.pos.x + worldOff.x;
      const cy = Math.max(1.0, tf.pos.y + worldOff.y);
      const cz = tf.pos.z + worldOff.z;
      if (this.physics.isPointClearOfObstacles(cx, cy, cz, PLAYER_SPEEDS.capsuleRadius)) {
        p.pos = { x: cx, y: cy, z: cz };
        return;
      }
    }

    p.pos = { x: tf.pos.x, y: tf.pos.y + 2.2, z: tf.pos.z };
  }

  private stepOnFootPlayer(p: InternalPlayer, dt: number): void {
    p.yaw = p.input.yaw;

    const forwardX = -Math.sin(p.yaw);
    const forwardZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);

    let dirX = forwardX * p.input.moveZ + rightX * p.input.moveX;
    let dirZ = forwardZ * p.input.moveZ + rightZ * p.input.moveX;
    const mag = Math.hypot(dirX, dirZ);
    if (mag > 1) {
      dirX /= mag;
      dirZ /= mag;
    }

    const sprinting = (p.input.buttons & InputButton.SPRINT) !== 0;
    const moveSpeed = sprinting ? PLAYER_SPEEDS.sprint : PLAYER_SPEEDS.walk;
    const vx = dirX * moveSpeed;
    const vz = dirZ * moveSpeed;
    p.speed = Math.hypot(vx, vz);

    const r = PLAYER_SPEEDS.capsuleRadius;
    const nextX = p.pos.x + vx * dt;
    if (this.physics.isPointClearOfObstacles(nextX, p.pos.y, p.pos.z, r)) {
      p.pos.x = nextX;
    }
    const nextZ = p.pos.z + vz * dt;
    if (this.physics.isPointClearOfObstacles(p.pos.x, p.pos.y, nextZ, r)) {
      p.pos.z = nextZ;
    }

    const maxCoord = WORLD_HALF_EXTENT - r;
    p.pos.x = Math.max(-maxCoord, Math.min(maxCoord, p.pos.x));
    p.pos.z = Math.max(-maxCoord, Math.min(maxCoord, p.pos.z));

    if ((p.input.buttons & InputButton.JUMP) !== 0 && p.grounded) {
      p.velY = PLAYER_SPEEDS.jumpImpulse;
      p.grounded = false;
    }
    p.velY -= 20 * dt;
    p.pos.y += p.velY * dt;
    if (p.pos.y <= 1.0) {
      p.pos.y = 1.0;
      p.velY = 0;
      p.grounded = true;
    }
  }

  private findPlayerJoinSpawn(): { x: number; y: number; z: number; yaw: number } {
    const spawns = this.city.playerSpawns;
    const start = this.players.size % spawns.length;
    for (let i = 0; i < spawns.length; i++) {
      const sp = spawns[(start + i) % spawns.length];
      if (!this.physics.isPointClearOfObstacles(sp.x, sp.y, sp.z, PLAYER_SPEEDS.capsuleRadius)) {
        continue;
      }
      let occupied = false;
      for (const p of this.players.values()) {
        if (Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) < 2.5) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      for (const v of this.vehicles.values()) {
        const tf = this.physics.getVehicleTransform(v.id);
        if (Math.hypot(tf.pos.x - sp.x, tf.pos.z - sp.z) < 2.6) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      return sp;
    }
    return spawns[start];
  }

  private findPlayerRespawnPoint(): { pos: Vec3; yaw: number } {
    const spawns = this.city.playerSpawns;
    for (let attempt = 0; attempt < 8; attempt++) {
      const sp = spawns[Math.floor(this.respawnRng() * spawns.length) % spawns.length];
      if (!this.physics.isPointClearOfObstacles(sp.x, 1.0, sp.z, PLAYER_SPEEDS.capsuleRadius)) {
        continue;
      }
      let blocked = false;
      for (const v of this.vehicles.values()) {
        const tf = this.physics.getVehicleTransform(v.id);
        if (Math.hypot(tf.pos.x - sp.x, tf.pos.z - sp.z) < 2.6) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      return { pos: { x: sp.x, y: 1.0, z: sp.z }, yaw: sp.yaw };
    }
    for (const sp of spawns) {
      if (!this.physics.isPointClearOfObstacles(sp.x, 1.0, sp.z, PLAYER_SPEEDS.capsuleRadius)) {
        continue;
      }
      let blocked = false;
      for (const v of this.vehicles.values()) {
        const tf = this.physics.getVehicleTransform(v.id);
        if (Math.hypot(tf.pos.x - sp.x, tf.pos.z - sp.z) < 2.6) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { pos: { x: sp.x, y: 1.0, z: sp.z }, yaw: sp.yaw };
    }
    const fallback = spawns[0];
    return { pos: { x: fallback.x, y: 1.0, z: fallback.z }, yaw: fallback.yaw };
  }

  private findVehicleRespawnPoint(): { pos: Vec3; yaw: number } {
    const spawns = this.city.vehicleSpawns;
    for (let i = 0; i < spawns.length; i++) {
      const idx = (this.vehicleRespawnCursor + i) % spawns.length;
      const sp = spawns[idx];
      if (!this.physics.isPointClearOfObstacles(sp.x, 1.0, sp.z, 2.0)) continue;
      let blocked = false;
      for (const v of this.vehicles.values()) {
        const tf = this.physics.getVehicleTransform(v.id);
        if (Math.hypot(tf.pos.x - sp.x, tf.pos.z - sp.z) < 5) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      this.vehicleRespawnCursor = (idx + 1) % spawns.length;
      return { pos: { x: sp.x, y: sp.y, z: sp.z }, yaw: sp.yaw };
    }
    const node = this.city.roadNodes[this.vehicleRespawnCursor % this.city.roadNodes.length];
    this.vehicleRespawnCursor++;
    return { pos: { x: node.x, y: 0.9, z: node.z }, yaw: 0 };
  }

  private toPlayerState(p: InternalPlayer): PlayerState {
    return {
      id: p.id,
      name: p.name,
      pos: { ...p.pos },
      yaw: p.yaw,
      hp: p.hp,
      vehicleId: p.vehicleId,
      seatIndex: p.seatIndex,
      speed: p.speed,
      color: p.color,
      weaponSlot: p.weaponSlot,
      ammo: p.inventory.ammo[p.weaponSlot],
      reloading: p.inventory.reloadTimer > 0,
      dead: p.dead,
      respawnTimer: p.respawnTimer,
      cash: p.cash,
      frags: p.frags,
      deaths: p.deaths,
      wantedStars: this.wanted.getStars(p.id),
      armor: p.armor,
    };
  }

  getSnapshot(serverTimeMs: number = Date.now()): WorldSnapshot {
    const players: PlayerState[] = [];
    for (const p of this.players.values()) {
      players.push(this.toPlayerState(p));
    }

    const vehicles: VehicleState[] = [];
    for (const v of this.vehicles.values()) {
      const tf = this.physics.getVehicleTransform(v.id);
      vehicles.push({
        id: v.id,
        archetype: v.archetype,
        pos: tf.pos,
        rot: tf.rot,
        speed: v.speed,
        hp: v.hp,
        seats: [v.seats[0], v.seats[1]],
        burned: v.burned,
        respawnTimer: v.respawnTimer,
        drifting: v.drifting,
        color: v.color,
      });
    }

    const policeOfficers = this.policeAI.getOfficers().map((o) => ({
      ...o,
      pos: { ...o.pos },
    }));

    const pickups = this.pickups.getPickups().map((p) => ({
      ...p,
      pos: { ...p.pos },
    }));

    const missions = this.missions.getMissions().map((m) => ({
      ...m,
      checkpoints: m.checkpoints.map((c) => ({ ...c })),
    }));

    return {
      tick: this.tickCount,
      serverTimeMs,
      players,
      vehicles,
      policeOfficers,
      pickups,
      missions,
      timeOfDay: this.timeOfDay,
      knockedProps: this.props.getKnockedIds(),
      pedestrians: this.pedestrians.getPedestrians(),
      stores: this.stores.getStores(),
      jewelryStores: this.jewelry.getJewelryStores(),
      garages: this.garages.getGarages(),
    };
  }
}
