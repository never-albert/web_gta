import * as THREE from 'three';
import {
  BLOCK_SIZE,
  CELL_STRIDE,
  GRID_BLOCKS,
  ROAD_WIDTH,
  WORLD_HALF_EXTENT,
} from '../sim/constants';
import type { CityData } from '../world/cityGenerator';

function createWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#3b4f66';
  for (let y = 10; y < 120; y += 18) {
    for (let x = 8; x < 56; x += 16) {
      ctx.fillRect(x, y, 10, 10);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

export class CityScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(container: HTMLElement, city: CityData) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 140, 320);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(65, w / h, 0.2, 450);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildCityGeometry(city);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x5c5346, 0.75);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.5);
    sun.position.set(90, 140, 75);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 360;
    const d = WORLD_HALF_EXTENT + 20;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  private buildCityGeometry(city: CityData): void {
    const span = WORLD_HALF_EXTENT * 2;

    // Asphalt base
    const roadGeo = new THREE.PlaneGeometry(span, span);
    const roadMat = new THREE.MeshLambertMaterial({ color: 0x374151 });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);
    this.disposables.push(roadGeo, roadMat);

    // Sidewalk block bases
    const sidewalkGeo = new THREE.BoxGeometry(BLOCK_SIZE, 0.16, BLOCK_SIZE);
    const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
    this.disposables.push(sidewalkGeo, sidewalkMat);
    for (let row = 0; row < GRID_BLOCKS; row++) {
      for (let col = 0; col < GRID_BLOCKS; col++) {
        const cx = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + col * CELL_STRIDE;
        const cz = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + row * CELL_STRIDE;
        const pad = new THREE.Mesh(sidewalkGeo, sidewalkMat);
        pad.position.set(cx, 0.08, cz);
        pad.receiveShadow = true;
        this.scene.add(pad);
      }
    }

    // Dashed road centerlines
    const stripeGeo = new THREE.PlaneGeometry(0.35, 3.2);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    this.disposables.push(stripeGeo, stripeMat);
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      const roadPos = -WORLD_HALF_EXTENT + ROAD_WIDTH / 2 + i * CELL_STRIDE;
      for (let s = -WORLD_HALF_EXTENT + 4; s < WORLD_HALF_EXTENT - 4; s += 8) {
        const dashZ = new THREE.Mesh(stripeGeo, stripeMat);
        dashZ.rotation.x = -Math.PI / 2;
        dashZ.position.set(roadPos, 0.02, s);
        this.scene.add(dashZ);

        const dashX = new THREE.Mesh(stripeGeo, stripeMat);
        dashX.rotation.x = -Math.PI / 2;
        dashX.rotation.z = Math.PI / 2;
        dashX.position.set(s, 0.02, roadPos);
        this.scene.add(dashX);
      }
    }

    // Perimeter low walls
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
    const wallGeoNS = new THREE.BoxGeometry(span + 4, 2.5, 2);
    const wallGeoEW = new THREE.BoxGeometry(2, 2.5, span + 4);
    this.disposables.push(wallMat, wallGeoNS, wallGeoEW);
    for (const z of [-WORLD_HALF_EXTENT - 1, WORLD_HALF_EXTENT + 1]) {
      const w = new THREE.Mesh(wallGeoNS, wallMat);
      w.position.set(0, 1.25, z);
      this.scene.add(w);
    }
    for (const x of [-WORLD_HALF_EXTENT - 1, WORLD_HALF_EXTENT + 1]) {
      const w = new THREE.Mesh(wallGeoEW, wallMat);
      w.position.set(x, 1.25, 0);
      this.scene.add(w);
    }

    // Buildings
    const winTex = createWindowTexture();
    this.disposables.push(winTex);
    const acGeo = new THREE.BoxGeometry(2.2, 1.0, 2.2);
    const acMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    this.disposables.push(acGeo, acMat);

    for (const b of city.buildings) {
      const geo = new THREE.BoxGeometry(b.width, b.height, b.depth);
      const tex = winTex.clone();
      tex.repeat.set(Math.max(1, Math.round(b.width / 6)), Math.max(1, Math.round(b.height / 6)));
      tex.needsUpdate = true;
      const mat = new THREE.MeshLambertMaterial({
        color: b.color,
        map: tex,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(b.x, b.height / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.disposables.push(geo, mat, tex);

      if (b.hasRoofAc) {
        const ac = new THREE.Mesh(acGeo, acMat);
        ac.position.set(b.x, b.height + 0.5, b.z);
        ac.castShadow = true;
        this.scene.add(ac);
      }
    }

    // Parks & low-poly trees
    const grassMat = new THREE.MeshLambertMaterial({ color: 0x4ade80 });
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    const crownGeo = new THREE.ConeGeometry(2.2, 4.5, 7);
    const crownMat = new THREE.MeshLambertMaterial({ color: 0x15803d, flatShading: true });
    this.disposables.push(grassMat, trunkGeo, trunkMat, crownGeo, crownMat);

    for (const park of city.parks) {
      const pGeo = new THREE.BoxGeometry(park.size, 0.22, park.size);
      const pMesh = new THREE.Mesh(pGeo, grassMat);
      pMesh.position.set(park.x, 0.11, park.z);
      pMesh.receiveShadow = true;
      this.scene.add(pMesh);
      this.disposables.push(pGeo);

      for (const t of park.trees) {
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.set(t.x, 1.2 * t.scale, t.z);
        trunk.scale.setScalar(t.scale);
        trunk.castShadow = true;
        this.scene.add(trunk);

        const crown = new THREE.Mesh(crownGeo, crownMat);
        crown.position.set(t.x, 3.6 * t.scale, t.z);
        crown.scale.setScalar(t.scale);
        crown.castShadow = true;
        this.scene.add(crown);
      }
    }

    // Stunt ramps
    const rampMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b, flatShading: true });
    this.disposables.push(rampMat);
    for (const r of city.ramps) {
      const rGeo = new THREE.BoxGeometry(r.width, 0.5, r.length);
      const rMesh = new THREE.Mesh(rGeo, rampMat);
      const centerY = (Math.sin(r.angleRad) * r.length) / 2 - 0.15;
      rMesh.position.set(r.x, centerY, r.z);
      rMesh.rotation.order = 'YXZ';
      rMesh.rotation.y = r.yaw;
      rMesh.rotation.x = -r.angleRad;
      rMesh.castShadow = true;
      rMesh.receiveShadow = true;
      this.scene.add(rMesh);
      this.disposables.push(rGeo);
    }
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
