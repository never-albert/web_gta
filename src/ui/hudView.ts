import {
  ENTER_VEHICLE_RADIUS,
  GARAGE_MAX_SPEED,
  GARAGE_RADIUS,
  GARAGE_RESPRAY_COST,
  GARAGE_RESPRAY_TIME_S,
  JEWELRY_CASE_TIME_S,
  JEWELRY_RADIUS,
  STORE_ROBBERY_RADIUS,
  STORE_ROBBERY_TIME_S,
  VEHICLE_ARCHETYPES,
} from '../sim/constants';
import type { KillfeedEvent, WorldSnapshot } from '../sim/types';
import { WEAPONS, WEAPON_ORDER } from '../sim/weapons';

export interface HudAudioCallbacks {
  onToggleMute?: () => void;
  onVolumeChange?: (volume: number) => void;
}

interface KillfeedEntry {
  el: HTMLElement;
  expiresAt: number;
}

const KILLFEED_TTL_MS = 6000;
const KILLFEED_MAX = 5;

export class HudView {
  readonly el: HTMLElement;
  private hpFill: HTMLElement;
  private hpText: HTMLElement;
  private speedEl: HTMLElement;
  private interactEl: HTMLElement;
  private crosshairEl: HTMLElement;
  private playersCountEl: HTMLElement;
  private disconnectedModal: HTMLElement;
  private wantedEl: HTMLElement;
  private cashEl: HTMLElement;
  private weaponNameEl: HTMLElement;
  private ammoEl: HTMLElement;
  private killfeedEl: HTMLElement;
  private wastedEl: HTMLElement;
  private respawnEl: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private volumeSlider: HTMLInputElement;
  private armorBar: HTMLElement;
  private armorFill: HTMLElement;
  private armorText: HTMLElement;
  private missionPanel: HTMLElement;
  private missionTitle: HTMLElement;
  private missionObjective: HTMLElement;
  private missionTimer: HTMLElement;
  private missionReward: HTMLElement;
  private progressEl: HTMLElement;
  private progressFill: HTMLElement;
  private progressText: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer: number | null = null;
  private killfeed: KillfeedEntry[] = [];

