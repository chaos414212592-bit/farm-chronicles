import * as THREE from 'three';
import { getEntityWorldPos, getTerrainHeight } from './TerrainAndFoliage.js';
import { getTileWorkers, hasTech } from '../engine/simulation.js';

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

// ========== 1. 大队部 / 村委服务中心（Lv.1 → Lv.2 → Lv.3）==========
function buildHQ(mats, level, state, animRefs, nodePos, baseY) {
  const g = new THREE.Group();
  // 院落石砌平台
  addShadowMesh(g, new THREE.BoxGeometry(8.2, 0.32, 6.8), mats.stoneWall, 0, 0.16, 0);

  const registerChimney = (lx, ly, lz) => {
    if (!animRefs || !animRefs.chimneys || !nodePos) return;
    const rotY = nodePos.rotY || 0;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    animRefs.chimneys.push({
      x: nodePos.x + lx * cosR + lz * sinR,
      y: baseY + ly,
      z: nodePos.z - lx * sinR + lz * cosR
    });
  };

  if (level === 1) {
    // Lv.1：1960s 红砖红瓦生产大队部 + 砖砌门楼 + 村头大喇叭 + 红灯笼 + 砖烟囱
    addShadowMesh(g, new THREE.BoxGeometry(5.6, 2.35, 3.2), mats.redBrick, -0.4, 1.48, -1.1);
    const roof = createGableRoof(6.2, 1.35, 3.5, mats.redTile, mats.redBrick);
    roof.position.set(-0.4, 2.65, -1.1);
    g.add(roof);

    // 砖烟囱（炊烟袅袅）
    addShadowMesh(g, new THREE.BoxGeometry(0.46, 1.45, 0.46), mats.redBrick, 1.55, 3.45, -1.85);
    addShadowMesh(g, new THREE.BoxGeometry(0.58, 0.14, 0.58), mats.stoneWall, 1.55, 4.2, -1.85);
    registerChimney(1.55, 4.35, -1.85);

    // 门廊与标语牌
    addShadowMesh(g, new THREE.BoxGeometry(1.15, 1.65, 0.12), mats.wood, -0.4, 1.15, 0.52);
    addShadowMesh(g, new THREE.BoxGeometry(3.2, 0.34, 0.1), mats.redFlag, -0.4, 2.38, 0.54);
    for (const wx of [-2.1, 1.3]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.95, 0.85, 0.12), mats.glass, wx, 1.45, 0.52);
      addShadowMesh(g, new THREE.BoxGeometry(1.05, 0.1, 0.18), mats.whiteWall, wx, 1.0, 0.54);
    }
    // 侧配房与低矮红砖院墙
    addShadowMesh(g, new THREE.BoxGeometry(2.1, 1.55, 2.0), mats.redBrick, 2.85, 1.08, -0.4);
    const sideRoof = createGableRoof(2.35, 0.65, 2.2, mats.redTile, mats.redBrick);
    sideRoof.position.set(2.85, 1.85, -0.4);
    g.add(sideRoof);

    // 院墙、砖砌门楼拱梁与门墩红灯笼
    addShadowMesh(g, new THREE.BoxGeometry(2.8, 1.05, 0.24), mats.redBrick, -2.6, 0.84, 3.15);
    addShadowMesh(g, new THREE.BoxGeometry(2.8, 1.05, 0.24), mats.redBrick, 2.6, 0.84, 3.15);
    addShadowMesh(g, new THREE.BoxGeometry(0.46, 1.85, 0.46), mats.redBrick, -1.15, 1.16, 3.15);
    addShadowMesh(g, new THREE.BoxGeometry(0.46, 1.85, 0.46), mats.redBrick, 1.15, 1.16, 3.15);
    addShadowMesh(g, new THREE.BoxGeometry(2.85, 0.36, 0.42), mats.redBrick, 0, 2.08, 3.15);
    addShadowMesh(g, new THREE.BoxGeometry(3.15, 0.18, 0.64), mats.redTile, 0, 2.34, 3.15);

    // 门墩成对红灯笼（emissive，不投阴影）
    for (const lx of [-1.15, 1.15]) {
      const lantern = addNoShadowMesh(g, new THREE.SphereGeometry(0.16, 8, 6), mats.lanternGlow, lx, 1.72, 3.45);
      lantern.scale.set(0.95, 1.22, 0.95);
      addNoShadowMesh(g, new THREE.CylinderGeometry(0.08, 0.09, 0.05, 6), mats.gold, lx, 1.9, 3.45);
    }

    // 村口木杆大喇叭（时代地标）
    addShadowMesh(g, new THREE.CylinderGeometry(0.05, 0.075, 4.1, 6), mats.wood, -3.25, 2.25, 1.35);
    addNoShadowMesh(g, new THREE.ConeGeometry(0.22, 0.38, 8), mats.steel, -3.02, 4.05, 1.48, 0.25, 0, -1.2);
    addNoShadowMesh(g, new THREE.ConeGeometry(0.22, 0.38, 8), mats.steel, -3.48, 3.92, 1.22, -0.2, 0, 1.25);

    // 黑板宣传栏
    addShadowMesh(g, new THREE.BoxGeometry(1.5, 0.95, 0.12), mats.darkMetal, -2.4, 1.15, 1.8);
    addShadowMesh(g, new THREE.BoxGeometry(1.65, 0.14, 0.32), mats.redTile, -2.4, 1.68, 1.8);
  } else if (level === 2) {
    // Lv.2：80-90s 二层青砖白墙村委楼 + 瓦片腰檐 + 门前台阶 + 砖烟囱
    addShadowMesh(g, new THREE.BoxGeometry(6.4, 3.9, 3.6), mats.whiteWall, -0.2, 2.25, -0.9);
    addShadowMesh(g, new THREE.BoxGeometry(6.5, 1.2, 3.7), mats.greyBrick, -0.2, 0.9, -0.9);
    const roof = createGableRoof(7.0, 1.4, 3.9, mats.greyTile, mats.whiteWall);
    roof.position.set(-0.2, 4.2, -0.9);
    g.add(roof);

    // 二层腰檐瓦带
    addShadowMesh(g, new THREE.BoxGeometry(6.9, 0.14, 0.68), mats.greyTile, -0.2, 2.34, 1.14, 0.22, 0, 0);
    addShadowMesh(g, new THREE.BoxGeometry(0.56, 0.14, 4.0), mats.greyTile, -3.55, 2.34, -0.9, 0, 0, 0.22);
    addShadowMesh(g, new THREE.BoxGeometry(0.56, 0.14, 4.0), mats.greyTile, 3.15, 2.34, -0.9, 0, 0, -0.22);

    // 门前三级青石台阶
    addShadowMesh(g, new THREE.BoxGeometry(2.6, 0.14, 0.95), mats.stoneWall, -0.2, 0.38, 1.45);
    addShadowMesh(g, new THREE.BoxGeometry(2.4, 0.14, 0.65), mats.stoneWall, -0.2, 0.5, 1.32);
    addShadowMesh(g, new THREE.BoxGeometry(2.2, 0.14, 0.38), mats.stoneWall, -0.2, 0.62, 1.18);

    // 屋顶青砖烟囱
    addShadowMesh(g, new THREE.BoxGeometry(0.48, 1.35, 0.48), mats.greyBrick, 2.05, 4.95, -1.55);
    addShadowMesh(g, new THREE.BoxGeometry(0.6, 0.14, 0.6), mats.stoneWall, 2.05, 5.65, -1.55);
    registerChimney(2.05, 5.8, -1.55);

    // 二楼阳台与绿框窗
    addShadowMesh(g, new THREE.BoxGeometry(3.8, 0.16, 0.85), mats.stoneWall, -0.2, 2.32, 1.25);
    addShadowMesh(g, new THREE.BoxGeometry(3.8, 0.55, 0.1), mats.darkMetal, -0.2, 2.65, 1.65);
    for (const wx of [-2.2, -0.8, 0.6, 2.0]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.85, 0.85, 0.1), mats.glass, wx, 3.2, 0.92);
      addShadowMesh(g, new THREE.BoxGeometry(0.85, 0.85, 0.1), mats.glass, wx, 1.35, 0.96);
    }
    // 一楼供销社门市招牌与雨棚
    addShadowMesh(g, new THREE.BoxGeometry(3.2, 0.12, 0.9), mats.biogasGreen, 1.5, 2.15, 1.35, 0.25, 0, 0);
    addShadowMesh(g, new THREE.BoxGeometry(2.6, 0.38, 0.12), mats.redFlag, -1.6, 2.22, 0.96);
  } else {
    // Lv.3：当代乡村振兴数字服务中心 + 阶梯玻璃展厅（暖光内衬）+ 木格栅廊架
    addShadowMesh(g, new THREE.BoxGeometry(6.8, 3.2, 3.9), mats.whiteWall, -0.1, 1.9, -0.7);
    // 暖光内衬背板 + 玻璃幕墙
    addNoShadowMesh(g, new THREE.BoxGeometry(4.2, 2.25, 0.08), mats.windowWarm, -0.1, 1.82, 1.24);
    addShadowMesh(g, new THREE.BoxGeometry(4.4, 2.4, 0.14), mats.glass, -0.1, 1.85, 1.34);

    // 二层退台玻璃光厅（阶梯式剪影）
    addNoShadowMesh(g, new THREE.BoxGeometry(4.1, 0.86, 2.2), mats.windowWarm, -0.4, 3.85, -0.9);
    addShadowMesh(g, new THREE.BoxGeometry(4.3, 0.94, 2.4), mats.glass, -0.4, 3.88, -0.9);
    addShadowMesh(g, new THREE.BoxGeometry(5.1, 0.18, 3.1), mats.greyTile, -0.4, 4.44, -0.85);

    const roof = createGableRoof(7.3, 0.72, 4.3, mats.greyTile, mats.whiteWall);
    roof.position.set(-0.1, 3.45, -0.7);
    g.add(roof);

    // 门前木格栅廊架（Timber Pergola Slats）
    for (const px of [-2.4, -0.1, 2.2]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.14, 2.25, 0.14), mats.wood, px, 1.42, 2.75);
    }
    addShadowMesh(g, new THREE.BoxGeometry(4.9, 0.14, 0.14), mats.wood, -0.1, 2.58, 2.75);
    for (let i = 0; i < 7; i++) {
      const sx = -2.2 + i * 0.7;
      addNoShadowMesh(g, new THREE.BoxGeometry(0.1, 0.08, 1.55), mats.woodLight, sx, 2.66, 2.08);
    }

    // 屋顶太阳能与文化灯箱柱
    addShadowMesh(g, new THREE.BoxGeometry(3.4, 0.08, 1.25), mats.solar, -0.4, 4.78, -0.4, 0.28, 0, 0);
    addShadowMesh(g, new THREE.BoxGeometry(0.65, 2.8, 0.32), mats.darkMetal, 3.4, 1.7, 2.1);
    addNoShadowMesh(g, new THREE.BoxGeometry(0.5, 1.4, 0.36), mats.windowWarm, 3.4, 2.2, 2.1);
  }

  // 标志性旗杆与实时飘动 3D 红旗
  addShadowMesh(g, new THREE.CylinderGeometry(0.06, 0.09, 4.6, 8), mats.darkMetal, 0.5, 2.6, 1.9);
  addShadowMesh(g, new THREE.SphereGeometry(0.14, 8, 8), mats.gold, 0.5, 4.95, 1.9);
  if (state.redFlags > 0 || state.contest.active || level >= 2) {
    const flagGeo = new THREE.PlaneGeometry(1.45, 0.85, 6, 2);
    flagGeo.translate(0.72, 0, 0);
    const flag = new THREE.Mesh(flagGeo, mats.redFlag);
    flag.position.set(0.52, 4.42, 1.9);
    flag.castShadow = true;
    g.add(flag);
    if (animRefs && animRefs.flags) animRefs.flags.push(flag);
  }

  return g;
}

