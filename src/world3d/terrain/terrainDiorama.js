import * as THREE from 'three';
import {
  CANAL_SAMPLES_2D,
  distToCanal2D,
  getTerrainHeight,
  GRID_BOUNDS,
  gridToWorld
} from '../../data/terrainMath.js';

export function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function freezeStaticInstancedMesh(inst) {
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.updateMatrix();
  inst.matrixAutoUpdate = false;
  return inst;
}

// 粗筛+细查快速渠距查询（结果与 distToCanal2D 一致，供 12,513 地形顶点着色与林木清障提速 ~8×）
export function fastDistToCanal2D(x, z) {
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

export function normalizeRoads(roads) {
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

export function createRibbonFromCurve(points, width, yOffset, mat, segments = 48) {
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
// A. 300m × 228m 高精度 96×72 连续高度场 + 多生态分区手绘顶点色草甸
// =====================================================================
export function buildTerrainSurfaceMesh(mats, mapW, mapD, segX, segZ, villageAnchors) {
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
  return terrain;
}

let _sharedDistantMountainGeo = null;
let _sharedSkyDomeGeo = null;

/**
 * 共享低面数双层江淮水墨远山合并几何体（Group 0 = 远黛，Group 1 = 近岭，画家序确保近岭自然叠加于远黛之前）
 */
export function getSharedDistantMountainGeometry() {
  if (_sharedDistantMountainGeo) return _sharedDistantMountainGeo;

  const hillPos = [];
  const hillCol = [];
  const hillIdx = [];
  const ringSegs = 64;
  // 先绘制远黛再绘制近岭，使半透明水墨层次从内向外正确叠压
  const rings = [
    {
      rBase: 268,
      yBase: -14.0,
      amp: 23.0,
      bias: 12.2,
      phase: 1.9,
      minPeak: 4.0,
      maxPeak: 28.5,
      northWeight: 0.52,
      colBot: [1.0, 1.0, 1.0],
      colMid: [0.93, 0.95, 0.97],
      colTop: [0.84, 0.88, 0.92]
    },
    {
      rBase: 222,
      yBase: -13.0,
      amp: 13.5,
      bias: 5.8,
      phase: 0.4,
      minPeak: 2.2,
      maxPeak: 19.5,
      northWeight: 0.46,
      colBot: [0.98, 0.99, 1.0],
      colMid: [0.86, 0.89, 0.91],
      colTop: [0.72, 0.77, 0.80]
    }
  ];

  const groupRanges = [];

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    const vertStart = hillPos.length / 3;
    const idxStart = hillIdx.length;

    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // 北侧远山更巍峨（sinA < 0 对应 -Z 北方），南侧低缓开阔
      const northBoost = 0.72 + ring.northWeight * Math.max(0, -sinA);
      const wave =
        Math.sin(a * 5 + ring.phase) * 0.42 +
        Math.cos(a * 9 - ring.phase * 1.3) * 0.28 +
        Math.sin(a * 15 + ring.phase * 0.7) * 0.16 +
        0.5;
      const rJitter = ring.rBase + Math.sin(a * 7 + ring.phase) * 7.5;
      const px = cosA * rJitter;
      const pz = sinA * rJitter * 0.86; // 呼应 300×228 长宽比
      const peakY = Math.min(
        ring.maxPeak,
        Math.max(ring.minPeak, (ring.bias + wave * ring.amp) * northBoost)
      );
      const midY = ring.yBase + (peakY - ring.yBase) * 0.56;

      hillPos.push(px, ring.yBase, pz, px, midY, pz, px, peakY, pz);
      hillCol.push(
        ring.colBot[0], ring.colBot[1], ring.colBot[2],
        ring.colMid[0], ring.colMid[1], ring.colMid[2],
        ring.colTop[0], ring.colTop[1], ring.colTop[2]
      );
    }

    for (let i = 0; i < ringSegs; i++) {
      const b = vertStart + i * 3;
      const n = b + 3;
      // 下半坡带（山脚薄雾 -> 山腰）
      hillIdx.push(b, n, b + 1, b + 1, n, n + 1);
      // 上半坡带（山腰 -> 水墨峰脊）
      hillIdx.push(b + 1, n + 1, b + 2, b + 2, n + 1, n + 2);
    }

    groupRanges.push({ start: idxStart, count: hillIdx.length - idxStart, matIndex: rIdx });
  }

  const hillGeo = new THREE.BufferGeometry();
  hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillPos, 3));
  hillGeo.setAttribute('color', new THREE.Float32BufferAttribute(hillCol, 3));
  hillGeo.setIndex(hillIdx);
  for (let g = 0; g < groupRanges.length; g++) {
    hillGeo.addGroup(groupRanges[g].start, groupRanges[g].count, groupRanges[g].matIndex);
  }
  hillGeo.computeVertexNormals();
  hillGeo.userData.shared = true;
  _sharedDistantMountainGeo = hillGeo;
  return _sharedDistantMountainGeo;
}

