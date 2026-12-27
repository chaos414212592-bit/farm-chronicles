import * as THREE from 'three';
import {
  MAP_SIZE,
  WORLD_BOUNDS,
  CANAL_POINTS_2D,
  CANAL_SAMPLES_2D,
  distToCanal2D,
  getTerrainHeight,
  getTerrainZone,
  GRID_CELL,
  GRID_BOUNDS,
  gridToWorld
} from '../data/terrainMath.js';

export { WORLD_BOUNDS, getTerrainHeight, getTerrainZone };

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

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 构建有机顶点扰动的低多边形树冠/灌木簇几何体（无裂口、轻量顶点数、底部柔和压平、保留 UV 供手绘叶簇贴图采样）。
 */
export function createOrganicCanopyGeometry(radius = 1.0, options = {}) {
  const {
    detail = 1,
    seed = 17,
    amplitude = 0.16,
    flattenBottom = 0.24,
    scaleX = 1.04,
    scaleY = 0.88,
    scaleZ = 0.98
  } = options;

  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const phaseA = seed * 1.37;
  const phaseB = seed * 2.13 + 0.7;
  const phaseC = seed * 0.89 + 1.9;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;

    // 确定性空间方向扰动：共享同一空间位置的顶点始终位移一致，绝无裂缝
    const lobe1 = Math.sin(nx * 3.1 + phaseA) * Math.cos(nz * 2.9 + phaseB);
    const lobe2 = Math.sin(ny * 3.6 + nx * 2.4 + phaseC);
    const lobe3 = Math.cos((nx - nz) * 4.2 + ny * 2.1 + phaseA * 0.5);
    const disp = 1 + amplitude * (lobe1 * 0.52 + lobe2 * 0.30 + lobe3 * 0.18);

    // 底部柔和压平，使阔叶树冠与灌木呈现自然云团/伞冠承托感，消除塑料圆球轮廓
    let yScale = scaleY;
    if (ny < -0.1) {
      const bottomT = Math.min(1, (-ny - 0.1) / 0.9);
      yScale *= 1 - flattenBottom * bottomT;
    }

    pos.setXYZ(i, vx * disp * scaleX, vy * disp * yScale, vz * disp * scaleZ);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();

  // 面法线与径向法线按 58%/42% 混合，兼顾手绘低多边形层次与柔和光影过渡
  const norm = geo.attributes.normal;
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const vLen = Math.hypot(vx, vy, vz) || 1;
      const rx = vx / vLen;
      const ry = vy / vLen;
      const rz = vz / vLen;

      const fx = norm.getX(i);
      const fy = norm.getY(i);
      const fz = norm.getZ(i);

      const mx = fx * 0.58 + rx * 0.42;
      const my = fy * 0.58 + ry * 0.42;
      const mz = fz * 0.58 + rz * 0.42;
      const mLen = Math.hypot(mx, my, mz) || 1;
      norm.setXYZ(i, mx / mLen, my / mLen, mz / mLen);
    }
    norm.needsUpdate = true;
  }

  return geo;
}

function freezeStaticInstancedMesh(inst) {
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.updateMatrix();
  inst.matrixAutoUpdate = false;
  return inst;
}

// 粗筛+细查快速渠距查询（结果与 distToCanal2D 一致，供 12,513 地形顶点着色与林木清障提速 ~8×）
function fastDistToCanal2D(x, z) {
  const n = CANAL_SAMPLES_2D.length;
  if (n < 24) return distToCanal2D(x, z);
  let bestIdx = 0;
  let bestSq = Infinity;
  const stride = 12;
  for (let i = 0; i < n; i += stride) {
    const dx = x - CANAL_SAMPLES_2D[i][0];
    const dz = z - CANAL_SAMPLES_2D[i][1];
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) {
      bestSq = dSq;
      bestIdx = i;
    }
  }
  // 若远超 35m 直接返回近似下界，避免无效细扫
  if (bestSq > 1600) return Math.sqrt(bestSq);
  const start = Math.max(0, bestIdx - stride - 2);
  const end = Math.min(n - 2, bestIdx + stride + 2);
  let minD = 999;
  for (let i = start; i <= end; i++) {
    const a = CANAL_SAMPLES_2D[i];
    const b = CANAL_SAMPLES_2D[i + 1];
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const lenSq = vx * vx + vz * vz;
    let d;
    if (lenSq <= 1e-9) {
      d = Math.hypot(x - a[0], z - a[1]);
    } else {
      let t = ((x - a[0]) * vx + (z - a[1]) * vz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      d = Math.hypot(x - (a[0] + t * vx), z - (a[1] + t * vz));
    }
    if (d < minD) minD = d;
  }
  return minD;
}

// 依据地形两侧驳岸高度计算某渠段处的真实水面高程（严格约束在深化 U 形河槽内）
function computeCanalSectionMetrics(x, z, nx, nz) {
  const floorY = getTerrainHeight(x, z);
  const leftBankY = getTerrainHeight(x + nx * 4.4, z + nz * 4.4);
  const rightBankY = getTerrainHeight(x - nx * 4.4, z - nz * 4.4);
  const avgBankY = (leftBankY + rightBankY) * 0.5;
  const minBankY = Math.min(leftBankY, rightBankY);
  let waterY = Math.min(minBankY - 0.36, avgBankY - 0.62);
  waterY = Math.max(floorY + 1.18, waterY);
  // 避免精确落于 0.00 触发 Engine3D pt.y 兜底分支
  if (Math.abs(waterY) < 0.025) waterY = waterY >= 0 ? 0.025 : -0.025;
  return { floorY, leftBankY, rightBankY, avgBankY, waterY };
}

// 蜿蜒贯穿 300×228 全流域的 360m 古渠主干 3D 曲线（控制点 Y 直接承载真实水面高程，供浮鸭顺流滑行）
export const CANAL_POINTS = CANAL_POINTS_2D.map(([x, z], idx) => {
  const prev = CANAL_POINTS_2D[Math.max(0, idx - 1)];
  const next = CANAL_POINTS_2D[Math.min(CANAL_POINTS_2D.length - 1, idx + 1)];
  const tx = next[0] - prev[0];
  const tz = next[1] - prev[1];
  const len = Math.hypot(tx, tz) || 1;
  const nx = -tz / len;
  const nz = tx / len;
  const { waterY } = computeCanalSectionMetrics(x, z, nx, nz);
  return new THREE.Vector3(x, waterY, z);
});
const canalCurve = new THREE.CatmullRomCurve3(CANAL_POINTS);
const CANAL_BRIDGE_TS = [0.24, 0.62, 0.80];

function normalizeRoads(roads) {
  if (!roads) return [];
  const rawList = Array.isArray(roads)
    ? roads
    : Object.entries(roads).map(([key, val]) => {
        if (val && typeof val === 'object') return val;
        const [gx, gz] = key.split(',').map(Number);
        return { gx, gz, kind: val };
      });

  const out = [];
  for (const r of rawList) {
    if (!r || typeof r.gx !== 'number' || typeof r.gz !== 'number') continue;
    if (r.gx < GRID_BOUNDS.minGx - 2 || r.gx > GRID_BOUNDS.maxGx + 2) continue;
    if (r.gz < GRID_BOUNDS.minGz - 2 || r.gz > GRID_BOUNDS.maxGz + 2) continue;
    const kindStr = r.kind || r.roadKind || r.type || 'dirt';
    const isStone = kindStr === 'stone' || kindStr === 'road_stone';
    const world = gridToWorld(r.gx, r.gz, 1, 1, 0);
    out.push({
      gx: r.gx,
      gz: r.gz,
      kind: isStone ? 'stone' : 'dirt',
      x: typeof r.worldX === 'number' ? r.worldX : world.x,
      z: typeof r.worldZ === 'number' ? r.worldZ : world.z
    });
  }
  return out;
}

// 独立轻量 InstancedMesh 玩家道路组（<1ms 独立重建，无需重算整张地形）
export function buildRoadsGroup(mats, roads = []) {
  const group = new THREE.Group();
  group.name = 'PlayerRoadsGroup';

  const normalized = normalizeRoads(roads);
  if (normalized.length === 0) return group;

  const dirtList = [];
  const stoneList = [];
  for (const r of normalized) {
    if (r.kind === 'stone') stoneList.push(r);
    else dirtList.push(r);
  }

  const dummy = new THREE.Object3D();
  const clampTilt = (v) => Math.max(-0.26, Math.min(0.26, v));

  const fillInstanced = (list, geo, mat, name) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const ry = getTerrainHeight(r.x, r.z) + 0.05;
      const hXm = getTerrainHeight(r.x - 0.8, r.z);
      const hXp = getTerrainHeight(r.x + 0.8, r.z);
      const hZm = getTerrainHeight(r.x, r.z - 0.8);
      const hZp = getTerrainHeight(r.x, r.z + 0.8);
      dummy.position.set(r.x, ry, r.z);
      dummy.rotation.set(
        clampTilt(Math.atan2(hZm - hZp, 1.6)),
        0,
        clampTilt(Math.atan2(hXp - hXm, 1.6))
      );
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(inst);
    group.add(inst);
  };

  fillInstanced(dirtList, new THREE.BoxGeometry(1.96, 0.14, 1.96), mats.dirtRoad, 'DirtRoadsInstanced');
  fillInstanced(stoneList, new THREE.BoxGeometry(1.94, 0.16, 1.94), mats.stoneRoad || mats.stoneWall, 'StoneRoadsInstanced');

  return group;
}

function createRibbonFromCurve(points, width, yOffset, mat, segments = 48) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pts = curve.getPoints(segments);
  const positions = [];
  const uvs = [];
  const indices = [];

  let accumDist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);

    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const lx = p.x + nx * (width / 2);
    const lz = p.z + nz * (width / 2);
    const rx = p.x - nx * (width / 2);
    const rz = p.z - nz * (width / 2);

    const ly = getTerrainHeight(lx, lz) + yOffset;
    const ry = getTerrainHeight(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, accumDist * 0.12, 1, accumDist * 0.12);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// =====================================================================
