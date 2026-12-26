import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { InputButton } from '../../src/sim/types';

describe('HostSimulation', () => {
  it('assigns seat 0 and seat 1 deterministically on simultaneous vehicle entry', async () => {
    const sim = await HostSimulation.create(777);
    const v0 = sim.getSnapshot().vehicles[0];
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    sim.teleportPlayerForTest('p1', { x: v0.pos.x + 1.5, y: 1.0, z: v0.pos.z });
    sim.teleportPlayerForTest('p2', { x: v0.pos.x - 1.5, y: 1.0, z: v0.pos.z });

    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.setPlayerInput('p2', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();

    const snap = sim.getSnapshot();
    const car = snap.vehicles.find((v) => v.id === v0.id)!;
    expect(car.seats[0]).toBe('p1');
    expect(car.seats[1]).toBe('p2');
    expect(snap.players.find((p) => p.id === 'p1')!.vehicleId).toBe(v0.id);
    expect(snap.players.find((p) => p.id === 'p2')!.vehicleId).toBe(v0.id);
  });

  it('probes clear exit positions so exiting near a building never traps player inside a collider', async () => {
    const sim = await HostSimulation.create(777);
    const b = sim.getCity().buildings[0];
    const v0 = sim.getSnapshot().vehicles[0];
    sim.addPlayer('p1', 'Alice');
    const flushX = b.x + b.width / 2 + 1.1;
    sim.teleportVehicleForTest(v0.id, { x: flushX, y: 1.0, z: b.z });
    sim.teleportPlayerForTest('p1', { x: flushX + 1.5, y: 1.0, z: b.z });

    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    sim.tick();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();

    const p1 = sim.getSnapshot().players.find((p) => p.id === 'p1')!;
    expect(p1.vehicleId).toBeNull();
    expect(sim.isPointClearOfBuildings(p1.pos.x, p1.pos.y, p1.pos.z, 0.4)).toBe(true);
  });

  it('does not spawn a joining player on top of an existing player after someone leaves', async () => {
    const sim = await HostSimulation.create(777);
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    sim.removePlayer('p1');
    sim.addPlayer('p3', 'Cara');
    const snap = sim.getSnapshot();
    const p2 = snap.players.find((p) => p.id === 'p2')!;
    const p3 = snap.players.find((p) => p.id === 'p3')!;
    expect(Math.hypot(p3.pos.x - p2.pos.x, p3.pos.z - p2.pos.z)).toBeGreaterThan(2.5);
  });
});
