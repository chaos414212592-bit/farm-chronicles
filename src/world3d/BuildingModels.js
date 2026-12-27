import * as THREE from 'three';
import { getEntityWorldPos, getTerrainHeight, createOrganicCanopyGeometry } from './TerrainAndFoliage.js';
import { getTileWorkers, getIdleVillagers, hasTech } from '../engine/simulation.js';
import { createSculptedVillager3D } from './VillagerModels3D.js';
import {
  buildMarketStallMesh,
  buildBrickKilnMesh,
  buildTractorStationMesh,
  addS2GhostMeshes
} from './buildings/s2Buildings.js';

// 通用辅助：双坡人字瓦顶（带出檐与屋脊）
function createGableRoof(w, h, d, roofMat, gableMat) {
  const g = new THREE.Group();
  const halfW = w / 2;
  const slopeLen = Math.hypot(halfW, h);
  const angle = Math.atan2(h, halfW);

  // 左右两面瓦坡
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.15, 0.14, d + 0.35), roofMat);
    panel.position.set(side * (halfW / 2), h / 2, 0);
    panel.rotation.z = -side * angle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
  }

  // 屋脊梁
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, d + 0.42), roofMat);
  ridge.position.set(0, h + 0.04, 0);
  ridge.castShadow = true;
  g.add(ridge);

  // 前后山墙三角面
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: d - 0.06, bevelEnabled: false });
  gableGeo.translate(0, 0, -(d - 0.06) / 2);
  const gable = new THREE.Mesh(gableGeo, gableMat);
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  return g;
}

function addShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addNoShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// 为使用 mats.grass（vertexColors: true）的田埂方块填充白色顶点色，兼容四季草地染色
function createVertexColoredBox(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  colors.fill(1.0);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// 精细 3D 老黄牛模型
export function createOxModel(mats) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(1.15, 0.58, 0.56), mats.oxBrown, 0, 0.62, 0);
  addShadowMesh(g, new THREE.BoxGeometry(0.45, 0.42, 0.42), mats.oxBrown, -0.68, 0.82, 0, 0, 0, 0.18);
  addShadowMesh(g, new THREE.BoxGeometry(0.24, 0.24, 0.34), mats.wood, -0.92, 0.72, 0);
  // 弯牛角
  addShadowMesh(g, new THREE.CylinderGeometry(0.03, 0.05, 0.3, 6), mats.whiteWall, -0.72, 1.08, -0.22, -0.45, 0, 0.2);
  addShadowMesh(g, new THREE.CylinderGeometry(0.03, 0.05, 0.3, 6), mats.whiteWall, -0.72, 1.08, 0.22, 0.45, 0, 0.2);
  // 四条腿
  for (const [lx, lz] of [[-0.4, -0.18], [-0.4, 0.18], [0.42, -0.18], [0.42, 0.18]]) {
    addShadowMesh(g, new THREE.BoxGeometry(0.14, 0.44, 0.14), mats.wood, lx, 0.22, lz);
  }
  return g;
}

// 精细 3D 肥猪模型
export function createPigModel(mats, scale = 1) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(0.76, 0.42, 0.42), mats.pigPink, 0, 0.36, 0);
  addShadowMesh(g, new THREE.BoxGeometry(0.3, 0.28, 0.32), mats.pigPink, -0.45, 0.38, 0);
  addShadowMesh(g, new THREE.CylinderGeometry(0.09, 0.1, 0.1, 6), mats.pigPink, -0.62, 0.33, 0, 0, 0, Math.PI / 2);
  for (const [lx, lz] of [[-0.24, -0.13], [-0.24, 0.13], [0.24, -0.13], [0.24, 0.13]]) {
    addShadowMesh(g, new THREE.BoxGeometry(0.1, 0.22, 0.1), mats.pigPink, lx, 0.11, lz);
  }
  g.scale.setScalar(scale);
  return g;
}

// 9 点地形采样（中心 + 4 旋转角点 + 4 边中点），返回相对 baseY 的最低地形差
function sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d) {
  if (typeof worldX !== 'number' || typeof worldZ !== 'number' || typeof baseY !== 'number') {
    return 0;
  }
  const cosR = Math.cos(rotY || 0);
  const sinR = Math.sin(rotY || 0);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const pts = [
    [0, 0],
    [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd],
    [0, -hd], [0, hd], [-hw, 0], [hw, 0]
  ];
  let minRel = 0;
  for (let i = 0; i < pts.length; i++) {
    const lx = pts[i][0];
    const lz = pts[i][1];
    const wx = worldX + lx * cosR + lz * sinR;
    const wz = worldZ - lx * sinR + lz * cosR;
    const rel = getTerrainHeight(wx, wz) - baseY;
    if (rel < minRel) minRel = rel;
  }
  return minRel;
}

// 通用自适应深埋挡土台基 + 压顶线脚 + 可选石砌入口台阶（杜绝任何坡地/河岸悬空角）
function buildAdaptiveFoundation(
  g,
  {
    w,
    d,
    topH,
    baseY = 0,
    worldX = 0,
    worldZ = 0,
    rotY = 0,
    scaleY = 1,
    topMat,
    skirtMat,
    corniceMat = null,
    steps = null
  }
) {
  const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d);
  const invSY = scaleY > 0 && scaleY < 1 ? 1 / scaleY : 1;
  const skirtBottom = Math.min(-0.85, minTerrainRel * invSY - 0.45);
  const skirtH = Math.max(0.4, topH - skirtBottom);

  // 1. 实心深埋挡土基座（垂直中心 (topH + skirtBottom) / 2）
  addShadowMesh(
    g,
    new THREE.BoxGeometry(w, skirtH, d),
    skirtMat || topMat,
    0,
    (topH + skirtBottom) * 0.5,
    0
  );

  // 2. 利落压顶线脚（(w + 0.16) × 0.12 × (d + 0.16) @ y = topH - 0.05）
  const capMat = corniceMat || topMat || skirtMat;
  addShadowMesh(
    g,
    new THREE.BoxGeometry(w + 0.16, 0.12, d + 0.16),
    capMat,
    0,
    topH - 0.05,
    0
  );

  // 若内庭铺装材质与压顶线脚不同（如石砌包边 + 夯土院场），铺设齐平内庭顶面
  if (topMat && corniceMat && topMat !== corniceMat) {
    addNoShadowMesh(
      g,
      new THREE.BoxGeometry(Math.max(0.4, w - 0.12), 0.04, Math.max(0.4, d - 0.12)),
      topMat,
      0,
      topH,
      0
    );
  }

  // 3. 可选二级石砌入口台阶（深埋底墩，台阶在陡坡上同样绝不悬空）
  if (steps) {
    const sx = typeof steps.x === 'number' ? steps.x : 0;
    const sz = typeof steps.z === 'number' ? steps.z : d * 0.5 + 0.32;
    const sw = typeof steps.width === 'number' ? steps.width : 1.8;
    const stepMat = steps.mat || corniceMat || skirtMat || topMat;

    let stepMinRel = minTerrainRel;
    if (typeof worldX === 'number' && typeof worldZ === 'number') {
      const cosR = Math.cos(rotY || 0);
      const sinR = Math.sin(rotY || 0);
      const stepSamplePts = [
        [sx, sz + 0.35],
        [sx - sw * 0.5, sz + 0.35],
        [sx + sw * 0.5, sz + 0.35]
      ];
      for (let i = 0; i < stepSamplePts.length; i++) {
        const lx = stepSamplePts[i][0];
        const lz = stepSamplePts[i][1];
        const wx = worldX + lx * cosR + lz * sinR;
        const wz = worldZ - lx * sinR + lz * cosR;
        const rel = getTerrainHeight(wx, wz) - baseY;
        if (rel < stepMinRel) stepMinRel = rel;
      }
    }
    const stepBottom = Math.min(skirtBottom, stepMinRel * invSY - 0.45);

    const step1Top = topH * 0.68;
    const step1H = Math.max(0.25, step1Top - stepBottom);
    addShadowMesh(
      g,
      new THREE.BoxGeometry(sw, step1H, 0.40),
      stepMat,
      sx,
      (step1Top + stepBottom) * 0.5,
      sz - 0.14
    );

    const step2Top = topH * 0.34;
    const step2H = Math.max(0.20, step2Top - stepBottom);
    addShadowMesh(
      g,
      new THREE.BoxGeometry(sw + 0.16, step2H, 0.40),
      stepMat,
      sx,
      (step2Top + stepBottom) * 0.5,
      sz + 0.22
    );
  }

  return { topH, skirtBottom, minTerrainRel };
}

// ========== 1. 大队部 / 村委服务中心（Lv.1 → Lv.2 → Lv.3）==========
function buildHQ(mats, level, state, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.44;
  const deltaY = topH - 0.32;

  // 自适应深埋青石院落台基 + 压顶线脚 + 门前石阶
  buildAdaptiveFoundation(g, {
    w: 8.2,
    d: 6.8,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    scaleY: 0.96,
    topMat: mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneRoad || mats.stoneWall,
    steps: { x: 0, z: 6.8 / 2 + 0.32, width: 2.2 }
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  const registerChimney = (lx, ly, lz) => {
    if (!animRefs || !animRefs.chimneys) return;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const sx = lx * 0.93;
    const sz = lz * 0.86;
    animRefs.chimneys.push({
      x: worldX + sx * cosR + sz * sinR,
      y: baseY + (ly + deltaY) * 0.96,
      z: worldZ - sx * sinR + sz * cosR
    });
  };

  if (level === 1) {
    // Lv.1：1960s 红砖红瓦生产大队部 + 砖砌门楼 + 村头大喇叭 + 红灯笼 + 砖烟囱
    addShadowMesh(upper, new THREE.BoxGeometry(5.6, 2.35, 3.2), mats.redBrick, -0.4, 1.48, -1.1);
    const roof = createGableRoof(6.2, 1.35, 3.5, mats.redTile, mats.redBrick);
    roof.position.set(-0.4, 2.65, -1.1);
    upper.add(roof);

    // 砖烟囱（炊烟袅袅）
    addShadowMesh(upper, new THREE.BoxGeometry(0.46, 1.45, 0.46), mats.redBrick, 1.55, 3.45, -1.85);
    addShadowMesh(upper, new THREE.BoxGeometry(0.58, 0.14, 0.58), mats.stoneWall, 1.55, 4.2, -1.85);
    registerChimney(1.55, 4.35, -1.85);

    // 门廊与标语牌
    addShadowMesh(upper, new THREE.BoxGeometry(1.15, 1.65, 0.12), mats.wood, -0.4, 1.15, 0.52);
    addShadowMesh(upper, new THREE.BoxGeometry(3.2, 0.34, 0.1), mats.redFlag, -0.4, 2.38, 0.54);
    for (const wx of [-2.1, 1.3]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.95, 0.85, 0.12), mats.glass, wx, 1.45, 0.52);
      addShadowMesh(upper, new THREE.BoxGeometry(1.05, 0.1, 0.18), mats.whiteWall, wx, 1.0, 0.54);
    }
    // 侧配房与低矮红砖院墙
    addShadowMesh(upper, new THREE.BoxGeometry(2.1, 1.55, 2.0), mats.redBrick, 2.85, 1.08, -0.4);
    const sideRoof = createGableRoof(2.35, 0.65, 2.2, mats.redTile, mats.redBrick);
    sideRoof.position.set(2.85, 1.85, -0.4);
    upper.add(sideRoof);

    // 院墙、砖砌门楼拱梁与门墩红灯笼
    addShadowMesh(upper, new THREE.BoxGeometry(2.8, 1.05, 0.24), mats.redBrick, -2.6, 0.84, 3.15);
    addShadowMesh(upper, new THREE.BoxGeometry(2.8, 1.05, 0.24), mats.redBrick, 2.6, 0.84, 3.15);
    addShadowMesh(upper, new THREE.BoxGeometry(0.46, 1.85, 0.46), mats.redBrick, -1.15, 1.16, 3.15);
    addShadowMesh(upper, new THREE.BoxGeometry(0.46, 1.85, 0.46), mats.redBrick, 1.15, 1.16, 3.15);
    addShadowMesh(upper, new THREE.BoxGeometry(2.85, 0.36, 0.42), mats.redBrick, 0, 2.08, 3.15);
    addShadowMesh(upper, new THREE.BoxGeometry(3.15, 0.18, 0.64), mats.redTile, 0, 2.34, 3.15);

    // 门墩成对红灯笼（emissive，不投阴影）
    for (const lx of [-1.15, 1.15]) {
      const lantern = addNoShadowMesh(upper, new THREE.SphereGeometry(0.16, 8, 6), mats.lanternGlow, lx, 1.72, 3.45);
      lantern.scale.set(0.95, 1.22, 0.95);
      addNoShadowMesh(upper, new THREE.CylinderGeometry(0.08, 0.09, 0.05, 6), mats.gold, lx, 1.9, 3.45);
    }

    // 村口木杆大喇叭（时代地标）
    addShadowMesh(upper, new THREE.CylinderGeometry(0.05, 0.075, 4.1, 6), mats.wood, -3.25, 2.25, 1.35);
    addNoShadowMesh(upper, new THREE.ConeGeometry(0.22, 0.38, 8), mats.steel, -3.02, 4.05, 1.48, 0.25, 0, -1.2);
    addNoShadowMesh(upper, new THREE.ConeGeometry(0.22, 0.38, 8), mats.steel, -3.48, 3.92, 1.22, -0.2, 0, 1.25);

    // 黑板宣传栏
    addShadowMesh(upper, new THREE.BoxGeometry(1.5, 0.95, 0.12), mats.darkMetal, -2.4, 1.15, 1.8);
    addShadowMesh(upper, new THREE.BoxGeometry(1.65, 0.14, 0.32), mats.redTile, -2.4, 1.68, 1.8);
  } else if (level === 2) {
    // Lv.2：80-90s 二层青砖白墙村委楼 + 瓦片腰檐 + 门前台阶 + 砖烟囱
    addShadowMesh(upper, new THREE.BoxGeometry(6.4, 3.9, 3.6), mats.whiteWall, -0.2, 2.25, -0.9);
    addShadowMesh(upper, new THREE.BoxGeometry(6.5, 1.2, 3.7), mats.greyBrick, -0.2, 0.9, -0.9);
    const roof = createGableRoof(7.0, 1.4, 3.9, mats.greyTile, mats.whiteWall);
    roof.position.set(-0.2, 4.2, -0.9);
    upper.add(roof);

    // 二层腰檐瓦带
    addShadowMesh(upper, new THREE.BoxGeometry(6.9, 0.14, 0.68), mats.greyTile, -0.2, 2.34, 1.14, 0.22, 0, 0);
    addShadowMesh(upper, new THREE.BoxGeometry(0.56, 0.14, 4.0), mats.greyTile, -3.55, 2.34, -0.9, 0, 0, 0.22);
    addShadowMesh(upper, new THREE.BoxGeometry(0.56, 0.14, 4.0), mats.greyTile, 3.15, 2.34, -0.9, 0, 0, -0.22);

    // 门前三级青石台阶
    addShadowMesh(upper, new THREE.BoxGeometry(2.6, 0.14, 0.95), mats.stoneWall, -0.2, 0.38, 1.45);
    addShadowMesh(upper, new THREE.BoxGeometry(2.4, 0.14, 0.65), mats.stoneWall, -0.2, 0.5, 1.32);
    addShadowMesh(upper, new THREE.BoxGeometry(2.2, 0.14, 0.38), mats.stoneWall, -0.2, 0.62, 1.18);

    // 屋顶青砖烟囱
    addShadowMesh(upper, new THREE.BoxGeometry(0.48, 1.35, 0.48), mats.greyBrick, 2.05, 4.95, -1.55);
    addShadowMesh(upper, new THREE.BoxGeometry(0.6, 0.14, 0.6), mats.stoneWall, 2.05, 5.65, -1.55);
    registerChimney(2.05, 5.8, -1.55);

    // 二楼阳台与绿框窗
    addShadowMesh(upper, new THREE.BoxGeometry(3.8, 0.16, 0.85), mats.stoneWall, -0.2, 2.32, 1.25);
    addShadowMesh(upper, new THREE.BoxGeometry(3.8, 0.55, 0.1), mats.darkMetal, -0.2, 2.65, 1.65);
    for (const wx of [-2.2, -0.8, 0.6, 2.0]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.85, 0.85, 0.1), mats.glass, wx, 3.2, 0.92);
      addShadowMesh(upper, new THREE.BoxGeometry(0.85, 0.85, 0.1), mats.glass, wx, 1.35, 0.96);
    }
    // 一楼供销社门市招牌与雨棚
    addShadowMesh(upper, new THREE.BoxGeometry(3.2, 0.12, 0.9), mats.biogasGreen, 1.5, 2.15, 1.35, 0.25, 0, 0);
    addShadowMesh(upper, new THREE.BoxGeometry(2.6, 0.38, 0.12), mats.redFlag, -1.6, 2.22, 0.96);
  } else {
    // Lv.3：当代乡村振兴数字服务中心 + 阶梯玻璃展厅（暖光内衬）+ 木格栅廊架
    addShadowMesh(upper, new THREE.BoxGeometry(6.8, 3.2, 3.9), mats.whiteWall, -0.1, 1.9, -0.7);
    // 暖光内衬背板 + 玻璃幕墙
    addNoShadowMesh(upper, new THREE.BoxGeometry(4.2, 2.25, 0.08), mats.windowWarm, -0.1, 1.82, 1.24);
    addShadowMesh(upper, new THREE.BoxGeometry(4.4, 2.4, 0.14), mats.glass, -0.1, 1.85, 1.34);

    // 二层退台玻璃光厅（阶梯式剪影）
    addNoShadowMesh(upper, new THREE.BoxGeometry(4.1, 0.86, 2.2), mats.windowWarm, -0.4, 3.85, -0.9);
    addShadowMesh(upper, new THREE.BoxGeometry(4.3, 0.94, 2.4), mats.glass, -0.4, 3.88, -0.9);
    addShadowMesh(upper, new THREE.BoxGeometry(5.1, 0.18, 3.1), mats.greyTile, -0.4, 4.44, -0.85);

    const roof = createGableRoof(7.3, 0.72, 4.3, mats.greyTile, mats.whiteWall);
    roof.position.set(-0.1, 3.45, -0.7);
    upper.add(roof);

    // 门前木格栅廊架（Timber Pergola Slats）
    for (const px of [-2.4, -0.1, 2.2]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.14, 2.25, 0.14), mats.wood, px, 1.42, 2.75);
    }
    addShadowMesh(upper, new THREE.BoxGeometry(4.9, 0.14, 0.14), mats.wood, -0.1, 2.58, 2.75);
    for (let i = 0; i < 7; i++) {
      const sx = -2.2 + i * 0.7;
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.1, 0.08, 1.55), mats.woodLight, sx, 2.66, 2.08);
    }

    // 屋顶太阳能与文化灯箱柱
    addShadowMesh(upper, new THREE.BoxGeometry(3.4, 0.08, 1.25), mats.solar, -0.4, 4.78, -0.4, 0.28, 0, 0);
    addShadowMesh(upper, new THREE.BoxGeometry(0.65, 2.8, 0.32), mats.darkMetal, 3.4, 1.7, 2.1);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.5, 1.4, 0.36), mats.windowWarm, 3.4, 2.2, 2.1);
  }

  // 标志性旗杆与实时飘动 3D 红旗
  addShadowMesh(upper, new THREE.CylinderGeometry(0.06, 0.09, 4.6, 8), mats.darkMetal, 0.5, 2.6, 1.9);
  addShadowMesh(upper, new THREE.SphereGeometry(0.14, 8, 8), mats.gold, 0.5, 4.95, 1.9);
  if (state.redFlags > 0 || state.contest.active || level >= 2) {
    const flagGeo = new THREE.PlaneGeometry(1.45, 0.85, 6, 2);
    flagGeo.translate(0.72, 0, 0);
    const flag = new THREE.Mesh(flagGeo, mats.redFlag);
    flag.position.set(0.52, 4.42, 1.9);
    flag.castShadow = true;
    upper.add(flag);
    if (animRefs && animRefs.flags) animRefs.flags.push(flag);
  }

  return g;
}

