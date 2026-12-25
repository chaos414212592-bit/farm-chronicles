// 3D 程序化低多边形（Low-Poly）青禾村地形、12个中式乡村建筑/农田模型、古渠水流、迷雾云团与社员小人
import { MeshBuilder } from './renderer3d.js';
import { getTileWorkers, isCanalUnlocked, hasTech } from '../engine/simulation.js';
import { isWinterTerm } from '../data/solarTerms.js';

// 12 个单位在 3D 浮空微缩沙盘（宽 22 × 深 15）上的世界坐标
export const WORLD_POS = {
  A1: { x: -6.8, y: 0.45, z: -4.2, r: 2.3 }, // 村口大队部
  A2: { x: -2.2, y: 0.45, z: -4.4, r: 2.2 }, // 集体粮仓
  A3: { x:  2.6, y: 0.45, z: -4.3, r: 2.3 }, // 集体畜圈
  D2: { x:  7.2, y: 0.45, z: -4.1, r: 2.2 }, // 赤脚农技试验田

  B1: { x: -6.6, y: 0.42, z:  0.1, r: 2.3 }, // 熟田一号
  B2: { x: -1.8, y: 0.42, z: -0.1, r: 2.3 }, // 熟田二号
  B3: { x:  2.8, y: 0.42, z: -0.3, r: 2.1 }, // 微型自留地
  C3: { x:  7.2, y: 0.35, z:  0.6, r: 2.3 }, // 东洼苇滩荒地

  C1: { x: -6.6, y: 0.45, z:  4.5, r: 2.3 }, // 西坡灌木荒地
  D1: { x: -1.8, y: 0.55, z:  4.6, r: 2.4 }, // 北岭山地梯田
  C2: { x:  2.8, y: 0.32, z:  3.5, r: 2.2 }, // 淤塞古渠水闸
  D3: { x:  7.3, y: 0.45, z:  4.7, r: 2.2 }  // 公社土路驿口
};

function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const C = {
  grass: hex('#8ea668'),
  grassWinter: hex('#b8c1b0'),
  grassDry: hex('#b5a468'),
  soilEdge: hex('#7b5839'),
  rockEdge: hex('#61564a'),
  road: hex('#cfb78a'),
  wallWhite: hex('#f2ead8'),
  wallAdobe: hex('#decba5'),
  roofRed: hex('#b44032'),
  roofBrown: hex('#8f5d38'),
  roofStraw: hex('#c8a258'),
  wood: hex('#734d2e'),
  woodLight: hex('#9a6c43'),
  windowBlue: hex('#568599'),
  waterBlue: hex('#3788a8'),
  waterFoam: hex('#9cd8e8'),
  canalDry: hex('#9a8363'),
  stone: hex('#ada392'),
  soilRich: hex('#6f4a2b'),
  soilMid: hex('#916941'),
  soilPoor: hex('#b8976b'),
  paddyWater: hex('#4e7e78'),
  wheatGreen: hex('#5b8c3e'),
  wheatGold: hex('#dba232'),
  riceGreen: hex('#397c3a'),
  soyGreen: hex('#629c52'),
  pine: hex('#4c7542'),
  pineLight: hex('#638d52'),
  fogCloud: hex('#ece6d8'),
  oxBrown: hex('#8f5a30'),
  pigPink: hex('#df9b8e'),
  redFlag: hex('#cc3328'),
  tractorRed: hex('#c4382b'),
  darkWheel: hex('#28231e'),
  shadow: hex('#4f4232'),
  glass: hex('#9ac8cf'),
  hatStraw: hex('#dfc07a'),
  skin: hex('#efc8a4'),
  tunicBlue: hex('#3f617a'),
  tunicGreen: hex('#4b6844')
};

function addTree(mb, x, y, z, scale = 1, winter = false) {
  mb.disc(x, y + 0.02, z, 0.5 * scale, 7, C.shadow);
  mb.cylinder(x, y, z, 0.11 * scale, 0.08 * scale, 0.55 * scale, 6, C.wood);
  const c1 = winter ? hex('#8fa088') : C.pine;
  const c2 = winter ? hex('#a6b49e') : C.pineLight;
  mb.cylinder(x, y + 0.42 * scale, z, 0.58 * scale, 0, 0.92 * scale, 6, c1);
  mb.cylinder(x, y + 0.88 * scale, z, 0.42 * scale, 0, 0.72 * scale, 6, c2);
}

