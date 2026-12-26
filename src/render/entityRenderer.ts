import * as THREE from 'three';
import { VEHICLE_ARCHETYPES } from '../sim/constants';
import type {
  PedestrianState,
  PickupState,
  PlayerState,
  VehicleState,
  WorldSnapshot,
} from '../sim/types';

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
  paintMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  lightRed?: THREE.Mesh;
  lightBlue?: THREE.Mesh;
  lightRedMat?: THREE.MeshBasicMaterial;
  lightBlueMat?: THREE.MeshBasicMaterial;
}

interface OfficerMeshSet {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  walkPhase: number;
  lastX: number;
  lastZ: number;
}

interface PickupMeshSet {
  group: THREE.Group;
  phase: number;
}

interface PedestrianMeshSet {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  walkPhase: number;
  lastX: number;
  lastZ: number;
  dead: boolean;
}

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) disposeMaterial(m);
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const map = (mat as THREE.SpriteMaterial).map;
  if (map) map.dispose();
  mat.dispose();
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
  private officerMeshes = new Map<string, OfficerMeshSet>();
  private pickupMeshes = new Map<string, PickupMeshSet>();
  private pedestrianMeshes = new Map<string, PedestrianMeshSet>();
  private pedTorsoGeo = new THREE.BoxGeometry(0.5, 0.62, 0.3);
  private pedHeadGeo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  private pedLegGeo = new THREE.BoxGeometry(0.2, 0.56, 0.2);
  private pedArmGeo = new THREE.BoxGeometry(0.16, 0.5, 0.16);
  private pedSkinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 });
  private pedLegMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  private pedShirtMats = new Map<number, THREE.MeshStandardMaterial>();
  private sirenTimer = 0;
  private pickupClock = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private getPedShirtMat(color: number): THREE.MeshStandardMaterial {
    let mat = this.pedShirtMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
      this.pedShirtMats.set(color, mat);
    }
    return mat;
  }

  private createPedestrianMesh(p: PedestrianState): PedestrianMeshSet {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const shirtMat = this.getPedShirtMat(p.color);

    const torso = new THREE.Mesh(this.pedTorsoGeo, shirtMat);
    torso.position.y = 0.15;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(this.pedHeadGeo, this.pedSkinMat);
    head.position.y = 0.68;
    head.castShadow = true;
    group.add(head);

    const leftArm = new THREE.Mesh(this.pedArmGeo, shirtMat);
    leftArm.position.set(-0.35, 0.15, 0);
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(this.pedArmGeo, shirtMat);
    rightArm.position.set(0.35, 0.15, 0);
    rightArm.castShadow = true;
    group.add(leftArm, rightArm);

    const leftLeg = new THREE.Mesh(this.pedLegGeo, this.pedLegMat);
    leftLeg.position.set(-0.13, -0.5, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(this.pedLegGeo, this.pedLegMat);
    rightLeg.position.set(0.13, -0.5, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);

    this.scene.add(group);
    return {
      group,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      walkPhase: 0,
      lastX: p.pos.x,
      lastZ: p.pos.z,
      dead: p.state === 'dead',
    };
  }

  private createPlayerMesh(p: PlayerState): PlayerMeshSet {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';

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

  private createOfficerMesh(): OfficerMeshSet {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';

    const uniformMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.74, 0.36), uniformMat);
    torso.position.y = 0.22;
    torso.castShadow = true;
    group.add(torso);

    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    badge.position.set(-0.18, 0.38, -0.2);
    group.add(badge);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.75 }),
    );
    head.position.y = 0.84;
    head.castShadow = true;
    group.add(head);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.46), darkMat);
    cap.position.set(0, 1.06, 0.02);
    group.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.2), darkMat);
    brim.position.set(0, 1.0, -0.26);
    group.add(brim);

    const armGeo = new THREE.BoxGeometry(0.2, 0.62, 0.2);
    const leftArm = new THREE.Mesh(armGeo, uniformMat);
    leftArm.position.set(-0.44, 0.22, 0);
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(armGeo, uniformMat);
    rightArm.position.set(0.44, 0.22, 0);
    rightArm.castShadow = true;
    group.add(leftArm, rightArm);

    const legGeo = new THREE.BoxGeometry(0.24, 0.66, 0.24);
    const leftLeg = new THREE.Mesh(legGeo, darkMat);
    leftLeg.position.set(-0.16, -0.48, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, darkMat);
    rightLeg.position.set(0.16, -0.48, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);

    this.scene.add(group);
    return { group, leftLeg, rightLeg, leftArm, rightArm, walkPhase: 0, lastX: 0, lastZ: 0 };
  }

  private createPickupMesh(pickup: PickupState): PickupMeshSet {
    const group = new THREE.Group();
    if (pickup.kind === 'health') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.55, 0.55),
        new THREE.MeshStandardMaterial({
          color: 0x22c55e,
          emissive: 0x15803d,
          emissiveIntensity: 0.6,
          roughness: 0.4,
        }),
      );
      const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.58), crossMat);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.58), crossMat);
      group.add(body, crossH, crossV);
    } else {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.62, 0.42),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0369a1,
          emissiveIntensity: 0.6,
          roughness: 0.35,
        }),
      );
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.38, 0.46),
        new THREE.MeshBasicMaterial({ color: 0xbfdbfe }),
      );
      group.add(body, plate);
    }
    this.scene.add(group);
    return { group, phase: Math.random() * Math.PI * 2 };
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

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, bodyH, 4.2), paintMat);
    body.position.y = 0.08;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const bumperGeo = new THREE.BoxGeometry(2.06, 0.22, 0.22);
    const frontBumper = new THREE.Mesh(bumperGeo, bumperMat);
    frontBumper.position.set(0, -0.14, 2.12);
    const rearBumper = new THREE.Mesh(bumperGeo, bumperMat);
    rearBumper.position.set(0, -0.14, -2.12);
    group.add(frontBumper, rearBumper);

    const cabinH = v.archetype === 'sports' ? 0.44 : v.archetype === 'suv' ? 0.62 : 0.54;
    const cabinLen = v.archetype === 'suv' ? 2.65 : v.archetype === 'sports' ? 1.85 : 2.15;
    const cabinZ = v.archetype === 'suv' ? -0.25 : -0.18;
    const roofMat =
      v.archetype === 'police'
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
      roofMat,
    );
    roof.position.set(0, bodyH / 2 + cabinH * 0.86 + 0.04, cabinZ);
    roof.castShadow = true;
    group.add(roof);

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

    let lightRed: THREE.Mesh | undefined;
    let lightBlue: THREE.Mesh | undefined;
    let lightRedMat: THREE.MeshBasicMaterial | undefined;
    let lightBlueMat: THREE.MeshBasicMaterial | undefined;
    if (v.archetype === 'police') {
      const barGeo = new THREE.BoxGeometry(0.55, 0.16, 0.24);
      lightRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      lightRed = new THREE.Mesh(barGeo, lightRedMat);
      lightRed.position.set(-0.28, bodyH / 2 + cabinH + 0.14, -0.15);
      lightBlueMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
      lightBlue = new THREE.Mesh(barGeo, lightBlueMat);
      lightBlue.position.set(0.28, bodyH / 2 + cabinH + 0.14, -0.15);
      group.add(lightRed, lightBlue);
    }

    this.scene.add(group);
    return { group, paintMat, roofMat, lightRed, lightBlue, lightRedMat, lightBlueMat };
  }

  sync(snapshot: WorldSnapshot, _localPlayerId: string, dt: number): void {
    this.sirenTimer += dt;
    this.pickupClock += dt;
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
      entry.group.position.set(p.pos.x, p.dead ? 0.55 : p.pos.y, p.pos.z);
      entry.group.rotation.set(0, p.yaw, p.dead ? Math.PI / 2 : 0);

      if (p.speed > 0.5 && p.vehicleId === null && !p.dead) {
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
        disposeGroup(entry.group);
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

      const spec = VEHICLE_ARCHETYPES[v.archetype];
      const paintColor = v.color ?? spec.color;
      if (v.burned) {
        entry.paintMat.color.setHex(0x1f2937);
        entry.paintMat.roughness = 0.95;
        entry.paintMat.metalness = 0.05;
        entry.roofMat.color.setHex(0x1f2937);
      } else {
        entry.paintMat.color.setHex(paintColor);
        entry.paintMat.roughness = 0.28;
        entry.paintMat.metalness = 0.35;
        entry.roofMat.color.setHex(v.archetype === 'police' ? 0xf8fafc : paintColor);
      }

      if (entry.lightRedMat && entry.lightBlueMat) {
        if (v.burned) {
          entry.lightRedMat.color.setHex(0x220000);
          entry.lightBlueMat.color.setHex(0x000022);
        } else {
          entry.lightRedMat.color.setHex(flash ? 0xff2222 : 0x440000);
          entry.lightBlueMat.color.setHex(flash ? 0x001144 : 0x3b82f6);
        }
      }
    }

    for (const [id, entry] of this.vehicleMeshes) {
      if (!activeVehicles.has(id)) {
        this.scene.remove(entry.group);
        disposeGroup(entry.group);
        this.vehicleMeshes.delete(id);
      }
    }

    const activeOfficers = new Set<string>();
    for (const o of snapshot.policeOfficers ?? []) {
      activeOfficers.add(o.id);
      let entry = this.officerMeshes.get(o.id);
      if (!entry) {
        entry = this.createOfficerMesh();
        entry.lastX = o.pos.x;
        entry.lastZ = o.pos.z;
        this.officerMeshes.set(o.id, entry);
      }
      const moved = Math.hypot(o.pos.x - entry.lastX, o.pos.z - entry.lastZ);
      entry.lastX = o.pos.x;
      entry.lastZ = o.pos.z;
      entry.group.position.set(o.pos.x, o.dead ? 0.55 : o.pos.y, o.pos.z);
      entry.group.rotation.set(0, o.yaw, o.dead ? Math.PI / 2 : 0);

      if (!o.dead && moved > 0.005) {
        entry.walkPhase += Math.min(1, moved * 6) * 1.6;
        const swing = Math.sin(entry.walkPhase) * 0.5;
        entry.leftLeg.rotation.x = swing;
        entry.rightLeg.rotation.x = -swing;
        entry.leftArm.rotation.x = -swing * 0.7;
        entry.rightArm.rotation.x = swing * 0.7;
      } else {
        entry.leftLeg.rotation.x = 0;
        entry.rightLeg.rotation.x = 0;
        entry.leftArm.rotation.x = 0;
        entry.rightArm.rotation.x = 0;
      }
    }

    for (const [id, entry] of this.officerMeshes) {
      if (!activeOfficers.has(id)) {
        this.scene.remove(entry.group);
        disposeGroup(entry.group);
        this.officerMeshes.delete(id);
      }
    }

    const activePickups = new Set<string>();
    for (const pickup of snapshot.pickups ?? []) {
      activePickups.add(pickup.id);
      let entry = this.pickupMeshes.get(pickup.id);
      if (!entry) {
        entry = this.createPickupMesh(pickup);
        this.pickupMeshes.set(pickup.id, entry);
      }
      entry.group.visible = pickup.active;
      const bob = Math.sin(this.pickupClock * 2.5 + entry.phase) * 0.15;
      entry.group.position.set(pickup.pos.x, pickup.pos.y + 0.85 + bob, pickup.pos.z);
      entry.group.rotation.y = this.pickupClock * 1.6 + entry.phase;
    }

    for (const [id, entry] of this.pickupMeshes) {
      if (!activePickups.has(id)) {
        this.scene.remove(entry.group);
        disposeGroup(entry.group);
        this.pickupMeshes.delete(id);
      }
    }

    const activePedestrians = new Set<string>();
    for (const ped of snapshot.pedestrians ?? []) {
      activePedestrians.add(ped.id);
      let entry = this.pedestrianMeshes.get(ped.id);
      if (!entry) {
        entry = this.createPedestrianMesh(ped);
        this.pedestrianMeshes.set(ped.id, entry);
      }
      const dead = ped.state === 'dead';
      const moved = Math.hypot(ped.pos.x - entry.lastX, ped.pos.z - entry.lastZ);
      entry.lastX = ped.pos.x;
      entry.lastZ = ped.pos.z;
      entry.dead = dead;
      entry.group.position.set(ped.pos.x, dead ? 0.55 : ped.pos.y, ped.pos.z);
      entry.group.rotation.set(0, ped.yaw, dead ? Math.PI / 2 : 0);

      if (!dead && moved > 0.005) {
        const fleeing = ped.state === 'flee';
        entry.walkPhase += Math.min(1, moved * 6) * (fleeing ? 2.1 : 1.5);
        const swing = Math.sin(entry.walkPhase) * (fleeing ? 0.75 : 0.5);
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

    for (const [id, entry] of this.pedestrianMeshes) {
      if (!activePedestrians.has(id)) {
        this.scene.remove(entry.group);
        this.pedestrianMeshes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const e of this.playerMeshes.values()) {
      this.scene.remove(e.group);
      disposeGroup(e.group);
    }
    for (const e of this.vehicleMeshes.values()) {
      this.scene.remove(e.group);
      disposeGroup(e.group);
    }
    for (const e of this.officerMeshes.values()) {
      this.scene.remove(e.group);
      disposeGroup(e.group);
    }
    for (const e of this.pickupMeshes.values()) {
      this.scene.remove(e.group);
      disposeGroup(e.group);
    }
    for (const e of this.pedestrianMeshes.values()) {
      this.scene.remove(e.group);
    }
    this.playerMeshes.clear();
    this.vehicleMeshes.clear();
    this.officerMeshes.clear();
    this.pickupMeshes.clear();
    this.pedestrianMeshes.clear();
    this.pedTorsoGeo.dispose();
    this.pedHeadGeo.dispose();
    this.pedLegGeo.dispose();
    this.pedArmGeo.dispose();
    this.pedSkinMat.dispose();
    this.pedLegMat.dispose();
    for (const mat of this.pedShirtMats.values()) mat.dispose();
    this.pedShirtMats.clear();
  }
}
