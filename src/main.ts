import './styles.css';
import { AudioEngine } from './audio/audioEngine';
import { InputManager } from './input/inputManager';
import { RoomSession } from './net/roomSession';
import { TrysteroTransport } from './net/transport';
import { CameraController } from './render/cameraController';
import { CityScene } from './render/cityRenderer';
import { EntityRenderer } from './render/entityRenderer';
import { VfxRenderer } from './render/vfxRenderer';
import type { SimEvent, Vec3, WorldSnapshot } from './sim/types';
import { ChatView } from './ui/chatView';
import { HudView } from './ui/hudView';
import { LeaderboardView } from './ui/leaderboardView';
import { LobbyView, type LobbyStartRequest } from './ui/lobbyView';
import { MinimapView } from './ui/minimapView';
import { ShopView } from './ui/shopView';
import { generateCity } from './world/cityGenerator';

const appEl = document.getElementById('app')!;

let cleanupActiveSession: (() => void) | null = null;
let sessionStarting = false;

const lobby = new LobbyView(appEl, (req) => {
  void startSession(req);
});

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

async function startSession(req: LobbyStartRequest): Promise<void> {
  if (sessionStarting) return;
  sessionStarting = true;
  try {
    await startSessionInner(req);
  } finally {
    sessionStarting = false;
  }
}

