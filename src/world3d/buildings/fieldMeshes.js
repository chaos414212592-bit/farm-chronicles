import * as THREE from 'three';
import { createOrganicCanopyGeometry } from '../terrain/foliageInstanced.js';
import {
  addShadowMesh,
  addNoShadowMesh,
  createVertexColoredBox,
  sampleFootprintMinRel,
  buildAdaptiveFoundation
} from './buildingHelpers.js';

// ========== 5. 精细农田 / 沉水式水田 / 4 阶石砌梯田（共享材质 + 顶点风摆 + 成熟金光！）==========
export function buildFieldPlot(mats, tile, state, animRefs, fp = {}) {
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

// 自留地
export function buildSelfPlot(mats, fp = {}) {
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

// 开荒/在建预览工地（有机扰动多簇矮灌木 InstancedMesh + 施工进度条）
export function buildPreviewSite(mats, tile, fp = {}) {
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

// 3D 柔雾云团
export function buildFogPlume(mats) {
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
