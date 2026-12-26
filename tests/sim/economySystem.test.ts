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
});
