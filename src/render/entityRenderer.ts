import * as THREE from 'three';
import { VEHICLE_ARCHETYPES } from '../sim/constants';
import type { PlayerState, VehicleState, WorldSnapshot } from '../sim/types';

interface PlayerMeshSet {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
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
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 44, 12);
  ctx.fill();
  ctx.font = 'bold 24px sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.set(0, 1.55, 0);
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

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.72, 0.34),
      new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.7 }),
    );
    torso.position.y = 0.22;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 }),
    );
    head.position.y = 0.84;
    head.castShadow = true;
    group.add(head);

    // Hair / cap & sunglasses
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.14, 0.44),
      new THREE.MeshLambertMaterial({ color: 0x1e293b }),
    );
    hair.position.set(0, 1.05, 0.02);
    group.add(hair);

    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.1, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x0f172a }),
    );
    shades.position.set(0, 0.87, -0.2);
    group.add(shades);

    const armGeo = new THREE.BoxGeometry(0.2, 0.62, 0.2);
    const armMat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.75 });
    const leftArm = new THREE.Mesh(armGeo, armMat);
    leftArm.position.set(-0.43, 0.22, 0);
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(armGeo, armMat);
    rightArm.position.set(0.43, 0.22, 0);
    rightArm.castShadow = true;
    group.add(leftArm, rightArm);

    const legGeo = new THREE.BoxGeometry(0.24, 0.66, 0.24);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const leftLeg = new THREE.Mesh(legGeo, legMat);
    leftLeg.position.set(-0.16, -0.48, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, legMat);
    rightLeg.position.set(0.16, -0.48, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);

    group.add(createNameTag(p.name));
    this.scene.add(group);
    return { group, leftLeg, rightLeg, leftArm, rightArm, walkPhase: 0 };
  }

  private createVehicleMesh(v: VehicleState): VehicleMeshSet {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const group = new THREE.Group();

    const bodyH = v.archetype === 'suv' ? 0.78 : v.archetype === 'sports' ? 0.52 : 0.62;
    const paintMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: 0.28,
      metalness: 0.35,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.7,
    });
    const bumperMat = new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.6,
      metalness: 0.2,
    });

    // Main lower chassis
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, bodyH, 4.2), paintMat);
    body.position.y = 0.08;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Front & rear bumpers
    const bumperGeo = new THREE.BoxGeometry(2.06, 0.22, 0.22);
    const frontBumper = new THREE.Mesh(bumperGeo, bumperMat);
    frontBumper.position.set(0, -0.14, 2.12);
    const rearBumper = new THREE.Mesh(bumperGeo, bumperMat);
    rearBumper.position.set(0, -0.14, -2.12);
    group.add(frontBumper, rearBumper);

    // Upper cabin + tinted glass band
    const cabinH = v.archetype === 'sports' ? 0.44 : v.archetype === 'suv' ? 0.62 : 0.54;
    const cabinLen = v.archetype === 'suv' ? 2.65 : v.archetype === 'sports' ? 1.85 : 2.15;
    const cabinZ = v.archetype === 'suv' ? -0.25 : -0.18;
    const cabinRoofMat = v.archetype === 'police'
      ? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      : paintMat;

    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(1.74, cabinH * 0.78, cabinLen),
      glassMat,
    );
    glassBand.position.set(0, bodyH / 2 + cabinH * 0.38 + 0.04, cabinZ);
    glassBand.castShadow = true;
    group.add(glassBand);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, cabinH * 0.28, cabinLen - 0.16),
      cabinRoofMat,
    );
    roof.position.set(0, bodyH / 2 + cabinH * 0.86 + 0.04, cabinZ);
    roof.castShadow = true;
    group.add(roof);

    // Sports rear spoiler
    if (v.archetype === 'sports') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.35), bumperMat);
      wing.position.set(0, bodyH / 2 + 0.34, -1.9);
      const strutGeo = new THREE.BoxGeometry(0.1, 0.26, 0.16);
      const sL = new THREE.Mesh(strutGeo, bumperMat);
      sL.position.set(-0.65, bodyH / 2 + 0.2, -1.9);
      const sR = new THREE.Mesh(strutGeo, bumperMat);
      sR.position.set(0.65, bodyH / 2 + 0.2, -1.9);
      group.add(wing, sL, sR);
    }

    // Headlights (front +Z) & Taillights (rear -Z)
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const lightGeo = new THREE.BoxGeometry(0.42, 0.18, 0.08);
    for (const lx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(lightGeo, headLightMat);
      hl.position.set(lx, 0.12, 2.12);
      const tl = new THREE.Mesh(lightGeo, tailLightMat);
      tl.position.set(lx, 0.12, -2.12);
      group.add(hl, tl);
    }

    // Wheels with silver alloy hubs
    const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10);
    hubGeo.rotateZ(Math.PI / 2);
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.25 });

    const wheelOffsets: Array<[number, number, number]> = [
      [-0.95, -0.34, 1.32],
      [0.95, -0.34, 1.32],
      [-0.95, -0.34, -1.32],
      [0.95, -0.34, -1.32],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.set(wx, wy, wz);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.position.set(wx, wy, wz);
      group.add(tire, hub);
    }

    // Police lightbar
    let lightRed: THREE.Mesh | undefined;
    let lightBlue: THREE.Mesh | undefined;
    if (v.archetype === 'police') {
      const barGeo = new THREE.BoxGeometry(0.55, 0.16, 0.24);
      lightRed = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      lightRed.position.set(-0.28, bodyH / 2 + cabinH + 0.14, -0.15);
      lightBlue = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      lightBlue.position.set(0.28, bodyH / 2 + cabinH + 0.14, -0.15);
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
        entry.leftArm.rotation.x = -swing * 0.8;
        entry.rightArm.rotation.x = swing * 0.8;
      } else {
        entry.leftLeg.rotation.x = 0;
        entry.rightLeg.rotation.x = 0;
        entry.leftArm.rotation.x = 0;
        entry.rightArm.rotation.x = 0;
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