// 1. 浮空微缩沙盘底座地形（带岩石/土层剖面、村庄道路、贯穿全村的古渠河道、远景山丘与树木）
export function buildTerrainMesh(state) {
  const mb = new MeshBuilder();
  const winter = isWinterTerm(state.termIndex);
  const canalOpen = isCanalUnlocked(state);
  const grassCol = winter ? C.grassWinter : state.droughtActive ? C.grassDry : C.grass;

  // 主浮空地台（三层剖面：深岩底 + 沃土中层 + 草地顶层）
  mb.box(0, -1.05, 0.2, 21.8, 0.9, 14.8, C.rockEdge);
  mb.box(0, -0.35, 0.2, 22.0, 0.6, 15.0, C.soilEdge);
  mb.box(0,  0.18, 0.2, 22.2, 0.48, 15.2, grassCol);

  // 东北与西南轻微起伏小丘陵（增加地形高差与层次感）
  mb.cylinder(-9.4, 0.42, -5.8, 2.2, 0.9, 1.35, 7, grassCol);
  mb.cylinder(-8.2, 0.42, -6.1, 1.5, 0.5, 0.95, 7, grassCol);
  mb.cylinder( 9.3, 0.42, -5.6, 2.0, 0.7, 1.15, 7, grassCol);
  mb.cylinder(-9.5, 0.42,  6.2, 1.9, 0.8, 1.1,  7, grassCol);

  // 黄土村庄主干道（连通 A1-A2-A3-D2 与南下支路）
  mb.box(0.2, 0.43, -2.55, 16.5, 0.05, 0.72, C.road);
  mb.box(-4.2, 0.43, 1.2, 0.68, 0.05, 7.6, C.road);
  mb.box(1.5, 0.43, 5.8, 12.0, 0.05, 0.68, C.road);

  // 贯穿全村的古渠沟槽与流水
  const canalColor = canalOpen ? C.waterBlue : C.canalDry;
  const canalSpec = canalOpen ? 0.95 : 0.0;
  // 东段入水 → C2 水闸 → 西段分渠
  mb.box(6.4, 0.36, 2.7, 7.8, 0.16, 0.78, canalColor, canalSpec, -0.14);
  mb.box(0.5, 0.36, 2.75, 6.2, 0.16, 0.72, canalColor, canalSpec, 0.22);
  mb.box(-5.2, 0.36, 2.15, 6.6, 0.16, 0.64, canalColor, canalSpec, -0.05);
  // 石砌渠岸
  mb.box(2.8, 0.43, 2.95, 3.6, 0.12, 0.14, C.stone);
  mb.box(2.8, 0.43, 4.05, 3.6, 0.12, 0.14, C.stone);

  // 装饰性低多边形松树与村口老槐树
  const trees = [
    [-9.5, -3.5, 1.25], [-9.2, -1.6, 0.95], [-4.4, -5.9, 1.1], [0.2, -6.0, 1.2],
    [5.0, -5.8, 1.05], [9.6, -2.4, 1.15], [9.8, 2.6, 1.0], [-9.6, 2.8, 1.2],
    [-4.3, 6.1, 0.95], [5.1, 6.2, 1.05], [0.5, -1.8, 0.85], [-4.3, -1.7, 0.8]
  ];
  for (const [tx, tz, sc] of trees) {
    addTree(mb, tx, 0.42, tz, sc, winter);
  }

  return mb.toFloat32Array();
}

