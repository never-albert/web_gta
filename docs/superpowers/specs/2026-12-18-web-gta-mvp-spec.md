# Web GTA P2P Multiplayer — MVP Specification

**Date:** 2026-12-18
**Status:** Approved for planning

## 1. Vision & Core Experience

A pure client-side, serverless 3D low-poly multiplayer GTA sandbox running in the browser. Players create or join a room via a short room code or shareable URL (`?room=CODE`), connect directly via WebRTC P2P (`trystero`), and roam a deterministic sunny daytime city (~4×4 blocks). One player (the room creator) acts as the **authoritative host** running the Rapier3D physics simulation, combat/explosion rules, economy, and police pursuit AI; all other peers send compact input packets and render smoothly interpolated world snapshots.

## 2. Tech Stack & Global Constraints

- **Runtime & Bundler:** Vite 6 + TypeScript 5 (strict mode), ES modules, static SPA output (zero backend server).
- **3D Renderer:** `three` (`>=0.170.0`) + `@types/three`, sunny daytime palette (sky `#87ceeb`, sun directional light with soft PCF shadows, hemisphere ambient light, low-poly flat-shaded procedural meshes).
- **Physics:** `@dimforge/rapier3d-compat` (WASM, single-bundle compatible, runs in browser on Host and optionally for local visual raycasts/queries).
- **Networking:** `trystero` (using `trystero/nostr` with configurable relay list; room ID normalized to uppercase alphanumeric `4–12` chars; fallback-friendly strategy interface so transport is mockable in tests).
- **Testing:** `vitest` (`>=3.0.0`) for all deterministic logic (PRNG, city generation, physics simulation, protocol serialization, combat, economy, wanted/police AI, audio synthesis graph).
- **Browser Target:** Modern Chromium/Firefox/Safari with WebGL2, WebRTC DataChannel, Pointer Lock API, and Web Audio API.
- **No external runtime asset dependencies:** All geometry, textures (procedural canvas textures if needed), and sound effects (Web Audio API synthesis) are generated in code. Instant load, zero CORS/CDN asset breakage.
- **Deterministic City:** Given the same numeric `citySeed` (derived from room code), Host and every Peer generate the exact same road grid, building footprints/heights, parks, ramps, and spawn points.

## 3. Architecture & Network Model

### 3.1 Host-Authoritative Star Topology
- **Host (Room Creator):**
  - Runs the authoritative fixed-timestep simulation (`SIM_HZ = 30`, `DT = 1 / 30` s).
  - Owns Rapier3D physics world (static city colliders, dynamic vehicle rigid bodies, kinematic/dynamic character controllers, police cruisers/officers).
  - Applies local Host input + latest remote Peer inputs each tick.
  - Validates all state transitions: vehicle enter/exit, shooting hitscan/damage, vehicle explosions, respawns, shop purchases, wanted stars, and police AI.
  - Broadcasts compressed world snapshots at `SNAPSHOT_HZ = 20` over unreliable WebRTC action channel, and discrete events (chat, killfeed, explosions, gunfire VFX, room meta) over reliable WebRTC action channel.
- **Peer (Joining Player):**
  - Connects to room via `trystero` (`?room=CODE` or manual entry).
  - Receives `RoomInit` message (`citySeed`, `hostId`, local `playerId`, initial full snapshot).
  - Sends `PlayerInput` packets at `INPUT_HZ = 30` to Host (movement axes, look yaw/pitch, buttons bitmask: sprint, jump, fire, interact/enter-exit, handbrake, weaponSlot `0..2`).
  - Buffers incoming snapshots and renders entities with `INTERP_DELAY_MS = 100` linear/slerp interpolation, plus light local camera responsiveness.
- **Host Disconnect Handling:**
  - If the Host disconnects or heartbeat times out (`HOST_TIMEOUT_MS = 5000`), Peers display a clean overlay ("Host disconnected") with buttons to **Return to Lobby** or **Start New Room**.

### 3.2 Shared Simulation vs Renderer Separation
- Pure simulation and protocol modules live under `src/sim/`, `src/world/`, `src/net/` with **zero DOM/Three.js imports** so they run cleanly in Vitest (Node environment) with deterministic seeds.
- Three.js rendering, input capture, HUD, and Web Audio live under `src/render/`, `src/input/`, `src/ui/`, `src/audio/`.

## 4. World & Procedural City (`src/world/`)

- **Grid:** `4 × 4` city blocks (`GRID_BLOCKS = 4`).
- **Dimensions:**
  - `BLOCK_SIZE = 44` m (lot interior)
  - `ROAD_WIDTH = 14` m (2 lanes + sidewalks)
  - `CELL_STRIDE = BLOCK_SIZE + ROAD_WIDTH = 58` m
  - Total playable city span: `4 * 58 + 14 = 246` m × `246` m, surrounded by low perimeter barrier walls (`WORLD_HALF_EXTENT = 123` m) so players cannot fall off the world.
