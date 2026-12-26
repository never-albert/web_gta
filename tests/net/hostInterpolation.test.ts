import { describe, it, expect } from 'vitest';
import { MockTransportHub } from '../../src/net/transport';
import { RoomSession } from '../../src/net/roomSession';

describe('Host render interpolation', () => {
  it('renders smooth per-frame movement instead of 30 Hz steps', async () => {
    const hub = new MockTransportHub();
    const host = await RoomSession.createHost('SMOOTH', 'Host', hub.createTransport('h1'));
    host.setLocalInput({ moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    let now = 1000;
    const positions: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 90; i++) {
      now += 1000 / 60;
      host.update(now);
      const snap = host.getRenderSnapshot(now)!;
      const p = snap.players.find((pl) => pl.id === 'h1')!;
      positions.push({ x: p.pos.x, z: p.pos.z });
    }
    const steps: number[] = [];
    for (let i = 25; i < positions.length; i++) {
      steps.push(
        Math.hypot(positions[i].x - positions[i - 1].x, positions[i].z - positions[i - 1].z),
      );
    }
    expect(steps.every((s) => s > 0.02)).toBe(true);
    const maxStep = Math.max(...steps);
    const minStep = Math.min(...steps);
    expect(maxStep / minStep).toBeLessThan(2.2);
    host.destroy();
  });
});