// ========== 2. 集体粮仓 / 现代冷链仓储（Lv.1 → Lv.2 → Lv.3）==========
function buildGranary(mats, level, state, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.40;
  const deltaY = topH - 0.28;

  buildAdaptiveFoundation(g, {
    w: 7.2,
    d: 5.8,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    scaleY: 0.94,
    topMat: mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneRoad || mats.stoneWall,
    steps: { x: 0, z: 5.8 / 2 + 0.32, width: 2.0 }
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  if (level === 1) {
    // Lv.1：夯土双筒圆粮仓 + 茅草锥顶 + 靠墙木梯 + 晒谷木斗 + 堆叠麻袋
    for (const [cx, cz, r, h] of [[-1.3, -0.4, 1.5, 2.55], [1.45, 0.35, 1.28, 2.15]]) {
      addShadowMesh(upper, new THREE.CylinderGeometry(r + 0.08, r + 0.12, 0.35, 16), mats.stoneWall, cx, 0.45, cz);
      addShadowMesh(upper, new THREE.CylinderGeometry(r, r, h, 16), mats.adobe, cx, 0.62 + h / 2, cz);
      addShadowMesh(upper, new THREE.ConeGeometry(r + 0.35, 1.35, 16), mats.thatch, cx, 0.62 + h + 0.65, cz);
      addShadowMesh(upper, new THREE.BoxGeometry(0.62, 1.05, 0.14), mats.wood, cx, 1.15, cz + r - 0.02);
    }

    // 斜靠圆仓的木梯
    const ladder = new THREE.Group();
    ladder.position.set(-0.22, 0.32, 0.82);
    ladder.rotation.set(-0.28, 0.45, 0);
    for (const rx of [-0.2, 0.2]) {
      addNoShadowMesh(ladder, new THREE.BoxGeometry(0.06, 2.65, 0.06), mats.wood, rx, 1.3, 0);
    }
    for (let i = 0; i < 6; i++) {
      addNoShadowMesh(ladder, new THREE.BoxGeometry(0.42, 0.05, 0.05), mats.woodLight, 0, 0.35 + i * 0.4, 0);
    }
    upper.add(ladder);

    // 院中晒谷木斗（盛满金黄谷粒）
    addShadowMesh(upper, new THREE.BoxGeometry(1.55, 0.42, 1.05), mats.woodLight, 2.05, 0.49, 1.92);
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.36, 0.18, 0.86), mats.gold, 2.05, 0.68, 1.92);

    // 堆叠粮袋（数量反映真实存粮！）
    const sacks = Math.min(9, Math.max(2, Math.floor(state.grain / 180)));
    for (let i = 0; i < sacks; i++) {
      const row = Math.floor(i / 3), col = i % 3;
      addShadowMesh(upper, new THREE.BoxGeometry(0.68, 0.28, 0.42), mats.strawHay, -2.6 + col * 0.65, 0.42 + row * 0.26, 2.0, 0, 0.15, 0);
    }
  } else if (level === 2) {
    // Lv.2：青砖防潮大粮库 + 砖垛扶壁 + 屋顶天窗 + 装卸雨棚
    addShadowMesh(upper, new THREE.BoxGeometry(5.8, 2.7, 3.8), mats.greyBrick, 0, 1.62, -0.4);
    const roof = createGableRoof(6.3, 1.35, 4.1, mats.greyTile, mats.greyBrick);
    roof.position.set(0, 2.95, -0.4);
    upper.add(roof);

    // 外墙防胀砖垛扶壁（经典 80 年代粮仓结构）
    for (const bx of [-2.4, -1.2, 0, 1.2, 2.4]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.32, 2.45, 0.34), mats.greyBrick, bx, 1.5, -2.38);
    }
    for (const bz of [-1.5, 0.7]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.34, 2.45, 0.32), mats.greyBrick, -3.02, 1.5, bz);
      addShadowMesh(upper, new THREE.BoxGeometry(0.34, 2.45, 0.32), mats.greyBrick, 3.02, 1.5, bz);
    }

    // 屋顶通气天窗
    addShadowMesh(upper, new THREE.BoxGeometry(3.2, 0.55, 0.9), mats.whiteWall, 0, 4.35, -0.4);
    const topCap = createGableRoof(3.5, 0.38, 1.1, mats.redTile, mats.whiteWall);
    topCap.position.set(0, 4.62, -0.4);
    upper.add(topCap);
    // 装卸雨棚
    addShadowMesh(upper, new THREE.BoxGeometry(4.4, 0.12, 1.4), mats.redTile, 0, 2.15, 2.1, 0.2, 0, 0);
    for (const px of [-2.0, 2.0]) addShadowMesh(upper, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.wood, px, 1.2, 2.6);
  } else {
    // Lv.3：现代化波纹钢板立筒仓群 + 顶部巡检护栏 + 斜向螺旋输送管 + 冷链月台
    for (const cx of [-2.1, -0.35, 1.4]) {
      addShadowMesh(upper, new THREE.CylinderGeometry(0.82, 0.82, 3.7, 16), mats.steel, cx, 2.1, -0.8);
      addShadowMesh(upper, new THREE.ConeGeometry(0.88, 0.72, 16), mats.steel, cx, 4.3, -0.8);
    }
    // 顶部输送廊桥与安全护栏
    addShadowMesh(upper, new THREE.BoxGeometry(4.6, 0.35, 0.52), mats.darkMetal, -0.35, 4.65, -0.8);
    for (const rz of [-1.05, -0.55]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(4.6, 0.05, 0.05), mats.darkMetal, -0.35, 5.15, rz);
      addNoShadowMesh(upper, new THREE.BoxGeometry(4.6, 0.04, 0.04), mats.darkMetal, -0.35, 4.95, rz);
      for (const sx of [-2.5, -1.2, 0.1, 1.4, 1.9]) {
        addNoShadowMesh(upper, new THREE.BoxGeometry(0.05, 0.42, 0.05), mats.darkMetal, sx, 4.98, rz);
      }
    }

    // 斜向螺旋上粮输送管（从冷链分拣仓连至中心筒仓顶）
    addShadowMesh(upper, new THREE.CylinderGeometry(0.13, 0.13, 3.55, 8), mats.darkMetal, 0.45, 3.35, 0.35, -0.68, 0, 0.26);
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.06, 0.06, 1.45, 6), mats.darkMetal, 0.82, 2.75, 0.85);

    // 白色冷链分拣仓
    addShadowMesh(upper, new THREE.BoxGeometry(5.6, 1.85, 2.1), mats.whiteWall, 0.2, 1.2, 1.35);
    addShadowMesh(upper, new THREE.BoxGeometry(5.8, 0.16, 2.25), mats.steel, 0.2, 2.2, 1.35);
    addShadowMesh(upper, new THREE.BoxGeometry(1.1, 1.2, 0.1), mats.darkMetal, -1.1, 0.95, 2.42);
    addShadowMesh(upper, new THREE.BoxGeometry(1.1, 1.2, 0.1), mats.darkMetal, 1.1, 0.95, 2.42);
  }
  return g;
}

// ========== 3. 牧场 / 集体畜圈（Lv.1 → Lv.2 → Lv.3）==========
function buildLivestock(mats, level, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.30;
  const deltaY = topH - 0.20;

  // 石砌挡土包边 + 夯土围场地面
  buildAdaptiveFoundation(g, {
    w: 8.2,
    d: 6.4,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    scaleY: 0.96,
    topMat: mats.dirtRoad,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 木围栏（Lv.1-2）或洁白生态护栏（Lv.3）
  const fenceMat = level === 3 ? mats.whiteWall : mats.wood;
  for (let x = -3.8; x <= 3.8; x += 1.26) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 0.85, 0.14), fenceMat, x, 0.52, 3.0);
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 0.85, 0.14), fenceMat, x, 0.52, -3.0);
  }
  addShadowMesh(upper, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.78, 3.0);
  addShadowMesh(upper, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.46, 3.0);
  addShadowMesh(upper, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.78, -3.0);
  addShadowMesh(upper, new THREE.BoxGeometry(0.1, 0.1, 6.1), fenceMat, -3.9, 0.72, 0);
  addShadowMesh(upper, new THREE.BoxGeometry(0.1, 0.1, 6.1), fenceMat, 3.9, 0.72, 0);

  if (level === 1) {
    // Lv.1：木柱茅草牛棚 + 土坯猪舍 + 沤肥池
    addShadowMesh(upper, new THREE.BoxGeometry(3.4, 1.85, 2.3), mats.woodLight, -1.9, 1.12, -1.65);
    const roof = createGableRoof(3.8, 0.95, 2.6, mats.thatch, mats.wood);
    roof.position.set(-1.9, 2.05, -1.65);
    upper.add(roof);
    addShadowMesh(upper, new THREE.BoxGeometry(2.6, 1.35, 1.9), mats.adobe, 2.0, 0.88, -1.75);
    const pigRoof = createGableRoof(2.9, 0.65, 2.1, mats.greyTile, mats.adobe);
    pigRoof.position.set(2.0, 1.55, -1.75);
    upper.add(pigRoof);
    // 砖砌沤肥池
    addShadowMesh(upper, new THREE.BoxGeometry(1.6, 0.45, 1.4), mats.greyBrick, -2.8, 0.42, 1.8);
    addShadowMesh(upper, new THREE.BoxGeometry(1.3, 0.36, 1.1), mats.soilWet, -2.8, 0.5, 1.8);
  } else if (level === 2) {
    // Lv.2：红砖瓦顶联排养殖舍 + 标志性圆形绿色沼气池穹顶！
    addShadowMesh(upper, new THREE.BoxGeometry(4.8, 2.1, 2.6), mats.redBrick, -1.3, 1.25, -1.4);
    const roof = createGableRoof(5.2, 1.05, 2.9, mats.redTile, mats.redBrick);
    roof.position.set(-1.3, 2.3, -1.4);
    upper.add(roof);
    // 户用沼气池穹顶与导气管
    addShadowMesh(upper, new THREE.CylinderGeometry(1.25, 1.32, 0.65, 16), mats.stoneWall, 2.45, 0.52, -1.35);
    addShadowMesh(upper, new THREE.SphereGeometry(1.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.biogasGreen, 2.45, 0.84, -1.35);
    addShadowMesh(upper, new THREE.CylinderGeometry(0.12, 0.12, 0.55, 8), mats.darkMetal, 2.45, 2.05, -1.35);
  } else {
    // Lv.3：现代洁白生态循环畜舍 + 双绿色沼气发酵罐
    addShadowMesh(upper, new THREE.BoxGeometry(5.2, 2.4, 2.8), mats.whiteWall, -1.1, 1.4, -1.3);
    const roof = createGableRoof(5.6, 0.95, 3.1, mats.steel, mats.whiteWall);
    roof.position.set(-1.1, 2.6, -1.3);
    upper.add(roof);
    for (const bx of [2.15, 3.2]) {
      addShadowMesh(upper, new THREE.CylinderGeometry(0.55, 0.55, 2.2, 14), mats.biogasGreen, bx, 1.3, -1.4);
      addShadowMesh(upper, new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.steel, bx, 2.4, -1.4);
    }
  }

  // 围栏内真实比例的 3D 老黄牛与肥猪（注册至 animRefs.animals 播放吃草微动）
  const ox = createOxModel(mats);
  ox.position.set(-0.9, 0.2, 1.15);
  ox.rotation.y = 0.45;
  ox.userData = { baseY: 0.2, baseRotY: 0.45, phase: 0.4 };
  upper.add(ox);

  const pig1 = createPigModel(mats, 1.0);
  pig1.position.set(1.3, 0.2, 1.25);
  pig1.rotation.y = -0.6;
  pig1.userData = { baseY: 0.2, baseRotY: -0.6, phase: 2.1 };
  upper.add(pig1);

  const pig2 = createPigModel(mats, 0.85);
  pig2.position.set(2.35, 0.2, 0.65);
  pig2.rotation.y = 2.1;
  pig2.userData = { baseY: 0.2, baseRotY: 2.1, phase: 4.2 };
  upper.add(pig2);

  if (animRefs && animRefs.animals) {
    animRefs.animals.push(ox, pig1, pig2);
  }

  // 石食槽与草垛
  addShadowMesh(upper, new THREE.BoxGeometry(1.5, 0.36, 0.52), mats.stoneWall, 0.3, 0.38, 0.2);
  addShadowMesh(upper, new THREE.BoxGeometry(1.1, 0.72, 0.72), mats.strawHay, 2.9, 0.56, 2.0);

  return g;
}

