# Milestone 2: Combat, Vehicle Explosions, Economy & Leaderboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Host-authoritative hitscan gunplay (pistol, SMG, shotgun), vehicle smoke and chain-safe explosions, player death/respawn ("WASTED") with killfeed, cash economy, vehicle spawn shop (`B`), and live `Tab` leaderboard on top of Milestone 1.

**Architecture:** All combat rules (`src/sim/weapons.ts`, `src/sim/combatSystem.ts`) and economy/shop rules (`src/sim/economySystem.ts`) execute exclusively inside `HostSimulation` and emit discrete reliable `NetworkEvent`s (`gunshot`, `explosion`, `killfeed`) alongside updated player/vehicle fields in `WorldSnapshot`. Clients render tracers, smoke/fireball VFX, WASTED banner, killfeed, shop modal, and leaderboard purely from Host state and events.

**Tech Stack:** TypeScript 5, Three.js, `@dimforge/rapier3d-compat`, `trystero`, Vitest (continuing Milestone 1 repo).

**Spec:** `docs/superpowers/specs/2026-12-18-web-gta-mvp-spec.md`

## Global Constraints

- Host-authoritative validation for all damage, ammo/reload, explosions, cash, vehicle spawns, and frags/deaths.
- Zero external runtime assets: bullet tracers, muzzle flash, vehicle smoke, and explosion fireballs are procedural Three.js geometry/particles.
- Pure simulation modules under `src/sim/` remain free of DOM/Three.js imports and fully testable in Vitest.
- Exact spec weapon stats: `pistol` (22 dmg, 3.0/s, 55m, 12 mag, 1.2s reload), `smg` (14 dmg, 9.0/s, 45m, 30 mag, 1.6s reload), `shotgun` (12×6 dmg, 1.1/s, 24m, 6 mag, 2.0s reload).
- Exact spec economy values: start `$200`, player frag `+$150`, police takedown `+$75`, wanted evasion `+$100`, `MAX_VEHICLES = 18`, `RESPAWN_DELAY_S = 4.0`.

## Review Focus

- **Dead player action lockout:** A player in `dead` state sending `FIRE`, `INTERACT`, or `spawn_vehicle` during the `4.0` s respawn timer must be completely ignored by Host (pinned in Task 2).
- **Chain-reaction explosions without recursion bugs:** When Vehicle A explodes and reduces adjacent Vehicle B to `0` HP on the same tick, Vehicle B must explode cleanly once without infinite recursion or double-counting damage (pinned in Task 2).
- **Weapon rate-limit & vehicle firing guard:** Rapidly toggling `FIRE` faster than `1 / fireRate` or firing while seated in a vehicle must never deal extra damage or consume ammo (pinned in Task 1).
- **Safe vehicle shop spawn & pool cap:** Buying a vehicle (`B`) while facing a building wall must probe a clear road spot or fail without charging cash; spawning at `MAX_VEHICLES (18)` must recycle the oldest empty non-police car (pinned in Task 3).
- **Self-kill economy guard:** Dying to one's own car explosion must increment `deaths` and emit a killfeed entry, but must NOT increment `frags` or grant `+$150` cash (pinned in Task 2 & Task 3).

---

## File Structure

