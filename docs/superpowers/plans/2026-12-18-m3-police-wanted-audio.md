# Milestone 3: Wanted System, Host Police AI & Procedural Web Audio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the Web GTA MVP with a 0–5 star wanted system, Host-authoritative police pursuit AI (patrol/intercept cruisers + on-foot officers with road-graph pathfinding), police minimap/lightbar visuals, and zero-dependency procedural Web Audio SFX (engine, drift screech, gunshots, explosions, sirens, UI chimes).

**Architecture:** `WantedSystem` (`src/sim/wantedSystem.ts`) and `PoliceAI` (`src/sim/policeAI.ts`) run inside `HostSimulation`, sharing the `CityData.roadNodes` intersection graph (`src/world/pathfinding.ts`) and the same Rapier3D physics + `CombatSystem` used by players. Police state is included in `WorldSnapshot` (`policeOfficers[]` + `police` vehicles). `AudioEngine` (`src/audio/audioEngine.ts`) synthesizes all SFX purely via Web Audio API oscillators and filtered noise buffers, driven by local player state and incoming `SimEvent`s.

**Tech Stack:** TypeScript 5, Three.js, `@dimforge/rapier3d-compat`, Web Audio API, Vitest (continuing Milestone 2 repo).

**Spec:** `docs/superpowers/specs/2026-12-18-web-gta-mvp-spec.md`

## Global Constraints

- Host-authoritative Police AI capped strictly at `MAX_POLICE_UNITS = 6` total across the room to protect Host CPU and WebRTC snapshot size.
- Wanted stars `0..5`: shooting/hitting player `+1`, killing player `+1` (min 2), stealing police car `+2`, killing police officer `+1`; cooldown `20` s without police within `45` m decays `1` star and grants `+$100` when reaching `0`.
- Police officers have `60` HP, grant `+$75` on takedown, and despawn `10` s after death or when all players have `0` stars.
- Zero external audio files (no MP3/OGG/WAV fetches): 100% procedural Web Audio API synthesis, unlocked on first user gesture, mute toggle on `M` + master volume slider.
- Simulation modules (`src/sim/`, `src/world/`) remain free of DOM/AudioContext imports.

## Review Focus

- **Wanted star bounds & death reset:** Rapid consecutive crimes must clamp wanted level to `5`, and dying must immediately reset wanted stars to `0` and clear active evasion timers (pinned in Task 1).
- **Police unit cap & full despawn:** Even with multiple 5-star players, total active police units (cruisers + officers) must never exceed `MAX_POLICE_UNITS (6)`, and all police must despawn cleanly once every player drops to `0` stars (pinned in Task 2).
- **Police car theft handoff:** Stealing an active AI police cruiser must grant `+2` wanted stars and immediately revoke AI driving control on that vehicle so the AI does not fight the player's steering (pinned in Task 2).
- **Off-road pursuit transition:** When a wanted player hides inside a park or stunt plaza off the road grid, police cruisers must transition cleanly from intersection waypoints to direct steering without oscillating at the nearest road node (pinned in Task 2).
- **AudioContext autoplay & mute safety:** Calling `AudioEngine` methods before the first user gesture or in an environment without `AudioContext` must never throw, and pressing `M` must immediately silence continuous loops (engine + siren) (pinned in Task 3).

---

## File Structure

- `src/world/pathfinding.ts` — Shortest-path BFS/A* over `CityData.roadNodes` (`findRoadPath(nodes, fromPos, toPos): Vec3[]`).
- `src/sim/wantedSystem.ts` — Per-player wanted stars (`0..5`), crime heat rules, `20` s evasion decay timer (`45` m police proximity check), evasion cash reward (`+$100`).
- `src/sim/policeAI.ts` — Host-authoritative police spawner (capped at `MAX_POLICE_UNITS = 6`), cruiser road-graph + direct pursuit steering, officer deployment (`16` m stop radius), officer pistol firing (`60` HP), stolen-cruiser AI release, and despawn timers.
- `src/sim/types.ts` — Extended with `PoliceOfficerState` and `policeOfficers: PoliceOfficerState[]` on `WorldSnapshot`, plus `wantedStars` on `PlayerState`.
- `src/sim/hostSimulation.ts` — Wires `WantedSystem` and `PoliceAI` into `tick()`, hooks crime events from `CombatSystem` and vehicle theft, and allows shooting police officers.
- `src/audio/audioEngine.ts` — Procedural Web Audio synthesizer: continuous engine RPM synth, tire drift noise, pistol/SMG/shotgun distance-attenuated shots, explosion boom, dual-tone police siren within `60` m, UI/cash/wasted sounds, mute (`M`) & volume control.
- `src/render/entityRenderer.ts` — Renders police officer low-poly meshes (dark blue uniform + cap) and animated flashing red/blue lightbars on `police` cruisers.
- `src/ui/minimapView.ts` & `src/ui/hudView.ts` — Adds wanted star display (`★` 0–5), pulsing red/blue police dots on minimap, and mute/volume control in HUD.
- `src/main.ts` — Connects `AudioEngine` to first user gesture, `M` key, snapshot engine/siren updates, and `SimEvent` gunfire/explosion/killfeed sounds.