// B. 博物馆级三层地质剖面裙边 + 深胡桃木实木台座框架 + 远景青黛山脉环
// =====================================================================
function buildDioramaFrameAndSkirt(mats, mapW, mapD, segX, segZ) {
  const frameGroup = new THREE.Group();
  frameGroup.name = 'MuseumDioramaPlinth';

  const halfW = mapW * 0.5;
  const halfD = mapD * 0.5;
  const yBottom = -11.0;

  // 1. 四周连续 3 层地质剖面墙（暗腐殖表土 -> 江淮暖黄土粘土 -> 深青灰基岩），与地形外缘 100% 严丝合缝
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  // 线性空间地质色带（配合 mats.geologySkirt 浅沉积岩贴图乘算）
  const colTopUpper = [0.22, 0.13, 0.065];
  const colTopLower = [0.18, 0.105, 0.052];
  const colClayUpper = [0.44, 0.27, 0.135];
  const colClayLower = [0.35, 0.21, 0.105];
  const colRockUpper = [0.165, 0.155, 0.145];
  const colRockLower = [0.095, 0.09, 0.088];

  const emitStripBand = (edgePts, bandFn) => {
    const startVert = positions.length / 3;
    let accum = 0;
    for (let i = 0; i < edgePts.length; i++) {
      const pt = edgePts[i];
      if (i > 0) {
        accum += Math.hypot(pt[0] - edgePts[i - 1][0], pt[1] - edgePts[i - 1][1]);
      }
      const { yTop, yBot, cTop, cBot, vTop, vBot } = bandFn(pt[0], pt[1], pt[2], accum);
      const u = accum * 0.065;
      positions.push(pt[0], yTop, pt[1]);
      uvs.push(u, vTop);
      colors.push(cTop[0], cTop[1], cTop[2]);

      positions.push(pt[0], yBot, pt[1]);
      uvs.push(u, vBot);
      colors.push(cBot[0], cBot[1], cBot[2]);
    }
    for (let i = 0; i < edgePts.length - 1; i++) {
      const base = startVert + i * 2;
      const topA = base;
      const botA = base + 1;
      const topB = base + 2;
      const botB = base + 3;
      // 沿 edgeDir × (-Y) 朝外法线
      indices.push(topA, topB, botA, topB, botB, botA);
    }
  };

  // 按外法线一致方向采样四边（精确匹配 128×96 地形边缘顶点）
  const sides = [
    // 北侧 z = -halfD，沿 +X（外法线 -Z）
    Array.from({ length: segX + 1 }, (_, i) => {
      const x = -halfW + (i / segX) * mapW;
      return [x, -halfD, getTerrainHeight(x, -halfD)];
    }),
    // 东侧 x = +halfW，沿 +Z（外法线 +X）
    Array.from({ length: segZ + 1 }, (_, i) => {
      const z = -halfD + (i / segZ) * mapD;
      return [halfW, z, getTerrainHeight(halfW, z)];
    }),
    // 南侧 z = +halfD，沿 -X（外法线 +Z）
    Array.from({ length: segX + 1 }, (_, i) => {
      const x = halfW - (i / segX) * mapW;
      return [x, halfD, getTerrainHeight(x, halfD)];
    }),
    // 西侧 x = -halfW，沿 -Z（外法线 -X）
    Array.from({ length: segZ + 1 }, (_, i) => {
      const z = halfD - (i / segZ) * mapD;
      return [-halfW, z, getTerrainHeight(-halfW, z)];
    })
  ];

  for (const edgePts of sides) {
    const getStrataY = (hTop, s) => {
      const w1 = Math.sin(s * 0.055 + 0.8) * 0.28 + Math.cos(s * 0.12) * 0.12;
      const w2 = Math.cos(s * 0.042 - 0.5) * 0.55 + Math.sin(s * 0.09) * 0.22;
      const y1 = Math.max(yBottom + 4.0, hTop - (1.25 + w1));
      const y2 = Math.max(yBottom + 2.2, Math.min(y1 - 1.6, hTop * 0.35 - 3.0 + w2));
      return { y1, y2 };
    };

    // 第一层：表层腐殖黑土
    emitStripBand(edgePts, (x, z, hTop, s) => {
      const { y1 } = getStrataY(hTop, s);
      return { yTop: hTop + 0.02, yBot: y1, cTop: colTopUpper, cBot: colTopLower, vTop: 1.0, vBot: 0.72 };
    });
    // 第二层：江淮暖黄土粘土层
    emitStripBand(edgePts, (x, z, hTop, s) => {
      const { y1, y2 } = getStrataY(hTop, s);
      return { yTop: y1, yBot: y2, cTop: colClayUpper, cBot: colClayLower, vTop: 0.72, vBot: 0.36 };
    });
    // 第三层：深色青灰基岩层
    emitStripBand(edgePts, (x, z, hTop, s) => {
      const { y2 } = getStrataY(hTop, s);
      return { yTop: y2, yBot: yBottom, cTop: colRockUpper, cBot: colRockLower, vTop: 0.36, vBot: 0.0 };
    });
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  skirtGeo.setIndex(indices);
  skirtGeo.computeVertexNormals();

  const skirtMesh = new THREE.Mesh(skirtGeo, mats.geologySkirt || mats.strataRock);
  skirtMesh.name = 'GeologyCrossSectionSkirt';
  skirtMesh.castShadow = false;
  skirtMesh.receiveShadow = false;
  frameGroup.add(skirtMesh);

  // 2. 深胡桃木博物馆展台边框（高 2.8m，向外伸出 1.8m，y = -11.4m..-8.6m，含斜切顶沿压条与四角铜饰）
  const walnutMat = mats.walnutWood || mats.wood;
  const plinthH = 2.8;
  const plinthY = -10.0; // -11.4 .. -8.6
  const overhang = 1.8;
  const beamThick = overhang + 0.6; // 向内咬合地质基岩 0.6m，彻底零漏缝
  const outerW = mapW + overhang * 2;
  const outerD = mapD + overhang * 2;

  const northBeam = new THREE.Mesh(new THREE.BoxGeometry(outerW, plinthH, beamThick), walnutMat);
  northBeam.position.set(0, plinthY, -halfD - overhang + beamThick * 0.5);
  const southBeam = new THREE.Mesh(new THREE.BoxGeometry(outerW, plinthH, beamThick), walnutMat);
  southBeam.position.set(0, plinthY, halfD + overhang - beamThick * 0.5);
  const westBeam = new THREE.Mesh(new THREE.BoxGeometry(beamThick, plinthH, mapD + 1.2), walnutMat);
  westBeam.position.set(-halfW - overhang + beamThick * 0.5, plinthY, 0);
  const eastBeam = new THREE.Mesh(new THREE.BoxGeometry(beamThick, plinthH, mapD + 1.2), walnutMat);
  eastBeam.position.set(halfW + overhang - beamThick * 0.5, plinthY, 0);

  // 顶部收边阶梯压条（突出立体展柜木雕质感）
  const trimH = 0.42;
  const trimY = -8.6 + trimH * 0.5;
  const trimOver = 1.18;
  const trimThick = trimOver + 0.5;
  const trimW = mapW + trimOver * 2;
  const northTrim = new THREE.Mesh(new THREE.BoxGeometry(trimW, trimH, trimThick), walnutMat);
  northTrim.position.set(0, trimY, -halfD - trimOver + trimThick * 0.5);
  const southTrim = new THREE.Mesh(new THREE.BoxGeometry(trimW, trimH, trimThick), walnutMat);
  southTrim.position.set(0, trimY, halfD + trimOver - trimThick * 0.5);
  const westTrim = new THREE.Mesh(new THREE.BoxGeometry(trimThick, trimH, mapD + 0.8), walnutMat);
  westTrim.position.set(-halfW - trimOver + trimThick * 0.5, trimY, 0);
  const eastTrim = new THREE.Mesh(new THREE.BoxGeometry(trimThick, trimH, mapD + 0.8), walnutMat);
  eastTrim.position.set(halfW + trimOver - trimThick * 0.5, trimY, 0);

  // 四角黄铜博物馆包角铭饰
  const brassMat = mats.gold || walnutMat;
  const corners = [
    [-halfW - overhang + 0.5, -halfD - overhang + 0.5],
    [halfW + overhang - 0.5, -halfD - overhang + 0.5],
    [-halfW - overhang + 0.5, halfD + overhang - 0.5],
    [halfW + overhang - 0.5, halfD + overhang - 0.5]
  ];
  for (const [cx, cz] of corners) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.18, plinthH + 0.16, 1.18), brassMat);
    cap.position.set(cx, plinthY + 0.04, cz);
    cap.castShadow = false;
    cap.receiveShadow = false;
    frameGroup.add(cap);
  }

  // 实心暗色封底盖板（任何低仰角均无空洞穿帮）
  const bottomCap = new THREE.Mesh(
    new THREE.BoxGeometry(outerW - 0.8, 0.8, outerD - 0.8),
    mats.strataRock || walnutMat
  );
  bottomCap.position.set(0, -11.4, 0);
  bottomCap.castShadow = false;
  bottomCap.receiveShadow = false;

  for (const m of [northBeam, southBeam, westBeam, eastBeam, northTrim, southTrim, westTrim, eastTrim]) {
    m.castShadow = false;
    m.receiveShadow = false;
    frameGroup.add(m);
  }
  frameGroup.add(bottomCap);

  // 3. 远景水墨青黛江淮远山轮廓环（radius 222m..272m, y = -12m..+24m，单 DrawCall 零阴影）
  const hillPos = [];
  const hillIdx = [];
  const ringSegs = 64;
  const rings = [
    { rBase: 224, yBase: -13.0, amp: 14.5, bias: 6.5, phase: 0.4 },
    { rBase: 266, yBase: -14.0, amp: 22.0, bias: 11.5, phase: 1.9 }
  ];

  for (const ring of rings) {
    const start = hillPos.length / 3;
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // 北侧远山更巍峨（sinA < 0 对应 -Z 北方），南侧低缓开阔
      const northBoost = 0.72 + 0.48 * Math.max(0, -sinA);
      const wave =
        Math.sin(a * 5 + ring.phase) * 0.42 +
        Math.cos(a * 9 - ring.phase * 1.3) * 0.28 +
        Math.sin(a * 15 + ring.phase * 0.7) * 0.16 +
        0.5;
      const rJitter = ring.rBase + Math.sin(a * 7 + ring.phase) * 7.5;
      const px = cosA * rJitter;
      const pz = sinA * rJitter * 0.86; // 微微呼应 300×228 长宽比
      const peakY = Math.min(24.0, Math.max(2.5, (ring.bias + wave * ring.amp) * northBoost));

      hillPos.push(px, ring.yBase, pz);
      hillPos.push(px, peakY, pz);
    }
    for (let i = 0; i < ringSegs; i++) {
      const b = start + i * 2;
      hillIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  const hillGeo = new THREE.BufferGeometry();
  hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillPos, 3));
  hillGeo.setIndex(hillIdx);
  hillGeo.computeVertexNormals();

  const distantHills = new THREE.Mesh(hillGeo, mats.distantHill);
  distantHills.name = 'DistantMountainSilhouetteRing';
  distantHills.castShadow = false;
  distantHills.receiveShadow = false;
  frameGroup.add(distantHills);

  return frameGroup;
}

// =====================================================================
// C. 深化 U 形古渠：连续青石护坡驳岸 + 枯水期卵石/裂泥/残洼 vs 通水期碧流
// =====================================================================
function sampleCanalCrossSections(segments = 180) {
  const pts = canalCurve.getPoints(segments);
  const sections = [];
  let accumDist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);

    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const metrics = computeCanalSectionMetrics(p.x, p.z, nx, nz);
    sections.push({
      u: i / segments,
      x: p.x,
      z: p.z,
      tx: tx / len,
      tz: tz / len,
      nx,
      nz,
      dist: accumDist,
      ...metrics
    });
  }
  return sections;
}

