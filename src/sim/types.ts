export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type VehicleArchetypeId = 'sedan' | 'sports' | 'suv' | 'police';

export const InputButton = {
  SPRINT: 1 << 0,
  JUMP: 1 << 1,
  FIRE: 1 << 2,
  INTERACT: 1 << 3,
  HANDBRAKE: 1 << 4,
} as const;

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  buttons: number;
  weaponSlot: number;
}

export interface PlayerState {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  hp: number;
  vehicleId: string | null;
  seatIndex: number | null;
  speed: number;
  color: number;
}

export interface VehicleState {
  id: string;
  archetype: VehicleArchetypeId;
  pos: Vec3;
  rot: Quat;
  speed: number;
  hp: number;
  seats: [string | null, string | null];
}

export interface WorldSnapshot {
  tick: number;
  serverTimeMs: number;
  players: PlayerState[];
  vehicles: VehicleState[];
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestampMs: number;
}
