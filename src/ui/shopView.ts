import { SEDAN_COOLDOWN_S, VEHICLE_ARCHETYPES } from '../sim/constants';
import type { ShopPurchaseResult } from '../sim/economySystem';
import type { VehicleArchetypeId, WorldSnapshot } from '../sim/types';

const SHOP_ITEMS: Array<{ archetype: VehicleArchetypeId; note: string }> = [
  { archetype: 'sedan', note: `Free · ${SEDAN_COOLDOWN_S}s cooldown` },
  { archetype: 'suv', note: 'Tough & roomy' },
  { archetype: 'sports', note: 'Fast & flashy' },
];

export class ShopView {
  readonly el: HTMLElement;
  private cashEl: HTMLElement;
  private msgEl: HTMLElement;
  private openState = false;
  private readonly onBuy: (archetype: VehicleArchetypeId) => ShopPurchaseResult | null;
  private readonly onClose: () => void;

  constructor(
    container: HTMLElement,
    onBuy: (archetype: VehicleArchetypeId) => ShopPurchaseResult | null,
    onClose: () => void,
  ) {
    this.onBuy = onBuy;
    this.onClose = onClose;

    this.el = document.createElement('div');
    this.el.className = 'modal-overlay shop-overlay';
    this.el.style.display = 'none';

    const itemsHtml = SHOP_ITEMS.map(({ archetype, note }) => {
      const spec = VEHICLE_ARCHETYPES[archetype];
      return `
        <button class="shop-item" data-archetype="${archetype}">
          <span class="shop-item-name">${spec.label}</span>
          <span class="shop-item-price">$${spec.cost}</span>
          <span class="shop-item-note">${note}</span>
        </button>
      `;
    }).join('');

    this.el.innerHTML = `
      <div class="modal-card shop-card">
        <div class="shop-header">
          <h2>Vehicle Spawner</h2>
          <span id="shop-cash" class="shop-cash">$200</span>
        </div>
        <p class="shop-hint">Press B or Esc to close</p>
        <div class="shop-list">${itemsHtml}</div>
        <p id="shop-msg" class="shop-msg"></p>
      </div>
    `;
    container.appendChild(this.el);

    this.cashEl = this.el.querySelector('#shop-cash')!;
    this.msgEl = this.el.querySelector('#shop-msg')!;

    this.el.querySelectorAll<HTMLButtonElement>('.shop-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const archetype = btn.dataset.archetype as VehicleArchetypeId;
        const result = this.onBuy(archetype);
        this.showResult(result);
      });
    });

    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.openState) {
      e.preventDefault();
      this.close();
    }
  };

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.el.style.display = 'flex';
    this.msgEl.textContent = '';
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.el.style.display = 'none';
    this.onClose();
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  update(snapshot: WorldSnapshot, localPlayerId: string): void {
    if (!this.openState) return;
    const local = snapshot.players.find((p) => p.id === localPlayerId);
    if (!local) return;
    this.cashEl.textContent = `$${local.cash}`;
    this.el.querySelectorAll<HTMLButtonElement>('.shop-item').forEach((btn) => {
      const archetype = btn.dataset.archetype as VehicleArchetypeId;
      const cost = VEHICLE_ARCHETYPES[archetype].cost;
      btn.disabled = local.dead || local.cash < cost;
    });
  }

  showResult(result: ShopPurchaseResult | null): void {
    if (result === null) {
      this.msgEl.textContent = 'Request sent to host.';
      this.msgEl.className = 'shop-msg shop-msg-ok';
      return;
    }
    if (result.ok) {
      this.msgEl.textContent = 'Vehicle delivered!';
      this.msgEl.className = 'shop-msg shop-msg-ok';
      return;
    }
    let text = 'Purchase failed.';
    switch (result.reason) {
      case 'insufficient_funds':
        text = 'Not enough cash.';
        break;
      case 'cooldown':
        text = `Sedan cooldown: wait ${SEDAN_COOLDOWN_S}s.`;
        break;
      case 'blocked':
        text = 'No clear spot nearby.';
        break;
      case 'dead':
        text = 'You are dead.';
        break;
      case 'invalid':
        text = 'Invalid vehicle.';
        break;
    }
    this.msgEl.textContent = text;
    this.msgEl.className = 'shop-msg shop-msg-err';
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.el.remove();
  }
}
