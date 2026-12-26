import { WORLD_HALF_EXTENT } from '../sim/constants';
import type { WorldSnapshot } from '../sim/types';
import type { CityData } from '../world/cityGenerator';

export class MinimapView {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly city: CityData;
  private readonly size = 160;

  constructor(container: HTMLElement, city: CityData) {
    this.city = city;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    this.canvas.className = 'minimap-canvas';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  private toMap(x: number, z: number): [number, number] {
    const scale = this.size / (WORLD_HALF_EXTENT * 2);
    return [(x + WORLD_HALF_EXTENT) * scale, (z + WORLD_HALF_EXTENT) * scale];
  }

  private toMapClamped(x: number, z: number, margin: number): [number, number] {
    const [mx, mz] = this.toMap(x, z);
    return [
      Math.max(margin, Math.min(this.size - margin, mx)),
      Math.max(margin, Math.min(this.size - margin, mz)),
    ];
  }

  update(snapshot: WorldSnapshot, localPlayerId: string): void {
    const ctx = this.ctx;
    const scale = this.size / (WORLD_HALF_EXTENT * 2);

    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, this.size, this.size);

    const b = this.city.beach;
    const [bx, bz] = this.toMap(b.x - b.width / 2, -WORLD_HALF_EXTENT);
    ctx.fillStyle = '#fde08d';
    ctx.fillRect(bx, bz, b.width * scale, this.size);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(this.size - 8, 0, 8, this.size);

    for (const p of this.city.parks) {
      const [mx, mz] = this.toMap(p.x - p.size / 2, p.z - p.size / 2);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(mx, mz, p.size * scale, p.size * scale);
      if (p.hasPond) {
        const [cx, cz] = this.toMap(p.x, p.z);
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(cx, cz, 7 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const bld of this.city.buildings) {
      const [mx, mz] = this.toMap(bld.x - bld.width / 2, bld.z - bld.depth / 2);
      if (bld.style === 'skyscraper') ctx.fillStyle = '#94a3b8';
      else if (bld.style === 'house') ctx.fillStyle = '#d97706';
      else if (bld.style === 'container') ctx.fillStyle = '#ea580c';
      else if (bld.style === 'commercial') ctx.fillStyle = '#f472b6';
      else ctx.fillStyle = '#64748b';
      ctx.fillRect(mx, mz, bld.width * scale, bld.depth * scale);
    }

    for (const store of snapshot.stores ?? []) {
      const [sx, sz] = this.toMap(store.x, store.z);
      ctx.fillStyle =
        store.cooldown > 0 ? '#64748b' : store.robberyPlayerId !== null ? '#facc15' : '#22c55e';
      ctx.fillRect(sx - 3.5, sz - 3.5, 7, 7);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 3.5, sz - 3.5, 7, 7);
    }

    for (const store of snapshot.jewelryStores ?? []) {
      const [sx, sz] = this.toMapClamped(store.x, store.z, 6);
      ctx.save();
      ctx.translate(sx, sz);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle =
        store.cooldown > 0 ? '#64748b' : store.activePlayerId !== null ? '#fb923c' : '#facc15';
      ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
      ctx.restore();
    }

    for (const garage of snapshot.garages ?? []) {
      const [gx, gz] = this.toMapClamped(garage.x, garage.z, 6);
      ctx.fillStyle = garage.cooldown > 0 ? '#64748b' : '#38bdf8';
      ctx.fillRect(gx - 4, gz - 4, 8, 8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx - 4, gz - 4, 8, 8);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P', gx, gz + 0.5);
    }

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    for (const ped of snapshot.pedestrians ?? []) {
      if (ped.state === 'dead') continue;
      const [px, pz] = this.toMap(ped.pos.x, ped.pos.z);
      ctx.beginPath();
      ctx.arc(px, pz, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const v of snapshot.vehicles) {
      if (v.archetype === 'police') continue;
      const [vx, vz] = this.toMap(v.pos.x, v.pos.z);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(vx - 2, vz - 2, 4, 4);
    }

    for (const pickup of snapshot.pickups ?? []) {
      if (!pickup.active) continue;
      const [px, pz] = this.toMap(pickup.pos.x, pickup.pos.z);
      ctx.fillStyle = pickup.kind === 'health' ? '#22c55e' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, pz, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing red/blue police blips (cruisers + officers) with dark outline for visibility
    const pulse = Math.floor(Date.now() / 180) % 2 === 0;
    const policeColor = pulse ? '#ef4444' : '#3b82f6';
    for (const v of snapshot.vehicles) {
      if (v.archetype !== 'police' || v.burned) continue;
      const [vx, vz] = this.toMapClamped(v.pos.x, v.pos.z, 6);
      ctx.beginPath();
      ctx.arc(vx, vz, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vx, vz, 4.0, 0, Math.PI * 2);
      ctx.fillStyle = policeColor;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    for (const o of snapshot.policeOfficers ?? []) {
      if (o.dead) continue;
      const [ox, oz] = this.toMapClamped(o.pos.x, o.pos.z, 5);
      ctx.beginPath();
      ctx.arc(ox, oz, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox, oz, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = policeColor;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    for (const p of snapshot.players) {
      if (p.id === localPlayerId) continue;
      const [px, pz] = this.toMapClamped(p.pos.x, p.pos.z, 4);
      ctx.fillStyle = p.dead ? '#64748b' : '#22d3ee';
      ctx.beginPath();
      ctx.arc(px, pz, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const localMission = (snapshot.missions ?? []).find((m) => m.playerId === localPlayerId);
    if (localMission && localMission.status === 'active') {
      const target = localMission.checkpoints[localMission.checkpointIndex];
      if (target) {
        const [tx, tz] = this.toMap(target.x, target.z);
        const missionPulse = 1 + Math.sin(Date.now() / 160) * 0.25;
        ctx.save();
        ctx.translate(tx, tz);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        const half = 4 * missionPulse;
        ctx.fillRect(-half, -half, half * 2, half * 2);
        ctx.strokeRect(-half, -half, half * 2, half * 2);
        ctx.restore();
      }
    }

    const local = snapshot.players.find((p) => p.id === localPlayerId);
    if (local) {
      const [px, pz] = this.toMapClamped(local.pos.x, local.pos.z, 6);
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-local.yaw);
      ctx.fillStyle = local.dead ? '#94a3b8' : '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (local.wantedStars > 0) {
        const borderPulse = Math.floor(Date.now() / 220) % 2 === 0;
        ctx.strokeStyle = borderPulse ? '#ef4444' : '#3b82f6';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, this.size - 3, this.size - 3);
      }
    }
  }

  dispose(): void {
    this.canvas.remove();
  }
}