// ========== 4. 科技屋 / 育种与数字农业中枢（Lv.1 → Lv.2 → Lv.3，严格对照概念图！）==========
function buildTechHouse(mats, level, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.36;
  const deltaY = topH - 0.24;

  buildAdaptiveFoundation(g, {
    w: 7.6,
    d: 5.4,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    scaleY: 0.94,
    topMat: mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneRoad || mats.stoneWall,
    steps: { x: -0.8, z: 5.4 / 2 + 0.32, width: 1.8 }
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  if (level === 1) {
    // Lv.1：左侧夯土红瓦育种小屋 + 右侧竹木拱架薄膜育苗棚 + 露天木架秧盘
    addShadowMesh(upper, new THREE.BoxGeometry(3.0, 2.0, 3.0), mats.adobe, -1.8, 1.22, -0.3);
    const roof = createGableRoof(3.4, 1.05, 3.3, mats.redTile, mats.adobe);
    roof.position.set(-1.8, 2.22, -0.3);
    upper.add(roof);
    addShadowMesh(upper, new THREE.BoxGeometry(0.85, 1.4, 0.12), mats.wood, -1.6, 0.95, 1.22);

    // 竹木半圆拱棚
    const archGeo = new THREE.CylinderGeometry(1.45, 1.45, 3.2, 14, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    const arch = new THREE.Mesh(archGeo, mats.glass);
    arch.position.set(1.45, 0.78, -0.3);
    arch.castShadow = true;
    upper.add(arch);
    addShadowMesh(upper, new THREE.BoxGeometry(3.1, 0.65, 2.9), mats.woodLight, 1.45, 0.56, -0.3);

    // 门前露天育种木桌与秧盘
    addShadowMesh(upper, new THREE.BoxGeometry(1.9, 0.12, 0.9), mats.woodLight, 1.2, 0.85, 1.85);
    addShadowMesh(upper, new THREE.BoxGeometry(1.65, 0.2, 0.72), mats.foliageMid, 1.2, 0.98, 1.85);
    for (const lx of [0.4, 2.0]) addShadowMesh(upper, new THREE.BoxGeometry(0.12, 0.65, 0.7), mats.wood, lx, 0.52, 1.85);
  } else if (level === 2) {
    // Lv.2：青砖基座 + 钢架玻璃温室 + 室外气象百叶箱
    addShadowMesh(upper, new THREE.BoxGeometry(5.8, 0.85, 3.6), mats.redBrick, 0.3, 0.66, -0.2);
    addShadowMesh(upper, new THREE.BoxGeometry(5.6, 1.45, 3.4), mats.glass, 0.3, 1.8, -0.2);
    const roof = createGableRoof(5.9, 1.25, 3.6, mats.glass, mats.darkMetal);
    roof.position.set(0.3, 2.52, -0.2);
    upper.add(roof);
    // 钢结构立柱与屋脊
    for (const sx of [-2.45, -1.1, 0.3, 1.7, 3.05]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.1, 1.55, 0.1), mats.darkMetal, sx, 1.8, 1.52);
      addShadowMesh(upper, new THREE.BoxGeometry(0.1, 1.55, 0.1), mats.darkMetal, sx, 1.8, -1.92);
    }
    // 室外气象百叶箱
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 1.4, 0.14), mats.wood, -3.2, 0.92, 0.8);
    addShadowMesh(upper, new THREE.BoxGeometry(0.75, 0.72, 0.65), mats.whiteWall, -3.2, 1.85, 0.8);
    addShadowMesh(upper, new THREE.BoxGeometry(0.9, 0.1, 0.8), mats.greyTile, -3.2, 2.26, 0.8);
  } else {
    // Lv.3：现代物联网智能玻璃中枢 + 光伏太阳能板 + 屋顶气象雷达球 + 停机坪无人机！
    addShadowMesh(upper, new THREE.BoxGeometry(6.4, 0.55, 4.0), mats.greyBrick, 0, 0.5, -0.1);
    addShadowMesh(upper, new THREE.BoxGeometry(4.2, 2.35, 3.8), mats.glass, -1.0, 1.95, -0.1);
    const mainRoof = createGableRoof(4.4, 1.2, 4.0, mats.glass, mats.darkMetal);
    mainRoof.position.set(-1.0, 3.12, -0.1);
    upper.add(mainRoof);
    // 屋顶太阳能光伏阵列
    addShadowMesh(upper, new THREE.BoxGeometry(2.6, 0.08, 1.4), mats.solar, -1.0, 3.85, 0.65, 0.42, 0, 0);
    // 右侧数据塔与无人机起降平台
    addShadowMesh(upper, new THREE.BoxGeometry(2.2, 2.4, 3.6), mats.darkMetal, 2.15, 1.98, -0.1);
    addShadowMesh(upper, new THREE.BoxGeometry(2.0, 1.8, 3.4), mats.glass, 2.15, 1.95, -0.1);
    // 屋顶白色气象雷达球
    addShadowMesh(upper, new THREE.SphereGeometry(0.55, 14, 12), mats.whiteWall, 1.85, 3.65, -1.0);
    // 3D 植保无人机（悬停微动）
    const drone = new THREE.Group();
    drone.position.set(2.25, 3.45, 0.75);
    addShadowMesh(drone, new THREE.BoxGeometry(0.45, 0.14, 0.45), mats.whiteWall, 0, 0, 0);
    for (const [rx, rz] of [[-0.4,-0.4],[0.4,-0.4],[-0.4,0.4],[0.4,0.4]]) {
      addShadowMesh(drone, new THREE.BoxGeometry(0.48, 0.04, 0.06), mats.darkMetal, rx * 0.5, 0, rz * 0.5, 0, Math.atan2(rz, rx), 0);
      addShadowMesh(drone, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), mats.darkMetal, rx, 0.08, rz);
    }
    upper.add(drone);
    if (animRefs && animRefs.drones) animRefs.drones.push(drone);
  }
  return g;
}

// ========== 5. 精细农田 / 沉水式水田 / 4 阶石砌梯田（共享材质 + 顶点风摆 + 成熟金光！）==========
function buildFieldPlot(mats, tile, state, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const isTerrace = tile.soilType === 'terrace';
  const isPaddy = tile.soilType === 'paddy';

  // 墒情共享土壤材质（零 clone、零内存泄漏）
  const moisture = typeof tile.moisture === 'number' ? tile.moisture : 50;
  const soilMat = moisture < 35 ? mats.soilDry : moisture > 65 ? mats.soilWet : mats.soilNormal;

  if (isTerrace) {
    // 4 阶石砌挡土墙层叠 3D 梯田（适配 5×4 = 10m×8m 足迹，贴合 10× 北岭高陡山坡！）
    const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 9.6, 8.0);
    const tiers = [
      { z: 2.85, y: 0.35, w: 9.2, d: 1.95 },
      { z: 0.95, y: 1.15, w: 8.6, d: 1.95 },
      { z: -0.95, y: 1.98, w: 8.0, d: 1.95 },
      { z: -2.85, y: 2.82, w: 7.3, d: 1.9 }
    ];
    for (const tier of tiers) {
      // 加深石砌挡土基座至至少 2.2m（并随地形自适应再下探），彻底杜绝北岭陡坡边缘悬空
      const wallTop = tier.y + 0.04;
      const wallBottom = Math.min(tier.y - 2.2, minTerrainRel - 0.45);
      const wallH = Math.max(2.2, wallTop - wallBottom);
      addShadowMesh(
        g,
        new THREE.BoxGeometry(tier.w + 0.28, wallH, tier.d + 0.22),
        mats.stoneWall,
        0,
        (wallTop + wallBottom) * 0.5,
        tier.z
      );
      addShadowMesh(g, new THREE.BoxGeometry(tier.w, 0.16, tier.d), soilMat, 0, tier.y + 0.06, tier.z);
      // 梯田前缘低矮青草保水田埂
      addNoShadowMesh(g, createVertexColoredBox(tier.w + 0.12, 0.14, 0.16), mats.grass, 0, tier.y + 0.12, tier.z + tier.d / 2 + 0.04);
    }
  } else if (isPaddy) {
    // 优质水田（4×4 = 8m×8m）：深埋田埂土裙 + 四周高起泥草田埂 + 下沉式浅水镜面 + 淤泥底床
    const w = 7.2, d = 7.2;
    const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w + 0.6, d + 0.6);
    const skirtBottom = Math.min(-0.65, minTerrainRel - 0.35);
    const skirtTop = 0.08;
    const skirtH = Math.max(0.5, skirtTop - skirtBottom);
    // 自适应土埂围裙，平滑贴合起伏草坡无任何悬空缝隙
    addShadowMesh(
      g,
      new THREE.BoxGeometry(w + 0.58, skirtH, d + 0.58),
      mats.dirtRoad,
      0,
      (skirtTop + skirtBottom) * 0.5,
      0
    );
    // 底部防漏泥基与淤泥耕层
    addShadowMesh(g, new THREE.BoxGeometry(w + 0.4, 0.32, d + 0.4), mats.soilWet, 0, 0.04, 0);
    // 四周高起田埂围堰（形成真正的下沉蓄水池）
    addShadowMesh(g, createVertexColoredBox(w + 0.56, 0.42, 0.42), mats.grass, 0, 0.24, d / 2 + 0.08);
    addShadowMesh(g, createVertexColoredBox(w + 0.56, 0.42, 0.42), mats.grass, 0, 0.24, -d / 2 - 0.08);
    addShadowMesh(g, createVertexColoredBox(0.42, 0.42, d + 0.2), mats.grass, -w / 2 - 0.08, 0.24, 0);
    addShadowMesh(g, createVertexColoredBox(0.42, 0.42, d + 0.2), mats.grass, w / 2 + 0.08, 0.24, 0);
    // 池内清澈反光浅水层（稻秧根部浸于水中）
    const waterLayer = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, d - 0.16), mats.paddyWater);
    waterLayer.rotation.x = -Math.PI / 2;
    waterLayer.position.y = 0.34;
    waterLayer.receiveShadow = true;
    g.add(waterLayer);
    // 田边进水小石口
    addShadowMesh(g, new THREE.BoxGeometry(0.95, 0.26, 0.52), mats.stoneWall, -1.6, 0.28, d / 2 + 0.16);
    const inlet = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.45), mats.water);
    inlet.rotation.x = -Math.PI / 2;
    inlet.position.set(-1.6, 0.42, d / 2 + 0.18);
    g.add(inlet);
  } else {
    // 常规熟田（4×4 = 8m×8m）：深埋土埂护坡 + 倒角田埂围框 + 犁沟黑土耕层
    const w = 7.1, d = 7.1;
    const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w + 0.6, d + 0.6);
    const skirtBottom = Math.min(-0.65, minTerrainRel - 0.35);
    const skirtTop = 0.04;
    const skirtH = Math.max(0.5, skirtTop - skirtBottom);
    addShadowMesh(
      g,
      new THREE.BoxGeometry(w + 0.60, skirtH, d + 0.60),
      mats.dirtRoad,
      0,
      (skirtTop + skirtBottom) * 0.5,
      0
    );
    addShadowMesh(g, createVertexColoredBox(w + 0.58, 0.38, d + 0.58), mats.grass, 0, 0.16, 0);
    addShadowMesh(g, new THREE.BoxGeometry(w, 0.24, d), soilMat, 0, 0.28, 0);
    if (tile.irrigated) {
      // 田边石砌灌溉支渠（加厚渠底防微坡悬空）
      const ditchTop = 0.34;
      const ditchH = Math.max(0.45, ditchTop - skirtBottom);
      addShadowMesh(
        g,
        new THREE.BoxGeometry(w + 0.52, ditchH, 0.46),
        mats.stoneWall,
        0,
        (ditchTop + skirtBottom) * 0.5,
        d / 2 + 0.32
      );
      const ditch = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.3, 0.26), mats.water);
      ditch.rotation.x = -Math.PI / 2;
      ditch.position.set(0, 0.35, d / 2 + 0.32);
      g.add(ditch);
    }
  }

  // 高密度 InstancedMesh 3D 农作物（共享带风摆着色器材质，不投阴影以保 60fps）
  if (tile.cropId) {
    const prog = Math.max(0.14, (tile.cropProgress || 0) / 100);
    const height = 0.25 + prog * 1.15;
    const isSoy = tile.cropId === 'soybean';

    let cropMat;
    if (tile.cropProgress >= 88) {
      cropMat = mats.cropRipe;
    } else if (isSoy) {
      cropMat = mats.cropSoy;
    } else if (tile.cropId === 'hybrid_rice') {
      cropMat = mats.cropHybrid;
    } else if (tile.cropId === 'rice') {
      cropMat = mats.cropRice;
    } else {
      cropMat = mats.cropWheat;
    }

    const cropGeo = isSoy
      ? new THREE.DodecahedronGeometry(0.24, 0)
      : new THREE.ConeGeometry(0.12, 1.0, 5);

    const coords = [];
    if (isTerrace) {
      const tiers = [
        { z: 2.85, y: 0.46, w: 8.4 },
        { z: 0.95, y: 1.26, w: 7.8 },
        { z: -0.95, y: 2.09, w: 7.2 },
        { z: -2.85, y: 2.93, w: 6.5 }
      ];
      for (const tier of tiers) {
        const cols = Math.floor(tier.w * 1.45);
        for (let r = -0.42; r <= 0.42; r += 0.42) {
          for (let c = 0; c < cols; c++) {
            const cx = -tier.w / 2 + 0.35 + (c / Math.max(1, cols - 1)) * (tier.w - 0.7);
            coords.push([cx, tier.y, tier.z + r * 0.95]);
          }
        }
      }
    } else {
      const baseCropY = isPaddy ? 0.32 : 0.42;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 10; c++) {
          const cx = -3.1 + (c / 9) * 6.2 + ((r % 2) - 0.5) * 0.16;
          const cz = -3.0 + (r / 8) * 6.0;
          coords.push([cx, baseCropY, cz]);
        }
      }
    }

    const inst = new THREE.InstancedMesh(cropGeo, cropMat, coords.length);
    inst.castShadow = false;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    coords.forEach(([cx, cy, cz], idx) => {
      const jitter = 0.85 + ((idx * 37) % 100) / 300;
      dummy.position.set(cx, cy + (isSoy ? height * 0.35 : height * 0.5 * jitter), cz);
      dummy.scale.set(1, isSoy ? height * 0.85 : height * jitter, 1);
      dummy.rotation.y = (idx * 1.13) % (Math.PI * 2);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    if (animRefs && animRefs.cropMeshes) animRefs.cropMeshes.push(inst);

    // 成熟可收（>=95%）金色微光浮标
    if (tile.cropProgress >= 95 && mats.readySprite) {
      const shimmer = new THREE.Sprite(mats.readySprite);
      const sy = isTerrace ? 3.85 : 2.25;
      shimmer.position.set(0, sy, 0);
      shimmer.scale.set(1.55, 1.55, 1);
      const phaseSeed = tile.id
        ? tile.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
        : 1;
      shimmer.userData = {
        baseY: sy,
        phase: phaseSeed * 0.45
      };
      g.add(shimmer);
      if (animRefs && animRefs.readyIcons) animRefs.readyIcons.push(shimmer);
    }
  }

  return g;
}

