import * as THREE from 'three';

// 离屏 Canvas 程序化 PBR 贴图工厂（生成 Albedo + Bump 凹凸贴图，赋予真实微缩沙盘砖瓦/木纹/夯土/犁沟质感）

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function toTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createBrickPair(baseColors, mortarColor, seed, repX = 2, repY = 2) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  ctx.fillStyle = mortarColor;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, w, h);

  const rows = 8, cols = 4;
  const bh = h / rows, bw = w / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw / 2);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;
      ctx.fillStyle = baseColors[Math.floor(rng() * baseColors.length)];
      ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      // 细微砖面风化斑点
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.08)' : 'rgba(30,20,10,0.1)';
      ctx.fillRect(x + 3, y + 3, (bw - 6) * rng(), bh - 6);

      const shade = Math.floor(175 + rng() * 55);
      bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }
  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
}

function createTileRoofPair(baseColors, darkLine, seed, repX = 3, repY = 3) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  ctx.fillStyle = darkLine;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#2a2a2a';
  bctx.fillRect(0, 0, w, h);

  const cols = 10, rows = 8;
  const tw = w / cols, th = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * tw, y = r * th;
      const g = ctx.createLinearGradient(x, y, x + tw, y);
      const base = baseColors[Math.floor(rng() * baseColors.length)];
      g.addColorStop(0, darkLine);
      g.addColorStop(0.35, base);
      g.addColorStop(0.7, base);
      g.addColorStop(1, darkLine);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, tw, th - 2);

      const bg = bctx.createLinearGradient(x, y, x + tw, y);
      bg.addColorStop(0, '#303030');
      bg.addColorStop(0.5, '#e8e8e8');
      bg.addColorStop(1, '#303030');
      bctx.fillStyle = bg;
      bctx.fillRect(x, y, tw, th - 3);
    }
  }
  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
}

function createPlasterPair(baseHex, streakHex, seed, repX = 2, repY = 2) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // 底部受潮风化渐变
  const grad = ctx.createLinearGradient(0, h * 0.65, 0, h);
  grad.addColorStop(0, 'rgba(90,72,48,0)');
  grad.addColorStop(1, 'rgba(90,72,48,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  for (let i = 0; i < 650; i++) {
    const x = rng() * w, y = rng() * h, r = 1 + rng() * 5;
    ctx.fillStyle = rng() > 0.5 ? streakHex : 'rgba(255,250,240,0.08)';
    ctx.fillRect(x, y, r * 2, r);
    const v = Math.floor(100 + rng() * 65);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, r, r);
  }
  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
}

function createWoodPair(baseHex, grainHex, seed, repX = 2, repY = 2) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = rng() > 0.5 ? grainHex : 'rgba(255,235,205,0.06)';
    ctx.fillRect(0, y, w, 1 + rng() * 2);
    const v = Math.floor(110 + rng() * 60);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(0, y, w, 2);
  }
  // 木板接缝
  for (let p = 0; p < 6; p++) {
    const py = Math.floor((p / 6) * h);
    ctx.fillStyle = 'rgba(35,22,12,0.45)';
    ctx.fillRect(0, py, w, 2);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, py, w, 3);
  }
  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
}

function createThatchPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);
  const cols = ['#c5a15a', '#b68f48', '#d2b26e', '#9e7a3c'];

  ctx.fillStyle = '#b48d46';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 1400; i++) {
    const x = rng() * w, y = rng() * h, len = 14 + rng() * 28;
    ctx.strokeStyle = cols[Math.floor(rng() * cols.length)];
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y + len);
    ctx.stroke();

    const v = Math.floor(90 + rng() * 140);
    bctx.strokeStyle = `rgb(${v},${v},${v})`;
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x, y + len);
    bctx.stroke();
  }
  return { map: toTex(colC, 3, 2, true), bumpMap: toTex(bmpC, 3, 2, false) };
}

function createPlowedSoilPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  const furrows = 12;
  const fw = h / furrows;
  for (let i = 0; i < furrows; i++) {
    const y = i * fw;
    const g = ctx.createLinearGradient(0, y, 0, y + fw);
    g.addColorStop(0, '#4d331d');
    g.addColorStop(0.45, '#735032');
    g.addColorStop(0.65, '#664528');
    g.addColorStop(1, '#442c18');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, w, fw + 1);

    const bg = bctx.createLinearGradient(0, y, 0, y + fw);
    bg.addColorStop(0, '#222222');
    bg.addColorStop(0.5, '#f0f0f0');
    bg.addColorStop(1, '#222222');
    bctx.fillStyle = bg;
    bctx.fillRect(0, y, w, fw + 1);
  }
  for (let i = 0; i < 900; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(30,18,8,0.25)' : 'rgba(180,145,105,0.18)';
    ctx.fillRect(x, y, 2.5, 2.5);
  }
  return { map: toTex(colC, 2, 2, true), bumpMap: toTex(bmpC, 2, 2, false) };
}

