import {
  GARAGE_COOLDOWN_S,
  GARAGE_MAX_SPEED,
  GARAGE_RADIUS,
  GARAGE_RESPRAY_COLORS,
  GARAGE_RESPRAY_COST,
  GARAGE_RESPRAY_TIME_S,
  VEHICLE_ARCHETYPES,
} from './constants';
import { InputButton, type GarageState, type Vec3, type VehicleResprayedEvent } from './types';
import type { PhysicsWorld } from './physicsWorld';
import type { SimVehicle } from './simEntities';
import type { CityData } from '../world/cityGenerator';

export interface GaragePlayer {
  id: string;
  name: string;
  pos: Vec3;
  dead: boolean;
  vehicleId: string | null;
  cash: number;
  input: { buttons: number };
}

interface GarageRuntime {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  resprayProgress: number;
  resprayPlayerId: string | null;
}

export class GarageSystem {
  private readonly garages: GarageRuntime[];

  constructor(city: CityData) {
    this.garages = (city.garages ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      x: g.x,
      z: g.z,
      cooldown: 0,
      resprayProgress: 0,
      resprayPlayerId: null,
    }));
  }

  getGarages(): GarageState[] {
    return this.garages.map((g) => ({
      id: g.id,
      name: g.name,
      x: g.x,
      z: g.z,
      cooldown: g.cooldown,
      resprayProgress: g.resprayProgress,
      resprayPlayerId: g.resprayPlayerId,
    }));
  }

  private findGarageNear(pos: Vec3): GarageRuntime | null {
    for (const g of this.garages) {
      if (Math.hypot(g.x - pos.x, g.z - pos.z) <= GARAGE_RADIUS) return g;
    }
    return null;
  }

  isPlayerInGarageZone(
    p: GaragePlayer,
    vehicles: ReadonlyMap<string, SimVehicle>,
    physics: PhysicsWorld,
  ): boolean {
    if (p.dead || p.vehicleId === null) return false;
    const veh = vehicles.get(p.vehicleId);
    if (!veh || veh.burned || veh.seats[0] !== p.id) return false;
    const tf = physics.getVehicleTransform(veh.id);
    return this.findGarageNear(tf.pos) !== null;
  }

  tick(
    dt: number,
    players: ReadonlyMap<string, GaragePlayer>,
    vehicles: ReadonlyMap<string, SimVehicle>,
    physics: PhysicsWorld,
    getWantedStars: (playerId: string) => number,
    emit: (ev: VehicleResprayedEvent) => void,
  ): void {
    for (const g of this.garages) {
      if (g.cooldown > 0) g.cooldown = Math.max(0, g.cooldown - dt);
    }

    const activeGarages = new Set<string>();
    for (const p of players.values()) {
      if (p.dead || p.vehicleId === null) continue;
      const veh = vehicles.get(p.vehicleId);
      if (!veh || veh.burned || veh.seats[0] !== p.id) continue;
      const tf = physics.getVehicleTransform(veh.id);
      const garage = this.findGarageNear(tf.pos);
      if (!garage) continue;
      if ((p.input.buttons & InputButton.INTERACT) === 0) continue;
      if (garage.cooldown > 0) continue;
      if (veh.speed > GARAGE_MAX_SPEED) continue;
      if (p.cash < GARAGE_RESPRAY_COST) continue;
      if (garage.resprayPlayerId !== null && garage.resprayPlayerId !== p.id) continue;

      garage.resprayPlayerId = p.id;
      garage.resprayProgress += dt;
      activeGarages.add(garage.id);

      if (garage.resprayProgress >= GARAGE_RESPRAY_TIME_S) {
        const currentColor = veh.color ?? VEHICLE_ARCHETYPES[veh.archetype].color;
        const idx = GARAGE_RESPRAY_COLORS.indexOf(currentColor);
        const nextColor =
          idx >= 0
            ? GARAGE_RESPRAY_COLORS[(idx + 1) % GARAGE_RESPRAY_COLORS.length]
            : GARAGE_RESPRAY_COLORS[1];
        const clearedWanted = getWantedStars(p.id) > 0;
        p.cash -= GARAGE_RESPRAY_COST;
        veh.color = nextColor;
        garage.cooldown = GARAGE_COOLDOWN_S;
        garage.resprayProgress = 0;
        garage.resprayPlayerId = null;
        activeGarages.delete(garage.id);
        emit({
          type: 'vehicle_resprayed',
          playerId: p.id,
          playerName: p.name,
          vehicleId: veh.id,
          garageId: garage.id,
          garageName: garage.name,
          cost: GARAGE_RESPRAY_COST,
          color: nextColor,
          clearedWanted,
        });
      }
    }

    for (const g of this.garages) {
      if (g.resprayPlayerId !== null && !activeGarages.has(g.id)) {
        g.resprayPlayerId = null;
        g.resprayProgress = 0;
      }
    }
  }
}