- `src/sim/weapons.ts` — Weapon definitions (`WEAPONS`), per-player weapon state (ammo, reload timer, cooldown), deterministic spread ray generator, and `tryFireWeapon`.
- `src/sim/combatSystem.ts` — Host-authoritative hitscan raycasting against players & vehicles, high-speed vehicle ramming damage (`speed > 8` m/s), vehicle explosion queue (splash damage `120` over `8` m + radial impulse + charred state + `15` s respawn), player death (`RESPAWN_DELAY_S = 4.0`) & respawn.
- `src/sim/economySystem.ts` — Cash rewards, `B` shop purchase validation (`sedan` `$0` 20s cooldown, `suv` `$350`, `sports` `$500`), clear-spot spawn probing, `MAX_VEHICLES = 18` recycling.
- `src/sim/types.ts` — Extended with weapon/ammo/dead/respawnTimer/cash/frags/deaths fields on `PlayerState`, `burned/respawnTimer` on `VehicleState`, and `GunshotEvent`, `ExplosionEvent`, `KillfeedEvent`, `ShopRequest`.
- `src/sim/hostSimulation.ts` — Integrates `WeaponSystem`, `CombatSystem`, `EconomySystem`, and emits discrete `SimEvent[]` per tick for `RoomSession`.
- `src/net/protocol.ts` & `src/net/roomSession.ts` — Adds reliable `shop` request channel and `event` broadcast channel (`gunshot`, `explosion`, `killfeed`).
- `src/render/vfxRenderer.ts` — Procedural bullet tracer lines, muzzle flash, dark smoke emitter on vehicles `< 35%` HP, expanding low-poly explosion fireball + debris spheres.
- `src/ui/shopView.ts` — `B`-key Vehicle Spawner modal showing prices, cooldowns, and current cash.
- `src/ui/leaderboardView.ts` — `Tab`-key live scoreboard (Nickname, Role, Frags, Deaths, Cash, Wanted Stars).
- `src/ui/hudView.ts` — Extended with weapon/ammo readout, cash (`$`), killfeed toast list (max 5), and "WASTED" respawn countdown overlay.

---

### Task 1: Weapon Definitions, Cooldowns, Reloading & Hitscan Ray Generation

**Files:**
- Modify: `src/sim/types.ts`
- Create: `src/sim/weapons.ts`
- Test: `tests/sim/weapons.test.ts`

**Interfaces:**
- Consumes: `src/sim/types.ts`, `src/world/prng.ts`
- Produces:
  - `src/sim/weapons.ts`: `WeaponId` (`'pistol' | 'smg' | 'shotgun'`), `WeaponDef`, `WEAPONS`, `PlayerWeaponInventory`, `createWeaponInventory()`, `tickWeaponInventory(inv, dt)`, `tryFireWeapon(inv, slot, yaw, pitch, isSeated, prng): { fired: boolean; rays: Vec3[]; weapon: WeaponDef }`

- [ ] **Step 1: Write the failing test in `tests/sim/weapons.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { createPrng } from '../../src/world/prng';
import { WEAPONS, createWeaponInventory, tickWeaponInventory, tryFireWeapon } from '../../src/sim/weapons';

describe('WeaponSystem', () => {
  it('enforces fire rate cooldown and rejects firing while seated in a vehicle', () => {
    const inv = createWeaponInventory();
    const prng = createPrng(1);

    const seated = tryFireWeapon(inv, 0, 0, 0, true, prng);
    expect(seated.fired).toBe(false);

    const first = tryFireWeapon(inv, 0, 0, 0, false, prng);
    expect(first.fired).toBe(true);
    expect(first.rays).toHaveLength(1);
    expect(inv.ammo[0]).toBe(WEAPONS.pistol.magSize - 1);

    const tooSoon = tryFireWeapon(inv, 0, 0, 0, false, prng);
    expect(tooSoon.fired).toBe(false);
  });

  it('fires 6 pellets for shotgun and auto-reloads after mag empties', () => {
    const inv = createWeaponInventory();
    const prng = createPrng(2);
    for (let i = 0; i < WEAPONS.shotgun.magSize; i++) {
      const res = tryFireWeapon(inv, 2, 0, 0, false, prng);
      expect(res.fired).toBe(true);
      expect(res.rays).toHaveLength(6);
      tickWeaponInventory(inv, 1.0);
    }
    expect(inv.ammo[2]).toBe(0);
    expect(inv.reloadTimer).toBeGreaterThan(0);
    tickWeaponInventory(inv, WEAPONS.shotgun.reloadSec + 0.1);
    expect(inv.ammo[2]).toBe(WEAPONS.shotgun.magSize);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/weapons.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Extend `src/sim/types.ts` and implement `src/sim/weapons.ts`**

Define `WEAPONS` with exact spec values (`pistol`, `smg`, `shotgun`). Implement `tryFireWeapon` checking `!isSeated`, `cooldown <= 0`, `reloadTimer <= 0`, `ammo > 0`, generating `pellets` normalized direction vectors perturbed by `spread`, and auto-triggering reload when `ammo === 0`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/weapons.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/types.ts src/sim/weapons.ts tests/sim/weapons.test.ts
git commit -m "feat(sim): add weapon definitions, cooldowns, reload, and spread ray generator"
```