function createStoneWallPair(seed, repX = 3, repY = 1) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);
  const stones = ['#948b7c', '#827a6c', '#a39a8a', '#756e61', '#8b8475'];

  ctx.fillStyle = '#4e483f';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#202020';
  bctx.fillRect(0, 0, w, h);

  const rows = 6;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(rng() * 20);
    while (x < w) {
      const sw = 28 + rng() * 34;
      ctx.fillStyle = stones[Math.floor(rng() * stones.length)];
      ctx.beginPath();
      ctx.roundRect(x + 2, r * rh + 2, sw - 4, rh - 4, 5);
      ctx.fill();

      const v = Math.floor(150 + rng() * 85);
      bctx.fillStyle = `rgb(${v},${v},${v})`;
      bctx.beginPath();
      bctx.roundRect(x + 2, r * rh + 2, sw - 4, rh - 4, 5);
      bctx.fill();
      x += sw;
    }
  }
  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
}

function createGrassPair(seed) {
  const w = 512, h = 512;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  ctx.fillStyle = '#758f4e';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // 柔和自然斑驳草甸
  for (let i = 0; i < 420; i++) {
    const x = rng() * w, y = rng() * h, rad = 14 + rng() * 44;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    const c = rng() > 0.45 ? 'rgba(92,120,56,0.22)' : rng() > 0.5 ? 'rgba(148,158,86,0.18)' : 'rgba(136,118,74,0.12)';
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 2400; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65,92,38,0.35)' : 'rgba(170,185,105,0.28)';
    ctx.fillRect(x, y, 2, 5);
    const v = Math.floor(95 + rng() * 90);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 4);
  }
  return { map: toTex(colC, 10, 8, true), bumpMap: toTex(bmpC, 10, 8, false) };
}

function createDirtRoadPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#96875c');
  g.addColorStop(0.18, '#c7ae80');
  g.addColorStop(0.32, '#aa9064'); // 左车辙
  g.addColorStop(0.5, '#ceb688');
  g.addColorStop(0.68, '#aa9064'); // 右车辙
  g.addColorStop(0.82, '#c7ae80');
  g.addColorStop(1, '#96875c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#555555';
  bctx.fillRect(w * 0.27, 0, w * 0.1, h);
  bctx.fillRect(w * 0.63, 0, w * 0.1, h);

  for (let i = 0; i < 700; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(90,70,42,0.22)' : 'rgba(240,224,190,0.2)';
    ctx.fillRect(x, y, 3, 2);
  }
  return { map: toTex(colC, 1, 8, true), bumpMap: toTex(bmpC, 1, 8, false) };
}

function createWaterBump(seed) {
  const w = 256, h = 256;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  const rng = seededRand(seed);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 180; i++) {
    const x = rng() * w, y = rng() * h, rx = 10 + rng() * 24, ry = 3 + rng() * 6;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(230,230,230,0.45)' : 'rgba(40,40,40,0.45)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }
  return toTex(c, 4, 1, false);
}

function createSolarTexture() {
  const w = 256, h = 256;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = '#183459';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#6da0d6';
  ctx.lineWidth = 2;
  for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y <= h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  return toTex(c, 1, 1, true);
}

function createCorrugatedSteelPair() {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  for (let y = 0; y < h; y += 8) {
    const g = ctx.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, '#9ba3ab');
    g.addColorStop(0.5, '#d5dde4');
    g.addColorStop(1, '#8c959e');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, w, 8);
    bctx.fillStyle = '#d0d0d0';
    bctx.fillRect(0, y + 2, w, 4);
    bctx.fillStyle = '#404040';
    bctx.fillRect(0, y, w, 2);
  }
  return { map: toTex(colC, 2, 2, true), bumpMap: toTex(bmpC, 2, 2, false) };
}

