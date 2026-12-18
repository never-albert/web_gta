import { InputButton, type PlayerInput } from '../sim/types';

export class InputManager {
  private keys = new Set<string>();
  private mouseDown = false;
  private yaw = 0;
  private pitch = 0.28;
  private weaponSlot = 0;
  private chatFocused = false;
  private readonly targetEl: HTMLElement;

  constructor(targetEl: HTMLElement) {
    this.targetEl = targetEl;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.targetEl.addEventListener('click', this.onCanvasClick);
  }

  private onCanvasClick = (): void => {
    if (!this.chatFocused && document.pointerLockElement !== this.targetEl) {
      this.targetEl.requestPointerLock?.();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.chatFocused) return;
    this.keys.add(e.code);
    if (e.code === 'Digit1') this.weaponSlot = 0;
    if (e.code === 'Digit2') this.weaponSlot = 1;
    if (e.code === 'Digit3') this.weaponSlot = 2;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.chatFocused || document.pointerLockElement !== this.targetEl) return;
    this.yaw -= e.movementX * 0.0025;
    this.pitch = Math.max(-0.35, Math.min(1.15, this.pitch + e.movementY * 0.0025));
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.chatFocused || document.pointerLockElement !== this.targetEl) return;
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
    if (this.chatFocused) {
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
    this.targetEl.removeEventListener('click', this.onCanvasClick);
  }
}
