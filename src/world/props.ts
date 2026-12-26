import { WORLD_HALF_EXTENT } from '../sim/constants';
import type { Quat, Vec3, WorldPropKind } from '../sim/types';
import type { CityData } from './cityGenerator';

export interface WorldPropDef {
  id: string;
  kind: WorldPropKind;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  color?: number;
  solid: boolean;
  radius: number;
  height: number;
}

const SOLID_KINDS: ReadonlySet<WorldPropKind> = new Set([
  'crane',
  'lifeguard_tower',
  'oak',
  'fountain',
  'piling',
]);

export function isSolidPropKind(kind: WorldPropKind): boolean {
  return SOLID_KINDS.has(kind);
}

export function collectWorldProps(city: CityData): WorldPropDef[] {
  const out: WorldPropDef[] = [];

  city.props.forEach((p, i) => {
    const id = `street_${i}_${p.kind}`;
    if (p.kind === 'lamp') {
      out.push({
        id,
        kind: 'lamp',
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        scale: 1,
        solid: false,
        radius: 0.3,
        height: 6.2,
      });
    } else if (p.kind === 'traffic_light') {
      out.push({
        id,
        kind: 'traffic_light',
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        scale: 1,
        solid: false,
        radius: 0.3,
        height: 6.0,
      });
    } else if (p.kind === 'palm') {
      out.push({
        id,
        kind: 'palm',
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        scale: 0.95,
        solid: false,
        radius: 0.42,
        height: 7.5,
      });
    } else {
      out.push({
        id,
        kind: 'crane',
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        scale: 1,
        solid: true,
        radius: 1.35,
        height: 28,
      });
    }
  });

  city.beach.palms.forEach((p, i) => {
    out.push({
      id: `beach_palm_${i}`,
      kind: 'palm',
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      scale: p.scale,
      solid: false,
      radius: 0.42 * p.scale,
      height: 7.5 * p.scale,
    });
  });

  city.beach.umbrellas.forEach((u, i) => {
    out.push({
      id: `beach_umbrella_${i}`,
      kind: 'umbrella',
      x: u.x,
      z: u.z,
      yaw: 0,
      scale: 1,
      color: u.color,
      solid: false,
      radius: 0.55,
      height: 2.8,
    });
  });

  city.beach.lifeguardTowers.forEach((t, i) => {
    out.push({
      id: `beach_tower_${i}`,
      kind: 'lifeguard_tower',
      x: t.x,
      z: t.z,
      yaw: 0,
      scale: 1,
      solid: true,
      radius: 1.9,
      height: 5.6,
    });
  });

  const pierZ = city.beach.pierZ;
  for (let px = WORLD_HALF_EXTENT - 4; px <= WORLD_HALF_EXTENT + 56; px += 10) {
    for (const pz of [-5.2, 5.2]) {
      out.push({
        id: `pier_piling_${px}_${pz < 0 ? 'a' : 'b'}`,
        kind: 'piling',
        x: px,
        z: pierZ + pz,
        yaw: 0,
        scale: 1,
        solid: true,
        radius: 0.45,
        height: 3.2,
      });
    }
  }

  city.parks.forEach((park, pi) => {
    if (park.hasPond) {
      out.push({
        id: `park_fountain_${pi}`,
        kind: 'fountain',
        x: park.x,
        z: park.z,
        yaw: 0,
        scale: 1,
        solid: true,
        radius: 7.6,
        height: 1.2,
      });
    }
    park.trees.forEach((t, ti) => {
      if (t.kind === 'palm') {
        out.push({
          id: `park_${pi}_palm_${ti}`,
          kind: 'palm',
          x: t.x,
          z: t.z,
          yaw: t.x + t.z,
          scale: t.scale,
          solid: false,
          radius: 0.42 * t.scale,
          height: 7.5 * t.scale,
        });
      } else {
        out.push({
          id: `park_${pi}_oak_${ti}`,
          kind: 'oak',
          x: t.x,
          z: t.z,
          yaw: 0,
          scale: t.scale,
          solid: true,
          radius: 0.55 * t.scale,
          height: 5.5 * t.scale,
        });
      }
    });
  });

  return out;
}

function rotateByQuat(v: Vec3, q: Quat): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

const VEHICLE_HALF_WIDTH = 1.0;
const VEHICLE_HALF_LENGTH = 2.1;

export function vehicleOverlapsCircle(
  pos: Vec3,
  rot: Quat,
  x: number,
  z: number,
  radius: number,
  height = 2,
): boolean {
  if (pos.y - 0.6 > height) return false;
  const dx = x - pos.x;
  const dz = z - pos.z;
  if (Math.abs(dx) > 4.5 || Math.abs(dz) > 4.5) return false;
  const local = rotateByQuat({ x: dx, y: 0, z: dz }, { x: -rot.x, y: -rot.y, z: -rot.z, w: rot.w });
  const clampedX = Math.max(-VEHICLE_HALF_WIDTH, Math.min(VEHICLE_HALF_WIDTH, local.x));
  const clampedZ = Math.max(-VEHICLE_HALF_LENGTH, Math.min(VEHICLE_HALF_LENGTH, local.z));
  const dist = Math.hypot(local.x - clampedX, local.z - clampedZ);
  return dist <= radius + 0.05;
}

export function vehicleOverlapsProp(pos: Vec3, rot: Quat, prop: WorldPropDef): boolean {
  return vehicleOverlapsCircle(pos, rot, prop.x, prop.z, prop.radius, prop.height);
}

export function isPointClearOfProps(
  props: readonly WorldPropDef[],
  x: number,
  y: number,
  z: number,
  radius: number,
  solidOnly = false,
  knocked?: ReadonlySet<string>,
): boolean {
  for (const p of props) {
    if (solidOnly && !p.solid) continue;
    if (knocked?.has(p.id)) continue;
    if (y > p.height + 0.5) continue;
    if (Math.hypot(p.x - x, p.z - z) < p.radius + radius) return false;
  }
  return true;
}
