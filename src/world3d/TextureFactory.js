import * as THREE from 'three';

// 离屏 Canvas 程序化 PBR 贴图工厂（生成 Albedo + Bump 凹凸贴图，赋予真实微缩沙盘砖瓦/木纹/夯土/犁沟质感）

export function canUseCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makeCanvas(w, h) {
  if (!canUseCanvas()) return null;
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
  if (!canvas) return null;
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

  // 柔和自然斑驳草甸（边缘无缝平铺，适配 300×228 宏大微缩沙盘）
  for (let i = 0; i < 420; i++) {
    const x = rng() * w, y = rng() * h, rad = 14 + rng() * 44;
    const c = rng() > 0.45 ? 'rgba(92,120,56,0.22)' : rng() > 0.5 ? 'rgba(148,158,86,0.18)' : 'rgba(136,118,74,0.12)';
    for (const ox of [-w, 0, w]) {
      if (x + ox + rad < 0 || x + ox - rad > w) continue;
      for (const oy of [-h, 0, h]) {
        if (y + oy + rad < 0 || y + oy - rad > h) continue;
        const g = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
        g.addColorStop(0, c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  }
  for (let i = 0; i < 2600; i++) {
    const x = rng() * w, y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65,92,38,0.34)' : 'rgba(170,185,105,0.26)';
    ctx.fillRect(x, y, 2, 5);
    const v = Math.floor(95 + rng() * 90);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 4);
  }
  return { map: toTex(colC, 38, 29, true), bumpMap: toTex(bmpC, 38, 29, false) };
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

function createWalnutWoodPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 深胡桃木温润漆面底色
  ctx.fillStyle = '#3e2718';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, w, h);

  // 波浪状深浅胡桃木纹
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin(y * 0.09) * 14 + Math.cos(y * 0.21) * 6;
    const tone = rng();
    ctx.strokeStyle =
      tone < 0.42
        ? 'rgba(28, 15, 7, 0.36)'
        : tone < 0.78
        ? 'rgba(84, 52, 30, 0.28)'
        : 'rgba(116, 74, 42, 0.16)';
    ctx.lineWidth = 1.4 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.33, y + wave * 0.35, w * 0.66, y - wave * 0.35, w, y);
    ctx.stroke();

    const bv = Math.floor(110 + rng() * 44);
    bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(w, y);
    bctx.stroke();
  }

  // 细微漆面导管孔隙
  for (let i = 0; i < 420; i++) {
    const x = rng() * w, y = rng() * h, len = 6 + rng() * 18;
    ctx.fillStyle = 'rgba(20, 10, 4, 0.24)';
    ctx.fillRect(x, y, len, 1);
  }
  return { map: toTex(colC, 12, 1, true), bumpMap: toTex(bmpC, 12, 1, false) };
}

function createGeologySkirtPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 浅中性沉积岩土基底（配合 vertexColors 实现三层清晰地质剖面）
  ctx.fillStyle = '#d6d2cb';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // 水平沉积层理条纹
  for (let y = 0; y < h; y += 4) {
    const shade = Math.floor(188 + rng() * 48);
    ctx.fillStyle = `rgba(${shade},${shade - 3},${shade - 8},0.34)`;
    ctx.fillRect(0, y, w, 2 + rng() * 3);

    const bv = Math.floor(72 + rng() * 112);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, w, 2 + rng() * 2);
  }

  // 细砾颗粒与岩层断隙
  for (let i = 0; i < 950; i++) {
    const x = rng() * w, y = rng() * h, rw = 2 + rng() * 8, rh = 1.5 + rng() * 3.5;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(60,54,48,0.22)' : 'rgba(255,250,242,0.18)';
    ctx.fillRect(x, y, rw, rh);
    const bv = rng() > 0.5 ? 195 : 55;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, rw * 0.7, rh);
  }
  return { map: toTex(colC, 1, 1, true), bumpMap: toTex(bmpC, 1, 1, false) };
}