function createCloudSprite() {
  const w = 256, h = 256;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  g.addColorStop(0, 'rgba(248,244,235,0.88)');
  g.addColorStop(0.45, 'rgba(242,236,225,0.58)');
  g.addColorStop(1, 'rgba(242,236,225,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStoneRoadPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 江淮青石板灰缝与微苔底色
  ctx.fillStyle = '#4e5558';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#242424';
  bctx.fillRect(0, 0, w, h);

  const slatePalette = ['#7d8890', '#707b84', '#89939a', '#69757e', '#828b90', '#768088'];
  const rows = 4;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const cols = r % 2 === 0 ? 3 : 2;
    const offset = r % 2 === 0 ? 0 : 18;
    const step = w / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * step + offset;
      const pw = step - 6;
      const ph = rh - 6;
      ctx.fillStyle = slatePalette[Math.floor(rng() * slatePalette.length)];
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, pw, ph, 4);
      ctx.fill();

      // 青石板表面柔和磨痕与细微高光
      ctx.fillStyle = rng() > 0.5 ? 'rgba(225,236,245,0.09)' : 'rgba(28,36,42,0.11)';
      ctx.fillRect(x + 5, y + 5, pw - 4, ph * 0.45);

      const shade = Math.floor(172 + rng() * 58);
      bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bctx.beginPath();
      bctx.roundRect(x + 3, y + 3, pw, ph, 4);
      bctx.fill();
    }
  }

  // 细微石纹颗粒与石缝点苔
  for (let i = 0; i < 420; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.fillStyle = rng() > 0.85
      ? 'rgba(84,112,72,0.22)'
      : rng() > 0.5
      ? 'rgba(235,242,248,0.12)'
      : 'rgba(32,38,44,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  return { map: toTex(colC, 1, 1, true), bumpMap: toTex(bmpC, 1, 1, false) };
}

