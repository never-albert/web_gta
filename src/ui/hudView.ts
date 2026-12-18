import { ENTER_VEHICLE_RADIUS, VEHICLE_ARCHETYPES } from '../sim/constants';
import type { WorldSnapshot } from '../sim/types';

export class HudView {
  readonly el: HTMLElement;
  private hpFill: HTMLElement;
  private hpText: HTMLElement;
  private speedEl: HTMLElement;
  private interactEl: HTMLElement;
  private crosshairEl: HTMLElement;
  private playersCountEl: HTMLElement;
  private disconnectedModal: HTMLElement;

  constructor(
    container: HTMLElement,
    roomCode: string,
    role: 'host' | 'peer',
    onReturnLobby: () => void,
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
      </div>
      <div id="hud-crosshair" class="crosshair">+</div>
      <div id="hud-interact" class="interact-prompt" style="display:none"></div>
      <div class="hud-bottom-right">
        <div id="hud-speed" class="speed-box" style="display:none">0 km/h</div>
        <div class="hp-bar"><div id="hud-hp-fill" class="hp-fill"></div><span id="hud-hp-text">100</span></div>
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

    this.el.querySelector('#btn-copy-link')!.addEventListener('click', () => {
      void navigator.clipboard?.writeText(window.location.href);
    });
    this.el.querySelector('#btn-back-lobby')!.addEventListener('click', onReturnLobby);
  }

  update(snapshot: WorldSnapshot, localPlayerId: string): void {
    this.playersCountEl.textContent = `${snapshot.players.length} online`;
    const local = snapshot.players.find((p) => p.id === localPlayerId);
    if (!local) return;

    const hpPct = Math.max(0, Math.min(100, local.hp));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpText.textContent = `${Math.round(hpPct)} HP`;

    const driving = local.vehicleId !== null;
    this.crosshairEl.style.display = driving ? 'none' : 'block';
    this.speedEl.style.display = driving ? 'block' : 'none';
    if (driving) {
      this.speedEl.textContent = `${Math.round(local.speed * 3.6)} km/h`;
      this.interactEl.style.display = 'block';
      this.interactEl.textContent = '[F] Exit Vehicle';
    } else {
      let nearestLabel: string | null = null;
      let bestDist = ENTER_VEHICLE_RADIUS;
      for (const v of snapshot.vehicles) {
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

  showHostDisconnected(): void {
    this.disconnectedModal.style.display = 'flex';
  }

  dispose(): void {
    this.el.remove();
  }
}
