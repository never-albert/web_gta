import {
  BLOCK_SIZE,
  CELL_STRIDE,
  GRID_BLOCKS,
  ROAD_WIDTH,
  WORLD_HALF_EXTENT,
} from '../sim/constants';
import type { VehicleArchetypeId } from '../sim/types';
import { createPrng } from './prng';

export type DistrictType = 'downtown' | 'suburbs' | 'industrial' | 'park' | 'stunt' | 'commercial' | 'beach';
export type BuildingStyle = 'skyscraper' | 'commercial' | 'house' | 'warehouse' | 'container' | 'pavilion';

export interface BuildingDef {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  accentColor: number;
  style: BuildingStyle;
  hasRoofAc: boolean;
  hasHelipad?: boolean;
  signText?: string;
}

export interface RampDef {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  angleRad: number;
  yaw: number;
}

export interface ParkDef {
  id: string;
  x: number;
  z: number;
  size: number;
  hasPond: boolean;
  trees: Array<{ x: number; z: number; scale: number; kind: 'palm' | 'pine' | 'oak' }>;
}

export interface BeachZoneDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  pierZ: number;
  palms: Array<{ x: number; z: number; scale: number; yaw: number }>;
  umbrellas: Array<{ x: number; z: number; color: number }>;
  lifeguardTowers: Array<{ x: number; z: number }>;
}

export interface BlockMeta {
  row: number;
  col: number;
  x: number;
  z: number;
  district: DistrictType;
}

export interface StreetPropDef {
  kind: 'lamp' | 'traffic_light' | 'palm' | 'crane';
  x: number;
  z: number;
  yaw: number;
}

export interface RoadNode {
  index: number;
  x: number;
  z: number;
  neighbors: number[];
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface VehicleSpawnPoint extends SpawnPoint {
  archetype: VehicleArchetypeId;
}

export interface StoreDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface JewelryCaseDef {
  id: string;
  x: number;
  z: number;
}

export interface JewelryStoreDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  cases: JewelryCaseDef[];
}

export interface GarageDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface CityData {
  seed: number;
  blocks: BlockMeta[];
  buildings: BuildingDef[];
  parks: ParkDef[];
  beach: BeachZoneDef;
  ramps: RampDef[];
  props: StreetPropDef[];
  roadNodes: RoadNode[];
  playerSpawns: SpawnPoint[];
  vehicleSpawns: VehicleSpawnPoint[];
  stores?: StoreDef[];
  jewelryStores?: JewelryStoreDef[];
  garages?: GarageDef[];
}

const DOWNTOWN_COLORS = [0x94a3b8, 0xcbd5e1, 0x7dd3fc, 0xe2e8f0, 0xa5b4fc, 0xfde68a];
const COMMERCIAL_COLORS = [0xfecdd3, 0xfef08a, 0xbae6fd, 0xfed7aa, 0xa7f3d0, 0xf5d0fe];
const HOUSE_COLORS = [0xfef3c7, 0xfde2e4, 0xd8f3dc, 0xe0f2fe, 0xffe4c4, 0xf3e8ff];
const HOUSE_ROOF_COLORS = [0xb45309, 0x991b1b, 0x7c2d12, 0x475569];
const CONTAINER_COLORS = [0xdc2626, 0x2563eb, 0x16a34a, 0xea580c, 0xca8a04];
const UMBRELLA_COLORS = [0xef4444, 0x3b82f6, 0xfacc15, 0xec4899, 0x10b981];
const SHOP_SIGNS = ['SUNSET CAFE', 'VICE AUTO', 'PIZZA PALACE', 'PALM MOTEL', 'SURF SHOP', 'TACO STAND'];

