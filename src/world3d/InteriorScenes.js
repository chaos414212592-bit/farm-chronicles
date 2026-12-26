import * as THREE from 'three';
import { createOxModel, createPigModel } from './BuildingModels.js';

// 4 个独立可进入的「建筑室内 3D 剖面交互小场景」（科技屋 D2、牧场 A3、粮仓 A2、大队部 A1）
// 每个室内场景拥有独立柔和日光灯光、可点击 3D 互动物件（带悬停高光与世界坐标提示）

function addObj(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, interactive = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  if (interactive) m.userData.interiorAction = interactive;
  parent.add(m);
  return m;
}

// 室内小物件辅助函数（不投阴影，减少阴影贴图开销）
function addProp(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function tagInteractive(obj, meta) {
  obj.traverse((c) => {
    c.userData.interiorAction = meta;
  });
}

// 复古绿釉搪瓷吊灯 + 暖白钨丝灯泡 + 无阴影暖光点光源
function addHangingLamp(scene, mats, x, roomH, z) {
  const g = new THREE.Group();
  const cordLen = 1.05;
  const shadeY = roomH - cordLen;

  addProp(g, new THREE.CylinderGeometry(0.025, 0.025, cordLen, 6), mats.darkMetal, x, roomH - cordLen / 2, z);
  addProp(g, new THREE.ConeGeometry(0.46, 0.24, 14, 1, true), mats.lampEnamel, x, shadeY, z);
  addProp(g, new THREE.CylinderGeometry(0.08, 0.1, 0.08, 8), mats.whiteWall, x, shadeY + 0.13, z);
  addProp(g, new THREE.SphereGeometry(0.11, 10, 8), mats.bulbGlow, x, shadeY - 0.1, z);

  const warmLight = new THREE.PointLight(0xffb86c, 1.3, 12);
  warmLight.castShadow = false;
  warmLight.position.set(x, shadeY - 0.22, z);
  g.add(warmLight);

  scene.add(g);
}

// 北后墙向阳木格窗 + 斜射柔和加法光柱（不写深度、不投阴影）
function addSunlitWindow(scene, mats, x, y, depth, w = 1.85, h = 1.25) {
  const wallFaceZ = -depth / 2 + 0.19;
  const g = new THREE.Group();

  // 窗框（上下左右四边）
  addProp(g, new THREE.BoxGeometry(w + 0.16, 0.1, 0.14), mats.wood, x, y + h / 2, wallFaceZ);
  addProp(g, new THREE.BoxGeometry(w + 0.22, 0.12, 0.18), mats.wood, x, y - h / 2, wallFaceZ + 0.02);
  addProp(g, new THREE.BoxGeometry(0.1, h + 0.1, 0.14), mats.wood, x - w / 2, y, wallFaceZ);
  addProp(g, new THREE.BoxGeometry(0.1, h + 0.1, 0.14), mats.wood, x + w / 2, y, wallFaceZ);

  // 明亮晴空窗玻璃
  addProp(g, new THREE.BoxGeometry(w - 0.08, h - 0.08, 0.04), mats.skyPane, x, y, wallFaceZ - 0.02);

  // 十字木窗棂
  addProp(g, new THREE.BoxGeometry(0.06, h - 0.06, 0.08), mats.woodLight, x, y, wallFaceZ + 0.02);
  addProp(g, new THREE.BoxGeometry(w - 0.06, 0.06, 0.08), mats.woodLight, x, y, wallFaceZ + 0.02);

  // 斜射柔光光柱（additive, opacity 0.11, depthWrite false, castShadow false）
  const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.08, 4.1), mats.lightShaft);
  shaft.position.set(x, y * 0.52, wallFaceZ + 1.55);
  shaft.rotation.x = -Math.PI / 3.2;
  shaft.castShadow = false;
  shaft.receiveShadow = false;
  g.add(shaft);

  // 地面微亮窗影光斑
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.15, 1.7), mats.lightShaft);
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(x, 0.03, wallFaceZ + 2.75);
  patch.castShadow = false;
  patch.receiveShadow = false;
  g.add(patch);

  scene.add(g);
}

