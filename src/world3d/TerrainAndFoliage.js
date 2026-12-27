import * as THREE from 'three';
import {
  MAP_SIZE,
  WORLD_BOUNDS,
  getTerrainHeight,
  getTerrainZone,
  GRID_CELL,
  gridToWorld
} from '../data/terrainMath.js';
import {
  seededRand,
  normalizeRoads,
  buildRoadsGroup,
  buildTerrainSurfaceMesh,
  buildDioramaFrameAndSkirt,
  buildVillageDecorations
} from './terrain/terrainDiorama.js';
import {
  CANAL_POINTS,
  canalCurve,
  buildCanalStructures,
  buildCanalEcology,
  buildWetlandAndOutcrops
} from './terrain/canalAndWater.js';
import {
  createOrganicCanopyGeometry,
  buildFoliageAndSeasonalLayers
} from './terrain/foliageInstanced.js';

export {
  WORLD_BOUNDS,
  getTerrainHeight,
  getTerrainZone,
  createOrganicCanopyGeometry,
  CANAL_POINTS,
  buildRoadsGroup
};

// 旧版 12 节点兼容兜底坐标表（新架构优先读取 tile.worldX / tile.worldZ 或 gridToWorld）
export const NODE_WORLD_POS = {};
for (const [k, x, z, r, rotY, e, labelY] of [
  ['A1', -11, -6, 5.5, 0.08, 1, 5.2], ['A2', -20, -2, 5.2, 0.15, 1, 5],
  ['A3', 17, 10, 5.8, -0.25, 1, 4.4], ['D2', 5, 14, 5.2, -0.1, 1, 4.5],
  ['B1', -18, 9, 5.8, 0, 0, 2.6], ['B2', -6, 6, 5.8, 0, 0, 2.6],
  ['B3', -2, 16, 4.6, 0.05, 0, 2.4], ['C1', -28, 10, 5.8, 0.06, 0, 2.8],
  ['C2', 9, 2, 5.2, -0.45, 0, 3.2], ['C3', 22, -6, 6.2, -0.12, 0, 2.6],
  ['D1', -2, -19, 7.2, 0, 0, 5.8], ['D3', 22, 21, 5.8, -0.35, 0, 4.6]
]) {
  NODE_WORLD_POS[k] = { x, z, r, rotY, enterable: !!e, labelY };
}

export function getEntityWorldPos(tile) {
  if (!tile) return { x: 0, z: 0, rotY: 0, r: 5.2, enterable: false, labelY: 3.4 };
  let x = 0, z = 0, rotY = tile.rotY || 0, r = tile.r || 5.2;
  if (typeof tile.worldX === 'number' && typeof tile.worldZ === 'number') {
    x = tile.worldX;
    z = tile.worldZ;
  } else if (typeof tile.gx === 'number' && typeof tile.gz === 'number') {
    const p = gridToWorld(tile.gx, tile.gz, tile.w || 3, tile.d || 3, tile.rotStep || 0);
    x = p.x;
    z = p.z;
    rotY = typeof tile.rotY === 'number' ? tile.rotY : p.rotY || 0;
    r = tile.r || p.r || 5.2;
  } else if (NODE_WORLD_POS[tile.id]) {
    return { ...NODE_WORLD_POS[tile.id] };
  }
  return { x, z, rotY, r, enterable: !!tile.enterable, labelY: tile.labelY || 3.4 };
}

export function buildWorldTerrainAndFoliage(mats, canalOpen, placedTiles = [], roads = []) {
  const root = new THREE.Group();
  root.name = 'WorldTerrainRoot';
  const mapW = MAP_SIZE?.width || 300;
  const mapD = MAP_SIZE?.depth || 228;
  const halfW = mapW * 0.5, halfD = mapD * 0.5;
  const entityBoxes = [], villageAnchors = [];
  for (const t of placedTiles || []) {
    if (!t) continue;
    const p = getEntityWorldPos(t), bw = t.w || 4, bd = t.d || 4, odd = (t.rotStep || 0) & 1;
    const fw = typeof t.fw === 'number' ? t.fw : (odd ? bd : bw);
    const fd = typeof t.fd === 'number' ? t.fd : (odd ? bw : bd);
    entityBoxes.push([p.x, p.z, fw * GRID_CELL * 0.5 + 1.9, fd * GRID_CELL * 0.5 + 1.9]);
    if (t.kind !== 'field' && t.kind !== 'canal' && t.fog !== 'shrouded') villageAnchors.push([p.x, p.z]);
  }
  const roadPoints = normalizeRoads(roads);
  const isAreaClear = (tx, tz, pad = 0) => {
    for (const [bx, bz, hw, hd] of entityBoxes) {
      if (Math.abs(tx - bx) < hw + pad && Math.abs(tz - bz) < hd + pad) return false;
    }
    for (const rp of roadPoints) {
      if (Math.hypot(tx - rp.x, tz - rp.z) < 1.9 + pad) return false;
    }
    return true;
  };

  root.add(
    buildTerrainSurfaceMesh(mats, mapW, mapD, 96, 72, villageAnchors),
    buildDioramaFrameAndSkirt(mats, mapW, mapD, 96, 72)
  );
  const { canalWater, canalSections, isNearCanalLandmark } = buildCanalStructures(root, mats, canalOpen);
  buildVillageDecorations(root, mats, isAreaClear);

  const dummy = new THREE.Object3D();
  const rng = seededRand(202607);
  const canalDucks = buildCanalEcology(root, mats, canalOpen, canalSections, isNearCanalLandmark, isAreaClear, rng, dummy);
  const rocks = buildWetlandAndOutcrops(root, mats, halfW, halfD, isAreaClear, rng, dummy);
  const { foliageGroup, blossomGroup, snowCapGroup } = buildFoliageAndSeasonalLayers(
    root, mats, halfW, halfD, isAreaClear, rng, dummy, rocks
  );
  return { root, canalWater, foliageGroup, blossomGroup, snowCapGroup, canalDucks, canalCurve };
}
