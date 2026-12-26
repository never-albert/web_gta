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

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

export function interpolateSnapshots(a: WorldSnapshot, b: WorldSnapshot, t: number): WorldSnapshot {
  const aPlayers = new Map(a.players.map((p) => [p.id, p]));
  const players = b.players.map((bp) => {
    const ap = aPlayers.get(bp.id);
    if (!ap) return bp;
    const snap = ap.dead !== bp.dead || dist3(ap.pos, bp.pos) > 15;
    return {
      ...bp,
      pos: snap ? bp.pos : lerpVec3(ap.pos, bp.pos, t),
      yaw: snap ? bp.yaw : lerpAngle(ap.yaw, bp.yaw, t),
      speed: lerp(ap.speed, bp.speed, t),
    };
  });

  const aVehicles = new Map(a.vehicles.map((v) => [v.id, v]));
  const vehicles = b.vehicles.map((bv) => {
    const av = aVehicles.get(bv.id);
    if (!av) return bv;
    const snap = Boolean(av.burned) !== Boolean(bv.burned) || dist3(av.pos, bv.pos) > 20;
    return {
      ...bv,
      pos: snap ? bv.pos : lerpVec3(av.pos, bv.pos, t),
      rot: snap ? bv.rot : slerpQuat(av.rot, bv.rot, t),
      speed: lerp(av.speed, bv.speed, t),
    };
  });

  const aOfficers = new Map((a.policeOfficers ?? []).map((o) => [o.id, o]));
  const policeOfficers = (b.policeOfficers ?? []).map((bo) => {
    const ao = aOfficers.get(bo.id);
    if (!ao) return bo;
    const snap = ao.dead !== bo.dead || dist3(ao.pos, bo.pos) > 15;
    return {
      ...bo,
      pos: snap ? bo.pos : lerpVec3(ao.pos, bo.pos, t),
      yaw: snap ? bo.yaw : lerpAngle(ao.yaw, bo.yaw, t),
    };
  });

  const aPedestrians = new Map((a.pedestrians ?? []).map((p) => [p.id, p]));
  const pedestrians = (b.pedestrians ?? []).map((bp) => {
    const ap = aPedestrians.get(bp.id);
    if (!ap) return bp;
    const snap = ap.state !== bp.state || dist3(ap.pos, bp.pos) > 10;
    return {
      ...bp,
      pos: snap ? bp.pos : lerpVec3(ap.pos, bp.pos, t),
      yaw: snap ? bp.yaw : lerpAngle(ap.yaw, bp.yaw, t),
    };
  });

  let timeOfDay = b.timeOfDay ?? a.timeOfDay;
  if (a.timeOfDay !== undefined && b.timeOfDay !== undefined) {
    const diff = b.timeOfDay - a.timeOfDay;
    if (Math.abs(diff) < 0.5) timeOfDay = a.timeOfDay + diff * t;
  }

  return {
    tick: b.tick,
    serverTimeMs: lerp(a.serverTimeMs, b.serverTimeMs, t),
    players,
    vehicles,
    policeOfficers,
    pickups: b.pickups,
    missions: b.missions,
    timeOfDay,
    knockedProps: b.knockedProps ?? a.knockedProps,
    pedestrians,
    stores: b.stores ?? a.stores,
    jewelryStores: b.jewelryStores ?? a.jewelryStores,
    garages: b.garages ?? a.garages,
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

  private timelineOffset(): number | null {
    let minOffset = Infinity;
    let count = 0;
    for (const e of this.buffer) {
      if (e.recvTimeMs <= 0) continue;
      const st = e.snapshot.serverTimeMs;
      if (!Number.isFinite(st) || st <= 0) continue;
      minOffset = Math.min(minOffset, e.recvTimeMs - st);
      count++;
    }
    return count > 0 ? minOffset : null;
  }

  sample(renderTimeMs: number): WorldSnapshot | null {
    if (this.buffer.length === 0) return null;
    if (this.buffer.length === 1) return this.buffer[0].snapshot;

    const offset = this.timelineOffset();
    const localTime = (e: TimedSnapshot): number =>
      offset === null ? e.recvTimeMs : e.snapshot.serverTimeMs + offset;

    const targetTime = renderTimeMs - this.interpDelayMs;
    const last = this.buffer[this.buffer.length - 1];
    if (targetTime >= localTime(last)) {
      return last.snapshot;
    }
    if (targetTime <= localTime(this.buffer[0])) {
      return this.buffer[0].snapshot;
    }

    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      const ta = localTime(a);
      const tb = localTime(b);
      if (targetTime >= ta && targetTime <= tb) {
        const span = tb - ta;
        const t = span > 0 ? (targetTime - ta) / span : 0;
        return interpolateSnapshots(a.snapshot, b.snapshot, t);
      }
    }
    return last.snapshot;
  }
}