// ========== 2. 集体粮仓 / 现代冷链仓储（Lv.1 → Lv.2 → Lv.3）==========
function buildGranary(mats, level, state) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(7.2, 0.28, 5.8), mats.stoneWall, 0, 0.14, 0);

  if (level === 1) {
    // Lv.1：夯土双筒圆粮仓 + 茅草锥顶 + 靠墙木梯 + 晒谷木斗 + 堆叠麻袋
    for (const [cx, cz, r, h] of [[-1.3, -0.4, 1.5, 2.55], [1.45, 0.35, 1.28, 2.15]]) {
      addShadowMesh(g, new THREE.CylinderGeometry(r + 0.08, r + 0.12, 0.35, 16), mats.stoneWall, cx, 0.45, cz);
      addShadowMesh(g, new THREE.CylinderGeometry(r, r, h, 16), mats.adobe, cx, 0.62 + h / 2, cz);
      addShadowMesh(g, new THREE.ConeGeometry(r + 0.35, 1.35, 16), mats.thatch, cx, 0.62 + h + 0.65, cz);
      addShadowMesh(g, new THREE.BoxGeometry(0.62, 1.05, 0.14), mats.wood, cx, 1.15, cz + r - 0.02);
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
    g.add(ladder);

    // 院中晒谷木斗（盛满金黄谷粒）
    addShadowMesh(g, new THREE.BoxGeometry(1.55, 0.42, 1.05), mats.woodLight, 2.05, 0.49, 1.92);
    addNoShadowMesh(g, new THREE.BoxGeometry(1.36, 0.18, 0.86), mats.gold, 2.05, 0.68, 1.92);

    // 堆叠粮袋（数量反映真实存粮！）
    const sacks = Math.min(9, Math.max(2, Math.floor(state.grain / 180)));
    for (let i = 0; i < sacks; i++) {
      const row = Math.floor(i / 3), col = i % 3;
      addShadowMesh(g, new THREE.BoxGeometry(0.68, 0.28, 0.42), mats.strawHay, -2.6 + col * 0.65, 0.42 + row * 0.26, 2.0, 0, 0.15, 0);
    }
  } else if (level === 2) {
    // Lv.2：青砖防潮大粮库 + 砖垛扶壁 + 屋顶天窗 + 装卸雨棚
    addShadowMesh(g, new THREE.BoxGeometry(5.8, 2.7, 3.8), mats.greyBrick, 0, 1.62, -0.4);
    const roof = createGableRoof(6.3, 1.35, 4.1, mats.greyTile, mats.greyBrick);
    roof.position.set(0, 2.95, -0.4);
    g.add(roof);

    // 外墙防胀砖垛扶壁（经典 80 年代粮仓结构）
    for (const bx of [-2.4, -1.2, 0, 1.2, 2.4]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.32, 2.45, 0.34), mats.greyBrick, bx, 1.5, -2.38);
    }
    for (const bz of [-1.5, 0.7]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.34, 2.45, 0.32), mats.greyBrick, -3.02, 1.5, bz);
      addShadowMesh(g, new THREE.BoxGeometry(0.34, 2.45, 0.32), mats.greyBrick, 3.02, 1.5, bz);
    }

    // 屋顶通气天窗
    addShadowMesh(g, new THREE.BoxGeometry(3.2, 0.55, 0.9), mats.whiteWall, 0, 4.35, -0.4);
    const topCap = createGableRoof(3.5, 0.38, 1.1, mats.redTile, mats.whiteWall);
    topCap.position.set(0, 4.62, -0.4);
    g.add(topCap);
    // 装卸雨棚
    addShadowMesh(g, new THREE.BoxGeometry(4.4, 0.12, 1.4), mats.redTile, 0, 2.15, 2.1, 0.2, 0, 0);
    for (const px of [-2.0, 2.0]) addShadowMesh(g, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.wood, px, 1.2, 2.6);
  } else {
    // Lv.3：现代化波纹钢板立筒仓群 + 顶部巡检护栏 + 斜向螺旋输送管 + 冷链月台
    for (const cx of [-2.1, -0.35, 1.4]) {
      addShadowMesh(g, new THREE.CylinderGeometry(0.82, 0.82, 3.7, 16), mats.steel, cx, 2.1, -0.8);
      addShadowMesh(g, new THREE.ConeGeometry(0.88, 0.72, 16), mats.steel, cx, 4.3, -0.8);
    }
    // 顶部输送廊桥与安全护栏
    addShadowMesh(g, new THREE.BoxGeometry(4.6, 0.35, 0.52), mats.darkMetal, -0.35, 4.65, -0.8);
    for (const rz of [-1.05, -0.55]) {
      addNoShadowMesh(g, new THREE.BoxGeometry(4.6, 0.05, 0.05), mats.darkMetal, -0.35, 5.15, rz);
      addNoShadowMesh(g, new THREE.BoxGeometry(4.6, 0.04, 0.04), mats.darkMetal, -0.35, 4.95, rz);
      for (const sx of [-2.5, -1.2, 0.1, 1.4, 1.9]) {
        addNoShadowMesh(g, new THREE.BoxGeometry(0.05, 0.42, 0.05), mats.darkMetal, sx, 4.98, rz);
      }
    }

    // 斜向螺旋上粮输送管（从冷链分拣仓连至中心筒仓顶）
    addShadowMesh(g, new THREE.CylinderGeometry(0.13, 0.13, 3.55, 8), mats.darkMetal, 0.45, 3.35, 0.35, -0.68, 0, 0.26);
    addNoShadowMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 1.45, 6), mats.darkMetal, 0.82, 2.75, 0.85);

    // 白色冷链分拣仓
    addShadowMesh(g, new THREE.BoxGeometry(5.6, 1.85, 2.1), mats.whiteWall, 0.2, 1.2, 1.35);
    addShadowMesh(g, new THREE.BoxGeometry(5.8, 0.16, 2.25), mats.steel, 0.2, 2.2, 1.35);
    addShadowMesh(g, new THREE.BoxGeometry(1.1, 1.2, 0.1), mats.darkMetal, -1.1, 0.95, 2.42);
    addShadowMesh(g, new THREE.BoxGeometry(1.1, 1.2, 0.1), mats.darkMetal, 1.1, 0.95, 2.42);
  }
  return g;
}

