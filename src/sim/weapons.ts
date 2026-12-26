import type { Vec3, WeaponId } from './types';

export interface WeaponDef {
  id: WeaponId;
  label: string;
  damage: number;
  fireRate: number;
  range: number;
  spread: number;
  pellets: number;
  magSize: number;
  reloadSec: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: 'pistol',
    label: 'Pistol',
    damage: 22,
    fireRate: 3.0,
    range: 55,
    spread: 0.015,
    pellets: 1,
    magSize: 12,
    reloadSec: 1.2,
  },
  smg: {
    id: 'smg',
    label: 'SMG',
    damage: 14,
    fireRate: 9.0,
    range: 45,
    spread: 0.045,
    pellets: 1,
    magSize: 30,
    reloadSec: 1.6,
  },
  shotgun: {
    id: 'shotgun',
    label: 'Shotgun',
    damage: 12,
    fireRate: 1.1,
    range: 24,
    spread: 0.09,
    pellets: 6,
    magSize: 6,
    reloadSec: 2.0,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'smg', 'shotgun'];

export interface PlayerWeaponInventory {
  ammo: [number, number, number];
  cooldown: number;
  reloadTimer: number;
  reloadSlot: number;
}

export function createWeaponInventory(): PlayerWeaponInventory {
  return {
    ammo: [WEAPONS.pistol.magSize, WEAPONS.smg.magSize, WEAPONS.shotgun.magSize],
    cooldown: 0,
    reloadTimer: 0,
    reloadSlot: 0,
  };
}

export function clampWeaponSlot(slot: number): number {
  if (!Number.isFinite(slot)) return 0;
  return Math.max(0, Math.min(2, Math.floor(slot)));
}

export function startReload(inv: PlayerWeaponInventory, slot: number): void {
  const s = clampWeaponSlot(slot);
  if (inv.reloadTimer > 0) return;
  const def = WEAPONS[WEAPON_ORDER[s]];
  if (inv.ammo[s] >= def.magSize) return;
  inv.reloadTimer = def.reloadSec;
  inv.reloadSlot = s;
}

export function tickWeaponInventory(inv: PlayerWeaponInventory, dt: number): void {
  if (inv.cooldown > 0) inv.cooldown = Math.max(0, inv.cooldown - dt);
  if (inv.reloadTimer > 0) {
    inv.reloadTimer -= dt;
    if (inv.reloadTimer <= 0) {
      inv.reloadTimer = 0;
      const def = WEAPONS[WEAPON_ORDER[inv.reloadSlot]];
      inv.ammo[inv.reloadSlot] = def.magSize;
    }
  }
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function aimDirection(yaw: number, pitch: number): Vec3 {
  const cosPitch = Math.cos(pitch);
  return normalize({
    x: -Math.sin(yaw) * cosPitch,
    y: -Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  });
}

export function tryFireWeapon(
  inv: PlayerWeaponInventory,
  slot: number,
  yaw: number,
  pitch: number,
  isSeated: boolean,
  prng: () => number,
): { fired: boolean; rays: Vec3[]; weapon: WeaponDef } {
  const s = clampWeaponSlot(slot);
  const weapon = WEAPONS[WEAPON_ORDER[s]];
  if (isSeated) return { fired: false, rays: [], weapon };
  if (inv.cooldown > 0 || inv.reloadTimer > 0) return { fired: false, rays: [], weapon };
  if (inv.ammo[s] <= 0) {
    startReload(inv, s);
    return { fired: false, rays: [], weapon };
  }

  inv.ammo[s] -= 1;
  inv.cooldown = 1 / weapon.fireRate;

  const dir = aimDirection(yaw, pitch);
  const upRef = Math.abs(dir.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const right = normalize({
    x: dir.y * upRef.z - dir.z * upRef.y,
    y: dir.z * upRef.x - dir.x * upRef.z,
    z: dir.x * upRef.y - dir.y * upRef.x,
  });
  const up = normalize({
    x: right.y * dir.z - right.z * dir.y,
    y: right.z * dir.x - right.x * dir.z,
    z: right.x * dir.y - right.y * dir.x,
  });

  const rays: Vec3[] = [];
  for (let i = 0; i < weapon.pellets; i++) {
    const ox = (prng() * 2 - 1) * weapon.spread;
    const oy = (prng() * 2 - 1) * weapon.spread;
    rays.push(
      normalize({
        x: dir.x + right.x * ox + up.x * oy,
        y: dir.y + right.y * ox + up.y * oy,
        z: dir.z + right.z * ox + up.z * oy,
      }),
    );
  }

  if (inv.ammo[s] === 0) {
    inv.reloadTimer = weapon.reloadSec;
    inv.reloadSlot = s;
  }

  return { fired: true, rays, weapon };
}
