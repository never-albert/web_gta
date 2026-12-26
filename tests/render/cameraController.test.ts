import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraController } from '../../src/render/cameraController';
import type { WorldSnapshot } from '../../src/sim/types';
import type { CityData } from '../../src/world/cityGenerator';

function makeCity(): CityData {
  return {
    seed: 1,
    blocks: [],
    buildings: [],
    parks: [],
    beach: {
      x: 0,
      z: 0,
      width: 10,
      depth: 10,
      pierZ: 0,
      palms: [],
      umbrellas: [],
      lifeguardTowers: [],
    },
    ramps: [],
    props: [],
    roadNodes: [],
    playerSpawns: [],
    vehicleSpawns: [],
  };
}

function makeSnapshot(x: number, z: number, y = 1): WorldSnapshot {
  return {
    tick: 1,
    serverTimeMs: 0,
    players: [
      {
        id: 'p1',
        name: 'Alice',
        pos: { x, y, z },
        yaw: 0,
        hp: 100,
        vehicleId: null,
        seatIndex: null,
        speed: 0,
        color: 0,
        weaponSlot: 0,
        ammo: 12,
        reloading: false,
        dead: false,
        respawnTimer: 0,
        cash: 200,
        frags: 0,
        deaths: 0,
        wantedStars: 0,
        armor: 0,
      },
    ],
    vehicles: [],
  };
}

describe('CameraController smoothing', () => {
  it('keeps camera direction and position smooth when the player position steps at 30 Hz', () => {
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.2, 650);
    const ctrl = new CameraController();
    const city = makeCity();
    const dt = 1 / 60;

    for (let i = 0; i < 120; i++) {
      ctrl.update(camera, makeSnapshot(0, 0), 'p1', 0, 0.28, city, dt);
    }
    const prevDir = new THREE.Vector3();
    camera.getWorldDirection(prevDir);
    const prevPos = camera.position.clone();

    let maxAngleStep = 0;
    let maxPosStep = 0;
    let playerZ = 0;
    for (let frame = 0; frame < 120; frame++) {
      if (frame % 2 === 0) playerZ += 0.2; // 6 m/s at 30 Hz
      ctrl.update(camera, makeSnapshot(0, playerZ), 'p1', 0, 0.28, city, dt);
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const angle = prevDir.angleTo(dir);
      const posStep = camera.position.distanceTo(prevPos);
      maxAngleStep = Math.max(maxAngleStep, angle);
      maxPosStep = Math.max(maxPosStep, posStep);
      prevDir.copy(dir);
      prevPos.copy(camera.position);
    }

    expect(maxAngleStep).toBeLessThan(0.02);
    expect(maxPosStep).toBeLessThan(0.12);
  });

  it('snaps immediately after a teleport or respawn instead of flying across the map', () => {
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.2, 650);
    const ctrl = new CameraController();
    const city = makeCity();
    const dt = 1 / 60;

    for (let i = 0; i < 60; i++) {
      ctrl.update(camera, makeSnapshot(0, 0), 'p1', 0, 0.28, city, dt);
    }
    ctrl.update(camera, makeSnapshot(80, -60), 'p1', 0, 0.28, city, dt);
    const dist = Math.hypot(camera.position.x - 80, camera.position.z + 60);
    expect(dist).toBeLessThan(6.5);
  });
});
