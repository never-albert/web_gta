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
    const next: WorldSnapshot = {
      ...base,
      tick: 2,
      serverTimeMs: 1100,
      timeOfDay: 0.21,
      knockedProps: ['street_0_lamp'],
    };
    buf.push(base, 1000);
    buf.push(next, 1100);
    const sampled = buf.sample(1150)!;
    expect(sampled.pickups).toHaveLength(1);
    expect(sampled.missions).toHaveLength(1);
    expect(sampled.missions![0].title).toBe('Courier Run');
    expect(sampled.timeOfDay).toBeCloseTo(0.205, 5);
    expect(sampled.knockedProps).toEqual(['street_0_lamp']);
  });

  it('snaps instead of sliding when a player respawns or teleports', () => {
    const buf = new SnapshotBuffer(100);
    const make = (x: number, dead: boolean): WorldSnapshot => ({
      tick: 1,
      serverTimeMs: 1000,
      players: [
        {
          id: 'p1',
          name: 'A',
          pos: { x, y: 1, z: 0 },
          yaw: 0,
          hp: dead ? 0 : 100,
          vehicleId: null,
          seatIndex: null,
          speed: 0,
          color: 0,
          weaponSlot: 0,
          ammo: 12,
          reloading: false,
          dead,
          respawnTimer: 0,
          cash: 200,
          frags: 0,
          deaths: 0,
          wantedStars: 0,
          armor: 0,
        },
      ],
      vehicles: [],
    });
    buf.push(make(0, true), 1000);
    buf.push(make(50, false), 1100);
    const sampled = buf.sample(1150)!;
    expect(sampled.players[0].pos.x).toBe(50);
  });

  it('interpolates on host server timestamps so network jitter does not distort motion speed', () => {
    const buf = new SnapshotBuffer(100);
    const make = (serverTimeMs: number, x: number): WorldSnapshot => ({
      tick: 1,
      serverTimeMs,
      players: [],
      vehicles: [
        {
          id: 'v1',
          archetype: 'sedan',
          pos: { x, y: 0, z: 0 },
          rot: { x: 0, y: 0, z: 0, w: 1 },
          speed: 10,
          hp: 100,
          seats: [null, null],
        },
      ],
    });
    buf.push(make(1000, 0), 1010);
    buf.push(make(1033, 10), 1090);
    buf.push(make(1066, 20), 1100);
    buf.push(make(1100, 30), 1110);

    const a = buf.sample(1150)!.vehicles[0].pos.x;
    const b = buf.sample(1183)!.vehicles[0].pos.x;
    expect(b - a).toBeGreaterThan(9.5);
    expect(b - a).toBeLessThan(10.5);
  });
});
