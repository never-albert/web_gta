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

export type WorldPropKind =
  | 'lamp'
  | 'traffic_light'
  | 'palm'
  | 'crane'
  | 'umbrella'
  | 'lifeguard_tower'
  | 'oak'
  | 'fountain'
  | 'piling';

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
  armor: number;
}

export type PickupKind = 'health' | 'armor';

export interface PickupState {
  id: string;
  kind: PickupKind;
  pos: Vec3;
  active: boolean;
  respawnTimer: number;
}

export type MissionType = 'courier' | 'hot_delivery' | 'checkpoint_rush';

export type MissionStatus = 'active' | 'completed' | 'failed';

export interface PlayerMissionState {
  playerId: string;
  type: MissionType;
  title: string;
  checkpoints: Vec3[];
  checkpointIndex: number;
  timeLeft: number;
  reward: number;
  status: MissionStatus;
  cooldown: number;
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
  color?: number;
}

export interface PoliceOfficerState {
  id: string;
  pos: Vec3;
  yaw: number;
  hp: number;
  dead: boolean;
  deadTimer: number;
}

export type PedestrianStateKind = 'walk' | 'flee' | 'dead';

export interface PedestrianState {
  id: string;
  pos: Vec3;
  yaw: number;
  state: PedestrianStateKind;
  color: number;
}

export interface StoreState {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  robberyProgress: number;
  robberyPlayerId: string | null;
}

export interface JewelryCaseState {
  id: string;
  x: number;
  z: number;
  smashed: boolean;
}

export interface JewelryStoreState {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  caseProgress: number;
  activePlayerId: string | null;
  cases: JewelryCaseState[];
}

export interface GarageState {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  resprayProgress: number;
  resprayPlayerId: string | null;
}

export interface WorldSnapshot {
  tick: number;
  serverTimeMs: number;
  players: PlayerState[];
  vehicles: VehicleState[];
  policeOfficers?: PoliceOfficerState[];
  pickups?: PickupState[];
  missions?: PlayerMissionState[];
  timeOfDay?: number;
  knockedProps?: string[];
  pedestrians?: PedestrianState[];
  stores?: StoreState[];
  jewelryStores?: JewelryStoreState[];
  garages?: GarageState[];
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

export interface MissionEvent {
  type: 'mission';
  playerId: string;
  outcome: 'completed' | 'failed';
  title: string;
  reward: number;
}

export interface PickupEvent {
  type: 'pickup';
  playerId: string;
  kind: PickupKind;
  pos: Vec3;
}

export interface PropBreakEvent {
  type: 'prop_break';
  propId: string;
  kind: WorldPropKind;
  pos: Vec3;
}

export interface StoreRobberyEvent {
  type: 'store_robbery';
  playerId: string;
  playerName: string;
  storeId: string;
  storeName: string;
  reward: number;
}

export interface JewelryHeistEvent {
  type: 'jewelry_heist';
  playerId: string;
  playerName: string;
  storeId: string;
  storeName: string;
  caseIndex: number;
  reward: number;
  casesSmashed: number;
  casesTotal: number;
  completed: boolean;
  pos: Vec3;
}

export interface VehicleResprayedEvent {
  type: 'vehicle_resprayed';
  playerId: string;
  playerName: string;
  vehicleId: string;
  garageId: string;
  garageName: string;
  cost: number;
  color: number;
  clearedWanted: boolean;
}

export interface WantedEvadedEvent {
  type: 'wanted_evaded';
  playerId: string;
  playerName: string;
  reward: number;
}

export type SimEvent =
  | GunshotEvent
  | ExplosionEvent
  | KillfeedEvent
  | MissionEvent
  | PickupEvent
  | PropBreakEvent
  | StoreRobberyEvent
  | JewelryHeistEvent
  | VehicleResprayedEvent
  | WantedEvadedEvent;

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
