import { describe, it, expect } from 'vitest';
import { generateCity } from '../../src/world/cityGenerator';
import { findRoadPath } from '../../src/world/pathfinding';
import { WantedSystem } from '../../src/sim/wantedSystem';

describe('RoadPathfinder & WantedSystem', () => {
  it('finds a valid multi-hop path across the 5x5 road intersection graph', () => {
    const city = generateCity(303);
    const path = findRoadPath(city.roadNodes, { x: -110, y: 0, z: -110 }, { x: 110, y: 0, z: 110 });
    expect(path.length).toBeGreaterThanOrEqual(4);
    expect(path[path.length - 1]).toEqual({ x: 110, y: 0, z: 110 });
  });

  it('clamps stars to 0..5, resets on death, and decays after 20s without nearby police', () => {
    const ws = new WantedSystem();
    ws.recordCrime('p1', 'murder');
    expect(ws.getStars('p1')).toBe(2);
    ws.recordCrime('p1', 'police_car_theft');
    expect(ws.getStars('p1')).toBe(4);
    ws.recordCrime('p1', 'police_kill');
    ws.recordCrime('p1', 'police_kill');
    expect(ws.getStars('p1')).toBe(5);

    // Police within 45m pauses decay
    let res = ws.tick(25, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 30, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(5);
    expect(res.evadedPlayerIds).toHaveLength(0);

    // Police far away (> 45m): 20s drops 1 star; resetWanted drops straight to 0
    ws.tick(20.1, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 100, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(4);

    ws.resetWanted('p1');
    expect(ws.getStars('p1')).toBe(0);

    // Single star evasion triggers evasion reward
    ws.recordCrime('p1', 'assault');
    expect(ws.getStars('p1')).toBe(1);
    res = ws.tick(20.1, new Map([['p1', { x: 0, y: 0, z: 0 }]]), []);
    expect(ws.getStars('p1')).toBe(0);
    expect(res.evadedPlayerIds).toEqual(['p1']);
  });
});
