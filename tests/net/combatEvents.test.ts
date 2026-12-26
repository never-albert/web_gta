import { describe, it, expect } from 'vitest';
import { MockTransportHub } from '../../src/net/transport';
import { RoomSession } from '../../src/net/roomSession';

describe('RoomSession combat & shop events', () => {
  it('relays shop spawn request from Peer to Host and broadcasts resulting vehicle in snapshot', async () => {
    const hub = new MockTransportHub();
    const host = await RoomSession.createHost('FIGHT1', 'Host', hub.createTransport('h1'));
    const peer = await RoomSession.joinPeer('FIGHT1', 'Guest', hub.createTransport('p1'));
    host.update(1000);
    host.update(1060);
    peer.update(1060);

    const beforeCount = peer.getRenderSnapshot(1200)!.vehicles.length;
    peer.requestVehicleSpawn('sedan'); // free $0 sedan
    host.update(1120);
    host.update(1180);
    peer.update(1300);

    expect(peer.getRenderSnapshot(1300)!.vehicles.length).toBe(beforeCount + 1);
    host.destroy();
    peer.destroy();
  });
});
