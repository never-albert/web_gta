import './styles.css';
import { InputManager } from './input/inputManager';
import { RoomSession } from './net/roomSession';
import { TrysteroTransport } from './net/transport';
import { CameraController } from './render/cameraController';
import { CityScene } from './render/cityRenderer';
import { EntityRenderer } from './render/entityRenderer';
import { ChatView } from './ui/chatView';
import { HudView } from './ui/hudView';
import { LobbyView, type LobbyStartRequest } from './ui/lobbyView';
import { MinimapView } from './ui/minimapView';
import { generateCity } from './world/cityGenerator';

const appEl = document.getElementById('app')!;

let cleanupActiveSession: (() => void) | null = null;

const lobby = new LobbyView(appEl, (req) => {
  void startSession(req);
});

async function startSession(req: LobbyStartRequest): Promise<void> {
  if (cleanupActiveSession) {
    cleanupActiveSession();
    cleanupActiveSession = null;
  }

  const transport = new TrysteroTransport(req.roomCode);
  const session =
    req.mode === 'create'
      ? await RoomSession.createHost(req.roomCode, req.playerName, transport)
      : await RoomSession.joinPeer(req.roomCode, req.playerName, transport);

  const city = generateCity(session.getCitySeed());
  const cityScene = new CityScene(appEl, city);
  const entityRenderer = new EntityRenderer(cityScene.scene);
  const cameraCtrl = new CameraController();
  const inputMgr = new InputManager(cityScene.renderer.domElement);
  const minimap = new MinimapView(appEl, city);
  const hud = new HudView(appEl, session.roomCode, session.role, () => {
    cleanupActiveSession?.();
    cleanupActiveSession = null;
    lobby.setStatus('');
    lobby.show();
  });
  const chat = new ChatView(
    appEl,
    (text) => session.sendChat(text),
    (focused) => inputMgr.setChatFocused(focused),
  );
  session.onChat((msg) => chat.addMessage(msg));

  lobby.hide();

  const onResize = () => cityScene.resize();
  window.addEventListener('resize', onResize);

  let rafId = 0;
  let lastFrameMs = performance.now();
  let disconnectedShown = false;

  const frame = (nowMs: number) => {
    const dt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;

    session.setLocalInput(inputMgr.getInput());
    session.update(Date.now());

    if (session.getStatus() === 'host_disconnected' && !disconnectedShown) {
      disconnectedShown = true;
      inputMgr.releasePointerLock();
      hud.showHostDisconnected();
    }

    const snap = session.getRenderSnapshot(Date.now());
    if (snap) {
      entityRenderer.sync(snap, session.localPlayerId, dt);
      cameraCtrl.update(
        cityScene.camera,
        snap,
        session.localPlayerId,
        inputMgr.getYaw(),
        inputMgr.getPitch(),
        city,
        dt,
      );
      hud.update(snap, session.localPlayerId);
      minimap.update(snap, session.localPlayerId);
    }

    cityScene.render();
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);

  cleanupActiveSession = () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    inputMgr.releasePointerLock();
    inputMgr.dispose();
    chat.dispose();
    hud.dispose();
    minimap.dispose();
    entityRenderer.dispose();
    cityScene.dispose();
    session.destroy();
  };
}