- **Block Types (seeded PRNG `mulberry32`):**
  - **Downtown / Residential (12 blocks):** 2–4 low-poly buildings per block with varied heights (`10..34` m), warm concrete/terracotta/pastel palettes, procedural window strips, roof AC units.
  - **Central Park (2 blocks):** Grass quad, low-poly trees, benches, open driving space.
  - **Stunt Plaza / Parking Lot (2 blocks):** Open asphalt lot + 2 drivable low-poly stunt ramps (`18°` incline, `6` m wide, `12` m long).
- **Road Network & Waypoints:**
  - Grid of `5 × 5` intersections at road centerlines, forming a directed/undirected road graph used by Police AI pathfinding and vehicle spawns.
- **Spawn Points:**
  - `8` player spawn points on sidewalks around central blocks.
  - `10` initial parked civilian/sports/SUV vehicles along curb lanes.

## 5. Core Gameplay Mechanics

### 5.1 On-Foot Character (`Milestone 1`)
- Third-person orbit camera (mouse look via Pointer Lock, smooth collision clamp against buildings).
- Controls: `WASD` move relative to camera yaw, `Shift` sprint, `Space` jump, `F` or `E` enter/exit nearest vehicle within `3.5` m.
- Speeds: walk `6.0` m/s, sprint `9.5` m/s, jump impulse `6.5` m/s.
- Capsule collider: radius `0.4` m, half-height `0.55` m (total height `1.9` m).

### 5.2 Vehicles & Arcade Driving (`Milestone 1`)
- **4 Vehicle Archetypes:**
  1. `sedan` — maxSpeed `28` m/s, accel `14` m/s², turnRate `2.3` rad/s, maxHp `100`, cost `$0` (free / world spawn)
  2. `sports` — maxSpeed `40` m/s, accel `22` m/s², turnRate `2.7` rad/s, maxHp `85`, cost `$500`
  3. `suv` — maxSpeed `24` m/s, accel `12` m/s², turnRate `1.9` rad/s, maxHp `160`, cost `$350`
  4. `police` — maxSpeed `34` m/s, accel `18` m/s², turnRate `2.5` rad/s, maxHp `130`, flashing red/blue lightbar (AI & stealable)
- **Seating:** `1` driver + `1` passenger seat (`seats: [driverId | null, passengerId | null]`). Driver controls vehicle; passenger rides along and can exit anytime.
- **Physics:** Rapier3D dynamic cuboid rigid body (`2.0 × 1.0 × 4.2` m) with grounded raycast suspension force, arcade lateral grip (reduced when `Space` handbrake is held for drifting), upright stabilization torque (prevents permanent turtle flips), and high-speed collision damage to pedestrians/players (`speed > 8` m/s deals proportional impact damage).

### 5.3 HUD, Minimap & Chat (`Milestone 1`)
- **Lobby Screen:** Nickname input (default `Player_XXXX`), **Create Room** button (generates 6-char room code, updates URL `?room=CODE`, copy-link button), **Join Room** input + button.
- **In-Game HUD:**
  - Top-left: 2D Canvas Minimap (`160×160` px) showing roads, buildings, local player arrow, remote players (cyan), vehicles (gray/yellow), police (red/blue pulsing).
  - Top-right: Wanted stars (`0..5`), Cash (`$`), Weapon name + ammo, Room code + player count + copy-link button.
  - Bottom-left: Scrollable chat log + `T` / `Enter` to focus chat input (releases pointer lock cleanly while typing).
  - Bottom-right: HP bar, Speedometer (`km/h` when driving).
  - Center: Crosshair (visible on foot when pointer locked) + interact prompt (`[F] Enter Sports Car`).

### 5.4 Combat, Weapons, Explosions & Respawn (`Milestone 2`)
- **3 Weapons** (keys `1`, `2`, `3` or scroll wheel):
  1. `pistol` — damage `22`, fireRate `3.0` shots/s, range `55` m, spread `0.015` rad, pellets `1`, mag `12`, reload `1.2` s (infinite reserve)
  2. `smg` — damage `14`, fireRate `9.0` shots/s, range `45` m, spread `0.045` rad, pellets `1`, mag `30`, reload `1.6` s (infinite reserve)
  3. `shotgun` — damage `12` × `6` pellets, fireRate `1.1` shots/s, range `24` m, spread `0.09` rad, mag `6`, reload `2.0` s (infinite reserve)
