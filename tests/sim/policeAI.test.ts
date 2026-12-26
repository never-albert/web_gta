import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { InputButton } from '../../src/sim/types';

describe('Host Police AI', () => {
  it('caps total police units at MAX_POLICE_UNITS (6) and despawns when wanted drops to 0', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    sim.setWantedForTest('p1', 5);
    sim.setWantedForTest('p2', 5);

    for (let i = 0; i < 150; i++) sim.tick(); // 5s
    const snap = sim.getSnapshot();
    const policeCars = snap.vehicles.filter((v) => v.archetype === 'police');
    const totalUnits = policeCars.length + snap.policeOfficers!.length;
    expect(totalUnits).toBeGreaterThan(0);
    expect(totalUnits).toBeLessThanOrEqual(6);

    // Clear wanted -> all AI police despawn
    sim.setWantedForTest('p1', 0);
    sim.setWantedForTest('p2', 0);
    for (let i = 0; i < 60; i++) sim.tick();
    const cleared = sim.getSnapshot();
    expect(cleared.policeOfficers).toHaveLength(0);
    expect(cleared.vehicles.filter((v) => v.archetype === 'police' && !v.seats[0])).toHaveLength(0);
  });

  it('grants +2 stars and detaches AI control when a player steals an active police cruiser', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    sim.setWantedForTest('p1', 1);
    for (let i = 0; i < 300; i++) {
      sim.tick();
      if (sim.getSnapshot().vehicles.some((v) => v.archetype === 'police')) break;
    }

    const cruiser = sim.getSnapshot().vehicles.find((v) => v.archetype === 'police')!;
    expect(cruiser).toBeDefined();
    sim.teleportPlayerForTest('p1', { x: cruiser.pos.x + 1.5, y: 1.0, z: cruiser.pos.z });
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();

    const snap = sim.getSnapshot();
    const p1 = snap.players.find((p) => p.id === 'p1')!;
    expect(p1.vehicleId).toBe(cruiser.id);
    expect(p1.wantedStars).toBe(3); // 1 + 2
    expect(sim.isVehicleAiControlledForTest(cruiser.id)).toBe(false);
  });
});
