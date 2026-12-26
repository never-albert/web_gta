import { describe, it, expect } from 'vitest';
import {
  PEDESTRIAN_RESPAWN_S,
  POLICE_SPAWN_MIN_DIST,
  STORE_ROBBERY_COOLDOWN_S,
  STORE_ROBBERY_REWARD,
  STORE_ROBBERY_TIME_S,
} from '../../src/sim/constants';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { InputButton } from '../../src/sim/types';
import { interpolateSnapshots } from '../../src/net/snapshotBuffer';
import type { WorldSnapshot } from '../../src/sim/types';

function holdInteract(sim: HostSimulation, ticks: number): void {
  sim.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    yaw: 0,
    pitch: 0,
    buttons: InputButton.INTERACT,
    weaponSlot: 0,
  });
  for (let i = 0; i < ticks; i++) sim.tick();
}

describe('24/7 stores, robbery, pedestrians and police response', () => {
  it('generates 24/7 stores and exposes them in snapshots', async () => {
    const sim = await HostSimulation.create(200);
    const snap = sim.getSnapshot();
    const stores = snap.stores ?? [];
    expect(stores.length).toBeGreaterThanOrEqual(3);
    for (const store of stores) {
      expect(store.name).toContain('24/7');
      expect(store.cooldown).toBe(0);
      expect(store.robberyProgress).toBe(0);
      expect(store.robberyPlayerId).toBeNull();
    }
    const signs = sim.getCity().buildings.filter((b) => b.signText === '24/7 MART');
    expect(signs.length).toBeGreaterThanOrEqual(3);
  });

  it('robs a store by holding interact, awards cash and wanted stars, then cools down', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().stores![0];
    sim.teleportPlayerForTest('p1', { x: store.x, y: 1, z: store.z });
    sim.drainEvents();

    holdInteract(sim, Math.ceil(STORE_ROBBERY_TIME_S * 30) + 2);
    let snap = sim.getSnapshot();
    const p1 = snap.players[0];
    expect(p1.cash).toBe(200 + STORE_ROBBERY_REWARD);
    expect(p1.wantedStars).toBe(2);
    const robbed = snap.stores!.find((s) => s.id === store.id)!;
    expect(robbed.cooldown).toBeGreaterThan(0);
    expect(robbed.robberyProgress).toBe(0);
    expect(robbed.robberyPlayerId).toBeNull();
    const events = sim.drainEvents().filter((e) => e.type === 'store_robbery');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'store_robbery',
      playerId: 'p1',
      playerName: 'Alice',
      storeId: store.id,
      reward: STORE_ROBBERY_REWARD,
    });

    // Holding interact during cooldown does nothing
    holdInteract(sim, 60);
    expect(sim.getSnapshot().players[0].cash).toBe(200 + STORE_ROBBERY_REWARD);

    // Clear wanted so police do not interfere while waiting out the cooldown
    sim.setWantedForTest('p1', 0);
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    for (let i = 0; i < Math.ceil((STORE_ROBBERY_COOLDOWN_S + 0.5) * 30); i++) sim.tick();
    snap = sim.getSnapshot();
    expect(snap.stores!.find((s) => s.id === store.id)!.cooldown).toBe(0);

    holdInteract(sim, Math.ceil(STORE_ROBBERY_TIME_S * 30) + 2);
    expect(sim.getSnapshot().players[0].cash).toBe(200 + STORE_ROBBERY_REWARD * 2);
  });

  it('resets robbery progress when the player stops holding interact', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().stores![0];
    sim.teleportPlayerForTest('p1', { x: store.x, y: 1, z: store.z });
    holdInteract(sim, 30);
    let current = sim.getSnapshot().stores!.find((s) => s.id === store.id)!;
    expect(current.robberyPlayerId).toBe('p1');
    expect(current.robberyProgress).toBeGreaterThan(0.5);

    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    sim.tick();
    current = sim.getSnapshot().stores!.find((s) => s.id === store.id)!;
    expect(current.robberyPlayerId).toBeNull();
    expect(current.robberyProgress).toBe(0);
    expect(sim.getSnapshot().players[0].cash).toBe(200);
  });

  it('spawns a lively crowd of pedestrians that walk, flee from gunfire, and can be shot', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    let snap = sim.getSnapshot();
    const peds = snap.pedestrians ?? [];
    expect(peds.length).toBeGreaterThanOrEqual(40);
    expect(peds.every((p) => p.state === 'walk')).toBe(true);

    const startPositions = new Map(peds.map((p) => [p.id, { ...p.pos }]));
    for (let i = 0; i < 60; i++) sim.tick();
    snap = sim.getSnapshot();
    const movedCount = snap.pedestrians!.filter((p) => {
      const start = startPositions.get(p.id)!;
      return Math.hypot(p.pos.x - start.x, p.pos.z - start.z) > 0.5;
    }).length;
    expect(movedCount).toBeGreaterThan(20);

    // Fire a pistol away from a nearby pedestrian: they should panic and flee
    const target = snap.pedestrians![0];
    sim.teleportPlayerForTest('p1', { x: target.pos.x + 5, y: 1, z: target.pos.z });
    sim.drainEvents();
    sim.setPlayerInput('p1', {
      moveX: 0,
      moveZ: 0,
      yaw: -Math.PI / 2,
      pitch: 0,
      buttons: InputButton.FIRE,
      weaponSlot: 0,
    });
    sim.tick();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: -Math.PI / 2, pitch: 0, buttons: 0, weaponSlot: 0 });
    const afterShot = sim.getSnapshot().pedestrians!.find((p) => p.id === target.id)!;
    expect(afterShot.state).toBe('flee');

    // Shoot the pedestrian until dead: wanted +1 and killfeed entry
    const ped = sim.getSnapshot().pedestrians!.find((p) => p.state !== 'dead')!;
    const px = ped.pos.x + 6;
    const pz = ped.pos.z;
    sim.teleportPlayerForTest('p1', { x: px, y: 1, z: pz });
    const yaw = Math.atan2(-(ped.pos.x - px), -(ped.pos.z - pz));
    sim.setWantedForTest('p1', 0);
    sim.drainEvents();
    for (let i = 0; i < 60; i++) {
      sim.setPlayerInput('p1', {
        moveX: 0,
        moveZ: 0,
        yaw,
        pitch: 0,
        buttons: i % 12 < 2 ? InputButton.FIRE : 0,
        weaponSlot: 0,
      });
      sim.tick();
      if (sim.getSnapshot().pedestrians!.find((p) => p.id === ped.id)!.state === 'dead') break;
    }
    snap = sim.getSnapshot();
    expect(snap.pedestrians!.find((p) => p.id === ped.id)!.state).toBe('dead');
    expect(snap.players[0].wantedStars).toBeGreaterThanOrEqual(1);
    const killfeed = sim.drainEvents().filter((e) => e.type === 'killfeed');
    expect(killfeed.some((e) => e.type === 'killfeed' && e.victimName === 'Pedestrian')).toBe(true);

    // Dead pedestrians respawn after the timer
    sim.setWantedForTest('p1', 0);
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    for (let i = 0; i < Math.ceil((PEDESTRIAN_RESPAWN_S + 0.5) * 30); i++) sim.tick();
    expect(sim.getSnapshot().pedestrians!.find((p) => p.id === ped.id)!.state).toBe('walk');
  });

  it('prioritizes store robbery over entering a nearby vehicle', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().stores![0];
    const v = sim.getSnapshot().vehicles[0];
    sim.teleportVehicleForTest(v.id, { x: store.x + 1.5, y: 0.9, z: store.z });
    sim.teleportPlayerForTest('p1', { x: store.x, y: 1, z: store.z });
    holdInteract(sim, 5);
    const snap = sim.getSnapshot();
    expect(snap.players[0].vehicleId).toBeNull();
    expect(snap.stores!.find((s) => s.id === store.id)!.robberyPlayerId).toBe('p1');
  });

  it('kills pedestrians hit by a moving vehicle', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const ped = sim.getSnapshot().pedestrians![0];
    const v = sim.getSnapshot().vehicles[0];
    const fx = -Math.sin(ped.yaw);
    const fz = -Math.cos(ped.yaw);
    const vx = ped.pos.x - fx * 9;
    const vz = ped.pos.z - fz * 9;
    const vehYaw = Math.atan2(fx, fz);
    sim.teleportVehicleForTest(v.id, { x: vx, y: 0.9, z: vz }, vehYaw);
    sim.teleportPlayerForTest('p1', { x: vx + 1.5, y: 1, z: vz });
    sim.setPlayerInput('p1', {
      moveX: 0,
      moveZ: 0,
      yaw: 0,
      pitch: 0,
      buttons: InputButton.INTERACT,
      weaponSlot: 0,
    });
    sim.tick();
    expect(sim.getSnapshot().players[0].vehicleId).toBe(v.id);
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    let dead = false;
    for (let i = 0; i < 120; i++) {
      sim.tick();
      if (sim.getSnapshot().pedestrians!.find((p) => p.id === ped.id)!.state === 'dead') {
        dead = true;
        break;
      }
    }
    expect(dead).toBe(true);
  });

  it('delays police response and spawns cruisers far from the player', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    const player = sim.getSnapshot().players[0];
    sim.setWantedForTest('p1', 1);

    for (let i = 0; i < 90; i++) sim.tick();
    expect(sim.getSnapshot().vehicles.filter((v) => v.archetype === 'police')).toHaveLength(0);

    let spawnedAtTick = -1;
    let spawnDistance = 0;
    for (let i = 0; i < 400; i++) {
      sim.tick();
      const cruiser = sim.getSnapshot().vehicles.find((v) => v.archetype === 'police');
      if (cruiser) {
        spawnedAtTick = i + 91;
        spawnDistance = Math.hypot(cruiser.pos.x - player.pos.x, cruiser.pos.z - player.pos.z);
        break;
      }
    }
    expect(spawnedAtTick).toBeGreaterThan(180);
    expect(spawnDistance).toBeGreaterThanOrEqual(POLICE_SPAWN_MIN_DIST - 15);
  });

  it('regenerates player health slowly after avoiding damage', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    sim.damagePlayerForTest('p1', 50, null, 'explosion');
    expect(sim.getSnapshot().players[0].hp).toBe(50);
    for (let i = 0; i < 180; i++) sim.tick();
    expect(sim.getSnapshot().players[0].hp).toBe(50);
    for (let i = 0; i < 300; i++) sim.tick();
    const hp = sim.getSnapshot().players[0].hp;
    expect(hp).toBeGreaterThan(65);
    expect(hp).toBeLessThanOrEqual(75);
  });

  it('interpolates pedestrians and preserves stores in snapshots', () => {
    const base: WorldSnapshot = {
      tick: 1,
      serverTimeMs: 1000,
      players: [],
      vehicles: [],
      pedestrians: [{ id: 'ped_1', pos: { x: 0, y: 1, z: 0 }, yaw: 0, state: 'walk', color: 0xff0000 }],
      stores: [
        {
          id: 'store_1',
          name: '24/7 Mart',
          x: 10,
          z: 10,
          cooldown: 0,
          robberyProgress: 0,
          robberyPlayerId: null,
        },
      ],
    };
    const next: WorldSnapshot = {
      ...base,
      tick: 2,
      serverTimeMs: 1100,
      pedestrians: [{ id: 'ped_1', pos: { x: 10, y: 1, z: 0 }, yaw: 0, state: 'walk', color: 0xff0000 }],
    };
    const mid = interpolateSnapshots(base, next, 0.5);
    expect(mid.pedestrians![0].pos.x).toBeCloseTo(5, 5);
    expect(mid.stores).toHaveLength(1);
    expect(mid.stores![0].name).toBe('24/7 Mart');
  });
});