// 2. 为单个 3D 节点（建筑 / 农田 / 工程 / 迷雾）生成专属 3D 建模网格
export function buildNodeMesh(tile, state, isSelected) {
  const mb = new MeshBuilder();
  const p = WORLD_POS[tile.id];
  const { x, y, z } = p;

  // 选中时的 3D 地面发光红环
  if (isSelected) {
    mb.ring(x, y + 0.04, z, p.r - 0.16, p.r + 0.04, 24, C.redFlag);
  }

  // ===== 浓雾遮蔽态：3D 蓬松水墨云团 =====
  if (tile.fog === 'shrouded') {
    mb.box(x, y + 0.04, z, 3.4, 0.08, 2.6, hex('#9f9884'));
    mb.icosphere(x - 0.8, y + 0.95, z - 0.2, 1.15, 0.72, 0.95, C.fogCloud);
    mb.icosphere(x + 0.65, y + 1.1, z + 0.15, 1.35, 0.82, 1.05, hex('#f5f1e6'));
    mb.icosphere(x + 0.1, y + 0.85, z - 0.65, 1.0, 0.65, 0.85, C.fogCloud);
    mb.icosphere(x - 0.3, y + 0.8, z + 0.65, 0.95, 0.58, 0.8, hex('#e8e1d1'));
    return mb.toFloat32Array();
  }

  // ===== 轮廓预览态：待开荒/施工地基 + 3D 进度桩 =====
  if (tile.fog === 'preview') {
    const pct = tile.projectProgress / tile.projectRequired;
    mb.box(x, y + 0.05, z, 3.4, 0.1, 2.6, hex('#b5a37e'));
    // 四角施工木桩
    for (const [dx, dz] of [[-1.5,-1.1],[1.5,-1.1],[-1.5,1.1],[1.5,1.1]]) {
      mb.cylinder(x + dx, y + 0.08, z + dz, 0.07, 0.06, 0.45, 5, C.wood);
    }
    if (tile.kind === 'canal') {
      // 干涸石闸底座
      mb.box(x, y + 0.25, z, 1.1, 0.45, 1.4, C.stone);
      mb.box(x, y + 0.06, z, 3.2, 0.08, 0.8, C.canalDry);
    } else if (tile.kind === 'research') {
      // 半搭起来的育苗棚木架
      for (let i = -1; i <= 1; i++) {
        mb.box(x + i * 1.1, y + 0.5, z - 0.8, 0.1, 0.9, 0.1, C.woodLight);
        mb.box(x + i * 1.1, y + 0.5, z + 0.8, 0.1, 0.9, 0.1, C.woodLight);
        mb.box(x + i * 1.1, y + 0.95, z, 0.1, 0.1, 1.7, C.woodLight);
      }
    } else if (tile.id === 'D1') {
      // 未修整的陡坡土丘
      mb.box(x, y + 0.25, z + 0.5, 3.2, 0.4, 0.9, hex('#9d815c'));
      mb.box(x, y + 0.55, z - 0.2, 2.8, 0.5, 0.9, hex('#8d724e'));
      mb.box(x, y + 0.85, z - 0.8, 2.3, 0.5, 0.8, hex('#7d6342'));
    } else {
      // 灌木丛与乱石（随开荒进度减少！）
      if (pct < 0.75) {
        mb.icosphere(x - 0.75, y + 0.42, z - 0.2, 0.65, 0.48, 0.6, hex('#6a824e'));
        mb.icosphere(x + 0.55, y + 0.48, z + 0.25, 0.72, 0.52, 0.65, hex('#5c7644'));
      }
      if (pct < 0.45) {
        mb.icosphere(x + 0.1, y + 0.38, z - 0.55, 0.58, 0.42, 0.52, hex('#7a8e5a'));
        mb.icosphere(x - 0.3, y + 0.22, z + 0.55, 0.35, 0.24, 0.3, C.stone);
      }
    }
    // 3D 进度条（立在前方地面）
    mb.box(x, y + 0.14, z + 1.38, 2.6, 0.08, 0.22, C.stone);
    if (pct > 0.01) {
      const w = 2.52 * pct;
      mb.box(x - 1.26 + w / 2, y + 0.17, z + 1.38, w, 0.08, 0.2, C.wheatGold);
    }
    // 飘在边上的薄雾小云
    mb.icosphere(x + 1.25, y + 1.15, z - 0.9, 0.65, 0.34, 0.5, C.fogCloud);
    return mb.toFloat32Array();
  }

  // ===== 已解锁 3D 建筑模型 =====

  // A1 村口大队部（青砖白墙红瓦礼堂 + 旗杆 + 喇叭）
  if (tile.kind === 'hq') {
    mb.box(x, y + 0.08, z, 3.6, 0.16, 2.8, C.stone); // 院坝石基
    mb.box(x - 0.25, y + 0.8, z - 0.1, 2.5, 1.3, 1.65, C.wallWhite); // 主体砖房
    mb.gableRoof(x - 0.25, y + 1.45, z - 0.1, 2.85, 0.85, 1.9, C.roofRed); // 双坡红瓦顶
    mb.box(x - 0.25, y + 2.31, z - 0.1, 2.82, 0.08, 0.12, hex('#8d2b20')); // 屋脊
    // 门窗与标语额匾
    mb.box(x - 0.25, y + 0.58, z + 0.74, 0.52, 0.84, 0.06, C.wood);
    mb.box(x - 1.0,  y + 0.85, z + 0.74, 0.46, 0.42, 0.06, C.windowBlue, 0.6);
    mb.box(x + 0.5,  y + 0.85, z + 0.74, 0.46, 0.42, 0.06, C.windowBlue, 0.6);
    mb.box(x - 0.25, y + 1.32, z + 0.75, 1.8, 0.18, 0.06, C.redFlag); // 红底标语牌
    // 旗杆（红旗作为动态动画部件单独渲染，或此处画底座）
    mb.cylinder(x + 1.38, y + 0.16, z + 0.65, 0.06, 0.04, 2.55, 6, C.wood);
    mb.icosphere(x + 1.38, y + 2.75, z + 0.65, 0.1, 0.1, 0.1, C.wheatGold, 0.5);
    // 广播大喇叭
    mb.cylinder(x - 0.25, y + 2.3, z - 0.1, 0.04, 0.04, 0.55, 5, C.stone);
    mb.cylinder(x - 0.1, y + 2.72, z + 0.05, 0.18, 0.05, 0.25, 6, C.wallWhite);
    return mb.toFloat32Array();
  }

  // A2 集体粮仓（双筒圆形土坯粮仓 + 锥顶 + 粮袋）
  if (tile.kind === 'granary') {
    mb.box(x, y + 0.07, z, 3.4, 0.14, 2.6, C.stone);
    // 主大筒仓
    mb.cylinder(x - 0.55, y + 0.14, z - 0.1, 0.92, 0.92, 1.48, 12, C.wallAdobe);
    mb.cylinder(x - 0.55, y + 1.60, z - 0.1, 1.12, 0, 0.82, 12, C.roofBrown);
    // 储粮水位指示环（红色低粮警戒线 + 金色储粮环）
    const ratio = Math.min(1, state.grain / state.grainCap);
    mb.cylinder(x - 0.55, y + 0.2, z - 0.1, 0.95, 0.95, 0.06 + ratio * 1.25, 12, state.grain < state.grainWarningLine ? C.redFlag : C.wheatGold);
    // 副小筒仓
    mb.cylinder(x + 0.82, y + 0.14, z - 0.25, 0.66, 0.66, 1.12, 10, C.wallAdobe);
    mb.cylinder(x + 0.82, y + 1.24, z - 0.25, 0.82, 0, 0.65, 10, C.roofStraw);
    // 堆放在外的粮袋（数量随存粮变化）
    const sacks = Math.min(5, Math.max(1, Math.floor(state.grain / 250)));
    for (let i = 0; i < sacks; i++) {
      mb.icosphere(x + 0.45 + (i % 3) * 0.36, y + 0.26 + Math.floor(i / 3) * 0.24, z + 0.8, 0.2, 0.14, 0.26, hex('#d7bc84'));
    }
    return mb.toFloat32Array();
  }

  // A3 集体畜圈（草棚 + 围栏 + 3D 黄牛 + 2 头肥猪 + 沤肥堆）
  if (tile.kind === 'livestock') {
    mb.box(x, y + 0.06, z, 3.5, 0.12, 2.7, hex('#b69c70'));
    // 木围栏四边
    for (let i = -1.5; i <= 1.5; i += 0.75) {
      mb.box(x + i, y + 0.34, z + 1.22, 0.08, 0.48, 0.08, C.wood);
      mb.box(x + i, y + 0.34, z - 1.22, 0.08, 0.48, 0.08, C.wood);
    }
    mb.box(x, y + 0.46, z + 1.22, 3.2, 0.07, 0.07, C.woodLight);
    mb.box(x, y + 0.26, z + 1.22, 3.2, 0.07, 0.07, C.woodLight);
    mb.box(x, y + 0.46, z - 1.22, 3.2, 0.07, 0.07, C.woodLight);
    mb.box(x - 1.55, y + 0.42, z, 0.07, 0.08, 2.5, C.woodLight);
    mb.box(x + 1.55, y + 0.42, z, 0.07, 0.08, 2.5, C.woodLight);
    // 遮雨草棚
    mb.box(x - 0.85, y + 0.65, z - 0.7, 0.1, 1.1, 0.1, C.wood);
    mb.box(x + 0.25, y + 0.65, z - 0.7, 0.1, 1.1, 0.1, C.wood);
    mb.gableRoof(x - 0.3, y + 1.15, z - 0.7, 1.6, 0.48, 1.1, C.roofStraw);
    // 3D 老黄牛
    mb.box(x - 0.55, y + 0.52, z + 0.25, 0.92, 0.46, 0.44, C.oxBrown);
    mb.box(x - 1.08, y + 0.68, z + 0.25, 0.34, 0.3, 0.32, C.oxBrown);
    mb.box(x - 1.18, y + 0.86, z + 0.1,  0.07, 0.18, 0.07, C.wallWhite);
    mb.box(x - 1.18, y + 0.86, z + 0.4,  0.07, 0.18, 0.07, C.wallWhite);
    for (const [lx, lz] of [[-0.85,0.1],[-0.85,0.4],[-0.22,0.1],[-0.22,0.4]]) {
      mb.box(x + lx, y + 0.24, z + lz, 0.12, 0.32, 0.12, C.wood);
    }
    // 两头 3D 肥猪
    for (const [px, pz, sc] of [[0.65, 0.3, 1.0], [1.02, -0.35, 0.82]]) {
      mb.box(x + px, y + 0.34 * sc, z + pz, 0.56 * sc, 0.32 * sc, 0.32 * sc, C.pigPink);
      mb.box(x + px - 0.32 * sc, y + 0.36 * sc, z + pz, 0.2 * sc, 0.22 * sc, 0.24 * sc, C.pigPink);
    }
    // 沤肥堆
    mb.icosphere(x - 1.25, y + 0.28, z - 0.8, 0.48, 0.34, 0.42, hex('#4f3a21'));
    return mb.toFloat32Array();
  }

  // B3 微型自留地（竹篱笆菜园 + 立体蔬菜）
  if (tile.kind === 'self_plot') {
    mb.box(x, y + 0.08, z, 3.1, 0.14, 2.3, C.soilRich);
    // 篱笆边框
    mb.box(x, y + 0.24, z + 1.15, 3.15, 0.2, 0.06, C.woodLight);
    mb.box(x, y + 0.24, z - 1.15, 3.15, 0.2, 0.06, C.woodLight);
    mb.box(x - 1.55, y + 0.24, z, 0.06, 0.2, 2.35, C.woodLight);
    mb.box(x + 1.55, y + 0.24, z, 0.06, 0.2, 2.35, C.woodLight);
    // 3D 白菜与番茄丛
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const vx = x - 1.05 + c * 0.7;
        const vz = z - 0.65 + r * 0.65;
        mb.icosphere(vx, y + 0.28, vz, 0.22, 0.18, 0.22, C.soyGreen);
        if ((r + c) % 2 === 0) mb.icosphere(vx + 0.08, y + 0.4, vz, 0.08, 0.08, 0.08, C.redFlag);
      }
    }
    return mb.toFloat32Array();
  }

  // C2 已通水古渠石拱水闸
  if (tile.kind === 'canal') {
    mb.box(x, y + 0.08, z, 3.4, 0.14, 1.5, C.waterBlue, 0.95);
    // 石桥墩与拱顶
    mb.box(x - 0.7, y + 0.42, z, 0.45, 0.72, 1.65, C.stone);
    mb.box(x + 0.7, y + 0.42, z, 0.45, 0.72, 1.65, C.stone);
    mb.box(x, y + 0.76, z, 2.05, 0.22, 1.55, hex('#bfb49f'));
    // 水闸木闸门
    mb.box(x, y + 0.95, z - 0.72, 1.8, 0.22, 0.1, C.wood);
    mb.box(x, y + 0.95, z + 0.72, 1.8, 0.22, 0.1, C.wood);
    return mb.toFloat32Array();
  }

  // D2 赤脚农技试验田（玻璃育苗温室 + 良种试验床）
  if (tile.kind === 'research') {
    mb.box(x, y + 0.07, z, 3.4, 0.14, 2.6, C.stone);
    // 温室基墙与玻璃墙体
    mb.box(x, y + 0.34, z - 0.1, 2.7, 0.42, 1.8, C.wallWhite);
    mb.box(x, y + 0.82, z - 0.1, 2.6, 0.56, 1.72, C.glass, 0.92);
    mb.gableRoof(x, y + 1.1, z - 0.1, 2.76, 0.62, 1.82, hex('#7cb39b'));
    // 木桁架肋条
    for (const dx of [-1.25, 0, 1.25]) {
      mb.box(x + dx, y + 0.85, z + 0.78, 0.08, 0.62, 0.08, C.wood);
    }
    // 室外良种试验秧盘
    mb.box(x - 0.6, y + 0.22, z + 1.0, 1.1, 0.14, 0.42, C.riceGreen);
    mb.box(x + 0.65, y + 0.22, z + 1.0, 1.1, 0.14, 0.42, C.wheatGold);
    return mb.toFloat32Array();
  }

  // D3 公社土路驿口（驿站砖房 + 机井水塔 + 东方红拖拉机）
  if (tile.kind === 'outpost') {
    mb.box(x, y + 0.07, z, 3.5, 0.14, 2.6, C.road);
    mb.box(x - 0.75, y + 0.62, z - 0.2, 1.5, 1.0, 1.4, C.wallWhite);
    mb.gableRoof(x - 0.75, y + 1.12, z - 0.2, 1.75, 0.55, 1.6, C.roofBrown);
    // 机井水塔（研发 diesel_well 后竖起！）
    if (hasTech(state, 'diesel_well')) {
      for (const [dx, dz] of [[0.55,-0.55],[1.15,-0.55],[0.55,0.05],[1.15,0.05]]) {
        mb.box(x + dx, y + 0.65, z + dz, 0.09, 1.15, 0.09, C.stone);
      }
      mb.cylinder(x + 0.85, y + 1.2, z - 0.25, 0.56, 0.56, 0.78, 10, C.waterBlue, 0.6);
      mb.cylinder(x + 0.85, y + 1.98, z - 0.25, 0.64, 0, 0.38, 10, C.roofRed);
    }
    // 东方红手扶拖拉机（研发 tractor 后停在门口！）
    if (hasTech(state, 'tractor')) {
      const tx = x + 0.65, tz = z + 0.72;
      mb.box(tx, y + 0.44, tz, 0.95, 0.42, 0.52, C.tractorRed, 0.4);
      mb.cylinder(tx - 0.35, y + 0.65, tz, 0.05, 0.05, 0.42, 6, C.darkWheel);
      mb.box(tx + 0.25, y + 0.72, tz, 0.36, 0.28, 0.44, C.wood);
      mb.cylinder(tx - 0.25, y + 0.14, tz + 0.3, 0.24, 0.24, 0.12, 8, C.darkWheel);
      mb.cylinder(tx + 0.28, y + 0.14, tz + 0.3, 0.3,  0.3,  0.14, 8, C.darkWheel);
    }
    return mb.toFloat32Array();
  }

  // ===== 已开垦 3D 农田 / 水田 / 层叠梯田 =====
  const soil = tile.soilType === 'paddy'
    ? C.paddyWater
    : tile.fertility >= 70 ? C.soilRich : tile.fertility >= 45 ? C.soilMid : C.soilPoor;
  const spec = tile.soilType === 'paddy' ? 0.85 : 0;

  if (tile.soilType === 'terrace') {
    // 3 级层叠 3D 梯田台地
    mb.box(x, y + 0.14, z + 0.8, 3.5, 0.28, 0.95, soil);
    mb.box(x, y + 0.38, z,       3.3, 0.52, 0.95, soil);
    mb.box(x, y + 0.62, z - 0.8, 3.0, 0.72, 0.9,  soil);
  } else {
    // 田埂 + 耕作土块
    mb.box(x, y + 0.06, z, 3.6, 0.12, 2.75, hex('#6d583d'));
    mb.box(x, y + 0.14, z, 3.35, 0.1, 2.48, soil, spec);
  }

  // 灌溉蓝色水渠边沟
  if (tile.irrigated) {
    mb.box(x, y + 0.16, z + 1.32, 3.55, 0.08, 0.22, C.waterBlue, 0.9);
  }

  // 3D 农作物阵列（高度与颜色随生长进度实时拔节、成熟变金！）
  if (tile.cropId) {
    const prog = Math.max(0.12, tile.cropProgress / 100);
    const h = 0.18 + prog * 0.68;
    const isWheat = tile.cropId === 'wheat' || tile.cropId === 'dwarf_wheat';
    const isSoy = tile.cropId === 'soybean';
    const col = isSoy
      ? C.soyGreen
      : prog >= 0.72
      ? C.wheatGold
      : isWheat ? C.wheatGreen : C.riceGreen;

    const rows = tile.soilType === 'terrace' ? 3 : 4;
    const cols = 6;
    for (let r = 0; r < rows; r++) {
      const rz = z - 0.82 + (r / (rows - 1)) * 1.64;
      const baseY = tile.soilType === 'terrace' ? y + (2 - r) * 0.24 + 0.28 : y + 0.19;
      for (let c = 0; c < cols; c++) {
        const cx = x - 1.25 + c * 0.5;
        if (isSoy) {
          mb.icosphere(cx, baseY + h * 0.45, rz, 0.18, h * 0.45, 0.18, col);
        } else {
          mb.cylinder(cx, baseY, rz, 0.08, 0.03, h, 5, col);
          if (prog >= 0.68) {
            mb.icosphere(cx, baseY + h, rz, 0.09, 0.14, 0.09, C.wheatGold);
          }
        }
      }
    }
  }

  return mb.toFloat32Array();
}

