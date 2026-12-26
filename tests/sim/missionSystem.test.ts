import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
import { MISSION_DEFS } from '../../src/sim/missionSystem';
import { MISSION_COOLDOWN_S, WORLD_HALF_EXTENT } from '../../src/sim/constants';

describe('MissionSystem', () => {
  it('assigns a deterministic active mission on join and completes it at checkpoints for cash', async () => {
    const sim = await HostSimulation.create(505);
    sim.addPlayer('p1', 'Alice');
    let snap = sim.getSnapshot();
    const mission = snap.missions!.find((m) => m.playerId === 'p1')!;
    expect(mission).toBeDefined();
    expect(mission.status).toBe('active');
    const def = MISSION_DEFS[mission.type];
    expect(mission.checkpoints).toHaveLength(def.checkpoints);
    expect(mission.timeLeft).toBeCloseTo(def.timeLimit, 1);
    expect(mission.reward).toBe(def.reward);
    for (const cp of mission.checkpoints) {
      expect(Math.abs(cp.x)).toBeLessThan(WORLD_HALF_EXTENT);
      expect(Math.abs(cp.z)).toBeLessThan(WORLD_HALF_EXTENT);
    }
    for (let i = 0; i < mission.checkpoints.length; i++) {
      for (let j = i + 1; j < mission.checkpoints.length; j++) {
        expect(
          Math.hypot(
            mission.checkpoints[i].x - mission.checkpoints[j].x,
            mission.checkpoints[i].z - mission.checkpoints[j].z,
          ),
        ).toBeGreaterThan(5);
      }
    }

    const startCash = snap.players[0].cash;
    sim.drainEvents();
    for (const cp of mission.checkpoints) {
      sim.teleportPlayerForTest('p1', { x: cp.x, y: 1, z: cp.z });
      sim.tick();
    }
    snap = sim.getSnapshot();
    const done = snap.missions!.find((m) => m.playerId === 'p1')!;
    expect(done.status).toBe('completed');
    expect(snap.players[0].cash).toBe(startCash + def.reward);
    const events = sim.drainEvents().filter((e) => e.type === 'mission');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'mission',
      playerId: 'p1',
      outcome: 'completed',
      reward: def.reward,
    });

    for (let i = 0; i < Math.ceil((MISSION_COOLDOWN_S + 0.2) * 30); i++) sim.tick();
    snap = sim.getSnapshot();
    const next = snap.missions!.find((m) => m.playerId === 'p1')!;
    expect(next.status).toBe('active');
    expect(next.type).not.toBe(mission.type);
  });

  it('fails a mission when the timer expires', async () => {
    const sim = await HostSimulation.create(505);
    sim.addPlayer('p1', 'Alice');
    const mission = sim.getSnapshot().missions![0];
    const def = MISSION_DEFS[mission.type];
    sim.drainEvents();
    const ticks = Math.ceil((def.timeLimit + 0.5) * 30);
    for (let i = 0; i < ticks; i++) sim.tick();
    const snap = sim.getSnapshot();
    expect(snap.missions![0].status).toBe('failed');
    const events = sim.drainEvents().filter((e) => e.type === 'mission');
    expect(events.some((e) => e.type === 'mission' && e.outcome === 'failed')).toBe(true);
  });

  it('pauses the mission timer while the player is dead', async () => {
    const sim = await HostSimulation.create(505);
    sim.addPlayer('p1', 'Alice');
    const before = sim.getSnapshot().missions![0].timeLeft;
    sim.damagePlayerForTest('p1', 100, null, 'explosion');
    for (let i = 0; i < 60; i++) sim.tick();
    const after = sim.getSnapshot().missions![0].timeLeft;
    expect(after).toBeCloseTo(before, 5);
  });
});
