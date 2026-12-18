# Milestone 1: Core City, Physics, Driving & P2P Multiplayer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a playable serverless 3D low-poly multiplayer GTA sandbox in the browser where players create/join a P2P room via code or link, walk and drive arcade-physics cars through a deterministic sunny daytime city, and see each other smoothly synchronized with HUD, minimap, and chat.

**Architecture:** Strict separation between headless simulation/world/network code (`src/world/`, `src/sim/`, `src/net/`) and browser rendering/UI (`src/render/`, `src/input/`, `src/ui/`). The room creator runs `HostSimulation` (Rapier3D at 30 Hz) and broadcasts 20 Hz state snapshots over `trystero/nostr` WebRTC DataChannels; peers send 30 Hz `PlayerInput` packets and render 100 ms buffered interpolated snapshots in Three.js.

**Tech Stack:** Vite 6, TypeScript 5 (strict), Three.js (`>=0.170.0`), `@dimforge/rapier3d-compat`, `trystero`, Vitest (`>=3.0.0`).

**Spec:** `docs/superpowers/specs/2026-12-18-web-gta-mvp-spec.md`

## Global Constraints

- Vite 6 + TypeScript 5 strict mode, ES modules, static SPA output with zero backend server.
- `three >= 0.170.0`, `@dimforge/rapier3d-compat`, `trystero`, `vitest >= 3.0.0`.
- Zero external runtime asset files (no external GLB/MP3/CDN texture fetches); all geometry is procedural.
- Pure simulation/world/network modules (`src/world/`, `src/sim/`, `src/net/`) must have zero DOM or Three.js imports so Vitest runs them in Node.
- Deterministic city generation from room code (`GRID_BLOCKS = 4`, `BLOCK_SIZE = 44`, `ROAD_WIDTH = 14`, `CELL_STRIDE = 58`, `WORLD_HALF_EXTENT = 123`).
- Sunny daytime visual palette: sky `#87ceeb`, directional sunlight with soft PCF shadows, low-poly flat-shaded meshes.

## Review Focus

- **Malformed remote input:** A peer sending `NaN`/`Infinity` yaw/pitch or out-of-range axes (`> 1`) must be sanitized/clamped by the protocol decoder without crashing or teleporting entities (pinned in Task 5).
- **Simultaneous vehicle entry:** Two players pressing interact on the same vehicle in the same tick must deterministically assign seat `0` (driver) and seat `1` (passenger) with no duplicate seat ownership (pinned in Task 4).
- **Safe vehicle exit & anti-flip:** Exiting a car parked flush against a building must never place the player inside a solid building collider, and a flipped car must self-right via stabilization torque (pinned in Task 3 & Task 4).
- **Room code normalization:** Room codes with mixed case, leading/trailing spaces, or URL query `?room=abc123` must normalize identically so Host and Peers derive the exact same `citySeed` (pinned in Task 2 & Task 5).
- **Host timeout & Pointer Lock release:** If the Host stops sending snapshots for `> 5000` ms, Peers must transition to `host_disconnected` cleanly and release Pointer Lock without throwing in the render loop (pinned in Task 5 & Task 7).

---

## File Structure

- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` — Project config and SPA entry point.
- `src/world/prng.ts` — Deterministic `mulberry32` PRNG and room-code-to-seed hash (`normalizeRoomCode`, `roomCodeToSeed`).
- `src/world/cityGenerator.ts` — Generates deterministic 4×4 city layout (`CityData`: buildings, parks, ramps, road intersections graph, player spawns, vehicle spawns, perimeter bounds).
- `src/sim/constants.ts` — Shared numeric constants (`SIM_HZ`, `SNAPSHOT_HZ`, `VEHICLE_ARCHETYPES`, movement speeds, collider sizes).
- `src/sim/types.ts` — Shared data types (`PlayerInput`, `PlayerState`, `VehicleState`, `WorldSnapshot`, `ChatMessage`, `InputButton`).
- `src/sim/physicsWorld.ts` — Wraps `@dimforge/rapier3d-compat` init, static city colliders, dynamic vehicle bodies, and character capsule movement/ground checks.
- `src/sim/vehiclePhysics.ts` — Arcade vehicle controller (raycast hover/suspension, throttle/brake, drift lateral friction with handbrake, upright stabilization torque).
- `src/sim/hostSimulation.ts` — Authoritative 30 Hz simulation loop: player join/leave, input application, enter/exit vehicle with safe exit probing, high-speed vehicle collision impact stub, snapshot export.
- `src/net/protocol.ts` — Input/snapshot/event validation, sanitization, and compact serialization helpers.
- `src/net/transport.ts` — `NetworkTransport` interface + `TrysteroTransport` (`trystero/nostr`) implementation + `MockTransport` for tests.
- `src/net/snapshotBuffer.ts` — Client-side jitter buffer (`INTERP_DELAY_MS = 100`) with linear position and slerp quaternion interpolation.
- `src/net/roomSession.ts` — Coordinates Host vs Peer lifecycle, `RoomInit` handshake, 30 Hz input sending, 20 Hz snapshot broadcasting, chat relay, and `5000` ms host heartbeat timeout.
- `src/render/cityRenderer.ts` — Builds Three.js sunny daytime scene (sky, sun directional light + shadows, roads with markings, buildings with window strips, parks, ramps).
- `src/render/entityRenderer.ts` — Procedural low-poly meshes for characters (distinct per-player shirt color + head/limbs) and 4 vehicle archetypes (wheels, windshield, headlights, police lightbar).
- `src/render/cameraController.ts` — Third-person orbit camera with smooth building collision clamp and driving follow offset.
- `src/input/inputManager.ts` — Pointer Lock, keyboard/mouse capture, chat-focus gating, produces `PlayerInput` bitmask.
- `src/ui/lobbyView.ts` — Lobby overlay (nickname, Create Room, Join Room, URL `?room=` auto-fill).
- `src/ui/hudView.ts` — In-game HUD (HP, speedometer, room code + copy link, interact prompt, crosshair, host-disconnected overlay).
- `src/ui/minimapView.ts` — 160×160 2D Canvas minimap rendering city blocks, roads, local arrow, remote players, and vehicles.
- `src/ui/chatView.ts` — Scrollable chat log + `T`/`Enter` input toggle.
- `src/main.ts` — Wires lobby, `RoomSession`, Three.js render loop, `InputManager`, and UI views.

---

### Task 1: Project Scaffold & Tooling Verification

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `src/sim/constants.ts`
- Create: `src/sim/types.ts`
- Test: `tests/sim/constants.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/sim/constants.ts`: `SIM_HZ`, `DT`, `SNAPSHOT_HZ`, `INPUT_HZ`, `INTERP_DELAY_MS`, `HOST_TIMEOUT_MS`, `GRID_BLOCKS`, `BLOCK_SIZE`, `ROAD_WIDTH`, `CELL_STRIDE`, `WORLD_HALF_EXTENT`, `VEHICLE_ARCHETYPES`, `PLAYER_SPEEDS`, `ENTER_VEHICLE_RADIUS`
  - `src/sim/types.ts`: `Vec3`, `Quat`, `VehicleArchetypeId`, `InputButton`, `PlayerInput`, `PlayerState`, `VehicleState`, `WorldSnapshot`, `ChatMessage`

- [ ] **Step 1: Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` and install dependencies**

Create `package.json` with scripts (`dev`, `build`, `test`, `typecheck`) and dependencies: `three`, `@dimforge/rapier3d-compat`, `trystero`; devDependencies: `typescript`, `vite`, `vitest`, `@types/three`. Run `npm install`.

