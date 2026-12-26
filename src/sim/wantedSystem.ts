import { WANTED_DECAY_S, WANTED_MAX_STARS, WANTED_POLICE_RADIUS } from './constants';
import type { Vec3 } from './types';

export type CrimeType =
  | 'assault'
  | 'murder'
  | 'police_car_theft'
  | 'police_kill'
  | 'store_robbery'
  | 'pedestrian_kill';

export interface WantedState {
  stars: number;
  evasionTimer: number;
}

export class WantedSystem {
  private states = new Map<string, WantedState>();

  private ensure(playerId: string): WantedState {
    let state = this.states.get(playerId);
    if (!state) {
      state = { stars: 0, evasionTimer: 0 };
      this.states.set(playerId, state);
    }
    return state;
  }

  recordCrime(playerId: string, crime: CrimeType): void {
    const state = this.ensure(playerId);
    let next = state.stars;
    switch (crime) {
      case 'assault':
        next = state.stars + 1;
        break;
      case 'murder':
        next = Math.max(2, state.stars + 1);
        break;
      case 'police_car_theft':
        next = state.stars + 2;
        break;
      case 'police_kill':
        next = state.stars + 1;
        break;
      case 'store_robbery':
        next = state.stars + 2;
        break;
      case 'pedestrian_kill':
        next = state.stars + 1;
        break;
    }
    state.stars = Math.max(0, Math.min(WANTED_MAX_STARS, next));
    state.evasionTimer = 0;
  }

  resetWanted(playerId: string): void {
    const state = this.ensure(playerId);
    state.stars = 0;
    state.evasionTimer = 0;
  }

  setStars(playerId: string, stars: number): void {
    const state = this.ensure(playerId);
    state.stars = Math.max(0, Math.min(WANTED_MAX_STARS, Math.floor(stars)));
    state.evasionTimer = 0;
  }

  getStars(playerId: string): number {
    return this.states.get(playerId)?.stars ?? 0;
  }

  tick(
    dt: number,
    playerPositions: Map<string, Vec3>,
    policePositions: Vec3[],
  ): { evadedPlayerIds: string[] } {
    const evadedPlayerIds: string[] = [];
    for (const [playerId, state] of this.states) {
      if (state.stars <= 0) continue;
      const pos = playerPositions.get(playerId);
      if (!pos) continue;

      let policeNear = false;
      for (const pp of policePositions) {
        const dist = Math.hypot(pp.x - pos.x, pp.y - pos.y, pp.z - pos.z);
        if (dist <= WANTED_POLICE_RADIUS) {
          policeNear = true;
          break;
        }
      }
      if (policeNear) {
        state.evasionTimer = 0;
        continue;
      }

      state.evasionTimer += dt;
      while (state.evasionTimer >= WANTED_DECAY_S && state.stars > 0) {
        state.evasionTimer -= WANTED_DECAY_S;
        state.stars -= 1;
        if (state.stars <= 0) {
          state.stars = 0;
          state.evasionTimer = 0;
          evadedPlayerIds.push(playerId);
          break;
        }
      }
    }
    return { evadedPlayerIds };
  }
}