// ========== 6. 新增自由建造专属 PBR 建筑模型（电灌机井 / 社员砖瓦院 / 晒谷石碾场）==========

// 6A. 电灌机井（2×2 = 4m×4m）：青石井台 + 红砖小泵房红瓦斜顶 + 绿色铸铁水泵飞轮 + 蓄水石槽 + 拱形混凝土出水口
function buildWell(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.36;
  const deltaY = topH - 0.22;

  // 2×2 深埋青石井台 + 压顶线脚
  buildAdaptiveFoundation(g, {
    w: 3.65,
    d: 3.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneRoad || mats.stoneWall
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 左侧红砖机井泵房 + 单坡红瓦小顶
  addShadowMesh(upper, new THREE.BoxGeometry(1.52, 1.52, 1.48), mats.redBrick, -0.82, 0.96, -0.68);
  addShadowMesh(upper, new THREE.BoxGeometry(1.86, 0.14, 1.76), mats.redTile, -0.82, 1.82, -0.68, 0.18, 0, 0);
  addShadowMesh(upper, new THREE.BoxGeometry(0.62, 1.05, 0.1), mats.wood, -0.82, 0.75, 0.08);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.46, 0.34, 0.08), mats.darkMetal, -0.82, 1.38, 0.08);

  // 右侧绿色铸铁深井水泵与大飞轮
  addShadowMesh(upper, new THREE.CylinderGeometry(0.42, 0.48, 0.42, 12), mats.stoneWall, 0.72, 0.42, -0.65);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.24, 0.28, 0.92, 10), mats.biogasGreen, 0.72, 0.98, -0.65);
  // 铸铁皮带传动大飞轮（Torus 轮缘 + 辐条 + 黄铜轮毂）
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.72, 1.12, -0.32);
  addShadowMesh(wheelGroup, new THREE.TorusGeometry(0.34, 0.055, 8, 16), mats.biogasGreen, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.BoxGeometry(0.62, 0.06, 0.05), mats.darkMetal, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.BoxGeometry(0.06, 0.62, 0.05), mats.darkMetal, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), mats.gold, 0, 0, 0, Math.PI / 2, 0, 0);
  upper.add(wheelGroup);

  // 泵房至井口铸铁输水弯管 + 竖向落水管
  addShadowMesh(upper, new THREE.CylinderGeometry(0.08, 0.08, 1.15, 8), mats.darkMetal, 0.1, 1.34, -0.65, 0, 0, Math.PI / 2);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.085, 0.085, 1.05, 8), mats.darkMetal, 0.72, 1.35, -0.05, Math.PI / 2, 0, 0);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.08, 0.08, 0.72, 8), mats.darkMetal, 0.72, 1.02, 0.44);

  // 前侧青石蓄水长槽 + 粼粼清水面
  const troughX = -0.15, troughZ = 0.88;
  addShadowMesh(upper, new THREE.BoxGeometry(2.15, 0.16, 1.15), mats.stoneWall, troughX, 0.28, troughZ);
  addShadowMesh(upper, new THREE.BoxGeometry(2.15, 0.44, 0.14), mats.stoneWall, troughX, 0.52, troughZ + 0.52);
  addShadowMesh(upper, new THREE.BoxGeometry(2.15, 0.44, 0.14), mats.stoneWall, troughX, 0.52, troughZ - 0.52);
  addShadowMesh(upper, new THREE.BoxGeometry(0.14, 0.44, 1.05), mats.stoneWall, troughX - 1.0, 0.52, troughZ);
  addShadowMesh(upper, new THREE.BoxGeometry(0.14, 0.44, 1.05), mats.stoneWall, troughX + 1.0, 0.52, troughZ);
  const troughWater = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.9), mats.water);
  troughWater.rotation.x = -Math.PI / 2;
  troughWater.position.set(troughX, 0.62, troughZ);
  troughWater.receiveShadow = true;
  upper.add(troughWater);

  // 右前拱形混凝土灌溉出水涵口 + 涌出水舌
  const outlet = new THREE.Group();
  outlet.position.set(1.32, 0.22, 0.88);
  addShadowMesh(outlet, new THREE.BoxGeometry(0.75, 0.42, 0.16), mats.stoneWall, 0, 0.22, -0.34);
  addShadowMesh(outlet, new THREE.BoxGeometry(0.75, 0.42, 0.16), mats.stoneWall, 0, 0.22, 0.34);
  const archGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.62, 12, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2);
  const arch = new THREE.Mesh(archGeo, mats.whiteWall);
  arch.position.set(0, 0.34, 0);
  arch.castShadow = true;
  arch.receiveShadow = true;
  outlet.add(arch);
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.48), mats.water);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0.18, 0.16, 0);
  outlet.add(spill);
  upper.add(outlet);

  return g;
}

// 6B. 社员民居 / 新村住宅（3×2 = 6m×4m，Lv.1 土坯民房 → Lv.2 青砖瓦房院 → Lv.3 二层新村小楼）
function buildDorm(mats, level = 1, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const lvl = level >= 3 ? 3 : level === 2 ? 2 : 1;
  const earthMat = mats.earthWall || mats.adobe;
  const terracottaTile = mats.redTile || mats.greyTile;
  const lanternMat = mats.lanternGlow || mats.windowWarm;
  const bambooMat = mats.bambooCulm || mats.woodLight;

  const topH = lvl === 1 ? 0.34 : lvl === 2 ? 0.38 : 0.42;

  // 3×2 自适应深埋挡土台基 + 压顶线脚 + 入口石阶（坡地零悬空角）
  buildAdaptiveFoundation(g, {
    w: 5.65,
    d: 3.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: lvl === 1 ? mats.dirtRoad : mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: lvl === 1 ? mats.stoneWall : (mats.stoneRoad || mats.stoneWall),
    steps: {
      x: 0,
      z: 3.65 / 2 + (lvl === 1 ? 0.28 : 0.30),
      width: lvl === 1 ? 1.35 : lvl === 2 ? 1.48 : 1.65
    }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  const registerChimney = (lx, ly, lz) => {
    if (!animRefs || !animRefs.chimneys) return;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    animRefs.chimneys.push({
      x: worldX + lx * cosR + lz * sinR,
      y: baseY + topH + ly,
      z: worldZ - lx * sinR + lz * cosR
    });
  };

  if (lvl === 1) {
    // Lv.1「土坯民房」：60 年代夯土墙 + 乱石墙裙 + 金黄茅草双坡顶 + 木百叶暖窗 + 红砖灶烟囱 + 竹篱菜畦
    addShadowMesh(upper, new THREE.BoxGeometry(4.46, 0.44, 1.94), mats.stoneWall, -0.15, 0.22, -0.58);
    addShadowMesh(upper, new THREE.BoxGeometry(4.40, 1.34, 1.88), earthMat, -0.15, 1.11, -0.58);

    // 横脊茅草双坡屋顶（前檐朝向小院）
    const roof = createGableRoof(1.98, 1.02, 4.46, mats.thatch, earthMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(-0.15, 1.76, -0.58);
    upper.add(roof);
    addNoShadowMesh(upper, new THREE.BoxGeometry(4.56, 0.09, 0.11), mats.wood, -0.15, 1.74, 0.38);

    // 简朴木板门与石门槛
    addShadowMesh(upper, new THREE.BoxGeometry(0.78, 1.28, 0.10), mats.wood, -0.15, 0.64, 0.40);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.96, 0.10, 0.14), mats.wood, -0.15, 1.32, 0.40);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.98, 0.10, 0.28), mats.stoneWall, -0.15, 0.05, 0.50);

    // 两侧小暖窗 + 敞开木窗扇
    for (const wx of [-1.48, 1.18]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.72, 0.56, 0.08), mats.wood, wx, 1.06, 0.38);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.58, 0.44, 0.10), mats.windowWarm, wx, 1.06, 0.39);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.22, 0.52, 0.05), mats.woodLight, wx - 0.44, 1.06, 0.41);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.22, 0.52, 0.05), mats.woodLight, wx + 0.44, 1.06, 0.41);
    }

    // 屋顶红砖灶台烟囱（冒炊烟）
    addShadowMesh(upper, new THREE.BoxGeometry(0.36, 1.16, 0.36), mats.redBrick, 1.55, 2.40, -1.02);
    addShadowMesh(upper, new THREE.BoxGeometry(0.44, 0.09, 0.44), mats.stoneWall, 1.55, 3.01, -1.02);
    registerChimney(1.55, 3.12, -1.02);

    // 屋侧柴垛
    addShadowMesh(upper, new THREE.BoxGeometry(0.48, 0.46, 0.96), mats.wood, 2.34, 0.23, -0.58);

    // 院前简易竹篱（左右两段留出院口）
    for (const cx of [-1.68, 1.68]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(1.88, 0.05, 0.05), mats.woodLight, cx, 0.52, 1.58);
      addNoShadowMesh(upper, new THREE.BoxGeometry(1.88, 0.05, 0.05), mats.woodLight, cx, 0.28, 1.58);
      for (const ox of [-0.84, 0, 0.84]) {
        addNoShadowMesh(upper, new THREE.CylinderGeometry(0.035, 0.04, 0.60, 5), bambooMat, cx + ox, 0.30, 1.58);
      }
    }
    for (const sx of [-2.62, 2.62]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.05, 0.05, 1.12), mats.woodLight, sx, 0.46, 1.02);
    }

    // 院角小菜畦与零阶低模绿丛
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.20, 0.08, 0.58), mats.soilNormal, -1.82, 0.04, 1.02);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.20, 0), mats.foliageMid, -2.10, 0.20, 1.02);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.18, 0), mats.foliageBamboo, -1.56, 0.18, 1.04);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.26, 0), mats.foliageMid, 2.18, 0.22, 1.10);
  } else if (lvl === 2) {
    // Lv.2「青砖瓦房院」：江淮青砖墙裙 + 白粉墙 + 青瓦双坡顶 + 红春联 + 大木格暖窗 + 院门双灯笼 + 修竹
    addShadowMesh(upper, new THREE.BoxGeometry(4.82, 0.72, 2.04), mats.greyBrick, 0, 0.36, -0.58);
    addShadowMesh(upper, new THREE.BoxGeometry(4.76, 1.36, 1.98), mats.whiteWall, 0, 1.40, -0.58);

    // 横脊江淮青瓦屋顶
    const roof = createGableRoof(2.04, 1.12, 4.82, mats.greyTile, mats.whiteWall);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 2.08, -0.58);
    upper.add(roof);

    // 实木大门、青石门槛与喜庆红春联
    addShadowMesh(upper, new THREE.BoxGeometry(0.84, 1.40, 0.10), mats.wood, 0, 0.70, 0.45);
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.08, 0.10, 0.30), mats.stoneWall, 0, 0.05, 0.56);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.09, 0.94, 0.04), mats.redFlag, -0.51, 0.86, 0.47);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.09, 0.94, 0.04), mats.redFlag, 0.51, 0.86, 0.47);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.82, 0.10, 0.04), mats.redFlag, 0, 1.48, 0.47);

    // 两侧加大暖光木格窗
    for (const wx of [-1.48, 1.48]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.98, 0.76, 0.09), mats.wood, wx, 1.24, 0.43);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.84, 0.62, 0.11), mats.windowWarm, wx, 1.24, 0.445);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.05, 0.62, 0.13), mats.wood, wx, 1.24, 0.455);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.84, 0.05, 0.13), mats.wood, wx, 1.24, 0.455);
    }

    // 红砖烟囱与青石烟帽
    addShadowMesh(upper, new THREE.BoxGeometry(0.40, 1.28, 0.40), mats.redBrick, 1.72, 2.86, -1.06);
    addShadowMesh(upper, new THREE.BoxGeometry(0.52, 0.12, 0.52), mats.stoneWall, 1.72, 3.56, -1.06);
    registerChimney(1.72, 3.68, -1.06);

    // 矮青砖木压顶围院与院门砖墩双灯笼
    for (const cx of [-1.82, 1.82]) {
      addShadowMesh(upper, new THREE.BoxGeometry(1.72, 0.54, 0.18), mats.greyBrick, cx, 0.27, 1.62);
      addNoShadowMesh(upper, new THREE.BoxGeometry(1.78, 0.08, 0.24), mats.greyTile, cx, 0.57, 1.62);
    }
    for (const sx of [-2.64, 2.64]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.18, 0.54, 1.32), mats.greyBrick, sx, 0.27, 0.98);
    }
    for (const px of [-0.82, 0.82]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.32, 1.12, 0.32), mats.greyBrick, px, 0.56, 1.62);
      addShadowMesh(upper, new THREE.BoxGeometry(0.42, 0.10, 0.42), mats.greyTile, px, 1.16, 1.62);
      const lantern = addNoShadowMesh(upper, new THREE.SphereGeometry(0.14, 8, 6), lanternMat, px, 1.36, 1.62);
      lantern.scale.set(0.95, 1.22, 0.95);
    }

    // 院角翠竹与零阶低模绿灌木
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.035, 0.045, 1.35, 5), bambooMat, -2.22, 0.68, 1.10);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.34, 0), mats.foliageBamboo, -2.18, 1.24, 1.08);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.26, 0), mats.foliageMid, -2.14, 0.30, 1.14);
    addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.32, 0), mats.foliageMid, 2.18, 0.28, 1.12);
  } else {
    // Lv.3「二层新村小楼」：一层红砖 + 白色腰线 + 二层粉墙 + 红瓦坡顶老虎窗 + 二楼悬挑阳台红灯笼 + 门廊雨棚
    addShadowMesh(upper, new THREE.BoxGeometry(4.90, 1.56, 2.14), mats.redBrick, 0, 0.78, -0.56);
    addShadowMesh(upper, new THREE.BoxGeometry(5.08, 0.14, 2.30), mats.whiteWall, 0, 1.58, -0.56);
    addShadowMesh(upper, new THREE.BoxGeometry(4.84, 1.34, 2.08), mats.whiteWall, 0, 2.30, -0.56);

    // 二层横脊红瓦坡顶 + 正面阁楼老虎窗山花
    const roof = createGableRoof(2.14, 0.96, 4.90, terracottaTile, mats.whiteWall);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 2.96, -0.56);
    upper.add(roof);

    addShadowMesh(upper, new THREE.BoxGeometry(1.44, 0.56, 0.72), mats.whiteWall, 0, 3.22, 0.14);
    const dormerRoof = createGableRoof(1.66, 0.42, 0.84, terracottaTile, mats.whiteWall);
    dormerRoof.position.set(0, 3.48, 0.16);
    upper.add(dormerRoof);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.54, 0.28, 0.09), mats.windowWarm, 0, 3.26, 0.52);

    // 二层正面悬挑阳台 + 栏杆 + 喜庆吊挂大红灯笼
    addShadowMesh(upper, new THREE.BoxGeometry(2.86, 0.12, 0.76), mats.stoneWall, 0, 1.60, 0.84);
    for (const bx of [-1.36, 1.36]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.56, 0.10), mats.stoneWall, bx, 1.92, 1.17);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.09, 0.07, 0.72), mats.wood, bx, 2.20, 0.82);
    }
    addNoShadowMesh(upper, new THREE.BoxGeometry(2.86, 0.07, 0.10), mats.wood, 0, 2.20, 1.17);
    addNoShadowMesh(upper, new THREE.BoxGeometry(2.68, 0.24, 0.06), mats.woodLight, 0, 1.88, 1.17);

    // 阳台悬吊红灯笼（金穗灯绳 + 暖红灯笼 + 金盖）
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.02, 0.02, 0.30, 5), mats.gold, 0, 2.84, 1.00);
    const hangingLantern = addNoShadowMesh(upper, new THREE.SphereGeometry(0.16, 8, 6), lanternMat, 0, 2.58, 1.00);
    hangingLantern.scale.set(1.0, 1.24, 1.0);
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.07, 0.08, 0.05, 6), mats.gold, 0, 2.76, 1.00);

    // 二层阳台玻璃门与左右暖光窗
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.86, 1.12, 0.09), mats.wood, 0, 2.22, 0.49);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.70, 0.96, 0.11), mats.windowWarm, 0, 2.22, 0.50);
    for (const wx of [-1.68, 1.68]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.94, 0.70, 0.09), mats.wood, wx, 2.30, 0.49);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.80, 0.56, 0.11), mats.windowWarm, wx, 2.30, 0.50);
    }

    // 一层入户门廊柱、红瓦小雨棚、双开木门与红春联
    for (const px of [-0.94, 0.94]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.11, 1.54, 0.11), mats.wood, px, 0.77, 1.14);
    }
    addShadowMesh(upper, new THREE.BoxGeometry(2.12, 0.10, 0.54), terracottaTile, 0, 1.48, 1.18, 0.28, 0, 0);
    addShadowMesh(upper, new THREE.BoxGeometry(0.92, 1.34, 0.10), mats.wood, 0, 0.67, 0.53);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.09, 0.94, 0.04), mats.redFlag, -0.56, 0.78, 0.54);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.09, 0.94, 0.04), mats.redFlag, 0.56, 0.78, 0.54);

    // 一层左右暖光大窗与石窗台
    for (const wx of [-1.68, 1.68]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.98, 0.72, 0.09), mats.wood, wx, 0.86, 0.52);
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.84, 0.58, 0.11), mats.windowWarm, wx, 0.86, 0.53);
      addNoShadowMesh(upper, new THREE.BoxGeometry(1.04, 0.08, 0.16), mats.stoneWall, wx, 0.47, 0.55);
    }

    // 穿透二层坡顶的高挑红砖烟囱（精确注册屋顶炊烟坐标）
    addShadowMesh(upper, new THREE.BoxGeometry(0.40, 1.30, 0.40), mats.redBrick, 1.82, 3.74, -1.10);
    addShadowMesh(upper, new THREE.BoxGeometry(0.52, 0.12, 0.52), mats.stoneWall, 1.82, 4.44, -1.10);
    registerChimney(1.82, 4.56, -1.10);

    // 整齐新村庭院矮砖墙、白色门柱球灯与花池绿植
    for (const cx of [-1.88, 1.88]) {
      addShadowMesh(upper, new THREE.BoxGeometry(1.60, 0.56, 0.18), mats.redBrick, cx, 0.28, 1.64);
      addNoShadowMesh(upper, new THREE.BoxGeometry(1.66, 0.08, 0.24), mats.whiteWall, cx, 0.59, 1.64);
    }
    for (const sx of [-2.66, 2.66]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.18, 0.56, 1.28), mats.redBrick, sx, 0.28, 1.02);
    }
    for (const px of [-0.94, 0.94]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.34, 1.20, 0.34), mats.whiteWall, px, 0.60, 1.64);
      addShadowMesh(upper, new THREE.BoxGeometry(0.46, 0.10, 0.46), terracottaTile, px, 1.24, 1.64);
      addNoShadowMesh(upper, new THREE.SphereGeometry(0.11, 8, 6), mats.windowWarm, px, 1.38, 1.64);
    }
    for (const gx of [-2.18, 2.18]) {
      addNoShadowMesh(upper, new THREE.BoxGeometry(0.74, 0.24, 0.58), mats.stoneWall, gx, 0.12, 1.20);
      addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.32, 0), mats.foliageMid, gx, 0.40, 1.20);
    }
  }

  return g;
}

