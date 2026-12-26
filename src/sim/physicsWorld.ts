import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD_HALF_EXTENT } from './constants';
import type { Quat, Vec3, VehicleArchetypeId } from './types';
import type { CityData } from '../world/cityGenerator';
import { collectWorldProps, isPointClearOfProps, type WorldPropDef } from '../world/props';

let rapierReady: Promise<void> | null = null;
function ensureRapier(): Promise<void> {
  if (!rapierReady) {
    rapierReady = RAPIER.init();
  }
  return rapierReady;
}

export interface VehicleBodyHandle {
  id: string;
  archetype: VehicleArchetypeId;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly city: CityData;
  private vehicles = new Map<string, VehicleBodyHandle>();
  private colliderToVehicle = new Map<number, string>();
  private readonly props: WorldPropDef[];
  private readonly knockedProps = new Set<string>();

  private constructor(city: CityData) {
    this.city = city;
    this.props = collectWorldProps(city);
    this.world = new RAPIER.World({ x: 0, y: -20, z: 0 });
    this.buildStaticCity();
  }

  static async create(city: CityData): Promise<PhysicsWorld> {
    await ensureRapier();
    return new PhysicsWorld(city);
  }

  private buildStaticCity(): void {
    // Ground slab
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(WORLD_HALF_EXTENT + 10, 0.5, WORLD_HALF_EXTENT + 10).setTranslation(
        0,
        -0.5,
        0,
      ),
      groundBody,
    );

