import * as THREE from 'three';
import { createOrganicCanopyGeometry } from '../terrain/foliageInstanced.js';
import {
  addBox,
  addCyl,
  addNoShadowMesh,
  buildSpec,
  createVertexColoredBox,
  sampleFootprintMinRel,
  buildAdaptiveFoundation
} from './buildingHelpers.js';

const _g = {};
const _d = new THREE.Object3D();
const _c = new THREE.Color();
const sg = (k, f) => _g[k] || (((_g[k] = f()).userData.shared = true), _g[k]);
const hash = (n) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

function addM(p, geo, mat, x, y, z, sx, sy, sz, cast = true, recv = true, rx = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  if (rx) m.rotation.x = rx;
  m.castShadow = cast;
  m.receiveShadow = recv;
  p.add(m);
  return m;
}

const gBox = (p, w, h, d, m, x, y, z, cast = true) =>
  addM(p, sg('gb', () => createVertexColoredBox(1, 1, 1)), m, x, y, z, w, h, d, cast, true);
const pln = (p, w, d, m, x, y, z, recv = false) =>
  addM(p, sg('pl', () => new THREE.PlaneGeometry(1, 1)), m, x, y, z, w, d, 1, false, recv, -Math.PI / 2);

function tileSeed(tile, fb) {
  if (!tile || !tile.id) return fb;
  let a = 0;
  for (let i = 0; i < tile.id.length; i++) a += tile.id.charCodeAt(i);
  return a;
}

// [z, y, w, d, cols] 4 阶石砌挡土梯田参数（基座与作物共用）
const TIERS = [
  [2.85, 0.35, 9.2, 1.95, 12],
  [0.95, 1.15, 8.6, 1.95, 11],
  [-0.95, 1.98, 8.0, 1.95, 10],
  [-2.85, 2.82, 7.3, 1.9, 9]
];

const CLUMPS = [
  [0, 0.34, 0, 0.56, 0.44, 0.52, 0, 0.44],
  [-0.36, 0.28, 0.24, 0.42, 0.34, 0.4, 1, 0.72],
  [0.34, 0.3, -0.22, 0.44, 0.36, 0.42, 0, 0.56],
  [0.08, 0.5, 0.14, 0.36, 0.3, 0.34, 1, 0.92]
];

const CROP_MAT = { soybean: 'cropSoy', hybrid_rice: 'cropHybrid', rice: 'cropRice' };