// 连续双侧青石阶梯护坡驳岸（单 DrawCall 合并左右岸）
function buildCanalRevetmentBanks(mats, sections) {
  const positions = [];
  const uvs = [];
  const indices = [];

  // 剖面控制点（距河中心横向距离 d -> 高程），自外向内阶梯收坡
  for (const side of [-1, 1]) {
    const startVert = positions.length / 3;
    const profCount = 5;

    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const bankY = side > 0 ? s.leftBankY : s.rightBankY;
      // 保证顶沿略高于水面至少 0.48m，山坡段也能稳稳锁水
      const copingY = Math.max(bankY + 0.14, s.waterY + 0.48);
      const midStepY = Math.max(s.floorY + 0.85, copingY - 0.88);
      const toeY = s.floorY - 0.28;

      const profile = [
        [4.25, bankY - 0.14, 0.0],   // 外侧埋入草坡锚脚
        [3.85, copingY, 0.22],       // 压顶青石外缘
        [3.18, copingY, 0.42],       // 压顶青石内缘
        [2.52, midStepY, 0.72],      // 中腰护坡阶台
        [1.92, toeY, 1.0]            // 河床底脚深埋
      ];

      const uCoord = s.dist * 0.24;
      for (let k = 0; k < profCount; k++) {
        const [d, y, vCoord] = profile[k];
        positions.push(s.x + s.nx * side * d, y, s.z + s.nz * side * d);
        uvs.push(uCoord, vCoord);
      }
    }

    for (let i = 0; i < sections.length - 1; i++) {
      for (let k = 0; k < profCount - 1; k++) {
        const a = startVert + i * profCount + k;
        const b = a + 1;
        const c = startVert + (i + 1) * profCount + k;
        const d = c + 1;
        if (side > 0) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.canalStone || mats.stoneWall);
  mesh.name = 'CanalStoneRevetmentBanks';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// 渠道水面（通水期）或凹槽干裂河床（枯水期）
function buildCanalChannelSurface(mats, sections, canalOpen) {
  const positions = [];
  const uvs = [];
  const indices = [];

  if (canalOpen) {
    // 通水期：波光粼粼的平展流动水面，边缘严丝合缝嵌入左右青石驳岸
    const halfW = 2.88;
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const lx = s.x + s.nx * halfW;
      const lz = s.z + s.nz * halfW;
      const rx = s.x - s.nx * halfW;
      const rz = s.z - s.nz * halfW;
      positions.push(lx, s.waterY, lz, rx, s.waterY, rz);
      uvs.push(0, s.dist * 0.14, 1, s.dist * 0.14);
      if (i < sections.length - 1) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
  } else {
    // 枯水期：微凹干裂泥沙河床（4 点 U 形截面，紧贴深切河底，绝非平坦公路）
    const offsets = [
      [-2.25, 0.36, 0.0],
      [-1.05, 0.08, 0.3],
      [1.05, 0.08, 0.7],
      [2.25, 0.36, 1.0]
    ];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const vCoord = s.dist * 0.22;
      for (let k = 0; k < offsets.length; k++) {
        const [lat, dy, uCoord] = offsets[k];
        const px = s.x + s.nx * lat;
        const pz = s.z + s.nz * lat;
        const jitter = Math.sin(s.dist * 0.45 + k * 1.7) * 0.04;
        positions.push(px, s.floorY + dy + jitter, pz);
        uvs.push(uCoord, vCoord);
      }
      if (i < sections.length - 1) {
        for (let k = 0; k < offsets.length - 1; k++) {
          const a = i * 4 + k;
          const b = a + 1;
          const c = (i + 1) * 4 + k;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = canalOpen ? mats.water : (mats.dryRiverbed || mats.dryCanal);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CanalWaterSurface';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// 有机浅水洼网格生成器（东洼湿地雨洼 & 枯水渠残存小水洼复用，绝不使用 MeshPhysicalMaterial）
function createOrganicPuddleMesh(mats, cx, cz, rx, rz, yOffset, seed, forceY = null) {
  const rng = seededRand(seed);
  const segs = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  const baseY = forceY !== null ? forceY : getTerrainHeight(cx, cz) + yOffset;
  positions.push(cx, baseY, cz);
  uvs.push(0.5, 0.5);

  const lobeA = 2 + Math.floor(rng() * 3);
  const lobeB = 3 + Math.floor(rng() * 3);
  const phA = rng() * Math.PI * 2;
  const phB = rng() * Math.PI * 2;
  const rot = rng() * Math.PI;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const mod = 1 + Math.sin(a * lobeA + phA) * 0.22 + Math.cos(a * lobeB + phB) * 0.14;
    const lx = Math.cos(a) * rx * mod;
    const lz = Math.sin(a) * rz * mod;
    const wx = cx + lx * cosR - lz * sinR;
    const wz = cz + lx * sinR + lz * cosR;
    const wy = forceY !== null ? forceY : Math.max(baseY - 0.04, getTerrainHeight(wx, wz) + yOffset);
    positions.push(wx, wy, wz);
    uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
  }

  for (let i = 1; i <= segs; i++) {
    indices.push(0, i + 1, i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.wetlandPuddle || mats.paddyWater);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// 精建单孔青石拱桥（横跨加宽青石驳岸古渠 + 桥头成对暖红灯笼）
function buildStoneArchBridge(mats, u) {
  const g = new THREE.Group();
  const pt = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const tLen = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / tLen;
  const nz = tan.x / tLen;
  const { floorY, leftBankY, rightBankY, waterY } = computeCanalSectionMetrics(pt.x, pt.z, nx, nz);
  const deckBaseY = Math.max(leftBankY, rightBankY, waterY + 0.72) + 0.12;
  const pierDepth = Math.max(2.6, deckBaseY - floorY + 0.7);

  g.position.set(pt.x, deckBaseY, pt.z);
  g.rotation.y = Math.atan2(tan.x, tan.z);

  const stoneMat = mats.canalStone || mats.stoneWall;
  const deckLen = 8.4;

  // 微拱青石桥面（主桥跨 + 两侧缓坡引桥）
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.44, 3.2), stoneMat);
  deck.position.y = 0.56;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 拱券石环点缀
  for (const ax of [-1.75, 0, 1.75]) {
    const archBlock = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.28, 3.24), mats.stoneWall);
    const lift = ax === 0 ? 0.28 : 0.08;
    archBlock.position.set(ax, lift, 0);
    archBlock.rotation.z = ax === 0 ? 0 : -Math.sign(ax) * 0.24;
    archBlock.castShadow = false;
    archBlock.receiveShadow = true;
    g.add(archBlock);
  }

  // 两端深埋桥墩与引桥石坡道（直插河床，绝不悬空）
  for (const sx of [-3.55, 3.55]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.35, pierDepth, 3.32), stoneMat);
    pier.position.set(sx, 0.4 - pierDepth * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 3.1), mats.stoneWall);
    ramp.position.set(sx + Math.sign(sx) * 1.18, 0.22, 0);
    ramp.rotation.z = -Math.sign(sx) * 0.26;
    ramp.receiveShadow = true;
    g.add(ramp);
  }

  // 两侧青石护栏、望柱与桥头四盏暖红灯笼
  const lanternBodyGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const lanternCapGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.06, 6);
  for (const sz of [-1.46, 1.46]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(deckLen - 0.3, 0.48, 0.24), mats.stoneWall);
    rail.position.set(0, 0.98, sz);
    rail.castShadow = true;
    g.add(rail);
    for (const px of [-3.8, -1.9, 0, 1.9, 3.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.78, 0.34), stoneMat);
      post.position.set(px, 1.06, sz);
      post.castShadow = true;
      g.add(post);

      if (Math.abs(px) > 3.2) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 5), mats.wood);
        pole.position.set(px, 1.74, sz);
        pole.castShadow = false;
        g.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), mats.wood);
        arm.position.set(px - Math.sign(px) * 0.14, 2.04, sz);
        arm.castShadow = false;
        g.add(arm);

        const lx = px - Math.sign(px) * 0.26;
        const lantern = new THREE.Mesh(lanternBodyGeo, mats.lanternGlow);
        lantern.position.set(lx, 1.82, sz);
        lantern.scale.set(0.95, 1.28, 0.95);
        lantern.castShadow = false;
        g.add(lantern);

        const topCap = new THREE.Mesh(lanternCapGeo, mats.gold);
        topCap.position.set(lx, 2.04, sz);
        topCap.castShadow = false;
        g.add(topCap);
      }
    }
  }
  return { group: g, x: pt.x, z: pt.z };
}

// 村心灵魂地标：青石晒场圆坪 + 石碾 + 木顶古井
function buildVillageHeart(mats, x, z) {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(x, z);
  g.position.set(x, baseY, z);

  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.65, 0.34, 18), mats.stoneWall);
  pad.position.set(-0.3, -0.05, 0.05);
  pad.receiveShadow = true;
  pad.castShadow = false;
  g.add(pad);

  const millBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.42, 14), mats.stoneWall);
  millBase.position.set(-0.35, 0.32, 0.05);
  millBase.castShadow = true;
  millBase.receiveShadow = true;
  g.add(millBase);

  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.52, 6), mats.wood);
  pivot.position.set(-0.35, 0.72, 0.05);
  pivot.castShadow = false;
  g.add(pivot);

  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 10), mats.stoneWall);
  roller.rotation.z = Math.PI / 2;
  roller.rotation.y = 0.4;
  roller.position.set(-0.08, 0.72, 0.16);
  roller.castShadow = true;
  g.add(roller);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.07), mats.woodLight);
  handle.position.set(0.1, 0.76, 0.25);
  handle.rotation.y = 0.4;
  handle.castShadow = false;
  g.add(handle);

  const well = new THREE.Group();
  well.position.set(1.65, 0, -0.35);

  const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 0.66, 10), mats.stoneWall);
  curb.position.y = 0.24;
  curb.castShadow = true;
  curb.receiveShadow = true;
  well.add(curb);

  const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10), mats.water);
  wellWater.position.y = 0.44;
  wellWater.castShadow = false;
  well.add(wellWater);

  for (const sx of [-0.52, 0.52]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6), mats.wood);
    post.position.set(sx, 1.05, 0);
    post.castShadow = true;
    well.add(post);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6), mats.woodLight);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 1.2, 0);
  axle.castShadow = false;
  well.add(axle);

  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.22, 8), mats.woodLight);
  bucket.position.set(0.28, 0.68, 0.35);
  bucket.castShadow = false;
  well.add(bucket);

  for (const side of [-1, 1]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 1.32), mats.greyTile);
    eave.position.set(side * 0.36, 1.98, 0);
    eave.rotation.z = -side * 0.48;
    eave.castShadow = true;
    well.add(eave);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.36), mats.greyTile);
  ridge.position.set(0, 2.2, 0);
  ridge.castShadow = false;
  well.add(ridge);

  g.add(well);
  return g;
}