// 3. 动态动画单位：在岗 3D 草帽社员小人 + 飘动 3D 红旗（每帧随时间微动）
export function buildDynamicActorsMesh(state, timeSec) {
  const mb = new MeshBuilder();

  // 队部流动红旗与竞赛目标地块红旗
  const hq = WORLD_POS.A1;
  if (state.redFlags > 0 || state.contest.active) {
    const wave = Math.sin(timeSec * 5.2) * 0.12;
    mb.quad(
      [hq.x + 1.4, hq.y + 2.68, hq.z + 0.65],
      [hq.x + 2.2, hq.y + 2.62, hq.z + 0.65 + wave],
      [hq.x + 2.15, hq.y + 2.15, hq.z + 0.65 - wave],
      [hq.x + 1.4, hq.y + 2.18, hq.z + 0.65],
      C.redFlag, 0.2
    );
    // 背面双面可见
    mb.quad(
      [hq.x + 1.4, hq.y + 2.18, hq.z + 0.65],
      [hq.x + 2.15, hq.y + 2.15, hq.z + 0.65 - wave],
      [hq.x + 2.2, hq.y + 2.62, hq.z + 0.65 + wave],
      [hq.x + 1.4, hq.y + 2.68, hq.z + 0.65],
      C.redFlag, 0.2
    );
  }

  if (state.contest.active && state.contest.targetTileId) {
    const tp = WORLD_POS[state.contest.targetTileId];
    if (tp) {
      const wave = Math.sin(timeSec * 6.5) * 0.14;
      mb.cylinder(tp.x + 1.45, tp.y + 0.15, tp.z - 1.0, 0.05, 0.04, 1.9, 5, C.wood);
      mb.quad(
        [tp.x + 1.47, tp.y + 2.02, tp.z - 1.0],
        [tp.x + 2.15, tp.y + 1.96, tp.z - 1.0 + wave],
        [tp.x + 2.1,  tp.y + 1.56, tp.z - 1.0 - wave],
        [tp.x + 1.47, tp.y + 1.6,  tp.z - 1.0],
        C.redFlag, 0.2
      );
      mb.quad(
        [tp.x + 1.47, tp.y + 1.6,  tp.z - 1.0],
        [tp.x + 2.1,  tp.y + 1.56, tp.z - 1.0 - wave],
        [tp.x + 2.15, tp.y + 1.96, tp.z - 1.0 + wave],
        [tp.x + 1.47, tp.y + 2.02, tp.z - 1.0],
        C.redFlag, 0.2
      );
    }
  }

  // 所有在岗的 3D 草帽社员小人
  state.tiles.forEach((tile) => {
    if (tile.fog === 'shrouded') return;
    const workers = getTileWorkers(state, tile.id);
    if (!workers.length) return;
    const p = WORLD_POS[tile.id];

    workers.forEach((w, idx) => {
      const phase = timeSec * 4.2 + idx * 1.9;
      const bob = Math.abs(Math.sin(phase)) * 0.11;
      const sway = Math.sin(phase * 0.6) * 0.18;
      const wx = p.x - 0.85 + idx * 0.62 + sway;
      const wz = p.z + 0.85 + (idx % 2) * 0.25;
      const wy = p.y + (tile.soilType === 'terrace' && tile.fog === 'unlocked' ? 0.35 : 0.18);

      const coat = w.id === 'v1' ? C.tunicGreen : w.tier === 'tech' ? hex('#447b8c') : C.tunicBlue;
      mb.disc(wx, wy + 0.01, wz, 0.22, 6, C.shadow);
      // 身体
      mb.cylinder(wx, wy + bob, wz, 0.16, 0.13, 0.44, 6, coat);
      // 头部
      mb.icosphere(wx, wy + 0.56 + bob, wz, 0.15, 0.15, 0.15, C.skin);
      // 标志性 3D 斗笠草帽
      mb.cylinder(wx, wy + 0.66 + bob, wz, 0.32, 0.03, 0.18, 7, C.hatStraw);
    });
  });

  return mb.toFloat32Array();
}

