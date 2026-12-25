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

function tagInteractive(obj, meta) {
  obj.traverse((c) => {
    c.userData.interiorAction = meta;
  });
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

export function createInteriorScene(tileId, state, mats) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xefe6d4);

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

  const level = (state.buildingLevels && state.buildingLevels[tileId]) || 1;
  const hotspots = []; // { id, label, action, pos: Vector3, desc }

  if (tileId === 'D2') {
    // ===== 科技屋室内（Lv.1 土法育种实验室 → Lv.2 砖木测土室 → Lv.3 数字孪生全息中枢）=====
    const wallMat = level === 1 ? mats.adobe : level === 2 ? mats.greyBrick : mats.whiteWall;
    const floorMat = level === 3 ? mats.stoneWall : mats.dirtRoad;
    buildCutawayRoom(scene, mats, 10, 4.4, 7.6, wallMat, floorMat);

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
        addObj(desk, new THREE.CylinderGeometry(0.14, 0.14, 0.36, 10), mats.glass, -1.2 + i * 0.45, 1.31, -0.2);
        addObj(desk, new THREE.CylinderGeometry(0.1, 0.1, 0.2, 8), mats.gold, -1.2 + i * 0.45, 1.24, -0.2);
      }
      addObj(desk, new THREE.BoxGeometry(0.75, 0.08, 0.55), mats.whiteWall, 0.9, 1.17, 0.1);
    } else {
      // Lv.3 全息农田热力大屏与 AI 终端
      addObj(desk, new THREE.BoxGeometry(2.6, 1.25, 0.12), mats.darkMetal, 0, 1.9, -0.35);
      addObj(desk, new THREE.BoxGeometry(2.4, 1.05, 0.14), mats.solar, 0, 1.9, -0.34);
    }
    const researchAction = { id: 'open_tech', label: '点击实验台 · 良种与农技研发', kind: 'open_drawer', drawer: 'tech' };
    tagInteractive(desk, researchAction);
    scene.add(desk);
    hotspots.push({ ...researchAction, pos: new THREE.Vector3(-1.6, 2.35, -1.6) });

    // 2. 室内育秧苗床（右半区）
    const bed = new THREE.Group();
    bed.position.set(2.4, 0, 0.4);
    addObj(bed, new THREE.BoxGeometry(3.2, 0.85, 4.4), mats.wood, 0, 0.42, 0);
    addObj(bed, new THREE.BoxGeometry(2.85, 0.18, 4.0), mats.plowedSoil, 0, 0.88, 0);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        addObj(bed, new THREE.ConeGeometry(0.18, 0.55, 6), mats.foliageMid, -0.9 + c * 0.9, 1.22, -1.5 + r * 0.75);
      }
    }
    const seedAction = { id: 'boost_seed', label: '巡检育秧苗床（全队工分 +25）', kind: 'indoor_bonus', tileId: 'D2' };
    tagInteractive(bed, seedAction);
    scene.add(bed);
    hotspots.push({ ...seedAction, pos: new THREE.Vector3(2.4, 2.0, 0.4) });

    // 3. 建筑升级蓝图墙板（北墙）
    const board = addObj(scene, new THREE.BoxGeometry(2.2, 1.4, 0.12), mats.whiteWall, 2.2, 2.3, -3.6);
    const upgradeAction = { id: 'upgrade_D2', label: level < 3 ? `升级科技屋至 Lv.${level + 1}` : '科技屋已达最高级 Lv.3', kind: 'upgrade_building', tileId: 'D2' };
    tagInteractive(board, upgradeAction);
    hotspots.push({ ...upgradeAction, pos: new THREE.Vector3(2.2, 3.3, -3.5) });
  } else if (tileId === 'A3') {
    // ===== 牧场 / 畜圈室内（牛栏、猪栏、草料堆、沼气仪表）=====
    buildCutawayRoom(scene, mats, 10.4, 4.2, 7.6, level === 1 ? mats.woodLight : mats.redBrick, mats.dirtRoad);

    // 1. 牛栏与老黄牛
    const oxPen = new THREE.Group();
    oxPen.position.set(-2.2, 0, -1.2);
    addObj(oxPen, new THREE.BoxGeometry(3.8, 0.1, 3.2), mats.strawHay, 0, 0.05, 0);
    addObj(oxPen, new THREE.BoxGeometry(3.8, 0.85, 0.12), mats.wood, 0, 0.45, 1.6);
    addObj(oxPen, new THREE.BoxGeometry(1.5, 0.48, 0.65), mats.stoneWall, 0.6, 0.25, -1.0);
    const ox = createOxModel(mats);
    ox.scale.setScalar(1.35);
    ox.position.set(-0.4, 0.08, 0);
    ox.rotation.y = 0.3;
    oxPen.add(ox);
    const feedAction = { id: 'feed_ox', label: '添草喂老黄牛（健康回满 + 工分）', kind: 'indoor_feed_ox' };
    tagInteractive(oxPen, feedAction);
    scene.add(oxPen);
    hotspots.push({ ...feedAction, pos: new THREE.Vector3(-2.2, 2.1, -1.2) });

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
    const manureAction = { id: 'collect_manure', label: '清粪积肥（立即收获农家肥 +1）', kind: 'indoor_manure' };
    tagInteractive(pigPen, manureAction);
    scene.add(pigPen);
    hotspots.push({ ...manureAction, pos: new THREE.Vector3(2.3, 1.85, -0.8) });

    // 3. 干草堆与扩建蓝图（升级牧场 Lv.1→Lv.2→Lv.3）
    const hayStack = new THREE.Group();
    hayStack.position.set(-2.4, 0, 2.1);
    addObj(hayStack, new THREE.BoxGeometry(1.5, 0.9, 1.0), mats.strawHay, 0, 0.45, 0);
    addObj(hayStack, new THREE.BoxGeometry(1.2, 0.8, 0.9), mats.strawHay, 0.9, 0.4, 0.3);
    addObj(hayStack, new THREE.BoxGeometry(1.2, 0.75, 0.9), mats.strawHay, 0.2, 1.22, 0.1);
    const upRanch = { id: 'upgrade_A3', label: level < 3 ? `升级牧场至 Lv.${level + 1}` : '生态牧场已达 Lv.3', kind: 'upgrade_building', tileId: 'A3' };
    tagInteractive(hayStack, upRanch);
    scene.add(hayStack);
    hotspots.push({ ...upRanch, pos: new THREE.Vector3(-2.1, 2.1, 2.1) });
  } else if (tileId === 'A2') {
    // ===== 集体粮仓室内（实时 3D 金黄粮山 + 300 斤红线标尺 + 过磅木秤）=====
    buildCutawayRoom(scene, mats, 9.6, 4.5, 7.4, level === 1 ? mats.adobe : level === 2 ? mats.greyBrick : mats.steel, mats.stoneWall);

    // 随存粮实时缩放的 3D 金黄粮山！
    const ratio = Math.max(0.15, Math.min(1, state.grain / state.grainCap));
    const pileH = 0.65 + ratio * 2.4;
    const pile = addObj(scene, new THREE.ConeGeometry(2.6, pileH, 16), mats.gold, -1.4, pileH / 2, -0.8);
    // 墙上醒目的红色 300 斤口粮底线标尺
    addObj(scene, new THREE.BoxGeometry(4.8, 0.12, 0.08), mats.redFlag, -1.4, 1.15, -3.52);

    const dryAction = { id: 'air_grain', label: `翻晒防潮检查（当前存粮 ${Math.floor(state.grain)} / ${state.grainCap} 斤）`, kind: 'indoor_bonus', tileId: 'A2' };
    tagInteractive(pile, dryAction);
    hotspots.push({ ...dryAction, pos: new THREE.Vector3(-1.4, pileH + 0.6, -0.8) });

    // 过磅木台与升级入口
    const scaleDesk = new THREE.Group();
    scaleDesk.position.set(2.4, 0, 0.8);
    addObj(scaleDesk, new THREE.BoxGeometry(2.2, 0.24, 1.8), mats.wood, 0, 0.12, 0);
    addObj(scaleDesk, new THREE.BoxGeometry(0.75, 0.35, 0.55), mats.strawHay, -0.35, 0.42, 0);
    addObj(scaleDesk, new THREE.BoxGeometry(0.75, 0.35, 0.55), mats.strawHay, 0.45, 0.42, -0.2);
    const upGranary = { id: 'upgrade_A2', label: level < 3 ? `扩建升级粮仓至 Lv.${level + 1}` : '现代钢板粮库已达 Lv.3', kind: 'upgrade_building', tileId: 'A2' };
    tagInteractive(scaleDesk, upGranary);
    scene.add(scaleDesk);
    hotspots.push({ ...upGranary, pos: new THREE.Vector3(2.4, 1.65, 0.8) });
  } else {
    // ===== 生产大队部室内（工分账本八仙桌 + 流动红旗墙 + 黑板村志）=====
    buildCutawayRoom(scene, mats, 10.2, 4.4, 7.6, level === 1 ? mats.whiteWall : mats.greyBrick, mats.stoneWall);

    // 1. 中央工分账本八仙桌
    const table = new THREE.Group();
    table.position.set(-0.6, 0, 0.2);
    addObj(table, new THREE.BoxGeometry(3.2, 0.16, 2.0), mats.wood, 0, 1.05, 0);
    for (const [lx, lz] of [[-1.4,-0.8],[1.4,-0.8],[-1.4,0.8],[1.4,0.8]]) {
      addObj(table, new THREE.BoxGeometry(0.16, 1.05, 0.16), mats.wood, lx, 0.52, lz);
    }
    // 摊开的《生产大队账本》
    addObj(table, new THREE.BoxGeometry(0.95, 0.08, 0.65), mats.whiteWall, -0.3, 1.18, 0);
    addObj(table, new THREE.CylinderGeometry(0.12, 0.12, 0.24, 10), mats.redFlag, 0.85, 1.25, 0.35);
    const ledgerAction = { id: 'open_ledger', label: '翻开《生产大队工分账本》（排班10人）', kind: 'open_drawer', drawer: 'ledger' };
    tagInteractive(table, ledgerAction);
    scene.add(table);
    hotspots.push({ ...ledgerAction, pos: new THREE.Vector3(-0.6, 2.1, 0.2) });

    // 2. 北墙流动红旗荣誉墙（发起劳动竞赛）
    const flagWall = new THREE.Group();
    flagWall.position.set(-2.0, 2.35, -3.55);
    addObj(flagWall, new THREE.BoxGeometry(2.6, 1.55, 0.1), mats.redFlag, 0, 0, 0);
    addObj(flagWall, new THREE.BoxGeometry(2.2, 0.2, 0.14), mats.gold, 0, 0.35, 0.02);
    const contestAction = { id: 'open_contest', label: '荣誉红旗墙 · 召开全员劳动竞赛', kind: 'open_drawer', drawer: 'contest' };
    tagInteractive(flagWall, contestAction);
    scene.add(flagWall);
    hotspots.push({ ...contestAction, pos: new THREE.Vector3(-2.0, 3.4, -3.4) });

    // 3. 右侧黑板报与建筑升级入口
    const bb = addObj(scene, new THREE.BoxGeometry(2.8, 1.55, 0.12), mats.darkMetal, 2.2, 2.3, -3.55);
    const upHQ = { id: 'upgrade_A1', label: level < 3 ? `扩建升级大队部至 Lv.${level + 1}` : '数字村委中心已达 Lv.3', kind: 'upgrade_building', tileId: 'A1' };
    tagInteractive(bb, upHQ);
    hotspots.push({ ...upHQ, pos: new THREE.Vector3(2.2, 3.4, -3.4) });
  }

  return { scene, hotspots };
}
