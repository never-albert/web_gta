import {
  DT,
  ENTER_VEHICLE_RADIUS,
  PLAYER_SPEEDS,
  VEHICLE_ARCHETYPES,
  WORLD_HALF_EXTENT,
} from './constants';
import { PhysicsWorld } from './physicsWorld';
import { applyArcadeVehicleControl } from './vehiclePhysics';
import {
  InputButton,
  type PlayerInput,
  type PlayerState,
  type Quat,
  type Vec3,
  type VehicleArchetypeId,
  type VehicleState,
  type WorldSnapshot,
} from './types';
import { generateCity, type CityData } from '../world/cityGenerator';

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

interface InternalPlayer extends PlayerState {
  velY: number;
  grounded: boolean;
  input: PlayerInput;
  prevInteract: boolean;
}

interface InternalVehicle {
  id: string;
  archetype: VehicleArchetypeId;
  hp: number;
  speed: number;
  seats: [string | null, string | null];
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
  private players = new Map<string, InternalPlayer>();
  private vehicles = new Map<string, InternalVehicle>();
  private tickCount = 0;
  private nextColorIndex = 0;

  private constructor(city: CityData, physics: PhysicsWorld) {
    this.city = city;
    this.physics = physics;
    this.spawnInitialVehicles();
  }

  static async create(citySeed: number): Promise<HostSimulation> {
    const city = generateCity(citySeed);
    const physics = await PhysicsWorld.create(city);
    return new HostSimulation(city, physics);
  }

  private spawnInitialVehicles(): void {
    this.city.vehicleSpawns.forEach((sp, idx) => {
      const id = `veh_${idx + 1}`;
      this.physics.addVehicle(id, sp.archetype, { x: sp.x, y: sp.y, z: sp.z }, sp.yaw);
      this.vehicles.set(id, {
        id,
        archetype: sp.archetype,
        hp: VEHICLE_ARCHETYPES[sp.archetype].maxHp,
        speed: 0,
        seats: [null, null],
      });
    });
  }

  getCity(): CityData {
    return this.city;
  }

  isPointClearOfBuildings(x: number, y: number, z: number, radius: number): boolean {
    return this.physics.isPointClearOfBuildings(x, y, z, radius);
  }

  addPlayer(id: string, name: string): PlayerState {
    const existing = this.players.get(id);
    if (existing) return existing;

    const spawn = this.city.playerSpawns[this.players.size % this.city.playerSpawns.length];
    const color = PLAYER_COLORS[this.nextColorIndex % PLAYER_COLORS.length];
    this.nextColorIndex++;

    const player: InternalPlayer = {
      id,
      name: name.slice(0, 20) || 'Player',
      pos: { x: spawn.x, y: spawn.y, z: spawn.z },
      yaw: spawn.yaw,
      hp: 100,
      vehicleId: null,
      seatIndex: null,
      speed: 0,
      color,
      velY: 0,
      grounded: true,
      input: emptyInput(),
      prevInteract: false,
    };
    this.players.set(id, player);
    return player;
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

  teleportVehicleForTest(id: string, pos: Vec3): void {
    this.physics.setVehiclePosition(id, pos);
  }

  tick(dt: number = DT): void {
    this.tickCount++;
    const sortedIds = Array.from(this.players.keys()).sort();

    // 1. Handle interact (enter/exit vehicle) in deterministic sorted order
    for (const id of sortedIds) {
      const p = this.players.get(id)!;
      const interactDown = (p.input.buttons & InputButton.INTERACT) !== 0;
      const interactPressed = interactDown && !p.prevInteract;
      p.prevInteract = interactDown;

      if (interactPressed) {
        if (p.vehicleId !== null) {
          this.tryExitVehicle(p);
        } else {
          this.tryEnterNearestVehicle(p);
        }
      }
    }

    // 2. Step on-foot players
    for (const id of sortedIds) {
      const p = this.players.get(id)!;
      if (p.vehicleId === null) {
        this.stepOnFootPlayer(p, dt);
      }
    }

    // 3. Apply vehicle controls
    for (const veh of this.vehicles.values()) {
      const driverId = veh.seats[0];
      const driver = driverId ? this.players.get(driverId) : undefined;
      const driveInput = driver
        ? {
            throttle: driver.input.moveZ,
            steer: driver.input.moveX,
            handbrake: (driver.input.buttons & InputButton.HANDBRAKE) !== 0,
          }
        : { throttle: 0, steer: 0, handbrake: false };

      const res = applyArcadeVehicleControl(this.physics, veh.id, veh.archetype, driveInput, dt);
      veh.speed = res.speed;
    }

    // 4. Step Rapier3D physics
    this.physics.step(dt);

    // 5. Sync seated players to their vehicles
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
  }

  private tryEnterNearestVehicle(p: InternalPlayer): void {
    let bestVeh: InternalVehicle | null = null;
    let bestDist = ENTER_VEHICLE_RADIUS;

    for (const veh of this.vehicles.values()) {
      if (veh.seats[0] !== null && veh.seats[1] !== null) continue;
      const tf = this.physics.getVehicleTransform(veh.id);
      const dist = Math.hypot(tf.pos.x - p.pos.x, tf.pos.z - p.pos.z);
      if (dist <= bestDist) {
        bestDist = dist;
        bestVeh = veh;
      }
    }

    if (!bestVeh) return;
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
      if (this.physics.isPointClearOfBuildings(cx, cy, cz, PLAYER_SPEEDS.capsuleRadius)) {
        p.pos = { x: cx, y: cy, z: cz };
        return;
      }
    }

    // Fallback: lift slightly above vehicle roof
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

    // Horizontal movement with axis-separated building/bounds slide
    const r = PLAYER_SPEEDS.capsuleRadius;
    const nextX = p.pos.x + vx * dt;
    if (this.physics.isPointClearOfBuildings(nextX, p.pos.y, p.pos.z, r)) {
      p.pos.x = nextX;
    }
    const nextZ = p.pos.z + vz * dt;
    if (this.physics.isPointClearOfBuildings(p.pos.x, p.pos.y, nextZ, r)) {
      p.pos.z = nextZ;
    }

    // Clamp to world bounds
    const maxCoord = WORLD_HALF_EXTENT - r;
    p.pos.x = Math.max(-maxCoord, Math.min(maxCoord, p.pos.x));
    p.pos.z = Math.max(-maxCoord, Math.min(maxCoord, p.pos.z));

    // Vertical jump & gravity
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

  getSnapshot(serverTimeMs: number = Date.now()): WorldSnapshot {
    const players: PlayerState[] = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        pos: { ...p.pos },
        yaw: p.yaw,
        hp: p.hp,
        vehicleId: p.vehicleId,
        seatIndex: p.seatIndex,
        speed: p.speed,
        color: p.color,
      });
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
      });
    }

    return {
      tick: this.tickCount,
      serverTimeMs,
      players,
      vehicles,
    };
  }
}