// 4. 随节气/天气切换的 3D 光照与天空氛围配置
export function getEnvironmentConfig(state) {
  const winter = isWinterTerm(state.termIndex);
  if (state.droughtActive) {
    return {
      bgColor: hex('#ebd8b5'),
      sunDir: [0.65, 0.9, 0.35],
      sunColor: [1.08, 0.92, 0.72],
      skyColor: [0.95, 0.88, 0.72],
      groundColor: [0.65, 0.52, 0.36]
    };
  }
  if (state.weather === '喜雨') {
    return {
      bgColor: hex('#c7d6dc'),
      sunDir: [0.45, 0.85, 0.5],
      sunColor: [0.85, 0.90, 0.95],
      skyColor: [0.76, 0.85, 0.92],
      groundColor: [0.46, 0.52, 0.46]
    };
  }
  if (winter) {
    return {
      bgColor: hex('#d9e0e3'),
      sunDir: [0.55, 0.65, 0.6],
      sunColor: [0.95, 0.96, 1.0],
      skyColor: [0.82, 0.88, 0.96],
      groundColor: [0.62, 0.64, 0.66]
    };
  }
  // 晴暖/丰收黄金暖阳
  return {
    bgColor: hex('#dfeaf0'),
    sunDir: [0.62, 0.88, 0.48],
    sunColor: [1.04, 0.97, 0.84],
    skyColor: [0.78, 0.89, 1.0],
    groundColor: [0.62, 0.54, 0.40]
  };
}
