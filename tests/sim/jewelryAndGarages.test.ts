import { describe, it, expect } from 'vitest';
import {
  EVASION_REWARD,
  GARAGE_RESPRAY_COST,
  JEWELRY_CASE_REWARD,
  JEWELRY_COOLDOWN_S,
  VEHICLE_ARCHETYPES,
} from '../../src/sim/constants';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { WantedSystem } from '../../src/sim/wantedSystem';
import { InputButton, type WorldSnapshot } from '../../src/sim/types';
import { interpolateSnapshots } from '../../src/net/snapshotBuffer';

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

function releaseInteract(sim: HostSimulation): void {
  sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
}

describe('Vangelico jewelry heist, Pay n Spray respray, and far-distance evasion', () => {
  it('generates a Vangelico jewelry store with three display cases and Pay n Spray garages', async () => {
    const sim = await HostSimulation.create(200);
    const city = sim.getCity();
    expect(city.jewelryStores).toHaveLength(1);
    expect(city.jewelryStores![0].cases).toHaveLength(3);
    expect(city.buildings.some((b) => b.signText === 'VANGELICO')).toBe(true);
    expect(city.garages?.length).toBeGreaterThanOrEqual(3);

    const snap = sim.getSnapshot();
    expect(snap.jewelryStores).toHaveLength(1);
    expect(snap.jewelryStores![0].cases).toHaveLength(3);
    expect(snap.jewelryStores![0].cases.every((c) => !c.smashed)).toBe(true);
    expect(snap.jewelryStores![0].cooldown).toBe(0);
    expect(snap.garages).toHaveLength(city.garages!.length);
    for (const g of snap.garages!) {
      expect(sim.isPointClearOfObstacles(g.x, 1, g.z, 1.5)).toBe(true);
    }
  });

  it('robs the jewelry store by holding interact through three cases, then cools down', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().jewelryStores![0];
    sim.teleportPlayerForTest('p1', { x: store.x, y: 1, z: store.z });
    sim.drainEvents();

    holdInteract(sim, 200);
    releaseInteract(sim);
    let snap = sim.getSnapshot();
    expect(snap.players[0].cash).toBe(200 + JEWELRY_CASE_REWARD * 3);
    expect(snap.players[0].wantedStars).toBe(3);
    let js = snap.jewelryStores![0];
    expect(js.cases.every((c) => c.smashed)).toBe(true);
    expect(js.cooldown).toBeGreaterThan(0);
    expect(js.activePlayerId).toBeNull();
    const events = sim.drainEvents().filter((e) => e.type === 'jewelry_heist');
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.caseIndex)).toEqual([0, 1, 2]);
    expect(events.map((e) => e.reward)).toEqual([500, 500, 500]);
    expect(events.map((e) => e.completed)).toEqual([false, false, true]);
    expect(events[2].casesSmashed).toBe(3);
    expect(events[2].casesTotal).toBe(3);

    sim.setWantedForTest('p1', 0);
    for (let i = 0; i < Math.ceil((JEWELRY_COOLDOWN_S + 0.5) * 30); i++) sim.tick();
    snap = sim.getSnapshot();
    js = snap.jewelryStores![0];
    expect(js.cooldown).toBe(0);
    expect(js.cases.every((c) => !c.smashed)).toBe(true);
  });

  it('resets jewelry case progress when the player releases interact', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().jewelryStores![0];
    sim.teleportPlayerForTest('p1', { x: store.x, y: 1, z: store.z });
    holdInteract(sim, 30);
    let js = sim.getSnapshot().jewelryStores![0];
    expect(js.activePlayerId).toBe('p1');
    expect(js.caseProgress).toBeGreaterThan(0.5);

    releaseInteract(sim);
    sim.tick();
    js = sim.getSnapshot().jewelryStores![0];
    expect(js.activePlayerId).toBeNull();
    expect(js.caseProgress).toBe(0);
    expect(sim.getSnapshot().players[0].cash).toBe(200);
  });

  it('smashes a jewelry display case with gunfire and awards loot', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const store = sim.getSnapshot().jewelryStores![0];
    const target = store.cases[0];
    const px = target.x;
    const pz = target.z + 6;
    sim.teleportPlayerForTest('p1', { x: px, y: 1, z: pz });
    const yaw = Math.atan2(-(target.x - px), -(target.z - pz));
    sim.drainEvents();
    sim.setPlayerInput('p1', {
      moveX: 0,
      moveZ: 0,
      yaw,
      pitch: 0,
      buttons: InputButton.FIRE,
      weaponSlot: 0,
    });
    sim.tick();
    releaseInteract(sim);

    const snap = sim.getSnapshot();
    const js = snap.jewelryStores![0];
    expect(js.cases[0].smashed).toBe(true);
    expect(snap.players[0].cash).toBe(200 + JEWELRY_CASE_REWARD);
    expect(snap.players[0].wantedStars).toBe(1);
    const events = sim.drainEvents().filter((e) => e.type === 'jewelry_heist');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      caseIndex: 0,
      reward: JEWELRY_CASE_REWARD,
      casesSmashed: 1,
      casesTotal: 3,
      completed: false,
    });
  });

  it('resets wanted by respraying a vehicle at Pay n Spray and keeps the player in the car', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const garage = sim.getSnapshot().garages![0];
    const vehicle = sim.getSnapshot().vehicles.find((v) => v.archetype !== 'police')!;
    sim.setWantedForTest('p1', 3);
    sim.teleportVehicleForTest(vehicle.id, { x: garage.x, y: 0.9, z: garage.z }, 0);
    sim.teleportPlayerForTest('p1', { x: garage.x + 1.5, y: 1, z: garage.z });
    holdInteract(sim, 1);
    expect(sim.getSnapshot().players[0].vehicleId).toBe(vehicle.id);
    sim.drainEvents();

    let resprayed = false;
    for (let i = 0; i < 60; i++) {
      sim.tick();
      if (sim.getSnapshot().players[0].cash < 200) {
        resprayed = true;
        break;
      }
    }
    releaseInteract(sim);
    expect(resprayed).toBe(true);
    const snap = sim.getSnapshot();
    const p1 = snap.players[0];
    const veh = snap.vehicles.find((v) => v.id === vehicle.id)!;
    expect(p1.cash).toBe(200 - GARAGE_RESPRAY_COST);
    expect(p1.wantedStars).toBe(0);
    expect(p1.vehicleId).toBe(vehicle.id);
    expect(veh.color).toBeDefined();
    expect(veh.color).not.toBe(VEHICLE_ARCHETYPES[vehicle.archetype].color);
    const events = sim.drainEvents().filter((e) => e.type === 'vehicle_resprayed');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      playerId: 'p1',
      vehicleId: vehicle.id,
      garageId: garage.id,
      cost: GARAGE_RESPRAY_COST,
      clearedWanted: true,
    });

    // F inside the garage zone does not exit the car; once outside the zone it does
    sim.tick();
    holdInteract(sim, 1);
    expect(sim.getSnapshot().players[0].vehicleId).toBe(vehicle.id);
    releaseInteract(sim);
    sim.tick();
    sim.teleportVehicleForTest(vehicle.id, { x: garage.x + 15, y: 0.9, z: garage.z }, 0);
    sim.tick();
    holdInteract(sim, 1);
    expect(sim.getSnapshot().players[0].vehicleId).toBeNull();
  });

  it('resets wanted after staying far away from police for several seconds', () => {
    const ws = new WantedSystem();
    ws.recordCrime('p1', 'murder');
    ws.recordCrime('p1', 'store_robbery');
    expect(ws.getStars('p1')).toBe(4);

    // 100m is not far enough: only the 20s decay applies
    ws.tick(6.1, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 100, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(4);

    // 130m for 6+ seconds resets all stars
    const res = ws.tick(6.1, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 130, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(0);
    expect(res.evadedPlayerIds).toEqual(['p1']);

    // Just under the far-evasion timer does not reset
    ws.recordCrime('p1', 'assault');
    ws.tick(5.9, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 130, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(1);
    ws.tick(0.2, new Map([['p1', { x: 0, y: 0, z: 0 }]]), [{ x: 130, y: 0, z: 0 }]);
    expect(ws.getStars('p1')).toBe(0);
  });

  it('emits wanted_evaded and pays the evasion reward when the player escapes far from police', async () => {
    const sim = await HostSimulation.create(404);
    sim.addPlayer('p1', 'Alice');
    sim.setWantedForTest('p1', 1);
    for (let i = 0; i < 300; i++) {
      sim.tick();
      if (sim.getSnapshot().vehicles.some((v) => v.archetype === 'police')) break;
    }
    sim.drainEvents();
    const corners = [
      { x: -115, z: -115 },
      { x: 115, z: -115 },
      { x: -115, z: 115 },
      { x: 115, z: 115 },
    ];
    for (let i = 0; i < 240; i++) {
      const snap = sim.getSnapshot();
      const pts = [
        ...snap.vehicles.filter((v) => v.archetype === 'police').map((v) => v.pos),
        ...(snap.policeOfficers ?? []).map((o) => o.pos),
      ];
      let best = corners[0];
      let bestD = -1;
      for (const c of corners) {
        const d = pts.length
          ? Math.min(...pts.map((p) => Math.hypot(p.x - c.x, p.z - c.z)))
          : 999;
        if (d > bestD) {
          bestD = d;
          best = c;
        }
      }
      sim.teleportPlayerForTest('p1', { x: best.x, y: 1, z: best.z });
      sim.tick();
      if (sim.getSnapshot().players[0].wantedStars === 0) break;
    }
    const snap = sim.getSnapshot();
    expect(snap.players[0].wantedStars).toBe(0);
    expect(snap.players[0].cash).toBe(200 + EVASION_REWARD);
    expect(sim.drainEvents().some((e) => e.type === 'wanted_evaded')).toBe(true);
  });

  it('preserves jewelry stores, garages, and vehicle colors in interpolated snapshots', () => {
    const base: WorldSnapshot = {
      tick: 1,
      serverTimeMs: 1000,
      players: [],
      vehicles: [
        {
          id: 'v1',
          archetype: 'sedan',
          pos: { x: 0, y: 0, z: 0 },
          rot: { x: 0, y: 0, z: 0, w: 1 },
          speed: 0,
          hp: 100,
          seats: [null, null],
          color: 0xef4444,
        },
      ],
      jewelryStores: [
        {
          id: 'jewelry_5',
          name: 'Vangelico Jewelry',
          x: -39.5,
          z: -9.5,
          cooldown: 0,
          caseProgress: 0,
          activePlayerId: null,
          cases: [{ id: 'c0', x: -42.5, z: -10.6, smashed: false }],
        },
      ],
      garages: [
        {
          id: 'garage_downtown',
          name: "Pay 'n' Spray",
          x: 29,
          z: -54,
          cooldown: 0,
          resprayProgress: 0,
          resprayPlayerId: null,
        },
      ],
    };
    const next: WorldSnapshot = { ...base, tick: 2, serverTimeMs: 1100 };
    const mid = interpolateSnapshots(base, next, 0.5);
    expect(mid.vehicles[0].color).toBe(0xef4444);
    expect(mid.jewelryStores).toHaveLength(1);
    expect(mid.jewelryStores![0].name).toBe('Vangelico Jewelry');
    expect(mid.garages).toHaveLength(1);
    expect(mid.garages![0].name).toBe("Pay 'n' Spray");
  });
});
