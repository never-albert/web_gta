import { describe, it, expect } from 'vitest';
import {
  SIM_HZ,
  DT,
  GRID_BLOCKS,
  BLOCK_SIZE,
  ROAD_WIDTH,
  CELL_STRIDE,
  WORLD_HALF_EXTENT,
  VEHICLE_ARCHETYPES,
} from '../../src/sim/constants';

describe('sim constants', () => {
  it('matches spec world geometry and tick rates', () => {
    expect(SIM_HZ).toBe(30);
    expect(DT).toBeCloseTo(1 / 30, 6);
    expect(GRID_BLOCKS).toBe(4);
    expect(CELL_STRIDE).toBe(BLOCK_SIZE + ROAD_WIDTH);
    expect(WORLD_HALF_EXTENT).toBe((GRID_BLOCKS * CELL_STRIDE + ROAD_WIDTH) / 2);
  });

  it('defines all four vehicle archetypes with spec max speeds and costs', () => {
    expect(VEHICLE_ARCHETYPES.sedan).toMatchObject({ maxSpeed: 28, maxHp: 100, cost: 0 });
    expect(VEHICLE_ARCHETYPES.sports).toMatchObject({ maxSpeed: 40, maxHp: 85, cost: 500 });
    expect(VEHICLE_ARCHETYPES.suv).toMatchObject({ maxSpeed: 24, maxHp: 160, cost: 350 });
    expect(VEHICLE_ARCHETYPES.police).toMatchObject({ maxSpeed: 34, maxHp: 130 });
  });
});
