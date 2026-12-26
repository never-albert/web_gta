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

export type WeaponId = 'pistol' | 'smg' | 'shotgun';

export type DamageCause = WeaponId | 'explosion' | 'car' | 'police';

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
  weaponSlot: number;
  ammo: number;
  reloading: boolean;
  dead: boolean;
  respawnTimer: number;
  cash: number;
  frags: number;
  deaths: number;
  wantedStars: number;
}

export interface VehicleState {
  id: string;
  archetype: VehicleArchetypeId;
  pos: Vec3;
  rot: Quat;
  speed: number;
  hp: number;
  seats: [string | null, string | null];
  burned?: boolean;
  respawnTimer?: number;
  drifting?: boolean;
}

export interface PoliceOfficerState {
  id: string;
  pos: Vec3;
  yaw: number;
  hp: number;
  dead: boolean;
  deadTimer: number;
}

export interface WorldSnapshot {
  tick: number;
  serverTimeMs: number;
  players: PlayerState[];
  vehicles: VehicleState[];
  policeOfficers?: PoliceOfficerState[];
}

export interface GunshotEvent {
  type: 'gunshot';
  shooterId: string;
  weapon: WeaponId;
  from: Vec3;
  to: Vec3;
  tracers: Vec3[];
}

export interface ExplosionEvent {
  type: 'explosion';
  vehicleId: string;
  pos: Vec3;
  radius: number;
}

export interface KillfeedEvent {
  type: 'killfeed';
  killerId: string | null;
  killerName: string;
  victimId: string | null;
  victimName: string;
  weaponLabel: string;
}

export type SimEvent = GunshotEvent | ExplosionEvent | KillfeedEvent;

export interface ShopRequest {
  archetype: VehicleArchetypeId;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestampMs: number;
}