function buildCutawayRoom(scene, mats, width, height, depth, wallMat, floorMat) {
  // 地板
  addObj(scene, new THREE.BoxGeometry(width + 0.6, 0.35, depth + 0.6), floorMat, 0, -0.18, 0);
  // 北后墙 + 西左墙（东南两面剖开，方便等轴测 3/4 视角观察并旋转！）
  addObj(scene, new THREE.BoxGeometry(width + 0.4, height, 0.32), wallMat, 0, height / 2, -depth / 2);
  addObj(scene, new THREE.BoxGeometry(0.32, height, depth + 0.4), wallMat, -width / 2, height / 2, 0);

  // 顶部裸露木屋架梁（增强建筑剖面微缩模型质感）
  for (const bx of [-width / 3, 0, width / 3]) {
    addObj(scene, new THREE.BoxGeometry(0.24, 0.24, depth + 0.2), mats.wood, bx, height + 0.08, 0);
  }
  addObj(scene, new THREE.BoxGeometry(width + 0.4, 0.26, 0.26), mats.wood, 0, height + 0.28, -depth / 2);
}

export function createInteriorScene(tileOrId, state, mats) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xefe6d4);

  const tile =
    tileOrId && typeof tileOrId === 'object'
      ? tileOrId
      : (state.tiles || []).find((t) => t.id === tileOrId);
  const tileId = tile ? tile.id : typeof tileOrId === 'string' ? tileOrId : 'A1';
  const kind = tile
    ? tile.kind
    : tileId === 'D2'
    ? 'research'
    : tileId === 'A3'
    ? 'livestock'
    : tileId === 'A2'
    ? 'granary'
    : 'hq';

  // 柔和室内天光 + 窗外斜射暖阳
  const hemi = new THREE.HemisphereLight(0xfff8eb, 0x8f7a5e, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d4, 1.75);
  sun.position.set(9, 14, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 36;
  const d = 10;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const level = (state.buildingLevels && state.buildingLevels[tileId]) || (tile && tile.level) || 1;
  const hotspots = []; // { id, label, action, pos: Vector3, desc }

  if (kind === 'research') {
    // ===== 科技屋室内（Lv.1 土法育种实验室 → Lv.2 砖木测土室 → Lv.3 数字孪生全息中枢）=====
    const wallMat = level === 1 ? mats.adobe : level === 2 ? mats.greyBrick : mats.whiteWall;
    const floorMat = level === 3 ? mats.stoneWall : mats.dirtRoad;
    buildCutawayRoom(scene, mats, 10, 4.4, 7.6, wallMat, floorMat);
    addHangingLamp(scene, mats, 0.2, 4.4, 0.2);
    addSunlitWindow(scene, mats, -1.6, 2.85, 7.6, 1.9, 1.2);

    // 1. 核心互动物件：育种实验长桌 / 数字中枢控制台
    const desk = new THREE.Group();
    desk.position.set(-1.6, 0, -1.6);
    addObj(desk, new THREE.BoxGeometry(3.8, 0.16, 1.4), level === 3 ? mats.darkMetal : mats.woodLight, 0, 1.05, 0);
    for (const [lx, lz] of [[-1.7,-0.55],[1.7,-0.55],[-1.7,0.55],[1.7,0.55]]) {
      addObj(desk, new THREE.BoxGeometry(0.14, 1.05, 0.14), mats.wood, lx, 0.52, lz);
    }
    if (level < 3) {
      // 玻璃种子样本瓶与天平
      for (let i = 0; i < 4; i++) {
        addProp(desk, new THREE.CylinderGeometry(0.14, 0.14, 0.36, 10), mats.glass, -1.2 + i * 0.45, 1.31, -0.2);
        addProp(desk, new THREE.CylinderGeometry(0.1, 0.1, 0.2, 8), mats.gold, -1.2 + i * 0.45, 1.24, -0.2);
      }
      addProp(desk, new THREE.BoxGeometry(0.75, 0.08, 0.55), mats.whiteWall, 0.9, 1.17, 0.1);
    } else {
      // Lv.3 全息农田热力大屏与青绿荧光控制条
      addObj(desk, new THREE.BoxGeometry(2.6, 1.25, 0.12), mats.darkMetal, 0, 1.9, -0.35);
      addObj(desk, new THREE.BoxGeometry(2.4, 1.05, 0.14), mats.solar, 0, 1.9, -0.34);
      addProp(desk, new THREE.BoxGeometry(2.45, 0.06, 0.16), mats.consoleGlow, 0, 2.52, -0.33);
      addProp(desk, new THREE.BoxGeometry(2.45, 0.06, 0.16), mats.consoleGlow, 0, 1.3, -0.33);
      addProp(desk, new THREE.BoxGeometry(3.5, 0.05, 0.08), mats.consoleGlow, 0, 1.12, 0.68);
      addProp(desk, new THREE.BoxGeometry(0.95, 0.04, 0.35), mats.consoleGlow, -0.8, 1.15, 0.22);
    }
    const researchAction = { id: 'open_tech', label: '点击实验台 · 良种与农技研发', kind: 'open_drawer', drawer: 'tech', tileId };
    tagInteractive(desk, researchAction);
    scene.add(desk);
    hotspots.push({ ...researchAction, pos: new THREE.Vector3(-1.6, 2.35, -1.6) });

    // 2. 室内育秧苗床（右半区）
    const bed = new THREE.Group();
    bed.position.set(2.4, 0, 0.4);
    addObj(bed, new THREE.BoxGeometry(3.2, 0.85, 4.4), mats.wood, 0, 0.42, 0);
    addObj(bed, new THREE.BoxGeometry(2.85, 0.18, 4.0), mats.soilWet, 0, 0.88, 0);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        addProp(bed, new THREE.ConeGeometry(0.18, 0.55, 6), mats.foliageMid, -0.9 + c * 0.9, 1.22, -1.5 + r * 0.75);
      }
    }
    const seedAction = { id: 'boost_seed', label: '巡检育秧苗床（全队工分 +25）', kind: 'indoor_bonus', tileId };
    tagInteractive(bed, seedAction);
    scene.add(bed);
    hotspots.push({ ...seedAction, pos: new THREE.Vector3(2.4, 2.0, 0.4) });

    // 西墙双层标本架 + 玻璃瓶标本
    const shelf = new THREE.Group();
    shelf.position.set(-4.68, 0, 0.65);
    for (const sy of [1.75, 2.45]) {
      addProp(shelf, new THREE.BoxGeometry(0.45, 0.08, 2.5), mats.woodLight, 0, sy, 0);
      for (let j = 0; j < 4; j++) {
        const jz = -0.85 + j * 0.56;
        addProp(shelf, new THREE.CylinderGeometry(0.11, 0.11, 0.34, 8), mats.glass, 0.02, sy + 0.21, jz);
        const coreMat = j % 3 === 0 ? mats.gold : j % 3 === 1 ? mats.foliageMid : mats.soilWet;
        addProp(shelf, new THREE.CylinderGeometry(0.075, 0.075, 0.18, 6), coreMat, 0.02, sy + 0.15, jz);
        addProp(shelf, new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), mats.wood, 0.02, sy + 0.39, jz);
      }
    }
    scene.add(shelf);

    // 苗床旁绿色金属洒水壶
    const can = new THREE.Group();
    can.position.set(0.35, 0, 2.15);
    can.rotation.y = 0.55;
    addProp(can, new THREE.CylinderGeometry(0.22, 0.25, 0.44, 10), mats.biogasGreen, 0, 0.22, 0);
    addProp(can, new THREE.CylinderGeometry(0.035, 0.06, 0.48, 6), mats.biogasGreen, 0.28, 0.34, 0, 0, 0, -0.95);
    addProp(can, new THREE.CylinderGeometry(0.08, 0.04, 0.08, 8), mats.gold, 0.48, 0.48, 0, 0, 0, -0.95);
    addProp(can, new THREE.BoxGeometry(0.06, 0.28, 0.06), mats.biogasGreen, -0.26, 0.28, 0);
    scene.add(can);

    // 3. 建筑升级蓝图墙板（北墙）
    const board = addObj(scene, new THREE.BoxGeometry(2.2, 1.4, 0.12), mats.whiteWall, 2.2, 2.3, -3.6);
    if (level >= 3) {
      addProp(scene, new THREE.BoxGeometry(2.0, 0.08, 0.14), mats.consoleGlow, 2.2, 2.85, -3.56);
      addProp(scene, new THREE.BoxGeometry(1.6, 0.08, 0.14), mats.consoleGlow, 2.2, 1.85, -3.56);
    }
    const upgradeAction = { id: `upgrade_${tileId}`, label: level < 3 ? `升级科技屋至 Lv.${level + 1}` : '科技屋已达最高级 Lv.3', kind: 'upgrade_building', tileId };
    tagInteractive(board, upgradeAction);
    hotspots.push({ ...upgradeAction, pos: new THREE.Vector3(2.2, 3.3, -3.5) });
  } else if (kind === 'livestock') {
    // ===== 牧场 / 畜圈室内（牛栏、猪栏、草料堆、木草架、木水桶、草叉、沼气压力表）=====
    buildCutawayRoom(scene, mats, 10.4, 4.2, 7.6, level === 1 ? mats.woodLight : mats.redBrick, mats.dirtRoad);
    addHangingLamp(scene, mats, 0, 4.2, 0.3);
    addSunlitWindow(scene, mats, 0.05, 2.65, 7.6, 1.9, 1.15);

    // 1. 牛栏与老黄牛 + 木草架
    const oxPen = new THREE.Group();
    oxPen.position.set(-2.2, 0, -1.2);
    addObj(oxPen, new THREE.BoxGeometry(3.8, 0.1, 3.2), mats.strawHay, 0, 0.05, 0);
    addObj(oxPen, new THREE.BoxGeometry(3.8, 0.85, 0.12), mats.wood, 0, 0.45, 1.6);
    addObj(oxPen, new THREE.BoxGeometry(1.5, 0.48, 0.65), mats.stoneWall, 0.6, 0.25, -1.0);
    // 牛栏靠墙木草架（Manger）
    addProp(oxPen, new THREE.BoxGeometry(1.45, 0.55, 0.42), mats.woodLight, -1.15, 0.95, -1.32, 0.22, 0, 0);
    addProp(oxPen, new THREE.BoxGeometry(1.25, 0.36, 0.32), mats.strawHay, -1.15, 1.12, -1.26);

    const ox = createOxModel(mats);
    ox.scale.setScalar(1.35);
    ox.position.set(-0.4, 0.08, 0);
    ox.rotation.y = 0.3;
    oxPen.add(ox);
    const feedAction = { id: 'feed_ox', label: '添草喂老黄牛（健康回满 + 工分）', kind: 'indoor_feed_ox', tileId };
    tagInteractive(oxPen, feedAction);
    scene.add(oxPen);
    hotspots.push({ ...feedAction, pos: new THREE.Vector3(-2.2, 2.1, -1.2) });

    // 牛栏外木水桶（带铁箍与清水）
    const bucket = new THREE.Group();
    bucket.position.set(-0.15, 0, 1.25);
    addProp(bucket, new THREE.CylinderGeometry(0.28, 0.22, 0.44, 10), mats.woodLight, 0, 0.22, 0);
    addProp(bucket, new THREE.CylinderGeometry(0.275, 0.265, 0.05, 10), mats.darkMetal, 0, 0.32, 0);
    addProp(bucket, new THREE.CylinderGeometry(0.24, 0.24, 0.03, 10), mats.water, 0, 0.38, 0);
    scene.add(bucket);

    // 2. 猪栏与两头肥猪 + 清粪沤肥
    const pigPen = new THREE.Group();
    pigPen.position.set(2.3, 0, -0.8);
    addObj(pigPen, new THREE.BoxGeometry(3.6, 0.78, 0.12), mats.wood, 0, 0.4, 1.6);
    addObj(pigPen, new THREE.BoxGeometry(0.12, 0.78, 3.4), mats.wood, -1.8, 0.4, 0);
    const p1 = createPigModel(mats, 1.35);
    p1.position.set(-0.4, 0.04, 0.2);
    const p2 = createPigModel(mats, 1.2);
    p2.position.set(0.85, 0.04, -0.5);
    p2.rotation.y = 2.4;
    pigPen.add(p1, p2);
    const manureAction = { id: 'collect_manure', label: '清粪积肥（立即收获农家肥 +1）', kind: 'indoor_manure', tileId };
    tagInteractive(pigPen, manureAction);
    scene.add(pigPen);
    hotspots.push({ ...manureAction, pos: new THREE.Vector3(2.3, 1.85, -0.8) });

    // 3. 干草堆与扩建蓝图 + 斜靠草叉
    const hayStack = new THREE.Group();
    hayStack.position.set(-2.4, 0, 2.1);
    addObj(hayStack, new THREE.BoxGeometry(1.5, 0.9, 1.0), mats.strawHay, 0, 0.45, 0);
    addObj(hayStack, new THREE.BoxGeometry(1.2, 0.8, 0.9), mats.strawHay, 0.9, 0.4, 0.3);
    addObj(hayStack, new THREE.BoxGeometry(1.2, 0.75, 0.9), mats.strawHay, 0.2, 1.22, 0.1);
    const upRanch = { id: `upgrade_${tileId}`, label: level < 3 ? `升级牧场至 Lv.${level + 1}` : '生态牧场已达 Lv.3', kind: 'upgrade_building', tileId };
    tagInteractive(hayStack, upRanch);
    scene.add(hayStack);
    hotspots.push({ ...upRanch, pos: new THREE.Vector3(-2.1, 2.1, 2.1) });

    // 斜靠在干草堆旁的铁齿草叉
    const fork = new THREE.Group();
    fork.position.set(-4.35, 0.88, 1.9);
    fork.rotation.set(0.12, 0.35, -0.22);
    addProp(fork, new THREE.CylinderGeometry(0.03, 0.035, 1.75, 6), mats.wood, 0, 0, 0);
    addProp(fork, new THREE.BoxGeometry(0.42, 0.05, 0.05), mats.darkMetal, 0, 0.86, 0);
    for (const fx of [-0.18, 0, 0.18]) {
      addProp(fork, new THREE.CylinderGeometry(0.015, 0.02, 0.38, 5), mats.darkMetal, fx, 1.04, 0);
    }
    scene.add(fork);

    // Lv.2+ 北墙绿色沼气导气管与黄铜压力表
    if (level >= 2) {
      const gauge = new THREE.Group();
      gauge.position.set(3.2, 2.15, -3.58);
      addProp(gauge, new THREE.CylinderGeometry(0.07, 0.07, 1.85, 8), mats.biogasGreen, 0, -0.95, 0);
      addProp(gauge, new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14), mats.gold, 0, 0.06, 0.04, Math.PI / 2, 0, 0);
      addProp(gauge, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 14), mats.whiteWall, 0, 0.06, 0.05, Math.PI / 2, 0, 0);
      addProp(gauge, new THREE.BoxGeometry(0.03, 0.18, 0.04), mats.redFlag, 0.04, 0.11, 0.12, 0, 0, -0.55);
      scene.add(gauge);
    }
  } else if (kind === 'granary') {
    // ===== 集体粮仓室内（实时 3D 金黄粮山 + 300 斤红线标尺 + 木锨 + 挂杆秤 + 麻袋垛）=====
    buildCutawayRoom(scene, mats, 9.6, 4.5, 7.4, level === 1 ? mats.adobe : level === 2 ? mats.greyBrick : mats.steel, mats.stoneWall);
    addHangingLamp(scene, mats, 0.1, 4.5, 0.1);
    addSunlitWindow(scene, mats, 2.1, 2.75, 7.4, 1.85, 1.2);

    // 随存粮实时缩放的 3D 金黄粮山！
    const ratio = Math.max(0.15, Math.min(1, state.grain / Math.max(1, state.grainCap)));
    const pileH = 0.65 + ratio * 2.4;
    const pile = addObj(scene, new THREE.ConeGeometry(2.6, pileH, 16), mats.gold, -1.4, pileH / 2, -0.8);
    // 墙上醒目的红色 300 斤口粮底线标尺
    addObj(scene, new THREE.BoxGeometry(4.8, 0.12, 0.08), mats.redFlag, -1.4, 1.15, -3.52);

    // 斜插在金黄粮堆上的扬场木锨
    const shovel = new THREE.Group();
    shovel.position.set(-0.35, Math.min(pileH * 0.62, 1.45), 0.35);
    shovel.rotation.set(0.35, -0.45, -0.32);
    addProp(shovel, new THREE.BoxGeometry(0.46, 0.56, 0.06), mats.woodLight, 0, -0.25, 0);
    addProp(shovel, new THREE.CylinderGeometry(0.032, 0.036, 1.65, 6), mats.wood, 0, 0.68, 0);
    scene.add(shovel);

    const dryAction = { id: 'air_grain', label: `翻晒防潮检查（当前存粮 ${Math.floor(state.grain)} / ${state.grainCap} 斤）`, kind: 'indoor_bonus', tileId };
    tagInteractive(pile, dryAction);
    hotspots.push({ ...dryAction, pos: new THREE.Vector3(-1.4, pileH + 0.6, -0.8) });

    // 西墙边堆叠的粗麻粮袋
    const sackStack = new THREE.Group();
    sackStack.position.set(-3.75, 0, 2.15);
    for (const [sx, sy, sz, ry] of [
      [0, 0.2, -0.45, 0.1], [0, 0.2, 0.35, -0.08], [0.75, 0.2, 0, 0.2],
      [0.08, 0.56, -0.05, -0.15], [0.65, 0.54, 0.15, 0.08]
    ]) {
      addProp(sackStack, new THREE.BoxGeometry(0.86, 0.36, 0.58), mats.burlap, sx, sy, sz, 0, ry, 0);
    }
    scene.add(sackStack);

    // 过磅木台与升级入口
    const scaleDesk = new THREE.Group();
    scaleDesk.position.set(2.4, 0, 0.8);
    addObj(scaleDesk, new THREE.BoxGeometry(2.2, 0.24, 1.8), mats.wood, 0, 0.12, 0);
    addObj(scaleDesk, new THREE.BoxGeometry(0.75, 0.35, 0.55), mats.burlap, -0.35, 0.42, 0);
    addObj(scaleDesk, new THREE.BoxGeometry(0.75, 0.35, 0.55), mats.strawHay, 0.45, 0.42, -0.2);
    const upGranary = { id: `upgrade_${tileId}`, label: level < 3 ? `扩建升级粮仓至 Lv.${level + 1}` : '现代钢板粮库已达 Lv.3', kind: 'upgrade_building', tileId };
    tagInteractive(scaleDesk, upGranary);
    scene.add(scaleDesk);
    hotspots.push({ ...upGranary, pos: new THREE.Vector3(2.4, 1.65, 0.8) });

    // 屋梁悬挂的老式杆秤（带铸铁秤砣）
    const steelyard = new THREE.Group();
    steelyard.position.set(2.35, 2.75, 0.75);
    addProp(steelyard, new THREE.CylinderGeometry(0.015, 0.015, 1.75, 5), mats.darkMetal, 0, 0.9, 0);
    addProp(steelyard, new THREE.CylinderGeometry(0.025, 0.038, 1.85, 6), mats.wood, 0.15, 0, 0, 0, 0, Math.PI / 2 - 0.06);
    addProp(steelyard, new THREE.CylinderGeometry(0.012, 0.012, 0.55, 5), mats.darkMetal, 0.78, -0.25, 0);
    addProp(steelyard, new THREE.CylinderGeometry(0.11, 0.13, 0.22, 8), mats.darkMetal, 0.78, -0.58, 0);
    addProp(steelyard, new THREE.CylinderGeometry(0.015, 0.015, 0.52, 5), mats.darkMetal, -0.52, -0.32, 0);
    scene.add(steelyard);
  } else {
    // ===== 生产大队部室内（工分账本八仙桌 + 暖水瓶搪瓷杯 + 算盘 + 长条木凳 + 挂钟 + 红旗墙 + 黑板）=====
    buildCutawayRoom(scene, mats, 10.2, 4.4, 7.6, level === 1 ? mats.whiteWall : mats.greyBrick, mats.stoneWall);
    addHangingLamp(scene, mats, -0.4, 4.4, 0.2);
    addSunlitWindow(scene, mats, 0.0, 2.55, 7.6, 1.85, 1.25);

    // 1. 中央工分账本八仙桌（含暖水瓶、搪瓷缸、老算盘）
    const table = new THREE.Group();
    table.position.set(-0.5, 0, 0.35);
    addObj(table, new THREE.BoxGeometry(3.2, 0.16, 2.0), mats.wood, 0, 1.05, 0);
    for (const [lx, lz] of [[-1.4,-0.8],[1.4,-0.8],[-1.4,0.8],[1.4,0.8]]) {
      addObj(table, new THREE.BoxGeometry(0.16, 1.05, 0.16), mats.wood, lx, 0.52, lz);
    }
    // 摊开的《生产大队账本》
    addProp(table, new THREE.BoxGeometry(0.95, 0.08, 0.65), mats.whiteWall, -0.45, 1.17, 0.05);
    // 老式木算盘
    addProp(table, new THREE.BoxGeometry(0.68, 0.06, 0.38), mats.wood, -0.45, 1.16, -0.58);
    addProp(table, new THREE.BoxGeometry(0.58, 0.07, 0.04), mats.woodLight, -0.45, 1.18, -0.58);
    for (let bx = -0.22; bx <= 0.22; bx += 0.11) {
      addProp(table, new THREE.BoxGeometry(0.05, 0.08, 0.28), mats.gold, -0.45 + bx, 1.18, -0.58);
    }
    // 红壳暖水瓶 + 白色搪瓷茶缸
    addProp(table, new THREE.CylinderGeometry(0.13, 0.14, 0.52, 10), mats.redFlag, 0.98, 1.39, -0.35);
    addProp(table, new THREE.CylinderGeometry(0.08, 0.11, 0.12, 8), mats.whiteWall, 0.98, 1.7, -0.35);
    addProp(table, new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8), mats.woodLight, 0.98, 1.78, -0.35);
    addProp(table, new THREE.CylinderGeometry(0.095, 0.09, 0.17, 10), mats.whiteWall, 0.85, 1.22, 0.28);
    addProp(table, new THREE.CylinderGeometry(0.098, 0.098, 0.03, 10), mats.redFlag, 0.85, 1.29, 0.28);

    const ledgerAction = { id: 'open_ledger', label: '翻开《生产大队工分账本》（排班10人）', kind: 'open_drawer', drawer: 'ledger', tileId };
    tagInteractive(table, ledgerAction);
    scene.add(table);
    hotspots.push({ ...ledgerAction, pos: new THREE.Vector3(-0.5, 2.1, 0.35) });

    // 八仙桌两侧长条木凳
    for (const bz of [-1.25, 1.95]) {
      const bench = new THREE.Group();
      bench.position.set(-0.5, 0, bz);
      addProp(bench, new THREE.BoxGeometry(2.35, 0.1, 0.44), mats.woodLight, 0, 0.58, 0);
      addProp(bench, new THREE.BoxGeometry(0.12, 0.56, 0.38), mats.wood, -0.95, 0.28, 0);
      addProp(bench, new THREE.BoxGeometry(0.12, 0.56, 0.38), mats.wood, 0.95, 0.28, 0);
      scene.add(bench);
    }

    // 西墙复古木壳机械挂钟
    const clock = new THREE.Group();
    clock.position.set(-4.9, 2.65, 0.2);
    addProp(clock, new THREE.BoxGeometry(0.18, 0.92, 0.56), mats.wood, 0, 0, 0);
    addProp(clock, new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14), mats.whiteWall, 0.09, 0.18, 0, 0, 0, Math.PI / 2);
    addProp(clock, new THREE.BoxGeometry(0.04, 0.14, 0.03), mats.darkMetal, 0.13, 0.22, 0);
    addProp(clock, new THREE.BoxGeometry(0.04, 0.03, 0.12), mats.darkMetal, 0.13, 0.18, 0.04);
    addProp(clock, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), mats.gold, 0.09, -0.24, 0, 0, 0, Math.PI / 2);
    scene.add(clock);

    // 2. 北墙流动红旗荣誉墙（发起劳动竞赛）
    const flagWall = new THREE.Group();
    flagWall.position.set(-2.75, 2.35, -3.55);
    addObj(flagWall, new THREE.BoxGeometry(2.35, 1.5, 0.1), mats.redFlag, 0, 0, 0);
    addObj(flagWall, new THREE.BoxGeometry(1.95, 0.2, 0.14), mats.gold, 0, 0.35, 0.02);
    const contestAction = { id: 'open_contest', label: '荣誉红旗墙 · 召开全员劳动竞赛', kind: 'open_drawer', drawer: 'contest', tileId };
    tagInteractive(flagWall, contestAction);
    scene.add(flagWall);
    hotspots.push({ ...contestAction, pos: new THREE.Vector3(-2.75, 3.4, -3.4) });

    // 3. 右侧黑板报与建筑升级入口
    const bb = addObj(scene, new THREE.BoxGeometry(2.5, 1.5, 0.12), mats.darkMetal, 2.8, 2.3, -3.55);
    const upHQ = { id: `upgrade_${tileId}`, label: level < 3 ? `扩建升级大队部至 Lv.${level + 1}` : '数字村委中心已达 Lv.3', kind: 'upgrade_building', tileId };
    tagInteractive(bb, upHQ);
    hotspots.push({ ...upHQ, pos: new THREE.Vector3(2.8, 3.4, -3.4) });
  }

  return { scene, hotspots };
}