// ========== 5. 精细农田 / 沉水式水田 / 4 阶石砌梯田（共享几何池 + 顶点风摆 + 成熟金穗微光）==========
export function buildFieldPlot(mats, tile, state, animRefs, fp = {}) {
  const g = new THREE.Group();
  const { worldX = 0, worldZ = 0, rotY = 0, baseY = 0 } = fp;
  const isTerrace = tile.soilType === 'terrace';
  const isPaddy = tile.soilType === 'paddy';
  const mo = typeof tile.moisture === 'number' ? tile.moisture : 50;
  const soilMat = mo < 35 ? mats.soilDry : mo > 65 ? mats.soilWet : mats.soilNormal;

  if (isTerrace) {
    const minRel = sampleFootprintMinRel(worldX, worldZ, rotY, baseY, 9.6, 8);
    for (const [z, y, w, d] of TIERS) {
      const top = y + 0.04, bot = Math.min(y - 2.2, minRel - 0.45);
      addBox(g, w + 0.28, Math.max(2.2, top - bot), d + 0.22, mats.stoneWall, 0, (top + bot) * 0.5, z);
      addBox(g, w, 0.16, d, soilMat, 0, y + 0.06, z);
      gBox(g, w + 0.12, 0.14, 0.16, mats.grass, 0, y + 0.12, z + d / 2 + 0.04, false);
    }
  } else {
    const w = isPaddy ? 7.2 : 7.1;
    const bot = Math.min(-0.65, sampleFootprintMinRel(worldX, worldZ, rotY, baseY, w + 0.6, w + 0.6) - 0.35);
    const top = isPaddy ? 0.08 : 0.04;
    const sw = w + (isPaddy ? 0.58 : 0.6);
    addBox(g, sw, Math.max(0.5, top - bot), sw, mats.dirtRoad, 0, (top + bot) * 0.5, 0);

    if (isPaddy) {
      addBox(g, w + 0.4, 0.32, w + 0.4, mats.soilWet, 0, 0.04, 0);
      const e = w / 2 + 0.08;
      for (const s of [-e, e]) {
        gBox(g, w + 0.56, 0.42, 0.42, mats.grass, 0, 0.24, s);
        gBox(g, 0.42, 0.42, w + 0.2, mats.grass, s, 0.24, 0);
      }
      pln(g, w - 0.16, w - 0.16, mats.paddyWater, 0, 0.34, 0, true);
      if (animRefs && typeof animRefs === 'object' && mats.paddyWater) {
        const list = animRefs.paddyWaterMats || (animRefs.paddyWaterMats = []);
        if (!list.includes(mats.paddyWater)) list.push(mats.paddyWater);
      }
      addBox(g, 0.95, 0.26, 0.52, mats.stoneWall, -1.6, 0.28, w / 2 + 0.16);
      pln(g, 0.55, 0.45, mats.water, -1.6, 0.42, w / 2 + 0.18);
    } else {
      gBox(g, w + 0.58, 0.38, w + 0.58, mats.grass, 0, 0.16, 0);
      addBox(g, w, 0.24, w, soilMat, 0, 0.28, 0);
      if (tile.irrigated) {
        const dz = w / 2 + 0.32;
        addBox(g, w + 0.52, Math.max(0.45, 0.34 - bot), 0.46, mats.stoneWall, 0, (0.34 + bot) * 0.5, dz);
        pln(g, w + 0.3, 0.26, mats.water, 0, 0.35, dz);
      }
    }
  }

  if (tile.cropId) {
    const prog = tile.cropProgress || 0;
    const h = 0.25 + Math.max(0.14, prog / 100) * 1.15;
    const isSoy = tile.cropId === 'soybean';
    const isRipe = prog >= 88;
    const mat = isRipe ? mats.cropRipe : mats[CROP_MAT[tile.cropId] || 'cropWheat'];
    const geo = isSoy
      ? sg('soy', () => new THREE.DodecahedronGeometry(0.24, 0))
      : sg('stk', () => new THREE.ConeGeometry(0.12, 1, 5));
    const inst = new THREE.InstancedMesh(geo, mat, isTerrace ? 126 : 90);
    inst.castShadow = false;
    inst.receiveShadow = true;

    let idx = 0;
    const put = (cx, cy, cz) => {
      const j = 0.85 + ((idx * 37) % 100) / 300;
      _d.position.set(cx, cy + (isSoy ? h * 0.35 : h * 0.5 * j), cz);
      _d.scale.set(1, isSoy ? h * 0.85 : h * j, 1);
      _d.rotation.set(0, (idx * 1.13) % 6.283, 0);
      _d.updateMatrix();
      inst.setMatrixAt(idx++, _d.matrix);
    };
    if (isTerrace) {
      for (const [tz, ty, tw, , cols] of TIERS) {
        const cw = tw - 0.8;
        for (const r of [-0.42, 0, 0.42]) {
          for (let c = 0; c < cols; c++) put(-cw / 2 + 0.35 + (c / (cols - 1)) * (cw - 0.7), ty + 0.11, tz + r * 0.95);
        }
      }
    } else {
      const cy = isPaddy ? 0.32 : 0.42;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 10; c++) put(-3.1 + (c / 9) * 6.2 + ((r % 2) - 0.5) * 0.16, cy, -3 + (r / 8) * 6);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    if (animRefs && animRefs.cropMeshes) animRefs.cropMeshes.push(inst);

    const seed = tileSeed(tile, 1);
    if (isRipe && animRefs && typeof animRefs === 'object') {
      inst.userData.ripeSway = { phase: seed * 0.45, amp: 0.032, speed: 1.85 };
      (animRefs.ripeCrops || (animRefs.ripeCrops = [])).push(inst);
    }
    if (prog >= 95 && mats.readySprite) {
      const sp = new THREE.Sprite(mats.readySprite);
      const sy = isTerrace ? 3.85 : 2.25;
      sp.position.set(0, sy, 0);
      sp.scale.set(1.55, 1.55, 1);
      sp.userData = { baseY: sy, phase: seed * 0.45 };
      g.add(sp);
      if (animRefs && animRefs.readyIcons) animRefs.readyIcons.push(sp);
    }
  }
  return g;
}

