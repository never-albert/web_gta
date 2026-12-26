import type { Vec3, VehicleArchetypeId } from './types';

export interface SimPlayer {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  hp: number;
  speed: number;
  dead: boolean;
  respawnTimer: number;
  vehicleId: string | null;
  seatIndex: number | null;
  cash: number;
  frags: number;
  deaths: number;
  armor: number;
  velY: number;
  grounded: boolean;
  lastDamageAt?: number;
}

export interface SimVehicle {
  id: string;
  archetype: VehicleArchetypeId;
  hp: number;
  burned: boolean;
  respawnTimer: number;
  seats: [string | null, string | null];
  speed: number;
  drifting: boolean;
  spawnedSeq: number;
  aiControlled: boolean;
  color?: number;
}
