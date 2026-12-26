import * as THREE from 'three';
import {
  BLOCK_SIZE,
  CELL_STRIDE,
  GRID_BLOCKS,
  ROAD_WIDTH,
  WORLD_HALF_EXTENT,
} from '../sim/constants';
import type { BuildingDef, CityData } from '../world/cityGenerator';
import { collectWorldProps } from '../world/props';
import type { GarageState, JewelryStoreState, StoreState } from '../sim/types';

interface PropMeshEntry {
  root: THREE.Group;
  knocked: boolean;
  fallProgress: number;
  fallAxis: THREE.Vector3;
}

interface StoreMarkerEntry {
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  sprite: THREE.Sprite;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  spriteMat: THREE.SpriteMaterial;
}

interface JewelryMarkerEntry extends StoreMarkerEntry {}

interface JewelryCaseEntry {
  glass: THREE.Mesh;
  gem: THREE.Mesh;
}

interface GarageMarkerEntry extends StoreMarkerEntry {}

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1d4ed8');
  grad.addColorStop(0.32, '#38bdf8');
  grad.addColorStop(0.55, '#bae6fd');
  grad.addColorStop(0.68, '#fef3c7');
  grad.addColorStop(1.0, '#60a5fa');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2f3542';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 128;
    const y = (i * 137) % 128;
    const shade = 40 + ((i * 29) % 24);
    ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSidewalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 62, 62);
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(32, 64);
  ctx.moveTo(0, 32);
  ctx.lineTo(64, 32);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlassFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 6; y < 128; y += 16) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 11);
    grad.addColorStop(0, '#7dd3fc');
    grad.addColorStop(0.5, '#38bdf8');
    grad.addColorStop(1, '#1e3a5f');
    ctx.fillStyle = grad;
    for (let x = 4; x < 124; x += 20) {
      ctx.fillRect(x, y, 16, 11);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlasterWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 12; y < 120; y += 32) {
    for (let x = 10; x < 118; x += 28) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, 18, 20);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(x + 2, y + 2, 14, 15);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - 1, y + 19, 20, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContainerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 0, 3, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillRect(0, 60, 64, 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRampTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 128, 256);
  // Red/white hazard stripes along edges
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#ef4444' : '#f8fafc';
    ctx.fillRect(0, y, 14, 32);
    ctx.fillRect(114, y, 14, 32);
  }
  // Yellow chevron arrows pointing up the ramp
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  for (let y = 48; y < 230; y += 64) {
    ctx.beginPath();
    ctx.moveTo(34, y + 22);
    ctx.lineTo(64, y);
    ctx.lineTo(94, y + 22);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(text: string, bgHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `#${bgHex.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStoreSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 112, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 62px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('24/7', 128, 52);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('MART', 128, 98);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createJewelrySignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 112, 18);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 38px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VANGELICO', 128, 50);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('JEWELERS', 128, 94);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGarageSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 112, 18);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("PAY 'N'", 128, 46);
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('SPRAY', 128, 92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHelipadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H', 64, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private ferrisWheel: THREE.Group | null = null;
  private cloudsGroup = new THREE.Group();
  private skyMat: THREE.MeshBasicMaterial | null = null;
  private sunDisc: THREE.Mesh | null = null;
  private sunDiscMat: THREE.MeshBasicMaterial | null = null;
  private moonDisc: THREE.Mesh | null = null;
  private cloudMat: THREE.MeshLambertMaterial | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private lampGlowMat: THREE.MeshBasicMaterial | null = null;
  private skyscraperMats: THREE.MeshStandardMaterial[] = [];
  private lastTimeOfDay = -1;
  private propMeshes = new Map<string, PropMeshEntry>();
  private propsSynced = false;
  private storeMarkers = new Map<string, StoreMarkerEntry>();
  private storeMarkerTime = 0;
  private jewelryMarkers = new Map<string, JewelryMarkerEntry>();
  private jewelryCases = new Map<string, JewelryCaseEntry>();
  private jewelryMarkerTime = 0;
  private garageMarkers = new Map<string, GarageMarkerEntry>();
  private garageMarkerTime = 0;

  constructor(container: HTMLElement, city: CityData) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.Fog(0xbae6fd, 170, 420);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(65, w / h, 0.2, 650);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.setupSkyAndLights();
    this.buildRoadsAndGround(city);
    this.buildBeachAndOcean(city);
    this.buildBuildings(city);
    this.buildParks(city);
    this.buildRamps(city);
    this.buildWorldProps(city);
    this.buildStores(city);
    this.buildJewelry(city);
    this.buildGarages(city);
  }

  private buildStores(city: CityData): void {
    const stores = city.stores ?? [];
    if (stores.length === 0) return;
    const ringGeo = new THREE.RingGeometry(1.5, 1.9, 28);
    const beamGeo = new THREE.CylinderGeometry(0.9, 0.9, 5, 12, 1, true);
    const signTex = createStoreSignTexture();
    this.disposables.push(ringGeo, beamGeo, signTex);

    for (const store of stores) {
      const group = new THREE.Group();
      group.position.set(store.x, 0, store.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.16;

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.6;

      const spriteMat = new THREE.SpriteMaterial({
        map: signTex,
        transparent: true,
        depthWrite: false,
        color: 0x22c55e,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(3.4, 1.7, 1);
      sprite.position.y = 3.9;

      group.add(ring, beam, sprite);
      this.scene.add(group);
      this.disposables.push(ringMat, beamMat, spriteMat);
      this.storeMarkers.set(store.id, { ring, beam, sprite, ringMat, beamMat, spriteMat });
    }
  }

  updateStores(stores: readonly StoreState[], dt: number): void {
    this.storeMarkerTime += dt;
    for (const state of stores) {
      const marker = this.storeMarkers.get(state.id);
      if (!marker) continue;
      let color = 0x22c55e;
      let beamOpacity = 0.16;
      if (state.robberyPlayerId !== null) {
        color = 0xfacc15;
        beamOpacity = 0.26;
      } else if (state.cooldown > 0) {
        color = 0x64748b;
        beamOpacity = 0.05;
      }
      marker.ringMat.color.setHex(color);
      marker.beamMat.color.setHex(color);
      marker.beamMat.opacity = beamOpacity;
      marker.spriteMat.color.setHex(color);
      const pulse = 1 + Math.sin(this.storeMarkerTime * 4) * 0.08;
      marker.ring.scale.setScalar(pulse);
      marker.sprite.position.y = 3.9 + Math.sin(this.storeMarkerTime * 2.2) * 0.12;
    }
  }

  private buildJewelry(city: CityData): void {
    const stores = city.jewelryStores ?? [];
    if (stores.length === 0) return;
    const ringGeo = new THREE.RingGeometry(1.7, 2.15, 28);
    const beamGeo = new THREE.CylinderGeometry(0.95, 0.95, 5, 12, 1, true);
    const signTex = createJewelrySignTexture();
    const pedestalGeo = new THREE.BoxGeometry(0.95, 0.9, 0.95);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.3,
    });
    const glassGeo = new THREE.BoxGeometry(0.78, 0.7, 0.78);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfdbfe,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
      metalness: 0.2,
    });
    const gemGeo = new THREE.OctahedronGeometry(0.22);
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x78350f,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.6,
    });
    this.disposables.push(
      ringGeo,
      beamGeo,
      signTex,
      pedestalGeo,
      pedestalMat,
      glassGeo,
      glassMat,
      gemGeo,
      gemMat,
    );

    for (const store of stores) {
      const group = new THREE.Group();
      group.position.set(store.x, 0, store.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.16;

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.6;

      const spriteMat = new THREE.SpriteMaterial({
        map: signTex,
        transparent: true,
        depthWrite: false,
        color: 0xfacc15,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(4.2, 2.1, 1);
      sprite.position.y = 4.1;

      group.add(ring, beam, sprite);
      this.scene.add(group);
      this.disposables.push(ringMat, beamMat, spriteMat);
      this.jewelryMarkers.set(store.id, { ring, beam, sprite, ringMat, beamMat, spriteMat });

      for (const c of store.cases) {
        const caseGroup = new THREE.Group();
        caseGroup.position.set(c.x, 0, c.z);
        const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
        pedestal.position.y = 0.45;
        pedestal.castShadow = true;
        pedestal.receiveShadow = true;
        const glass = new THREE.Mesh(glassGeo, glassMat);
        glass.position.y = 1.15;
        const gem = new THREE.Mesh(gemGeo, gemMat);
        gem.position.y = 1.15;
        caseGroup.add(pedestal, glass, gem);
        this.scene.add(caseGroup);
        this.jewelryCases.set(c.id, { glass, gem });
      }
    }
  }

  updateJewelry(stores: readonly JewelryStoreState[], dt: number): void {
    this.jewelryMarkerTime += dt;
    for (const state of stores) {
      const marker = this.jewelryMarkers.get(state.id);
      if (marker) {
        let color = 0xfacc15;
        let beamOpacity = 0.18;
        if (state.cooldown > 0) {
          color = 0x64748b;
          beamOpacity = 0.05;
        } else if (state.activePlayerId !== null) {
          color = 0xfb923c;
          beamOpacity = 0.28;
        }
        marker.ringMat.color.setHex(color);
        marker.beamMat.color.setHex(color);
        marker.beamMat.opacity = beamOpacity;
        marker.spriteMat.color.setHex(color);
        const pulse = 1 + Math.sin(this.jewelryMarkerTime * 4) * 0.08;
        marker.ring.scale.setScalar(pulse);
        marker.sprite.position.y = 4.1 + Math.sin(this.jewelryMarkerTime * 2.2) * 0.12;
      }
      for (const c of state.cases) {
        const entry = this.jewelryCases.get(c.id);
        if (!entry) continue;
        entry.glass.visible = !c.smashed;
        entry.gem.visible = !c.smashed;
      }
    }
  }

  private buildGarages(city: CityData): void {
    const garages = city.garages ?? [];
    if (garages.length === 0) return;
    const ringGeo = new THREE.RingGeometry(1.8, 2.25, 28);
    const beamGeo = new THREE.CylinderGeometry(0.95, 0.95, 4.5, 12, 1, true);
    const signTex = createGarageSignTexture();
    this.disposables.push(ringGeo, beamGeo, signTex);

    for (const garage of garages) {
      const group = new THREE.Group();
      group.position.set(garage.x, 0, garage.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.16;

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.4;

      const spriteMat = new THREE.SpriteMaterial({
        map: signTex,
        transparent: true,
        depthWrite: false,
        color: 0x38bdf8,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(4.2, 2.1, 1);
      sprite.position.y = 4.0;

      group.add(ring, beam, sprite);
      this.scene.add(group);
      this.disposables.push(ringMat, beamMat, spriteMat);
      this.garageMarkers.set(garage.id, { ring, beam, sprite, ringMat, beamMat, spriteMat });
    }
  }

  updateGarages(garages: readonly GarageState[], dt: number): void {
    this.garageMarkerTime += dt;
    for (const state of garages) {
      const marker = this.garageMarkers.get(state.id);
      if (!marker) continue;
      const color = state.cooldown > 0 ? 0x64748b : 0x38bdf8;
      const beamOpacity = state.cooldown > 0 ? 0.05 : 0.16;
      marker.ringMat.color.setHex(color);
      marker.beamMat.color.setHex(color);
      marker.beamMat.opacity = beamOpacity;
      marker.spriteMat.color.setHex(color);
      const pulse = 1 + Math.sin(this.garageMarkerTime * 4) * 0.08;
      marker.ring.scale.setScalar(pulse);
      marker.sprite.position.y = 4.0 + Math.sin(this.garageMarkerTime * 2.2) * 0.12;
    }
  }

  private setupSkyAndLights(): void {
    // Gradient sky dome
    const skyTex = createSkyTexture();
    const skyGeo = new THREE.SphereGeometry(480, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);
    this.disposables.push(skyTex, skyGeo, skyMat);
    this.skyMat = skyMat;

    // Bright sun disc in sky
    const sunDiscGeo = new THREE.SphereGeometry(14, 16, 16);
    const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false });
    const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    sunDisc.position.set(190, 220, 140);
    this.scene.add(sunDisc);
    this.disposables.push(sunDiscGeo, sunDiscMat);
    this.sunDisc = sunDisc;
    this.sunDiscMat = sunDiscMat;

    // Moon disc for night hours
    const moonDiscGeo = new THREE.SphereGeometry(9, 14, 14);
    const moonDiscMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, fog: false });
    const moonDisc = new THREE.Mesh(moonDiscGeo, moonDiscMat);
    moonDisc.position.set(-190, 220, -140);
    moonDisc.visible = false;
    this.scene.add(moonDisc);
    this.disposables.push(moonDiscGeo, moonDiscMat);
    this.moonDisc = moonDisc;

    // Fluffy low-poly clouds
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, fog: false });
    const puffGeo = new THREE.DodecahedronGeometry(8, 0);
    this.disposables.push(cloudMat, puffGeo);
    this.cloudMat = cloudMat;
    const cloudCoords: Array<[number, number, number, number]> = [
      [-140, 105, -120, 1.3],
      [40, 118, -160, 1.5],
      [180, 110, -40, 1.2],
      [-90, 112, 130, 1.4],
      [110, 122, 150, 1.1],
      [-200, 100, 10, 1.3],
    ];
    for (const [cx, cy, cz, sc] of cloudCoords) {
      const c = new THREE.Group();
      for (const [ox, oy, oz, s] of [
        [0, 0, 0, 1.1],
        [9, -1, 2, 0.85],
        [-9, -1.5, -1, 0.8],
        [3, 3, -2, 0.75],
      ]) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox, oy, oz);
        puff.scale.set(s * 1.3, s * 0.7, s);
        c.add(puff);
      }
      c.position.set(cx, cy, cz);
      c.scale.setScalar(sc);
      this.cloudsGroup.add(c);
    }
    this.scene.add(this.cloudsGroup);

    // Warm California lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x8d7b68, 0.85);
    this.scene.add(hemi);
    this.hemi = hemi;

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.75);
    sun.position.set(110, 155, 85);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 420;
    const d = WORLD_HALF_EXTENT + 35;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.sun = sun;
  }

  setTimeOfDay(t: number): void {
    const wrapped = ((t % 1) + 1) % 1;
    if (Math.abs(wrapped - this.lastTimeOfDay) < 0.0004) return;
    this.lastTimeOfDay = wrapped;

    const angle = wrapped * Math.PI * 2;
    const sunHeight = Math.sin(angle);
    const daylight = Math.max(0, Math.min(1, sunHeight * 1.6 + 0.25));
    const night = 1 - daylight;
    const horizon = Math.max(0, 1 - Math.abs(sunHeight) * 3.2);
    const sunset = sunHeight > -0.3 ? horizon : 0;

    const blend = (day: number, nightColor: number, sunsetColor: number): THREE.Color => {
      const c = new THREE.Color(day);
      c.lerp(new THREE.Color(nightColor), 1 - daylight);
      c.lerp(new THREE.Color(sunsetColor), sunset * 0.55);
      return c;
    };

    if (this.skyMat) this.skyMat.color.copy(blend(0xffffff, 0x2a3a6e, 0xffb37a));
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(blend(0x7dd3fc, 0x111a33, 0xf59e0b));
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(blend(0xbae6fd, 0x16213e, 0xf59e0b));
    }
    if (this.sun) {
      this.sun.color.copy(blend(0xfff1d6, 0x93c5fd, 0xff8c42));
      this.sun.intensity = 0.35 + daylight * 1.4;
      this.sun.position.set(Math.cos(angle) * 120, 25 + Math.max(0, sunHeight) * 140, 85);
    }
    if (this.hemi) {
      this.hemi.color.copy(blend(0xe0f2fe, 0x334155, 0xfbbf24));
      this.hemi.groundColor.copy(blend(0x8d7b68, 0x1e293b, 0x7c2d12));
      this.hemi.intensity = 0.45 + daylight * 0.4;
    }
    if (this.cloudMat) this.cloudMat.color.copy(blend(0xffffff, 0x334155, 0xfca5a5));
    if (this.lampGlowMat) {
      const glow = Math.min(1, night * 1.4 + sunset * 0.4);
      this.lampGlowMat.color.copy(new THREE.Color(0x94a3b8).lerp(new THREE.Color(0xfef08a), glow));
    }
    for (const mat of this.skyscraperMats) {
      mat.emissive.setHex(0xffd27a);
      mat.emissiveIntensity = night * 0.55 + sunset * 0.15;
    }
    if (this.sunDisc && this.sunDiscMat) {
      this.sunDisc.position.set(Math.cos(angle) * 280, Math.sin(angle) * 250, 140);
      this.sunDisc.visible = sunHeight > -0.15;
      this.sunDiscMat.color.copy(
        new THREE.Color(0xfef9c3).lerp(new THREE.Color(0xff7a2f), sunset * 0.8),
      );
    }
    if (this.moonDisc) {
      this.moonDisc.position.set(-Math.cos(angle) * 280, -Math.sin(angle) * 250, -140);
      this.moonDisc.visible = sunHeight < 0.15;
    }
    this.renderer.toneMappingExposure = 0.95 + daylight * 0.15;
  }

  private buildRoadsAndGround(city: CityData): void {
    const span = WORLD_HALF_EXTENT * 2;
    const asphaltTex = createAsphaltTexture();
    const roadGeo = new THREE.PlaneGeometry(span, span);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.05,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);
    this.disposables.push(asphaltTex, roadGeo, roadMat);

    // District-styled block pads with raised curbs
    const sidewalkTex = createSidewalkTexture();
    const sidewalkMat = new THREE.MeshLambertMaterial({ map: sidewalkTex });
    const grassPadMat = new THREE.MeshLambertMaterial({ color: 0x65a30d });
    const concreteMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const stuntMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const padGeo = new THREE.BoxGeometry(BLOCK_SIZE, 0.22, BLOCK_SIZE);
    this.disposables.push(sidewalkTex, sidewalkMat, grassPadMat, concreteMat, stuntMat, padGeo);

    for (const blk of city.blocks) {
      if (blk.district === 'beach') continue; // Beach sand replaces standard sidewalk
      let mat = sidewalkMat;
      if (blk.district === 'suburbs') mat = grassPadMat;
      else if (blk.district === 'industrial') mat = concreteMat;
      else if (blk.district === 'stunt') mat = stuntMat;

      const pad = new THREE.Mesh(padGeo, mat);
      pad.position.set(blk.x, 0.11, blk.z);
      pad.receiveShadow = true;
      this.scene.add(pad);

      // Sidewalk rim around suburban grass
      if (blk.district === 'suburbs') {
        const rimGeo = new THREE.BoxGeometry(BLOCK_SIZE + 0.4, 0.18, BLOCK_SIZE + 0.4);
        const rim = new THREE.Mesh(rimGeo, sidewalkMat);
        rim.position.set(blk.x, 0.08, blk.z);
        rim.receiveShadow = true;
        this.scene.add(rim);
        this.disposables.push(rimGeo);
      }
    }

    // Road markings: double yellow centerlines + crosswalk zebras at intersections
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const dashGeo = new THREE.PlaneGeometry(0.24, 3.0);
    const zebraGeo = new THREE.PlaneGeometry(0.75, 2.8);
    this.disposables.push(yellowMat, whiteMat, dashGeo, zebraGeo);

    const roadCount = GRID_BLOCKS + 1;
    for (let i = 0; i < roadCount; i++) {
      const roadPos = -WORLD_HALF_EXTENT + ROAD_WIDTH / 2 + i * CELL_STRIDE;
      for (let seg = 0; seg < GRID_BLOCKS; seg++) {
        const start = -WORLD_HALF_EXTENT + ROAD_WIDTH + seg * CELL_STRIDE + 3;
        const end = start + BLOCK_SIZE - 6;
        for (let s = start; s < end; s += 6.5) {
          // Vertical street dashes
          const dz = new THREE.Mesh(dashGeo, yellowMat);
          dz.rotation.x = -Math.PI / 2;
          dz.position.set(roadPos, 0.025, s);
          this.scene.add(dz);

          // Horizontal street dashes (skip eastmost beach water area)
          if (seg < GRID_BLOCKS - 1) {
            const dx = new THREE.Mesh(dashGeo, yellowMat);
            dx.rotation.x = -Math.PI / 2;
            dx.rotation.z = Math.PI / 2;
            dx.position.set(s, 0.025, roadPos);
            this.scene.add(dx);
          }
        }
      }
    }

    // Crosswalks around interior intersections
    for (const node of city.roadNodes) {
      if (node.x > WORLD_HALF_EXTENT - ROAD_WIDTH) continue;
      for (let stripe = -4; stripe <= 4; stripe += 2) {
        for (const side of [-1, 1]) {
          const zNorthSouth = new THREE.Mesh(zebraGeo, whiteMat);
          zNorthSouth.rotation.x = -Math.PI / 2;
          zNorthSouth.position.set(node.x + stripe, 0.03, node.z + side * (ROAD_WIDTH / 2 + 1.4));
          this.scene.add(zNorthSouth);

          const zEastWest = new THREE.Mesh(zebraGeo, whiteMat);
          zEastWest.rotation.x = -Math.PI / 2;
          zEastWest.rotation.z = Math.PI / 2;
          zEastWest.position.set(node.x + side * (ROAD_WIDTH / 2 + 1.4), 0.03, node.z + stripe);
          this.scene.add(zEastWest);
        }
      }
    }

    // Low concrete sea-wall / perimeter barriers (west, north, south; east has beach railing)
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const wallGeoNS = new THREE.BoxGeometry(span + 4, 1.6, 1.8);
    const wallGeoW = new THREE.BoxGeometry(1.8, 1.6, span + 4);
    this.disposables.push(wallMat, wallGeoNS, wallGeoW);
    for (const z of [-WORLD_HALF_EXTENT - 0.9, WORLD_HALF_EXTENT + 0.9]) {
      const w = new THREE.Mesh(wallGeoNS, wallMat);
      w.position.set(0, 0.8, z);
      this.scene.add(w);
    }
    const westWall = new THREE.Mesh(wallGeoW, wallMat);
    westWall.position.set(-WORLD_HALF_EXTENT - 0.9, 0.8, 0);
    this.scene.add(westWall);
  }

  private buildBeachAndOcean(city: CityData): void {
    const b = city.beach;

    // Golden beach sand
    const sandGeo = new THREE.BoxGeometry(b.width + 6, 0.18, b.depth);
    const sandMat = new THREE.MeshLambertMaterial({ color: 0xfde08d });
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.position.set(b.x + 2, 0.09, b.z);
    sand.receiveShadow = true;
    this.scene.add(sand);
    this.disposables.push(sandGeo, sandMat);

    // Wooden boardwalk promenade along western edge of the beach
    const boardGeo = new THREE.BoxGeometry(5.5, 0.28, b.depth - 8);
    const boardMat = new THREE.MeshLambertMaterial({ color: 0xb47b44 });
    const boardwalk = new THREE.Mesh(boardGeo, boardMat);
    boardwalk.position.set(b.x - b.width / 2 + 4.5, 0.14, 0);
    boardwalk.receiveShadow = true;
    this.scene.add(boardwalk);
    this.disposables.push(boardGeo, boardMat);

    // White surf foam strip
    const foamGeo = new THREE.PlaneGeometry(5.5, b.depth + 260);
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 });
    const foam = new THREE.Mesh(foamGeo, foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(WORLD_HALF_EXTENT + 2, 0.05, 0);
    this.scene.add(foam);
    this.disposables.push(foamGeo, foamMat);

    // Vast turquoise ocean extending to the eastern horizon
    const oceanGeo = new THREE.PlaneGeometry(340, b.depth + 460);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.22,
      metalness: 0.15,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(WORLD_HALF_EXTENT + 170, -0.05, 0);
    ocean.receiveShadow = true;
    this.scene.add(ocean);
    this.disposables.push(oceanGeo, oceanMat);

    // Iconic Del Perro / Santa Maria wooden pier extending into the ocean + Ferris wheel
    const pierDeckGeo = new THREE.BoxGeometry(68, 0.6, 12);
    const pierDeck = new THREE.Mesh(pierDeckGeo, boardMat);
    pierDeck.position.set(WORLD_HALF_EXTENT + 26, 2.1, b.pierZ);
    pierDeck.castShadow = true;
    pierDeck.receiveShadow = true;
    this.scene.add(pierDeck);
    this.disposables.push(pierDeckGeo);

    // Ferris Wheel at the end of the pier
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(WORLD_HALF_EXTENT + 52, 16, b.pierZ);
    const rimGeo = new THREE.TorusGeometry(11, 0.45, 8, 24);
    const rimMat = new THREE.MeshLambertMaterial({ color: 0xf43f5e });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(rim);
    const spokeGeo = new THREE.BoxGeometry(22, 0.25, 0.25);
    const spokeMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(spokeGeo, spokeMat);
      spoke.rotation.z = (i * Math.PI) / 6;
      wheelGroup.add(spoke);
    }
    const cabGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
    const cabColors = [0xfacc15, 0x38bdf8, 0x4ade80, 0xfb7185];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cab = new THREE.Mesh(cabGeo, new THREE.MeshLambertMaterial({ color: cabColors[i % 4] }));
      cab.position.set(Math.cos(a) * 11, Math.sin(a) * 11, 0);
      wheelGroup.add(cab);
    }
    this.scene.add(wheelGroup);
    this.ferrisWheel = wheelGroup;
    this.disposables.push(rimGeo, rimMat, spokeGeo, spokeMat, cabGeo);

    // Ferris wheel A-frame legs
    const legGeo = new THREE.BoxGeometry(0.6, 15, 0.6);
    for (const lz of [-2.4, 2.4]) {
      const leg = new THREE.Mesh(legGeo, spokeMat);
      leg.position.set(WORLD_HALF_EXTENT + 52, 9.2, b.pierZ + lz);
      this.scene.add(leg);
    }
    this.disposables.push(legGeo);

  }

  private buildBuildings(city: CityData): void {
    const glassTex = createGlassFacadeTexture();
    const plasterTex = createPlasterWindowTexture();
    const containerTex = createContainerTexture();
    const helipadTex = createHelipadTexture();
    this.disposables.push(glassTex, plasterTex, containerTex, helipadTex);

    const acGeo = new THREE.BoxGeometry(2.2, 1.0, 2.2);
    const acMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const lobbyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.3 });
    this.disposables.push(acGeo, acMat, lobbyMat);

    for (const b of city.buildings) {
      if (b.style === 'skyscraper') {
        this.buildSkyscraper(b, glassTex, helipadTex, lobbyMat, acGeo, acMat);
      } else if (b.style === 'house') {
        this.buildHouse(b, plasterTex);
      } else if (b.style === 'warehouse') {
        this.buildWarehouse(b, containerTex);
      } else if (b.style === 'container') {
        this.buildContainerStack(b, containerTex);
      } else {
        this.buildCommercial(b, plasterTex, acGeo, acMat);
      }
    }
  }

  private buildSkyscraper(
    b: BuildingDef,
    glassTex: THREE.CanvasTexture,
    helipadTex: THREE.CanvasTexture,
    lobbyMat: THREE.Material,
    acGeo: THREE.BufferGeometry,
    acMat: THREE.Material,
  ): void {
    const mainH = b.height * 0.82;
    const topH = b.height - mainH;

    // Ground floor dark glass lobby
    const lobbyGeo = new THREE.BoxGeometry(b.width + 0.3, 3.2, b.depth + 0.3);
    const lobby = new THREE.Mesh(lobbyGeo, lobbyMat);
    lobby.position.set(b.x, 1.6, b.z);
    lobby.castShadow = true;
    lobby.receiveShadow = true;
    this.scene.add(lobby);
    this.disposables.push(lobbyGeo);

    // Main glass tower
    const tex = glassTex.clone();
    tex.repeat.set(Math.max(1, Math.round(b.width / 6)), Math.max(2, Math.round(mainH / 7)));
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({
      color: b.color,
      map: tex,
      roughness: 0.25,
      metalness: 0.35,
    });
    this.skyscraperMats.push(mat);
    const bodyGeo = new THREE.BoxGeometry(b.width, mainH, b.depth);
    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.set(b.x, mainH / 2, b.z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    this.disposables.push(tex, mat, bodyGeo);

    // Stepped upper crown
    const crownGeo = new THREE.BoxGeometry(b.width * 0.78, topH, b.depth * 0.78);
    const crown = new THREE.Mesh(crownGeo, mat);
    crown.position.set(b.x, mainH + topH / 2, b.z);
    crown.castShadow = true;
    this.scene.add(crown);
    this.disposables.push(crownGeo);

    if (b.hasHelipad) {
      const padGeo = new THREE.PlaneGeometry(b.width * 0.65, b.depth * 0.65);
      const padMat = new THREE.MeshBasicMaterial({ map: helipadTex });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(b.x, b.height + 0.05, b.z);
      this.scene.add(pad);
      this.disposables.push(padGeo, padMat);
    } else if (b.hasRoofAc) {
      const ac = new THREE.Mesh(acGeo, acMat);
      ac.position.set(b.x + 1.5, b.height + 0.5, b.z - 1);
      this.scene.add(ac);
      // Radio spire
      const spireGeo = new THREE.CylinderGeometry(0.08, 0.2, 5.5, 6);
      const spire = new THREE.Mesh(spireGeo, acMat);
      spire.position.set(b.x - 1.5, b.height + 2.75, b.z + 1);
      this.scene.add(spire);
      this.disposables.push(spireGeo);
    }
  }

  private buildCommercial(
    b: BuildingDef,
    plasterTex: THREE.CanvasTexture,
    acGeo: THREE.BufferGeometry,
    acMat: THREE.Material,
  ): void {
    const tex = plasterTex.clone();
    tex.repeat.set(Math.max(1, Math.round(b.width / 5)), Math.max(1, Math.round(b.height / 5)));
    tex.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({ color: b.color, map: tex });
    const geo = new THREE.BoxGeometry(b.width, b.height, b.depth);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.height / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.disposables.push(tex, mat, geo);

    // Colorful awning around ground floor
    const awningGeo = new THREE.BoxGeometry(b.width + 1.2, 0.55, b.depth + 1.2);
    const awningMat = new THREE.MeshLambertMaterial({ color: b.accentColor });
    const awning = new THREE.Mesh(awningGeo, awningMat);
    awning.position.set(b.x, 3.2, b.z);
    awning.castShadow = true;
    this.scene.add(awning);
    this.disposables.push(awningGeo, awningMat);

    // Roof cornice parapet
    const trimGeo = new THREE.BoxGeometry(b.width + 0.5, 0.6, b.depth + 0.5);
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.set(b.x, b.height + 0.15, b.z);
    this.scene.add(trim);
    this.disposables.push(trimGeo, trimMat);

    // Storefront sign on front & back
    if (b.signText) {
      const signTex = createSignTexture(b.signText, b.accentColor);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });
      const signGeo = new THREE.BoxGeometry(Math.min(8, b.width * 0.7), 1.6, 0.25);
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(b.x, 4.3, b.z + b.depth / 2 + 0.25);
      this.scene.add(sign);
      this.disposables.push(signTex, signMat, signGeo);
    }

    if (b.hasRoofAc) {
      const ac = new THREE.Mesh(acGeo, acMat);
      ac.position.set(b.x, b.height + 0.6, b.z);
      this.scene.add(ac);
    }
  }

  private buildHouse(b: BuildingDef, plasterTex: THREE.CanvasTexture): void {
    const wallH = b.height * 0.7;
    const roofH = b.height - wallH;

    const tex = plasterTex.clone();
    tex.repeat.set(2, 1);
    tex.needsUpdate = true;
    const wallMat = new THREE.MeshLambertMaterial({ color: b.color, map: tex });
    const wallGeo = new THREE.BoxGeometry(b.width, wallH, b.depth);
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.set(b.x, wallH / 2, b.z);
    walls.castShadow = true;
    walls.receiveShadow = true;
    this.scene.add(walls);
    this.disposables.push(tex, wallMat, wallGeo);

    // Pyramid / hipped tile roof
    const roofGeo = new THREE.ConeGeometry(Math.max(b.width, b.depth) * 0.78, roofH + 1.2, 4);
    const roofMat = new THREE.MeshLambertMaterial({ color: b.accentColor, flatShading: true });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(b.x, wallH + (roofH + 1.2) / 2 - 0.2, b.z);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    this.scene.add(roof);
    this.disposables.push(roofGeo, roofMat);

    // Front door
    const doorGeo = new THREE.BoxGeometry(1.5, 2.6, 0.2);
    const doorMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(b.x, 1.3, b.z + b.depth / 2 + 0.08);
    this.scene.add(door);
    this.disposables.push(doorGeo, doorMat);
  }

  private buildWarehouse(b: BuildingDef, containerTex: THREE.CanvasTexture): void {
    const tex = containerTex.clone();
    tex.repeat.set(4, 2);
    tex.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({ color: b.color, map: tex });
    const geo = new THREE.BoxGeometry(b.width, b.height * 0.78, b.depth);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, (b.height * 0.78) / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.disposables.push(tex, mat, geo);

    // Barrel-vault industrial roof
    const roofGeo = new THREE.CylinderGeometry(b.width / 2, b.width / 2, b.depth, 10, 1, false, 0, Math.PI);
    roofGeo.rotateZ(Math.PI / 2);
    roofGeo.rotateY(Math.PI / 2);
    const roofMat = new THREE.MeshLambertMaterial({ color: b.accentColor, flatShading: true });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(b.x, b.height * 0.78, b.z);
    roof.scale.set(1, 0.35, 1);
    roof.castShadow = true;
    this.scene.add(roof);
    this.disposables.push(roofGeo, roofMat);

    // Large roller shutter door
    const gateGeo = new THREE.BoxGeometry(6, 5.5, 0.25);
    const gateMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const gate = new THREE.Mesh(gateGeo, gateMat);
    gate.position.set(b.x + b.width / 2 + 0.1, 2.75, b.z);
    gate.rotation.y = Math.PI / 2;
    this.scene.add(gate);
    this.disposables.push(gateGeo, gateMat);
  }

  private buildContainerStack(b: BuildingDef, containerTex: THREE.CanvasTexture): void {
    const stackCount = 3;
    const unitH = b.height / stackCount;
    const palette = [b.color, 0x2563eb, 0xea580c, 0x16a34a];
    for (let i = 0; i < stackCount; i++) {
      const mat = new THREE.MeshLambertMaterial({
        color: palette[i % palette.length],
        map: containerTex,
      });
      const geo = new THREE.BoxGeometry(b.width, unitH - 0.12, b.depth);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(b.x, i * unitH + unitH / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.disposables.push(mat, geo);
    }
  }

  private buildParks(city: CityData): void {
    const grassMat = new THREE.MeshLambertMaterial({ color: 0x22c55e });
    const pathMat = new THREE.MeshLambertMaterial({ color: 0xd6d3d1 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.2 });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    this.disposables.push(grassMat, pathMat, waterMat, stoneMat);

    for (const park of city.parks) {
      const pGeo = new THREE.BoxGeometry(park.size, 0.26, park.size);
      const pMesh = new THREE.Mesh(pGeo, grassMat);
      pMesh.position.set(park.x, 0.13, park.z);
      pMesh.receiveShadow = true;
      this.scene.add(pMesh);
      this.disposables.push(pGeo);

      if (park.hasPond) {
        // Cross stone footpaths
        const pathX = new THREE.Mesh(new THREE.BoxGeometry(park.size, 0.29, 3.2), pathMat);
        pathX.position.set(park.x, 0.15, park.z);
        const pathZ = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.29, park.size), pathMat);
        pathZ.position.set(park.x, 0.15, park.z);
        this.scene.add(pathX, pathZ);

        // Central fountain pond
        const rimGeo = new THREE.CylinderGeometry(7.2, 7.6, 0.5, 18);
        const rim = new THREE.Mesh(rimGeo, stoneMat);
        rim.position.set(park.x, 0.35, park.z);
        const pondGeo = new THREE.CylinderGeometry(6.4, 6.4, 0.54, 18);
        const pond = new THREE.Mesh(pondGeo, waterMat);
        pond.position.set(park.x, 0.36, park.z);
        const spireGeo = new THREE.CylinderGeometry(0.6, 1.3, 2.4, 10);
        const spire = new THREE.Mesh(spireGeo, stoneMat);
        spire.position.set(park.x, 1.5, park.z);
        this.scene.add(rim, pond, spire);
        this.disposables.push(rimGeo, pondGeo, spireGeo);
      }
    }
  }

  private buildRamps(city: CityData): void {
    const rampTex = createRampTexture();
    const rampMat = new THREE.MeshLambertMaterial({ map: rampTex });
    this.disposables.push(rampTex, rampMat);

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

  private buildWorldProps(city: CityData): void {
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.lampGlowMat = lampGlowMat;
    const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const craneMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 6.2, 6);
    const armGeo = new THREE.BoxGeometry(0.16, 0.16, 1.8);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.16, 0.65);
    const signalBoxGeo = new THREE.BoxGeometry(0.45, 1.2, 0.35);
    const dotGeo = new THREE.BoxGeometry(0.22, 0.22, 0.4);

    const palmTrunkGeos: THREE.CylinderGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      palmTrunkGeos.push(new THREE.CylinderGeometry(0.28 - i * 0.04, 0.34 - i * 0.04, 1.8, 6));
    }
    const palmFrondGeo = new THREE.BoxGeometry(0.65, 0.12, 3.1);
    const palmTrunkMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b, flatShading: true });
    const palmLeafMat = new THREE.MeshLambertMaterial({ color: 0x16a34a, flatShading: true });

    const umbrellaPoleGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.4, 5);
    const umbrellaPoleMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const umbrellaCanopyGeo = new THREE.ConeGeometry(1.7, 0.7, 7);
    const umbrellaCanopyMats = new Map<number, THREE.MeshLambertMaterial>();

    const towerMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8 });
    const towerRoofMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
    const towerStiltGeo = new THREE.BoxGeometry(0.25, 2.6, 0.25);
    const towerCabinGeo = new THREE.BoxGeometry(2.8, 2.2, 2.8);
    const towerRoofGeo = new THREE.ConeGeometry(2.3, 1.0, 4);
    const towerStiltMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });

    const oakTrunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 2.6, 6);
    const oakTrunkMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    const oakCrownGeo = new THREE.DodecahedronGeometry(2.3, 0);
    const oakCrownMat = new THREE.MeshLambertMaterial({ color: 0x15803d, flatShading: true });

    const craneMastGeo = new THREE.BoxGeometry(1.8, 28, 1.8);
    const craneJibGeo = new THREE.BoxGeometry(24, 1.4, 1.4);
    const craneCounterGeo = new THREE.BoxGeometry(3.2, 2.2, 2.2);

    const pilingGeo = new THREE.CylinderGeometry(0.35, 0.35, 3.2, 6);
    const pilingMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });

    this.disposables.push(
      metalMat,
      lampGlowMat,
      redMat,
      greenMat,
      craneMat,
      poleGeo,
      armGeo,
      bulbGeo,
      signalBoxGeo,
      dotGeo,
      palmFrondGeo,
      palmTrunkMat,
      palmLeafMat,
      umbrellaPoleGeo,
      umbrellaPoleMat,
      umbrellaCanopyGeo,
      towerMat,
      towerRoofMat,
      towerStiltGeo,
      towerCabinGeo,
      towerRoofGeo,
      towerStiltMat,
      oakTrunkGeo,
      oakTrunkMat,
      oakCrownGeo,
      oakCrownMat,
      craneMastGeo,
      craneJibGeo,
      craneCounterGeo,
      pilingGeo,
      pilingMat,
      ...palmTrunkGeos,
    );

    const addPalm = (inner: THREE.Group): void => {
      let curY = 0;
      let curX = 0;
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(palmTrunkGeos[i], palmTrunkMat);
        seg.position.set(curX, curY + 0.9, 0);
        seg.rotation.z = -0.07 * (i + 1);
        seg.castShadow = true;
        inner.add(seg);
        curY += 1.72;
        curX += 0.18 * (i + 1);
      }
      for (let f = 0; f < 6; f++) {
        const a = (f / 6) * Math.PI * 2;
        const frondPivot = new THREE.Group();
        frondPivot.position.set(curX, curY + 0.1, 0);
        frondPivot.rotation.y = a;
        const frond = new THREE.Mesh(palmFrondGeo, palmLeafMat);
        frond.position.set(0, -0.15, 1.45);
        frond.rotation.x = 0.28;
        frond.castShadow = true;
        frondPivot.add(frond);
        inner.add(frondPivot);
      }
    };

    for (const prop of collectWorldProps(city)) {
      if (prop.kind === 'fountain') continue;
      const root = new THREE.Group();
      root.position.set(prop.x, 0, prop.z);
      const inner = new THREE.Group();
      root.add(inner);

      if (prop.kind === 'lamp') {
        const pole = new THREE.Mesh(poleGeo, metalMat);
        pole.position.y = 3.1;
        const arm = new THREE.Mesh(armGeo, metalMat);
        arm.position.set(0, 6.1, -0.8);
        const bulb = new THREE.Mesh(bulbGeo, lampGlowMat);
        bulb.position.set(0, 6.0, -1.5);
        inner.add(pole, arm, bulb);
      } else if (prop.kind === 'traffic_light') {
        inner.rotation.y = prop.yaw;
        const pole = new THREE.Mesh(poleGeo, metalMat);
        pole.position.y = 3.1;
        const box = new THREE.Mesh(signalBoxGeo, metalMat);
        box.position.set(0, 5.4, 0.4);
        const rDot = new THREE.Mesh(dotGeo, redMat);
        rDot.position.set(0, 5.7, 0.42);
        const gDot = new THREE.Mesh(dotGeo, greenMat);
        gDot.position.set(0, 5.1, 0.42);
        inner.add(pole, box, rDot, gDot);
      } else if (prop.kind === 'palm') {
        inner.rotation.y = prop.yaw;
        inner.scale.setScalar(prop.scale);
        inner.position.y = 0.15;
        addPalm(inner);
      } else if (prop.kind === 'umbrella') {
        const pole = new THREE.Mesh(umbrellaPoleGeo, umbrellaPoleMat);
        pole.position.y = 1.2;
        const color = prop.color ?? 0xef4444;
        let canopyMat = umbrellaCanopyMats.get(color);
        if (!canopyMat) {
          canopyMat = new THREE.MeshLambertMaterial({ color, flatShading: true });
          umbrellaCanopyMats.set(color, canopyMat);
          this.disposables.push(canopyMat);
        }
        const canopy = new THREE.Mesh(umbrellaCanopyGeo, canopyMat);
        canopy.position.y = 2.45;
        canopy.castShadow = true;
        inner.add(pole, canopy);
      } else if (prop.kind === 'lifeguard_tower') {
        for (const sx of [-1.1, 1.1]) {
          for (const sz of [-1.1, 1.1]) {
            const stilt = new THREE.Mesh(towerStiltGeo, towerStiltMat);
            stilt.position.set(sx, 1.3, sz);
            inner.add(stilt);
          }
        }
        const cabin = new THREE.Mesh(towerCabinGeo, towerMat);
        cabin.position.y = 3.6;
        cabin.castShadow = true;
        const roof = new THREE.Mesh(towerRoofGeo, towerRoofMat);
        roof.position.y = 5.2;
        roof.rotation.y = Math.PI / 4;
        inner.add(cabin, roof);
      } else if (prop.kind === 'oak') {
        inner.scale.setScalar(prop.scale);
        const trunk = new THREE.Mesh(oakTrunkGeo, oakTrunkMat);
        trunk.position.y = 1.3;
        trunk.castShadow = true;
        const crown = new THREE.Mesh(oakCrownGeo, oakCrownMat);
        crown.position.y = 3.4;
        crown.castShadow = true;
        inner.add(trunk, crown);
      } else if (prop.kind === 'crane') {
        inner.rotation.y = prop.yaw;
        const mast = new THREE.Mesh(craneMastGeo, craneMat);
        mast.position.y = 14;
        mast.castShadow = true;
        const jib = new THREE.Mesh(craneJibGeo, craneMat);
        jib.position.set(6, 27.5, 0);
        jib.castShadow = true;
        const counter = new THREE.Mesh(craneCounterGeo, metalMat);
        counter.position.set(-5.5, 27.5, 0);
        inner.add(mast, jib, counter);
      } else if (prop.kind === 'piling') {
        const pile = new THREE.Mesh(pilingGeo, pilingMat);
        pile.position.y = 0.8;
        inner.add(pile);
      }

      this.scene.add(root);
      this.propMeshes.set(prop.id, {
        root,
        knocked: false,
        fallProgress: 0,
        fallAxis: new THREE.Vector3(1, 0, 0),
      });
    }
  }

  updateProps(knockedIds: readonly string[], dt: number): void {
    const instant = !this.propsSynced;
    this.propsSynced = true;
    if (knockedIds.length > 0) {
      const set = new Set(knockedIds);
      for (const [id, entry] of this.propMeshes) {
        if (entry.knocked || !set.has(id)) continue;
        entry.knocked = true;
        let hash = 0x811c9dc5;
        for (let i = 0; i < id.length; i++) {
          hash ^= id.charCodeAt(i);
          hash = Math.imul(hash, 0x01000193);
        }
        const angle = (((hash >>> 0) % 1000) / 1000) * Math.PI * 2;
        entry.fallAxis.set(Math.sin(angle), 0, -Math.cos(angle)).normalize();
        if (instant) {
          entry.fallProgress = 1;
          entry.root.quaternion.setFromAxisAngle(entry.fallAxis, Math.PI / 2 - 0.12);
          entry.root.position.y = 0.2;
        }
      }
    }
    for (const entry of this.propMeshes.values()) {
      if (!entry.knocked || entry.fallProgress >= 1) continue;
      entry.fallProgress = Math.min(1, entry.fallProgress + Math.max(0, dt) * 3.2);
      const eased = 1 - Math.pow(1 - entry.fallProgress, 3);
      const angle = eased * (Math.PI / 2 - 0.12);
      entry.root.quaternion.setFromAxisAngle(entry.fallAxis, angle);
      entry.root.position.y = 0.2 * eased;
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
    if (this.ferrisWheel) {
      this.ferrisWheel.rotation.z += 0.004;
    }
    this.cloudsGroup.rotation.y += 0.00015;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.propMeshes.clear();
    this.storeMarkers.clear();
    this.jewelryMarkers.clear();
    this.jewelryCases.clear();
    this.garageMarkers.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
