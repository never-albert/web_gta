import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { MISSION_RADIUS, PICKUP_RADIUS } from '../../src/sim/constants';
import { InputButton } from '../../src/sim/types';
import { collectWorldProps } from '../../src/world/props';

async function enterVehicle(sim: HostSimulation, vehicleId: string, x: number, z: number, yaw: number) {
  sim.teleportVehicleForTest(vehicleId, { x, y: 0.9, z }, yaw);
  sim.teleportPlayerForTest('p1', { x: x + 1.5, y: 1, z });
  sim.setPlayerInput('p1', {
    moveX: 0,
    moveZ: 0,
    yaw: 0,
    pitch: 0,
    buttons: InputButton.INTERACT,
    weaponSlot: 0,
  });
  sim.tick();
  expect(sim.getSnapshot().players[0].vehicleId).toBe(vehicleId);
}

describe('World props physics', () => {
  it('collects unique props with solid and knockable kinds', async () => {
    const sim = await HostSimulation.create(200);
    const props = collectWorldProps(sim.getCity());
    expect(new Set(props.map((p) => p.id)).size).toBe(props.length);
    const kinds = new Set(props.map((p) => p.kind));
    for (const kind of [
      'lamp',
      'traffic_light',
      'palm',
      'crane',
      'umbrella',
      'lifeguard_tower',
      'oak',
      'fountain',
      'piling',
    ]) {
      expect(kinds.has(kind as never)).toBe(true);
    }
    expect(props.find((p) => p.kind === 'fountain')!.solid).toBe(true);
    expect(props.find((p) => p.kind === 'oak')!.solid).toBe(true);
    expect(props.find((p) => p.kind === 'lifeguard_tower')!.solid).toBe(true);
    expect(props.find((p) => p.kind === 'crane')!.solid).toBe(true);
    expect(props.find((p) => p.kind === 'piling')!.solid).toBe(true);
    expect(props.find((p) => p.kind === 'lamp')!.solid).toBe(false);
    expect(props.find((p) => p.kind === 'palm')!.solid).toBe(false);
    expect(props.find((p) => p.kind === 'umbrella')!.solid).toBe(false);
    expect(props.find((p) => p.kind === 'traffic_light')!.solid).toBe(false);
  });

  it('treats props as obstacles for players and spawn checks', async () => {
    const sim = await HostSimulation.create(200);
    const props = collectWorldProps(sim.getCity());
    const fountain = props.find((p) => p.kind === 'fountain')!;
    const lamp = props.find((p) => p.kind === 'lamp')!;
    expect(sim.isPointClearOfObstacles(fountain.x, 1, fountain.z, 0.4)).toBe(false);
    expect(sim.isPointClearOfObstacles(lamp.x, 1, lamp.z, 0.4)).toBe(false);
    expect(sim.isPointClearOfObstacles(lamp.x + 3, 1, lamp.z, 0.4)).toBe(true);
  });

  it('knocks down a street lamp when a vehicle drives into it', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const lamp = collectWorldProps(sim.getCity()).find((p) => p.kind === 'lamp')!;
    const v = sim.getSnapshot().vehicles[0];
    await enterVehicle(sim, v.id, lamp.x, lamp.z - 9, 0);
    sim.drainEvents();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });

    let knocked = false;
    for (let i = 0; i < 90; i++) {
      sim.tick();
      if ((sim.getSnapshot().knockedProps ?? []).includes(lamp.id)) {
        knocked = true;
        break;
      }
    }
    expect(knocked).toBe(true);
    const events = sim.drainEvents().filter((e) => e.type === 'prop_break');
    expect(events.some((e) => e.type === 'prop_break' && e.propId === lamp.id)).toBe(true);
    expect(sim.isPointClearOfObstacles(lamp.x, 1, lamp.z, 0.4)).toBe(true);
  });

  it('knocks down a palm tree when a vehicle drives into it', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const palm = collectWorldProps(sim.getCity()).find((p) => p.kind === 'palm')!;
    const v = sim.getSnapshot().vehicles[0];
    await enterVehicle(sim, v.id, palm.x, palm.z - 9, 0);
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    let knocked = false;
    for (let i = 0; i < 90; i++) {
      sim.tick();
      if ((sim.getSnapshot().knockedProps ?? []).includes(palm.id)) {
        knocked = true;
        break;
      }
    }
    expect(knocked).toBe(true);
  });

  it('stops a vehicle at a solid fountain instead of driving through it', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const fountain = collectWorldProps(sim.getCity()).find((p) => p.kind === 'fountain')!;
    const v = sim.getSnapshot().vehicles[0];
    await enterVehicle(sim, v.id, fountain.x, fountain.z - 14, 0);
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    for (let i = 0; i < 120; i++) sim.tick();
    const veh = sim.getSnapshot().vehicles.find((x) => x.id === v.id)!;
    const dist = Math.hypot(veh.pos.x - fountain.x, veh.pos.z - fountain.z);
    expect(dist).toBeGreaterThan(fountain.radius - 0.5);
    expect(veh.pos.z).toBeLessThan(fountain.z);
  });

  it('spawns purchased vehicles clear of props', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    const beforeIds = new Set(sim.getSnapshot().vehicles.map((v) => v.id));
    const res = sim.requestVehicleSpawn('p1', 'sedan');
    expect(res.ok).toBe(true);
    const spawned = sim.getSnapshot().vehicles.find((v) => !beforeIds.has(v.id))!;
    for (const prop of collectWorldProps(sim.getCity())) {
      const dist = Math.hypot(prop.x - spawned.pos.x, prop.z - spawned.pos.z);
      expect(dist).toBeGreaterThanOrEqual(prop.radius + 2.2 - 0.01);
    }
  });

  it('keeps pickups and mission checkpoints reachable around solid props', async () => {
    for (const seed of [1, 42, 200, 404, 777, 999, 12345]) {
      const sim = await HostSimulation.create(seed);
      sim.addPlayer('p1', 'Alice');
      const snap = sim.getSnapshot();
      const solid = collectWorldProps(sim.getCity()).filter((p) => p.solid);
      for (const pickup of snap.pickups ?? []) {
        expect(sim.isPointClearOfObstacles(pickup.pos.x, 1, pickup.pos.z, 0.5)).toBe(true);
        let reachable = false;
        for (let a = 0; a < 16 && !reachable; a++) {
          for (const r of [0, 0.5, 1.0]) {
            const x = pickup.pos.x + Math.cos((a / 16) * Math.PI * 2) * r;
            const z = pickup.pos.z + Math.sin((a / 16) * Math.PI * 2) * r;
            if (Math.hypot(x - pickup.pos.x, z - pickup.pos.z) > PICKUP_RADIUS - 0.4) continue;
            const clearProps = !solid.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + 0.4);
            if (sim.isPointClearOfObstacles(x, 1, z, 0.4) && clearProps) {
              reachable = true;
              break;
            }
          }
        }
        expect(reachable).toBe(true);
      }
      const mission = (snap.missions ?? []).find((m) => m.playerId === 'p1')!;
      for (const cp of mission.checkpoints) {
        let reachable = false;
        for (let a = 0; a < 16 && !reachable; a++) {
          for (const r of [0, 0.5, 1.0, 1.5]) {
            const x = cp.x + Math.cos((a / 16) * Math.PI * 2) * r;
            const z = cp.z + Math.sin((a / 16) * Math.PI * 2) * r;
            if (Math.hypot(x - cp.x, z - cp.z) > MISSION_RADIUS - 0.4) continue;
            const clearProps = !solid.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + 0.4);
            if (sim.isPointClearOfObstacles(x, 1, z, 0.4) && clearProps) {
              reachable = true;
              break;
            }
          }
        }
        expect(reachable).toBe(true);
      }
    }
  });
});
