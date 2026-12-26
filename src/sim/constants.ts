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

export const RESPAWN_DELAY_S = 4.0;
export const VEHICLE_RESPAWN_S = 15.0;
export const EXPLOSION_RADIUS = 8.0;
export const EXPLOSION_DAMAGE = 120;
export const MAX_VEHICLES = 18;
export const SEDAN_COOLDOWN_S = 20;
export const STARTING_CASH = 200;
export const FRAG_REWARD = 150;
export const POLICE_TAKEDOWN_REWARD = 75;
export const EVASION_REWARD = 100;
export const MAX_POLICE_UNITS = 6;
export const POLICE_OFFICER_HP = 60;
export const OFFICER_DESPAWN_S = 10;
export const WANTED_MAX_STARS = 5;
export const WANTED_DECAY_S = 20;
export const WANTED_POLICE_RADIUS = 45;
export const WANTED_FAR_DISTANCE = 110;
export const WANTED_FAR_EVADE_S = 6;
export const POLICE_RESPONSE_DELAY_BY_STARS = [0, 6.5, 5.5, 4.5, 3.5, 2.5];
export const POLICE_SPAWN_MIN_DIST = 95;
export const POLICE_SPAWN_MAX_DIST = 150;
export const POLICE_SPAWN_INTERVAL_S = 2.2;
export const POLICE_OFFICER_RANGE = 24;
export const POLICE_OFFICER_DAMAGE = 10;

export const PEDESTRIANS_PER_BLOCK = 4;
export const PEDESTRIAN_HP = 40;
export const PEDESTRIAN_RESPAWN_S = 12;
export const PEDESTRIAN_PANIC_S = 5;
export const PEDESTRIAN_ALERT_RADIUS = 28;
export const PEDESTRIAN_FLEE_SPEED = 4.6;

export const STORE_ROBBERY_RADIUS = 3.0;
export const STORE_ROBBERY_TIME_S = 3.0;
export const STORE_ROBBERY_REWARD = 250;
export const STORE_ROBBERY_COOLDOWN_S = 45;
export const STORE_ROBBERY_STARS = 2;

export const JEWELRY_RADIUS = 4.5;
export const JEWELRY_CASE_TIME_S = 1.6;
export const JEWELRY_CASE_REWARD = 500;
export const JEWELRY_COOLDOWN_S = 90;

export const GARAGE_RADIUS = 5.0;
export const GARAGE_RESPRAY_TIME_S = 1.2;
export const GARAGE_RESPRAY_COST = 150;
export const GARAGE_COOLDOWN_S = 8;
export const GARAGE_MAX_SPEED = 4;
export const GARAGE_RESPRAY_COLORS = [
  0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xf97316, 0xa855f7, 0xec4899, 0x14b8a6, 0xf8fafc,
  0x0f172a,
];

export const HEALTH_REGEN_DELAY_S = 6;
export const HEALTH_REGEN_PER_S = 2;

export const DAY_LENGTH_S = 300;
export const START_TIME_OF_DAY = 0.16;

export const PICKUP_RADIUS = 1.8;
export const PICKUP_RESPAWN_S = 25;
export const HEALTH_PICKUP_HEAL = 40;
export const ARMOR_PICKUP_AMOUNT = 50;
export const MAX_ARMOR = 100;
export const ARMOR_ABSORB_RATIO = 0.6;

export const MISSION_RADIUS = 4.5;
export const MISSION_COOLDOWN_S = 4;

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