function createGridOverlayTexture() {
  const w = 64, h = 64;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // 极淡暖羊皮纸格内底色，衬托 2m 微网格建筑区
  ctx.fillStyle = 'rgba(248, 232, 184, 0.07)';
  ctx.fillRect(2, 2, w - 4, h - 4);

  // 清晰半透明羊皮金 2m 网格边框
  ctx.strokeStyle = 'rgba(246, 218, 138, 0.86)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // 四角微亮十字刻度点，强化微缩沙盘标尺质感
  ctx.fillStyle = 'rgba(255, 240, 190, 0.95)';
  ctx.fillRect(0, 0, 5, 2);
  ctx.fillRect(0, 0, 2, 5);
  ctx.fillRect(w - 5, 0, 5, 2);
  ctx.fillRect(w - 2, 0, 2, 5);
  ctx.fillRect(0, h - 2, 5, 2);
  ctx.fillRect(0, h - 5, 2, 5);
  ctx.fillRect(w - 5, h - 2, 5, 2);
  ctx.fillRect(w - 2, h - 5, 2, 5);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 26);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createParticleSprite() {
  const w = 64, h = 64;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applyCropWind(mat, windUniform) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float windPhase = 0.0;
        #ifdef USE_INSTANCING
        windPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.45;
        #endif
        transformed.x += sin(uWindTime * 2.3 + windPhase + position.x * 3.0 + position.z * 2.0) * 0.06 * max(0.0, position.y);`
      );
  };
  mat.customProgramCacheKey = () => 'farm-crop-wind-v1';
  return mat;
}

export function createMaterialLibrary() {
  const redBrick = createBrickPair(['#a84c3a', '#9c4333', '#b55642', '#8e3d2f'], '#cbbba2', 11, 2, 2);
  const greyBrick = createBrickPair(['#7c8287', '#6d7378', '#8b9196', '#62686d'], '#b7b4ac', 19, 2, 2);
  const redTile = createTileRoofPair(['#b64433', '#a63c2c', '#c14f3c'], '#6f2318', 23, 3, 2);
  const greyTile = createTileRoofPair(['#565c62', '#4c5258', '#636a70'], '#32363b', 29, 3, 2);
  const adobe = createPlasterPair('#d8c49e', 'rgba(122,98,64,0.12)', 31, 2, 2);
  const whiteWall = createPlasterPair('#efe8d9', 'rgba(130,115,92,0.1)', 37, 2, 2);
  const wood = createWoodPair('#7d5432', 'rgba(48,30,14,0.22)', 41, 2, 2);
  const woodLight = createWoodPair('#a67848', 'rgba(72,48,24,0.18)', 43, 2, 2);
  const thatch = createThatchPair(47);
  const soil = createPlowedSoilPair(53);
  const stoneWall = createStoneWallPair(59, 3, 1);
  const grass = createGrassPair(61);
  const dirtRoad = createDirtRoadPair(67);
  const stoneRoad = createStoneRoadPair(73);
  const steel = createCorrugatedSteelPair();
  const waterBump = createWaterBump(71);
  const solarMap = createSolarTexture();
  const cloudSprite = createCloudSprite();
  const particleSprite = createParticleSprite();
  const gridOverlayTex = createGridOverlayTexture();

  const windUniform = { value: 0 };
  const plowedSoil = new THREE.MeshStandardMaterial({ map: soil.map, bumpMap: soil.bumpMap, bumpScale: 0.22, roughness: 0.94 });

  return {
    windUniform,
    textures: { waterBump, cloudSprite, particleSprite, gridOverlayTex },
    grass: new THREE.MeshStandardMaterial({ map: grass.map, bumpMap: grass.bumpMap, bumpScale: 0.14, roughness: 0.92, metalness: 0.0, vertexColors: true }),
    dirtRoad: new THREE.MeshStandardMaterial({ map: dirtRoad.map, bumpMap: dirtRoad.bumpMap, bumpScale: 0.12, roughness: 0.95, metalness: 0.0 }),
    stoneRoad: new THREE.MeshStandardMaterial({ map: stoneRoad.map, bumpMap: stoneRoad.bumpMap, bumpScale: 0.14, roughness: 0.86, metalness: 0.04 }),
    ghostValid: new THREE.MeshStandardMaterial({ color: 0x38b86a, emissive: 0x165c32, emissiveIntensity: 0.22, roughness: 0.52, transparent: true, opacity: 0.56, depthWrite: false }),
    ghostInvalid: new THREE.MeshStandardMaterial({ color: 0xd93829, emissive: 0x6b140d, emissiveIntensity: 0.24, roughness: 0.52, transparent: true, opacity: 0.56, depthWrite: false }),
    gridOverlay: new THREE.MeshBasicMaterial({ map: gridOverlayTex, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
    redBrick: new THREE.MeshStandardMaterial({ map: redBrick.map, bumpMap: redBrick.bumpMap, bumpScale: 0.08, roughness: 0.86 }),
    greyBrick: new THREE.MeshStandardMaterial({ map: greyBrick.map, bumpMap: greyBrick.bumpMap, bumpScale: 0.08, roughness: 0.85 }),
    redTile: new THREE.MeshStandardMaterial({ map: redTile.map, bumpMap: redTile.bumpMap, bumpScale: 0.12, roughness: 0.72 }),
    greyTile: new THREE.MeshStandardMaterial({ map: greyTile.map, bumpMap: greyTile.bumpMap, bumpScale: 0.12, roughness: 0.74 }),
    adobe: new THREE.MeshStandardMaterial({ map: adobe.map, bumpMap: adobe.bumpMap, bumpScale: 0.07, roughness: 0.94 }),
    whiteWall: new THREE.MeshStandardMaterial({ map: whiteWall.map, bumpMap: whiteWall.bumpMap, bumpScale: 0.05, roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.bumpMap, bumpScale: 0.07, roughness: 0.85 }),
    woodLight: new THREE.MeshStandardMaterial({ map: woodLight.map, bumpMap: woodLight.bumpMap, bumpScale: 0.06, roughness: 0.82 }),
    thatch: new THREE.MeshStandardMaterial({ map: thatch.map, bumpMap: thatch.bumpMap, bumpScale: 0.14, roughness: 0.96 }),
    plowedSoil,
    soilNormal: plowedSoil,
    soilDry: new THREE.MeshStandardMaterial({ color: 0xa07e52, bumpMap: soil.bumpMap, bumpScale: 0.22, roughness: 0.97 }),
    soilWet: new THREE.MeshStandardMaterial({ color: 0x46301f, bumpMap: soil.bumpMap, bumpScale: 0.24, roughness: 0.74 }),
    stoneWall: new THREE.MeshStandardMaterial({ map: stoneWall.map, bumpMap: stoneWall.bumpMap, bumpScale: 0.18, roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ map: steel.map, bumpMap: steel.bumpMap, bumpScale: 0.08, roughness: 0.36, metalness: 0.72 }),
    solar: new THREE.MeshStandardMaterial({ map: solarMap, roughness: 0.22, metalness: 0.65 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x99ccd9, roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.68 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.45, metalness: 0.7 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2d7b98, bumpMap: waterBump, bumpScale: 0.14, roughness: 0.14, metalness: 0.18, transparent: true, opacity: 0.84 }),
    paddyWater: new THREE.MeshStandardMaterial({ color: 0x457d72, bumpMap: waterBump, bumpScale: 0.08, roughness: 0.18, metalness: 0.12, transparent: true, opacity: 0.76 }),
    dryCanal: new THREE.MeshStandardMaterial({ color: 0x8e7959, bumpMap: soil.bumpMap, bumpScale: 0.16, roughness: 0.96 }),
    redFlag: new THREE.MeshStandardMaterial({ color: 0xc92c22, roughness: 0.6, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a133, roughness: 0.55, metalness: 0.15 }),
    biogasGreen: new THREE.MeshStandardMaterial({ color: 0x3b7a57, roughness: 0.55, metalness: 0.15 }),
    oxBrown: new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.86 }),
    pigPink: new THREE.MeshStandardMaterial({ color: 0xe3a497, roughness: 0.82 }),
    strawHay: new THREE.MeshStandardMaterial({ color: 0xd4b25f, roughness: 0.94 }),
    burlap: new THREE.MeshStandardMaterial({ color: 0xb99864, roughness: 0.95 }),
    foliageDeep: new THREE.MeshStandardMaterial({ color: 0x3f6936, roughness: 0.88 }),
    foliageMid: new THREE.MeshStandardMaterial({ color: 0x568243, roughness: 0.88 }),
    foliageWillow: new THREE.MeshStandardMaterial({ color: 0x739c52, roughness: 0.86 }),
    foliageBamboo: new THREE.MeshStandardMaterial({ color: 0x4d8242, roughness: 0.75 }),
    foliagePine: new THREE.MeshStandardMaterial({ color: 0x325a36, roughness: 0.88 }),
    reedMat: new THREE.MeshStandardMaterial({ color: 0x5c7f43, roughness: 0.88 }),
    duckWhite: new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.82 }),
    duckBeak: new THREE.MeshStandardMaterial({ color: 0xe38b2c, roughness: 0.65 }),
    cropWheat: applyCropWind(new THREE.MeshStandardMaterial({ color: 0x6b9a3d, roughness: 0.85 }), windUniform),
    cropRice: applyCropWind(new THREE.MeshStandardMaterial({ color: 0x43873b, roughness: 0.84 }), windUniform),
    cropSoy: applyCropWind(new THREE.MeshStandardMaterial({ color: 0x59944a, roughness: 0.86 }), windUniform),
    cropHybrid: applyCropWind(new THREE.MeshStandardMaterial({ color: 0x2f7539, roughness: 0.82 }), windUniform),
    cropRipe: applyCropWind(new THREE.MeshStandardMaterial({ color: 0xdca432, roughness: 0.8 }), windUniform),
    blossom: new THREE.MeshStandardMaterial({ color: 0xf3b8c8, roughness: 0.85 }),
    snowCap: new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.92 }),
    lanternGlow: new THREE.MeshStandardMaterial({ color: 0xd93829, emissive: 0xff5a1f, emissiveIntensity: 0.7, roughness: 0.48 }),
    windowWarm: new THREE.MeshStandardMaterial({ color: 0xffe4b0, emissive: 0xffc970, emissiveIntensity: 0.55, roughness: 0.35 }),
    lampEnamel: new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.32, metalness: 0.25, side: THREE.DoubleSide }),
    bulbGlow: new THREE.MeshStandardMaterial({ color: 0xfff3cc, emissive: 0xffc870, emissiveIntensity: 1.4, roughness: 0.2 }),
    skyPane: new THREE.MeshStandardMaterial({ color: 0xdcf0ff, emissive: 0xfff1cf, emissiveIntensity: 0.85, roughness: 0.2 }),
    lightShaft: new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    consoleGlow: new THREE.MeshStandardMaterial({ color: 0x35d6b4, emissive: 0x1fc7a0, emissiveIntensity: 0.9, roughness: 0.25 }),
    villagerShirts: [
      new THREE.MeshStandardMaterial({ color: 0x3c5f82, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x557348, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x8c4a3c, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x4d5d6e, roughness: 0.85 })
    ],
    villagerSkin: new THREE.MeshStandardMaterial({ color: 0xefc9a5, roughness: 0.85 }),
    villagerHat: new THREE.MeshStandardMaterial({ color: 0xd9b664, roughness: 0.9 }),
    cloudSprite: new THREE.SpriteMaterial({ map: cloudSprite, transparent: true, opacity: 0.82, depthWrite: false }),
    readySprite: new THREE.SpriteMaterial({ map: particleSprite, color: 0xffe073, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
  };
}