// 6C. 晒谷石碾场（2×2 = 4m×4m）：深埋圆形青石晒场 + 精雕石碾盘与石滚 + 金黄晒谷竹席 + 堆叠稻草垛
function buildThreshing(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.28;
  const deltaY = topH - 0.18;

  // 采样 4m×4m 足迹地形，构建深埋圆柱青石挡土台基（缓坡绝不悬空）
  const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 3.84, 3.84);
  const skirtBottom = Math.min(-0.85, minTerrainRel - 0.45);
  const cylH = Math.max(0.5, topH - skirtBottom);
  addShadowMesh(
    g,
    new THREE.CylinderGeometry(1.84, 1.96, cylH, 22),
    mats.stoneWall,
    0,
    (topH + skirtBottom) * 0.5,
    0
  );
  // 圆形青石压顶线脚
  addShadowMesh(
    g,
    new THREE.CylinderGeometry(1.94, 1.96, 0.10, 22),
    mats.stoneRoad || mats.stoneWall,
    0,
    topH - 0.04,
    0
  );
  addNoShadowMesh(g, new THREE.CylinderGeometry(1.62, 1.65, 0.05, 20), mats.dirtRoad, 0, topH + 0.015, 0);

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 左侧精雕传统石碾（石碾盘 + 中心木轴 + 横卧石磙 + 推碾木架）
  const mill = new THREE.Group();
  mill.position.set(-0.68, 0.18, -0.35);
  addShadowMesh(mill, new THREE.CylinderGeometry(0.66, 0.72, 0.42, 16), mats.stoneWall, 0, 0.21, 0);
  addNoShadowMesh(mill, new THREE.CylinderGeometry(0.065, 0.075, 0.5, 6), mats.wood, 0, 0.62, 0);
  addShadowMesh(mill, new THREE.CylinderGeometry(0.2, 0.2, 0.56, 12), mats.stoneWall, 0.26, 0.62, 0.12, 0, 0.42, Math.PI / 2);
  // 推碾木框与长柄
  addNoShadowMesh(mill, new THREE.BoxGeometry(1.08, 0.06, 0.07), mats.woodLight, 0.42, 0.66, 0.2, 0, 0.42, 0);
  addNoShadowMesh(mill, new THREE.BoxGeometry(0.06, 0.06, 0.52), mats.wood, 0.04, 0.66, 0.02, 0, 0.42, 0);
  upper.add(mill);

  // 右前金黄晒谷竹席 + 谷堆 + 木耙
  const drying = new THREE.Group();
  drying.position.set(0.58, 0.22, 0.58);
  drying.rotation.y = -0.24;
  addNoShadowMesh(drying, new THREE.BoxGeometry(1.56, 0.05, 1.12), mats.woodLight, 0, 0, 0);
  const mound1 = addNoShadowMesh(drying, new THREE.CylinderGeometry(0.42, 0.56, 0.16, 12), mats.gold, -0.24, 0.08, 0.04);
  mound1.scale.set(1.15, 0.85, 0.9);
  const mound2 = addNoShadowMesh(drying, new THREE.CylinderGeometry(0.32, 0.44, 0.13, 12), mats.gold, 0.34, 0.07, -0.1);
  mound2.scale.set(1.0, 0.85, 0.95);
  addNoShadowMesh(drying, new THREE.CylinderGeometry(0.025, 0.025, 0.95, 5), mats.wood, 0.15, 0.08, 0.44, 0, 0.32, Math.PI / 2);
  addNoShadowMesh(drying, new THREE.BoxGeometry(0.06, 0.08, 0.36), mats.wood, 0.56, 0.09, 0.3, 0, 0.32, 0);
  upper.add(drying);

  // 右后成束堆叠稻草垛（捆扎金黄麦秸）
  for (const [sx, sz, rad, h] of [[0.85, -0.78, 0.48, 1.08], [1.28, -0.32, 0.38, 0.86]]) {
    addShadowMesh(upper, new THREE.ConeGeometry(rad, h, 10), mats.thatch, sx, 0.18 + h / 2, sz);
    addNoShadowMesh(upper, new THREE.CylinderGeometry(rad * 0.56, rad * 0.62, 0.08, 10), mats.wood, sx, 0.18 + h * 0.42, sz);
  }

  return g;
}

// 6D. 集体磨坊（3×3 = 6m×6m）：深埋青石台基 + 青砖粉墙磨房青瓦顶 + 侧挂大木水轮水槽 + 露天石磨盘与面粉麻袋垛
function buildMill(mats, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.36;

  buildAdaptiveFoundation(g, {
    w: 5.65,
    d: 5.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.stoneRoad || mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall,
    steps: { x: -0.35, z: 5.65 / 2 + 0.30, width: 1.65 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 磨坊主体（江淮青砖墙裙 + 白粉墙 + 双坡青瓦顶）
  addShadowMesh(upper, new THREE.BoxGeometry(3.45, 0.72, 2.95), mats.greyBrick, -0.55, 0.36, -0.62);
  addShadowMesh(upper, new THREE.BoxGeometry(3.38, 1.38, 2.88), mats.whiteWall, -0.55, 1.41, -0.62);
  const roof = createGableRoof(3.08, 1.15, 3.66, mats.greyTile, mats.whiteWall);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(-0.55, 2.08, -0.62);
  upper.add(roof);

  // 磨坊正门、红底金字招牌与暖光木格窗
  addShadowMesh(upper, new THREE.BoxGeometry(0.92, 1.42, 0.10), mats.wood, -0.55, 0.71, 0.87);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.48, 0.28, 0.07), mats.redFlag, -0.55, 1.72, 0.88);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.32, 0.05, 0.08), mats.gold, -0.55, 1.72, 0.90);
  for (const wx of [-1.58, 0.48]) {
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.68, 0.62, 0.09), mats.wood, wx, 1.24, 0.86);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.54, 0.48, 0.11), mats.windowWarm, wx, 1.24, 0.87);
  }

  // 右侧立式大木水轮 + 青石水槽清水（极具辨识度的磨坊剪影）
  const wheelX = 1.62;
  const wheelZ = -0.62;
  addShadowMesh(upper, new THREE.BoxGeometry(0.88, 0.42, 2.65), mats.stoneWall, wheelX + 0.16, 0.21, wheelZ);
  const chuteWater = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 2.38), mats.water);
  chuteWater.rotation.x = -Math.PI / 2;
  chuteWater.position.set(wheelX + 0.16, 0.435, wheelZ);
  upper.add(chuteWater);

  // 水轮木轴 + 轮圈 + 十字辐条 + 浆板
  addShadowMesh(upper, new THREE.CylinderGeometry(0.10, 0.10, 1.12, 8), mats.wood, wheelX - 0.22, 1.28, wheelZ, 0, 0, Math.PI / 2);
  const wheelRim = new THREE.Group();
  wheelRim.position.set(wheelX, 1.28, wheelZ);
  addShadowMesh(wheelRim, new THREE.TorusGeometry(0.92, 0.09, 8, 18), mats.wood, 0, 0, 0, 0, Math.PI / 2, 0);
  addShadowMesh(wheelRim, new THREE.BoxGeometry(0.10, 1.76, 0.12), mats.woodLight, 0, 0, 0);
  addShadowMesh(wheelRim, new THREE.BoxGeometry(0.10, 0.12, 1.76), mats.woodLight, 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    addNoShadowMesh(
      wheelRim,
      new THREE.BoxGeometry(0.32, 0.08, 0.26),
      mats.woodLight,
      0,
      Math.cos(ang) * 0.92,
      Math.sin(ang) * 0.92,
      ang,
      0,
      0
    );
  }
  upper.add(wheelRim);

  // 前院露天双层石磨盘 + 木推杆
  const stoneX = -1.35;
  const stoneZ = 1.72;
  addShadowMesh(upper, new THREE.CylinderGeometry(0.62, 0.68, 0.34, 16), mats.stoneWall, stoneX, 0.17, stoneZ);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.54, 0.56, 0.24, 16), mats.stoneRoad || mats.stoneWall, stoneX, 0.46, stoneZ);
  addNoShadowMesh(upper, new THREE.CylinderGeometry(0.06, 0.06, 0.44, 6), mats.wood, stoneX + 0.32, 0.68, stoneZ + 0.18, 0.2, 0, -0.25);

  // 右前院落成垛精面粉白布袋与粗麻袋
  const sacks = [
    [1.15, 0.22, 1.48, mats.whiteWall],
    [1.68, 0.22, 1.54, mats.burlap],
    [1.38, 0.22, 1.98, mats.whiteWall],
    [1.42, 0.56, 1.66, mats.whiteWall]
  ];
  for (const [sx, sy, sz, smat] of sacks) {
    const sack = addShadowMesh(upper, new THREE.CylinderGeometry(0.24, 0.28, 0.44, 10), smat, sx, sy, sz);
    sack.scale.set(1.05, 1.0, 0.85);
  }

  return g;
}

// 6E. 土法榨油坊（3×3 = 6m×6m）：深埋石台基 + 红砖瓦顶蒸料房烟囱 + 侧棚大木撞榨槽与悬石锤 + 满院金黄油缸与油饼垛
function buildOilPress(mats, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.36;

  buildAdaptiveFoundation(g, {
    w: 5.65,
    d: 5.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.dirtRoad,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall,
    steps: { x: 0, z: 5.65 / 2 + 0.30, width: 1.70 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 蒸炒油料红砖主屋 + 红瓦双坡顶
  addShadowMesh(upper, new THREE.BoxGeometry(3.40, 2.02, 2.70), mats.redBrick, -0.78, 1.01, -0.82);
  const roof = createGableRoof(2.86, 1.08, 3.60, mats.redTile, mats.redBrick);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(-0.78, 2.02, -0.82);
  upper.add(roof);

  // 蒸灶红砖烟囱（接入炊烟粒子系统）
  addShadowMesh(upper, new THREE.BoxGeometry(0.46, 1.48, 0.46), mats.redBrick, -2.02, 2.74, -1.62);
  addShadowMesh(upper, new THREE.BoxGeometry(0.58, 0.12, 0.58), mats.stoneWall, -2.02, 3.52, -1.62);
  if (animRefs && animRefs.chimneys) {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const lx = -2.02, ly = 3.62, lz = -1.62;
    animRefs.chimneys.push({
      x: worldX + lx * cosR + lz * sinR,
      y: baseY + topH + ly,
      z: worldZ - lx * sinR + lz * cosR
    });
  }

  // 主屋木门、招牌与暖窗
  addShadowMesh(upper, new THREE.BoxGeometry(0.92, 1.38, 0.10), mats.wood, -0.82, 0.69, 0.56);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.36, 0.26, 0.07), mats.redFlag, -0.82, 1.64, 0.57);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.72, 0.56, 0.10), mats.windowWarm, -1.84, 1.18, 0.55);

  // 右侧敞开式木榨棚 + 传统整木撞榨槽与悬吊撞油石锤
  for (const [px, pz] of [[1.08, -1.85], [2.42, -1.85], [1.08, 0.52], [2.42, 0.52]]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 1.88, 0.14), mats.wood, px, 0.94, pz);
  }
  addShadowMesh(upper, new THREE.BoxGeometry(1.75, 0.12, 2.75), mats.greyTile, 1.75, 1.94, -0.66, 0, 0, -0.14);
  // 卧式粗木榨槽 + 木楔 + 接油槽
  addShadowMesh(upper, new THREE.CylinderGeometry(0.28, 0.30, 2.08, 10), mats.walnutWood || mats.wood, 1.75, 0.72, -0.68, Math.PI / 2, 0, 0);
  addShadowMesh(upper, new THREE.BoxGeometry(0.55, 0.44, 0.42), mats.stoneWall, 1.75, 0.22, -1.45);
  addShadowMesh(upper, new THREE.BoxGeometry(0.55, 0.44, 0.42), mats.stoneWall, 1.75, 0.22, 0.08);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.18, 0.48, 0.16), mats.woodLight, 1.75, 1.06, -0.92);
  addNoShadowMesh(upper, new THREE.BoxGeometry(0.18, 0.44, 0.16), mats.woodLight, 1.75, 1.04, -0.52);
  // 悬吊撞榨大石锤
  addNoShadowMesh(upper, new THREE.CylinderGeometry(0.03, 0.03, 0.92, 6), mats.woodLight, 1.75, 1.48, 0.18);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.16, 0.18, 0.52, 8), mats.stoneWall, 1.75, 1.02, 0.18, Math.PI / 2, 0, 0);

  // 前院成排大陶油缸（表面泛着金黄菜籽油光）+ 堆叠圆饼状油枯饼
  for (const [vx, vz] of [[-1.65, 1.65], [-0.92, 1.82], [-0.18, 1.68]]) {
    addShadowMesh(upper, new THREE.CylinderGeometry(0.30, 0.24, 0.62, 12), mats.oxBrown, vx, 0.31, vz);
    addNoShadowMesh(upper, new THREE.CylinderGeometry(0.26, 0.26, 0.05, 12), mats.gold, vx, 0.61, vz);
  }
  for (let i = 0; i < 4; i++) {
    addShadowMesh(upper, new THREE.CylinderGeometry(0.34, 0.34, 0.10, 12), mats.strawHay, 1.56, 0.06 + i * 0.11, 1.66);
  }
  addShadowMesh(upper, new THREE.CylinderGeometry(0.34, 0.34, 0.10, 12), mats.strawHay, 2.08, 0.06, 1.85);
  addShadowMesh(upper, new THREE.CylinderGeometry(0.34, 0.34, 0.10, 12), mats.strawHay, 2.08, 0.17, 1.85);

  return g;
}

