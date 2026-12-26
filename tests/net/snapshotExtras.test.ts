import { describe, it, expect } from 'vitest';
import { SnapshotBuffer } from '../../src/net/snapshotBuffer';
import type { WorldSnapshot } from '../../src/sim/types';

describe('SnapshotBuffer M4 fields', () => {
  it('preserves pickups, missions, and timeOfDay while interpolating snapshots', () => {
    const buf = new SnapshotBuffer(100);
    const base: WorldSnapshot = {
      tick: 1,
      serverTimeMs: 1000,
      players: [],
      vehicles: [],
      pickups: [{ id: 'pickup_1', kind: 'health', pos: { x: 1, y: 1, z: 2 }, active: true, respawnTimer: 0 }],
      missions: [
        {
          playerId: 'p1',
          type: 'courier',
          title: 'Courier Run',
          checkpoints: [{ x: 10, y: 1, z: 10 }],
          checkpointIndex: 0,
          timeLeft: 50,
          reward: 250,
          status: 'active',
          cooldown: 0,
        },
      ],
      timeOfDay: 0.2,
    };
    const next: WorldSnapshot = { ...base, tick: 2, serverTimeMs: 1100, timeOfDay: 0.21 };
    buf.push(base, 1000);
    buf.push(next, 1100);
    const sampled = buf.sample(1150)!;
    expect(sampled.pickups).toHaveLength(1);
    expect(sampled.missions).toHaveLength(1);
    expect(sampled.missions![0].title).toBe('Courier Run');
    expect(sampled.timeOfDay).toBeCloseTo(0.21, 5);
  });
});