async function startSessionInner(req: LobbyStartRequest): Promise<void> {
  if (cleanupActiveSession) {
    cleanupActiveSession();
    cleanupActiveSession = null;
  }

  const transport = new TrysteroTransport(req.roomCode);
  let session: RoomSession;
  try {
    session =
      req.mode === 'create'
        ? await RoomSession.createHost(req.roomCode, req.playerName, transport)
        : await RoomSession.joinPeer(req.roomCode, req.playerName, transport);
  } catch (err) {
    transport.leave();
    lobby.setStatus(`Failed to start session: ${err instanceof Error ? err.message : 'unknown error'}`);
    lobby.show();
    return;
  }

  const city = generateCity(session.getCitySeed());
  const cityScene = new CityScene(appEl, city);
  const entityRenderer = new EntityRenderer(cityScene.scene);
  const vfx = new VfxRenderer(cityScene.scene);
  const cameraCtrl = new CameraController();
  const audio = new AudioEngine();
  const minimap = new MinimapView(appEl, city);

  const toggleMute = () => {
    const muted = audio.toggleMute();
    hud.setMuted(muted);
  };

  const hud = new HudView(
    appEl,
    session.roomCode,
    session.role,
    () => {
      cleanupActiveSession?.();
      cleanupActiveSession = null;
      lobby.setStatus('');
      lobby.show();
    },
    {
      onToggleMute: toggleMute,
      onVolumeChange: (v) => audio.setVolume(v),
    },
  );
  hud.setMuted(audio.isMuted());
  hud.setVolume(audio.getVolume());

  const shop = new ShopView(
    appEl,
    (archetype) => session.requestVehicleSpawn(archetype),
    () => {
      inputMgr.setModalOpen(false);
      chat.setBlocked(false);
    },
  );
  const leaderboard = new LeaderboardView(appEl);

  const inputMgr = new InputManager(cityScene.renderer.domElement, {
    onToggleShop: () => {
      shop.toggle();
      inputMgr.setModalOpen(shop.isOpen());
      chat.setBlocked(shop.isOpen());
    },
    onLeaderboardHeld: (visible) => leaderboard.setVisible(visible),
    onToggleMute: toggleMute,
  });

  const chat = new ChatView(
    appEl,
    (text) => session.sendChat(text),
    (focused) => inputMgr.setChatFocused(focused),
  );
  session.onChat((msg) => chat.addMessage(msg));
  session.onShopResult((_archetype, result) => {
    if (shop.isOpen()) shop.showResult(result);
  });

  const unlockAudio = () => audio.unlock();
  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);

  let lastSnap: WorldSnapshot | null = null;
  let prevCash: number | null = null;

  const handleEvent = (ev: SimEvent) => {
    const local = lastSnap?.players.find((p) => p.id === session.localPlayerId);
    const localPos: Vec3 = local ? local.pos : { x: 0, y: 0, z: 0 };
    if (ev.type === 'gunshot') {
      for (const endpoint of ev.tracers) vfx.spawnTracer(ev.from, endpoint);
      audio.playGunshot(ev.weapon, dist3(localPos, ev.from));
    } else if (ev.type === 'explosion') {
      vfx.spawnExplosion(ev.pos);
      audio.playExplosion(dist3(localPos, ev.pos));
    } else if (ev.type === 'killfeed') {
      hud.addKillfeed(ev);
      if (ev.victimId === session.localPlayerId) audio.playWasted();
    } else if (ev.type === 'mission') {
      if (ev.playerId === session.localPlayerId) {
        if (ev.outcome === 'completed') audio.playMissionComplete();
        else audio.playMissionFail();
      }
    } else if (ev.type === 'pickup') {
      if (ev.playerId === session.localPlayerId) audio.playPickup();
    } else if (ev.type === 'prop_break') {
      vfx.spawnDust(ev.pos);
      audio.playCrash(dist3(localPos, ev.pos));
    } else if (ev.type === 'store_robbery') {
      if (ev.playerId === session.localPlayerId) {
        audio.playRobbery();
        hud.showToast(`Robbed ${ev.storeName} +$${ev.reward}`);
      } else {
        hud.showToast(`${ev.playerName} robbed ${ev.storeName}`);
      }
    } else if (ev.type === 'jewelry_heist') {
      const dist = dist3(localPos, ev.pos);
      audio.playGlassSmash(dist);
      audio.playAlarm(dist);
      if (ev.playerId === session.localPlayerId) {
        if (ev.completed) {
          audio.playRobbery();
          hud.showToast(
            `${ev.storeName} heist complete! +$${ev.reward * ev.casesTotal} — lose the cops!`,
          );
        } else {
          hud.showToast(
            `Jewelry case smashed +$${ev.reward} (${ev.casesSmashed}/${ev.casesTotal})`,
          );
        }
      } else {
        hud.showToast(`${ev.playerName} smashed a ${ev.storeName} case`);
      }
    } else if (ev.type === 'vehicle_resprayed') {
      if (ev.playerId === session.localPlayerId) {
        audio.playSpray();
        hud.showToast(
          ev.clearedWanted
            ? `Resprayed! Cops lost (-$${ev.cost})`
            : `Resprayed (-$${ev.cost})`,
        );
      } else {
        hud.showToast(`${ev.playerName} resprayed a car`);
      }
    } else if (ev.type === 'wanted_evaded') {
      if (ev.playerId === session.localPlayerId) {
        hud.showToast(`Lost the cops! +$${ev.reward}`);
      } else {
        hud.showToast(`${ev.playerName} lost the cops`);
      }
    }
  };
  session.onEvent(handleEvent);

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
      lastSnap = snap;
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
      cityScene.setTimeOfDay(snap.timeOfDay ?? 0.16);
      cityScene.updateProps(snap.knockedProps ?? [], dt);
      cityScene.updateStores(snap.stores ?? [], dt);
      cityScene.updateJewelry(snap.jewelryStores ?? [], dt);
      cityScene.updateGarages(snap.garages ?? [], dt);
      const localMission = (snap.missions ?? []).find(
        (m) => m.playerId === session.localPlayerId,
      );
      const checkpoint =
        localMission && localMission.status === 'active'
          ? (localMission.checkpoints[localMission.checkpointIndex] ?? null)
          : null;
      vfx.setCheckpointMarker(checkpoint);
      vfx.update(snap, dt);
      shop.update(snap, session.localPlayerId);
      leaderboard.update(snap, session.localPlayerId, session.getHostId());

      const local = snap.players.find((p) => p.id === session.localPlayerId);
      if (local) {
        if (prevCash !== null && local.cash > prevCash) audio.playCashChime();
        prevCash = local.cash;

        let speedNorm = 0;
        let drifting = false;
        if (local.vehicleId) {
          const veh = snap.vehicles.find((v) => v.id === local.vehicleId);
          if (veh) {
            speedNorm = Math.min(1, veh.speed / 40);
            drifting = Boolean(veh.drifting);
          }
        }
        let nearestPoliceDist = Infinity;
        for (const v of snap.vehicles) {
          if (v.archetype !== 'police' || v.burned) continue;
          nearestPoliceDist = Math.min(nearestPoliceDist, dist3(local.pos, v.pos));
        }
        for (const o of snap.policeOfficers ?? []) {
          if (o.dead) continue;
          nearestPoliceDist = Math.min(nearestPoliceDist, dist3(local.pos, o.pos));
        }
        audio.updateContinuous(speedNorm, drifting, nearestPoliceDist, local.vehicleId !== null);
      }
    }

    cityScene.render();
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);

  cleanupActiveSession = () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
    inputMgr.releasePointerLock();
    inputMgr.dispose();
    chat.dispose();
    hud.dispose();
    shop.dispose();
    leaderboard.dispose();
    minimap.dispose();
    vfx.dispose();
    entityRenderer.dispose();
    cityScene.dispose();
    audio.dispose();
    session.destroy();
  };
}