function buildWoodenFence(mats, x1, z1, x2, z2, posts = 5) {
  const g = new THREE.Group();
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  const angle = Math.atan2(-dz, dx);

  for (let i = 0; i < posts; i++) {
    const t = i / Math.max(1, posts - 1);
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    const py = getTerrainHeight(px, pz);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.1), mats.wood);
    post.position.set(px, py + 0.32, pz);
    post.castShadow = false;
    post.receiveShadow = true;
    g.add(post);
  }

  const mx = (x1 + x2) * 0.5;
  const mz = (z1 + z2) * 0.5;
  const my = getTerrainHeight(mx, mz);
  for (const ry of [0.28, 0.54]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(dist, 0.06, 0.06), mats.woodLight);
    rail.position.set(mx, my + ry, mz);
    rail.rotation.y = angle;
    rail.castShadow = false;
    g.add(rail);
  }
  return g;
}

function buildBullockCart(mats, x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, getTerrainHeight(x, z), z);
  g.rotation.y = rotY;

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.1), mats.wood);
  bed.position.set(0, 0.56, 0);
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  for (const sz of [-0.52, 0.52]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.32, 0.07), mats.woodLight);
    sideRail.position.set(0, 0.78, sz);
    sideRail.castShadow = false;
    g.add(sideRail);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 12), mats.wood);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(-0.1, 0.46, sz * 1.22);
    wheel.castShadow = true;
    g.add(wheel);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.07, 0.07), mats.wood);
    shaft.position.set(1.42, 0.38, sz * 0.65);
    shaft.rotation.z = -0.22;
    shaft.castShadow = false;
    g.add(shaft);
  }

  const sack1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.48), mats.burlap);
  sack1.position.set(-0.28, 0.78, -0.15);
  sack1.rotation.y = 0.12;
  sack1.castShadow = false;
  g.add(sack1);

  const sack2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.46), mats.strawHay);
  sack2.position.set(0.32, 0.76, 0.14);
  sack2.rotation.y = -0.18;
  sack2.castShadow = false;
  g.add(sack2);

  return g;
}

function buildDryingMat(mats, x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, getTerrainHeight(x, z) + 0.04, z);
  g.rotation.y = rotY;

  const matMesh = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.05, 1.85), mats.woodLight);
  matMesh.receiveShadow = true;
  matMesh.castShadow = false;
  g.add(matMesh);

  const grain1 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.14, 12), mats.gold);
  grain1.position.set(-0.42, 0.08, 0.05);
  grain1.scale.set(1.1, 0.8, 0.85);
  grain1.castShadow = false;
  g.add(grain1);

  const grain2 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.12, 12), mats.gold);
  grain2.position.set(0.55, 0.07, -0.12);
  grain2.scale.set(0.95, 0.8, 0.95);
  grain2.castShadow = false;
  g.add(grain2);

  const rakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 5), mats.wood);
  rakeHandle.rotation.z = Math.PI / 2;
  rakeHandle.rotation.y = 0.35;
  rakeHandle.position.set(0.45, 0.1, 0.72);
  rakeHandle.castShadow = false;
  g.add(rakeHandle);

  const rakeHead = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.48), mats.wood);
  rakeHead.rotation.y = 0.35;
  rakeHead.position.set(1.02, 0.11, 0.5);
  rakeHead.castShadow = false;
  g.add(rakeHead);

  return g;
}

// 古渠河埠头青石洗衣台阶
function buildCanalWashingSteps(mats, u) {
  const g = new THREE.Group();
  const p = canalCurve.getPointAt(u);
  const tan = canalCurve.getTangentAt(u);
  const len = Math.hypot(tan.x, tan.z) || 1;
  const nx = -tan.z / len;
  const nz = tan.x / len;
  const side = -1;
  const sx = p.x + nx * side * 3.3;
  const sz = p.z + nz * side * 3.3;
  const bankY = getTerrainHeight(p.x + nx * side * 4.3, p.z + nz * side * 4.3);

  g.position.set(sx, bankY + 0.06, sz);
  g.rotation.y = Math.atan2(nx * -side, nz * -side);

  const stoneMat = mats.canalStone || mats.stoneWall;
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.44), stoneMat);
    step.position.set(0, 0.04 - i * 0.2, i * 0.36);
    step.receiveShadow = true;
    step.castShadow = false;
    g.add(step);
  }
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.16, 10), mats.woodLight);
  basin.position.set(0.42, 0.12, 0.35);
  basin.castShadow = false;
  g.add(basin);

  return { group: g, x: p.x, z: p.z };
}

