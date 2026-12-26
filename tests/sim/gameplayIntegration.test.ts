import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { InputButton } from '../../src/sim/types';

describe('M2/M3 gameplay integration', () => {
  it('hits another player with pistol fire, consumes ammo, and raises wanted stars', async () => {
    const sim = await HostSimulation.create(100);
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    const snap = sim.getSnapshot();
    const p1 = snap.players.find((p) => p.id === 'p1')!;
    const p2 = snap.players.find((p) => p.id === 'p2')!;
    const yaw = Math.atan2(-(p2.pos.x - p1.pos.x), -(p2.pos.z - p1.pos.z));
    sim.drainEvents();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw, pitch: 0, buttons: InputButton.FIRE, weaponSlot: 0 });
    sim.tick();
    const events = sim.drainEvents();
    expect(events.filter((e) => e.type === 'gunshot')).toHaveLength(1);
    const after = sim.getSnapshot();
    expect(after.players.find((p) => p.id === 'p2')!.hp).toBe(78);
    expect(after.players.find((p) => p.id === 'p1')!.ammo).toBe(11);
    expect(after.players.find((p) => p.id === 'p1')!.wantedStars).toBe(1);
  });

  it('never consumes ammo or emits gunshots while firing from a vehicle seat', async () => {
    const sim = await HostSimulation.create(100);
    sim.addPlayer('p1', 'Alice');
    const v = sim.getSnapshot().vehicles[0];
    sim.teleportPlayerForTest('p1', { x: v.pos.x + 1.5, y: 1.0, z: v.pos.z });
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();
    sim.drainEvents();
    for (let i = 0; i < 10; i++) {
      sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.FIRE, weaponSlot: 0 });
      sim.tick();
    }
    expect(sim.drainEvents().filter((e) => e.type === 'gunshot')).toHaveLength(0);
    const p1 = sim.getSnapshot().players.find((p) => p.id === 'p1')!;
    expect(p1.vehicleId).toBe(v.id);
    expect(p1.ammo).toBe(12);
  });

  it('pursues a wanted player hiding off-road in the park and deploys officers within 16m', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    sim.teleportPlayerForTest('p1', { x: -29, y: 1, z: 29 });
    sim.setWantedForTest('p1', 3);
    for (let i = 0; i < 600; i++) {
      sim.tick();
      if ((sim.getSnapshot().policeOfficers ?? []).length > 0) break;
    }
    for (let i = 0; i < 60; i++) sim.tick();
    const snap = sim.getSnapshot();
    const p1 = snap.players[0];
    const officers = snap.policeOfficers ?? [];
    const policeCars = snap.vehicles.filter((v) => v.archetype === 'police');
    expect(officers.length).toBeGreaterThan(0);
    expect(policeCars.length + officers.length).toBeLessThanOrEqual(6);
    const nearestOfficer = Math.min(
      ...officers.map((o) => Math.hypot(o.pos.x - p1.pos.x, o.pos.z - p1.pos.z)),
    );
    expect(nearestOfficer).toBeLessThan(16);
  });

  it('awards +$75 and +1 wanted star for a police officer takedown', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    sim.setWantedForTest('p1', 1);
    for (let i = 0; i < 600; i++) {
      sim.tick();
      if ((sim.getSnapshot().policeOfficers ?? []).length > 0) break;
    }
    const officer = sim.getSnapshot().policeOfficers![0];
    expect(officer).toBeDefined();
    const px = officer.pos.x + 8;
    const pz = officer.pos.z;
    sim.teleportPlayerForTest('p1', { x: px, y: 1, z: pz });
    const yaw = Math.atan2(-(officer.pos.x - px), -(officer.pos.z - pz));
    sim.drainEvents();
    for (let i = 0; i < 75; i++) {
      sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw, pitch: 0, buttons: InputButton.FIRE, weaponSlot: 2 });
      sim.tick();
    }
    const snap = sim.getSnapshot();
    const p1 = snap.players[0];
    expect(snap.policeOfficers![0].dead).toBe(true);
    expect(p1.cash).toBe(275);
    expect(p1.wantedStars).toBe(2);
  });

  it('kills a seated occupant in a vehicle explosion as a self-kill and respawns the wreck after 15s', async () => {
    const sim = await HostSimulation.create(100);
    sim.addPlayer('p1', 'Alice');
    const v = sim.getSnapshot().vehicles[0];
    sim.teleportPlayerForTest('p1', { x: v.pos.x + 1.5, y: 1.0, z: v.pos.z });
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    sim.damageVehicleForTest(v.id, 500, 'p1', 'shotgun');
    sim.tick();
    let snap = sim.getSnapshot();
    expect(snap.players[0].dead).toBe(true);
    expect(snap.players[0].deaths).toBe(1);
    expect(snap.players[0].frags).toBe(0);
    expect(snap.players[0].cash).toBe(200);
    expect(snap.vehicles.find((x) => x.id === v.id)!.burned).toBe(true);

    for (let i = 0; i < 460; i++) sim.tick();
    snap = sim.getSnapshot();
    const respawned = snap.vehicles.find((x) => x.id === v.id)!;
    expect(respawned.burned).toBe(false);
    expect(respawned.hp).toBe(85);
  });
});
