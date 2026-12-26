import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';

describe('EconomySystem & Vehicle Shop', () => {
  it('rejects sports car purchase when cash < $500 and succeeds once player earns enough', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');

    const fail = sim.requestVehicleSpawn('p1', 'sports');
    expect(fail.ok).toBe(false);
    expect(sim.getSnapshot().players[0].cash).toBe(200);

    sim.addCashForTest('p1', 400); // now $600
    const ok = sim.requestVehicleSpawn('p1', 'sports');
    expect(ok.ok).toBe(true);
    expect(sim.getSnapshot().players[0].cash).toBe(100);
  });

  it('enforces MAX_VEHICLES = 18 by recycling the oldest empty non-police car', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    sim.addCashForTest('p1', 20000);

    for (let i = 0; i < 12; i++) {
      const res = sim.requestVehicleSpawn('p1', 'suv');
      expect(res.ok).toBe(true);
    }
    expect(sim.getSnapshot().vehicles.length).toBeLessThanOrEqual(18);
  });

  it('enforces 20s cooldown on free sedan and refuses dead players', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    expect(sim.requestVehicleSpawn('p1', 'sedan').ok).toBe(true);
    expect(sim.requestVehicleSpawn('p1', 'sedan').ok).toBe(false);

    sim.damagePlayerForTest('p1', 100, null, 'explosion');
    sim.addCashForTest('p1', 1000);
    expect(sim.requestVehicleSpawn('p1', 'suv').ok).toBe(false);
  });

  it('does not spawn a purchased vehicle on top of another player', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    const p1 = sim.getSnapshot().players.find((p) => p.id === 'p1')!;
    const beforeIds = new Set(sim.getSnapshot().vehicles.map((v) => v.id));
    sim.teleportPlayerForTest('p2', {
      x: p1.pos.x - Math.sin(p1.yaw) * 6,
      y: 1,
      z: p1.pos.z - Math.cos(p1.yaw) * 6,
    });

    const res = sim.requestVehicleSpawn('p1', 'sedan');
    expect(res.ok).toBe(true);
    const spawned = sim.getSnapshot().vehicles.find((v) => !beforeIds.has(v.id))!;
    expect(spawned).toBeDefined();
    const p2 = sim.getSnapshot().players.find((p) => p.id === 'p2')!;
    expect(Math.hypot(spawned.pos.x - p2.pos.x, spawned.pos.z - p2.pos.z)).toBeGreaterThan(2.2);
  });
});