// 6F. 竹编社（3×2 = 6m×4m）：深埋青石土院台基 + 江淮敞开式竹木工棚 + 靠墙青竹捆与修竹丛 + 满院竹编箩筐展示垛
function buildBambooShop(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.34;
  const bambooMat = mats.bambooCulm || mats.foliageBamboo;

  buildAdaptiveFoundation(g, {
    w: 5.65,
    d: 3.65,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.dirtRoad,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall,
    steps: { x: 0, z: 3.65 / 2 + 0.28, width: 1.48 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 敞开式竹编工棚（夯土后墙 + 两侧木柱 + 青瓦双坡顶）
  addShadowMesh(upper, new THREE.BoxGeometry(4.20, 1.78, 0.24), mats.adobe, -0.15, 0.89, -1.42);
  addShadowMesh(upper, new THREE.BoxGeometry(0.24, 1.78, 1.92), mats.adobe, -2.14, 0.89, -0.52);
  for (const [px, pz] of [[-2.14, 0.38], [-0.15, 0.38], [1.86, 0.38], [1.86, -1.42]]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.14, 1.82, 0.14), mats.wood, px, 0.91, pz);
  }
  const roof = createGableRoof(2.26, 0.94, 4.42, mats.greyTile, mats.adobe);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(-0.15, 1.80, -0.52);
  upper.add(roof);

  // 棚内编织工作长案与暖灯
  addShadowMesh(upper, new THREE.BoxGeometry(2.85, 0.12, 0.72), mats.woodLight, -0.32, 0.64, -0.68);
  for (const lx of [-1.52, 0.88]) {
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.62, 0.60), mats.wood, lx, 0.31, -0.68);
  }
  addNoShadowMesh(upper, new THREE.SphereGeometry(0.14, 8, 6), mats.windowWarm, -0.32, 1.56, -0.58);
  addNoShadowMesh(upper, new THREE.BoxGeometry(1.18, 0.24, 0.06), mats.redFlag, -0.15, 1.72, 0.48);

  // 棚右靠墙斜倚青竹原料捆 + 院角翠竹丛
  for (let i = 0; i < 6; i++) {
    addShadowMesh(
      upper,
      new THREE.CylinderGeometry(0.045, 0.055, 2.25, 6),
      bambooMat,
      2.24 + (i % 3) * 0.11,
      1.02,
      -0.88 + Math.floor(i / 3) * 0.22,
      0,
      0,
      0.24
    );
  }
  addNoShadowMesh(upper, new THREE.CylinderGeometry(0.04, 0.05, 1.65, 6), bambooMat, 2.38, 0.82, 0.75);
  addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.36, 0), mats.foliageBamboo, 2.38, 1.52, 0.75);

  // 院前成排成垛的江淮金黄竹编箩筐（空心宽口造型）
  const baskets = [
    [-1.68, 0.22, 1.12], [-1.04, 0.22, 1.18], [-1.36, 0.58, 1.15],
    [0.98, 0.22, 1.14], [1.56, 0.22, 1.18], [1.26, 0.58, 1.16],
    [-0.92, 0.84, -0.68], [0.22, 0.84, -0.68]
  ];
  for (const [bx, by, bz] of baskets) {
    addShadowMesh(upper, new THREE.CylinderGeometry(0.28, 0.21, 0.38, 10), mats.strawHay, bx, by, bz);
    addNoShadowMesh(upper, new THREE.TorusGeometry(0.27, 0.032, 6, 12), mats.woodLight, bx, by + 0.18, bz, Math.PI / 2, 0, 0);
  }

  return g;
}

// 6G. 大队食堂（4×3 = 8m×6m）：深埋青石礼堂院台基 + 红砖白墙红瓦大饭堂 + 双炊烟灶烟囱 + 院前木餐桌长凳与双红灯笼
function buildCanteen(mats, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.38;
  const lanternMat = mats.lanternGlow || mats.windowWarm;

  buildAdaptiveFoundation(g, {
    w: 7.55,
    d: 5.55,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.stoneRoad || mats.stoneWall,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall,
    steps: { x: 0, z: 5.55 / 2 + 0.32, width: 2.20 }
  });

  const upper = new THREE.Group();
  upper.position.y = topH;
  g.add(upper);

  // 主食堂大厅（红砖墙裙 + 白粉墙 + 红瓦双坡顶）
  addShadowMesh(upper, new THREE.BoxGeometry(5.15, 0.82, 2.86), mats.redBrick, -0.58, 0.41, -0.82);
  addShadowMesh(upper, new THREE.BoxGeometry(5.08, 1.42, 2.78), mats.whiteWall, -0.58, 1.53, -0.82);
  const mainRoof = createGableRoof(3.04, 1.24, 5.36, mats.redTile, mats.whiteWall);
  mainRoof.rotation.y = Math.PI / 2;
  mainRoof.position.set(-0.58, 2.22, -0.82);
  upper.add(mainRoof);

  // 食堂正门双开大门、大红标语牌匾、两侧大暖窗与双喜灯笼
  addShadowMesh(upper, new THREE.BoxGeometry(1.24, 1.48, 0.10), mats.wood, -0.58, 0.74, 0.62);
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.35, 0.34, 0.08), mats.redFlag, -0.58, 1.86, 0.64);
  addNoShadowMesh(upper, new THREE.BoxGeometry(2.12, 0.06, 0.09), mats.gold, -0.58, 1.86, 0.66);
  for (const wx of [-2.12, 0.96]) {
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.06, 0.74, 0.09), mats.wood, wx, 1.26, 0.61);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.90, 0.58, 0.11), mats.windowWarm, wx, 1.26, 0.625);
  }
  for (const lx of [-1.42, 0.26]) {
    const lt = addNoShadowMesh(upper, new THREE.SphereGeometry(0.15, 8, 6), lanternMat, lx, 1.56, 0.78);
    lt.scale.set(0.95, 1.24, 0.95);
  }

  // 右侧大锅灶厨房配房 + 双红砖大灶烟囱（袅袅炊烟）
  addShadowMesh(upper, new THREE.BoxGeometry(1.48, 1.62, 2.24), mats.redBrick, 2.68, 0.81, -0.86);
  addShadowMesh(upper, new THREE.BoxGeometry(1.74, 0.14, 2.46), mats.greyTile, 2.68, 1.68, -0.86, 0, 0, -0.14);
  for (const cz of [-1.42, -0.34]) {
    addShadowMesh(upper, new THREE.BoxGeometry(0.42, 1.52, 0.42), mats.redBrick, 2.86, 2.40, cz);
    addShadowMesh(upper, new THREE.BoxGeometry(0.54, 0.11, 0.54), mats.stoneWall, 2.86, 3.20, cz);
    if (animRefs && animRefs.chimneys) {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const lx = 2.86, ly = 3.32, lz = cz;
      animRefs.chimneys.push({
        x: worldX + lx * cosR + lz * sinR,
        y: baseY + topH + ly,
        z: worldZ - lx * sinR + lz * cosR
      });
    }
  }

  // 院前两套公社露天木餐桌与长凳 + 蒸饭大木桶
  for (const tx of [-1.85, 0.85]) {
    const tz = 1.62;
    addShadowMesh(upper, new THREE.BoxGeometry(1.56, 0.10, 0.72), mats.woodLight, tx, 0.58, tz);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.56, 0.58), mats.wood, tx - 0.58, 0.28, tz);
    addNoShadowMesh(upper, new THREE.BoxGeometry(0.10, 0.56, 0.58), mats.wood, tx + 0.58, 0.28, tz);
    // 前后长凳
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.42, 0.08, 0.24), mats.wood, tx, 0.34, tz - 0.58);
    addNoShadowMesh(upper, new THREE.BoxGeometry(1.42, 0.08, 0.24), mats.wood, tx, 0.34, tz + 0.58);
  }
  // 大木饭桶与柴垛
  addShadowMesh(upper, new THREE.CylinderGeometry(0.32, 0.28, 0.58, 12), mats.woodLight, 2.66, 0.29, 1.38);
  addNoShadowMesh(upper, new THREE.TorusGeometry(0.31, 0.025, 6, 12), mats.darkMetal, 2.66, 0.42, 1.38, Math.PI / 2, 0, 0);
  addShadowMesh(upper, new THREE.BoxGeometry(0.68, 0.52, 0.84), mats.wood, 3.06, 0.26, 0.54);

  return g;
}

// ========== 7. 其他单位（自留地、古渠水闸、公社驿口、开荒预览、3D 柔雾云团）==========
function buildSelfPlot(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.28;
  const deltaY = topH - 0.26;

  // 深埋挡土菜畦基床（无悬空角）
  buildAdaptiveFoundation(g, {
    w: 5.5,
    d: 4.9,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.soilNormal,
    skirtMat: mats.dirtRoad,
    corniceMat: mats.soilNormal
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 竹木围篱（适配 3×3 = 6m×6m）
  for (const [x, z, w, d] of [[0, 2.5, 5.7, 0.1], [0, -2.5, 5.7, 0.1], [-2.8, 0, 0.1, 5.1], [2.8, 0, 0.1, 5.1]]) {
    addShadowMesh(upper, new THREE.BoxGeometry(w, 0.55, d), mats.woodLight, x, 0.38, z);
  }
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const vx = -1.9 + c * 0.95, vz = -1.6 + r * 1.05;
      addNoShadowMesh(upper, new THREE.DodecahedronGeometry(0.28, 1), mats.foliageMid, vx, 0.42, vz);
      if ((r + c) % 2 === 0) addNoShadowMesh(upper, new THREE.SphereGeometry(0.11, 6, 6), mats.redFlag, vx + 0.12, 0.62, vz);
    }
  }
  return g;
}

function buildCanalSluice(mats, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const minTerrainRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 5.8, 3.8);
  const pierBottom = Math.min(-0.9, minTerrainRel - 0.45);
  const pierTop = 1.53;
  const pierH = Math.max(1.5, pierTop - pierBottom);

  addShadowMesh(g, new THREE.BoxGeometry(5.8, 0.35, 3.6), mats.water, 0, 0.25, 0);
  addShadowMesh(g, new THREE.BoxGeometry(1.1, pierH, 3.8), mats.stoneWall, -1.65, (pierTop + pierBottom) * 0.5, 0);
  addShadowMesh(g, new THREE.BoxGeometry(1.1, pierH, 3.8), mats.stoneWall, 1.65, (pierTop + pierBottom) * 0.5, 0);
  addShadowMesh(g, new THREE.BoxGeometry(4.8, 0.36, 3.6), mats.stoneWall, 0, 1.55, 0);
  addShadowMesh(g, new THREE.BoxGeometry(2.6, 1.35, 0.22), mats.wood, 0, 1.45, -1.2);
  addShadowMesh(g, new THREE.BoxGeometry(3.6, 0.24, 0.28), mats.wood, 0, 2.35, -1.2);
  return g;
}

function buildOutpost(mats, state, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const topH = 0.34;
  const deltaY = topH - 0.26;

  // 石砌包边院场 + 深埋基座 + 入口石阶
  buildAdaptiveFoundation(g, {
    w: 7.6,
    d: 5.6,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.dirtRoad,
    skirtMat: mats.stoneWall,
    corniceMat: mats.stoneWall,
    steps: { x: -1.7, z: 5.6 / 2 + 0.32, width: 1.8 }
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 驿站红砖房
  addShadowMesh(upper, new THREE.BoxGeometry(3.4, 2.1, 2.8), mats.redBrick, -1.7, 1.28, -0.6);
  const roof = createGableRoof(3.8, 0.95, 3.1, mats.greyTile, mats.redBrick);
  roof.position.set(-1.7, 2.32, -0.6);
  upper.add(roof);
  addShadowMesh(upper, new THREE.BoxGeometry(0.95, 1.45, 0.12), mats.wood, -1.7, 1.0, 0.82);

  // 机井水塔（研发 diesel_well 或 well_irrigation 后建起！）
  if (hasTech(state, 'diesel_well') || hasTech(state, 'well_irrigation')) {
    for (const [dx, dz] of [[1.1, -1.2], [2.4, -1.2], [1.1, 0.1], [2.4, 0.1]]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.18, 2.8, 0.18), mats.darkMetal, dx, 1.55, dz);
    }
    addShadowMesh(upper, new THREE.CylinderGeometry(1.05, 1.05, 1.5, 14), mats.water, 1.75, 3.55, -0.55);
    addShadowMesh(upper, new THREE.ConeGeometry(1.2, 0.72, 14), mats.redTile, 1.75, 4.65, -0.55);
  }
  // 东方红拖拉机（研发 tractor 后驶入驿站！）
  if (hasTech(state, 'tractor')) {
    const tr = new THREE.Group();
    tr.position.set(1.6, 0.26, 1.65);
    tr.rotation.y = -0.35;
    addShadowMesh(tr, new THREE.BoxGeometry(1.9, 0.78, 1.05), mats.redFlag, 0, 0.75, 0);
    addShadowMesh(tr, new THREE.BoxGeometry(0.75, 0.65, 0.92), mats.wood, 0.45, 1.32, 0);
    addShadowMesh(tr, new THREE.CylinderGeometry(0.08, 0.08, 0.85, 8), mats.darkMetal, -0.68, 1.35, 0);
    for (const sz of [-0.6, 0.6]) {
      addShadowMesh(tr, new THREE.CylinderGeometry(0.54, 0.54, 0.24, 12), mats.darkMetal, 0.5, 0.54, sz, Math.PI / 2, 0, 0);
      addShadowMesh(tr, new THREE.CylinderGeometry(0.36, 0.36, 0.2, 12), mats.darkMetal, -0.58, 0.36, sz, Math.PI / 2, 0, 0);
    }
    upper.add(tr);
  }
  return g;
}

