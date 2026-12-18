import { describe, it, expect } from 'vitest';
import { normalizeRoomCode, roomCodeToSeed } from '../../src/world/prng';
import { generateCity } from '../../src/world/cityGenerator';
import { WORLD_HALF_EXTENT } from '../../src/sim/constants';

describe('room code normalization & deterministic city', () => {
  it('normalizes mixed-case and whitespace room codes to identical seeds', () => {
    expect(normalizeRoomCode('  gta-99! ')).toBe('GTA99');
    expect(roomCodeToSeed('  ab12cd ')).toBe(roomCodeToSeed('AB12CD'));
  });

  it('generates identical CityData for the same seed', () => {
    const a = generateCity(12345);
    const b = generateCity(12345);
    expect(a).toEqual(b);
  });

  it('produces spec block distribution, road graph, ramps, and spawns inside bounds', () => {
    const city = generateCity(424242);
    expect(city.parks).toHaveLength(2);
    expect(city.ramps.length).toBeGreaterThanOrEqual(4);
    expect(city.roadNodes).toHaveLength(25); // 5x5 intersections
    expect(city.playerSpawns).toHaveLength(8);
    expect(city.vehicleSpawns).toHaveLength(10);
    for (const b of city.buildings) {
      expect(Math.abs(b.x) + b.width / 2).toBeLessThanOrEqual(WORLD_HALF_EXTENT);
      expect(Math.abs(b.z) + b.depth / 2).toBeLessThanOrEqual(WORLD_HALF_EXTENT);
      expect(b.height).toBeGreaterThanOrEqual(10);
      expect(b.height).toBeLessThanOrEqual(34);
    }
  });
});
