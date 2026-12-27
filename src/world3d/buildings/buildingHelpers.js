import * as THREE from 'three';
import { getTerrainHeight } from '../../data/terrainMath.js';

// 通用辅助：双坡人字瓦顶（带出檐与屋脊）
export function createGableRoof(w, h, d, roofMat, gableMat) {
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

export function addShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addNoShadowMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// 为使用 mats.grass（vertexColors: true）的田埂方块填充白色顶点色，兼容四季草地染色
export function createVertexColoredBox(w, h, d) {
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
export function sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w, d) {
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
export function buildAdaptiveFoundation(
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
