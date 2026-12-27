import * as THREE from 'three';
import { distToCanal2D, getTerrainHeight } from '../../data/terrainMath.js';
import { freezeStaticInstancedMesh, fastDistToCanal2D } from './terrainDiorama.js';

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

// ===================================================================
// E. 集群化 InstancedMesh 江淮混交林 + 季节桃花/残雪层
// ===================================================================
export function buildFoliageAndSeasonalLayers(
  root,
  mats,
  halfW,
  halfD,
  isAreaClear,
  rng,
  dummy,
  limestoneRocks
) {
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

  return { foliageGroup, blossomGroup, snowCapGroup };
}