function buildPreviewSite(mats, tile, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const pct = tile.projectRequired
    ? Math.max(0, Math.min(1, (tile.projectProgress || 0) / tile.projectRequired))
    : 0;
  const siteW = Math.max(3.6, (tile.w || 4) * 2 - 0.3);
  const siteD = Math.max(3.6, (tile.d || 4) * 2 - 0.3);
  const hw = siteW / 2;
  const hd = siteD / 2;
  const topH = 0.24;
  const deltaY = topH - 0.19;

  // 深埋施工场坪基座，确保在建工地任何角落都不悬空
  const { skirtBottom } = buildAdaptiveFoundation(g, {
    w: siteW,
    d: siteD,
    topH,
    baseY,
    worldX,
    worldZ,
    rotY,
    topMat: mats.dirtRoad,
    skirtMat: mats.stoneWall,
    corniceMat: mats.dirtRoad
  });

  const upper = new THREE.Group();
  upper.position.y = deltaY;
  g.add(upper);

  // 四角勘探标桩
  for (const [dx, dz] of [[-hw + 0.35, -hd + 0.35], [hw - 0.35, -hd + 0.35], [-hw + 0.35, hd - 0.35], [hw - 0.35, hd - 0.35]]) {
    addShadowMesh(upper, new THREE.CylinderGeometry(0.08, 0.1, 1.25, 6), mats.wood, dx, 0.68, dz);
  }
  if (tile.kind === 'canal') {
    addShadowMesh(upper, new THREE.BoxGeometry(Math.min(4.6, siteW - 0.8), 0.95, Math.min(2.8, siteD - 1.0)), mats.stoneWall, 0, 0.52, 0);
  } else if (
    tile.kind === 'research' ||
    tile.kind === 'outpost' ||
    tile.kind === 'brick_kiln' ||
    tile.kind === 'tractor_station'
  ) {
    const spanX = hw - 0.8;
    const spanZ = hd - 0.8;
    for (const px of [-spanX, 0, spanX]) {
      addShadowMesh(upper, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.woodLight, px, 1.05, -spanZ);
      addShadowMesh(upper, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.woodLight, px, 1.05, spanZ);
      addShadowMesh(upper, new THREE.BoxGeometry(0.16, 0.16, spanZ * 2 + 0.2), mats.woodLight, px, 2.0, 0);
    }
  } else {
    // 有机扰动多簇矮灌木随开荒进度减少（复用手绘叶簇材质 foliageDeep/foliageMid + 2 组 InstancedMesh 批处理降 Draw Call）
    const bushCount = Math.max(1, Math.round((1 - pct) * 8));
    const deepClumps = [];
    const midClumps = [];
    const siteSeed = tile.id
      ? tile.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
      : 17;

    // 每处灌木位由 3–4 簇高低错落、非对称缩放的有机叶团构成，彻底消除塑料圆球感
    const clumpOffsets = [
      // [ox, oy, oz, sx, sy, sz, layer, heightBias]
      [0.0, 0.34, 0.0, 0.56, 0.44, 0.52, 'deep', 0.44],
      [-0.36, 0.28, 0.24, 0.42, 0.34, 0.40, 'mid', 0.72],
      [0.34, 0.30, -0.22, 0.44, 0.36, 0.42, 'deep', 0.56],
      [0.08, 0.50, 0.14, 0.36, 0.30, 0.34, 'mid', 0.92]
    ];

    for (let i = 0; i < bushCount; i++) {
      const h1 = Math.sin((siteSeed + i * 19.31) * 12.9898) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin((siteSeed + i * 31.17) * 78.233) * 24634.6345;
      const r2 = h2 - Math.floor(h2);

      // 打破呆板 4×2 排列，注入自然散布偏移
      const bx = -hw * 0.66 + (i % 4) * ((siteW * 0.66) / 3) + (r1 - 0.5) * 0.46;
      const bz = -hd * 0.42 + Math.floor(i / 4) * (siteD * 0.42) + (r2 - 0.5) * 0.42;
      const bushScale = 0.86 + (i % 2) * 0.18 + r1 * 0.16;
      const bushRot = (r1 * 2 + i * 1.15) * Math.PI;
      const cosR = Math.cos(bushRot);
      const sinR = Math.sin(bushRot);
      const subCount = i % 2 === 0 ? 4 : 3;

      for (let c = 0; c < subCount; c++) {
        const [ox, oy, oz, sx, sy, sz, layer, heightBias] = clumpOffsets[c];
        const rx = (ox * cosR - oz * sinR) * bushScale;
        const rz = (ox * sinR + oz * cosR) * bushScale;
        const ch = Math.sin((siteSeed + i * 13 + c * 7.7) * 41.23) * 19283.47;
        const cr = ch - Math.floor(ch);
        const entry = {
          x: bx + rx,
          y: 0.18 + oy * bushScale,
          z: bz + rz,
          sx: sx * bushScale * (0.88 + cr * 0.24),
          sy: sy * bushScale * (0.86 + r2 * 0.22),
          sz: sz * bushScale * (0.88 + (1 - cr) * 0.24),
          rotY: bushRot + c * 1.3,
          tiltX: (cr - 0.5) * 0.24,
          tiltZ: (r2 - 0.5) * 0.22,
          heightBias,
          warmMix: cr
        };
        if (layer === 'deep') deepClumps.push(entry);
        else midClumps.push(entry);
      }
    }

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    const addShrubBatch = (entries, mat, name, geoSeed) => {
      if (entries.length === 0) return;
      const shrubGeo = createOrganicCanopyGeometry(1.0, {
        detail: 1,
        seed: geoSeed,
        amplitude: 0.18,
        flattenBottom: 0.34,
        scaleX: 1.06,
        scaleY: 0.84,
        scaleZ: 1.02
      });
      const inst = new THREE.InstancedMesh(shrubGeo, mat, entries.length);
      inst.name = name;
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let idx = 0; idx < entries.length; idx++) {
        const e = entries[idx];
        dummy.position.set(e.x, e.y, e.z);
        dummy.rotation.set(e.tiltX, e.rotY, e.tiltZ);
        dummy.scale.set(e.sx, e.sy, e.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        const lum = 0.86 + e.heightBias * 0.14;
        tmpCol.setRGB(
          Math.min(1.05, lum * (0.93 + e.warmMix * 0.14)),
          Math.min(1.05, lum * 1.0),
          Math.min(1.02, lum * (1.01 - e.warmMix * 0.14))
        );
        inst.setColorAt(idx, tmpCol);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.updateMatrix();
      inst.matrixAutoUpdate = false;
      upper.add(inst);
    };

    addShrubBatch(deepClumps, mats.foliageDeep, 'PreviewShrubsDeepInstanced', 61);
    addShrubBatch(midClumps, mats.foliageMid || mats.foliageDeep, 'PreviewShrubsMidInstanced', 73);
  }
  // 地面施工进度条（深埋底座，坡地不悬空）
  const barW = Math.min(5.4, siteW - 0.8);
  const barTop = topH + 0.13;
  const barH = Math.max(0.24, barTop - skirtBottom);
  addShadowMesh(
    g,
    new THREE.BoxGeometry(barW + 0.2, barH, 0.42),
    mats.stoneWall,
    0,
    (barTop + skirtBottom) * 0.5,
    hd + 0.35
  );
  if (pct > 0.01) {
    const bw = barW * pct;
    addShadowMesh(g, new THREE.BoxGeometry(bw, 0.2, 0.36), mats.gold, -barW / 2 + bw / 2, barTop + 0.04, hd + 0.35);
  }
  return g;
}

function buildFogPlume(mats) {
  const g = new THREE.Group();
  const offsets = [[-2.2, 2.4, -1.1, 7.5], [1.8, 2.8, 0.8, 8.2], [0.2, 3.1, -1.8, 7.0], [-0.8, 2.2, 1.8, 6.8]];
  for (const [fx, fy, fz, sc] of offsets) {
    const sp = new THREE.Sprite(mats.cloudSprite);
    sp.position.set(fx, fy, fz);
    sp.scale.set(sc, sc * 0.62, 1);
    g.add(sp);
  }
  return g;
}

// 确定性分配空闲社员到大队部（最多 2 人）与已解锁社员民居院落（每座最多 2 人，不重复出现）
function getTileIdleVillagers(state, tile) {
  if (!state || !tile) return [];
  if (tile.fog === 'shrouded' || tile.fog === 'preview') return [];
  if (tile.kind !== 'hq' && tile.kind !== 'dorm') return [];
  const idleAll = getIdleVillagers(state);
  if (!idleAll || idleAll.length === 0) return [];

  const tiles = Array.isArray(state.tiles) ? state.tiles : [];
  const hostTiles = [];
  for (const t of tiles) {
    if (t.kind === 'hq' && t.fog !== 'shrouded' && t.fog !== 'preview') hostTiles.push(t);
  }
  for (const t of tiles) {
    if (t.kind === 'dorm' && t.fog !== 'shrouded' && t.fog !== 'preview') hostTiles.push(t);
  }
  const hostIndex = hostTiles.findIndex((t) => t.id === tile.id);
  if (hostIndex < 0) return [];
  const start = hostIndex * 2;
  return idleAll.slice(start, start + 2);
}

// ========== 8. 建造/搬迁 3D 半透明虚影蓝图构造器（零阴影、匹配真实足迹与剪影）==========
export function buildGhostGroup(catalogItem, mats) {
  const g = new THREE.Group();
  const mat = (mats && mats.ghostValid) || new THREE.MeshStandardMaterial({
    color: 0x38b86a,
    transparent: true,
    opacity: 0.56,
    depthWrite: false
  });

  const addGhost = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
    return m;
  };

  if (!catalogItem) {
    addGhost(new THREE.BoxGeometry(1.94, 0.18, 1.94), 0, 0.09, 0);
    return g;
  }

  // 1×1 道路块
  if (catalogItem.isRoad || catalogItem.kind === 'road') {
    addGhost(new THREE.BoxGeometry(1.94, 0.18, 1.94), 0, 0.09, 0);
    return g;
  }

  const w = (catalogItem.w || 3) * 2;
  const d = (catalogItem.d || 3) * 2;
  const kind = catalogItem.kind;

  if (kind === 'field') {
    if (catalogItem.soilType === 'terrace') {
      // 4 阶上升梯田虚影
      const tiers = [
        { z: 2.85, y: 0.35, tw: 9.2, td: 1.9 },
        { z: 0.95, y: 1.15, tw: 8.6, td: 1.9 },
        { z: -0.95, y: 1.98, tw: 8.0, td: 1.9 },
        { z: -2.85, y: 2.82, tw: 7.3, td: 1.85 }
      ];
      for (const t of tiers) {
        addGhost(new THREE.BoxGeometry(t.tw, 0.75, t.td), 0, t.y - 0.15, t.z);
      }
    } else if (catalogItem.soilType === 'paddy') {
      // 沉水田埂框 + 水面
      addGhost(new THREE.BoxGeometry(w - 0.4, 0.24, d - 0.4), 0, 0.14, 0);
      addGhost(new THREE.BoxGeometry(w - 0.2, 0.38, 0.35), 0, 0.22, (d - 0.55) / 2);
      addGhost(new THREE.BoxGeometry(w - 0.2, 0.38, 0.35), 0, 0.22, -(d - 0.55) / 2);
      addGhost(new THREE.BoxGeometry(0.35, 0.38, d - 0.5), -(w - 0.55) / 2, 0.22, 0);
      addGhost(new THREE.BoxGeometry(0.35, 0.38, d - 0.5), (w - 0.55) / 2, 0.22, 0);
    } else {
      // 常规熟田耕地
      addGhost(new THREE.BoxGeometry(w - 0.35, 0.3, d - 0.35), 0, 0.16, 0);
      for (let i = -2; i <= 2; i++) {
        addGhost(new THREE.BoxGeometry(w - 0.9, 0.12, 0.32), 0, 0.36, i * 1.2);
      }
    }
  } else if (kind === 'hq') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.28, d - 0.4), 0, 0.14, 0);
    addGhost(new THREE.BoxGeometry(5.2, 2.2, 2.9), -0.3, 1.35, -0.8);
    addGhost(new THREE.ConeGeometry(3.4, 1.25, 4), -0.3, 3.05, -0.8, 0, Math.PI / 4, 0);
    addGhost(new THREE.CylinderGeometry(0.07, 0.08, 4.4, 6), 0.5, 2.3, 1.6);
  } else if (kind === 'granary') {
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.26, d - 0.35), 0, 0.13, 0);
    for (const [cx, cz, r, h] of [[-1.15, -0.35, 1.25, 2.3], [1.2, 0.25, 1.08, 1.95]]) {
      addGhost(new THREE.CylinderGeometry(r, r, h, 14), cx, 0.26 + h / 2, cz);
      addGhost(new THREE.ConeGeometry(r + 0.25, 1.15, 14), cx, 0.26 + h + 0.55, cz);
    }
  } else if (kind === 'livestock') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.2, d - 0.4), 0, 0.1, 0);
    addGhost(new THREE.BoxGeometry(3.6, 1.75, 2.2), -1.4, 1.05, -1.2);
    addGhost(new THREE.BoxGeometry(2.2, 1.35, 1.8), 1.8, 0.85, -1.3);
    addGhost(new THREE.BoxGeometry(w - 0.6, 0.65, 0.14), 0, 0.48, d / 2 - 0.35);
  } else if (kind === 'research') {
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.24, d - 0.35), 0, 0.12, 0);
    addGhost(new THREE.BoxGeometry(2.3, 1.9, 2.6), -1.35, 1.15, -0.2);
    const archGeo = new THREE.CylinderGeometry(1.18, 1.18, 2.7, 12, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    addGhost(archGeo, 1.15, 0.72, -0.2);
    addGhost(new THREE.BoxGeometry(2.4, 0.65, 2.5), 1.15, 0.52, -0.2);
  } else if (kind === 'self_plot') {
    addGhost(new THREE.BoxGeometry(w - 0.5, 0.26, d - 0.7), 0, 0.13, 0);
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.52, 0.12), 0, 0.38, (d - 0.6) / 2);
    addGhost(new THREE.BoxGeometry(w - 0.35, 0.52, 0.12), 0, 0.38, -(d - 0.6) / 2);
  } else if (kind === 'well') {
    addGhost(new THREE.BoxGeometry(3.65, 0.28, 3.65), 0, 0.14, 0);
    addGhost(new THREE.BoxGeometry(1.52, 1.52, 1.48), -0.82, 0.96, -0.68);
    addGhost(new THREE.BoxGeometry(1.86, 0.16, 1.76), -0.82, 1.82, -0.68, 0.18, 0, 0);
    addGhost(new THREE.CylinderGeometry(0.28, 0.32, 1.0, 10), 0.72, 0.8, -0.65);
    addGhost(new THREE.TorusGeometry(0.34, 0.06, 8, 14), 0.72, 1.12, -0.32);
    addGhost(new THREE.BoxGeometry(2.15, 0.5, 1.15), -0.15, 0.45, 0.88);
  } else if (kind === 'dorm') {
    addGhost(new THREE.BoxGeometry(5.65, 0.34, 3.65), 0, 0.17, 0);
    addGhost(new THREE.BoxGeometry(1.35, 0.22, 0.44), 0, 0.11, 2.04);
    addGhost(new THREE.BoxGeometry(4.46, 1.78, 1.94), -0.15, 1.23, -0.58);
    // 横脊双坡民居屋顶剪影（前檐朝向院落）
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.14, 0);
    roofShape.lineTo(1.14, 0);
    roofShape.lineTo(0, 1.02);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 4.90, bevelEnabled: false });
    roofGeo.translate(0, 0, -2.45);
    roofGeo.rotateY(Math.PI / 2);
    addGhost(roofGeo, -0.15, 2.10, -0.58);
    addGhost(new THREE.BoxGeometry(0.38, 1.16, 0.38), 1.55, 2.74, -1.02);
    addGhost(new THREE.BoxGeometry(1.85, 0.46, 0.08), -1.68, 0.57, 1.58);
    addGhost(new THREE.BoxGeometry(1.85, 0.46, 0.08), 1.68, 0.57, 1.58);
  } else if (kind === 'threshing') {
    addGhost(new THREE.CylinderGeometry(1.82, 1.9, 0.26, 20), 0, 0.13, 0);
    addGhost(new THREE.CylinderGeometry(0.66, 0.72, 0.45, 14), -0.68, 0.46, -0.35);
    addGhost(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 10), -0.42, 0.86, -0.23, 0, 0.42, Math.PI / 2);
    addGhost(new THREE.BoxGeometry(1.56, 0.14, 1.12), 0.58, 0.3, 0.58, 0, -0.24, 0);
    addGhost(new THREE.ConeGeometry(0.48, 1.08, 10), 0.85, 0.78, -0.78);
  } else if (kind === 'mill') {
    addGhost(new THREE.BoxGeometry(5.65, 0.36, 5.65), 0, 0.18, 0);
    addGhost(new THREE.BoxGeometry(3.45, 2.1, 2.95), -0.55, 1.4, -0.62);
    addGhost(new THREE.TorusGeometry(0.92, 0.1, 8, 16), 1.62, 1.64, -0.62, 0, Math.PI / 2, 0);
    addGhost(new THREE.CylinderGeometry(0.62, 0.68, 0.56, 14), -1.35, 0.64, 1.72);
  } else if (kind === 'oil_press') {
    addGhost(new THREE.BoxGeometry(5.65, 0.36, 5.65), 0, 0.18, 0);
    addGhost(new THREE.BoxGeometry(3.40, 2.02, 2.70), -0.78, 1.37, -0.82);
    addGhost(new THREE.BoxGeometry(0.46, 1.5, 0.46), -2.02, 3.1, -1.62);
    addGhost(new THREE.BoxGeometry(1.75, 1.9, 2.65), 1.75, 1.3, -0.66);
  } else if (kind === 'bamboo_shop') {
    addGhost(new THREE.BoxGeometry(5.65, 0.34, 3.65), 0, 0.17, 0);
    addGhost(new THREE.BoxGeometry(4.25, 1.85, 2.15), -0.15, 1.26, -0.52);
    addGhost(new THREE.CylinderGeometry(0.32, 0.24, 0.52, 10), -1.35, 0.60, 1.15);
    addGhost(new THREE.CylinderGeometry(0.32, 0.24, 0.52, 10), 1.26, 0.60, 1.16);
  } else if (kind === 'canteen') {
    addGhost(new THREE.BoxGeometry(7.55, 0.38, 5.55), 0, 0.19, 0);
    addGhost(new THREE.BoxGeometry(5.15, 2.25, 2.86), -0.58, 1.50, -0.82);
    addGhost(new THREE.BoxGeometry(1.48, 1.62, 2.24), 2.68, 1.19, -0.86);
    addGhost(new THREE.BoxGeometry(1.56, 0.58, 0.72), -1.85, 0.67, 1.62);
    addGhost(new THREE.BoxGeometry(1.56, 0.58, 0.72), 0.85, 0.67, 1.62);
  } else if (kind === 'outpost') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.26, d - 0.4), 0, 0.13, 0);
    addGhost(new THREE.BoxGeometry(3.4, 2.1, 2.8), -1.7, 1.25, -0.6);
    addGhost(new THREE.CylinderGeometry(1.0, 1.0, 2.8, 12), 1.75, 1.65, -0.55);
  } else if (addS2GhostMeshes(kind, addGhost)) {
    // S2 时代地标虚影由 buildings/s2Buildings.js 构建
  } else {
    addGhost(new THREE.BoxGeometry(w - 0.4, 1.6, d - 0.4), 0, 0.8, 0);
  }

  g.traverse((obj) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
  });

  return g;
}