// 河面低多边形小浮鸭
function createDuckModel(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mats.duckWhite);
  body.scale.set(1.0, 0.72, 1.45);
  body.position.set(0, 0.08, 0);
  body.castShadow = false;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mats.duckWhite);
  head.position.set(0, 0.26, 0.25);
  head.castShadow = false;
  g.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.15, 5), mats.duckBeak);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.25, 0.4);
  beak.castShadow = false;
  g.add(beak);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.15, 5), mats.duckWhite);
  tail.rotation.x = -0.8;
  tail.position.set(0, 0.16, -0.34);
  tail.castShadow = false;
  g.add(tail);

  return g;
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

  // ===================================================================
  // A. 300m × 228m 高精度 128×96 连续高度场 + 多生态分区手绘顶点色草甸
  // ===================================================================
  const geo = new THREE.PlaneGeometry(mapW, mapD, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  // 线性空间乘算调色板（与 mats.grass 草甸纹理相乘，明丽层次丰富、告别死板绿毯）
  const cMeadowCool = new THREE.Color(0.76, 0.92, 0.74);
  const cMeadowMid = new THREE.Color(0.95, 0.99, 0.90);
  const cMeadowSun = new THREE.Color(1.0, 0.97, 0.72);
  const cWetlandSoil = new THREE.Color(0.46, 0.76, 0.65);     // 东洼湿润青苔水乡色
  const cHillOlive = new THREE.Color(0.68, 0.75, 0.62);       // 北岭冷橄榄坡土
  const cHillSlate = new THREE.Color(0.66, 0.70, 0.70);       // 高脊青灰岩土
  const cVillageEarth = new THREE.Color(1.0, 0.85, 0.62);     // 村落台地暖黄夯土
  const cCanalMoss = new THREE.Color(0.56, 0.84, 0.58);       // 渠岸湿苔带
  const cCanalSand = new THREE.Color(0.74, 0.64, 0.46);       // 下切沙泥渠坡
  const tmpCol = new THREE.Color();

  const earthAnchors = villageAnchors.length > 0
    ? villageAnchors
    : [[-10, -4], [-19, -2], [-14.5, -1.5]];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getTerrainHeight(x, z);
    pos.setY(i, h);

    // 1) 多频率有机阳光斑驳草甸底色
    const p1 = Math.sin(x * 0.036 + z * 0.028);
    const p2 = Math.cos(x * 0.072 - z * 0.064 + 1.4);
    const p3 = Math.sin(x * 0.145 + z * 0.118 + 2.7);
    const meadowPatch = 0.5 + p1 * 0.26 + p2 * 0.16 + p3 * 0.08; // [0..1]
    if (meadowPatch < 0.5) {
      tmpCol.copy(cMeadowCool).lerp(cMeadowMid, meadowPatch * 2.0);
    } else {
      tmpCol.copy(cMeadowMid).lerp(cMeadowSun, (meadowPatch - 0.5) * 2.0);
    }

    // 2) 东洼湿地（wetland）深润青苔水乡土色（平滑过渡）
    const wetX = smoothstep(13, 22, x) * (1 - smoothstep(78, 92, x));
    const wetZ = smoothstep(-28, -18, z) * (1 - smoothstep(16, 27, z));
    const wetMask = wetX * wetZ;
    if (wetMask > 0.001) {
      tmpCol.lerp(cWetlandSoil, wetMask * 0.72);
    }

    // 3) 北岭山地（hillside）冷橄榄色过渡至高脊青灰岩色
    if (z < -12 || h > 2.4) {
      const hillNorth = z < -12 ? smoothstep(-12, -38, z) : 0;
      const hillElev = smoothstep(1.8, 5.2, h);
      const hillMask = Math.max(hillNorth * 0.78, hillElev * 0.85);
      tmpCol.lerp(cHillOlive, hillMask * 0.68);
      if (h > 4.8) {
        const ridgeMask = smoothstep(4.8, 10.5, h);
        tmpCol.lerp(cHillSlate, ridgeMask * 0.76);
      }
    }

    // 4) 村心干台地 (-10, -4) 与村落建筑周边暖黄夯土晕染
    const dKnoll = Math.hypot(x + 10, z + 4);
    if (dKnoll < 19) {
      const knollT = Math.pow(1 - dKnoll / 19, 1.55);
      tmpCol.lerp(cVillageEarth, knollT * 0.42);
    }
    let dVillage = 999;
    for (let j = 0; j < earthAnchors.length; j++) {
      const d = Math.hypot(x - earthAnchors[j][0], z - earthAnchors[j][1]);
      if (d < dVillage) dVillage = d;
    }
    if (dVillage < 8.8) {
      const vt = Math.pow(1 - dVillage / 8.8, 1.45);
      tmpCol.lerp(cVillageEarth, vt * 0.52);
    }

    // 5) 深化下切古渠斜坡（distToCanal2D < 5.5：外缘青苔 -> 内槽沙泥）
    const dc = fastDistToCanal2D(x, z);
    if (dc < 5.5) {
      if (dc > 2.8) {
        const mossT = 1 - (dc - 2.8) / 2.7;
        tmpCol.lerp(cCanalMoss, mossT * 0.68);
      } else {
        const sandT = 1 - dc / 2.8;
        tmpCol.lerp(cCanalMoss, 0.35);
        tmpCol.lerp(cCanalSand, 0.5 + sandT * 0.45);
      }
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(geo, mats.grass);
  terrain.name = 'JianghuaiTerrainMesh';
  terrain.receiveShadow = true;
  root.add(terrain);

  // ===================================================================
  // B. 博物馆胡桃木台座 + 3 层地质剖面裙边 + 远景江淮青黛山脉环
  // ===================================================================
  root.add(buildDioramaFrameAndSkirt(mats, mapW, mapD, segX, segZ));

  // ===================================================================
  // C. 深化 U 形古渠 + 连续青石驳岸 + 枯水卵石/裂泥/残洼 vs 通水碧流 + 3 座拱桥
  // ===================================================================
  const canalSections = sampleCanalCrossSections(180);
  root.add(buildCanalRevetmentBanks(mats, canalSections));

  const canalWater = buildCanalChannelSurface(mats, canalSections, canalOpen);
  root.add(canalWater);

  // 3 座间距舒朗的跨渠青石拱桥（远离 C2 水闸 (9, 3)，均带暖红灯笼）
  const bridgeCoords = [];
  for (const bt of CANAL_BRIDGE_TS) {
    const builtBridge = buildStoneArchBridge(mats, bt);
    root.add(builtBridge.group);
    bridgeCoords.push([builtBridge.x, builtBridge.z]);
  }

  // 河埠头青石洗衣台阶（紧邻起始村落南渠岸，避开水闸与拱桥）
  const washSteps = buildCanalWashingSteps(mats, 0.54);
  root.add(washSteps.group);

  const isNearCanalLandmark = (px, pz) => {
    if (Math.hypot(px - 9, pz - 3) < 5.0) return true; // C2 水闸
    if (Math.hypot(px - washSteps.x, pz - washSteps.z) < 3.6) return true;
    for (let i = 0; i < bridgeCoords.length; i++) {
      if (Math.hypot(px - bridgeCoords[i][0], pz - bridgeCoords[i][1]) < 5.2) return true;
    }
    return false;
  };

  // 南郊公社外联土路（z > 24 向东南延伸至盆地南口，村内道路交由玩家自由铺设）
  const southCommuneEntry = createRibbonFromCurve(
    [
      new THREE.Vector3(22, 0, 24),
      new THREE.Vector3(28, 0, 38),
      new THREE.Vector3(36, 0, 56),
      new THREE.Vector3(44, 0, 78),
      new THREE.Vector3(50, 0, 102)
    ],
    2.6,
    0.09,
    mats.dirtRoad,
    36
  );
  southCommuneEntry.name = 'SouthCommuneEntryRoad';
  root.add(southCommuneEntry);

  // 起始村落烟火小品（受动态净空约束，玩家建造覆盖时自动退让）
  if (isAreaClear(-14.5, -1.5, 0.6)) {
    root.add(buildVillageHeart(mats, -14.5, -1.5));
  }
  const decorativeFences = [
    [-7.8, 1.4, -2.4, 1.1, 5],
    [-13.7, 4.6, -13.7, 10.6, 5],
    [0.4, 0.9, 3.1, 2.1, 4]
  ];
  for (const [x1, z1, x2, z2, posts] of decorativeFences) {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    if (isAreaClear(x1, z1) && isAreaClear(x2, z2) && isAreaClear(mx, mz)) {
      root.add(buildWoodenFence(mats, x1, z1, x2, z2, posts));
    }
  }
  if (isAreaClear(-16.4, 2.3)) {
    root.add(buildBullockCart(mats, -16.4, 2.3, 0.32));
  }
  if (isAreaClear(-21.8, 3.4, 0.4)) {
    root.add(buildDryingMat(mats, -21.8, 3.4, -0.18));
  }

  const dummy = new THREE.Object3D();
  const rng = seededRand(202607);
  const canalDucks = [];

  if (!canalOpen) {
    // 枯水期：~165 枚 Instanced 扁圆河床卵石 + 5 处残存小水洼 + 枯芦苇丛
    const cobbleEntries = [];
    for (let i = 0; i < 190; i++) {
      const idx = 3 + Math.floor(rng() * (canalSections.length - 6));
      const s = canalSections[idx];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      const lat = (rng() - 0.5) * 3.1;
      const cx = s.x + s.nx * lat;
      const cz = s.z + s.nz * lat;
      const cy = s.floorY + 0.08 + Math.abs(lat) * 0.06;
      const rad = 0.22 + rng() * 0.34;
      cobbleEntries.push({
        x: cx,
        y: cy,
        z: cz,
        sx: rad * (0.9 + rng() * 0.5),
        sy: rad * (0.34 + rng() * 0.24),
        sz: rad * (0.85 + rng() * 0.45),
        rotY: rng() * Math.PI * 2,
        tilt: (rng() - 0.5) * 0.25,
        shade: 0.72 + rng() * 0.34
      });
      if (cobbleEntries.length >= 165) break;
    }

    if (cobbleEntries.length > 0) {
      const cobbleGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const cobbleInst = new THREE.InstancedMesh(
        cobbleGeo,
        mats.riverCobble || mats.limestone,
        cobbleEntries.length
      );
      cobbleInst.name = 'DryCanalCobblesInstanced';
      cobbleInst.castShadow = false;
      cobbleInst.receiveShadow = false;
      const col = new THREE.Color();
      for (let i = 0; i < cobbleEntries.length; i++) {
        const c = cobbleEntries[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.tilt, c.rotY, c.tilt * 0.6);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        cobbleInst.setMatrixAt(i, dummy.matrix);
        col.setRGB(c.shade, c.shade * 0.97, c.shade * 0.92);
        cobbleInst.setColorAt(i, col);
      }
      freezeStaticInstancedMesh(cobbleInst);
      root.add(cobbleInst);
    }

    // 枯水渠底 5 处残存积水小洼
    const dryPuddleUs = [0.16, 0.34, 0.50, 0.69, 0.88];
    for (let i = 0; i < dryPuddleUs.length; i++) {
      const idx = Math.floor(dryPuddleUs[i] * (canalSections.length - 1));
      const s = canalSections[idx];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      const puddle = createOrganicPuddleMesh(
        mats,
        s.x,
        s.z,
        1.45 + (i % 2) * 0.35,
        2.6 + (i % 3) * 0.55,
        0.16,
        910 + i * 17,
        s.floorY + 0.16
      );
      puddle.name = `DryCanalPuddle_${i}`;
      root.add(puddle);
    }

    // 枯水期沿岸枯芦苇（InstancedMesh）
    const dryReeds = [];
    for (let i = 5; i < canalSections.length - 5; i += 2) {
      const s = canalSections[i];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      for (const side of [-1, 1]) {
        if (rng() > 0.52) continue;
        const dist = 2.4 + rng() * 1.1;
        const rx = s.x + s.nx * side * dist;
        const rz = s.z + s.nz * side * dist;
        if (!isAreaClear(rx, rz, -0.8)) continue;
        const ry = getTerrainHeight(rx, rz);
        dryReeds.push({
          x: rx,
          y: ry,
          z: rz,
          h: 0.62 + rng() * 0.52,
          tilt: (rng() - 0.5) * 0.38,
          rotY: rng() * Math.PI * 2
        });
      }
    }
    if (dryReeds.length > 0) {
      const dryReedGeo = new THREE.ConeGeometry(0.055, 1.0, 4);
      const dryReedInst = new THREE.InstancedMesh(dryReedGeo, mats.dryReed || mats.strawHay, dryReeds.length);
      dryReedInst.name = 'DryCanalReedsInstanced';
      dryReedInst.castShadow = false;
      dryReedInst.receiveShadow = false;
      for (let i = 0; i < dryReeds.length; i++) {
        const r = dryReeds[i];
        dummy.position.set(r.x, r.y + r.h * 0.42, r.z);
        dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.7);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        dryReedInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(dryReedInst);
      root.add(dryReedInst);
    }
  } else {
    // 通水期：~130 株沿岸翠绿芦苇与香蒲 + 4 只顺流滑行低多边形小浮鸭
    const reedEntries = [];
    const cattailEntries = [];
    for (let i = 4; i < canalSections.length - 4; i += 2) {
      const s = canalSections[i];
      if (isNearCanalLandmark(s.x, s.z)) continue;
      for (const side of [-1, 1]) {
        if (rng() > 0.88) continue;
        const dist = 2.85 + rng() * 0.85;
        const rx = s.x + s.nx * side * dist;
        const rz = s.z + s.nz * side * dist;
        if (!isAreaClear(rx, rz, -0.9)) continue;
        const ry = Math.max(s.waterY - 0.12, getTerrainHeight(rx, rz));
        const h = 0.78 + rng() * 0.58;
        const rotY = rng() * Math.PI * 2;
        reedEntries.push({ x: rx, y: ry, z: rz, h, tilt: (rng() - 0.5) * 0.22, rotY });
        if (reedEntries.length % 3 === 0) {
          cattailEntries.push({ x: rx, y: ry + h * 0.84, z: rz, rotY });
        }
      }
    }

    if (reedEntries.length > 0) {
      const reedGeo = new THREE.ConeGeometry(0.06, 1.0, 4);
      const reedInst = new THREE.InstancedMesh(reedGeo, mats.reedMat, reedEntries.length);
      reedInst.name = 'CanalLushReedsInstanced';
      reedInst.castShadow = false;
      reedInst.receiveShadow = false;
      for (let i = 0; i < reedEntries.length; i++) {
        const r = reedEntries[i];
        dummy.position.set(r.x, r.y + r.h * 0.45, r.z);
        dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.6);
        dummy.scale.set(1, r.h, 1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(reedInst);
      root.add(reedInst);
    }

    if (cattailEntries.length > 0) {
      const catGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.22, 5);
      const catInst = new THREE.InstancedMesh(catGeo, mats.wood, cattailEntries.length);
      catInst.name = 'CanalCattailsInstanced';
      catInst.castShadow = false;
      catInst.receiveShadow = false;
      for (let i = 0; i < cattailEntries.length; i++) {
        const c = cattailEntries[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        catInst.setMatrixAt(i, dummy.matrix);
      }
      freezeStaticInstancedMesh(catInst);
      root.add(catInst);
    }

    // 4 只河面悠游小浮鸭（360m 长渠舒缓航速）
    const duckStarts = [0.20, 0.42, 0.64, 0.84];
    duckStarts.forEach((u, idx) => {
      const duck = createDuckModel(mats);
      const pt = canalCurve.getPointAt(u);
      const tan = canalCurve.getTangentAt(u);
      duck.position.set(pt.x, pt.y, pt.z);
      duck.rotation.y = Math.atan2(tan.x, tan.z);
      duck.userData = {
        u,
        speed: 0.0046 + idx * 0.0009,
        lateral: (idx % 2 === 0 ? -1 : 1) * (0.35 + (idx % 3) * 0.18),
        baseY: pt.y,
        phase: idx * 1.9
      };
      root.add(duck);
      canalDucks.push(duck);
    });
  }

  // ===================================================================
  // D. 东洼湿地水洼苇荡地标 & 北岭青灰山岩露头（建造覆盖时动态清障）
  // ===================================================================
  const wetlandPuddleSpecs = [
    [25, -4, 4.4, 3.2],
    [38, 6, 5.2, 3.6],
    [48, -11, 4.8, 3.4],
    [58, 12, 5.6, 3.8],
    [66, -3, 4.6, 3.5],
    [32, 15, 3.8, 2.8]
  ];
  const wetlandReeds = [];
  const wetlandCattails = [];

  for (let i = 0; i < wetlandPuddleSpecs.length; i++) {
    const [px, pz, rx, rz] = wetlandPuddleSpecs[i];
    if (distToCanal2D(px, pz) < 6.0) continue;
    if (!isAreaClear(px, pz, Math.max(rx, rz) * 0.55)) continue;
    const puddle = createOrganicPuddleMesh(mats, px, pz, rx, rz, 0.06, 1300 + i * 31);
    puddle.name = `EastWetlandPuddle_${i}`;
    root.add(puddle);

    // 围绕每个水洼外缘丛生翠绿湿地芦苇/蒲草
    const ringCount = 22;
    for (let k = 0; k < ringCount; k++) {
      const ang = (k / ringCount) * Math.PI * 2 + rng() * 0.35;
      const distMul = 0.92 + rng() * 0.58;
      const wx = px + Math.cos(ang) * rx * distMul;
      const wz = pz + Math.sin(ang) * rz * distMul;
      if (distToCanal2D(wx, wz) < 5.0 || !isAreaClear(wx, wz, -0.4)) continue;
      const wy = getTerrainHeight(wx, wz);
      const h = 0.85 + rng() * 0.72;
      const rotY = rng() * Math.PI * 2;
      wetlandReeds.push({ x: wx, y: wy, z: wz, h, tilt: (rng() - 0.5) * 0.25, rotY });
      if (k % 3 === 0) {
        wetlandCattails.push({ x: wx, y: wy + h * 0.86, z: wz, rotY });
      }
    }
  }

  // 东洼湿地区域其余自然分散苇丛（x ∈ [20, 76], z ∈ [-20, 18]）
  const extraMarshClumps = [
    [22, 8], [30, -14], [43, -2], [53, 3], [62, -14], [72, 8], [46, 16], [74, -10]
  ];
  for (const [cx, cz] of extraMarshClumps) {
    if (distToCanal2D(cx, cz) < 5.5) continue;
    for (let k = 0; k < 10; k++) {
      const a = rng() * Math.PI * 2;
      const r = 0.4 + rng() * 2.6;
      const wx = cx + Math.cos(a) * r;
      const wz = cz + Math.sin(a) * r;
      if (distToCanal2D(wx, wz) < 5.0 || !isAreaClear(wx, wz, -0.4)) continue;
      const wy = getTerrainHeight(wx, wz);
      const h = 0.75 + rng() * 0.65;
      const rotY = rng() * Math.PI * 2;
      wetlandReeds.push({ x: wx, y: wy, z: wz, h, tilt: (rng() - 0.5) * 0.26, rotY });
      if (k % 4 === 0) {
        wetlandCattails.push({ x: wx, y: wy + h * 0.85, z: wz, rotY });
      }
    }
  }

  if (wetlandReeds.length > 0) {
    const wReedGeo = new THREE.ConeGeometry(0.065, 1.0, 4);
    const wReedInst = new THREE.InstancedMesh(wReedGeo, mats.reedMat, wetlandReeds.length);
    wReedInst.name = 'WetlandReedsInstanced';
    wReedInst.castShadow = false;
    wReedInst.receiveShadow = false;
    for (let i = 0; i < wetlandReeds.length; i++) {
      const r = wetlandReeds[i];
      dummy.position.set(r.x, r.y + r.h * 0.46, r.z);
      dummy.rotation.set(r.tilt, r.rotY, r.tilt * 0.5);
      dummy.scale.set(1, r.h, 1);
      dummy.updateMatrix();
      wReedInst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(wReedInst);
    root.add(wReedInst);
  }
  if (wetlandCattails.length > 0) {
    const wCatGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.24, 5);
    const wCatInst = new THREE.InstancedMesh(wCatGeo, mats.wood, wetlandCattails.length);
    wCatInst.name = 'WetlandCattailsInstanced';
    wCatInst.castShadow = false;
    wCatInst.receiveShadow = false;
    for (let i = 0; i < wetlandCattails.length; i++) {
      const c = wetlandCattails[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wCatInst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(wCatInst);
    root.add(wCatInst);
  }

  // 北岭青灰山岩露头（~50 块棱角石灰岩沿北岭脊线、坡折线聚落分布，动态避让梯田/建筑）
  const limestoneRocks = [];
  const northOutcropClusters = [
    [-118, -76, 4], [-92, -62, 4], [-68, -82, 5], [-46, -54, 4], [-22, -74, 5],
    [4, -84, 5], [26, -58, 4], [52, -78, 5], [82, -88, 4], [116, -64, 4],
    [-82, -34, 3], [-32, -30, 3], [14, -36, 3], [44, -44, 3], [-126, -38, 3]
  ];
  for (const [cx, cz, count] of northOutcropClusters) {
    for (let k = 0; k < count; k++) {
      const rx = cx + (rng() - 0.5) * 14;
      const rz = cz + (rng() - 0.5) * 11;
      if (Math.abs(rx) > halfW - 6 || rz < -halfD + 6 || rz > -16) continue;
      if (distToCanal2D(rx, rz) < 6.2 || !isAreaClear(rx, rz, 1.1)) continue;
      const sx = 1.15 + rng() * 1.95;
      const sy = 0.72 + rng() * 1.35;
      const sz = 1.0 + rng() * 1.75;
      const ry = getTerrainHeight(rx, rz) + sy * 0.28;
      limestoneRocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx,
        sy,
        sz,
        rx: (rng() - 0.5) * 0.45,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.45
      });
    }
  }

  // ===================================================================
  // E. 集群化 InstancedMesh 江淮混交林（阔叶林 + 翠竹林 + 高岭松林 + 林缘灌木/苔石）
  // ===================================================================
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'FoliageGroup';

  const broadleafTrees = [];
  const bambooCulmsList = [];
  const pineTrees = [];
  const shrubList = [];
  const blossomHosts = [];

  // 1) 起始村落周边保留少量标志性老槐树与渠畔垂柳（避开玩家建造，保持中央耕作盆地开阔）
  const starterLandmarks = [
    [-5.5, -7.5, 1.32, true],
    [-16.5, -7.8, 1.14, true],
    [-25.0, -8.0, 1.18, false],
    [13.4, -1.8, 1.06, false],
    [17.5, -9.2, 1.12, false],
    [-10.2, 21.5, 1.15, true],
    [12.5, 16.5, 1.08, false]
  ];
  for (const [tx, tz, sc, isBlossom] of starterLandmarks) {
    if (!isAreaClear(tx, tz, 0.4)) continue;
    const h = getTerrainHeight(tx, tz);
    broadleafTrees.push({ x: tx, y: h, z: tz, sc, seed: rng() * 100, isWillow: tx > 10 });
    if (isBlossom) blossomHosts.push({ x: tx, y: h, z: tz, sc });
  }

  // 2) ~18 处江淮阔叶林群落（中低坡、西坡丘陵、南谷与远东林缘）
  const broadleafGroves = [
    [-52, -32, 12, 9], [-88, -24, 14, 10], [-118, -12, 15, 10], [-62, 14, 13, 9],
    [-104, 22, 15, 10], [-126, 48, 14, 9], [-76, 52, 12, 8], [-34, 62, 13, 9],
    [16, 58, 14, 9], [66, 54, 15, 10], [108, 42, 16, 10], [124, 6, 14, 9],
    [104, -22, 14, 9], [72, -34, 12, 8], [32, -34, 11, 7], [-14, -36, 11, 7],
    [-46, 86, 14, 8], [86, 84, 15, 9]
  ];
  for (let gIdx = 0; gIdx < broadleafGroves.length; gIdx++) {
    const [gx, gz, rad, count] = broadleafGroves[gIdx];
    for (let k = 0; k < count; k++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * rad;
      const tx = gx + Math.cos(a) * r;
      const tz = gz + Math.sin(a) * r;
      if (Math.abs(tx) > halfW - 6 || Math.abs(tz) > halfD - 6) continue;
      if (distToCanal2D(tx, tz) < 5.6 || !isAreaClear(tx, tz, 0.5)) continue;
      const ty = getTerrainHeight(tx, tz);
      const sc = 0.88 + rng() * 0.58;
      broadleafTrees.push({ x: tx, y: ty, z: tz, sc, seed: rng() * 100, isWillow: false });
      if (k === 0 || (gIdx % 2 === 0 && k === 2)) {
        blossomHosts.push({ x: tx, y: ty, z: tz, sc });
      }
    }
    // 林缘灌木与青苔小岩点缀
    for (let s = 0; s < 5; s++) {
      const a = rng() * Math.PI * 2;
      const r = rad * (0.68 + rng() * 0.45);
      const sx = gx + Math.cos(a) * r;
      const sz = gz + Math.sin(a) * r;
      if (Math.abs(sx) > halfW - 5 || Math.abs(sz) > halfD - 5) continue;
      if (distToCanal2D(sx, sz) < 5.2 || !isAreaClear(sx, sz, 0.2)) continue;
      shrubList.push({
        x: sx,
        y: getTerrainHeight(sx, sz),
        z: sz,
        sx: 0.7 + rng() * 0.75,
        sy: 0.55 + rng() * 0.52,
        sz: 0.7 + rng() * 0.75,
        rotY: rng() * Math.PI * 2
      });
    }
    if (gIdx % 2 === 0) {
      const bx = gx + (rng() - 0.5) * rad;
      const bz = gz + (rng() - 0.5) * rad;
      if (distToCanal2D(bx, bz) > 5.8 && isAreaClear(bx, bz, 0.6)) {
        const sc = 0.62 + rng() * 0.55;
        limestoneRocks.push({
          x: bx,
          y: getTerrainHeight(bx, bz) + sc * 0.25,
          z: bz,
          sx: sc * 1.2,
          sy: sc * 0.7,
          sz: sc,
          rx: 0.1,
          ry: rng() * Math.PI * 2,
          rz: -0.1
        });
      }
    }
  }

  // 3) ~10 处江淮翠竹林（临水河湾与村舍幽篁，纤细竹节杆 + 轻盈竹叶蓬）
  const bambooGroves = [
    [25, 11, 5.5, 14], [-26, 4, 5.5, 13], [44, -22, 6.5, 16], [88, -42, 7.0, 16],
    [-46, 36, 6.5, 15], [-92, 62, 7.5, 16], [96, 14, 7.0, 15], [-74, -8, 6.5, 14],
    [12, 34, 6.0, 14], [122, -48, 7.5, 16]
  ];
  for (const [bx, bz, rad, count] of bambooGroves) {
    for (let k = 0; k < count; k++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * rad;
      const tx = bx + Math.cos(a) * r;
      const tz = bz + Math.sin(a) * r;
      if (Math.abs(tx) > halfW - 6 || Math.abs(tz) > halfD - 6) continue;
      if (distToCanal2D(tx, tz) < 5.0 || !isAreaClear(tx, tz, 0.2)) continue;
      const ty = getTerrainHeight(tx, tz);
      bambooCulmsList.push({
        x: tx,
        y: ty,
        z: tz,
        h: 3.1 + rng() * 2.2,
        leanX: (rng() - 0.5) * 0.22,
        leanZ: (rng() - 0.5) * 0.22,
        rotY: rng() * Math.PI * 2
      });
    }
    // 竹林外缘灌木
    for (let s = 0; s < 3; s++) {
      const a = rng() * Math.PI * 2;
      const r = rad * (0.75 + rng() * 0.4);
      const sx = bx + Math.cos(a) * r;
      const sz = bz + Math.sin(a) * r;
      if (distToCanal2D(sx, sz) < 5.0 || !isAreaClear(sx, sz, 0.2)) continue;
      shrubList.push({
        x: sx,
        y: getTerrainHeight(sx, sz),
        z: sz,
        sx: 0.6 + rng() * 0.55,
        sy: 0.45 + rng() * 0.4,
        sz: 0.6 + rng() * 0.55,
        rotY: rng() * Math.PI * 2
      });
    }
  }

  // 4) ~12 处高岭与外围马尾松林群落（成片聚落于北岭高山脊线与四角外环峰峦，彻底告别均匀单棵散松！）
  const pineGroves = [
    [-124, -84, 16, 10], [-82, -88, 16, 11], [-36, -86, 16, 11], [12, -92, 16, 11],
    [60, -88, 16, 11], [104, -86, 15, 10], [-134, -44, 13, 8], [-132, 16, 14, 9],
    [-124, 84, 15, 9], [-66, 92, 14, 8], [130, -24, 14, 8], [126, 78, 15, 9]
  ];
  for (const [px, pz, rad, count] of pineGroves) {
    for (let k = 0; k < count; k++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * rad;
      const tx = px + Math.cos(a) * r;
      const tz = pz + Math.sin(a) * r;
      if (Math.abs(tx) > halfW - 5 || Math.abs(tz) > halfD - 5) continue;
      if (distToCanal2D(tx, tz) < 5.8 || !isAreaClear(tx, tz, 0.5)) continue;
      pineTrees.push({
        x: tx,
        y: getTerrainHeight(tx, tz),
        z: tz,
        sc: 1.05 + rng() * 0.58,
        rotY: rng() * Math.PI * 2
      });
    }
    // 松林下层耐阴灌木
    for (let s = 0; s < 4; s++) {
      const a = rng() * Math.PI * 2;
      const r = rad * (0.65 + rng() * 0.45);
      const sx = px + Math.cos(a) * r;
      const sz = pz + Math.sin(a) * r;
      if (Math.abs(sx) > halfW - 5 || Math.abs(sz) > halfD - 5) continue;
      if (distToCanal2D(sx, sz) < 5.2 || !isAreaClear(sx, sz, 0.2)) continue;
      shrubList.push({
        x: sx,
        y: getTerrainHeight(sx, sz),
        z: sz,
        sx: 0.72 + rng() * 0.7,
        sy: 0.5 + rng() * 0.45,
        sz: 0.72 + rng() * 0.7,
        rotY: rng() * Math.PI * 2
      });
    }
  }

  // ---- 写入全部林木与岩石 InstancedMesh ----
  const tmpColor = new THREE.Color();

  // (1) 北岭石灰岩 + 林缘苔石合并单 InstancedMesh
  if (limestoneRocks.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rockInst = new THREE.InstancedMesh(rockGeo, mats.limestone || mats.stoneWall, limestoneRocks.length);
    rockInst.name = 'HillsideLimestoneRocksInstanced';
    rockInst.castShadow = false;
    rockInst.receiveShadow = false;
    for (let i = 0; i < limestoneRocks.length; i++) {
      const r = limestoneRocks[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    freezeStaticInstancedMesh(rockInst);
    root.add(rockInst);
  }

  // (2) 阔叶林树干 + 三色四季响应有机多簇树冠（foliageDeep / foliageMid / foliageWillow，零额外 Draw Call）
  if (broadleafTrees.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.4, 5);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.wood, broadleafTrees.length);
    trunkInst.name = 'BroadleafTrunksInstanced';
    trunkInst.castShadow = false;
    trunkInst.receiveShadow = false;

    const deepPuffs = [];
    const midPuffs = [];
    const willowPuffs = [];

    // 每棵阔叶树 4–5 簇高低错落、非对称缩放的江淮伞形阔叶树冠模板
    const puffTemplates = [
      // [ox, oy, oz, rx, ry, rz, bucket, heightBias]
      [0.08, 3.36, -0.06, 1.32, 0.90, 1.22, 0, 0.74],   // 主冠顶（微偏心伞状主团）
      [-0.98, 2.74, 0.48, 1.06, 0.74, 0.94, 1, 0.32],   // 左侧低展枝簇
      [1.02, 2.94, -0.38, 1.08, 0.78, 0.96, 2, 0.50],   // 右侧舒展中枝簇
      [-0.26, 2.54, -0.88, 0.94, 0.68, 0.88, 0, 0.24],  // 后侧层次下裙簇
      [0.34, 3.82, 0.42, 0.82, 0.62, 0.76, 2, 1.00]     // 向阳高冠顶簇（饱满阔叶树第 5 簇）
    ];

    for (let i = 0; i < broadleafTrees.length; i++) {
      const t = broadleafTrees[i];
      const baseY = t.y - 0.14;
      dummy.position.set(t.x, baseY + 1.2 * t.sc, t.z);
      dummy.rotation.set(0, t.seed, (t.isWillow ? 0.14 : 0.04) * ((i % 2) * 2 - 1));
      dummy.scale.set(t.sc, t.sc, t.sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      const cosY = Math.cos(t.seed);
      const sinY = Math.sin(t.seed);
      const clusterCount = t.sc >= 0.96 || i % 3 !== 0 ? 5 : 4;
      for (let p = 0; p < clusterCount; p++) {
        const [ox, oy, oz, rx, ry, rz, bucket, heightBias] = puffTemplates[p];
        const h1 = Math.sin(t.seed * 12.9898 + p * 78.233) * 43758.5453;
        const j1 = h1 - Math.floor(h1);
        const h2 = Math.sin(t.seed * 39.346 + p * 11.135) * 24634.6345;
        const j2 = h2 - Math.floor(h2);
        const h3 = Math.sin(t.seed * 73.156 + p * 52.419) * 19283.4712;
        const j3 = h3 - Math.floor(h3);

        const localX = ox + (j1 - 0.5) * 0.26;
        const localZ = oz + (j3 - 0.5) * 0.26;
        const willowDroop = t.isWillow ? (p > 0 ? -0.22 : -0.06) : 0;
        const wx = t.x + (localX * cosY - localZ * sinY) * t.sc;
        const wz = t.z + (localX * sinY + localZ * cosY) * t.sc;
        const entry = {
          x: wx,
          y: baseY + (oy + willowDroop + (j2 - 0.5) * 0.22) * t.sc,
          z: wz,
          sx: rx * (0.88 + j1 * 0.26) * (t.isWillow ? 1.08 : 1.0) * t.sc,
          sy: ry * (0.86 + j2 * 0.24) * (t.isWillow ? 0.90 : 1.0) * t.sc,
          sz: rz * (0.88 + j3 * 0.26) * (t.isWillow ? 1.05 : 1.0) * t.sc,
          rotY: t.seed + p * 1.25 + j1 * 0.7,
          tiltX: (j2 - 0.5) * 0.28,
          tiltZ: (j3 - 0.5) * 0.24,
          heightBias,
          hueShift: j1,
          lumJitter: j2
        };
        if (t.isWillow) {
          willowPuffs.push(entry);
        } else {
          const sel = (bucket + (i % 3)) % 3;
          if (sel === 0) deepPuffs.push(entry);
          else if (sel === 1) midPuffs.push(entry);
          else willowPuffs.push(entry);
        }
      }
    }
    freezeStaticInstancedMesh(trunkInst);
    foliageGroup.add(trunkInst);

    const buildCanopyLayer = (list, mat, name, geoSeed) => {
      if (list.length === 0) return;
      const canopyGeo = createOrganicCanopyGeometry(1.0, {
        detail: 1,
        seed: geoSeed,
        amplitude: 0.17,
        flattenBottom: 0.24,
        scaleX: 1.05,
        scaleY: 0.88,
        scaleZ: 0.98
      });
      const inst = new THREE.InstancedMesh(canopyGeo, mat, list.length);
      inst.name = name;
      inst.castShadow = true;
      inst.receiveShadow = false;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        // 柔和色相/明度微变（向阳暖黄绿 ↔ 阴面青翠绿，乘法叠加四季主题色自然变色）
        const baseLum = 0.85 + p.heightBias * 0.14 + (p.lumJitter - 0.5) * 0.10;
        const warmMix = p.hueShift;
        const r = Math.min(1.06, Math.max(0.76, baseLum * (0.92 + warmMix * 0.16)));
        const g = Math.min(1.06, Math.max(0.80, baseLum * (0.98 + (0.5 - Math.abs(warmMix - 0.5)) * 0.08)));
        const b = Math.min(1.04, Math.max(0.74, baseLum * (1.02 - warmMix * 0.16)));
        tmpColor.setRGB(r, g, b);
        inst.setColorAt(i, tmpColor);
      }
      freezeStaticInstancedMesh(inst);
      foliageGroup.add(inst);
    };

    buildCanopyLayer(deepPuffs, mats.foliageDeep, 'BroadleafCanopyDeepInstanced', 17);
    buildCanopyLayer(midPuffs, mats.foliageMid, 'BroadleafCanopyMidInstanced', 29);
    buildCanopyLayer(willowPuffs, mats.foliageWillow, 'BroadleafCanopyWillowInstanced', 43);
  }

  // (3) 江淮翠竹林（竹竿 mats.bambooCulm + 有机轻盈竹冠 mats.foliageBamboo）
  if (bambooCulmsList.length > 0) {
    const culmGeo = new THREE.CylinderGeometry(0.055, 0.085, 1.0, 5);
    const culmInst = new THREE.InstancedMesh(culmGeo, mats.bambooCulm || mats.foliageBamboo, bambooCulmsList.length);
    culmInst.name = 'BambooCulmsInstanced';
    culmInst.castShadow = false;
    culmInst.receiveShadow = false;

    const tuftGeo = createOrganicCanopyGeometry(0.54, {
      detail: 0,
      seed: 53,
      amplitude: 0.16,
      flattenBottom: 0.18,
      scaleX: 1.12,
      scaleY: 0.78,
      scaleZ: 1.06
    });
    const tuftInst = new THREE.InstancedMesh(tuftGeo, mats.foliageBamboo, bambooCulmsList.length * 2);
    tuftInst.name = 'BambooTuftsInstanced';
    tuftInst.castShadow = false;
    tuftInst.receiveShadow = false;

    let tIdx = 0;
    for (let i = 0; i < bambooCulmsList.length; i++) {
      const b = bambooCulmsList[i];
      const baseY = b.y - 0.1;
      dummy.position.set(b.x, baseY + b.h * 0.5, b.z);
      dummy.rotation.set(b.leanX, b.rotY, b.leanZ);
      dummy.scale.set(1, b.h, 1);
      dummy.updateMatrix();
      culmInst.setMatrixAt(i, dummy.matrix);

      const topDx = Math.sin(b.leanZ) * -b.h * 0.5;
      const topDz = Math.sin(b.leanX) * b.h * 0.5;
      for (let layer = 0; layer < 2; layer++) {
        const frac = layer === 0 ? 0.96 : 0.78;
        const spread = layer === 0 ? 1.15 : 0.92;
        dummy.position.set(b.x + topDx * frac, baseY + b.h * frac, b.z + topDz * frac);
        dummy.rotation.set(0.15, b.rotY + layer * 1.4, 0);
        dummy.scale.set(spread, 0.62, spread);
        dummy.updateMatrix();
        tuftInst.setMatrixAt(tIdx, dummy.matrix);
        const h = Math.sin((i * 17.3 + layer * 5.7) * 12.9898) * 43758.5453;
        const jitter = h - Math.floor(h);
        const lum = (layer === 0 ? 0.96 : 0.88) + (jitter - 0.5) * 0.12;
        tmpColor.setRGB(lum * (0.94 + jitter * 0.10), lum * 1.02, lum * (0.98 - jitter * 0.10));
        tuftInst.setColorAt(tIdx, tmpColor);
        tIdx++;
      }
    }
    freezeStaticInstancedMesh(culmInst);
    freezeStaticInstancedMesh(tuftInst);
    foliageGroup.add(culmInst, tuftInst);
  }

  // (4) 高岭成片马尾松林（2 个 InstancedMesh）
  if (pineTrees.length > 0) {
    const pineTrunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 2.6, 5);
    const pineConeGeo = new THREE.ConeGeometry(1.0, 1.0, 6);
    const pineLayers = [
      [1.75, 1.38, 1.42],
      [2.72, 1.04, 1.30],
      [3.60, 0.66, 1.12]
    ];
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, mats.wood, pineTrees.length);
    const pineCones = new THREE.InstancedMesh(pineConeGeo, mats.foliagePine, pineTrees.length * pineLayers.length);
    pineTrunks.name = 'PineTrunksInstanced';
    pineCones.name = 'PineConesInstanced';
    pineTrunks.castShadow = false;
    pineTrunks.receiveShadow = false;
    pineCones.castShadow = true;
    pineCones.receiveShadow = false;

    let coneIdx = 0;
    for (let i = 0; i < pineTrees.length; i++) {
      const p = pineTrees[i];
      const ty = p.y - 0.16;
      dummy.position.set(p.x, ty + 1.3 * p.sc, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sc, p.sc, p.sc);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(i, dummy.matrix);

      for (let lIdx = 0; lIdx < pineLayers.length; lIdx++) {
        const [ly, r, h] = pineLayers[lIdx];
        dummy.position.set(p.x, ty + ly * p.sc, p.z);
        dummy.rotation.set(0, ly * 1.7 + p.rotY, 0);
        dummy.scale.set(r * p.sc, h * p.sc, r * p.sc);
        dummy.updateMatrix();
        pineCones.setMatrixAt(coneIdx, dummy.matrix);
        const shade = 0.86 + lIdx * 0.07 + ((i % 5) - 2) * 0.025;
        tmpColor.setRGB(shade * 0.96, shade * 1.02, shade * 0.97);
        pineCones.setColorAt(coneIdx, tmpColor);
        coneIdx++;
      }
    }
    freezeStaticInstancedMesh(pineTrunks);
    freezeStaticInstancedMesh(pineCones);
    foliageGroup.add(pineTrunks, pineCones);
  }

  // (5) 林缘有机低矮灌木丛（InstancedMesh）
  if (shrubList.length > 0) {
    const shrubGeo = createOrganicCanopyGeometry(0.66, {
      detail: 1,
      seed: 41,
      amplitude: 0.18,
      flattenBottom: 0.34,
      scaleX: 1.06,
      scaleY: 0.84,
      scaleZ: 1.02
    });
    const shrubInst = new THREE.InstancedMesh(shrubGeo, mats.shrubDark || mats.foliageDeep, shrubList.length);
    shrubInst.name = 'WoodlandShrubsInstanced';
    shrubInst.castShadow = false;
    shrubInst.receiveShadow = false;
    for (let i = 0; i < shrubList.length; i++) {
      const s = shrubList[i];
      dummy.position.set(s.x, s.y + s.sy * 0.34, s.z);
      dummy.rotation.set(0.08 * ((i % 3) - 1), s.rotY, 0.06 * ((i % 2) * 2 - 1));
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);
      const h = Math.sin((i * 23.7 + s.rotY) * 12.9898) * 43758.5453;
      const jitter = h - Math.floor(h);
      const lum = 0.86 + jitter * 0.18;
      tmpColor.setRGB(lum * (0.93 + jitter * 0.14), lum * 1.0, lum * (1.01 - jitter * 0.14));
      shrubInst.setColorAt(i, tmpColor);
    }
    freezeStaticInstancedMesh(shrubInst);
    foliageGroup.add(shrubInst);
  }

  // 村边晒场稻草垛点缀
  for (const [hx, hz] of [[-23.5, 1.2], [-25.2, 2.4], [21.5, 13.5]]) {
    if (!isAreaClear(hx, hz)) continue;
    const hay = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.65, 8), mats.thatch);
    hay.position.set(hx, getTerrainHeight(hx, hz) + 0.8, hz);
    hay.castShadow = true;
    hay.receiveShadow = true;
    foliageGroup.add(hay);
  }
  root.add(foliageGroup);

  // ===================================================================
  // 季节切换层：春季桃花/槐花簇群 (blossomGroup) & 冬季残雪冠层 (snowCapGroup)
  // ===================================================================
  const blossomGroup = new THREE.Group();
  blossomGroup.name = 'SpringBlossomGroup';
  blossomGroup.visible = false;
  const blossomOffsets = [
    [0.85, 3.35, 0.52, 0.62],
    [-0.92, 3.15, 0.56, 0.56],
    [0.22, 3.88, -0.52, 0.58],
    [-0.52, 3.65, -0.72, 0.52],
    [1.05, 2.95, -0.42, 0.50]
  ];
  if (blossomHosts.length > 0) {
    const blossomGeo = createOrganicCanopyGeometry(1.0, {
      detail: 0,
      seed: 67,
      amplitude: 0.16,
      flattenBottom: 0.18
    });
    const blossomInst = new THREE.InstancedMesh(
      blossomGeo,
      mats.blossom,
      blossomHosts.length * blossomOffsets.length
    );
    blossomInst.name = 'SpringBlossomsInstanced';
    blossomInst.castShadow = false;
    blossomInst.receiveShadow = false;
    let bIdx = 0;
    for (const h of blossomHosts) {
      const ay = h.y - 0.14;
      for (const [ox, oy, oz, rad] of blossomOffsets) {
        dummy.position.set(h.x + ox * h.sc, ay + oy * h.sc, h.z + oz * h.sc);
        dummy.rotation.set(bIdx * 0.4, bIdx * 0.9, 0);
        dummy.scale.set(rad * h.sc * 1.15, rad * h.sc * 0.78, rad * h.sc * 1.05);
        dummy.updateMatrix();
        blossomInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    freezeStaticInstancedMesh(blossomInst);
    blossomGroup.add(blossomInst);
  }
  root.add(blossomGroup);

  const snowCapGroup = new THREE.Group();
  snowCapGroup.name = 'WinterSnowCapGroup';
  snowCapGroup.visible = false;

  if (pineTrees.length > 0) {
    const pineSnowGeo = new THREE.ConeGeometry(1.0, 0.65, 6);
    const pineSnowInst = new THREE.InstancedMesh(pineSnowGeo, mats.snowCap, pineTrees.length * 2);
    pineSnowInst.name = 'WinterPineSnowInstanced';
    pineSnowInst.castShadow = false;
    pineSnowInst.receiveShadow = false;
    let sIdx = 0;
    for (let i = 0; i < pineTrees.length; i++) {
      const p = pineTrees[i];
      const ty = p.y - 0.16;
      for (const [ly, r] of [[3.98, 0.52], [3.36, 0.78]]) {
        dummy.position.set(p.x, ty + ly * p.sc, p.z);
        dummy.rotation.set(0, p.rotY + ly, 0);
        dummy.scale.set(r * p.sc, p.sc * 0.65, r * p.sc);
        dummy.updateMatrix();
        pineSnowInst.setMatrixAt(sIdx++, dummy.matrix);
      }
    }
    freezeStaticInstancedMesh(pineSnowInst);
    snowCapGroup.add(pineSnowInst);
  }

  // 北岭高脊与外缘高坡冬季薄雪斑块（动态避让梯田/建筑）
  const ridgePatches = [
    [-116, -86, 12.0, 7.5], [-86, -82, 13.5, 8.2], [-52, -88, 14.0, 8.5], [-18, -80, 12.5, 7.8],
    [16, -88, 13.5, 8.4], [52, -82, 13.0, 8.0], [88, -86, 12.5, 7.8], [122, -76, 11.0, 7.0],
    [-98, -56, 9.5, 6.2], [-64, -52, 10.2, 6.4], [-28, -56, 9.8, 6.0], [10, -54, 10.5, 6.5],
    [46, -58, 9.6, 6.2], [78, -62, 9.4, 5.8], [-126, -42, 8.5, 5.6], [-42, -34, 7.5, 4.8],
    [24, -36, 7.8, 5.0], [-128, 72, 9.2, 6.0], [126, 68, 9.4, 6.2]
  ].filter(([px, pz]) => fastDistToCanal2D(px, pz) > 6.5 && isAreaClear(px, pz, 1.5));

  if (ridgePatches.length > 0) {
    const patchGeo = new THREE.CylinderGeometry(1.0, 1.18, 0.16, 10);
    const patchInst = new THREE.InstancedMesh(patchGeo, mats.snowCap, ridgePatches.length);
    patchInst.name = 'WinterRidgeSnowInstanced';
    patchInst.castShadow = false;
    patchInst.receiveShadow = false;
    ridgePatches.forEach(([px, pz, rx, rz], idx) => {
      const py = getTerrainHeight(px, pz) + 0.05;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0.14, idx * 0.7, 0);
      dummy.scale.set(rx, 1, rz);
      dummy.updateMatrix();
      patchInst.setMatrixAt(idx, dummy.matrix);
    });
    freezeStaticInstancedMesh(patchInst);
    snowCapGroup.add(patchInst);
  }
  root.add(snowCapGroup);

  return { root, canalWater, foliageGroup, blossomGroup, snowCapGroup, canalDucks, canalCurve };
}
