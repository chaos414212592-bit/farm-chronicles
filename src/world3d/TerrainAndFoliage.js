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
export const NODE_WORLD_POS = {
  // A 区：青禾村核心村落（中央偏北微高台地）
  A1: { x: -11, z: -6,  r: 5.5, rotY: 0.08,  enterable: true,  labelY: 5.2 },
  A2: { x: -20, z: -2,  r: 5.2, rotY: 0.15,  enterable: true,  labelY: 5.0 },
  A3: { x:  17, z: 10,  r: 5.8, rotY: -0.25, enterable: true,  labelY: 4.4 },
  D2: { x:   5, z: 14,  r: 5.2, rotY: -0.1,  enterable: true,  labelY: 4.5 },

  // B 区：中心连片农田带与自留地
  B1: { x: -18, z:  9,  r: 5.8, rotY: 0,     enterable: false, labelY: 2.6 },
  B2: { x:  -6, z:  6,  r: 5.8, rotY: 0,     enterable: false, labelY: 2.6 },
  B3: { x:  -2, z: 16,  r: 4.6, rotY: 0.05,  enterable: false, labelY: 2.4 },

  // C 区：西坡拓荒带 & 东洼水乡古渠带
  C1: { x: -28, z: 10,  r: 5.8, rotY: 0.06,  enterable: false, labelY: 2.8 },
  C2: { x:   9, z:  2,  r: 5.2, rotY: -0.45, enterable: false, labelY: 3.2 },
  C3: { x:  22, z: -6,  r: 6.2, rotY: -0.12, enterable: false, labelY: 2.6 },

  // D 区：北岭山地梯田 & 南郊公社公路驿口
  D1: { x:  -2, z: -19, r: 7.2, rotY: 0,     enterable: false, labelY: 5.8 },
  D3: { x:  22, z: 21,  r: 5.8, rotY: -0.35, enterable: false, labelY: 4.6 }
};

// 统一读取任意自由摆放实体的 3D 世界坐标（自动兜底 gridToWorld 与旧表）
export function getEntityWorldPos(tile) {
  if (!tile) {
    return { x: 0, z: 0, rotY: 0, r: 5.2, enterable: false, labelY: 3.4 };
  }
  if (typeof tile.worldX === 'number' && typeof tile.worldZ === 'number') {
    return {
      x: tile.worldX,
      z: tile.worldZ,
      rotY: tile.rotY || 0,
      r: tile.r || 5.2,
      enterable: Boolean(tile.enterable),
      labelY: tile.labelY || 3.4
    };
  }
  if (typeof tile.gx === 'number' && typeof tile.gz === 'number') {
    const pos = gridToWorld(tile.gx, tile.gz, tile.w || 3, tile.d || 3, tile.rotStep || 0);
    return {
      x: pos.x,
      z: pos.z,
      rotY: typeof tile.rotY === 'number' ? tile.rotY : pos.rotY || 0,
      r: tile.r || pos.r || 5.2,
      enterable: Boolean(tile.enterable),
      labelY: tile.labelY || 3.4
    };
  }
  const legacy = NODE_WORLD_POS[tile.id];
  if (legacy) {
    return { ...legacy };
  }
  return {
    x: 0,
    z: 0,
    rotY: tile.rotY || 0,
    r: tile.r || 5.2,
    enterable: Boolean(tile.enterable),
    labelY: tile.labelY || 3.4
  };
}

// =====================================================================
// 主装配函数：300m × 228m 博物馆级江淮微缩沙盘全生态地形与林木
// =====================================================================
export function buildWorldTerrainAndFoliage(mats, canalOpen, placedTiles = [], roads = []) {
  const root = new THREE.Group();
  root.name = 'WorldTerrainRoot';

  const mapW = (MAP_SIZE && MAP_SIZE.width) || 300;
  const mapD = (MAP_SIZE && MAP_SIZE.depth) || 228;
  const halfW = mapW * 0.5;
  const halfD = mapD * 0.5;
  const segX = 96;
  const segZ = 72;

  // 预提取所有已摆放实体与道路的动态净空包围盒（用于伐树清障/湿地与岩块退让）
  const entityBoxes = [];
  const villageAnchors = [];
  for (const t of placedTiles || []) {
    if (!t) continue;
    const p = getEntityWorldPos(t);
    const baseW = t.w || 4;
    const baseD = t.d || 4;
    const odd = ((t.rotStep || 0) & 1) === 1;
    const fw = typeof t.fw === 'number' ? t.fw : (odd ? baseD : baseW);
    const fd = typeof t.fd === 'number' ? t.fd : (odd ? baseW : baseD);
    entityBoxes.push({
      x: p.x,
      z: p.z,
      halfW: (fw * GRID_CELL) / 2 + 1.9,
      halfD: (fd * GRID_CELL) / 2 + 1.9
    });
    if (t.kind !== 'field' && t.kind !== 'canal' && t.fog !== 'shrouded') {
      villageAnchors.push([p.x, p.z]);
    }
  }
  const roadPoints = normalizeRoads(roads);

  const isAreaClear = (tx, tz, extraPad = 0) => {
    for (let i = 0; i < entityBoxes.length; i++) {
      const b = entityBoxes[i];
      if (Math.abs(tx - b.x) < b.halfW + extraPad && Math.abs(tz - b.z) < b.halfD + extraPad) {
        return false;
      }
    }
    for (let i = 0; i < roadPoints.length; i++) {
      const r = roadPoints[i];
      if (Math.hypot(tx - r.x, tz - r.z) < 1.9 + extraPad) {
        return false;
      }
    }
    return true;
  };

  // A. 300m × 228m 连续高度场 + 多生态分区手绘顶点色草甸
  root.add(buildTerrainSurfaceMesh(mats, mapW, mapD, segX, segZ, villageAnchors));

  // B. 博物馆胡桃木台座 + 3 层地质剖面裙边 + 远景江淮青黛山脉环
  root.add(buildDioramaFrameAndSkirt(mats, mapW, mapD, segX, segZ));

  // C. 深化 U 形古渠结构（青石驳岸、水面/干河床、3 座拱桥、洗衣台阶）
  const { canalWater, canalSections, isNearCanalLandmark } = buildCanalStructures(root, mats, canalOpen);

  // 南郊外联土路与起始村落烟火小品
  buildVillageDecorations(root, mats, isAreaClear);

  const dummy = new THREE.Object3D();
  const rng = seededRand(202607);

  // 古渠枯水/通水生态（卵石、残洼、芦苇、香蒲、小浮鸭）
  const canalDucks = buildCanalEcology(
    root,
    mats,
    canalOpen,
    canalSections,
    isNearCanalLandmark,
    isAreaClear,
    rng,
    dummy
  );

  // D. 东洼湿地水洼苇荡地标 & 北岭青灰山岩露头
  const limestoneRocks = buildWetlandAndOutcrops(root, mats, halfW, halfD, isAreaClear, rng, dummy);

  // E. 集群化 InstancedMesh 江淮混交林 + 季节桃花/残雪层
  const { foliageGroup, blossomGroup, snowCapGroup } = buildFoliageAndSeasonalLayers(
    root,
    mats,
    halfW,
    halfD,
    isAreaClear,
    rng,
    dummy,
    limestoneRocks
  );

  return { root, canalWater, foliageGroup, blossomGroup, snowCapGroup, canalDucks, canalCurve };
}