    // 4 perimeter boundary walls
    const wallH = 6;
    const wallThick = 2;
    const span = WORLD_HALF_EXTENT + wallThick / 2;
    const walls: Array<[number, number, number, number]> = [
      [0, -span, WORLD_HALF_EXTENT + wallThick, wallThick / 2],
      [0, span, WORLD_HALF_EXTENT + wallThick, wallThick / 2],
      [-span, 0, wallThick / 2, WORLD_HALF_EXTENT + wallThick],
      [span, 0, wallThick / 2, WORLD_HALF_EXTENT + wallThick],
    ];
    for (const [wx, wz, hx, hz] of walls) {
      const wb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(wx, wallH / 2, wz),
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, wallH / 2, hz), wb);
    }

    // Buildings
    for (const b of this.city.buildings) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(b.x, b.height / 2, b.z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.width / 2, b.height / 2, b.depth / 2),
        body,
      );
    }

    // Ramps (inclined wedge approximated by rotated slab)
    for (const r of this.city.ramps) {
      const halfLen = r.length / 2;
      const centerY = (Math.sin(r.angleRad) * r.length) / 2 - 0.15;
      const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(r.x, centerY, r.z);
      // Compose yaw around Y and pitch around X
      const cy = Math.cos(r.yaw * 0.5);
      const sy = Math.sin(r.yaw * 0.5);
      const cp = Math.cos(-r.angleRad * 0.5);
      const sp = Math.sin(-r.angleRad * 0.5);
      const rot = {
        x: cy * sp,
        y: sy * cp,
        z: -sy * sp,
        w: cy * cp,
      };
      bodyDesc.setRotation(rot);
      const body = this.world.createRigidBody(bodyDesc);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(r.width / 2, 0.25, halfLen), body);
    }

    // Solid props (trees, fountains, towers, cranes) block vehicles and bullets
    for (const prop of this.props) {
      if (!prop.solid) continue;
      if (prop.kind === 'fountain') {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, 0.6, prop.z),
        );
        this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.6, prop.radius), body);
      } else if (prop.kind === 'lifeguard_tower') {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, 2.8, prop.z),
        );
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 2.8, 1.5), body);
      } else if (prop.kind === 'crane') {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, 14, prop.z),
        );
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.9, 14, 0.9), body);
      } else if (prop.kind === 'oak') {
        const halfH = 2.5 * prop.scale;
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, halfH, prop.z),
        );
        this.world.createCollider(RAPIER.ColliderDesc.cylinder(halfH, prop.radius), body);
      } else if (prop.kind === 'piling') {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, 0.8, prop.z),
        );
        this.world.createCollider(RAPIER.ColliderDesc.cylinder(1.6, prop.radius), body);
      }
    }
  }

  addVehicle(id: string, archetype: VehicleArchetypeId, pos: Vec3, yaw: number): void {
    if (this.vehicles.has(id)) return;
    const cy = Math.cos(yaw * 0.5);
    const sy = Math.sin(yaw * 0.5);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: 0, y: sy, z: 0, w: cy })
      .setLinearDamping(0.05)
      .setAngularDamping(2.0)
      .setCanSleep(false);

    const body = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.0, 0.5, 2.1).setFriction(0.02).setRestitution(0.05).setDensity(1.5),
      body,
    );
    this.vehicles.set(id, { id, archetype, body, collider });
    this.colliderToVehicle.set(collider.handle, id);
  }

  removeVehicle(id: string): void {
    const handle = this.vehicles.get(id);
    if (!handle) return;
    this.colliderToVehicle.delete(handle.collider.handle);
    this.world.removeRigidBody(handle.body);
    this.vehicles.delete(id);
  }

  getVehicleIdByCollider(colliderHandle: number): string | undefined {
    return this.colliderToVehicle.get(colliderHandle);
  }

  applyVehicleImpulse(id: string, impulse: Vec3): void {
    const handle = this.vehicles.get(id);
    if (!handle) return;
    handle.body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
  }

  dampVehicleVelocity(id: string, factor: number): void {
    const handle = this.vehicles.get(id);
    if (!handle) return;
    const v = handle.body.linvel();
    handle.body.setLinvel({ x: v.x * factor, y: v.y, z: v.z * factor }, true);
  }

  getVehicleHandle(id: string): VehicleBodyHandle | undefined {
    return this.vehicles.get(id);
  }

  setVehiclePosition(id: string, pos: Vec3): void {
    const handle = this.vehicles.get(id);
    if (!handle) return;
    handle.body.setTranslation(pos, true);
    handle.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    handle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  setVehicleRotation(id: string, rot: Quat): void {
    const handle = this.vehicles.get(id);
    if (!handle) return;
    handle.body.setRotation(rot, true);
    handle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  getVehicleTransform(id: string): { pos: Vec3; rot: Quat; linvel: Vec3 } {
    const handle = this.vehicles.get(id);
    if (!handle) {
      return {
        pos: { x: 0, y: 0, z: 0 },
        rot: { x: 0, y: 0, z: 0, w: 1 },
        linvel: { x: 0, y: 0, z: 0 },
      };
    }
    const t = handle.body.translation();
    const r = handle.body.rotation();
    const v = handle.body.linvel();
    return {
      pos: { x: t.x, y: t.y, z: t.z },
      rot: { x: r.x, y: r.y, z: r.z, w: r.w },
      linvel: { x: v.x, y: v.y, z: v.z },
    };
  }

  castRay(
    origin: Vec3,
    dir: Vec3,
    maxDist: number,
    excludeColliderHandle?: number,
  ): { hit: boolean; toi: number; colliderHandle: number | null } {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => (excludeColliderHandle !== undefined ? col.handle !== excludeColliderHandle : true),
    );
    if (!hit) {
      return { hit: false, toi: maxDist, colliderHandle: null };
    }
    return { hit: true, toi: hit.timeOfImpact, colliderHandle: hit.collider.handle };
  }

  isPointClearOfBuildings(x: number, y: number, z: number, radius: number): boolean {
    if (
      Math.abs(x) + radius > WORLD_HALF_EXTENT ||
      Math.abs(z) + radius > WORLD_HALF_EXTENT ||
      y < 0
    ) {
      return false;
    }
    for (const b of this.city.buildings) {
      if (y > b.height + 0.5) continue;
      const hx = b.width / 2 + radius;
      const hz = b.depth / 2 + radius;
      if (Math.abs(x - b.x) < hx && Math.abs(z - b.z) < hz) {
        return false;
      }
    }
    return true;
  }

  markPropKnocked(id: string): void {
    this.knockedProps.add(id);
  }

  isPointClearOfObstacles(x: number, y: number, z: number, radius: number): boolean {
    if (!this.isPointClearOfBuildings(x, y, z, radius)) return false;
    return isPointClearOfProps(this.props, x, y, z, radius, false, this.knockedProps);
  }

  isPointClearOfProps(x: number, y: number, z: number, radius: number): boolean {
    return isPointClearOfProps(this.props, x, y, z, radius, false, this.knockedProps);
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }
}