---

### Task 2: Authoritative Combat, Vehicle Explosions & Player Respawn

**Files:**
- Create: `src/sim/combatSystem.ts`
- Modify: `src/sim/hostSimulation.ts`
- Test: `tests/sim/combatSystem.test.ts`

**Interfaces:**
- Consumes: `src/sim/weapons.ts`, `src/sim/physicsWorld.ts`, `src/sim/types.ts`
- Produces:
  - `src/sim/combatSystem.ts`: `CombatCallbacks`, `CombatSystem` (`processGunfire(shooter, rays, weapon)`, `applyVehicleDamage(vehicleId, damage, attackerId, cause)`, `applyPlayerDamage(victimId, damage, attackerId, cause)`, `tick(dt)`)
  - `src/sim/hostSimulation.ts`: `drainEvents(): SimEvent[]`

- [ ] **Step 1: Write the failing test in `tests/sim/combatSystem.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/combatSystem.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/combatSystem.ts` and integrate into `src/sim/hostSimulation.ts`**

- Use an iterative explosion queue (`pendingExplosions`) with a `burned` guard flag so chain reactions execute deterministically without recursion.
- Splash falloff: `120 * Math.max(0, 1 - dist / 8.0)` + radial impulse to nearby vehicles.
- High-speed ramming: if a vehicle hits an on-foot player at `speed > 8` m/s, apply `Math.round((speed - 6) * 4.5)` damage attributed to the vehicle's driver.
- Self-kill check: only increment `frags` and award `+$150` when `attackerId && attackerId !== victimId`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/combatSystem.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/combatSystem.ts src/sim/hostSimulation.ts tests/sim/combatSystem.test.ts
git commit -m "feat(sim): add hitscan combat, chain-safe vehicle explosions, and respawn"
```

---

### Task 3: Cash Economy, Vehicle Shop Spawner & Pool Cap

**Files:**
- Create: `src/sim/economySystem.ts`
- Modify: `src/sim/hostSimulation.ts`
- Test: `tests/sim/economySystem.test.ts`

**Interfaces:**
- Consumes: `src/sim/constants.ts`, `src/sim/physicsWorld.ts`, `src/sim/types.ts`
- Produces:
  - `src/sim/economySystem.ts`: `ShopPurchaseResult`, `EconomySystem` (`requestVehicleSpawn(player, archetype, physics, vehicles, nowSec): ShopPurchaseResult`)
  - `src/sim/hostSimulation.ts`: `requestVehicleSpawn(playerId: string, archetype: VehicleArchetypeId): ShopPurchaseResult`

- [ ] **Step 1: Write the failing test in `tests/sim/economySystem.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { HostSimulation } from '../../src/sim/hostSimulation';

