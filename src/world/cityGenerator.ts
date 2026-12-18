import {
  BLOCK_SIZE,
  CELL_STRIDE,
  GRID_BLOCKS,
  ROAD_WIDTH,
  WORLD_HALF_EXTENT,
} from '../sim/constants';
import type { VehicleArchetypeId } from '../sim/types';
import { createPrng } from './prng';

export interface BuildingDef {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  hasRoofAc: boolean;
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
  trees: Array<{ x: number; z: number; scale: number }>;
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

export interface CityData {
  seed: number;
  buildings: BuildingDef[];
  parks: ParkDef[];
  ramps: RampDef[];
  roadNodes: RoadNode[];
  playerSpawns: SpawnPoint[];
  vehicleSpawns: VehicleSpawnPoint[];
}

const BUILDING_PALETTE = [
  0xd9c7b2,
  0xc99c84,
  0xb8c4cc,
  0xe3d4b4,
  0xa9b7a8,
  0xcbb89d,
];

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

  // Assign block roles: 2 parks, 2 stunt plazas, 12 building blocks
  const blockIndices = Array.from({ length: GRID_BLOCKS * GRID_BLOCKS }, (_, i) => i);
  for (let i = blockIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [blockIndices[i], blockIndices[j]] = [blockIndices[j], blockIndices[i]];
  }
  const parkSet = new Set(blockIndices.slice(0, 2));
  const plazaSet = new Set(blockIndices.slice(2, 4));

  const buildings: BuildingDef[] = [];
  const parks: ParkDef[] = [];
  const ramps: RampDef[] = [];

  for (let row = 0; row < GRID_BLOCKS; row++) {
    for (let col = 0; col < GRID_BLOCKS; col++) {
      const blockIdx = row * GRID_BLOCKS + col;
      const centerX = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + col * CELL_STRIDE;
      const centerZ = -WORLD_HALF_EXTENT + ROAD_WIDTH + BLOCK_SIZE / 2 + row * CELL_STRIDE;

      if (parkSet.has(blockIdx)) {
        const trees: Array<{ x: number; z: number; scale: number }> = [];
        for (let t = 0; t < 8; t++) {
          trees.push({
            x: centerX + (rand() - 0.5) * (BLOCK_SIZE - 8),
            z: centerZ + (rand() - 0.5) * (BLOCK_SIZE - 8),
            scale: 0.8 + rand() * 0.6,
          });
        }
        parks.push({
          id: `park_${blockIdx}`,
          x: centerX,
          z: centerZ,
          size: BLOCK_SIZE - 4,
          trees,
        });
      } else if (plazaSet.has(blockIdx)) {
        const angleRad = (18 * Math.PI) / 180;
        ramps.push(
          {
            id: `ramp_${blockIdx}_a`,
            x: centerX - 10,
            z: centerZ,
            width: 6,
            length: 12,
            angleRad,
            yaw: 0,
          },
          {
            id: `ramp_${blockIdx}_b`,
            x: centerX + 10,
            z: centerZ,
            width: 6,
            length: 12,
            angleRad,
            yaw: Math.PI,
          },
        );
      } else {
        // 2x2 sub-lots inside the block, 2-4 buildings
        const subOffsets = [
          { dx: -10, dz: -10 },
          { dx: 10, dz: -10 },
          { dx: -10, dz: 10 },
          { dx: 10, dz: 10 },
        ];
        const count = 2 + Math.floor(rand() * 3); // 2..4
        for (let s = 0; s < count; s++) {
          const lot = subOffsets[s];
          const width = 12 + rand() * 5;
          const depth = 12 + rand() * 5;
          const height = 10 + rand() * 24;
          buildings.push({
            id: `b_${blockIdx}_${s}`,
            x: centerX + lot.dx,
            z: centerZ + lot.dz,
            width,
            depth,
            height,
            color: BUILDING_PALETTE[Math.floor(rand() * BUILDING_PALETTE.length)],
            hasRoofAc: rand() > 0.4,
          });
        }
      }
    }
  }

  // 8 sidewalk player spawns around central intersections
  const playerSpawns: SpawnPoint[] = [];
  const centralNodes = [6, 7, 8, 11, 12, 13, 16, 17];
  for (let i = 0; i < centralNodes.length; i++) {
    const node = roadNodes[centralNodes[i]];
    playerSpawns.push({
      x: node.x + (i % 2 === 0 ? 6.2 : -6.2),
      y: 1.0,
      z: node.z + (i % 4 < 2 ? 6.2 : -6.2),
      yaw: (rand() * Math.PI * 2),
    });
  }

  // 10 parked vehicles along road curbs
  const archetypes: VehicleArchetypeId[] = [
    'sedan',
    'sports',
    'suv',
    'sedan',
    'sedan',
    'sports',
    'suv',
    'sedan',
    'suv',
    'sedan',
  ];
  const vehicleSpawns: VehicleSpawnPoint[] = [];
  for (let i = 0; i < 10; i++) {
    const node = roadNodes[(i * 2 + 1) % roadNodes.length];
    const horizontal = i % 2 === 0;
    vehicleSpawns.push({
      x: node.x + (horizontal ? 14 : 3.8),
      y: 0.9,
      z: node.z + (horizontal ? 3.8 : 14),
      yaw: horizontal ? Math.PI / 2 : 0,
      archetype: archetypes[i],
    });
  }

  return {
    seed,
    buildings,
    parks,
    ramps,
    roadNodes,
    playerSpawns,
    vehicleSpawns,
  };
}
