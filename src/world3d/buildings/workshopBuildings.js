import * as THREE from 'three';
import { hasTech } from '../../engine/simulation.js';
import {
  createGableRoof,
  addShadowMesh,
  addNoShadowMesh,
  sampleFootprintMinRel,
  buildAdaptiveFoundation
} from './buildingHelpers.js';

// 6A. 电灌机井（2×2 = 4m×4m）：青石井台 + 红砖小泵房红瓦斜顶 + 绿色铸铁水泵飞轮 + 蓄水石槽 + 拱形混凝土出水口
export function buildWell(mats, fp = {}) {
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

// 6C. 晒谷石碾场（2×2 = 4m×4m）：深埋圆形青石晒场 + 精雕石碾盘与石滚 + 金黄晒谷竹席 + 堆叠稻草垛
export function buildThreshing(mats, fp = {}) {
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
export function buildMill(mats, animRefs, fp = {}) {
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
export function buildOilPress(mats, animRefs, fp = {}) {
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
export function buildBambooShop(mats, fp = {}) {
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

// 古渠水闸
export function buildCanalSluice(mats, fp = {}) {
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

// 公社公路驿口
export function buildOutpost(mats, state, fp = {}) {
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