- [ ] **Step 2: Write the failing test in `tests/sim/constants.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import {
  SIM_HZ,
  DT,
  GRID_BLOCKS,
  BLOCK_SIZE,
  ROAD_WIDTH,
  CELL_STRIDE,
  WORLD_HALF_EXTENT,
  VEHICLE_ARCHETYPES,
} from '../../src/sim/constants';

describe('sim constants', () => {
  it('matches spec world geometry and tick rates', () => {
    expect(SIM_HZ).toBe(30);
    expect(DT).toBeCloseTo(1 / 30, 6);
    expect(GRID_BLOCKS).toBe(4);
    expect(CELL_STRIDE).toBe(BLOCK_SIZE + ROAD_WIDTH);
    expect(WORLD_HALF_EXTENT).toBe((GRID_BLOCKS * CELL_STRIDE + ROAD_WIDTH) / 2);
  });

  it('defines all four vehicle archetypes with spec max speeds and costs', () => {
    expect(VEHICLE_ARCHETYPES.sedan).toMatchObject({ maxSpeed: 28, maxHp: 100, cost: 0 });
    expect(VEHICLE_ARCHETYPES.sports).toMatchObject({ maxSpeed: 40, maxHp: 85, cost: 500 });
    expect(VEHICLE_ARCHETYPES.suv).toMatchObject({ maxSpeed: 24, maxHp: 160, cost: 350 });
    expect(VEHICLE_ARCHETYPES.police).toMatchObject({ maxSpeed: 34, maxHp: 130 });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/sim/constants.test.ts`
Expected: FAIL with module not found `../../src/sim/constants`

- [ ] **Step 4: Implement `src/sim/constants.ts` and `src/sim/types.ts`**

Define all pinned spec constants in `src/sim/constants.ts` and pure TypeScript interfaces/enums (`InputButton` bitmask: `SPRINT=1`, `JUMP=2`, `FIRE=4`, `INTERACT=8`, `HANDBRAKE=16`) in `src/sim/types.ts`.

- [ ] **Step 5: Run test and typecheck to verify pass**

Run: `npx vitest run tests/sim/constants.test.ts && npx tsc --noEmit`
Expected: PASS, 0 TypeScript errors.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html src/sim/constants.ts src/sim/types.ts tests/sim/constants.test.ts
git commit -m "chore: scaffold vite typescript project with core sim constants and types"
```

---

### Task 2: Deterministic PRNG & Procedural City Generator

**Files:**
- Create: `src/world/prng.ts`
- Create: `src/world/cityGenerator.ts`
- Test: `tests/world/cityGenerator.test.ts`

**Interfaces:**
- Consumes: `src/sim/constants.ts` (`GRID_BLOCKS`, `BLOCK_SIZE`, `ROAD_WIDTH`, `CELL_STRIDE`, `WORLD_HALF_EXTENT`)
- Produces:
  - `src/world/prng.ts`: `normalizeRoomCode(raw: string): string`, `roomCodeToSeed(roomCode: string): number`, `createPrng(seed: number): () => number`
  - `src/world/cityGenerator.ts`: `BuildingDef`, `RampDef`, `ParkDef`, `RoadNode`, `SpawnPoint`, `CityData`, `generateCity(seed: number): CityData`

- [ ] **Step 1: Write the failing test in `tests/world/cityGenerator.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { normalizeRoomCode, roomCodeToSeed } from '../../src/world/prng';
import { generateCity } from '../../src/world/cityGenerator';
import { WORLD_HALF_EXTENT } from '../../src/sim/constants';