function createDryRiverbedPair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 枯水期沙泥干裂河床底色（#8e7c63）
  ctx.fillStyle = '#8e7c63';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#9e9e9e';
  bctx.fillRect(0, 0, w, h);

  // 柔和沙洲冲积浅纹
  for (let i = 0; i < 90; i++) {
    const x = rng() * w, y = rng() * h, rad = 12 + rng() * 30;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(168,150,120,0.26)' : 'rgba(104,88,66,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // 龟裂泥缝网络（多边形网状裂纹 + 凹陷凹凸）
  const cols = 6, rows = 6;
  const pts = [];
  for (let r = 0; r <= rows; r++) {
    const row = [];
    for (let c = 0; c <= cols; c++) {
      const px = (c / cols) * w + (c > 0 && c < cols ? (rng() - 0.5) * 20 : 0);
      const py = (r / rows) * h + (r > 0 && r < rows ? (rng() - 0.5) * 20 : 0);
      row.push([px, py]);
    }
    pts.push(row);
  }
  ctx.strokeStyle = 'rgba(66, 52, 36, 0.62)';
  ctx.lineWidth = 2.0;
  bctx.strokeStyle = '#242424';
  bctx.lineWidth = 2.6;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p0 = pts[r][c], p1 = pts[r][c + 1], p2 = pts[r + 1][c];
      for (const target of [p1, p2]) {
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(target[0], target[1]);
        ctx.stroke();
        bctx.beginPath();
        bctx.moveTo(p0[0], p0[1]);
        bctx.lineTo(target[0], target[1]);
        bctx.stroke();
      }
    }
  }

  // 细砾砂石斑点
  const pebbles = ['#a89b87', '#756857', '#b9ad97', '#675e52'];
  for (let i = 0; i < 620; i++) {
    const x = rng() * w, y = rng() * h, sz = 1.5 + rng() * 3.5;
    ctx.fillStyle = pebbles[Math.floor(rng() * pebbles.length)];
    ctx.fillRect(x, y, sz, sz * 0.8);
    const v = Math.floor(135 + rng() * 95);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, sz, sz * 0.8);
  }
  return { map: toTex(colC, 1, 1, true), bumpMap: toTex(bmpC, 1, 1, false) };
}

function createCanalStonePair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 江淮风化青石驳岸灰缝底色
  ctx.fillStyle = '#474f4c';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#222222';
  bctx.fillRect(0, 0, w, h);

  const stonePalette = ['#767c78', '#6b7370', '#818782', '#646c69', '#7b827d'];
  const rows = 5;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(rng() * 18);
    while (x < w) {
      const sw = 36 + rng() * 36;
      ctx.fillStyle = stonePalette[Math.floor(rng() * stonePalette.length)];
      ctx.fillRect(x + 2, r * rh + 2, sw - 4, rh - 4);

      // 块石表面风化明暗与水渍
      ctx.fillStyle = rng() > 0.5 ? 'rgba(220,230,226,0.08)' : 'rgba(24,32,30,0.12)';
      ctx.fillRect(x + 3, r * rh + 3, sw - 6, (rh - 6) * 0.45);

      const bv = Math.floor(155 + rng() * 75);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 2, r * rh + 2, sw - 4, rh - 4);
      x += sw;
    }
  }

  // 临水驳岸青苔与水痕
  for (let i = 0; i < 360; i++) {
    const x = rng() * w, y = rng() * h;
    const isMoss = rng() > 0.45;
    ctx.fillStyle = isMoss ? 'rgba(66, 98, 56, 0.34)' : 'rgba(35, 42, 40, 0.22)';
    ctx.fillRect(x, y, 2 + rng() * 6, 2 + rng() * 4);
  }
  return { map: toTex(colC, 1, 1, true), bumpMap: toTex(bmpC, 1, 1, false) };
}

