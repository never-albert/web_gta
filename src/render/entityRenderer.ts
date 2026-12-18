import * as THREE from 'three';
import { VEHICLE_ARCHETYPES } from '../sim/constants';
import type { PlayerState, VehicleState, WorldSnapshot } from '../sim/types';

interface PlayerMeshSet {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  walkPhase: number;
}

interface VehicleMeshSet {
  group: THREE.Group;
  lightRed?: THREE.Mesh;
  lightBlue?: THREE.Mesh;
}

function createNameTag(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.fillRect(16, 12, 224, 40);
  ctx.font = 'bold 24px sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.set(0, 1.45, 0);
  return sprite;
}

export class EntityRenderer {
  private readonly scene: THREE.Scene;
  private playerMeshes = new Map<string, PlayerMeshSet>();
  private vehicleMeshes = new Map<string, VehicleMeshSet>();
  private sirenTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private createPlayerMesh(p: PlayerState): PlayerMeshSet {
    const group = new THREE.Group();

    const torsoGeo = new THREE.BoxGeometry(0.65, 0.75, 0.35);
    const torsoMat = new THREE.MeshLambertMaterial({ color: p.color });
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.y = 0.2;
    torso.castShadow = true;
    group.add(torso);

    const headGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    const headMat = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 0.85;
    head.castShadow = true;
    group.add(head);

    const legGeo = new THREE.BoxGeometry(0.24, 0.65, 0.24);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const leftLeg = new THREE.Mesh(legGeo, legMat);
    leftLeg.position.set(-0.17, -0.5, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, legMat);
    rightLeg.position.set(0.17, -0.5, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    group.add(createNameTag(p.name));
    this.scene.add(group);
    return { group, leftLeg, rightLeg, walkPhase: 0 };
  }

  private createVehicleMesh(v: VehicleState): VehicleMeshSet {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const group = new THREE.Group();

    const bodyH = v.archetype === 'suv' ? 0.85 : 0.65;
    const bodyGeo = new THREE.BoxGeometry(2.0, bodyH, 4.2);
    const bodyMat = new THREE.MeshLambertMaterial({ color: spec.color });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.1;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const cabinH = v.archetype === 'sports' ? 0.48 : 0.6;
    const cabinLen = v.archetype === 'suv' ? 2.6 : 2.1;
    const cabinGeo = new THREE.BoxGeometry(1.7, cabinH, cabinLen);
    const cabinMat = new THREE.MeshLambertMaterial({
      color: v.archetype === 'police' ? 0xf8fafc : 0x1f2937,
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, bodyH / 2 + cabinH / 2 + 0.05, -0.15);
    cabin.castShadow = true;
    group.add(cabin);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const wheelOffsets: Array<[number, number, number]> = [
      [-0.95, -0.35, 1.3],
      [0.95, -0.35, 1.3],
      [-0.95, -0.35, -1.3],
      [0.95, -0.35, -1.3],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, wy, wz);
      wheel.castShadow = true;
      group.add(wheel);
    }

    let lightRed: THREE.Mesh | undefined;
    let lightBlue: THREE.Mesh | undefined;
    if (v.archetype === 'police') {
      const barGeo = new THREE.BoxGeometry(0.55, 0.16, 0.24);
      lightRed = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      lightRed.position.set(-0.28, bodyH / 2 + cabinH + 0.14, -0.1);
      lightBlue = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      lightBlue.position.set(0.28, bodyH / 2 + cabinH + 0.14, -0.1);
      group.add(lightRed, lightBlue);
    }

    this.scene.add(group);
    return { group, lightRed, lightBlue };
  }

  sync(snapshot: WorldSnapshot, _localPlayerId: string, dt: number): void {
    this.sirenTimer += dt;
    const flash = Math.floor(this.sirenTimer * 6) % 2 === 0;

    const activePlayers = new Set<string>();
    for (const p of snapshot.players) {
      activePlayers.add(p.id);
      let entry = this.playerMeshes.get(p.id);
      if (!entry) {
        entry = this.createPlayerMesh(p);
        this.playerMeshes.set(p.id, entry);
      }
      entry.group.visible = p.vehicleId === null;
      entry.group.position.set(p.pos.x, p.pos.y, p.pos.z);
      entry.group.rotation.y = p.yaw;

      if (p.speed > 0.5 && p.vehicleId === null) {
        entry.walkPhase += dt * p.speed * 1.8;
        const swing = Math.sin(entry.walkPhase) * 0.55;
        entry.leftLeg.rotation.x = swing;
        entry.rightLeg.rotation.x = -swing;
      } else {
        entry.leftLeg.rotation.x = 0;
        entry.rightLeg.rotation.x = 0;
      }
    }

    for (const [id, entry] of this.playerMeshes) {
      if (!activePlayers.has(id)) {
        this.scene.remove(entry.group);
        this.playerMeshes.delete(id);
      }
    }

    const activeVehicles = new Set<string>();
    for (const v of snapshot.vehicles) {
      activeVehicles.add(v.id);
      let entry = this.vehicleMeshes.get(v.id);
      if (!entry) {
        entry = this.createVehicleMesh(v);
        this.vehicleMeshes.set(v.id, entry);
      }
      entry.group.position.set(v.pos.x, v.pos.y, v.pos.z);
      entry.group.quaternion.set(v.rot.x, v.rot.y, v.rot.z, v.rot.w);

      if (entry.lightRed && entry.lightBlue) {
        (entry.lightRed.material as THREE.MeshBasicMaterial).color.setHex(
          flash ? 0xff2222 : 0x440000,
        );
        (entry.lightBlue.material as THREE.MeshBasicMaterial).color.setHex(
          flash ? 0x001144 : 0x3b82f6,
        );
      }
    }

    for (const [id, entry] of this.vehicleMeshes) {
      if (!activeVehicles.has(id)) {
        this.scene.remove(entry.group);
        this.vehicleMeshes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const e of this.playerMeshes.values()) this.scene.remove(e.group);
    for (const e of this.vehicleMeshes.values()) this.scene.remove(e.group);
    this.playerMeshes.clear();
    this.vehicleMeshes.clear();
  }
}