// ========== 3. 牧场 / 集体畜圈（Lv.1 → Lv.2 → Lv.3）==========
function buildLivestock(mats, level, animRefs) {
  const g = new THREE.Group();
  // 夯土围场地面
  addShadowMesh(g, new THREE.BoxGeometry(8.2, 0.2, 6.4), mats.dirtRoad, 0, 0.1, 0);

  // 木围栏（Lv.1-2）或洁白生态护栏（Lv.3）
  const fenceMat = level === 3 ? mats.whiteWall : mats.wood;
  for (let x = -3.8; x <= 3.8; x += 1.26) {
    addShadowMesh(g, new THREE.BoxGeometry(0.14, 0.85, 0.14), fenceMat, x, 0.52, 3.0);
    addShadowMesh(g, new THREE.BoxGeometry(0.14, 0.85, 0.14), fenceMat, x, 0.52, -3.0);
  }
  addShadowMesh(g, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.78, 3.0);
  addShadowMesh(g, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.46, 3.0);
  addShadowMesh(g, new THREE.BoxGeometry(7.8, 0.1, 0.1), fenceMat, 0, 0.78, -3.0);
  addShadowMesh(g, new THREE.BoxGeometry(0.1, 0.1, 6.1), fenceMat, -3.9, 0.72, 0);
  addShadowMesh(g, new THREE.BoxGeometry(0.1, 0.1, 6.1), fenceMat, 3.9, 0.72, 0);

  if (level === 1) {
    // Lv.1：木柱茅草牛棚 + 土坯猪舍 + 沤肥池
    addShadowMesh(g, new THREE.BoxGeometry(3.4, 1.85, 2.3), mats.woodLight, -1.9, 1.12, -1.65);
    const roof = createGableRoof(3.8, 0.95, 2.6, mats.thatch, mats.wood);
    roof.position.set(-1.9, 2.05, -1.65);
    g.add(roof);
    addShadowMesh(g, new THREE.BoxGeometry(2.6, 1.35, 1.9), mats.adobe, 2.0, 0.88, -1.75);
    const pigRoof = createGableRoof(2.9, 0.65, 2.1, mats.greyTile, mats.adobe);
    pigRoof.position.set(2.0, 1.55, -1.75);
    g.add(pigRoof);
    // 砖砌沤肥池
    addShadowMesh(g, new THREE.BoxGeometry(1.6, 0.45, 1.4), mats.greyBrick, -2.8, 0.42, 1.8);
    addShadowMesh(g, new THREE.BoxGeometry(1.3, 0.36, 1.1), mats.soilWet, -2.8, 0.5, 1.8);
  } else if (level === 2) {
    // Lv.2：红砖瓦顶联排养殖舍 + 标志性圆形绿色沼气池穹顶！
    addShadowMesh(g, new THREE.BoxGeometry(4.8, 2.1, 2.6), mats.redBrick, -1.3, 1.25, -1.4);
    const roof = createGableRoof(5.2, 1.05, 2.9, mats.redTile, mats.redBrick);
    roof.position.set(-1.3, 2.3, -1.4);
    g.add(roof);
    // 户用沼气池穹顶与导气管
    addShadowMesh(g, new THREE.CylinderGeometry(1.25, 1.32, 0.65, 16), mats.stoneWall, 2.45, 0.52, -1.35);
    addShadowMesh(g, new THREE.SphereGeometry(1.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.biogasGreen, 2.45, 0.84, -1.35);
    addShadowMesh(g, new THREE.CylinderGeometry(0.12, 0.12, 0.55, 8), mats.darkMetal, 2.45, 2.05, -1.35);
  } else {
    // Lv.3：现代洁白生态循环畜舍 + 双绿色沼气发酵罐
    addShadowMesh(g, new THREE.BoxGeometry(5.2, 2.4, 2.8), mats.whiteWall, -1.1, 1.4, -1.3);
    const roof = createGableRoof(5.6, 0.95, 3.1, mats.steel, mats.whiteWall);
    roof.position.set(-1.1, 2.6, -1.3);
    g.add(roof);
    for (const bx of [2.15, 3.2]) {
      addShadowMesh(g, new THREE.CylinderGeometry(0.55, 0.55, 2.2, 14), mats.biogasGreen, bx, 1.3, -1.4);
      addShadowMesh(g, new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.steel, bx, 2.4, -1.4);
    }
  }

  // 围栏内真实比例的 3D 老黄牛与肥猪（注册至 animRefs.animals 播放吃草微动）
  const ox = createOxModel(mats);
  ox.position.set(-0.9, 0.2, 1.15);
  ox.rotation.y = 0.45;
  ox.userData = { baseY: 0.2, baseRotY: 0.45, phase: 0.4 };
  g.add(ox);

  const pig1 = createPigModel(mats, 1.0);
  pig1.position.set(1.3, 0.2, 1.25);
  pig1.rotation.y = -0.6;
  pig1.userData = { baseY: 0.2, baseRotY: -0.6, phase: 2.1 };
  g.add(pig1);

  const pig2 = createPigModel(mats, 0.85);
  pig2.position.set(2.35, 0.2, 0.65);
  pig2.rotation.y = 2.1;
  pig2.userData = { baseY: 0.2, baseRotY: 2.1, phase: 4.2 };
  g.add(pig2);

  if (animRefs && animRefs.animals) {
    animRefs.animals.push(ox, pig1, pig2);
  }

  // 石食槽与草垛
  addShadowMesh(g, new THREE.BoxGeometry(1.5, 0.36, 0.52), mats.stoneWall, 0.3, 0.38, 0.2);
  addShadowMesh(g, new THREE.BoxGeometry(1.1, 0.72, 0.72), mats.strawHay, 2.9, 0.56, 2.0);

  return g;
}

// ========== 4. 科技屋 / 育种与数字农业中枢（Lv.1 → Lv.2 → Lv.3，严格对照概念图！）==========
function buildTechHouse(mats, level, animRefs) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(7.6, 0.24, 5.4), mats.stoneWall, 0, 0.12, 0);

  if (level === 1) {
    // Lv.1：左侧夯土红瓦育种小屋 + 右侧竹木拱架薄膜育苗棚 + 露天木架秧盘
    addShadowMesh(g, new THREE.BoxGeometry(3.0, 2.0, 3.0), mats.adobe, -1.8, 1.22, -0.3);
    const roof = createGableRoof(3.4, 1.05, 3.3, mats.redTile, mats.adobe);
    roof.position.set(-1.8, 2.22, -0.3);
    g.add(roof);
    addShadowMesh(g, new THREE.BoxGeometry(0.85, 1.4, 0.12), mats.wood, -1.6, 0.95, 1.22);

    // 竹木半圆拱棚
    const archGeo = new THREE.CylinderGeometry(1.45, 1.45, 3.2, 14, 1, false, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateY(Math.PI / 2);
    const arch = new THREE.Mesh(archGeo, mats.glass);
    arch.position.set(1.45, 0.78, -0.3);
    arch.castShadow = true;
    g.add(arch);
    addShadowMesh(g, new THREE.BoxGeometry(3.1, 0.65, 2.9), mats.woodLight, 1.45, 0.56, -0.3);

    // 门前露天育种木桌与秧盘
    addShadowMesh(g, new THREE.BoxGeometry(1.9, 0.12, 0.9), mats.woodLight, 1.2, 0.85, 1.85);
    addShadowMesh(g, new THREE.BoxGeometry(1.65, 0.2, 0.72), mats.foliageMid, 1.2, 0.98, 1.85);
    for (const lx of [0.4, 2.0]) addShadowMesh(g, new THREE.BoxGeometry(0.12, 0.65, 0.7), mats.wood, lx, 0.52, 1.85);
  } else if (level === 2) {
    // Lv.2：青砖基座 + 钢架玻璃温室 + 室外气象百叶箱
    addShadowMesh(g, new THREE.BoxGeometry(5.8, 0.85, 3.6), mats.redBrick, 0.3, 0.66, -0.2);
    addShadowMesh(g, new THREE.BoxGeometry(5.6, 1.45, 3.4), mats.glass, 0.3, 1.8, -0.2);
    const roof = createGableRoof(5.9, 1.25, 3.6, mats.glass, mats.darkMetal);
    roof.position.set(0.3, 2.52, -0.2);
    g.add(roof);
    // 钢结构立柱与屋脊
    for (const sx of [-2.45, -1.1, 0.3, 1.7, 3.05]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.1, 1.55, 0.1), mats.darkMetal, sx, 1.8, 1.52);
      addShadowMesh(g, new THREE.BoxGeometry(0.1, 1.55, 0.1), mats.darkMetal, sx, 1.8, -1.92);
    }
    // 室外气象百叶箱
    addShadowMesh(g, new THREE.BoxGeometry(0.14, 1.4, 0.14), mats.wood, -3.2, 0.92, 0.8);
    addShadowMesh(g, new THREE.BoxGeometry(0.75, 0.72, 0.65), mats.whiteWall, -3.2, 1.85, 0.8);
    addShadowMesh(g, new THREE.BoxGeometry(0.9, 0.1, 0.8), mats.greyTile, -3.2, 2.26, 0.8);
  } else {
    // Lv.3：现代物联网智能玻璃中枢 + 光伏太阳能板 + 屋顶气象雷达球 + 停机坪无人机！
    addShadowMesh(g, new THREE.BoxGeometry(6.4, 0.55, 4.0), mats.greyBrick, 0, 0.5, -0.1);
    addShadowMesh(g, new THREE.BoxGeometry(4.2, 2.35, 3.8), mats.glass, -1.0, 1.95, -0.1);
    const mainRoof = createGableRoof(4.4, 1.2, 4.0, mats.glass, mats.darkMetal);
    mainRoof.position.set(-1.0, 3.12, -0.1);
    g.add(mainRoof);
    // 屋顶太阳能光伏阵列
    addShadowMesh(g, new THREE.BoxGeometry(2.6, 0.08, 1.4), mats.solar, -1.0, 3.85, 0.65, 0.42, 0, 0);
    // 右侧数据塔与无人机起降平台
    addShadowMesh(g, new THREE.BoxGeometry(2.2, 2.4, 3.6), mats.darkMetal, 2.15, 1.98, -0.1);
    addShadowMesh(g, new THREE.BoxGeometry(2.0, 1.8, 3.4), mats.glass, 2.15, 1.95, -0.1);
    // 屋顶白色气象雷达球
    addShadowMesh(g, new THREE.SphereGeometry(0.55, 14, 12), mats.whiteWall, 1.85, 3.65, -1.0);
    // 3D 植保无人机（悬停微动）
    const drone = new THREE.Group();
    drone.position.set(2.25, 3.45, 0.75);
    addShadowMesh(drone, new THREE.BoxGeometry(0.45, 0.14, 0.45), mats.whiteWall, 0, 0, 0);
    for (const [rx, rz] of [[-0.4,-0.4],[0.4,-0.4],[-0.4,0.4],[0.4,0.4]]) {
      addShadowMesh(drone, new THREE.BoxGeometry(0.48, 0.04, 0.06), mats.darkMetal, rx * 0.5, 0, rz * 0.5, 0, Math.atan2(rz, rx), 0);
      addShadowMesh(drone, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), mats.darkMetal, rx, 0.08, rz);
    }
    g.add(drone);
    if (animRefs && animRefs.drones) animRefs.drones.push(drone);
  }
  return g;
}

