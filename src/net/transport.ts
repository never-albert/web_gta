import { joinRoom, selfId as trysteroSelfId, type DataPayload, type Room } from 'trystero/nostr';
import { normalizeRoomCode } from '../world/prng';

export type DataHandler<T> = (data: T, peerId: string) => void;

export interface Channel<T> {
  send: (data: T, targetPeers?: string | string[]) => void;
  onReceive: (cb: DataHandler<T>) => void;
}

export interface NetworkTransport {
  readonly selfId: string;
  makeChannel<T>(name: string): Channel<T>;
  onPeerJoin(cb: (peerId: string) => void): void;
  onPeerLeave(cb: (peerId: string) => void): void;
  getPeers(): string[];
  leave(): void;
}

export class TrysteroTransport implements NetworkTransport {
  readonly selfId: string;
  private readonly room: Room;

  constructor(roomCode: string) {
    const normalized = normalizeRoomCode(roomCode) || 'WEBGTA';
    this.selfId = trysteroSelfId;
    this.room = joinRoom({ appId: 'web-gta-p2p-v1' }, normalized);
  }

  makeChannel<T>(name: string): Channel<T> {
    const [sendFn, getFn] = this.room.makeAction<DataPayload>(name);
    return {
      send: (data, targetPeers) => {
        void sendFn(data as unknown as DataPayload, targetPeers);
      },
      onReceive: (cb) => {
        getFn((data, peerId) => cb(data as unknown as T, peerId));
      },
    };
  }

  onPeerJoin(cb: (peerId: string) => void): void {
    this.room.onPeerJoin(cb);
  }

  onPeerLeave(cb: (peerId: string) => void): void {
    this.room.onPeerLeave(cb);
  }

  getPeers(): string[] {
    return Object.keys(this.room.getPeers());
  }

  leave(): void {
    this.room.leave();
  }
}

export class MockTransportHub {
  private peers = new Map<string, MockTransport>();

  createTransport(peerId: string): NetworkTransport {
    const t = new MockTransport(peerId, this);
    const existingIds = Array.from(this.peers.keys());
    this.peers.set(peerId, t);
    // Notify existing peers and new peer
    for (const existingId of existingIds) {
      this.peers.get(existingId)?.emitJoin(peerId);
      t.emitJoin(existingId);
    }
    return t;
  }

  removeTransport(peerId: string): void {
    this.peers.delete(peerId);
    for (const peer of this.peers.values()) {
      peer.emitLeave(peerId);
    }
  }

  deliver(fromId: string, channelName: string, data: unknown, targetPeers?: string | string[]): void {
    const targets =
      targetPeers === undefined
        ? Array.from(this.peers.keys()).filter((id) => id !== fromId)
        : Array.isArray(targetPeers)
          ? targetPeers
          : [targetPeers];
    const cloned = structuredClone(data);
    for (const tid of targets) {
      this.peers.get(tid)?.deliverChannel(channelName, cloned, fromId);
    }
  }

  getOtherPeers(selfId: string): string[] {
    return Array.from(this.peers.keys()).filter((id) => id !== selfId);
  }
}

class MockTransport implements NetworkTransport {
  readonly selfId: string;
  private readonly hub: MockTransportHub;
  private joinListeners: Array<(peerId: string) => void> = [];
  private leaveListeners: Array<(peerId: string) => void> = [];
  private channelListeners = new Map<string, Array<DataHandler<unknown>>>();

  constructor(selfId: string, hub: MockTransportHub) {
    this.selfId = selfId;
    this.hub = hub;
  }

  makeChannel<T>(name: string): Channel<T> {
    return {
      send: (data, targetPeers) => {
        this.hub.deliver(this.selfId, name, data, targetPeers);
      },
      onReceive: (cb) => {
        const list = this.channelListeners.get(name) ?? [];
        list.push(cb as DataHandler<unknown>);
        this.channelListeners.set(name, list);
      },
    };
  }

  onPeerJoin(cb: (peerId: string) => void): void {
    this.joinListeners.push(cb);
    // Emit already-connected peers on registration
    for (const pid of this.hub.getOtherPeers(this.selfId)) {
      cb(pid);
    }
  }

  onPeerLeave(cb: (peerId: string) => void): void {
    this.leaveListeners.push(cb);
  }

  getPeers(): string[] {
    return this.hub.getOtherPeers(this.selfId);
  }

  leave(): void {
    this.hub.removeTransport(this.selfId);
  }

  emitJoin(peerId: string): void {
    for (const cb of this.joinListeners) cb(peerId);
  }

  emitLeave(peerId: string): void {
    for (const cb of this.leaveListeners) cb(peerId);
  }

  deliverChannel(name: string, data: unknown, fromId: string): void {
    const listeners = this.channelListeners.get(name);
    if (!listeners) return;
    for (const cb of listeners) cb(data, fromId);
  }
}
