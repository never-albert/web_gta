import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { DAY_LENGTH_S, START_TIME_OF_DAY } from '../../src/sim/constants';

describe('Day/night cycle', () => {
  it('advances timeOfDay deterministically and wraps after a full day', async () => {
    const sim = await HostSimulation.create(707);
    const start = sim.getSnapshot().timeOfDay!;
    expect(start).toBeCloseTo(START_TIME_OF_DAY, 5);
    sim.tick();
    const afterOne = sim.getSnapshot().timeOfDay!;
    expect(afterOne).toBeGreaterThan(start);
    expect(afterOne - start).toBeCloseTo(1 / 30 / DAY_LENGTH_S, 6);
    const ticks = Math.ceil(DAY_LENGTH_S * 30);
    for (let i = 0; i < ticks; i++) sim.tick();
    const wrapped = sim.getSnapshot().timeOfDay!;
    expect(wrapped).toBeGreaterThanOrEqual(0);
    expect(wrapped).toBeLessThan(1);
    expect(wrapped).toBeCloseTo(afterOne, 2);
  });
});
