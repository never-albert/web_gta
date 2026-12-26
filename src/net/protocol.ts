import type { ShopPurchaseResult } from '../sim/economySystem';
import type {
  ChatMessage,
  PlayerInput,
  ShopRequest,
  VehicleArchetypeId,
  WorldSnapshot,
} from '../sim/types';

function finiteOr(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizePlayerInput(raw: unknown): PlayerInput {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const moveX = clamp(finiteOr(obj.moveX, 0), -1, 1);
  const moveZ = clamp(finiteOr(obj.moveZ, 0), -1, 1);
  const yaw = finiteOr(obj.yaw, 0);
  const pitch = clamp(finiteOr(obj.pitch, 0), -Math.PI / 2, Math.PI / 2);
  const buttons = (typeof obj.buttons === 'number' && Number.isFinite(obj.buttons) ? obj.buttons : 0) & 0x1f;
  const weaponSlot = clamp(Math.floor(finiteOr(obj.weaponSlot, 0)), 0, 2);
  return { moveX, moveZ, yaw, pitch, buttons, weaponSlot };
}

export interface JoinHelloMsg {
  name: string;
}

export interface RoomInitMsg {
  citySeed: number;
  hostId: string;
  assignedPlayerId: string;
  snapshot: WorldSnapshot;
}

export interface ChatPacket {
  text: string;
}

export type ChatBroadcastMsg = ChatMessage;

export function sanitizeShopRequest(raw: unknown): ShopRequest | null {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const archetype = obj.archetype;
  if (archetype === 'sedan' || archetype === 'suv' || archetype === 'sports') {
    return { archetype };
  }
  return null;
}

export interface ShopResultMsg {
  archetype: VehicleArchetypeId;
  result: ShopPurchaseResult;
}

export function isShopResultMsg(raw: unknown): raw is ShopResultMsg {
  if (typeof raw !== 'object' || raw === null) return false;
  const obj = raw as Record<string, unknown>;
  const result = obj.result;
  if (typeof result !== 'object' || result === null) return false;
  return typeof (result as Record<string, unknown>).ok === 'boolean';
}
