import * as THREE from 'three';
import { VEHICLE_ARCHETYPES } from '../sim/constants';
import type { Vec3, WorldSnapshot } from '../sim/types';

interface TracerFx {
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  ttl: number;
}

interface ExplosionFx {
  group: THREE.Group;
  sphere: THREE.Mesh;
  ring: THREE.Mesh;
  sphereMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  ttl: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  ttl: number;
  maxTtl: number;
}

const TRACER_TTL = 0.08;
const EXPLOSION_TTL = 0.6;
const SMOKE_TTL = 1.25;
const MAX_SMOKE_PUFFS = 140;

export class VfxRenderer {
  private readonly scene: THREE.Scene;
  private tracers: TracerFx[] = [];
  private explosions: ExplosionFx[] = [];
  private smoke: SmokePuff[] = [];
  private smokeTimers = new Map<string, number>();
  private smokeGeo = new THREE.SphereGeometry(0.35, 6, 5);
  private checkpointGroup: THREE.Group | null = null;
  private checkpointRing: THREE.Mesh | null = null;
  private checkpointDiamond: THREE.Mesh | null = null;
  private checkpointTime = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  setCheckpointMarker(pos: Vec3 | null): void {
    if (!pos) {
      if (this.checkpointGroup) this.checkpointGroup.visible = false;
      return;
    }
    if (!this.checkpointGroup) {
      const group = new THREE.Group();
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 14, 16, 1, true), beamMat);
      beam.position.y = 7;
      group.add(beam);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.8, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(ring);