// ========== 5. 精细农田 / 沉水式水田 / 4 阶石砌梯田（共享材质 + 顶点风摆 + 成熟金光！）==========
function buildFieldPlot(mats, tile, state, animRefs) {
  const g = new THREE.Group();
  const isTerrace = tile.soilType === 'terrace';
  const isPaddy = tile.soilType === 'paddy';

  // 墒情共享土壤材质（零 clone、零内存泄漏）
  const moisture = typeof tile.moisture === 'number' ? tile.moisture : 50;
  const soilMat = moisture < 35 ? mats.soilDry : moisture > 65 ? mats.soilWet : mats.soilNormal;

  if (isTerrace) {
    // 4 阶石砌挡土墙层叠 3D 梯田（适配 5×4 = 10m×8m 足迹，贴合北岭山坡起伏！）
    const tiers = [
      { z: 2.85, y: 0.35, w: 9.2, d: 1.95 },
      { z: 0.95, y: 1.15, w: 8.6, d: 1.95 },
      { z: -0.95, y: 1.98, w: 8.0, d: 1.95 },
      { z: -2.85, y: 2.82, w: 7.3, d: 1.9 }
    ];
    for (const tier of tiers) {
      // 加深石砌挡土基座，防止北岭斜坡边缘悬空
      addShadowMesh(g, new THREE.BoxGeometry(tier.w + 0.28, 1.45, tier.d + 0.22), mats.stoneWall, 0, tier.y - 0.68, tier.z);
      addShadowMesh(g, new THREE.BoxGeometry(tier.w, 0.16, tier.d), soilMat, 0, tier.y + 0.06, tier.z);
      // 梯田前缘低矮青草保水田埂
      addNoShadowMesh(g, createVertexColoredBox(tier.w + 0.12, 0.14, 0.16), mats.grass, 0, tier.y + 0.12, tier.z + tier.d / 2 + 0.04);
    }
  } else if (isPaddy) {
    // 优质水田（4×4 = 8m×8m）：四周高起泥草田埂 + 下沉式浅水镜面 + 淤泥底床
    const w = 7.2, d = 7.2;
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
    // 常规熟田（4×4 = 8m×8m）：倒角田埂围框 + 犁沟黑土耕层
    const w = 7.1, d = 7.1;
    addShadowMesh(g, createVertexColoredBox(w + 0.58, 0.38, d + 0.58), mats.grass, 0, 0.16, 0);
    addShadowMesh(g, new THREE.BoxGeometry(w, 0.24, d), soilMat, 0, 0.28, 0);
    if (tile.irrigated) {
      // 田边石砌灌溉支渠
      addShadowMesh(g, new THREE.BoxGeometry(w + 0.52, 0.24, 0.46), mats.stoneWall, 0, 0.22, d / 2 + 0.32);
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
function buildWell(mats) {
  const g = new THREE.Group();
  // 2×2 青石台基（微微下沉贴地防悬空）
  addShadowMesh(g, new THREE.BoxGeometry(3.65, 0.36, 3.65), mats.stoneWall, 0, 0.04, 0);

  // 左侧红砖机井泵房 + 单坡红瓦小顶
  addShadowMesh(g, new THREE.BoxGeometry(1.52, 1.52, 1.48), mats.redBrick, -0.82, 0.96, -0.68);
  addShadowMesh(g, new THREE.BoxGeometry(1.86, 0.14, 1.76), mats.redTile, -0.82, 1.82, -0.68, 0.18, 0, 0);
  addShadowMesh(g, new THREE.BoxGeometry(0.62, 1.05, 0.1), mats.wood, -0.82, 0.75, 0.08);
  addNoShadowMesh(g, new THREE.BoxGeometry(0.46, 0.34, 0.08), mats.darkMetal, -0.82, 1.38, 0.08);

  // 右侧绿色铸铁深井水泵与大飞轮
  addShadowMesh(g, new THREE.CylinderGeometry(0.42, 0.48, 0.42, 12), mats.stoneWall, 0.72, 0.42, -0.65);
  addShadowMesh(g, new THREE.CylinderGeometry(0.24, 0.28, 0.92, 10), mats.biogasGreen, 0.72, 0.98, -0.65);
  // 铸铁皮带传动大飞轮（Torus 轮缘 + 辐条 + 黄铜轮毂）
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.72, 1.12, -0.32);
  addShadowMesh(wheelGroup, new THREE.TorusGeometry(0.34, 0.055, 8, 16), mats.biogasGreen, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.BoxGeometry(0.62, 0.06, 0.05), mats.darkMetal, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.BoxGeometry(0.06, 0.62, 0.05), mats.darkMetal, 0, 0, 0);
  addNoShadowMesh(wheelGroup, new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), mats.gold, 0, 0, 0, Math.PI / 2, 0, 0);
  g.add(wheelGroup);

  // 泵房至井口铸铁输水弯管 + 竖向落水管
  addShadowMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 1.15, 8), mats.darkMetal, 0.1, 1.34, -0.65, 0, 0, Math.PI / 2);
  addShadowMesh(g, new THREE.CylinderGeometry(0.085, 0.085, 1.05, 8), mats.darkMetal, 0.72, 1.35, -0.05, Math.PI / 2, 0, 0);
  addShadowMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.72, 8), mats.darkMetal, 0.72, 1.02, 0.44);

  // 前侧青石蓄水长槽 + 粼粼清水面
  const troughX = -0.15, troughZ = 0.88;
  addShadowMesh(g, new THREE.BoxGeometry(2.15, 0.16, 1.15), mats.stoneWall, troughX, 0.28, troughZ);
  addShadowMesh(g, new THREE.BoxGeometry(2.15, 0.44, 0.14), mats.stoneWall, troughX, 0.52, troughZ + 0.52);
  addShadowMesh(g, new THREE.BoxGeometry(2.15, 0.44, 0.14), mats.stoneWall, troughX, 0.52, troughZ - 0.52);
  addShadowMesh(g, new THREE.BoxGeometry(0.14, 0.44, 1.05), mats.stoneWall, troughX - 1.0, 0.52, troughZ);
  addShadowMesh(g, new THREE.BoxGeometry(0.14, 0.44, 1.05), mats.stoneWall, troughX + 1.0, 0.52, troughZ);
  const troughWater = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.9), mats.water);
  troughWater.rotation.x = -Math.PI / 2;
  troughWater.position.set(troughX, 0.62, troughZ);
  troughWater.receiveShadow = true;
  g.add(troughWater);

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
  g.add(outlet);

  return g;
}

