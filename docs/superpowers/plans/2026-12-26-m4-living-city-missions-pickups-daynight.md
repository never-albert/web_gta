# Milestone 4: Living City — Missions, Pickups/Armor & Day/Night Cycle

> Post-MVP milestone continuing `docs/superpowers/specs/2026-12-18-web-gta-mvp-spec.md` after M1–M3.

**Goal:** Give the sandbox a gameplay loop and atmosphere: Host-authoritative per-player missions with 3D/minimap checkpoint markers and cash rewards, health & armor pickups with armor damage absorption, and a deterministic day/night cycle with dynamic sky, lighting, street lamps and glowing skyscraper windows.

**Architecture:** `MissionSystem` (`src/sim/missionSystem.ts`) and `PickupSystem` (`src/sim/pickupSystem.ts`) run inside `HostSimulation` and emit discrete `mission` / `pickup` `SimEvent`s. Snapshot gains optional `missions`, `pickups`, `timeOfDay` fields and `PlayerState.armor`. Clients render mission HUD, checkpoint beacon, pickups, armor bar, minimap markers, and drive `CityScene.setTimeOfDay()` from the snapshot.

**Tech Stack:** TypeScript 5, Three.js, `@dimforge/rapier3d-compat`, `trystero`, Vitest (continuing M3 repo).

## Global Constraints

- Host-authoritative validation for mission progress, timers, rewards, pickup collection, armor absorption, and time of day.
- Pure simulation modules under `src/sim/` remain free of DOM/Three.js imports and fully testable in Vitest.
- Zero external runtime assets: pickups, checkpoint beacon, and night lighting are procedural Three.js geometry/materials.
- Deterministic mission checkpoints and pickup spawns derived from `citySeed`.
- Mission rewards: `courier` $250 / 60 s / 1 checkpoint, `hot_delivery` $300 / 75 s / 2 checkpoints, `checkpoint_rush` $400 / 90 s / 3 checkpoints; cooldown 4 s after completion/failure.
- Pickups: health `+40 HP`, armor `+50 AP` (max 100), respawn `25 s`; armor absorbs `60%` of incoming damage until depleted; dead players cannot collect.
- Day length `300 s`, starting at `timeOfDay = 0.16` (morning); `0.25` noon, `0.5` sunset, `0.75` midnight.

## Review Focus

- **Dead player mission/pickup lockout:** dead players cannot collect pickups and their mission timer pauses until respawn (pinned in Task 1 & 2).
- **Armor absorption & reset:** armor absorbs 60% of each damage instance, never goes negative, and resets to 0 on death/respawn (pinned in Task 2).
- **Mission checkpoint validity:** checkpoints are distinct, inside world bounds, at least 25 m from the player at assignment, and completing all checkpoints in order pays the reward exactly once (pinned in Task 1).
- **Snapshot compatibility:** `SnapshotBuffer` interpolation preserves `pickups`, `missions`, `policeOfficers`, and `timeOfDay` for peers (pinned in Task 3).
- **Camera stability:** third-person camera smooths look-at target and collision distance, snapping only on teleport/respawn (pinned in Task 4).

---

## File Structure

- `src/sim/missionSystem.ts` — mission definitions, deterministic checkpoint pool/shuffle, per-player mission lifecycle, completion/failure events.
- `src/sim/pickupSystem.ts` — deterministic pickup spawns from city landmarks, collection, respawn timers.
- `src/sim/combatSystem.ts` — armor absorption in `applyPlayerDamage`, armor reset on death/respawn.
- `src/sim/hostSimulation.ts` — wires `MissionSystem`, `PickupSystem`, `timeOfDay`, snapshot fields, `armor`.
- `src/sim/types.ts` — `PickupState`, `PlayerMissionState`, `MissionEvent`, `PickupEvent`, `PlayerState.armor`, optional snapshot fields.
- `src/net/snapshotBuffer.ts` — preserves new snapshot fields during interpolation.
- `src/render/vfxRenderer.ts` — checkpoint beacon (beam, ring, rotating diamond).
- `src/render/entityRenderer.ts` — procedural health/armor pickup meshes with bob/rotation.
- `src/render/cityRenderer.ts` — `setTimeOfDay()` dynamic sky, sun/moon, fog, lights, lamps, skyscraper emissive windows.
- `src/render/cameraController.ts` — smoothed target/distance camera follow.
- `src/ui/hudView.ts` — mission panel, armor bar.
- `src/ui/minimapView.ts` — pickup dots and local mission checkpoint marker.
- `src/audio/audioEngine.ts` — pickup, mission complete, mission fail procedural SFX.
- `src/main.ts` — wires events, mission marker, time of day.

