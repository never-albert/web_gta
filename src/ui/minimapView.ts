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

  update(snapshot: WorldSnapshot, localPlayerId: string): void {
    const ctx = this.ctx;
    const scale = this.size / (WORLD_HALF_EXTENT * 2);

    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, this.size, this.size);

    // Parks
    ctx.fillStyle = '#166534';
    for (const p of this.city.parks) {
      const [mx, mz] = this.toMap(p.x - p.size / 2, p.z - p.size / 2);
      ctx.fillRect(mx, mz, p.size * scale, p.size * scale);
    }

    // Buildings
    ctx.fillStyle = '#64748b';
    for (const b of this.city.buildings) {
      const [mx, mz] = this.toMap(b.x - b.width / 2, b.z - b.depth / 2);
      ctx.fillRect(mx, mz, b.width * scale, b.depth * scale);
    }

    // Vehicles
    for (const v of snapshot.vehicles) {
      const [vx, vz] = this.toMap(v.pos.x, v.pos.z);
      ctx.fillStyle = v.archetype === 'police' ? '#ef4444' : '#fbbf24';
      ctx.fillRect(vx - 2, vz - 2, 4, 4);
    }

    // Players
    for (const p of snapshot.players) {
      const [px, pz] = this.toMap(p.pos.x, p.pos.z);
      if (p.id === localPlayerId) {
        ctx.save();
        ctx.translate(px, pz);
        ctx.rotate(-p.yaw);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(4, 4);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(px, pz, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  dispose(): void {
    this.canvas.remove();
  }
}