function createLimestonePair(seed) {
  const w = 256, h = 256;
  const colC = makeCanvas(w, h), ctx = colC.getContext('2d');
  const bmpC = makeCanvas(w, h), bctx = bmpC.getContext('2d');
  const rng = seededRand(seed);

  // 北岭青灰石灰岩（#7b8286）
  ctx.fillStyle = '#7b8286';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, w, h);

  // 岩体斜向节理色斑
  for (let i = 0; i < 240; i++) {
    const x = rng() * w, y = rng() * h, rw = 10 + rng() * 34, rh = 5 + rng() * 16;
    ctx.fillStyle =
      rng() > 0.55
        ? 'rgba(150, 158, 162, 0.24)'
        : rng() > 0.22
        ? 'rgba(72, 78, 84, 0.26)'
        : 'rgba(84, 102, 74, 0.22)';
    ctx.fillRect(x, y, rw, rh);
    const bv = Math.floor(65 + rng() * 140);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, rw * 0.8, rh * 0.7);
  }

  // 锐利岩石微裂隙
  ctx.strokeStyle = 'rgba(42, 47, 52, 0.42)';
  ctx.lineWidth = 1.4;
  bctx.strokeStyle = '#2c2c2c';
  bctx.lineWidth = 1.8;
  for (let i = 0; i < 36; i++) {
    const x = rng() * w, y = rng() * h, len = 18 + rng() * 48, ang = (rng() - 0.5) * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bctx.stroke();
  }
  return { map: toTex(colC, 2, 2, true), bumpMap: toTex(bmpC, 2, 2, false) };
}

/**
 * 程序化 256×256 中性明亮宣纸水彩笔触叶簇贴图 + 凹凸贴图（边缘无缝平铺）。
 * 保持明亮中性底色，以便与 Engine3D.js 中 SEASON_THEMES 四季色相自然相乘变色。
 */
