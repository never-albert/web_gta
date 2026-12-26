import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { PICKUP_RESPAWN_S } from '../../src/sim/constants';

describe('PickupSystem & armor', () => {
  it('spawns health and armor pickups, heals, and respawns after cooldown', async () => {
    const sim = await HostSimulation.create(606);
    sim.addPlayer('p1', 'Alice');
    let snap = sim.getSnapshot();
    const pickups = snap.pickups!;
    expect(pickups.length).toBeGreaterThanOrEqual(6);
    expect(pickups.some((p) => p.kind === 'health')).toBe(true);
    expect(pickups.some((p) => p.kind === 'armor')).toBe(true);

    const health = pickups.find((p) => p.kind === 'health')!;
    sim.damagePlayerForTest('p1', 60, null, 'explosion');
    sim.teleportPlayerForTest('p1', { x: health.pos.x, y: 1, z: health.pos.z });
    sim.drainEvents();
    sim.tick();
    snap = sim.getSnapshot();
    expect(snap.players[0].hp).toBe(80);
    expect(snap.pickups!.find((p) => p.id === health.id)!.active).toBe(false);
    const events = sim.drainEvents().filter((e) => e.type === 'pickup');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'pickup', playerId: 'p1', kind: 'health' });

    sim.teleportPlayerForTest('p1', { x: 0, y: 1, z: 0 });
    for (let i = 0; i < Math.ceil((PICKUP_RESPAWN_S + 0.2) * 30); i++) sim.tick();
    snap = sim.getSnapshot();
    expect(snap.pickups!.find((p) => p.id === health.id)!.active).toBe(true);
  });

  it('grants armor that absorbs 60% of incoming damage', async () => {
    const sim = await HostSimulation.create(606);
    sim.addPlayer('p1', 'Alice');
    const armor = sim.getSnapshot().pickups!.find((p) => p.kind === 'armor')!;
    sim.teleportPlayerForTest('p1', { x: armor.pos.x, y: 1, z: armor.pos.z });
    sim.tick();
    let snap = sim.getSnapshot();
    expect(snap.players[0].armor).toBe(50);
    sim.teleportPlayerForTest('p1', { x: 0, y: 1, z: 0 });
    sim.damagePlayerForTest('p1', 100, null, 'explosion');
    snap = sim.getSnapshot();
    expect(snap.players[0].armor).toBe(0);
    expect(snap.players[0].hp).toBe(50);
  });

  it('does not let dead players collect pickups', async () => {
    const sim = await HostSimulation.create(606);
    sim.addPlayer('p1', 'Alice');
    const health = sim.getSnapshot().pickups!.find((p) => p.kind === 'health')!;
    sim.damagePlayerForTest('p1', 100, null, 'explosion');
    sim.teleportPlayerForTest('p1', { x: health.pos.x, y: 1, z: health.pos.z });
    sim.tick();
    expect(sim.getSnapshot().pickups!.find((p) => p.id === health.id)!.active).toBe(true);
  });
});
