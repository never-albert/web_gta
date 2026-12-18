import { normalizeRoomCode } from '../world/prng';

export interface LobbyStartRequest {
  mode: 'create' | 'join';
  roomCode: string;
  playerName: string;
}

function randomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class LobbyView {
  readonly el: HTMLElement;
  private statusEl: HTMLElement;

  constructor(container: HTMLElement, onStart: (req: LobbyStartRequest) => void) {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = normalizeRoomCode(params.get('room') ?? '');
    const defaultNick = `Player_${Math.floor(1000 + Math.random() * 9000)}`;

    this.el = document.createElement('div');
    this.el.className = 'lobby-overlay';
    this.el.innerHTML = `
      <div class="lobby-card">
        <h1>WEB GTA <span class="badge">P2P</span></h1>
        <p class="subtitle">Serverless 3D Multiplayer Sandbox</p>
        <label>
          Nickname
          <input type="text" id="lobby-nick" maxlength="20" value="${defaultNick}" />
        </label>
        <div class="lobby-actions">
          <button id="btn-create" class="btn-primary">Create Room (Host)</button>
        </div>
        <div class="divider">or join existing</div>
        <div class="join-row">
          <input type="text" id="lobby-room" maxlength="12" placeholder="ROOM CODE" value="${urlRoom}" />
          <button id="btn-join" class="btn-secondary">Join Room</button>
        </div>
        <p id="lobby-status" class="lobby-status"></p>
      </div>
    `;
    container.appendChild(this.el);

    const nickInput = this.el.querySelector('#lobby-nick') as HTMLInputElement;
    const roomInput = this.el.querySelector('#lobby-room') as HTMLInputElement;
    this.statusEl = this.el.querySelector('#lobby-status')!;

    this.el.querySelector('#btn-create')!.addEventListener('click', () => {
      const code = randomRoomCode();
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      window.history.replaceState({}, '', url.toString());
      this.setStatus(`Creating room ${code}...`);
      onStart({ mode: 'create', roomCode: code, playerName: nickInput.value || defaultNick });
    });

    this.el.querySelector('#btn-join')!.addEventListener('click', () => {
      const code = normalizeRoomCode(roomInput.value);
      if (!code) {
        this.setStatus('Enter a valid room code.');
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      window.history.replaceState({}, '', url.toString());
      this.setStatus(`Connecting to ${code} via WebRTC...`);
      onStart({ mode: 'join', roomCode: code, playerName: nickInput.value || defaultNick });
    });
  }

  setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  show(): void {
    this.el.style.display = 'flex';
  }
}
