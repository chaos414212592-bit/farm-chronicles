import * as THREE from 'three';
import {
  createGableRoof,
  addShadowMesh,
  addNoShadowMesh,
  createOxModel,
  createPigModel,
  buildAdaptiveFoundation
} from './buildingHelpers.js';

// ========== 1. 大队部 / 村委服务中心（Lv.1 → Lv.2 → Lv.3）==========
export function buildHQ(mats, level, state, animRefs, fp = {}) {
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
export function buildGranary(mats, level, state, fp = {}) {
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
export function buildLivestock(mats, level, animRefs, fp = {}) {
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
export function buildTechHouse(mats, level, animRefs, fp = {}) {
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
    for (const [rx, rz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
      addShadowMesh(drone, new THREE.BoxGeometry(0.48, 0.04, 0.06), mats.darkMetal, rx * 0.5, 0, rz * 0.5, 0, Math.atan2(rz, rx), 0);
      addShadowMesh(drone, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), mats.darkMetal, rx, 0.08, rz);
    }
    upper.add(drone);
    if (animRefs && animRefs.drones) animRefs.drones.push(drone);
  }
  return g;
}

// 6B. 社员民居 / 新村住宅（3×2 = 6m×4m，Lv.1 土坯民房 → Lv.2 青砖瓦房院 → Lv.3 二层新村小楼）
export function buildDorm(mats, level = 1, animRefs, fp = {}) {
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

// 6G. 大队食堂（4×3 = 8m×6m）：深埋青石礼堂院台基 + 红砖白墙红瓦大饭堂 + 双炊烟灶烟囱 + 院前木餐桌长凳与双红灯笼
export function buildCanteen(mats, animRefs, fp = {}) {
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