      const diamondMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), diamondMat);
      diamond.position.y = 2.2;
      group.add(diamond);

      this.scene.add(group);
      this.checkpointGroup = group;
      this.checkpointRing = ring;
      this.checkpointDiamond = diamond;
    }
    this.checkpointGroup.visible = true;
    this.checkpointGroup.position.set(pos.x, pos.y, pos.z);
  }

  spawnTracer(from: Vec3, to: Vec3): void {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(to.x, to.y, to.z),
    ]);
    const material = new THREE.LineBasicMaterial({
      color: 0xfff59d,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    this.scene.add(line);
    this.tracers.push({ line, material, ttl: TRACER_TTL });
  }

  spawnExplosion(pos: Vec3): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), sphereMat);
    sphere.scale.setScalar(0.5);
    group.add(sphere);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff1a8,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.35;
    group.add(ring);

    this.scene.add(group);
    this.explosions.push({ group, sphere, ring, sphereMat, ringMat, ttl: EXPLOSION_TTL });
  }

  private spawnSmokePuff(pos: Vec3, burned: boolean): void {
    if (this.smoke.length >= MAX_SMOKE_PUFFS) return;
    const material = new THREE.MeshBasicMaterial({
      color: burned ? 0x111827 : 0x374151,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, material);
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 0.9,
      pos.y + 0.9 + Math.random() * 0.3,
      pos.z + (Math.random() - 0.5) * 0.9,
    );
    mesh.scale.setScalar(0.7 + Math.random() * 0.4);
    this.scene.add(mesh);
    this.smoke.push({
      mesh,
      material,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5),
      ttl: SMOKE_TTL,
      maxTtl: SMOKE_TTL,
    });
  }

  spawnDust(pos: Vec3): void {
    for (let i = 0; i < 5; i++) {
      if (this.smoke.length >= MAX_SMOKE_PUFFS) return;
      const material = new THREE.MeshBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, material);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.8,
        pos.y + 0.2 + Math.random() * 0.4,
        pos.z + (Math.random() - 0.5) * 0.8,
      );
      mesh.scale.setScalar(0.5 + Math.random() * 0.4);
      this.scene.add(mesh);
      this.smoke.push({
        mesh,
        material,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2.2,
          0.8 + Math.random() * 0.8,
          (Math.random() - 0.5) * 2.2,
        ),
        ttl: 0.7,
        maxTtl: 0.7,
      });
    }
  }

  update(snapshot: WorldSnapshot, dt: number): void {
    if (this.checkpointGroup && this.checkpointGroup.visible) {
      this.checkpointTime += dt;
      if (this.checkpointDiamond) {
        this.checkpointDiamond.rotation.y += dt * 2.2;
        this.checkpointDiamond.position.y = 2.2 + Math.sin(this.checkpointTime * 3) * 0.25;
      }
      if (this.checkpointRing) {
        const pulse = 1 + Math.sin(this.checkpointTime * 4) * 0.08;
        this.checkpointRing.scale.setScalar(pulse);
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const fx = this.tracers[i];
      fx.ttl -= dt;
      fx.material.opacity = Math.max(0, fx.ttl / TRACER_TTL) * 0.95;
      if (fx.ttl <= 0) {
        this.scene.remove(fx.line);
        fx.line.geometry.dispose();
        fx.material.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const fx = this.explosions[i];
      fx.ttl -= dt;
      const progress = Math.min(1, Math.max(0, 1 - fx.ttl / EXPLOSION_TTL));
      fx.sphere.scale.setScalar(0.5 + progress * 4.2);
      fx.sphereMat.opacity = Math.max(0, 1 - progress) * 0.9;
      fx.ring.scale.setScalar(1 + progress * 7);
      fx.ringMat.opacity = Math.max(0, 1 - progress) * 0.75;
      if (fx.ttl <= 0) {
        this.scene.remove(fx.group);
        fx.sphere.geometry.dispose();
        fx.sphereMat.dispose();
        fx.ring.geometry.dispose();
        fx.ringMat.dispose();
        this.explosions.splice(i, 1);
      }
    }

    const activeIds = new Set<string>();
    for (const v of snapshot.vehicles) {
      activeIds.add(v.id);
      const maxHp = VEHICLE_ARCHETYPES[v.archetype].maxHp;
      const ratio = maxHp > 0 ? v.hp / maxHp : 1;
      if (ratio >= 0.35) {
        this.smokeTimers.delete(v.id);
        continue;
      }
      const timer = (this.smokeTimers.get(v.id) ?? 0) + dt;
      if (timer >= 0.09) {
        this.spawnSmokePuff(v.pos, Boolean(v.burned));
        this.smokeTimers.set(v.id, timer - 0.09);
      } else {
        this.smokeTimers.set(v.id, timer);
      }
    }
    for (const id of Array.from(this.smokeTimers.keys())) {
      if (!activeIds.has(id)) this.smokeTimers.delete(id);
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const puff = this.smoke[i];
      puff.ttl -= dt;
      puff.mesh.position.addScaledVector(puff.vel, dt);
      const age = 1 - puff.ttl / puff.maxTtl;
      puff.mesh.scale.setScalar(0.7 + age * 2.2);
      puff.material.opacity = Math.max(0, (puff.ttl / puff.maxTtl) * 0.55);
      if (puff.ttl <= 0) {
        this.scene.remove(puff.mesh);
        puff.material.dispose();
        this.smoke.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const fx of this.tracers) {
      this.scene.remove(fx.line);
      fx.line.geometry.dispose();
      fx.material.dispose();
    }
    for (const fx of this.explosions) {
      this.scene.remove(fx.group);
      fx.sphere.geometry.dispose();
      fx.sphereMat.dispose();
      fx.ring.geometry.dispose();
      fx.ringMat.dispose();
    }
    for (const puff of this.smoke) {
      this.scene.remove(puff.mesh);
      puff.material.dispose();
    }
    if (this.checkpointGroup) {
      this.scene.remove(this.checkpointGroup);
      this.checkpointGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      this.checkpointGroup = null;
      this.checkpointRing = null;
      this.checkpointDiamond = null;
    }
    this.tracers = [];
    this.explosions = [];
    this.smoke = [];
    this.smokeTimers.clear();
    this.smokeGeo.dispose();
  }
}