// 总入口：为单个节点构建完整 3D 组（支持任意自由摆放坐标、动态建筑等级、新建筑模型与在岗 3D 社员）
export function buildNodeGroup(tile, state, mats, isSelected, animRefs) {
  const pos = getEntityWorldPos(tile);
  const group = new THREE.Group();
  const baseY = getTerrainHeight(pos.x, pos.z);
  group.position.set(pos.x, baseY, pos.z);
  group.rotation.y = pos.rotY || 0;
  group.userData.tileId = tile.id;

  const level = (state.buildingLevels && state.buildingLevels[tile.id]) || tile.level || 1;
  const fp = { worldX: pos.x, worldZ: pos.z, rotY: pos.rotY || 0, baseY };

  let body;
  let workerBaseY = 0.28;
  if (tile.fog === 'shrouded') {
    body = buildFogPlume(mats);
  } else if (tile.fog === 'preview') {
    body = buildPreviewSite(mats, tile, fp);
    workerBaseY = 0.25;
  } else if (tile.kind === 'hq') {
    body = buildHQ(mats, level, state, animRefs, fp);
    body.scale.set(0.93, 0.96, 0.86);
    workerBaseY = 0.42;
  } else if (tile.kind === 'granary') {
    body = buildGranary(mats, level, state, fp);
    body.scale.set(0.82, 0.94, 0.95);
    workerBaseY = 0.38;
  } else if (tile.kind === 'livestock') {
    body = buildLivestock(mats, level, animRefs, fp);
    body.scale.set(0.93, 0.96, 0.9);
    workerBaseY = 0.29;
  } else if (tile.kind === 'research') {
    body = buildTechHouse(mats, level, animRefs, fp);
    body.scale.set(0.77, 0.94, 0.96);
    workerBaseY = 0.34;
  } else if (tile.kind === 'field') {
    body = buildFieldPlot(mats, tile, state, animRefs, fp);
    workerBaseY = tile.soilType === 'terrace' ? 0.45 : 0.28;
  } else if (tile.kind === 'self_plot') {
    body = buildSelfPlot(mats, fp);
    workerBaseY = 0.28;
  } else if (tile.kind === 'canal') {
    body = buildCanalSluice(mats, fp);
    workerBaseY = 0.32;
  } else if (tile.kind === 'well') {
    body = buildWell(mats, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'dorm') {
    body = buildDorm(mats, level, animRefs, fp);
    workerBaseY = level >= 3 ? 0.42 : level === 2 ? 0.38 : 0.34;
  } else if (tile.kind === 'threshing') {
    body = buildThreshing(mats, fp);
    workerBaseY = 0.28;
  } else if (tile.kind === 'mill') {
    body = buildMill(mats, animRefs, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'oil_press') {
    body = buildOilPress(mats, animRefs, fp);
    workerBaseY = 0.36;
  } else if (tile.kind === 'bamboo_shop') {
    body = buildBambooShop(mats, fp);
    workerBaseY = 0.34;
  } else if (tile.kind === 'canteen') {
    body = buildCanteen(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else if (tile.kind === 'market_stall') {
    body = buildMarketStallMesh(mats, animRefs, fp);
    workerBaseY = 0.34;
  } else if (tile.kind === 'brick_kiln') {
    body = buildBrickKilnMesh(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else if (tile.kind === 'tractor_station') {
    body = buildTractorStationMesh(mats, animRefs, fp);
    workerBaseY = 0.38;
  } else {
    body = buildOutpost(mats, state, fp);
    workerBaseY = 0.34;
  }
  group.add(body);

  // 竞赛红旗插到对应地块上
  if (state.contest && state.contest.active && state.contest.targetTileId === tile.id) {
    const flagX = Math.max(1.5, ((tile.w || 4) * 2) / 2 - 0.6);
    const flagZ = -Math.max(1.2, ((tile.d || 4) * 2) / 2 - 0.8);
    addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 3.6, 6), mats.wood, flagX, 1.85, flagZ);
    const flagGeo = new THREE.PlaneGeometry(1.3, 0.78, 6, 2);
    flagGeo.translate(0.65, 0, 0);
    const flag = new THREE.Mesh(flagGeo, mats.redFlag);
    flag.position.set(flagX + 0.02, 3.25, flagZ);
    flag.castShadow = true;
    group.add(flag);
    if (animRefs && animRefs.flags) animRefs.flags.push(flag);
  }

  // 在岗精细 3D 社员与大队部/民居院落闲暇社员（按地块类型自然朝向作物/工位/交谈，告别陈列架排排站）
  if (tile.fog !== 'shrouded') {
    const workers = getTileWorkers(state, tile.id);
    const getNaturalWorkerSpot = (idx, total) => {
      if (tile.fog === 'preview') {
        const hw = Math.max(1.4, ((tile.w || 4) * 2) * 0.36);
        const hd = Math.max(1.4, ((tile.d || 4) * 2) * 0.36);
        const presets = [
          [-hw * 0.72, workerBaseY, hd * 0.78],
          [hw * 0.75, workerBaseY, hd * 0.62],
          [-hw * 0.80, workerBaseY, -hd * 0.35],
          [hw * 0.68, workerBaseY, -hd * 0.52],
          [0.15, workerBaseY, hd * 0.88],
          [-0.25, workerBaseY, -hd * 0.78]
        ];
        const p = presets[idx % presets.length];
        const rotInward = Math.atan2(-p[0], -p[2]) + (idx % 2 === 0 ? 0.14 : -0.14);
        return [p[0], p[1], p[2], rotInward];
      }
      if (tile.kind === 'field') {
        if (tile.soilType === 'terrace') {
          // 分布于四阶石砌梯田不同高程田埂与垄间，面朝梯田作物耕作
          const spots = [
            [-2.15, 0.49, 2.94, Math.PI - 0.52],
            [1.92, 1.29, 1.06, -Math.PI + 0.58],
            [-1.48, 2.12, -0.82, Math.PI - 0.46],
            [1.52, 2.96, -2.72, -Math.PI + 0.44],
            [0.32, 0.49, 2.90, Math.PI + 0.22],
            [-2.25, 1.29, 0.98, 1.95]
          ];
          return spots[idx % spots.length];
        }
        if (tile.soilType === 'paddy') {
          // 水田插秧/管水：沿浅水田垄分散站立，自然面朝稻田内侧
          const spots = [
            [-1.85, 0.32, 2.52, Math.PI - 0.42],
            [2.18, 0.32, 1.38, -Math.PI * 0.66],
            [-2.35, 0.32, -0.88, 1.24],
            [1.42, 0.32, -2.25, -0.46],
            [0.36, 0.32, 2.74, Math.PI + 0.20],
            [-0.78, 0.32, -2.38, 0.36]
          ];
          return spots[idx % spots.length];
        }
        // 常规旱田熟地：错落分布于田垄边缘与垄沟，面向田内作物锄地/巡田
        const spots = [
          [-2.05, 0.38, 2.44, Math.PI - 0.48],
          [2.24, 0.38, 1.26, -Math.PI * 0.62],
          [-2.40, 0.38, -0.96, 1.18],
          [1.36, 0.38, -2.34, -0.38],
          [0.44, 0.38, 2.66, Math.PI + 0.24],
          [-0.68, 0.38, -2.40, 0.38]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'self_plot') {
        const spots = [
          [-1.52, 0.30, 1.82, Math.PI - 0.56],
          [1.58, 0.30, 1.44, -Math.PI * 0.68],
          [-1.68, 0.30, -1.32, 0.96],
          [1.42, 0.30, -1.52, -0.82]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'livestock') {
        const spots = [
          [-1.92, workerBaseY, 2.22, Math.PI - 0.52],
          [1.64, workerBaseY, 2.16, -Math.PI + 0.58],
          [-0.12, workerBaseY, 2.28, Math.PI - 0.14],
          [-2.58, workerBaseY, 0.58, 1.38]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'research') {
        const spots = [
          [0.86, workerBaseY, 2.36, Math.PI - 0.18],
          [-1.28, workerBaseY, 2.12, Math.PI - 0.38],
          [2.02, workerBaseY, 1.84, -1.88],
          [-0.26, workerBaseY, 2.30, Math.PI + 0.24]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'granary') {
        const spots = [
          [-1.52, workerBaseY, 2.30, Math.PI - 0.44],
          [1.18, workerBaseY, 2.24, -Math.PI + 0.52],
          [0.06, workerBaseY, 2.46, Math.PI - 0.12]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'threshing') {
        const spots = [
          [-0.96, workerBaseY, 0.88, Math.PI - 0.54],
          [0.94, workerBaseY, 1.16, -Math.PI + 0.64],
          [0.14, workerBaseY, -1.10, 0.24]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'hq') {
        const spots = [
          [-1.72, workerBaseY, 1.62, Math.PI - 0.58],
          [1.76, workerBaseY, 1.56, -Math.PI + 0.62],
          [-0.58, workerBaseY, 2.18, 0.64],
          [0.72, workerBaseY, 2.14, -0.68]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'mill') {
        const spots = [
          [-0.48, workerBaseY, 1.88, -1.18],
          [0.62, workerBaseY, 1.82, Math.PI - 0.42]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'oil_press') {
        const spots = [
          [0.86, workerBaseY, 0.92, 1.15],
          [-0.64, workerBaseY, 1.24, Math.PI - 0.25]
        ];
        return spots[idx % spots.length];
      }
      if (tile.kind === 'bamboo_shop') {
        const spots = [
          [-0.45, workerBaseY, 0.88, Math.PI - 0.22],
          [0.58, workerBaseY, 0.96, -Math.PI + 0.36]
        ];
        return spots[idx % spots.length];
      }
      const workerZBase = Math.min(2.35, ((tile.d || 3) * 2) / 2 - 0.72);
      const workerSpan = Math.min(1.25, total > 1 ? 2.8 / (total - 1) : 1.25);
      const workerStartX = total === 1 ? -0.42 : -((total - 1) * workerSpan) * 0.5;
      const wx = workerStartX + idx * workerSpan;
      const wz = workerZBase - (idx % 2) * 0.34;
      const rotInward = Math.atan2(-wx, -wz) + (idx % 2 === 0 ? 0.18 : -0.18);
      return [wx, workerBaseY, wz, rotInward];
    };

    workers.forEach((w, idx) => {
      const fig = createSculptedVillager3D(w, { mode: 'work', idx });
      const [wx, wy, wz, baseRotY] = getNaturalWorkerSpot(idx, workers.length);
      const phase = idx * 2.1 + pos.x * 0.7 + pos.z * 0.3;
      fig.position.set(wx, wy, wz);
      fig.rotation.y = baseRotY;
      Object.assign(fig.userData, { baseX: wx, baseY: wy, baseZ: wz, baseRotY, phase });
      if (fig.userData.rig) fig.userData.rig.phase = phase;
      group.add(fig);
      if (animRefs && animRefs.villagers) animRefs.villagers.push(fig);
    });

    const idleList = getTileIdleVillagers(state, tile);
    if (idleList.length > 0) {
      // 院落闲聊双人组：自然微侧面对彼此（±0.68 rad 经典 3/4 交谈站位）
      const spots = tile.kind === 'hq'
        ? [[-1.16, 2.08, 0.68], [1.22, 2.02, -0.72]]
        : [[-0.54, 1.16, 0.66], [0.56, 1.22, -0.70]];
      idleList.forEach((v, idx) => {
        const spot = spots[idx % spots.length];
        const fig = createSculptedVillager3D(v, { mode: 'idle', idx });
        const ix = spot[0];
        const iy = workerBaseY;
        const iz = spot[1];
        const baseRotY = spot[2];
        const phase = idx * 2.7 + pos.x * 0.9 + pos.z * 0.5;
        fig.position.set(ix, iy, iz);
        fig.rotation.y = baseRotY;
        Object.assign(fig.userData, { baseX: ix, baseY: iy, baseZ: iz, baseRotY, phase });
        if (fig.userData.rig) fig.userData.rig.phase = phase;
        group.add(fig);
        if (animRefs && animRefs.villagers) animRefs.villagers.push(fig);
      });
    }
  }

  // 递归标记 tileId 供 Raycaster 精确拾取
  group.traverse((obj) => {
    obj.userData.tileId = tile.id;
  });

  return group;
}
