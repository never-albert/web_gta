import {
  DT,
  HOST_TIMEOUT_MS,
  INPUT_HZ,
  INTERP_DELAY_MS,
  SIM_HZ,
  SNAPSHOT_HZ,
} from '../sim/constants';
import { HostSimulation } from '../sim/hostSimulation';
import type { ShopPurchaseResult } from '../sim/economySystem';
import type {
  ChatMessage,
  PlayerInput,
  ShopRequest,
  SimEvent,
  VehicleArchetypeId,
  WorldSnapshot,
} from '../sim/types';
import { normalizeRoomCode, roomCodeToSeed } from '../world/prng';
import {
  isShopResultMsg,
  sanitizePlayerInput,
  sanitizeShopRequest,
  type ChatBroadcastMsg,
  type ChatPacket,
  type JoinHelloMsg,
  type RoomInitMsg,
  type ShopResultMsg,
} from './protocol';
import { interpolateSnapshots, SnapshotBuffer } from './snapshotBuffer';
import type { Channel, NetworkTransport } from './transport';

export type SessionRole = 'host' | 'peer';
export type SessionStatus = 'connecting' | 'connected' | 'host_disconnected';

export class RoomSession {
  readonly role: SessionRole;
  readonly roomCode: string;
  readonly citySeed: number;
  readonly localPlayerId: string;
  readonly localPlayerName: string;

  private readonly transport: NetworkTransport;
  private status: SessionStatus;
  private hostSim: HostSimulation | null = null;
  private hostPeerId: string | null = null;
  private snapshotBuffer = new SnapshotBuffer(INTERP_DELAY_MS);
  private lastSnapshotRecvMs = 0;
  private hostPrevSnapshot: WorldSnapshot | null = null;
  private hostCurrSnapshot: WorldSnapshot | null = null;

  private simAccumSec = 0;
  private lastUpdateMs: number | null = null;
  private lastSnapshotBroadcastMs = 0;
  private lastInputSendMs = 0;
  private localInput: PlayerInput = {
    moveX: 0,
    moveZ: 0,
    yaw: 0,
    pitch: 0,
    buttons: 0,
    weaponSlot: 0,
  };

  private chHello: Channel<JoinHelloMsg>;
  private chInit: Channel<RoomInitMsg>;
  private chInput: Channel<PlayerInput>;
  private chSnap: Channel<WorldSnapshot>;
  private chChat: Channel<ChatPacket | ChatBroadcastMsg>;
  private chShop: Channel<ShopRequest | ShopResultMsg>;
  private chEvent: Channel<SimEvent>;

  private chatListeners: Array<(msg: ChatMessage) => void> = [];
  private eventListeners: Array<(ev: SimEvent) => void> = [];
  private shopResultListeners: Array<
    (archetype: VehicleArchetypeId, result: ShopPurchaseResult) => void
  > = [];
  private peerNames = new Map<string, string>();
  private chatSeq = 0;

  private constructor(
    role: SessionRole,
    roomCode: string,
    playerName: string,
    transport: NetworkTransport,
    hostSim: HostSimulation | null,
  ) {
    this.role = role;
    this.roomCode = normalizeRoomCode(roomCode) || 'WEBGTA';
    this.citySeed = roomCodeToSeed(this.roomCode);
    this.localPlayerId = transport.selfId;
    this.localPlayerName = playerName.trim().slice(0, 20) || 'Player';
    this.transport = transport;
    this.hostSim = hostSim;
    this.status = role === 'host' ? 'connected' : 'connecting';

    this.chHello = transport.makeChannel<JoinHelloMsg>('hello');
    this.chInit = transport.makeChannel<RoomInitMsg>('init');
    this.chInput = transport.makeChannel<PlayerInput>('input');
    this.chSnap = transport.makeChannel<WorldSnapshot>('snap');
    this.chChat = transport.makeChannel<ChatPacket | ChatBroadcastMsg>('chat');
    this.chShop = transport.makeChannel<ShopRequest | ShopResultMsg>('shop');
    this.chEvent = transport.makeChannel<SimEvent>('event');

    if (role === 'host') {
      this.setupHost();
    } else {
      this.setupPeer();
    }
  }

  static async createHost(
    roomCode: string,
    playerName: string,
    transport: NetworkTransport,
  ): Promise<RoomSession> {
    const normalized = normalizeRoomCode(roomCode) || 'WEBGTA';
    const seed = roomCodeToSeed(normalized);
    const sim = await HostSimulation.create(seed);
    sim.addPlayer(transport.selfId, playerName);
    return new RoomSession('host', normalized, playerName, transport, sim);
  }

