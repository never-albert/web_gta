import type { VehicleArchetypeId } from './types';

export const SIM_HZ = 30;
export const DT = 1 / SIM_HZ;
export const SNAPSHOT_HZ = 20;
export const INPUT_HZ = 30;
export const INTERP_DELAY_MS = 100;
export const HOST_TIMEOUT_MS = 5000;

export const GRID_BLOCKS = 4;
export const BLOCK_SIZE = 44;
export const ROAD_WIDTH = 14;
export const CELL_STRIDE = BLOCK_SIZE + ROAD_WIDTH;
export const WORLD_HALF_EXTENT = (GRID_BLOCKS * CELL_STRIDE + ROAD_WIDTH) / 2;

export const ENTER_VEHICLE_RADIUS = 3.5;

export const PLAYER_SPEEDS = {
  walk: 6.0,
  sprint: 9.5,
  jumpImpulse: 6.5,
  capsuleRadius: 0.4,
  capsuleHalfHeight: 0.55,
} as const;

export interface VehicleArchetype {
  id: VehicleArchetypeId;
  label: string;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  maxHp: number;
  cost: number;
  color: number;
}

export const VEHICLE_ARCHETYPES: Record<VehicleArchetypeId, VehicleArchetype> = {
  sedan: {
    id: 'sedan',
    label: 'Sedan',
    maxSpeed: 28,
    accel: 14,
    turnRate: 2.3,
    maxHp: 100,
    cost: 0,
    color: 0xd94f3d,
  },
  sports: {
    id: 'sports',
    label: 'Sports Car',
    maxSpeed: 40,
    accel: 22,
    turnRate: 2.7,
    maxHp: 85,
    cost: 500,
    color: 0xf5b82e,
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    maxSpeed: 24,
    accel: 12,
    turnRate: 1.9,
    maxHp: 160,
    cost: 350,
    color: 0x3b7a57,
  },
  police: {
    id: 'police',
    label: 'Police Cruiser',
    maxSpeed: 34,
    accel: 18,
    turnRate: 2.5,
    maxHp: 130,
    cost: 0,
    color: 0x1e293b,
  },
};
