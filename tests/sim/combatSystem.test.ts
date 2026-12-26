import { describe, it, expect } from 'vitest';
import { CombatSystem, type CombatContext } from '../../src/sim/combatSystem';
import { HostSimulation } from '../../src/sim/hostSimulation';
import type { PhysicsWorld } from '../../src/sim/physicsWorld';
import type { SimPlayer, SimVehicle } from '../../src/sim/simEntities';
import { InputButton } from '../../src/sim/types';

describe('CombatSystem, explosions & respawn', () => {
  it('ignores FIRE and INTERACT while player is dead, then respawns after 4.0s', async () => {
    const sim = await HostSimulation.create(100);
    sim.addPlayer('p1', 'Alice');
    sim.addPlayer('p2', 'Bob');
    sim.damagePlayerForTest('p2', 100, 'p1', 'pistol');

    const snapDead = sim.getSnapshot();
    const bobDead = snapDead.players.find((p) => p.id === 'p2')!;
    expect(bobDead.dead).toBe(true);
    expect(bobDead.deaths).toBe(1);
    expect(snapDead.players.find((p) => p.id === 'p1')!.frags).toBe(1);

    // Dead player tries to fire -> no gunshot event emitted
    sim.drainEvents();
    sim.setPlayerInput('p2', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.FIRE | InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();
    expect(sim.drainEvents().filter((e) => e.type === 'gunshot')).toHaveLength(0);

    // Advance 4.1s (123 ticks at 30 Hz) -> Bob respawns with 100 HP
    for (let i = 0; i < 123; i++) sim.tick();
    const bobAlive = sim.getSnapshot().players.find((p) => p.id === 'p2')!;
    expect(bobAlive.dead).toBe(false);
    expect(bobAlive.hp).toBe(100);
  });

  it('handles chain-reaction vehicle explosions once per car without infinite recursion', async () => {
    const sim = await HostSimulation.create(100);
    const [v1, v2] = sim.getSnapshot().vehicles;
    sim.teleportVehicleForTest(v1.id, { x: 0, y: 1, z: 0 });
    sim.teleportVehicleForTest(v2.id, { x: 3.5, y: 1, z: 0 });
    sim.drainEvents();

    // Bring v2 low, then blow up v1 -> splash should blow up v2 once
    sim.damageVehicleForTest(v2.id, 70, null, 'pistol');
    sim.damageVehicleForTest(v1.id, 200, null, 'shotgun');
    sim.tick();

    const explosions = sim.drainEvents().filter((e) => e.type === 'explosion');
    expect(explosions).toHaveLength(2);
    expect(sim.getSnapshot().vehicles.find((v) => v.id === v1.id)!.burned).toBe(true);
    expect(sim.getSnapshot().vehicles.find((v) => v.id === v2.id)!.burned).toBe(true);
  });

  it('does not award frag or cash on self-kill', async () => {
    const sim = await HostSimulation.create(100);
    sim.addPlayer('p1', 'Alice');
    const startCash = sim.getSnapshot().players[0].cash;
    sim.damagePlayerForTest('p1', 100, 'p1', 'explosion');
    const p1 = sim.getSnapshot().players[0];
    expect(p1.deaths).toBe(1);
    expect(p1.frags).toBe(0);
    expect(p1.cash).toBe(startCash);
  });

  it('ramming an officer with a fast vehicle damages them once per cooldown', () => {
    const player: SimPlayer = {
      id: 'p1',
      name: 'Alice',
      pos: { x: 0, y: 1, z: 1.5 },
      yaw: 0,
      hp: 100,
      speed: 0,
      dead: false,
      respawnTimer: 0,
      vehicleId: null,
      seatIndex: null,
      cash: 200,
      frags: 0,
      deaths: 0,
      armor: 0,
      velY: 0,
      grounded: true,
    };
    const vehicle: SimVehicle = {
      id: 'v1',
      archetype: 'suv',
      hp: 100,
      burned: false,
      respawnTimer: 0,
      seats: ['driver', null],
      speed: 20,
      drifting: false,
      spawnedSeq: 1,
      aiControlled: false,
    };
    const officer = { id: 'o1', pos: { x: 1.5, y: 1, z: 0 }, hp: 100, dead: false };
    const officerHits: Array<{ id: string; dmg: number; attacker: string | null; cause: string }> = [];
    const ctx = {
      physics: {
        getVehicleTransform: () => ({ pos: { x: 0, y: 0.9, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } }),
      } as unknown as PhysicsWorld,
      players: new Map([[player.id, player]]),
      vehicles: new Map([[vehicle.id, vehicle]]),
      getOfficers: () => [officer],
      getVehicleIdByCollider: () => undefined,
      emit: () => {},
      damageOfficer: (id: string, dmg: number, attacker: string | null, cause: string) => {
        officerHits.push({ id, dmg, attacker, cause });
      },
      onPlayerHit: () => {},
      onPlayerKilled: () => {},
      onVehicleExploded: () => {},
      respawnPlayer: () => {},
      respawnVehicle: () => {},
      getPlayerRespawnPoint: () => ({ pos: { x: 0, y: 1, z: 0 }, yaw: 0 }),
      getVehicleRespawnPoint: () => ({ pos: { x: 0, y: 0.9, z: 0 }, yaw: 0 }),
    } satisfies CombatContext;
    const combat = new CombatSystem(ctx);

    combat.tick(1 / 30);
    expect(officerHits).toEqual([{ id: 'o1', dmg: 63, attacker: 'driver', cause: 'car' }]);
    expect(player.hp).toBe(37);

    combat.tick(1 / 30);
    expect(officerHits).toHaveLength(1);

    vehicle.speed = 6;
    combat.tick(1);
    expect(officerHits).toHaveLength(1);
  });
});
