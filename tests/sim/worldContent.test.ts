import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { WORLD_HALF_EXTENT } from '../../src/sim/constants';

describe('Deterministic world content', () => {
  it('places pickups and mission checkpoints clear of buildings and inside world bounds across seeds', async () => {
    for (const seed of [1, 42, 404, 777, 999, 12345]) {
      const sim = await HostSimulation.create(seed);
      sim.addPlayer('p1', 'Alice');
      const snap = sim.getSnapshot();
      const pickups = snap.pickups ?? [];
      expect(pickups.length).toBeGreaterThanOrEqual(6);
      for (const pickup of pickups) {
        expect(Math.abs(pickup.pos.x)).toBeLessThan(WORLD_HALF_EXTENT);
        expect(Math.abs(pickup.pos.z)).toBeLessThan(WORLD_HALF_EXTENT);
        expect(sim.isPointClearOfBuildings(pickup.pos.x, 1.0, pickup.pos.z, 0.5)).toBe(true);
      }
      const mission = (snap.missions ?? []).find((m) => m.playerId === 'p1');
      expect(mission).toBeDefined();
      for (const cp of mission!.checkpoints) {
        expect(Math.abs(cp.x)).toBeLessThan(WORLD_HALF_EXTENT);
        expect(Math.abs(cp.z)).toBeLessThan(WORLD_HALF_EXTENT);
        expect(sim.isPointClearOfBuildings(cp.x, 1.0, cp.z, 0.5)).toBe(true);
      }
    }
  });
});
