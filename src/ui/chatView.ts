import type { ChatMessage } from '../sim/types';

export class ChatView {
  readonly el: HTMLElement;
  private logEl: HTMLElement;
  private inputEl: HTMLInputElement;
  private blocked = false;

  constructor(
    container: HTMLElement,
    onSend: (text: string) => void,
    onFocusChange: (focused: boolean) => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'chat-box';
    this.el.innerHTML = `
      <div id="chat-log" class="chat-log"></div>
      <input id="chat-input" class="chat-input" type="text" maxlength="140" placeholder="Press T to chat..." />
    `;
    container.appendChild(this.el);

    this.logEl = this.el.querySelector('#chat-log')!;
    this.inputEl = this.el.querySelector('#chat-input')!;

    this.inputEl.addEventListener('focus', () => onFocusChange(true));
    this.inputEl.addEventListener('blur', () => onFocusChange(false));
    this.inputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.inputEl.value.trim();
        if (text) onSend(text);
        this.inputEl.value = '';
        this.inputEl.blur();
      } else if (e.key === 'Escape') {
        this.inputEl.blur();
      }
    });

    window.addEventListener('keydown', this.onGlobalKey);
  }

  private onGlobalKey = (e: KeyboardEvent): void => {
    if (this.blocked) return;
    if (document.activeElement === this.inputEl) return;
    if (e.code === 'KeyT' || e.key === 'Enter') {
      e.preventDefault();
      this.inputEl.focus();
    }
  };

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    if (blocked && document.activeElement === this.inputEl) {
      this.inputEl.blur();
    }
  }

  addMessage(msg: ChatMessage): void {
    const row = document.createElement('div');
    row.className = 'chat-row';
    const nameSpan = document.createElement('strong');
    nameSpan.textContent = `${msg.senderName}: `;
    const textSpan = document.createElement('span');
    textSpan.textContent = msg.text;
    row.append(nameSpan, textSpan);
    this.logEl.appendChild(row);
    while (this.logEl.children.length > 30) {
      this.logEl.firstChild?.remove();
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onGlobalKey);
    this.el.remove();
  }
}