---

### Task 1: Wanted System & Road-Graph Pathfinding

**Files:**
- Create: `src/world/pathfinding.ts`
- Create: `src/sim/wantedSystem.ts`
- Test: `tests/sim/wantedAndPathfinding.test.ts`

**Interfaces:**
- Consumes: `src/world/cityGenerator.ts` (`RoadNode`), `src/sim/types.ts`
- Produces:
  - `src/world/pathfinding.ts`: `findNearestRoadNode(nodes: RoadNode[], pos: Vec3): number`, `findRoadPath(nodes: RoadNode[], from: Vec3, to: Vec3): Vec3[]`
  - `src/sim/wantedSystem.ts`: `CrimeType` (`'assault' | 'murder' | 'police_car_theft' | 'police_kill'`), `WantedState`, `WantedSystem` (`recordCrime(playerId, crime)`, `resetWanted(playerId)`, `tick(dt, playerPositions, policePositions): { evadedPlayerIds: string[] }`, `getStars(playerId): number`)

- [ ] **Step 1: Write the failing test in `tests/sim/wantedAndPathfinding.test.ts`**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/wantedAndPathfinding.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/world/pathfinding.ts` and `src/sim/wantedSystem.ts`**

- `findRoadPath`: A* over `CityData.roadNodes` using Euclidean heuristic, appending final `to` target point so off-road pursuit transitions cleanly from the last intersection to the target.
- `WantedSystem`: applies exact spec star increments (`assault +1`, `murder +1 min 2`, `police_car_theft +2`, `police_kill +1`, clamped `0..5`), tracks per-player `evasionTimer` resetting whenever any police position is within `45` m, decrements 1 star every `20` s, and reports `evadedPlayerIds` when a player transitions `1 -> 0`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/wantedAndPathfinding.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/world/pathfinding.ts src/sim/wantedSystem.ts tests/sim/wantedAndPathfinding.test.ts
git commit -m "feat(sim): add road-graph A* pathfinding and 0-5 star WantedSystem"
```

---

### Task 2: Host-Authoritative Police AI (Cruisers, Officers & Theft Handoff)

**Files:**
- Modify: `src/sim/types.ts`
- Create: `src/sim/policeAI.ts`
- Modify: `src/sim/hostSimulation.ts`
- Test: `tests/sim/policeAI.test.ts`

**Interfaces:**
- Consumes: `src/world/pathfinding.ts`, `src/sim/wantedSystem.ts`, `src/sim/combatSystem.ts`, `src/sim/physicsWorld.ts`
- Produces:
  - `src/sim/policeAI.ts`: `PoliceAI` (`tick(dt, hostContext)`, `damageOfficer(officerId, damage, attackerId)`, `onVehicleStolen(vehicleId, thiefId)`, `getOfficers(): PoliceOfficerState[]`)

- [ ] **Step 1: Write the failing test in `tests/sim/policeAI.test.ts`**

```ts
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
    const totalUnits = policeCars.length + snap.policeOfficers.length;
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
    for (let i = 0; i < 90; i++) sim.tick();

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/policeAI.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/policeAI.ts` and integrate into `src/sim/hostSimulation.ts`**

