import { InputButton, type PlayerInput } from '../sim/types';

export interface InputCallbacks {
  onToggleShop?: () => void;
  onLeaderboardHeld?: (visible: boolean) => void;
  onToggleMute?: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseDown = false;
  private yaw = 0;
  private pitch = 0.28;
  private weaponSlot = 0;
  private chatFocused = false;
  private modalOpen = false;
  private tabHeld = false;
  private readonly targetEl: HTMLElement;
  private readonly callbacks: InputCallbacks;

  constructor(targetEl: HTMLElement, callbacks: InputCallbacks = {}) {
    this.targetEl = targetEl;
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('blur', this.onBlur);
    this.targetEl.addEventListener('click', this.onCanvasClick);
  }

  private onCanvasClick = (): void => {
    if (!this.chatFocused && !this.modalOpen && document.pointerLockElement !== this.targetEl) {
      try {
        const result = this.targetEl.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (result && typeof result.catch === 'function') result.catch(() => undefined);
      } catch {
        // pointer lock can be unavailable (iframes, headless, permissions)
      }
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.chatFocused) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!this.tabHeld) {
        this.tabHeld = true;
        this.callbacks.onLeaderboardHeld?.(true);
      }
      return;
    }
    if (e.code === 'KeyB') {
      if (!e.repeat) this.callbacks.onToggleShop?.();
      return;
    }
    if (e.code === 'KeyM') {
      if (!e.repeat) this.callbacks.onToggleMute?.();
      return;
    }
    if (this.modalOpen) return;
    this.keys.add(e.code);
    if (e.code === 'Digit1') this.weaponSlot = 0;
    if (e.code === 'Digit2') this.weaponSlot = 1;
    if (e.code === 'Digit3') this.weaponSlot = 2;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Tab') {
      if (this.tabHeld) {
        this.tabHeld = false;
        this.callbacks.onLeaderboardHeld?.(false);
      }
      return;
    }
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    if (this.tabHeld) {
      this.tabHeld = false;
      this.callbacks.onLeaderboardHeld?.(false);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.chatFocused || this.modalOpen) return;
    if (e.deltaY > 0) this.weaponSlot = (this.weaponSlot + 1) % 3;
    else if (e.deltaY < 0) this.weaponSlot = (this.weaponSlot + 2) % 3;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.chatFocused || this.modalOpen || document.pointerLockElement !== this.targetEl) return;
    this.yaw -= e.movementX * 0.0025;
    this.pitch = Math.max(-0.35, Math.min(1.15, this.pitch + e.movementY * 0.0025));
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.chatFocused || this.modalOpen || document.pointerLockElement !== this.targetEl) return;
    if (e.button === 0) this.mouseDown = true;
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
  };

  setChatFocused(focused: boolean): void {
    this.chatFocused = focused;
    if (focused) {
      this.keys.clear();
      this.mouseDown = false;
      this.releasePointerLock();
    }
  }

  setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keys.clear();
      this.mouseDown = false;
      this.releasePointerLock();
    }
  }

  releasePointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  getYaw(): number {
    return this.yaw;
  }

  getPitch(): number {
    return this.pitch;
  }

  getInput(): PlayerInput {
    if (this.chatFocused || this.modalOpen) {
      return { moveX: 0, moveZ: 0, yaw: this.yaw, pitch: this.pitch, buttons: 0, weaponSlot: this.weaponSlot };
    }
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const right = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    let buttons = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) buttons |= InputButton.SPRINT;
    if (this.keys.has('Space')) buttons |= InputButton.JUMP | InputButton.HANDBRAKE;
    if (this.mouseDown) buttons |= InputButton.FIRE;
    if (this.keys.has('KeyF') || this.keys.has('KeyE')) buttons |= InputButton.INTERACT;

    return {
      moveX: right,
      moveZ: forward,
      yaw: this.yaw,
      pitch: this.pitch,
      buttons,
      weaponSlot: this.weaponSlot,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onBlur);
    this.targetEl.removeEventListener('click', this.onCanvasClick);
  }
}