function getDistrict(row: number, col: number): DistrictType {
  // East coast (col === 3): sunny beach & boardwalk
  if (col === 3) return 'beach';
  // North-West: suburban houses
  if (col === 0 && (row === 0 || row === 1)) return 'suburbs';
  // South-West: industrial docks & containers
  if (col === 0 && (row === 2 || row === 3)) return 'industrial';
  // North-Center: tall downtown skyscrapers
  if ((col === 1 || col === 2) && (row === 0 || row === 1)) return 'downtown';
  // Center-South: Central Park + Stunt Plaza
  if (row === 2 && col === 1) return 'park';
  if (row === 2 && col === 2) return 'stunt';
  // South boulevard: colorful commercial strip
  return 'commercial';
}

export function generateCity(seed: number): CityData {
  const rand = createPrng(seed);

  // 5x5 road intersections
  const roadCount = GRID_BLOCKS + 1;
  const roadNodes: RoadNode[] = [];
  for (let row = 0; row < roadCount; row++) {
    for (let col = 0; col < roadCount; col++) {
      const index = row * roadCount + col;
      const x = -WORLD_HALF_EXTENT + ROAD_WIDTH / 2 + col * CELL_STRIDE;
      const z = -WORLD_HALF_EXTENT + ROAD_WIDTH / 2 + row * CELL_STRIDE;
      const neighbors: number[] = [];
      if (col > 0) neighbors.push(index - 1);
      if (col < roadCount - 1) neighbors.push(index + 1);
      if (row > 0) neighbors.push(index - roadCount);
      if (row < roadCount - 1) neighbors.push(index + roadCount);
      roadNodes.push({ index, x, z, neighbors });
    }
  }

  const blocks: BlockMeta[] = [];
  const buildings: BuildingDef[] = [];
  const parks: ParkDef[] = [];
  const ramps: RampDef[] = [];
  const props: StreetPropDef[] = [];
  const stores: StoreDef[] = [];
  const jewelryStores: JewelryStoreDef[] = [];
  const garages: GarageDef[] = [];

  const beachPalms: BeachZoneDef['palms'] = [];
  const beachUmbrellas: BeachZoneDef['umbrellas'] = [];
  const lifeguardTowers: BeachZoneDef['lifeguardTowers'] = [];

  const beachColCenterX = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + 3 * CELL_STRIDE;
  let helipadPlaced = false;

  for (let row = 0; row < GRID_BLOCKS; row++) {
    for (let col = 0; col < GRID_BLOCKS; col++) {
      const blockIdx = row * GRID_BLOCKS + col;
      const centerX = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + col * CELL_STRIDE;
      const centerZ = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + row * CELL_STRIDE;
      const district = getDistrict(row, col);
      blocks.push({ row, col, x: centerX, z: centerZ, district });

      if (district === 'beach') {
        // West side of beach block: boardwalk palms & small beach pavilions
        for (let i = -1; i <= 1; i++) {
          beachPalms.push({
            x: centerX - BLOCK_SIZE / 2 + 3.5,
            z: centerZ + i * 14 + (rand() - 0.5) * 2,
            scale: 0.95 + rand() * 0.35,
            yaw: rand() * Math.PI * 2,
          });
        }
        // Beach umbrellas scattered on the sand
        for (let u = 0; u < 5; u++) {
          beachUmbrellas.push({
            x: centerX - 4 + rand() * 18,
            z: centerZ + (rand() - 0.5) * (BLOCK_SIZE - 8),
            color: UMBRELLA_COLORS[Math.floor(rand() * UMBRELLA_COLORS.length)],
          });
        }
        if (row === 0 || row === 3) {
          lifeguardTowers.push({ x: centerX + 12, z: centerZ });
        }
        if (row === 1) {
          // Small beachside 24/7 surf pavilion
          buildings.push({
            id: `b_beach_${blockIdx}`,
            x: centerX - 13,
            z: centerZ,
            width: 10,
            depth: 14,
            height: 10,
            color: 0xfef08a,
            accentColor: 0x16a34a,
            style: 'pavilion',
            hasRoofAc: false,
            signText: '24/7 MART',
          });
          stores.push({
            id: `store_beach_${blockIdx}`,
            name: '24/7 Beach Mart',
            x: centerX - 13,
            z: centerZ + 9.5,
            yaw: 0,
          });
        }
        if (row === 2) {
          // Beach stunt ramp jumping along the sand
          ramps.push({
            id: `ramp_beach_${blockIdx}`,
            x: centerX + 2,
            z: centerZ,
            width: 6,
            length: 12,
            angleRad: (18 * Math.PI) / 180,
            yaw: 0,
          });
        }
      } else if (district === 'park') {
        const trees: ParkDef['trees'] = [];
        for (let t = 0; t < 12; t++) {
          const angle = (t / 12) * Math.PI * 2 + rand() * 0.3;
          const dist = 11 + rand() * 8;
          trees.push({
            x: centerX + Math.cos(angle) * dist,
            z: centerZ + Math.sin(angle) * dist,
            scale: 0.85 + rand() * 0.5,
            kind: t % 3 === 0 ? 'palm' : 'oak',
          });
        }
        parks.push({
          id: `park_${blockIdx}`,
          x: centerX,
          z: centerZ,
          size: BLOCK_SIZE - 2,
          hasPond: true,
          trees,
        });
      } else if (district === 'stunt') {
        const angleRad = (18 * Math.PI) / 180;
        ramps.push(
          {
            id: `ramp_${blockIdx}_a`,
            x: centerX - 11,
            z: centerZ - 4,
            width: 6,
            length: 12,
            angleRad,
            yaw: 0,
          },
          {
            id: `ramp_${blockIdx}_b`,
            x: centerX + 11,
            z: centerZ + 4,
            width: 6,
            length: 12,
            angleRad,
            yaw: Math.PI,
          },
          {
            id: `ramp_${blockIdx}_c`,
            x: centerX,
            z: centerZ + 12,
            width: 6,
            length: 12,
            angleRad,
            yaw: Math.PI / 2,
          },
        );
      } else if (district === 'downtown') {
        const subLots = [
          { dx: -10.5, dz: -10.5 },
          { dx: 10.5, dz: -10.5 },
          { dx: -10.5, dz: 10.5 },
          { dx: 10.5, dz: 10.5 },
        ];
        const count = 3 + (rand() > 0.45 ? 1 : 0);
        for (let s = 0; s < count; s++) {
          const lot = subLots[s];
          const isJewelry = row === 1 && col === 1 && s === 2;
          const rolledWidth = 13 + rand() * 4.5;
          const rolledDepth = 13 + rand() * 4.5;
          const rolledHeight = 18 + rand() * 16; // 18..34m
          const rolledColor = DOWNTOWN_COLORS[Math.floor(rand() * DOWNTOWN_COLORS.length)];
          const width = isJewelry ? 15 : rolledWidth;
          const depth = isJewelry ? 13 : rolledDepth;
          const height = isJewelry ? 12 : rolledHeight;
          const isTallest = !isJewelry && !helipadPlaced && height > 28;
          if (isTallest) helipadPlaced = true;
          buildings.push({
            id: `b_${blockIdx}_${s}`,
            x: centerX + lot.dx,
            z: centerZ + lot.dz,
            width,
            depth,
            height,
            color: isJewelry ? 0x1e293b : rolledColor,
            accentColor: isJewelry ? 0xfacc15 : 0x0ea5e9,
            style: isJewelry ? 'commercial' : 'skyscraper',
            hasRoofAc: isJewelry ? false : !isTallest,
            hasHelipad: isTallest,
            signText: isJewelry ? 'VANGELICO' : undefined,
          });
          if (isJewelry) {
            jewelryStores.push({
              id: `jewelry_${blockIdx}`,
              name: 'Vangelico Jewelry',
              x: centerX - 10.5,
              z: centerZ + 19.5,
              yaw: 0,
              cases: [
                { id: `jewelry_case_${blockIdx}_0`, x: centerX - 13.5, z: centerZ + 18.4 },
                { id: `jewelry_case_${blockIdx}_1`, x: centerX - 10.5, z: centerZ + 18.4 },
                { id: `jewelry_case_${blockIdx}_2`, x: centerX - 7.5, z: centerZ + 18.4 },
              ],
            });
          }
        }
      } else if (district === 'commercial') {
        const subLots = [
          { dx: -10.5, dz: -10 },
          { dx: 10.5, dz: -10 },
          { dx: -10.5, dz: 10 },
          { dx: 10.5, dz: 10 },
        ];
        for (let s = 0; s < 3; s++) {
          const lot = subLots[s];
          const isStore = s === 2;
          buildings.push({
            id: `b_${blockIdx}_${s}`,
            x: centerX + lot.dx,
            z: centerZ + lot.dz,
            width: 13 + rand() * 4,
            depth: 12 + rand() * 4,
            height: 10 + rand() * 7,
            color: COMMERCIAL_COLORS[Math.floor(rand() * COMMERCIAL_COLORS.length)],
            accentColor: isStore ? 0x16a34a : 0xf43f5e,
            style: 'commercial',
            hasRoofAc: rand() > 0.35,
            signText: isStore ? '24/7 MART' : SHOP_SIGNS[Math.floor(rand() * SHOP_SIGNS.length)],
          });
        }
        stores.push({
          id: `store_${blockIdx}`,
          name: '24/7 Mart',
          x: centerX - 10.5,
          z: centerZ + 20.5,
          yaw: 0,
        });
        // Small palm pocket park on the 4th corner
        if (row === 3 && col === 2) {
          parks.push({
            id: `park_plaza_${blockIdx}`,
            x: centerX + 10.5,
            z: centerZ + 10,
            size: 16,
            hasPond: false,
            trees: [
              { x: centerX + 6, z: centerZ + 6, scale: 1.0, kind: 'palm' },
              { x: centerX + 15, z: centerZ + 14, scale: 1.1, kind: 'palm' },
              { x: centerX + 15, z: centerZ + 6, scale: 0.9, kind: 'oak' },
            ],
          });
        }
      } else if (district === 'suburbs') {
        const houseLots = [
          { dx: -11, dz: -11 },
          { dx: 11, dz: -11 },
          { dx: -11, dz: 11 },
          { dx: 11, dz: 11 },
        ];
        for (let s = 0; s < houseLots.length; s++) {
          const lot = houseLots[s];
          buildings.push({
            id: `b_${blockIdx}_${s}`,
            x: centerX + lot.dx,
            z: centerZ + lot.dz,
            width: 11 + rand() * 3,
            depth: 10 + rand() * 3,
            height: 10 + rand() * 2.5,
            color: HOUSE_COLORS[Math.floor(rand() * HOUSE_COLORS.length)],
            accentColor: HOUSE_ROOF_COLORS[Math.floor(rand() * HOUSE_ROOF_COLORS.length)],
            style: 'house',
            hasRoofAc: false,
          });
        }
      } else if (district === 'industrial') {
        // Large warehouse + shipping containers + port crane
        buildings.push({
          id: `b_wh_${blockIdx}`,
          x: centerX - 9,
          z: centerZ - 6,
          width: 18,
          depth: 24,
          height: 11 + rand() * 3,
          color: 0x94a3b8,
          accentColor: 0x475569,
          style: 'warehouse',
          hasRoofAc: true,
        });
        // 3 shipping containers
        for (let c = 0; c < 3; c++) {
          buildings.push({
            id: `b_cont_${blockIdx}_${c}`,
            x: centerX + 11,
            z: centerZ - 12 + c * 11,
            width: 9,
            depth: 3.5,
            height: 10,
            color: CONTAINER_COLORS[(blockIdx + c) % CONTAINER_COLORS.length],
            accentColor: 0x1e293b,
            style: 'container',
            hasRoofAc: false,
          });
        }
        if (row === 3) {
          props.push({
            kind: 'crane',
            x: centerX - 10,
            z: centerZ + 14,
            yaw: Math.PI / 4,
          });
        }
      }
    }
  }

  // Street lamps & traffic lights at road intersections
  for (let row = 0; row < roadCount; row++) {
    for (let col = 0; col < roadCount; col++) {
      const node = roadNodes[row * roadCount + col];
      const isInner = row > 0 && row < roadCount - 1 && col > 0 && col < roadCount - 1;
      if (isInner) {
        props.push(
          { kind: 'traffic_light', x: node.x + ROAD_WIDTH / 2 + 0.8, z: node.z + ROAD_WIDTH / 2 + 0.8, yaw: Math.PI },
          { kind: 'traffic_light', x: node.x - ROAD_WIDTH / 2 - 0.8, z: node.z - ROAD_WIDTH / 2 - 0.8, yaw: 0 },
        );
      }
      // Boulevard street lamps & avenue palms between intersections
      if (col < GRID_BLOCKS) {
        const midX = node.x + CELL_STRIDE / 2;
        if (row < GRID_BLOCKS) {
          props.push({ kind: 'lamp', x: midX - 10, z: node.z + ROAD_WIDTH / 2 + 0.7, yaw: 0 });
          props.push({ kind: 'lamp', x: midX + 10, z: node.z + ROAD_WIDTH / 2 + 0.7, yaw: 0 });
          if (col >= 1 && col <= 2) {
            props.push({ kind: 'palm', x: midX, z: node.z + ROAD_WIDTH / 2 + 1.2, yaw: rand() * Math.PI * 2 });
          }
        }
      }
    }
  }

  // 8 sidewalk player spawns around central intersections (avoiding beach water)
  const playerSpawns: SpawnPoint[] = [];
  const centralNodes = [6, 7, 8, 11, 12, 13, 16, 17];
  for (let i = 0; i < centralNodes.length; i++) {
    const node = roadNodes[centralNodes[i]];
    playerSpawns.push({
      x: node.x + (i % 2 === 0 ? 6.2 : -6.2),
      y: 1.0,
      z: node.z + (i % 4 < 2 ? 6.2 : -6.2),
      yaw: rand() * Math.PI * 2,
    });
  }

  // 10 parked vehicles along road curbs
  const archetypes: VehicleArchetypeId[] = [
    'sports',
    'sedan',
    'suv',
    'sedan',
    'sports',
    'suv',
    'sedan',
    'suv',
    'sports',
    'sedan',
  ];
  const vehicleSpawns: VehicleSpawnPoint[] = [];
  const vehicleNodes = [6, 7, 8, 11, 12, 13, 16, 17, 18, 22];
  for (let i = 0; i < 10; i++) {
    const node = roadNodes[vehicleNodes[i]];
    const horizontal = i % 2 === 0;
    vehicleSpawns.push({
      x: node.x + (horizontal ? 14 : 3.8),
      y: 0.9,
      z: node.z + (horizontal ? 3.8 : 14),
      yaw: horizontal ? Math.PI / 2 : 0,
      archetype: archetypes[i],
    });
  }

  const beach: BeachZoneDef = {
    x: beachColCenterX,
    z: 0,
    width: BLOCK_SIZE + ROAD_WIDTH,
    depth: WORLD_HALF_EXTENT * 2,
    pierZ: -WORLD_HALF_EXTENT + ROAD_WIDTH / 2 + 2 * CELL_STRIDE,
    palms: beachPalms,
    umbrellas: beachUmbrellas,
    lifeguardTowers,
  };

  garages.push(
    { id: 'garage_downtown', name: "Pay 'n' Spray", x: -58, z: 14, yaw: 0 },
    { id: 'garage_commercial', name: "Pay 'n' Spray", x: 39.5, z: 112.5, yaw: 0 },
    { id: 'garage_industrial', name: "Pay 'n' Spray", x: -87, z: 112.5, yaw: 0 },
  );

  return {
    seed,
    blocks,
    buildings,
    parks,
    beach,
    ramps,
    props,
    roadNodes,
    playerSpawns,
    vehicleSpawns,
    stores,
    jewelryStores,
    garages,
  };
}
