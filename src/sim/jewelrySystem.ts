import {
  JEWELRY_CASE_REWARD,
  JEWELRY_CASE_TIME_S,
  JEWELRY_COOLDOWN_S,
  JEWELRY_RADIUS,
} from './constants';
import {
  InputButton,
  type DamageCause,
  type JewelryHeistEvent,
  type JewelryStoreState,
  type Vec3,
} from './types';
import type { CityData } from '../world/cityGenerator';

export interface JewelryPlayer {
  id: string;
  name: string;
  pos: Vec3;
  dead: boolean;
  vehicleId: string | null;
  cash: number;
  input: { buttons: number };
}

interface CaseRuntime {
  id: string;
  x: number;
  z: number;
  smashed: boolean;
}

interface StoreRuntime {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  caseProgress: number;
  activePlayerId: string | null;
  cases: CaseRuntime[];
}

export interface CombatJewelryCase {
  id: string;
  storeId: string;
  caseIndex: number;
  pos: Vec3;
  smashed: boolean;
}

export class JewelrySystem {
  private readonly stores: StoreRuntime[];

  constructor(city: CityData) {
    this.stores = (city.jewelryStores ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      z: s.z,
      cooldown: 0,
      caseProgress: 0,
      activePlayerId: null,
      cases: s.cases.map((c) => ({ id: c.id, x: c.x, z: c.z, smashed: false })),
    }));
  }

  getJewelryStores(): JewelryStoreState[] {
    return this.stores.map((s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      z: s.z,
      cooldown: s.cooldown,
      caseProgress: s.caseProgress,
      activePlayerId: s.activePlayerId,
      cases: s.cases.map((c) => ({ id: c.id, x: c.x, z: c.z, smashed: c.smashed })),
    }));
  }

  getCombatCases(): CombatJewelryCase[] {
    const out: CombatJewelryCase[] = [];
    for (const s of this.stores) {
      if (s.cooldown > 0) continue;
      s.cases.forEach((c, caseIndex) => {
        if (c.smashed) return;
        out.push({
          id: c.id,
          storeId: s.id,
          caseIndex,
          pos: { x: c.x, y: 1.25, z: c.z },
          smashed: false,
        });
      });
    }
    return out;
  }

  isPlayerInJewelryZone(p: JewelryPlayer): boolean {
    if (p.dead || p.vehicleId !== null) return false;
    return this.findStoreNear(p.pos) !== null;
  }

  private findStoreNear(pos: Vec3): StoreRuntime | null {
    for (const s of this.stores) {
      if (Math.hypot(s.x - pos.x, s.z - pos.z) <= JEWELRY_RADIUS) return s;
    }
    return null;
  }

  smashCase(
    caseId: string,
    attackerId: string | null,
    _cause: DamageCause,
    players: ReadonlyMap<string, JewelryPlayer>,
    emit: (ev: JewelryHeistEvent) => void,
  ): boolean {
    for (const store of this.stores) {
      if (store.cooldown > 0) continue;
      const caseIndex = store.cases.findIndex((c) => c.id === caseId);
      if (caseIndex < 0) continue;
      if (store.cases[caseIndex].smashed) return false;
      const player = attackerId ? players.get(attackerId) : undefined;
      if (!player || player.dead) return false;
      this.smashCaseInternal(store, caseIndex, player, emit);
      return true;
    }
    return false;
  }

  tick(
    dt: number,
    players: ReadonlyMap<string, JewelryPlayer>,
    emit: (ev: JewelryHeistEvent) => void,
  ): void {
    for (const store of this.stores) {
      if (store.cooldown > 0) {
        store.cooldown = Math.max(0, store.cooldown - dt);
        if (store.cooldown === 0) {
          for (const c of store.cases) c.smashed = false;
          store.caseProgress = 0;
          store.activePlayerId = null;
        }
        continue;
      }
      if (store.cases.every((c) => c.smashed)) {
        store.activePlayerId = null;
        store.caseProgress = 0;
        continue;
      }

      let active: JewelryPlayer | null = null;
      for (const p of players.values()) {
        if (p.dead || p.vehicleId !== null) continue;
        if (Math.hypot(store.x - p.pos.x, store.z - p.pos.z) > JEWELRY_RADIUS) continue;
        if ((p.input.buttons & InputButton.INTERACT) === 0) continue;
        active = p;
        break;
      }
      if (!active) {
        store.activePlayerId = null;
        store.caseProgress = 0;
        continue;
      }

      store.activePlayerId = active.id;
      store.caseProgress += dt;
      if (store.caseProgress >= JEWELRY_CASE_TIME_S) {
        const caseIndex = store.cases.findIndex((c) => !c.smashed);
        if (caseIndex >= 0) {
          store.caseProgress = 0;
          this.smashCaseInternal(store, caseIndex, active, emit);
          if (store.cooldown > 0) {
            store.activePlayerId = null;
            store.caseProgress = 0;
          }
        }
      }
    }
  }

  private smashCaseInternal(
    store: StoreRuntime,
    caseIndex: number,
    player: JewelryPlayer,
    emit: (ev: JewelryHeistEvent) => void,
  ): void {
    const target = store.cases[caseIndex];
    if (target.smashed) return;
    target.smashed = true;
    player.cash += JEWELRY_CASE_REWARD;
    const casesSmashed = store.cases.filter((c) => c.smashed).length;
    const casesTotal = store.cases.length;
    const completed = casesSmashed >= casesTotal;
    if (completed) {
      store.cooldown = JEWELRY_COOLDOWN_S;
      store.caseProgress = 0;
      store.activePlayerId = null;
    }
    emit({
      type: 'jewelry_heist',
      playerId: player.id,
      playerName: player.name,
      storeId: store.id,
      storeName: store.name,
      caseIndex,
      reward: JEWELRY_CASE_REWARD,
      casesSmashed,
      casesTotal,
      completed,
      pos: { x: store.x, y: 1, z: store.z },
    });
  }
}