---

### Task 1: Mission System

**Files:**
- Create: `src/sim/missionSystem.ts`
- Modify: `src/sim/types.ts`, `src/sim/hostSimulation.ts`
- Test: `tests/sim/missionSystem.test.ts`

- [x] **Step 1: Write failing tests** for deterministic assignment, checkpoint completion + reward + event, cooldown reassignment, timeout failure, dead-player timer pause.
- [x] **Step 2: Implement `MissionSystem`** with `MISSION_DEFS`, `ensurePlayer`, `removePlayer`, `getMissions`, `tick(dt, players, emit)`.
- [x] **Step 3: Wire into `HostSimulation`** (`addPlayer`, `removePlayer`, `tick`, `getSnapshot`).
- [x] **Step 4: Run `npx vitest run tests/sim/missionSystem.test.ts`** → PASS.

### Task 2: Pickups & Armor

**Files:**
- Create: `src/sim/pickupSystem.ts`
- Modify: `src/sim/combatSystem.ts`, `src/sim/hostSimulation.ts`, `src/sim/simEntities.ts`
- Test: `tests/sim/pickupSystem.test.ts`

- [x] **Step 1: Write failing tests** for pickup spawns, heal + respawn, armor absorption, dead-player lockout.
- [x] **Step 2: Implement `PickupSystem` + `createPickupSpawns`**, armor absorption in `CombatSystem.applyPlayerDamage`.
- [x] **Step 3: Wire into `HostSimulation`** and snapshot.
- [x] **Step 4: Run `npx vitest run tests/sim/pickupSystem.test.ts`** → PASS.

### Task 3: Day/Night Cycle & Snapshot Relay

**Files:**
- Modify: `src/sim/constants.ts`, `src/sim/hostSimulation.ts`, `src/net/snapshotBuffer.ts`, `src/render/cityRenderer.ts`, `src/main.ts`
- Test: `tests/sim/dayNight.test.ts`, `tests/net/snapshotExtras.test.ts`

- [x] **Step 1: Write failing tests** for deterministic `timeOfDay` advance/wrap and snapshot field preservation.
- [x] **Step 2: Implement `timeOfDay` in `HostSimulation`**, preserve fields in `SnapshotBuffer`.
- [x] **Step 3: Implement `CityScene.setTimeOfDay()`** with sky tint, sun/moon orbit, fog, hemisphere/sun light, exposure, lamp glow, skyscraper emissive windows.
- [x] **Step 4: Run tests** → PASS.

### Task 4: Camera Polish, VFX, HUD, Minimap & Audio

**Files:**
- Modify: `src/render/cameraController.ts`, `src/render/vfxRenderer.ts`, `src/render/entityRenderer.ts`, `src/ui/hudView.ts`, `src/ui/minimapView.ts`, `src/audio/audioEngine.ts`, `src/main.ts`, `src/styles.css`
- Test: `tests/render/cameraController.test.ts`

- [x] **Step 1: Write camera smoothing tests** (30 Hz position steps stay smooth; teleport snaps).
- [x] **Step 2: Implement smoothed `CameraController`** (target follow, collision distance smoothing, teleport snap).
- [x] **Step 3: Add checkpoint beacon, pickup meshes, mission panel, armor bar, minimap markers, mission/pickup SFX.**
- [x] **Step 4: Run full suite, typecheck, build, and headless browser smoke test** → PASS.