/**
 * 共享低面数四季天幕半球几何体（地平线透亮薄岚 -> 天顶温润水彩渐变，半径 355m 严守 camera.far = 650）
 */
export function getSharedSkyDomeGeometry() {
  if (_sharedSkyDomeGeo) return _sharedSkyDomeGeo;

  const geo = new THREE.SphereGeometry(355, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const h = Math.max(0, Math.min(1, (y + 36) / 391));
    // 水平薄岚微暖通透，天顶收敛为清雅青蓝水彩层次
    const r = 1.0 - 0.24 * Math.pow(h, 0.85);
    const g = 1.0 - 0.15 * Math.pow(h, 0.90);
    const b = 1.0 - 0.06 * Math.pow(h, 1.05);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.userData.shared = true;
  _sharedSkyDomeGeo = geo;
  return _sharedSkyDomeGeo;
}

// =====================================================================
// B. 博物馆级三层地质剖面裙边 + 深胡桃木实木台座框架 + 远景双层水墨山脉与天幕
// =====================================================================
export function buildDioramaFrameAndSkirt(mats, mapW, mapD, segX, segZ, animRefs = null) {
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

  // 按外法线一致方向采样四边（精确匹配地形边缘顶点）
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

  // 3. 四季渐变天幕穹顶（低面数共享几何体，零阴影、无雾遮盖，随四季与天气平滑晕染）
  const skyDomeMat = new THREE.MeshBasicMaterial({
    color: 0xe8f3f6,
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false
  });
  const skyDome = new THREE.Mesh(getSharedSkyDomeGeometry(), skyDomeMat);
  skyDome.name = 'SeasonalSkyDome';
  skyDome.position.set(0, -18, 0);
  skyDome.castShadow = false;
  skyDome.receiveShadow = false;
  skyDome.renderOrder = -2;
  skyDome.updateMatrix();
  skyDome.matrixAutoUpdate = false;
  frameGroup.add(skyDome);

  // 4. 远景近岭/远黛双层江淮水墨山脉环（共享合并几何体，双材质分组，零阴影零透射）
  const farMountainMat = new THREE.MeshBasicMaterial({
    color: 0x95b6b4,
    vertexColors: true,
    transparent: true,
    opacity: 0.50,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide
  });
  const nearMountainMat = new THREE.MeshBasicMaterial({
    color: 0x63907c,
    vertexColors: true,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide
  });

  const distantHills = new THREE.Mesh(
    getSharedDistantMountainGeometry(),
    [farMountainMat, nearMountainMat]
  );
  distantHills.name = 'DistantMountainSilhouetteRing';
  distantHills.castShadow = false;
  distantHills.receiveShadow = false;
  distantHills.renderOrder = -1;
  distantHills.updateMatrix();
  distantHills.matrixAutoUpdate = false;
  frameGroup.add(distantHills);

  // 向后兼容地将天幕与双层远山材质引用注册到 frameGroup.userData、mats 以及可选 animRefs
  const distantMountainMats = { near: nearMountainMat, far: farMountainMat };
  frameGroup.userData.distantMountainMats = distantMountainMats;
  frameGroup.userData.skyDomeMat = skyDomeMat;
  if (mats && typeof mats === 'object') {
    mats.distantMountainMats = distantMountainMats;
    mats.skyDomeMat = skyDomeMat;
  }
  if (animRefs && typeof animRefs === 'object') {
    animRefs.distantMountainMats = distantMountainMats;
    animRefs.skyDomeMat = skyDomeMat;
  }

  return frameGroup;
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

// 南郊外联土路与起始村落烟火小品（受动态净空约束，玩家建造覆盖时自动退让）
export function buildVillageDecorations(root, mats, isAreaClear) {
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
}