export function createFoliageLeafPair(seed = 109, repX = 2, repY = 2) {
  if (!canUseCanvas()) return { map: null, bumpMap: null };
  const w = 256, h = 256;
  const colC = makeCanvas(w, h);
  const bmpC = makeCanvas(w, h);
  if (!colC || !bmpC) return { map: null, bumpMap: null };
  const ctx = colC.getContext('2d');
  const bctx = bmpC.getContext('2d');
  if (!ctx || !bctx) return { map: null, bumpMap: null };
  const rng = seededRand(seed);

  // 1. 明亮中性宣纸水彩底色（确保四季 color 乘算通透明亮、不发黑不偏色）
  ctx.fillStyle = '#d8dad1';
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#6c6c6c';
  bctx.fillRect(0, 0, w, h);

  // 辅助：跨边界无缝绘制旋转水彩叶笔触（使用标准 scale + arc，兼容全部 Canvas2D 实现）
  const drawLeafDab = (targetCtx, x, y, rx, ry, angle, fillStyle) => {
    const pad = Math.max(rx, ry) + 2;
    targetCtx.fillStyle = fillStyle;
    for (const ox of [-w, 0, w]) {
      const px = x + ox;
      if (px + pad < 0 || px - pad > w) continue;
      for (const oy of [-h, 0, h]) {
        const py = y + oy;
        if (py + pad < 0 || py - pad > h) continue;
        targetCtx.save();
        targetCtx.translate(px, py);
        targetCtx.rotate(angle);
        targetCtx.scale(rx, ry);
        targetCtx.beginPath();
        targetCtx.arc(0, 0, 1, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
      }
    }
  };

  // 2. 大笔触柔和宣纸水彩晕染（营造树冠内部明暗起伏）
  for (let i = 0; i < 30; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rad = 22 + rng() * 34;
    const isLight = rng() > 0.44;
    const washCol = isLight ? 'rgba(251,250,242,0.30)' : 'rgba(150,154,144,0.25)';
    const bumpCol = isLight ? 'rgba(192,192,192,0.28)' : 'rgba(74,74,74,0.28)';
    for (const ox of [-w, 0, w]) {
      if (x + ox + rad < 0 || x + ox - rad > w) continue;
      for (const oy of [-h, 0, h]) {
        if (y + oy + rad < 0 || y + oy - rad > h) continue;
        const g = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
        g.addColorStop(0, washCol);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

        const bg = bctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
        bg.addColorStop(0, bumpCol);
        bg.addColorStop(1, 'rgba(128,128,128,0)');
        bctx.fillStyle = bg;
        bctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  }

  // 3. 深层暗部叶隙与底层重叠叶簇笔触
  const deepPalette = ['rgba(156,160,150,0.46)', 'rgba(168,171,161,0.44)', 'rgba(180,182,172,0.40)'];
  for (let i = 0; i < 150; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rx = 7 + rng() * 9;
    const ry = 3.5 + rng() * 4.5;
    const ang = rng() * Math.PI;
    drawLeafDab(ctx, x, y, rx, ry, ang, deepPalette[Math.floor(rng() * deepPalette.length)]);
    const bv = Math.floor(72 + rng() * 34);
    drawLeafDab(bctx, x, y, rx * 0.95, ry * 0.95, ang, `rgb(${bv},${bv},${bv})`);
  }

  // 4. 中层手绘簇状叠叶（每簇 3–4 片向心发散水彩叶笔触）
  const midPalette = ['rgba(220,222,214,0.74)', 'rgba(231,232,224,0.76)', 'rgba(240,240,232,0.72)'];
  for (let c = 0; c < 68; c++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const leafCount = 3 + Math.floor(rng() * 2);
    const baseAng = rng() * Math.PI * 2;
    for (let k = 0; k < leafCount; k++) {
      const ang = baseAng + (k / leafCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const dist = 3 + rng() * 8;
      const lx = (cx + Math.cos(ang) * dist + w) % w;
      const ly = (cy + Math.sin(ang) * dist + h) % h;
      const rx = 6.2 + rng() * 6.5;
      const ry = 3.0 + rng() * 3.4;
      drawLeafDab(ctx, lx, ly, rx, ry, ang, midPalette[Math.floor(rng() * midPalette.length)]);
      const bv = Math.floor(150 + rng() * 46);
      drawLeafDab(bctx, lx, ly, rx * 0.92, ry * 0.92, ang, `rgb(${bv},${bv},${bv})`);
    }
  }

  // 5. 表层向阳亮部叶尖与微墨叶缝勾勒（强化远近层次与手绘沙盘笔意）
  const hiPalette = ['rgba(248,248,241,0.82)', 'rgba(254,253,247,0.76)'];
  for (let i = 0; i < 185; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rx = 4.2 + rng() * 5.2;
    const ry = 2.2 + rng() * 2.6;
    const ang = rng() * Math.PI;
    drawLeafDab(ctx, x, y, rx, ry, ang, hiPalette[Math.floor(rng() * hiPalette.length)]);
    const bv = Math.floor(208 + rng() * 42);
    drawLeafDab(bctx, x, y, rx * 0.88, ry * 0.88, ang, `rgb(${bv},${bv},${bv})`);
  }

  // 细微叶隙淡墨短笔触
  ctx.strokeStyle = 'rgba(126,130,120,0.28)';
  ctx.lineWidth = 1.2;
  bctx.strokeStyle = '#3c3c3c';
  bctx.lineWidth = 1.4;
  for (let i = 0; i < 85; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 5 + rng() * 9;
    const ang = rng() * Math.PI * 2;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x2, y2);
    bctx.stroke();
  }

  // 6. 宣纸细微纤维颗粒
  for (let i = 0; i < 340; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(255,253,245,0.18)' : 'rgba(130,134,124,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  return { map: toTex(colC, repX, repY, true), bumpMap: toTex(bmpC, repX, repY, false) };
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
  const hasCanvas = canUseCanvas();
  const emptyPair = { map: null, bumpMap: null };

  const redBrick = hasCanvas ? createBrickPair(['#a84c3a', '#9c4333', '#b55642', '#8e3d2f'], '#cbbba2', 11, 2, 2) : emptyPair;
  const greyBrick = hasCanvas ? createBrickPair(['#7c8287', '#6d7378', '#8b9196', '#62686d'], '#b7b4ac', 19, 2, 2) : emptyPair;
  const redTile = hasCanvas ? createTileRoofPair(['#b64433', '#a63c2c', '#c14f3c'], '#6f2318', 23, 3, 2) : emptyPair;
  const greyTile = hasCanvas ? createTileRoofPair(['#565c62', '#4c5258', '#636a70'], '#32363b', 29, 3, 2) : emptyPair;
  const adobe = hasCanvas ? createPlasterPair('#d8c49e', 'rgba(122,98,64,0.12)', 31, 2, 2) : emptyPair;
  const whiteWall = hasCanvas ? createPlasterPair('#efe8d9', 'rgba(130,115,92,0.1)', 37, 2, 2) : emptyPair;
  const wood = hasCanvas ? createWoodPair('#7d5432', 'rgba(48,30,14,0.22)', 41, 2, 2) : emptyPair;
  const woodLight = hasCanvas ? createWoodPair('#a67848', 'rgba(72,48,24,0.18)', 43, 2, 2) : emptyPair;
  const thatch = hasCanvas ? createThatchPair(47) : emptyPair;
  const soil = hasCanvas ? createPlowedSoilPair(53) : emptyPair;
  const stoneWall = hasCanvas ? createStoneWallPair(59, 3, 1) : emptyPair;
  const grass = hasCanvas ? createGrassPair(61) : emptyPair;
  const dirtRoad = hasCanvas ? createDirtRoadPair(67) : emptyPair;
  const stoneRoad = hasCanvas ? createStoneRoadPair(73) : emptyPair;
  const steel = hasCanvas ? createCorrugatedSteelPair() : emptyPair;
  const waterBump = hasCanvas ? createWaterBump(71) : null;
  const solarMap = hasCanvas ? createSolarTexture() : null;
  const cloudSprite = hasCanvas ? createCloudSprite() : null;
  const particleSprite = hasCanvas ? createParticleSprite() : null;
  const gridOverlayTex = hasCanvas ? createGridOverlayTexture() : null;
  const walnutWood = hasCanvas ? createWalnutWoodPair(79) : emptyPair;
  const geologySkirt = hasCanvas ? createGeologySkirtPair(83) : emptyPair;
  const dryRiverbed = hasCanvas ? createDryRiverbedPair(89) : emptyPair;
  const canalStone = hasCanvas ? createCanalStonePair(97) : emptyPair;
  const limestone = hasCanvas ? createLimestonePair(101) : emptyPair;
  const foliageLeaf = createFoliageLeafPair(109, 2, 2);

  const windUniform = { value: 0 };
  const plowedSoil = new THREE.MeshStandardMaterial({ map: soil.map, bumpMap: soil.bumpMap, bumpScale: 0.22, roughness: 0.94 });

  return {
    windUniform,
    textures: {
      waterBump,
      cloudSprite,
      particleSprite,
      gridOverlayTex,
      foliageLeafMap: foliageLeaf.map,
      foliageLeafBump: foliageLeaf.bumpMap
    },
    grass: new THREE.MeshStandardMaterial({ map: grass.map, bumpMap: grass.bumpMap, bumpScale: 0.14, roughness: 0.92, metalness: 0.0, vertexColors: true }),
    walnutWood: new THREE.MeshStandardMaterial({ map: walnutWood.map, bumpMap: walnutWood.bumpMap, bumpScale: 0.06, roughness: 0.55, metalness: 0.06 }),
    strataTop: new THREE.MeshStandardMaterial({ color: 0x5a422b, bumpMap: geologySkirt.bumpMap, bumpScale: 0.14, roughness: 0.95 }),
    strataClay: new THREE.MeshStandardMaterial({ color: 0x866544, bumpMap: geologySkirt.bumpMap, bumpScale: 0.14, roughness: 0.94 }),
    strataRock: new THREE.MeshStandardMaterial({ color: 0x4e4b47, bumpMap: geologySkirt.bumpMap, bumpScale: 0.18, roughness: 0.92 }),
    geologySkirt: new THREE.MeshStandardMaterial({ map: geologySkirt.map, bumpMap: geologySkirt.bumpMap, bumpScale: 0.18, vertexColors: true, roughness: 0.94, metalness: 0.0 }),
    dryRiverbed: new THREE.MeshStandardMaterial({ map: dryRiverbed.map, bumpMap: dryRiverbed.bumpMap, bumpScale: 0.18, roughness: 0.95, metalness: 0.0 }),
    canalStone: new THREE.MeshStandardMaterial({ map: canalStone.map, bumpMap: canalStone.bumpMap, bumpScale: 0.16, roughness: 0.88, metalness: 0.04 }),
    limestone: new THREE.MeshStandardMaterial({ map: limestone.map, bumpMap: limestone.bumpMap, bumpScale: 0.18, roughness: 0.90, metalness: 0.03 }),
    riverCobble: new THREE.MeshStandardMaterial({ color: 0x918b80, bumpMap: limestone.bumpMap, bumpScale: 0.08, roughness: 0.84, metalness: 0.03 }),
    bambooCulm: new THREE.MeshStandardMaterial({ color: 0x5c8a47, roughness: 0.62, metalness: 0.04 }),
    shrubDark: new THREE.MeshStandardMaterial({ color: 0x466d39, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.11, roughness: 0.90, metalness: 0.0 }),
    distantHill: new THREE.MeshStandardMaterial({ color: 0x9eb3bc, roughness: 1.0, metalness: 0.0, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    wetlandPuddle: new THREE.MeshStandardMaterial({ color: 0x5d8d8a, bumpMap: waterBump, bumpScale: 0.05, roughness: 0.15, metalness: 0.14, transparent: true, opacity: 0.72, depthWrite: false }),
    dryReed: new THREE.MeshStandardMaterial({ color: 0x9e8a5b, roughness: 0.92 }),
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
    dryCanal: new THREE.MeshStandardMaterial({ map: dryRiverbed.map, bumpMap: dryRiverbed.bumpMap, bumpScale: 0.18, roughness: 0.95 }),
    redFlag: new THREE.MeshStandardMaterial({ color: 0xc92c22, roughness: 0.6, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a133, roughness: 0.55, metalness: 0.15 }),
    biogasGreen: new THREE.MeshStandardMaterial({ color: 0x3b7a57, roughness: 0.55, metalness: 0.15 }),
    oxBrown: new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.86 }),
    pigPink: new THREE.MeshStandardMaterial({ color: 0xe3a497, roughness: 0.82 }),
    strawHay: new THREE.MeshStandardMaterial({ color: 0xd4b25f, roughness: 0.94 }),
    burlap: new THREE.MeshStandardMaterial({ color: 0xb99864, roughness: 0.95 }),
    foliageDeep: new THREE.MeshStandardMaterial({ color: 0x3f6936, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.12, roughness: 0.90, metalness: 0.0 }),
    foliageMid: new THREE.MeshStandardMaterial({ color: 0x568243, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.11, roughness: 0.89, metalness: 0.0 }),
    foliageWillow: new THREE.MeshStandardMaterial({ color: 0x739c52, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.10, roughness: 0.87, metalness: 0.0 }),
    foliageBamboo: new THREE.MeshStandardMaterial({ color: 0x4d8242, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.09, roughness: 0.80, metalness: 0.0 }),
    foliagePine: new THREE.MeshStandardMaterial({ color: 0x325a36, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale: 0.13, roughness: 0.90, metalness: 0.0 }),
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