// 6B. 社员砖瓦院（3×2 = 6m×4m）：江淮青砖白墙农舍 + 青瓦人字顶 + 暖光木格窗 + 砖烟囱（冒炊烟！）+ 院前小竹篱
function buildDorm(mats, animRefs, nodePos, baseY) {
  const g = new THREE.Group();
  // 3×2 青石院基
  addShadowMesh(g, new THREE.BoxGeometry(5.65, 0.34, 3.65), mats.stoneWall, 0, 0.03, 0);

  // 主屋：青砖墙裙 + 白粉墙体
  addShadowMesh(g, new THREE.BoxGeometry(4.78, 0.72, 2.02), mats.greyBrick, 0, 0.54, -0.58);
  addShadowMesh(g, new THREE.BoxGeometry(4.72, 1.32, 1.96), mats.whiteWall, 0, 1.54, -0.58);

  // 江淮青瓦双坡人字屋顶
  const roof = createGableRoof(5.26, 1.08, 2.34, mats.greyTile, mats.whiteWall);
  roof.position.set(0, 2.18, -0.58);
  g.add(roof);

  // 木门、石门槛与喜庆红春联
  addShadowMesh(g, new THREE.BoxGeometry(0.82, 1.38, 0.12), mats.wood, 0, 0.88, 0.44);
  addNoShadowMesh(g, new THREE.BoxGeometry(1.06, 0.12, 0.34), mats.stoneWall, 0, 0.24, 0.56);
  addNoShadowMesh(g, new THREE.BoxGeometry(0.09, 0.92, 0.04), mats.redFlag, -0.49, 1.02, 0.46);
  addNoShadowMesh(g, new THREE.BoxGeometry(0.09, 0.92, 0.04), mats.redFlag, 0.49, 1.02, 0.46);
  addNoShadowMesh(g, new THREE.BoxGeometry(0.76, 0.1, 0.04), mats.redFlag, 0, 1.64, 0.46);

  // 两侧暖光木格窗（mats.windowWarm）
  for (const wx of [-1.48, 1.48]) {
    addNoShadowMesh(g, new THREE.BoxGeometry(0.92, 0.72, 0.09), mats.wood, wx, 1.34, 0.43);
    addNoShadowMesh(g, new THREE.BoxGeometry(0.78, 0.58, 0.11), mats.windowWarm, wx, 1.34, 0.44);
    addNoShadowMesh(g, new THREE.BoxGeometry(0.05, 0.58, 0.13), mats.wood, wx, 1.34, 0.45);
    addNoShadowMesh(g, new THREE.BoxGeometry(0.78, 0.05, 0.13), mats.wood, wx, 1.34, 0.45);
  }

  // 屋顶红砖炊烟囱（注册至 animRefs.chimneys）
  addShadowMesh(g, new THREE.BoxGeometry(0.38, 1.25, 0.38), mats.redBrick, 1.72, 2.95, -1.12);
  addShadowMesh(g, new THREE.BoxGeometry(0.48, 0.12, 0.48), mats.stoneWall, 1.72, 3.62, -1.12);
  if (animRefs && animRefs.chimneys && nodePos) {
    const rotY = nodePos.rotY || 0;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const lx = 1.72, ly = 3.74, lz = -1.12;
    animRefs.chimneys.push({
      x: nodePos.x + lx * cosR + lz * sinR,
      y: baseY + ly,
      z: nodePos.z - lx * sinR + lz * cosR
    });
  }

  // 院前小竹篱（左右两段留出院门入口）+ 院角修竹绿丛
  for (const seg of [[-1.65, 1.95], [1.65, 1.95]]) {
    const [cx, len] = seg;
    addNoShadowMesh(g, new THREE.BoxGeometry(len, 0.06, 0.06), mats.woodLight, cx, 0.62, 1.56);
    addNoShadowMesh(g, new THREE.BoxGeometry(len, 0.06, 0.06), mats.woodLight, cx, 0.38, 1.56);
    for (let i = -2; i <= 2; i++) {
      addNoShadowMesh(g, new THREE.CylinderGeometry(0.035, 0.04, 0.62, 5), mats.woodLight, cx + i * 0.44, 0.48, 1.56);
    }
  }
  // 侧边矮竹篱
  for (const sx of [-2.65, 2.65]) {
    addNoShadowMesh(g, new THREE.BoxGeometry(0.06, 0.06, 1.22), mats.woodLight, sx, 0.56, 0.98);
    addNoShadowMesh(g, new THREE.CylinderGeometry(0.04, 0.045, 0.66, 5), mats.wood, sx, 0.5, 1.56);
  }
  // 院角小小青葱绿丛
  addNoShadowMesh(g, new THREE.DodecahedronGeometry(0.32, 1), mats.foliageBamboo, -2.18, 0.46, 1.05);
  addNoShadowMesh(g, new THREE.DodecahedronGeometry(0.26, 1), mats.foliageMid, 2.18, 0.42, 1.08);

  return g;
}

