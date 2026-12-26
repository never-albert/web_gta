import type { Quat, Vec3, WorldSnapshot } from '../sim/types';

interface TimedSnapshot {
  recvTimeMs: number;
  snapshot: WorldSnapshot;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    const rx = lerp(a.x, bx, t);
    const ry = lerp(a.y, by, t);
    const rz = lerp(a.z, bz, t);
    const rw = lerp(a.w, bw, t);
    const len = Math.hypot(rx, ry, rz, rw) || 1;
    return { x: rx / len, y: ry / len, z: rz / len, w: rw / len };
  }
  const theta0 = Math.acos(Math.min(1, dot));
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  return {
    x: s0 * a.x + s1 * bx,
    y: s0 * a.y + s1 * by,
    z: s0 * a.z + s1 * bz,
    w: s0 * a.w + s1 * bw,
  };
}

export class SnapshotBuffer {
  private buffer: TimedSnapshot[] = [];
  private readonly interpDelayMs: number;

  constructor(interpDelayMs: number = 100) {
    this.interpDelayMs = interpDelayMs;
  }

  push(snapshot: WorldSnapshot, recvTimeMs: number): void {
    this.buffer.push({ recvTimeMs, snapshot });
    if (this.buffer.length > 30) {
      this.buffer.shift();
    }
  }

  sample(renderTimeMs: number): WorldSnapshot | null {
    if (this.buffer.length === 0) return null;
    if (this.buffer.length === 1) return this.buffer[0].snapshot;

    const targetTime = renderTimeMs - this.interpDelayMs;
    const last = this.buffer[this.buffer.length - 1];
    if (targetTime >= last.recvTimeMs) {
      return last.snapshot;
    }
    if (targetTime <= this.buffer[0].recvTimeMs) {
      return this.buffer[0].snapshot;
    }

    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      if (targetTime >= a.recvTimeMs && targetTime <= b.recvTimeMs) {
        const span = b.recvTimeMs - a.recvTimeMs;
        const t = span > 0 ? (targetTime - a.recvTimeMs) / span : 0;
        return this.interpolate(a.snapshot, b.snapshot, t);
      }
    }
    return last.snapshot;
  }

  private interpolate(a: WorldSnapshot, b: WorldSnapshot, t: number): WorldSnapshot {
    const aPlayers = new Map(a.players.map((p) => [p.id, p]));
    const players = b.players.map((bp) => {
      const ap = aPlayers.get(bp.id);
      if (!ap) return bp;
      return {
        ...bp,
        pos: lerpVec3(ap.pos, bp.pos, t),
        yaw: lerpAngle(ap.yaw, bp.yaw, t),
        speed: lerp(ap.speed, bp.speed, t),
      };
    });

    const aVehicles = new Map(a.vehicles.map((v) => [v.id, v]));
    const vehicles = b.vehicles.map((bv) => {
      const av = aVehicles.get(bv.id);
      if (!av) return bv;
      return {
        ...bv,
        pos: lerpVec3(av.pos, bv.pos, t),
        rot: slerpQuat(av.rot, bv.rot, t),
        speed: lerp(av.speed, bv.speed, t),
      };
    });

    const aOfficers = new Map((a.policeOfficers ?? []).map((o) => [o.id, o]));
    const policeOfficers = (b.policeOfficers ?? []).map((bo) => {
      const ao = aOfficers.get(bo.id);
      if (!ao) return bo;
      return {
        ...bo,
        pos: lerpVec3(ao.pos, bo.pos, t),
        yaw: lerpAngle(ao.yaw, bo.yaw, t),
      };
    });

    return {
      tick: b.tick,
      serverTimeMs: lerp(a.serverTimeMs, b.serverTimeMs, t),
      players,
      vehicles,
      policeOfficers,
      pickups: b.pickups,
      missions: b.missions,
      timeOfDay: b.timeOfDay ?? a.timeOfDay,
    };
  }
}