describe('EconomySystem & Vehicle Shop', () => {
  it('rejects sports car purchase when cash < $500 and succeeds once player earns enough', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');

    const fail = sim.requestVehicleSpawn('p1', 'sports');
    expect(fail.ok).toBe(false);
    expect(sim.getSnapshot().players[0].cash).toBe(200);

    sim.addCashForTest('p1', 400); // now $600
    const ok = sim.requestVehicleSpawn('p1', 'sports');
    expect(ok.ok).toBe(true);
    expect(sim.getSnapshot().players[0].cash).toBe(100);
  });

  it('enforces MAX_VEHICLES = 18 by recycling the oldest empty non-police car', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    sim.addCashForTest('p1', 20000);

    for (let i = 0; i < 12; i++) {
      const res = sim.requestVehicleSpawn('p1', 'suv');
      expect(res.ok).toBe(true);
    }
    expect(sim.getSnapshot().vehicles.length).toBeLessThanOrEqual(18);
  });

  it('enforces 20s cooldown on free sedan and refuses dead players', async () => {
    const sim = await HostSimulation.create(200);
    sim.addPlayer('p1', 'Alice');
    expect(sim.requestVehicleSpawn('p1', 'sedan').ok).toBe(true);
    expect(sim.requestVehicleSpawn('p1', 'sedan').ok).toBe(false);

    sim.damagePlayerForTest('p1', 100, null, 'explosion');
    sim.addCashForTest('p1', 1000);
    expect(sim.requestVehicleSpawn('p1', 'suv').ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/economySystem.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/economySystem.ts` and wire into `HostSimulation`**

Probe candidate offsets `6` m in front, then left/right/behind player using `physics.isPointClearOfBuildings(x, 1.0, z, 2.5)`. If no clear spot is found, return `{ ok: false, reason: 'blocked' }` without deducting cash. If `vehicles.length >= 18`, recycle the oldest unoccupied non-police vehicle.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/economySystem.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/economySystem.ts src/sim/hostSimulation.ts tests/sim/economySystem.test.ts
git commit -m "feat(sim): add cash economy, vehicle spawn shop, and MAX_VEHICLES recycling"
```

---

### Task 4: Network Event Relay, VFX Renderer & Combat/Economy UI

**Files:**
- Modify: `src/net/protocol.ts`
- Modify: `src/net/roomSession.ts`
- Create: `src/render/vfxRenderer.ts`
- Create: `src/ui/shopView.ts`
- Create: `src/ui/leaderboardView.ts`
- Modify: `src/ui/hudView.ts`
- Modify: `src/input/inputManager.ts`
- Modify: `src/main.ts`
- Test: `tests/net/combatEvents.test.ts`

**Interfaces:**
- Consumes: `src/sim/hostSimulation.ts` (`drainEvents`, `requestVehicleSpawn`), `src/net/roomSession.ts`
- Produces:
  - `src/net/roomSession.ts`: `requestVehicleSpawn(archetype)`, `onEvent(cb: (ev: SimEvent) => void)`
  - `src/render/vfxRenderer.ts`: `VfxRenderer` (`spawnTracer(from, to)`, `spawnExplosion(pos)`, `update(snapshot, dt)`)
  - `src/ui/shopView.ts`, `src/ui/leaderboardView.ts`

- [ ] **Step 1: Write the failing test in `tests/net/combatEvents.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { MockTransportHub } from '../../src/net/transport';
import { RoomSession } from '../../src/net/roomSession';

describe('RoomSession combat & shop events', () => {
  it('relays shop spawn request from Peer to Host and broadcasts resulting vehicle in snapshot', async () => {
    const hub = new MockTransportHub();
    const host = await RoomSession.createHost('FIGHT1', 'Host', hub.createTransport('h1'));
    const peer = await RoomSession.joinPeer('FIGHT1', 'Guest', hub.createTransport('p1'));
    host.update(1000);
    host.update(1060);
    peer.update(1060);

    const beforeCount = peer.getRenderSnapshot(1200)!.vehicles.length;
    peer.requestVehicleSpawn('sedan'); // free $0 sedan
    host.update(1120);
    host.update(1180);
    peer.update(1300);

    expect(peer.getRenderSnapshot(1300)!.vehicles.length).toBe(beforeCount + 1);
    host.destroy();
    peer.destroy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/net/combatEvents.test.ts`
Expected: FAIL (`requestVehicleSpawn` not defined on `RoomSession`).

- [ ] **Step 3: Wire `shop` & `event` channels in `RoomSession`, build `VfxRenderer`, `ShopView`, `LeaderboardView`, and update `HudView`, `InputManager`, `main.ts`**

- `InputManager`: keys `1`/`2`/`3` and mouse wheel select weapon slot `0..2`, left mouse button sets `InputButton.FIRE`, `B` toggles Shop modal (releasing Pointer Lock), `Tab` shows Leaderboard while held.
- `VfxRenderer`: short-lived bright yellow tracer lines (`0.08` s), rising dark smoke spheres on vehicles with `hp / maxHp < 0.35`, expanding orange/yellow explosion sphere + shockwave ring (`0.6` s).
- `HudView`: weapon name + `ammo / magSize` (or `RELOADING`), `$cash`, top-right 5-item killfeed, and red "WASTED" overlay with respawn countdown.

- [ ] **Step 4: Run full test suite, typecheck, and build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: All tests PASS, 0 TS errors, clean `dist/` build.

- [ ] **Step 5: Commit**

```bash
git add src/net/ src/render/vfxRenderer.ts src/ui/ src/input/inputManager.ts src/main.ts tests/net/combatEvents.test.ts
git commit -m "feat(m2): wire combat VFX, killfeed, WASTED overlay, vehicle shop, and leaderboard"
```