- Spawns cruisers at road intersections `50..85` m from the highest-wanted player, scaling target count with max wanted level while enforcing `cruisers + officers <= 6`.
- Cruisers follow `findRoadPath` waypoints until within `25` m of target, then steer directly toward target; when within `16` m, brake and deploy an on-foot `PoliceOfficerState` (`60` HP) that moves into line-of-sight and fires pistol shots via `CombatSystem`.
- When a player enters an AI-controlled police cruiser, `onVehicleStolen` marks `aiControlled = false` and calls `wantedSystem.recordCrime(thiefId, 'police_car_theft')`.
- Killing an officer awards `+$75`, adds `+1` wanted star, and removes the officer after `10` s.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/policeAI.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/types.ts src/sim/policeAI.ts src/sim/hostSimulation.ts tests/sim/policeAI.test.ts
git commit -m "feat(sim): add Host-authoritative Police AI cruisers, officers, and theft handoff"
```

---

### Task 3: Procedural Web Audio Engine & Final Visual/HUD Integration

**Files:**
- Create: `src/audio/audioEngine.ts`
- Modify: `src/render/entityRenderer.ts`
- Modify: `src/ui/minimapView.ts`
- Modify: `src/ui/hudView.ts`
- Modify: `src/input/inputManager.ts`
- Modify: `src/main.ts`
- Test: `tests/audio/audioEngine.test.ts`

**Interfaces:**
- Consumes: `src/sim/types.ts` (`WorldSnapshot`, `SimEvent`, `WeaponId`)
- Produces:
  - `src/audio/audioEngine.ts`: `AudioEngine` (`unlock()`, `setMuted(muted: boolean)`, `toggleMute(): boolean`, `setVolume(v: number)`, `updateContinuous(engineSpeedNorm, drifting, nearestPoliceDist)`, `playGunshot(weapon, distance)`, `playExplosion(distance)`, `playCashChime()`, `playWasted()`, `dispose()`)

- [ ] **Step 1: Write the failing test in `tests/audio/audioEngine.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { AudioEngine } from '../../src/audio/audioEngine';

describe('AudioEngine safety & mute controls', () => {
  it('fails silently without throwing when AudioContext is unavailable or locked, and tracks mute/volume state', () => {
    const audio = new AudioEngine(); // Node has no window.AudioContext
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.updateContinuous(0.8, true, 20)).not.toThrow();
    expect(() => audio.playGunshot('shotgun', 10)).not.toThrow();
    expect(() => audio.playExplosion(5)).not.toThrow();
    expect(() => audio.playCashChime()).not.toThrow();
    expect(() => audio.playWasted()).not.toThrow();

    expect(audio.toggleMute()).toBe(true);
    expect(audio.isMuted()).toBe(true);
    audio.setVolume(1.5);
    expect(audio.getVolume()).toBe(1);
    audio.setVolume(-0.2);
    expect(audio.getVolume()).toBe(0);
    audio.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/audio/audioEngine.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/audio/audioEngine.ts` and integrate police visuals + audio into renderer/HUD/main**

- `AudioEngine`: lazily initializes `AudioContext` inside `unlock()` (called on first click/keydown), routes all voices through a `masterGain` node (set to `0` immediately on mute). Synthesizes:
  - Engine loop: sawtooth oscillator + lowpass filter scaled by vehicle speed (`55..190` Hz).
  - Drift screech: bandpass noise gain driven by `drifting`.
  - Police siren: sine oscillator alternating `660 <-> 880` Hz when `nearestPoliceDist < 60` m with distance attenuation.
  - One-shot SFX: pistol/SMG/shotgun noise+envelope, explosion sub-boom + filtered noise decay, cash two-note chime, wasted low-pass thud.
- `EntityRenderer`: renders `snapshot.policeOfficers` (dark navy uniform + cap) and alternates red/blue emissive lightbars on `police` vehicles.
- `MinimapView`: draws pulsing red/blue blips for police cruisers and officers.
- `HudView`: renders `★` wanted stars (`0..5`) top-right + mute button (`[M]`) and volume slider.
- `main.ts`: unlocks `AudioEngine` on first interaction, binds `M` to `toggleMute`, feeds `SimEvent`s and snapshot telemetry to `AudioEngine`.

- [ ] **Step 4: Run full test suite, typecheck, and production build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: All M1 + M2 + M3 tests PASS, 0 TS errors, clean `dist/` static build ready to host anywhere.

- [ ] **Step 5: Commit**

```bash
git add src/audio/audioEngine.ts src/render/entityRenderer.ts src/ui/ src/input/inputManager.ts src/main.ts tests/audio/audioEngine.test.ts
git commit -m "feat(m3): add procedural Web Audio SFX, police visuals/minimap, and wanted HUD"
```
