import { describe, it, expect } from 'vitest';
import { sanitizePlayerInput } from '../../src/net/protocol';
import { SnapshotBuffer } from '../../src/net/snapshotBuffer';
import { MockTransportHub } from '../../src/net/transport';
import { RoomSession } from '../../src/net/roomSession';

describe('protocol sanitization, interpolation & P2P RoomSession', () => {
  it('sanitizes NaN and out-of-range remote PlayerInput without throwing', () => {
    const clean = sanitizePlayerInput({
      moveX: Number.NaN,
      moveZ: 99,
      yaw: Number.POSITIVE_INFINITY,
      pitch: -50,
      buttons: 0xffff,
      weaponSlot: 99,
    });
    expect(clean.moveX).toBe(0);
    expect(clean.moveZ).toBe(1);
    expect(clean.yaw).toBe(0);
    expect(clean.pitch).toBeGreaterThanOrEqual(-Math.PI / 2);
    expect(clean.weaponSlot).toBe(2);
  });

  it('interpolates vehicle position smoothly between buffered snapshots', () => {
    const buf = new SnapshotBuffer(100);
    const base = {
      tick: 1,
      serverTimeMs: 1000,
      players: [],
      vehicles: [
        {
          id: 'v1',
          archetype: 'sedan' as const,
          pos: { x: 0, y: 0, z: 0 },
          rot: { x: 0, y: 0, z: 0, w: 1 },
          speed: 10,
          hp: 100,
          seats: [null, null] as [null, null],
        },
      ],
    };
    const next = {
      ...base,
      tick: 2,
      serverTimeMs: 1100,
      vehicles: [{ ...base.vehicles[0], pos: { x: 10, y: 0, z: 0 } }],
    };
    buf.push(base, 1000);
    buf.push(next, 1100);
    const sampled = buf.sample(1150)!;
    expect(sampled.vehicles[0].pos.x).toBeCloseTo(5, 2);
  });

  it('connects Host and Peer via MockTransportHub and detects host timeout > 5000ms', async () => {
    const hub = new MockTransportHub();
    const host = await RoomSession.createHost('gta 42', 'HostUser', hub.createTransport('host-peer'));
    const peer = await RoomSession.joinPeer('GTA42', 'GuestUser', hub.createTransport('guest-peer'));

    host.update(1000);
    host.update(1060);
    peer.update(1060);

    expect(peer.getStatus()).toBe('connected');
    expect(peer.getCitySeed()).toBe(host.getCitySeed());

    peer.update(6200);
    expect(peer.getStatus()).toBe('host_disconnected');

    host.destroy();
    peer.destroy();
  });
});
