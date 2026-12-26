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
