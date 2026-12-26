import {
  STORE_ROBBERY_COOLDOWN_S,
  STORE_ROBBERY_RADIUS,
  STORE_ROBBERY_REWARD,
  STORE_ROBBERY_TIME_S,
} from './constants';
import {
  InputButton,
  type PlayerInput,
  type StoreRobberyEvent,
  type StoreState,
  type Vec3,
} from './types';
import type { CityData } from '../world/cityGenerator';

export interface StorePlayer {
  id: string;
  name: string;
  pos: Vec3;
  dead: boolean;
  vehicleId: string | null;
  cash: number;
  input: PlayerInput;
}

interface StoreRuntime {
  id: string;
  name: string;
  x: number;
  z: number;
  cooldown: number;
  robberyProgress: number;
  robberyPlayerId: string | null;
}

export class StoreSystem {
  private readonly stores: StoreRuntime[];

  constructor(city: CityData) {
    this.stores = (city.stores ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      z: s.z,
      cooldown: 0,
      robberyProgress: 0,
      robberyPlayerId: null,
    }));
  }

  getStores(): StoreState[] {
    return this.stores.map((s) => ({
      id: s.id,
      name: s.name,
      x: s.x,
      z: s.z,
      cooldown: s.cooldown,
      robberyProgress: s.robberyProgress,
      robberyPlayerId: s.robberyPlayerId,
    }));
  }

  isPlayerInStoreZone(p: StorePlayer): boolean {
    if (p.dead || p.vehicleId !== null) return false;
    return this.findStoreNear(p.pos) !== null;
  }

  private findStoreNear(pos: Vec3): StoreRuntime | null {
    for (const s of this.stores) {
      if (Math.hypot(s.x - pos.x, s.z - pos.z) <= STORE_ROBBERY_RADIUS) return s;
    }
    return null;
  }

  tick(
    dt: number,
    players: ReadonlyMap<string, StorePlayer>,
    emit: (ev: StoreRobberyEvent) => void,
  ): void {
    for (const s of this.stores) {
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
    }

    const activeStores = new Set<string>();
    for (const p of players.values()) {
      if (p.dead || p.vehicleId !== null) continue;
      const store = this.findStoreNear(p.pos);
      if (!store) continue;
      if ((p.input.buttons & InputButton.INTERACT) === 0) continue;
      if (store.cooldown > 0) continue;
      if (store.robberyPlayerId !== null && store.robberyPlayerId !== p.id) continue;

      store.robberyPlayerId = p.id;
      store.robberyProgress += dt;
      activeStores.add(store.id);

      if (store.robberyProgress >= STORE_ROBBERY_TIME_S) {
        p.cash += STORE_ROBBERY_REWARD;
        store.cooldown = STORE_ROBBERY_COOLDOWN_S;
        store.robberyProgress = 0;
        store.robberyPlayerId = null;
        activeStores.delete(store.id);
        emit({
          type: 'store_robbery',
          playerId: p.id,
          playerName: p.name,
          storeId: store.id,
          storeName: store.name,
          reward: STORE_ROBBERY_REWARD,
        });
      }
    }

    for (const s of this.stores) {
      if (s.robberyPlayerId !== null && !activeStores.has(s.id)) {
        s.robberyPlayerId = null;
        s.robberyProgress = 0;
      }
    }
  }
}