  static async joinPeer(
    roomCode: string,
    playerName: string,
    transport: NetworkTransport,
  ): Promise<RoomSession> {
    return new RoomSession('peer', roomCode, playerName, transport, null);
  }

  private setupHost(): void {
    const sim = this.hostSim!;
    this.peerNames.set(this.localPlayerId, this.localPlayerName);

    this.chHello.onReceive((msg, peerId) => {
      const name = (typeof msg?.name === 'string' ? msg.name : 'Player').slice(0, 20);
      this.peerNames.set(peerId, name);
      sim.addPlayer(peerId, name);
      this.chInit.send(
        {
          citySeed: this.citySeed,
          hostId: this.localPlayerId,
          assignedPlayerId: peerId,
          snapshot: sim.getSnapshot(Date.now()),
        },
        peerId,
      );
    });

    this.transport.onPeerJoin((peerId) => {
      if (!this.peerNames.has(peerId)) {
        this.peerNames.set(peerId, 'Player');
        sim.addPlayer(peerId, 'Player');
      }
      this.chInit.send(
        {
          citySeed: this.citySeed,
          hostId: this.localPlayerId,
          assignedPlayerId: peerId,
          snapshot: sim.getSnapshot(Date.now()),
        },
        peerId,
      );
    });

    this.transport.onPeerLeave((peerId) => {
      this.peerNames.delete(peerId);
      sim.removePlayer(peerId);
    });

    this.chInput.onReceive((rawInput, peerId) => {
      sim.setPlayerInput(peerId, sanitizePlayerInput(rawInput));
    });

    this.chChat.onReceive((pkt, peerId) => {
      const rawText = (pkt as ChatPacket)?.text;
      if (typeof rawText !== 'string') return;
      const text = rawText.trim().slice(0, 140);
      if (!text) return;
      const broadcast: ChatMessage = {
        id: `${this.localPlayerId}_${++this.chatSeq}`,
        senderId: peerId,
        senderName: this.peerNames.get(peerId) ?? 'Player',
        text,
        timestampMs: Date.now(),
      };
      this.chChat.send(broadcast);
      this.emitChat(broadcast);
    });

    this.chShop.onReceive((raw, peerId) => {
      if (isShopResultMsg(raw)) return;
      const req = sanitizeShopRequest(raw);
      if (!req) return;
      const result = sim.requestVehicleSpawn(peerId, req.archetype);
      this.chShop.send({ archetype: req.archetype, result }, peerId);
    });
  }

  private setupPeer(): void {
    this.transport.onPeerJoin((peerId) => {
      this.chHello.send({ name: this.localPlayerName }, peerId);
    });

    this.chInit.onReceive((msg, peerId) => {
      this.hostPeerId = peerId;
      this.status = 'connected';
      const now = this.lastUpdateMs ?? 0;
      this.lastSnapshotRecvMs = now;
      this.snapshotBuffer.push(msg.snapshot, now);
    });

    this.chSnap.onReceive((snap, peerId) => {
      if (this.hostPeerId && peerId !== this.hostPeerId) return;
      if (!this.hostPeerId) {
        this.hostPeerId = peerId;
        this.status = 'connected';
      }
      const now = this.lastUpdateMs ?? 0;
      this.lastSnapshotRecvMs = now;
      this.snapshotBuffer.push(snap, now);
    });

    this.transport.onPeerLeave((peerId) => {
      if (peerId === this.hostPeerId) {
        this.status = 'host_disconnected';
      }
    });

    this.chChat.onReceive((msg) => {
      const chat = msg as ChatBroadcastMsg;
      if (typeof chat?.text === 'string' && typeof chat?.senderName === 'string') {
        this.emitChat(chat);
      }
    });

    this.chEvent.onReceive((ev, peerId) => {
      if (this.hostPeerId && peerId !== this.hostPeerId) return;
      if (ev && typeof ev === 'object' && typeof ev.type === 'string') {
        this.emitEvent(ev);
      }
    });

    this.chShop.onReceive((raw, peerId) => {
      if (this.hostPeerId && peerId !== this.hostPeerId) return;
      if (isShopResultMsg(raw)) {
        this.emitShopResult(raw.archetype, raw.result);
      }
    });
  }

  getStatus(): SessionStatus {
    return this.status;
  }

  getCitySeed(): number {
    return this.citySeed;
  }

  getPeerCount(): number {
    return this.transport.getPeers().length + 1;
  }

  setLocalInput(input: PlayerInput): void {
    this.localInput = sanitizePlayerInput(input);
  }