  constructor(
    container: HTMLElement,
    roomCode: string,
    role: 'host' | 'peer',
    onReturnLobby: () => void,
    audioCallbacks: HudAudioCallbacks = {},
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-root';
    this.el.innerHTML = `
      <div class="hud-top-right">
        <div class="room-pill">
          <span>ROOM: <strong>${roomCode}</strong> (${role.toUpperCase()})</span>
          <span id="hud-players">1 online</span>
          <button id="btn-copy-link" class="btn-mini">Copy Link</button>
        </div>
        <div class="hud-stats">
          <div id="hud-wanted" class="wanted-stars">☆☆☆☆☆</div>
          <div id="hud-cash" class="cash-readout">$200</div>
        </div>
        <div class="hud-weapon">
          <span id="hud-weapon-name" class="weapon-name">Pistol</span>
          <span id="hud-ammo" class="weapon-ammo">12 / 12</span>
        </div>
        <div class="hud-audio">
          <button id="btn-mute" class="btn-mini">[M] Sound: On</button>
          <input id="hud-volume" class="volume-slider" type="range" min="0" max="100" value="80" />
        </div>
        <div id="hud-killfeed" class="killfeed"></div>
      </div>
      <div id="hud-crosshair" class="crosshair">+</div>
      <div id="hud-interact" class="interact-prompt" style="display:none"></div>
      <div id="hud-progress" class="robbery-progress" style="display:none">
        <div id="hud-progress-fill" class="robbery-progress-fill"></div>
        <span id="hud-progress-text" class="robbery-progress-text"></span>
      </div>
      <div id="hud-toast" class="hud-toast" style="display:none"></div>
      <div id="hud-mission" class="mission-panel" style="display:none">
        <div id="mission-title" class="mission-title"></div>
        <div id="mission-objective" class="mission-objective"></div>
        <div class="mission-meta">
          <span id="mission-timer" class="mission-timer"></span>
          <span id="mission-reward" class="mission-reward"></span>
        </div>
      </div>
      <div class="hud-bottom-right">
        <div id="hud-speed" class="speed-box" style="display:none">0 km/h</div>
        <div id="hud-armor" class="armor-bar" style="display:none"><div id="hud-armor-fill" class="armor-fill"></div><span id="hud-armor-text">0 AP</span></div>
        <div class="hp-bar"><div id="hud-hp-fill" class="hp-fill"></div><span id="hud-hp-text">100</span></div>
      </div>
      <div id="hud-wasted" class="wasted-overlay" style="display:none">
        <div class="wasted-title">WASTED</div>
        <div id="hud-respawn" class="wasted-sub">Respawning in 4.0s</div>
      </div>
      <div id="hud-disconnected" class="modal-overlay" style="display:none">
        <div class="modal-card">
          <h2>Host Disconnected</h2>
          <p>The room host left or timed out.</p>
          <button id="btn-back-lobby" class="btn-primary">Return to Lobby</button>
        </div>
      </div>
    `;
    container.appendChild(this.el);

    this.hpFill = this.el.querySelector('#hud-hp-fill')!;
    this.hpText = this.el.querySelector('#hud-hp-text')!;
    this.speedEl = this.el.querySelector('#hud-speed')!;
    this.interactEl = this.el.querySelector('#hud-interact')!;
    this.crosshairEl = this.el.querySelector('#hud-crosshair')!;
    this.playersCountEl = this.el.querySelector('#hud-players')!;
    this.disconnectedModal = this.el.querySelector('#hud-disconnected')!;
    this.wantedEl = this.el.querySelector('#hud-wanted')!;
    this.cashEl = this.el.querySelector('#hud-cash')!;
    this.weaponNameEl = this.el.querySelector('#hud-weapon-name')!;
    this.ammoEl = this.el.querySelector('#hud-ammo')!;
    this.killfeedEl = this.el.querySelector('#hud-killfeed')!;
    this.wastedEl = this.el.querySelector('#hud-wasted')!;
    this.respawnEl = this.el.querySelector('#hud-respawn')!;
    this.muteBtn = this.el.querySelector('#btn-mute')!;
    this.volumeSlider = this.el.querySelector('#hud-volume')!;
    this.armorBar = this.el.querySelector('#hud-armor')!;
    this.armorFill = this.el.querySelector('#hud-armor-fill')!;
    this.armorText = this.el.querySelector('#hud-armor-text')!;
    this.missionPanel = this.el.querySelector('#hud-mission')!;
    this.missionTitle = this.el.querySelector('#mission-title')!;
    this.missionObjective = this.el.querySelector('#mission-objective')!;
    this.missionTimer = this.el.querySelector('#mission-timer')!;
    this.missionReward = this.el.querySelector('#mission-reward')!;
    this.progressEl = this.el.querySelector('#hud-progress')!;
    this.progressFill = this.el.querySelector('#hud-progress-fill')!;
    this.progressText = this.el.querySelector('#hud-progress-text')!;
    this.toastEl = this.el.querySelector('#hud-toast')!;

    this.el.querySelector('#btn-copy-link')!.addEventListener('click', () => {
      void navigator.clipboard?.writeText(window.location.href);
    });
    this.el.querySelector('#btn-back-lobby')!.addEventListener('click', onReturnLobby);
    this.muteBtn.addEventListener('click', () => audioCallbacks.onToggleMute?.());
    this.volumeSlider.addEventListener('input', () => {
      audioCallbacks.onVolumeChange?.(Number(this.volumeSlider.value) / 100);
    });
  }

  setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? '[M] Sound: Off' : '[M] Sound: On';
  }

  setVolume(volume: number): void {
    this.volumeSlider.value = String(Math.round(Math.max(0, Math.min(1, volume)) * 100));
  }

  showToast(text: string, durationMs = 2800): void {
    this.toastEl.textContent = text;
    this.toastEl.style.display = 'block';
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.style.display = 'none';
      this.toastTimer = null;
    }, durationMs);
  }

  addKillfeed(ev: KillfeedEvent): void {
    const row = document.createElement('div');
    row.className = 'killfeed-row';
    row.textContent = ev.killerName
      ? `${ev.killerName} [${ev.weaponLabel}] ${ev.victimName}`
      : `${ev.victimName} [${ev.weaponLabel}]`;
    this.killfeedEl.appendChild(row);
    this.killfeed.push({ el: row, expiresAt: Date.now() + KILLFEED_TTL_MS });
    while (this.killfeed.length > KILLFEED_MAX) {
      const old = this.killfeed.shift();
      old?.el.remove();
    }
  }

  private pruneKillfeed(now: number): void {
    while (this.killfeed.length > 0 && this.killfeed[0].expiresAt <= now) {
      const old = this.killfeed.shift();
      old?.el.remove();
    }
  }

  update(snapshot: WorldSnapshot, localPlayerId: string): void {
    this.playersCountEl.textContent = `${snapshot.players.length} online`;
    this.pruneKillfeed(Date.now());
    const local = snapshot.players.find((p) => p.id === localPlayerId);
    if (!local) return;

    const hpPct = Math.max(0, Math.min(100, local.hp));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.style.background = hpPct < 35 ? '#ef4444' : '#22c55e';
    this.hpText.textContent = `${Math.round(hpPct)} HP`;

    const armorPct = Math.max(0, Math.min(100, local.armor));
    if (armorPct > 0) {
      this.armorBar.style.display = 'block';
      this.armorFill.style.width = `${armorPct}%`;
      this.armorText.textContent = `${Math.round(armorPct)} AP`;
    } else {
      this.armorBar.style.display = 'none';
    }

    const mission = (snapshot.missions ?? []).find((m) => m.playerId === localPlayerId);
    if (mission) {
      this.missionPanel.style.display = 'block';
      this.missionTitle.textContent = mission.title;
      if (mission.status === 'active') {
        this.missionPanel.className = 'mission-panel mission-active';
        this.missionObjective.textContent = `Reach checkpoint ${mission.checkpointIndex + 1}/${mission.checkpoints.length}`;
        this.missionTimer.textContent = `${Math.max(0, mission.timeLeft).toFixed(1)}s`;
        this.missionReward.textContent = `+$${mission.reward}`;
      } else if (mission.status === 'completed') {
        this.missionPanel.className = 'mission-panel mission-complete';
        this.missionObjective.textContent = `COMPLETE  +$${mission.reward}`;
        this.missionTimer.textContent = `Next job in ${Math.max(0, mission.cooldown).toFixed(1)}s`;
        this.missionReward.textContent = '';
      } else {
        this.missionPanel.className = 'mission-panel mission-failed';
        this.missionObjective.textContent = 'FAILED';
        this.missionTimer.textContent = `Next job in ${Math.max(0, mission.cooldown).toFixed(1)}s`;
        this.missionReward.textContent = '';
      }
    } else {
      this.missionPanel.style.display = 'none';
    }

    const stars = Math.max(0, Math.min(5, local.wantedStars));
    this.wantedEl.textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
    this.wantedEl.className = stars > 0 ? 'wanted-stars wanted-active' : 'wanted-stars';
    this.cashEl.textContent = `$${local.cash}`;

    const weaponId = WEAPON_ORDER[local.weaponSlot] ?? 'pistol';
    const weapon = WEAPONS[weaponId];
    this.weaponNameEl.textContent = weapon.label;
    this.ammoEl.textContent = local.reloading
      ? 'RELOADING'
      : `${local.ammo} / ${weapon.magSize}`;
    this.ammoEl.className = local.reloading ? 'weapon-ammo reloading' : 'weapon-ammo';

    const stores = snapshot.stores ?? [];
    const jewelryStores = snapshot.jewelryStores ?? [];
    const garages = snapshot.garages ?? [];

    let progress: { pct: number; text: string } | null = null;
    const robbing = stores.find(
      (s) => s.robberyPlayerId === localPlayerId && s.robberyProgress > 0,
    );
    if (robbing) {
      const pct = Math.min(100, (robbing.robberyProgress / STORE_ROBBERY_TIME_S) * 100);
      progress = { pct, text: `Robbing ${robbing.name}... ${Math.round(pct)}%` };
    }
    const smashing = jewelryStores.find(
      (s) => s.activePlayerId === localPlayerId && s.caseProgress > 0,
    );
    if (smashing && !progress) {
      const pct = Math.min(100, (smashing.caseProgress / JEWELRY_CASE_TIME_S) * 100);
      progress = { pct, text: `Smashing ${smashing.name} case... ${Math.round(pct)}%` };
    }
    const respraying = garages.find(
      (g) => g.resprayPlayerId === localPlayerId && g.resprayProgress > 0,
    );
    if (respraying && !progress) {
      const pct = Math.min(100, (respraying.resprayProgress / GARAGE_RESPRAY_TIME_S) * 100);
      progress = { pct, text: `Respraying... ${Math.round(pct)}%` };
    }
    if (progress && !local.dead) {
      this.progressEl.style.display = 'block';
      this.progressFill.style.width = `${progress.pct}%`;
      this.progressText.textContent = progress.text;
    } else {
      this.progressEl.style.display = 'none';
    }

    if (local.dead) {
      this.wastedEl.style.display = 'flex';
      this.respawnEl.textContent = `Respawning in ${Math.max(0, local.respawnTimer).toFixed(1)}s`;
      this.crosshairEl.style.display = 'none';
      this.speedEl.style.display = 'none';
      this.interactEl.style.display = 'none';
      this.progressEl.style.display = 'none';
      return;
    }
    this.wastedEl.style.display = 'none';

    const driving = local.vehicleId !== null;
    this.crosshairEl.style.display = driving ? 'none' : 'block';
    this.speedEl.style.display = driving ? 'block' : 'none';
    if (driving) {
      this.speedEl.textContent = `${Math.round(local.speed * 3.6)} km/h`;
      this.interactEl.style.display = 'block';
      const nearGarage =
        local.seatIndex === 0
          ? garages.find(
              (g) => Math.hypot(g.x - local.pos.x, g.z - local.pos.z) <= GARAGE_RADIUS,
            )
          : undefined;
      if (nearGarage) {
        if (nearGarage.cooldown > 0) {
          this.interactEl.textContent = `${nearGarage.name} cooling down (${Math.ceil(nearGarage.cooldown)}s)`;
        } else if (local.cash < GARAGE_RESPRAY_COST) {
          this.interactEl.textContent = `Need $${GARAGE_RESPRAY_COST} to respray`;
        } else if (nearGarage.resprayPlayerId === localPlayerId) {
          this.interactEl.textContent = 'Respraying...';
        } else if (nearGarage.resprayPlayerId !== null) {
          this.interactEl.textContent = `${nearGarage.name} in use`;
        } else if (local.speed > GARAGE_MAX_SPEED) {
          this.interactEl.textContent = `${nearGarage.name} — stop to respray`;
        } else {
          this.interactEl.textContent =
            local.wantedStars > 0
              ? `[F] Hold to respray & lose cops ($${GARAGE_RESPRAY_COST})`
              : `[F] Hold to respray ($${GARAGE_RESPRAY_COST})`;
        }
      } else {
        this.interactEl.textContent = '[F] Exit Vehicle';
      }
    } else {
      const nearJewelry = jewelryStores.find(
        (s) => Math.hypot(s.x - local.pos.x, s.z - local.pos.z) <= JEWELRY_RADIUS,
      );
      const nearStore = stores.find(
        (s) => Math.hypot(s.x - local.pos.x, s.z - local.pos.z) <= STORE_ROBBERY_RADIUS,
      );
      if (nearJewelry) {
        this.interactEl.style.display = 'block';
        const smashed = nearJewelry.cases.filter((c) => c.smashed).length;
        const total = nearJewelry.cases.length;
        if (nearJewelry.cooldown > 0) {
          this.interactEl.textContent = `${nearJewelry.name} restocking (${Math.ceil(nearJewelry.cooldown)}s)`;
        } else if (nearJewelry.activePlayerId === localPlayerId) {
          this.interactEl.textContent = `Smashing ${nearJewelry.name} case...`;
        } else if (nearJewelry.activePlayerId !== null) {
          this.interactEl.textContent = `${nearJewelry.name} is being robbed`;
        } else {
          this.interactEl.textContent = `[F] Hold to smash case (${smashed}/${total})`;
        }
      } else if (nearStore) {
        this.interactEl.style.display = 'block';
        if (nearStore.cooldown > 0) {
          this.interactEl.textContent = `${nearStore.name} restocking (${Math.ceil(nearStore.cooldown)}s)`;
        } else if (nearStore.robberyPlayerId === localPlayerId) {
          this.interactEl.textContent = `Robbing ${nearStore.name}...`;
        } else if (nearStore.robberyPlayerId !== null) {
          this.interactEl.textContent = `${nearStore.name} is being robbed`;
        } else {
          this.interactEl.textContent = `[F] Hold to rob ${nearStore.name}`;
        }
      } else {
        let nearestLabel: string | null = null;
        let bestDist = ENTER_VEHICLE_RADIUS;
        for (const v of snapshot.vehicles) {
          if (v.burned) continue;
          if (v.seats[0] !== null && v.seats[1] !== null) continue;
          const d = Math.hypot(v.pos.x - local.pos.x, v.pos.z - local.pos.z);
          if (d <= bestDist) {
            bestDist = d;
            nearestLabel = VEHICLE_ARCHETYPES[v.archetype].label;
          }
        }
        if (nearestLabel) {
          this.interactEl.style.display = 'block';
          this.interactEl.textContent = `[F] Enter ${nearestLabel}`;
        } else {
          this.interactEl.style.display = 'none';
        }
      }
    }
  }

  showHostDisconnected(): void {
    this.disconnectedModal.style.display = 'flex';
  }

  dispose(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.el.remove();
  }
}