describe('room code normalization & deterministic city', () => {
  it('normalizes mixed-case and whitespace room codes to identical seeds', () => {
    expect(normalizeRoomCode('  gta-99! ')).toBe('GTA99');
    expect(roomCodeToSeed('  ab12cd ')).toBe(roomCodeToSeed('AB12CD'));
  });

  it('generates identical CityData for the same seed', () => {
    const a = generateCity(12345);
    const b = generateCity(12345);
    expect(a).toEqual(b);
  });

  it('produces spec block distribution, road graph, ramps, and spawns inside bounds', () => {
    const city = generateCity(424242);
    expect(city.parks).toHaveLength(2);
    expect(city.ramps.length).toBeGreaterThanOrEqual(4);
    expect(city.roadNodes).toHaveLength(25); // 5x5 intersections
    expect(city.playerSpawns).toHaveLength(8);
    expect(city.vehicleSpawns).toHaveLength(10);
    for (const b of city.buildings) {
      expect(Math.abs(b.x) + b.width / 2).toBeLessThanOrEqual(WORLD_HALF_EXTENT);
      expect(Math.abs(b.z) + b.depth / 2).toBeLessThanOrEqual(WORLD_HALF_EXTENT);
      expect(b.height).toBeGreaterThanOrEqual(10);
      expect(b.height).toBeLessThanOrEqual(34);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/world/cityGenerator.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/world/prng.ts` and `src/world/cityGenerator.ts`**

- `normalizeRoomCode`: trims, strips non-alphanumeric chars, uppercases, slices to max 12 chars.
- `roomCodeToSeed`: FNV-1a 32-bit hash of normalized room code.
- `createPrng`: `mulberry32`.
- `generateCity(seed)`: creates 4×4 blocks centered at `(0, 0)`, assigns exactly 2 park blocks, 2 stunt-plaza blocks (2 ramps each, `18°` incline, `6` m wide, `12` m long), and 12 building blocks (2–4 buildings each with non-overlapping sub-lot footprints and heights `10..34` m). Builds 5×5 road intersection graph with neighbor indices, 8 sidewalk player spawns, and 10 curb vehicle spawns (mix of `sedan`, `sports`, `suv`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/world/cityGenerator.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/world/prng.ts src/world/cityGenerator.ts tests/world/cityGenerator.test.ts
git commit -m "feat(world): add deterministic PRNG and 4x4 procedural city generator"
```

---

### Task 3: Rapier3D Physics World & Arcade Vehicle Controller

**Files:**
- Create: `src/sim/physicsWorld.ts`
- Create: `src/sim/vehiclePhysics.ts`
- Test: `tests/sim/vehiclePhysics.test.ts`

**Interfaces:**
- Consumes: `src/world/cityGenerator.ts` (`CityData`), `src/sim/constants.ts`, `src/sim/types.ts`
- Produces:
  - `src/sim/physicsWorld.ts`: `PhysicsWorld` class (`static async create(city: CityData): Promise<PhysicsWorld>`, `addVehicle(id, archetype, pos, yaw)`, `removeVehicle(id)`, `step(dt)`, `castRay(origin, dir, maxDist, excludeHandle?)`, `isPointClearOfBuildings(x, y, z, radius)`, `getVehicleTransform(id)`)
  - `src/sim/vehiclePhysics.ts`: `VehicleDriveInput`, `applyArcadeVehicleControl(world: PhysicsWorld, vehicleId: string, archetype: VehicleArchetypeId, input: VehicleDriveInput, dt: number): { speed: number; drifting: boolean }`

- [ ] **Step 1: Write the failing test in `tests/sim/vehiclePhysics.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { generateCity } from '../../src/world/cityGenerator';
import { PhysicsWorld } from '../../src/sim/physicsWorld';
import { applyArcadeVehicleControl } from '../../src/sim/vehiclePhysics';

describe('PhysicsWorld & arcade vehicle physics', () => {
  it('accelerates a sedan forward and caps near maxSpeed', async () => {
    const city = generateCity(101);
    const physics = await PhysicsWorld.create(city);
    const spawn = city.vehicleSpawns[0];
    physics.addVehicle('v1', 'sedan', { x: spawn.x, y: 1.0, z: spawn.z }, spawn.yaw);

    let lastSpeed = 0;
    for (let i = 0; i < 90; i++) {
      const res = applyArcadeVehicleControl(physics, 'v1', 'sedan', { throttle: 1, steer: 0, handbrake: false }, 1 / 30);
      physics.step(1 / 30);
      lastSpeed = res.speed;
    }
    expect(lastSpeed).toBeGreaterThan(15);
    expect(lastSpeed).toBeLessThanOrEqual(31);
  });

  it('self-rights an upside-down vehicle via upright stabilization torque', async () => {
    const city = generateCity(101);
    const physics = await PhysicsWorld.create(city);
    physics.addVehicle('v2', 'sedan', { x: 0, y: 2.0, z: 0 }, 0);
    // Flip upside down (180 deg around Z)
    physics.setVehicleRotation('v2', { x: 0, y: 0, z: 1, w: 0 });

    for (let i = 0; i < 120; i++) {
      applyArcadeVehicleControl(physics, 'v2', 'sedan', { throttle: 0, steer: 0, handbrake: false }, 1 / 30);
      physics.step(1 / 30);
    }
    const tf = physics.getVehicleTransform('v2');
    // Up vector Y component of quaternion: 1 - 2*(x*x + z*z)
    const upY = 1 - 2 * (tf.rot.x * tf.rot.x + tf.rot.z * tf.rot.z);
    expect(upY).toBeGreaterThan(0.75);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/vehiclePhysics.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/physicsWorld.ts` and `src/sim/vehiclePhysics.ts`**

- `PhysicsWorld.create(city)` calls `await RAPIER.init()`, creates gravity `{ x: 0, y: -20, z: 0 }`, static ground plane, 4 perimeter walls at `±WORLD_HALF_EXTENT`, static cuboids for each building, rotated cuboids for each ramp.
- `applyArcadeVehicleControl` casts downward ground check ray from chassis center, applies spring-damper hover/grounding impulse, forward acceleration up to `archetype.maxSpeed`, yaw angular velocity scaled by forward speed, lateral velocity damping (high grip normally, reduced grip when `handbrake` is true for drift), and upright restoration torque whenever chassis `up.y < 0.95`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/vehiclePhysics.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/physicsWorld.ts src/sim/vehiclePhysics.ts tests/sim/vehiclePhysics.test.ts
git commit -m "feat(sim): add Rapier3D physics world and arcade vehicle controller"
```

---

### Task 4: Authoritative Host Simulation (Players, Vehicles, Safe Enter/Exit)

**Files:**
- Create: `src/sim/hostSimulation.ts`
- Test: `tests/sim/hostSimulation.test.ts`

**Interfaces:**
- Consumes: `src/world/cityGenerator.ts`, `src/sim/physicsWorld.ts`, `src/sim/vehiclePhysics.ts`, `src/sim/constants.ts`, `src/sim/types.ts`
- Produces:
  - `src/sim/hostSimulation.ts`: `HostSimulation` class (`static async create(citySeed: number): Promise<HostSimulation>`, `addPlayer(id, name)`, `removePlayer(id)`, `setPlayerInput(id, input)`, `tick()`, `getSnapshot(): WorldSnapshot`, `getCity(): CityData`)

- [ ] **Step 1: Write the failing test in `tests/sim/hostSimulation.test.ts`**

```ts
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
    // Place car flush against building +X wall
    const flushX = b.x + b.width / 2 + 1.1;
    sim.teleportVehicleForTest(v0.id, { x: flushX, y: 1.0, z: b.z });
    sim.teleportPlayerForTest('p1', { x: flushX + 1.5, y: 1.0, z: b.z });

    // Enter
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();
    // Release interact then press again to exit
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weaponSlot: 0 });
    sim.tick();
    sim.setPlayerInput('p1', { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: InputButton.INTERACT, weaponSlot: 0 });
    sim.tick();

    const p1 = sim.getSnapshot().players.find((p) => p.id === 'p1')!;
    expect(p1.vehicleId).toBeNull();
    expect(sim.isPointClearOfBuildings(p1.pos.x, p1.pos.y, p1.pos.z, 0.4)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/hostSimulation.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/hostSimulation.ts`**

- Spawns initial 10 vehicles from `city.vehicleSpawns`.
- Processes players in deterministic sorted `id` order each tick.
- Rising-edge detection for `InputButton.INTERACT`: if on foot, finds nearest vehicle within `ENTER_VEHICLE_RADIUS (3.5 m)` with an open seat (`seats[0]` then `seats[1]`). If inside a vehicle, probes exit offsets `[left, right, back, front, roof]` via `physics.isPointClearOfBuildings` and places player at the first clear spot.
- On-foot movement: velocity from camera-relative `moveX`/`moveZ`, sprint multiplier, jump when grounded, horizontal collision resolution against buildings & world bounds.
- Driving: driver input feeds `applyArcadeVehicleControl`; all seated players track vehicle position.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/hostSimulation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/hostSimulation.ts tests/sim/hostSimulation.test.ts
git commit -m "feat(sim): implement authoritative HostSimulation with walking and safe vehicle enter/exit"
```

---

### Task 5: P2P Protocol, Snapshot Interpolation Buffer & RoomSession (Trystero)

**Files:**
- Create: `src/net/protocol.ts`
- Create: `src/net/transport.ts`
- Create: `src/net/snapshotBuffer.ts`
- Create: `src/net/roomSession.ts`
- Test: `tests/net/roomSession.test.ts`

**Interfaces:**
- Consumes: `src/sim/types.ts`, `src/sim/constants.ts`, `src/sim/hostSimulation.ts`, `src/world/prng.ts`
- Produces:
  - `src/net/protocol.ts`: `sanitizePlayerInput(raw: unknown): PlayerInput`, `RoomInitMsg`, `ChatPacket`, `NetworkEvent`
  - `src/net/transport.ts`: `NetworkTransport`, `TrysteroTransport`, `MockTransportHub`
  - `src/net/snapshotBuffer.ts`: `SnapshotBuffer` (`push(snapshot, recvTimeMs)`, `sample(renderTimeMs): WorldSnapshot | null`)
  - `src/net/roomSession.ts`: `RoomSession` (`createHost(code, name, transport)`, `joinPeer(code, name, transport)`, `sendLocalInput(input)`, `sendChat(text)`, `update(nowMs)`, `getRenderSnapshot(nowMs)`, `getStatus()`, `destroy()`)

- [ ] **Step 1: Write the failing test in `tests/net/roomSession.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { sanitizePlayerInput } from '../../src/net/protocol';
import { SnapshotBuffer } from '../../src/net/snapshotBuffer';
import { MockTransportHub } from '../../src/net/transport';
import { RoomSession } from '../../src/net/roomSession';

describe('protocol sanitization, interpolation & P2P RoomSession', () => {
  it('sanitizes NaN and out-of-range remote PlayerInput without throwing', () => {
    const clean = sanitizePlayerInput({
      moveX: Number.NaN,
      moveZ: 99,
      yaw: Number.POSITIVE_INFINITY,
      pitch: -50,
      buttons: 0xffff,
      weaponSlot: 99,
    });
    expect(clean.moveX).toBe(0);
    expect(clean.moveZ).toBe(1);
    expect(clean.yaw).toBe(0);
    expect(clean.pitch).toBeGreaterThanOrEqual(-Math.PI / 2);
    expect(clean.weaponSlot).toBe(2);
  });

  it('interpolates vehicle position smoothly between buffered snapshots', () => {
    const buf = new SnapshotBuffer(100);
    const base = { tick: 1, serverTimeMs: 1000, players: [], vehicles: [{ id: 'v1', archetype: 'sedan' as const, pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 }, speed: 10, hp: 100, seats: [null, null] as [null, null] }] };
    const next = { ...base, tick: 2, serverTimeMs: 1100, vehicles: [{ ...base.vehicles[0], pos: { x: 10, y: 0, z: 0 } }] };
    buf.push(base, 1000);
    buf.push(next, 1100);
    // At renderTimeMs = 1150 with 100ms delay -> target sample time 1050 -> x = 5
    const sampled = buf.sample(1150)!;
    expect(sampled.vehicles[0].pos.x).toBeCloseTo(5, 2);
  });

  it('connects Host and Peer via MockTransportHub and detects host timeout > 5000ms', async () => {
    const hub = new MockTransportHub();
    const host = await RoomSession.createHost('gta 42', 'HostUser', hub.createTransport('host-peer'));
    const peer = await RoomSession.joinPeer('GTA42', 'GuestUser', hub.createTransport('guest-peer'));

    // Pump initial handshake and one snapshot
    host.update(1000);
    host.update(1060);
    peer.update(1060);

    expect(peer.getStatus()).toBe('connected');
    expect(peer.getCitySeed()).toBe(host.getCitySeed());

    // Simulate host silence for > 5000ms
    peer.update(6200);
    expect(peer.getStatus()).toBe('host_disconnected');

    host.destroy();
    peer.destroy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/net/roomSession.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/net/protocol.ts`, `src/net/transport.ts`, `src/net/snapshotBuffer.ts`, `src/net/roomSession.ts`**

- `TrysteroTransport` wraps `joinRoom({ appId: 'web-gta-p2p-v1' }, normalizedCode)` from `trystero/nostr`, exposing `makeAction` channels: `init`, `input`, `snap`, `chat`, `event`.
- `RoomSession` runs fixed-step `HostSimulation` ticks when `role === 'host'`, broadcasts snapshots every `50` ms (`SNAPSHOT_HZ = 20`), relays chat to all peers, and on `role === 'peer'` tracks `lastSnapshotRecvMs` and flips status to `'host_disconnected'` when `nowMs - lastSnapshotRecvMs > HOST_TIMEOUT_MS` (`5000`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/net/roomSession.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/net/protocol.ts src/net/transport.ts src/net/snapshotBuffer.ts src/net/roomSession.ts tests/net/roomSession.test.ts
git commit -m "feat(net): add P2P Trystero transport, protocol sanitizer, snapshot buffer, and RoomSession"
```

---

### Task 6: Three.js Sunny Daytime Renderer & Third-Person Camera

**Files:**
- Create: `src/render/cityRenderer.ts`
- Create: `src/render/entityRenderer.ts`
- Create: `src/render/cameraController.ts`

**Interfaces:**
- Consumes: `src/world/cityGenerator.ts` (`CityData`), `src/sim/types.ts` (`WorldSnapshot`, `PlayerState`, `VehicleState`), `src/sim/constants.ts`
- Produces:
  - `src/render/cityRenderer.ts`: `CityScene` (`constructor(container: HTMLElement, city: CityData)`, `render()`, `resize()`, `getScene()`, `getCamera()`, `dispose()`)
  - `src/render/entityRenderer.ts`: `EntityRenderer` (`constructor(scene: THREE.Scene)`, `sync(snapshot: WorldSnapshot, localPlayerId: string, dt: number)`, `dispose()`)
  - `src/render/cameraController.ts`: `CameraController` (`update(camera: THREE.PerspectiveCamera, snapshot: WorldSnapshot, localPlayerId: string, yaw: number, pitch: number, city: CityData, dt: number)`)

- [ ] **Step 1: Implement `src/render/cityRenderer.ts`**

Set up WebGLRenderer (antialias, PCFSoftShadowMap), sky background `#87ceeb` + subtle horizon fog, warm sun `DirectionalLight` with shadow frustum covering the city, `HemisphereLight`, asphalt road grid with dashed lane markings, concrete sidewalks, low-poly flat-shaded buildings with procedural canvas window textures, park grass/trees, and yellow/concrete stunt ramps.

- [ ] **Step 2: Implement `src/render/entityRenderer.ts`**

Build reusable procedural low-poly meshes:
- Character: torso + head + arms/legs + floating nickname sprite (`CanvasTexture`), animated walking leg swing, hidden when seated inside a vehicle.
- Vehicles (`sedan`, `sports`, `suv`, `police`): chassis, cabin, windshield, 4 wheels, headlights/taillights, and red/blue roof lightbar on `police`. Syncs positions/quaternions directly from interpolated `WorldSnapshot`.

- [ ] **Step 3: Implement `src/render/cameraController.ts`**

Third-person orbit behind local player (`distance = 5.5` m on foot, `8.0` m driving) using `yaw`/`pitch`, ray-clamping camera distance against `city.buildings` AABBs so the camera never clips inside a building wall.

- [ ] **Step 4: Run typecheck and production build to verify**

Run: `npx tsc --noEmit && npm run build`
Expected: PASS, clean Vite bundle.

- [ ] **Step 5: Commit**

```bash
git add src/render/cityRenderer.ts src/render/entityRenderer.ts src/render/cameraController.ts
git commit -m "feat(render): add Three.js sunny daytime city, procedural entities, and orbit camera"
```

---

### Task 7: Input Manager, Lobby, HUD, Minimap, Chat & Main Entrypoint

**Files:**
- Create: `src/input/inputManager.ts`
- Create: `src/ui/lobbyView.ts`
- Create: `src/ui/hudView.ts`
- Create: `src/ui/minimapView.ts`
- Create: `src/ui/chatView.ts`
- Create: `src/styles.css`
- Create: `src/main.ts`

**Interfaces:**
- Consumes: `src/net/roomSession.ts`, `src/render/cityRenderer.ts`, `src/render/entityRenderer.ts`, `src/render/cameraController.ts`, `src/world/prng.ts`
- Produces: Complete runnable SPA (`npm run dev` / `npm run build`).

- [ ] **Step 1: Implement `src/input/inputManager.ts`**

Captures `WASD`, `Shift`, `Space`, `F`/`E`, mouse movement (Pointer Lock on canvas click), and disables gameplay keys while chat input is focused. Exposes `getInput(): PlayerInput`, `releasePointerLock()`, `setChatFocused(focused: boolean)`.

- [ ] **Step 2: Implement `src/ui/lobbyView.ts`, `src/ui/hudView.ts`, `src/ui/minimapView.ts`, `src/ui/chatView.ts`, and `src/styles.css`**

- `LobbyView`: parses `?room=CODE` from URL, nickname input, **Create Room** (generates 6-char code and updates `history.replaceState` URL), **Join Room**.
- `HudView`: HP bar, speedometer (`Math.round(speed * 3.6) km/h`), room code + copy-link button, interact prompt (`[F] Enter ...` when within `3.5` m of a car), crosshair, and **Host Disconnected** modal (releases Pointer Lock automatically when shown).
- `MinimapView`: `160×160` 2D canvas drawing city buildings, roads, local player heading triangle, remote players (cyan), and vehicles (amber/gray).
- `ChatView`: scrollable message list + `T`/`Enter` to focus input and send via `RoomSession.sendChat`.

- [ ] **Step 3: Wire everything together in `src/main.ts`**

Connect Lobby -> `RoomSession` (`TrysteroTransport`) -> `CityScene` + `EntityRenderer` + `CameraController` + `InputManager` + HUD/Minimap/Chat inside `requestAnimationFrame`.

- [ ] **Step 4: Run full test suite, typecheck, and build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: All tests PASS, 0 TS errors, clean `dist/` build.

- [ ] **Step 5: Commit**

```bash
git add src/input/inputManager.ts src/ui/ src/styles.css src/main.ts
git commit -m "feat(app): wire lobby, HUD, minimap, chat, and playable M1 P2P loop"
```