  sendChat(text: string): void {
    const clean = text.trim().slice(0, 140);
    if (!clean) return;
    if (this.role === 'host') {
      const msg: ChatMessage = {
        id: `${this.localPlayerId}_${++this.chatSeq}`,
        senderId: this.localPlayerId,
        senderName: this.localPlayerName,
        text: clean,
        timestampMs: Date.now(),
      };
      this.chChat.send(msg);
      this.emitChat(msg);
    } else if (this.hostPeerId) {
      this.chChat.send({ text: clean } satisfies ChatPacket, this.hostPeerId);
    }
  }

  onChat(cb: (msg: ChatMessage) => void): void {
    this.chatListeners.push(cb);
  }

  private emitChat(msg: ChatMessage): void {
    for (const cb of this.chatListeners) cb(msg);
  }

  onEvent(cb: (ev: SimEvent) => void): void {
    this.eventListeners.push(cb);
  }

  private emitEvent(ev: SimEvent): void {
    for (const cb of this.eventListeners) cb(ev);
  }

  onShopResult(cb: (archetype: VehicleArchetypeId, result: ShopPurchaseResult) => void): void {
    this.shopResultListeners.push(cb);
  }

  private emitShopResult(archetype: VehicleArchetypeId, result: ShopPurchaseResult): void {
    for (const cb of this.shopResultListeners) cb(archetype, result);
  }

  getHostId(): string | null {
    return this.role === 'host' ? this.localPlayerId : this.hostPeerId;
  }

  requestVehicleSpawn(archetype: VehicleArchetypeId): ShopPurchaseResult | null {
    if (this.role === 'host' && this.hostSim) {
      return this.hostSim.requestVehicleSpawn(this.localPlayerId, archetype);
    }
    if (this.role === 'peer' && this.hostPeerId) {
      this.chShop.send({ archetype }, this.hostPeerId);
    }
    return null;
  }

  update(nowMs: number): void {
    if (this.lastUpdateMs === null) {
      this.lastUpdateMs = nowMs;
      if (this.role === 'peer') {
        this.lastSnapshotRecvMs = nowMs;
      }
    }
    const elapsedSec = Math.min(0.1, Math.max(0, (nowMs - this.lastUpdateMs) / 1000));
    this.lastUpdateMs = nowMs;

    if (this.role === 'host' && this.hostSim) {
      this.hostSim.setPlayerInput(this.localPlayerId, this.localInput);
      this.simAccumSec += elapsedSec;
      let steps = 0;
      while (this.simAccumSec >= DT && steps < SIM_HZ) {
        this.hostPrevSnapshot = this.hostCurrSnapshot ?? this.hostSim.getSnapshot(nowMs);
        this.hostSim.tick(DT);
        this.hostCurrSnapshot = this.hostSim.getSnapshot(nowMs);
        this.simAccumSec -= DT;
        steps++;
      }
      if (!this.hostCurrSnapshot) {
        this.hostCurrSnapshot = this.hostSim.getSnapshot(nowMs);
        this.hostPrevSnapshot = this.hostCurrSnapshot;
      }
      if (nowMs - this.lastSnapshotBroadcastMs >= 1000 / SNAPSHOT_HZ) {
        this.lastSnapshotBroadcastMs = nowMs;
        this.chSnap.send(this.hostSim.getSnapshot(nowMs));
      }
      const events = this.hostSim.drainEvents();
      for (const ev of events) {
        this.chEvent.send(ev);
        this.emitEvent(ev);
      }
    } else if (this.role === 'peer') {
      if (this.status === 'connected' && nowMs - this.lastSnapshotRecvMs > HOST_TIMEOUT_MS) {
        this.status = 'host_disconnected';
      }
      if (
        this.status === 'connected' &&
        this.hostPeerId &&
        nowMs - this.lastInputSendMs >= 1000 / INPUT_HZ
      ) {
        this.lastInputSendMs = nowMs;
        this.chInput.send(this.localInput, this.hostPeerId);
      }
    }
  }

  getRenderSnapshot(nowMs: number): WorldSnapshot | null {
    if (this.role === 'host' && this.hostSim) {
      if (!this.hostCurrSnapshot) {
        this.hostCurrSnapshot = this.hostSim.getSnapshot(nowMs);
        this.hostPrevSnapshot = this.hostCurrSnapshot;
      }
      const prev = this.hostPrevSnapshot ?? this.hostCurrSnapshot;
      const curr = this.hostCurrSnapshot;
      if (prev === curr) return curr;
      const alpha = Math.max(0, Math.min(1, this.simAccumSec / DT));
      return interpolateSnapshots(prev, curr, alpha);
    }
    return this.snapshotBuffer.sample(nowMs);
  }

  destroy(): void {
    this.transport.leave();
  }
}