// 6C. 晒谷石碾场（2×2 = 4m×4m）：圆形青石晒场 + 精雕石碾盘与石滚 + 金黄晒谷竹席 + 堆叠稻草垛
function buildThreshing(mats) {
  const g = new THREE.Group();

  // 圆形青石板晒谷坪（适配 4m×4m）
  addShadowMesh(g, new THREE.CylinderGeometry(1.82, 1.92, 0.28, 22), mats.stoneWall, 0, 0.04, 0);
  addNoShadowMesh(g, new THREE.CylinderGeometry(1.62, 1.65, 0.05, 20), mats.dirtRoad, 0, 0.19, 0);

  // 左侧精雕传统石碾（石碾盘 + 中心木轴 + 横卧石磙 + 推碾木架）
  const mill = new THREE.Group();
  mill.position.set(-0.68, 0.18, -0.35);
  addShadowMesh(mill, new THREE.CylinderGeometry(0.66, 0.72, 0.42, 16), mats.stoneWall, 0, 0.21, 0);
  addNoShadowMesh(mill, new THREE.CylinderGeometry(0.065, 0.075, 0.5, 6), mats.wood, 0, 0.62, 0);
  addShadowMesh(mill, new THREE.CylinderGeometry(0.2, 0.2, 0.56, 12), mats.stoneWall, 0.26, 0.62, 0.12, 0, 0.42, Math.PI / 2);
  // 推碾木框与长柄
  addNoShadowMesh(mill, new THREE.BoxGeometry(1.08, 0.06, 0.07), mats.woodLight, 0.42, 0.66, 0.2, 0, 0.42, 0);
  addNoShadowMesh(mill, new THREE.BoxGeometry(0.06, 0.06, 0.52), mats.wood, 0.04, 0.66, 0.02, 0, 0.42, 0);
  g.add(mill);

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
  g.add(drying);

  // 右后成束堆叠稻草垛（捆扎金黄麦秸）
  for (const [sx, sz, rad, h] of [[0.85, -0.78, 0.48, 1.08], [1.28, -0.32, 0.38, 0.86]]) {
    addShadowMesh(g, new THREE.ConeGeometry(rad, h, 10), mats.thatch, sx, 0.18 + h / 2, sz);
    addNoShadowMesh(g, new THREE.CylinderGeometry(rad * 0.56, rad * 0.62, 0.08, 10), mats.wood, sx, 0.18 + h * 0.42, sz);
  }

  return g;
}