- **Hit Detection:** Host-authoritative Rapier3D raycast from shooter eye position along aim direction. Hits players (excluding self & same-car occupants), police officers, vehicles, and buildings.
- **Vehicle Damage & Explosions:**
  - Below `35%` HP: vehicle emits dark smoke particles.
  - At `0` HP: vehicle explodes — deals splash damage (`120` at center falling off linearly to `0` at `8.0` m radius) + radial physics impulse to nearby vehicles/players, ejects/kills occupants, turns charred, and respawns cleanly at a free spawn point after `15` s.
- **Player Death & Respawn:**
  - `maxHp = 100`. At `0` HP: enters `dead` state for `RESPAWN_DELAY_S = 4.0` s ("WASTED" banner), drops wanted stars to `0`, then respawns at a random sidewalk spawn with full HP.
- **Killfeed:** Top-right toast feed showing last `5` events (`Alice [SMG] Bob`, `Bob [Explosion]`, `Alice [Car] Police`).

### 5.5 Economy, Vehicle Spawner & Leaderboard (`Milestone 2`)
- **Cash (`$`):**
  - Starting cash: `$200`.
  - Rewards: `+$150` per player frag, `+$75` per police takedown, `+$100` per surviving a wanted star cooldown.
- **Vehicle Shop / Garage Menu (`B` key):**
  - Spend cash to spawn a `sedan` (`$0`, 20s cooldown), `suv` (`$350`), or `sports` (`$500`) on the nearest clear road offset (`6` m in front of player, validated for obstacle clearance by Host).
  - Max active vehicles in world capped at `MAX_VEHICLES = 18` (oldest empty non-police vehicle recycled if limit exceeded).
- **Leaderboard (`Tab` key overlay):**
  - Table of all connected players: Nickname, Role (Host/Peer), Frags, Deaths, Cash, Wanted Stars.

### 5.6 Wanted System & Host Police AI (`Milestone 3`)
- **Wanted Level (`0..5` stars):**
  - Crimes add heat: shooting near/hitting player (`+1` star), killing player (`+1` star, min 2), stealing a police car (`+2` stars), killing a police officer (`+1` star, up to 5).
  - **Cooldown:** If no police unit has line-of-sight or is within `45` m for `20` s, wanted level decays by `1` star (awarding `+$100` evasion bonus when dropping to `0`).
- **Host Police AI:**
  - Active police count scales with max wanted level across all players (capped at `MAX_POLICE_UNITS = 6` total across the room to protect Host CPU & WebRTC bandwidth).
  - **1–2 stars:** Patrol cruisers drive toward wanted player along road graph, attempt PIT/ramming, stop within `16` m and deploy `1` officer on foot with pistol.
  - **3–5 stars:** Faster intercept cruisers (`up to 3` cruisers + `up to 3` officers) with tighter road pursuit and higher firing cadence.
  - Officers are killable (`60` HP), drop no persistent clutter, and despawn `10` s after death or when all players have `0` stars.

### 5.7 Procedural Web Audio SFX (`Milestone 3`)
- Unlocked on first user gesture; mute toggle (`M` key) + master volume slider in HUD.
- **Synthesized SFX (Web Audio API):**
  - Vehicle engine loop: sawtooth + lowpass filter with pitch/cutoff mapped to local vehicle speed & RPM.
  - Tire screech: bandpass-filtered noise burst during drift/handbrake.
  - Gunshots: distinct short noise + pitch-drop envelopes for pistol, SMG, shotgun (distance-attenuated for remote shots).
  - Explosion: low-frequency sub boom + long filtered noise decay.
  - Police siren: dual-tone oscillator wail when a police cruiser is within `60` m.
  - UI clicks / cash chime / wasted low-pass thud.

## 6. Milestone Delivery Plan

1. **Milestone 1 (`docs/superpowers/plans/2026-12-18-m1-core-city-driving-p2p.md`):** Project scaffold, deterministic city generator, Rapier3D physics & arcade driving, Trystero Host-authoritative P2P networking, Three.js sunny daytime renderer, lobby/HUD/minimap/chat. → *Playable multiplayer driving & walking in the city.*
2. **Milestone 2 (`docs/superpowers/plans/2026-12-18-m2-combat-economy-leaderboard.md`):** Weapons & hitscan combat, vehicle smoke/explosions, player death/respawn/WASTED, killfeed, cash economy, vehicle spawn menu (`B`), Tab leaderboard. → *Full multiplayer PvP & sandbox economy.*
3. **Milestone 3 (`docs/superpowers/plans/2026-12-18-m3-police-wanted-audio.md`):** Wanted star system & decay, road-graph pathfinding & Host Police AI (cruisers + officers), police visual/minimap integration, procedural Web Audio SFX engine + mute/volume UI. → *Complete Web GTA MVP.*