// 自留地
export function buildSelfPlot(mats, fp = {}) {
  const g = new THREE.Group();
  buildAdaptiveFoundation(g, { ...fp, w: 5.5, d: 4.9, topH: 0.28, topMat: mats.soilNormal, skirtMat: mats.dirtRoad, corniceMat: mats.soilNormal });
  const u = new THREE.Group();
  u.position.y = 0.02;
  g.add(u);
  buildSpec(u, mats, 'O 570 55 10 0 38 -250,250;O 10 55 510 -280,280 38 0');
  const veg = sg('veg', () => new THREE.DodecahedronGeometry(0.28, 1));
  const frt = sg('frt', () => new THREE.SphereGeometry(0.11, 6, 6));
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const vx = -1.9 + c * 0.95, vz = -1.6 + r * 1.05;
      addNoShadowMesh(u, veg, mats.foliageMid, vx, 0.42, vz);
      if ((r + c) % 2 === 0) addNoShadowMesh(u, frt, mats.redFlag, vx + 0.12, 0.62, vz);
    }
  }
  return g;
}

// 开荒/在建预览工地（有机扰动多簇矮灌木 InstancedMesh + 施工进度条）
export function buildPreviewSite(mats, tile, fp = {}) {
  const g = new THREE.Group();
  const pct = tile.projectRequired ? Math.max(0, Math.min(1, (tile.projectProgress || 0) / tile.projectRequired)) : 0;
  const siteW = Math.max(3.6, (tile.w || 4) * 2 - 0.3);
  const siteD = Math.max(3.6, (tile.d || 4) * 2 - 0.3);
  const hw = siteW / 2, hd = siteD / 2, topH = 0.24;

  const { skirtBottom } = buildAdaptiveFoundation(g, {
    ...fp, w: siteW, d: siteD, topH, topMat: mats.dirtRoad, skirtMat: mats.stoneWall, corniceMat: mats.dirtRoad
  });
  const u = new THREE.Group();
  u.position.y = 0.05;
  g.add(u);

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(u, 0.08, 0.1, 1.25, 6, mats.wood, sx * (hw - 0.35), 0.68, sz * (hd - 0.35));
  if (tile.kind === 'canal') {
    addBox(u, Math.min(4.6, siteW - 0.8), 0.95, Math.min(2.8, siteD - 1), mats.stoneWall, 0, 0.52, 0);
  } else if (tile.kind === 'research' || tile.kind === 'outpost' || tile.kind === 'brick_kiln' || tile.kind === 'tractor_station') {
    const sx = hw - 0.8, sz = hd - 0.8;
    for (const px of [-sx, 0, sx]) {
      addBox(u, 0.16, 1.9, 0.16, mats.woodLight, px, 1.05, -sz);
      addBox(u, 0.16, 1.9, 0.16, mats.woodLight, px, 1.05, sz);
      addBox(u, 0.16, 0.16, sz * 2 + 0.2, mats.woodLight, px, 2, 0);
    }
  } else {
    const n = Math.max(1, Math.round((1 - pct) * 8));
    const seed = tileSeed(tile, 17);
    const mk = (cnt, mat, name, s) => {
      const inst = new THREE.InstancedMesh(
        sg(`s${s}`, () => createOrganicCanopyGeometry(1, { detail: 1, seed: s, amplitude: 0.18, flattenBottom: 0.34, scaleX: 1.06, scaleY: 0.84, scaleZ: 1.02 })),
        mat, cnt
      );
      inst.name = name;
      inst.castShadow = inst.receiveShadow = true;
      return inst;
    };
    const insts = [
      mk(n * 2, mats.foliageDeep, 'PreviewShrubsDeepInstanced', 61),
      mk(n + ((n + 1) >> 1), mats.foliageMid || mats.foliageDeep, 'PreviewShrubsMidInstanced', 73)
    ];
    const curs = [0, 0];

    for (let i = 0; i < n; i++) {
      const r1 = hash(seed + i * 19.31), r2 = hash(seed + i * 31.17 + 5.3);
      const bx = -hw * 0.66 + (i % 4) * ((siteW * 0.66) / 3) + (r1 - 0.5) * 0.46;
      const bz = -hd * 0.42 + ((i / 4) | 0) * (siteD * 0.42) + (r2 - 0.5) * 0.42;
      const bs = 0.86 + (i % 2) * 0.18 + r1 * 0.16;
      const rot = (r1 * 2 + i * 1.15) * Math.PI, co = Math.cos(rot), si = Math.sin(rot);
      for (let c = 0; c < (i % 2 ? 3 : 4); c++) {
        const [ox, oy, oz, sx, sy, sz, ly, hb] = CLUMPS[c];
        const cr = hash(seed + i * 13 + c * 7.7), k = curs[ly]++, inst = insts[ly];
        _d.position.set(bx + (ox * co - oz * si) * bs, 0.18 + oy * bs, bz + (ox * si + oz * co) * bs);
        _d.rotation.set((cr - 0.5) * 0.24, rot + c * 1.3, (r2 - 0.5) * 0.22);
        _d.scale.set(sx * bs * (0.88 + cr * 0.24), sy * bs * (0.86 + r2 * 0.22), sz * bs * (0.88 + (1 - cr) * 0.24));
        _d.updateMatrix();
        inst.setMatrixAt(k, _d.matrix);
        const lum = 0.86 + hb * 0.14;
        _c.setRGB(Math.min(1.05, lum * (0.93 + cr * 0.14)), Math.min(1.05, lum), Math.min(1.02, lum * (1.01 - cr * 0.14)));
        inst.setColorAt(k, _c);
      }
    }
    for (const inst of insts) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.updateMatrix();
      inst.matrixAutoUpdate = false;
      u.add(inst);
    }
  }

  const barW = Math.min(5.4, siteW - 0.8), barTop = topH + 0.13;
  addBox(g, barW + 0.2, Math.max(0.24, barTop - skirtBottom), 0.42, mats.stoneWall, 0, (barTop + skirtBottom) * 0.5, hd + 0.35);
  if (pct > 0.01) {
    const bw = barW * pct;
    addBox(g, bw, 0.2, 0.36, mats.gold, -barW / 2 + bw / 2, barTop + 0.04, hd + 0.35);
  }
  return g;
}

// 3D 柔雾云团
export function buildFogPlume(mats) {
  const g = new THREE.Group();
  for (const [fx, fy, fz, sc] of [[-2.2, 2.4, -1.1, 7.5], [1.8, 2.8, 0.8, 8.2], [0.2, 3.1, -1.8, 7], [-0.8, 2.2, 1.8, 6.8]]) {
    const sp = new THREE.Sprite(mats.cloudSprite);
    sp.position.set(fx, fy, fz);
    sp.scale.set(sc, sc * 0.62, 1);
    g.add(sp);
  }
  return g;
}