// ========== 7. 其他单位（自留地、古渠水闸、公社驿口、开荒预览、3D 柔雾云团）==========
function buildSelfPlot(mats) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(5.5, 0.28, 4.9), mats.soilNormal, 0, 0.12, 0);
  // 竹木围篱（适配 3×3 = 6m×6m）
  for (const [x, z, w, d] of [[0, 2.5, 5.7, 0.1], [0, -2.5, 5.7, 0.1], [-2.8, 0, 0.1, 5.1], [2.8, 0, 0.1, 5.1]]) {
    addShadowMesh(g, new THREE.BoxGeometry(w, 0.55, d), mats.woodLight, x, 0.38, z);
  }
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const vx = -1.9 + c * 0.95, vz = -1.6 + r * 1.05;
      addNoShadowMesh(g, new THREE.DodecahedronGeometry(0.28, 1), mats.foliageMid, vx, 0.42, vz);
      if ((r + c) % 2 === 0) addNoShadowMesh(g, new THREE.SphereGeometry(0.11, 6, 6), mats.redFlag, vx + 0.12, 0.62, vz);
    }
  }
  return g;
}

function buildCanalSluice(mats) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(5.8, 0.35, 3.6), mats.water, 0, 0.25, 0);
  addShadowMesh(g, new THREE.BoxGeometry(1.1, 1.5, 3.8), mats.stoneWall, -1.65, 0.78, 0);
  addShadowMesh(g, new THREE.BoxGeometry(1.1, 1.5, 3.8), mats.stoneWall, 1.65, 0.78, 0);
  addShadowMesh(g, new THREE.BoxGeometry(4.8, 0.36, 3.6), mats.stoneWall, 0, 1.55, 0);
  addShadowMesh(g, new THREE.BoxGeometry(2.6, 1.35, 0.22), mats.wood, 0, 1.45, -1.2);
  addShadowMesh(g, new THREE.BoxGeometry(3.6, 0.24, 0.28), mats.wood, 0, 2.35, -1.2);
  return g;
}

function buildOutpost(mats, state) {
  const g = new THREE.Group();
  addShadowMesh(g, new THREE.BoxGeometry(7.6, 0.28, 5.6), mats.dirtRoad, 0, 0.12, 0);
  // 驿站红砖房
  addShadowMesh(g, new THREE.BoxGeometry(3.4, 2.1, 2.8), mats.redBrick, -1.7, 1.28, -0.6);
  const roof = createGableRoof(3.8, 0.95, 3.1, mats.greyTile, mats.redBrick);
  roof.position.set(-1.7, 2.32, -0.6);
  g.add(roof);
  addShadowMesh(g, new THREE.BoxGeometry(0.95, 1.45, 0.12), mats.wood, -1.7, 1.0, 0.82);

  // 机井水塔（研发 diesel_well 或 well_irrigation 后建起！）
  if (hasTech(state, 'diesel_well') || hasTech(state, 'well_irrigation')) {
    for (const [dx, dz] of [[1.1, -1.2], [2.4, -1.2], [1.1, 0.1], [2.4, 0.1]]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.18, 2.8, 0.18), mats.darkMetal, dx, 1.55, dz);
    }
    addShadowMesh(g, new THREE.CylinderGeometry(1.05, 1.05, 1.5, 14), mats.water, 1.75, 3.55, -0.55);
    addShadowMesh(g, new THREE.ConeGeometry(1.2, 0.72, 14), mats.redTile, 1.75, 4.65, -0.55);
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
    g.add(tr);
  }
  return g;
}

function buildPreviewSite(mats, tile) {
  const g = new THREE.Group();
  const pct = tile.projectRequired
    ? Math.max(0, Math.min(1, (tile.projectProgress || 0) / tile.projectRequired))
    : 0;
  const siteW = Math.max(3.6, (tile.w || 4) * 2 - 0.3);
  const siteD = Math.max(3.6, (tile.d || 4) * 2 - 0.3);
  const hw = siteW / 2;
  const hd = siteD / 2;

  addShadowMesh(g, new THREE.BoxGeometry(siteW, 0.22, siteD), mats.dirtRoad, 0, 0.08, 0);
  // 四角勘探标桩
  for (const [dx, dz] of [[-hw + 0.35, -hd + 0.35], [hw - 0.35, -hd + 0.35], [-hw + 0.35, hd - 0.35], [hw - 0.35, hd - 0.35]]) {
    addShadowMesh(g, new THREE.CylinderGeometry(0.08, 0.1, 1.25, 6), mats.wood, dx, 0.68, dz);
  }
  if (tile.kind === 'canal') {
    addShadowMesh(g, new THREE.BoxGeometry(Math.min(4.6, siteW - 0.8), 0.95, Math.min(2.8, siteD - 1.0)), mats.stoneWall, 0, 0.52, 0);
  } else if (tile.kind === 'research' || tile.kind === 'outpost') {
    const spanX = hw - 0.8;
    const spanZ = hd - 0.8;
    for (const px of [-spanX, 0, spanX]) {
      addShadowMesh(g, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.woodLight, px, 1.05, -spanZ);
      addShadowMesh(g, new THREE.BoxGeometry(0.16, 1.9, 0.16), mats.woodLight, px, 1.05, spanZ);
      addShadowMesh(g, new THREE.BoxGeometry(0.16, 0.16, spanZ * 2 + 0.2), mats.woodLight, px, 2.0, 0);
    }
  } else {
    // 灌木与岩石随开荒进度减少
    const bushCount = Math.max(1, Math.round((1 - pct) * 8));
    for (let i = 0; i < bushCount; i++) {
      const bx = -hw * 0.68 + (i % 4) * ((siteW * 0.68) / 3);
      const bz = -hd * 0.45 + Math.floor(i / 4) * (siteD * 0.45);
      addShadowMesh(g, new THREE.DodecahedronGeometry(0.65 + (i % 2) * 0.22, 1), mats.foliageDeep, bx, 0.56, bz);
    }
  }
  // 地面施工进度条
  const barW = Math.min(5.4, siteW - 0.8);
  addShadowMesh(g, new THREE.BoxGeometry(barW + 0.2, 0.16, 0.42), mats.stoneWall, 0, 0.24, hd + 0.35);
  if (pct > 0.01) {
    const bw = barW * pct;
    addShadowMesh(g, new THREE.BoxGeometry(bw, 0.2, 0.36), mats.gold, -barW / 2 + bw / 2, 0.28, hd + 0.35);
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

// 3D 斗笠草帽社员小人（全程复用预分配材质，零运行时材质创建）
function createVillagerFigure(mats, tier, isCaptain, idx = 0) {
  const g = new THREE.Group();
  const shirts = mats.villagerShirts;
  const coatMat = isCaptain
    ? shirts[1]
    : tier === 'tech'
    ? shirts[0]
    : shirts[(idx + 2) % shirts.length];
  addShadowMesh(g, new THREE.CylinderGeometry(0.2, 0.26, 0.72, 8), coatMat, 0, 0.45, 0);
  addShadowMesh(g, new THREE.SphereGeometry(0.22, 10, 8), mats.villagerSkin, 0, 0.96, 0);
  addShadowMesh(g, new THREE.ConeGeometry(0.48, 0.26, 10), mats.villagerHat, 0, 1.18, 0);
  return g;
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
    addGhost(new THREE.BoxGeometry(5.65, 0.28, 3.65), 0, 0.14, 0);
    addGhost(new THREE.BoxGeometry(4.78, 2.0, 2.02), 0, 1.18, -0.58);
    // 简洁斜坡屋顶剪影
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-2.6, 0);
    roofShape.lineTo(2.6, 0);
    roofShape.lineTo(0, 1.08);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 2.34, bevelEnabled: false });
    roofGeo.translate(0, 0, -1.17);
    addGhost(roofGeo, 0, 2.18, -0.58);
    addGhost(new THREE.BoxGeometry(0.4, 1.2, 0.4), 1.72, 2.95, -1.12);
  } else if (kind === 'threshing') {
    addGhost(new THREE.CylinderGeometry(1.82, 1.9, 0.26, 20), 0, 0.13, 0);
    addGhost(new THREE.CylinderGeometry(0.66, 0.72, 0.45, 14), -0.68, 0.46, -0.35);
    addGhost(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 10), -0.42, 0.86, -0.23, 0, 0.42, Math.PI / 2);
    addGhost(new THREE.BoxGeometry(1.56, 0.14, 1.12), 0.58, 0.3, 0.58, 0, -0.24, 0);
    addGhost(new THREE.ConeGeometry(0.48, 1.08, 10), 0.85, 0.78, -0.78);
  } else if (kind === 'outpost') {
    addGhost(new THREE.BoxGeometry(w - 0.4, 0.26, d - 0.4), 0, 0.13, 0);
    addGhost(new THREE.BoxGeometry(3.4, 2.1, 2.8), -1.7, 1.25, -0.6);
    addGhost(new THREE.CylinderGeometry(1.0, 1.0, 2.8, 12), 1.75, 1.65, -0.55);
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

  let body;
  if (tile.fog === 'shrouded') {
    body = buildFogPlume(mats);
  } else if (tile.fog === 'preview') {
    body = buildPreviewSite(mats, tile);
  } else if (tile.kind === 'hq') {
    body = buildHQ(mats, level, state, animRefs, pos, baseY);
    body.scale.set(0.93, 0.96, 0.86);
  } else if (tile.kind === 'granary') {
    body = buildGranary(mats, level, state);
    body.scale.set(0.82, 0.94, 0.95);
  } else if (tile.kind === 'livestock') {
    body = buildLivestock(mats, level, animRefs);
    body.scale.set(0.93, 0.96, 0.9);
  } else if (tile.kind === 'research') {
    body = buildTechHouse(mats, level, animRefs);
    body.scale.set(0.77, 0.94, 0.96);
  } else if (tile.kind === 'field') {
    body = buildFieldPlot(mats, tile, state, animRefs);
  } else if (tile.kind === 'self_plot') {
    body = buildSelfPlot(mats);
  } else if (tile.kind === 'canal') {
    body = buildCanalSluice(mats);
  } else if (tile.kind === 'well') {
    body = buildWell(mats);
  } else if (tile.kind === 'dorm') {
    body = buildDorm(mats, animRefs, pos, baseY);
  } else if (tile.kind === 'threshing') {
    body = buildThreshing(mats);
  } else {
    body = buildOutpost(mats, state);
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

  // 在岗 3D 草帽社员
  if (tile.fog !== 'shrouded') {
    const workers = getTileWorkers(state, tile.id);
    const workerZBase = Math.min(2.6, ((tile.d || 3) * 2) / 2 - 0.65);
    workers.forEach((w, idx) => {
      const fig = createVillagerFigure(mats, w.tier, w.id === 'v1', idx);
      const wx = -1.7 + idx * 1.25;
      const wz = workerZBase + (idx % 2) * 0.42;
      const wy = tile.soilType === 'terrace' && tile.fog === 'unlocked' ? 0.45 : 0.24;
      fig.position.set(wx, wy, wz);
      fig.userData = { baseX: wx, baseY: wy, phase: idx * 2.1 + pos.x };
      group.add(fig);
      if (animRefs && animRefs.villagers) animRefs.villagers.push(fig);
    });
  }

  // 递归标记 tileId 供 Raycaster 精确拾取
  group.traverse((obj) => {
    obj.userData.tileId = tile.id;
  });

  return group;
}
