import * as THREE from 'three';

// 离屏 Canvas 程序化 PBR 贴图工厂（共享 CanvasTexture 缓存 + 统一绘制原语，生成 Albedo + Bump 凹凸贴图）
const EMPTY_PAIR = { map: null, bumpMap: null };
const _texCache = new Map();
let _cachedDoc = null;

export function canUseCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makeCtx(sz) {
  const c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d');
  return ctx ? [c, ctx] : null;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function toTex(c, rx = 1, ry = 1, isColor = true, repeat = true) {
  if (!c) return null;
  const t = new THREE.CanvasTexture(c);
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 4;
  }
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function getCached(key, fallback, factory) {
  if (!canUseCanvas()) return fallback;
  if (_cachedDoc !== document) {
    _cachedDoc = document;
    _texCache.clear();
  }
  let v = _texCache.get(key);
  if (!v) {
    v = factory();
    if (v && v !== fallback) _texCache.set(key, v);
  }
  return v || fallback;
}

function makePair(key, seed, rx, ry, colBg, bmpBg, draw, sz = 256) {
  return getCached(key, EMPTY_PAIR, () => {
    const a = makeCtx(sz), b = makeCtx(sz);
    if (!a || !b) return EMPTY_PAIR;
    const [cc, ctx] = a, [bc, bctx] = b;
    if (colBg) { ctx.fillStyle = colBg; ctx.fillRect(0, 0, sz, sz); }
    if (bmpBg) { bctx.fillStyle = bmpBg; bctx.fillRect(0, 0, sz, sz); }
    draw(ctx, bctx, seededRand(seed), sz);
    return { map: toTex(cc, rx, ry, true), bumpMap: toTex(bc, rx, ry, false) };
  });
}

function makeSingle(key, sz, rx, ry, isColor, repeat, draw, seed = 0) {
  return getCached(key, null, () => {
    const a = makeCtx(sz);
    if (!a) return null;
    draw(a[1], seededRand(seed), sz);
    return toTex(a[0], rx, ry, isColor, repeat);
  });
}

// ========== 公共 Canvas2D 纹理绘制原语 ==========
const gray = (v) => `rgb(${v},${v},${v})`;
const pick = (arr, rng) => arr[(rng() * arr.length) | 0];
const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${a})`;

function fillGrad(ctx, x0, y0, x1, y1, stops, rx, ry, rw, rh) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
  ctx.fillStyle = g;
  ctx.fillRect(rx, ry, rw, rh);
}

function fillRad(ctx, x, y, r0, r1, stops, dx = x - r1, dy = y - r1, dw = r1 * 2, dh = r1 * 2) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
  ctx.fillStyle = g;
  ctx.fillRect(dx, dy, dw, dh);
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function box(ctx, x, y, w, h, rad) {
  if (!rad) ctx.fillRect(x, y, w, h);
  else { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.fill(); }
}

function wrapTile(x, y, pad, s, fn) {
  for (const ox of [-s, 0, s]) {
    const px = x + ox;
    if (px + pad < 0 || px - pad > s) continue;
    for (const oy of [-s, 0, s]) {
      const py = y + oy;
      if (py + pad >= 0 && py - pad <= s) fn(px, py);
    }
  }
}

// 通用颗粒/噪点点阵绘制（支持颜色层与可选凹凸层同步）
function speck(ctx, bctx, rng, s, n, cols, w0, w1, h0, h1, b0, b1, bw = 1, bh = 1) {
  for (let i = 0; i < n; i++) {
    const x = rng() * s, y = rng() * s;
    const w = w0 + (w1 ? rng() * w1 : 0), h = h0 + (h1 ? rng() * h1 : 0);
    ctx.fillStyle = pick(cols, rng);
    ctx.fillRect(x, y, w, h);
    if (bctx) {
      bctx.fillStyle = gray((b0 + rng() * b1) | 0);
      bctx.fillRect(x, y, w * bw, h * bh);
    }
  }
}

function drawLines(ctx, bctx, rng, s, n, col, lw, bcol, blw, l0, l1, aSpan, aOff) {
  ctx.strokeStyle = col; ctx.lineWidth = lw;
  bctx.strokeStyle = bcol; bctx.lineWidth = blw;
  for (let i = 0; i < n; i++) {
    const x = rng() * s, y = rng() * s, len = l0 + rng() * l1, ang = (rng() - aOff) * aSpan;
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    line(ctx, x, y, x2, y2);
    line(bctx, x, y, x2, y2);
  }
}

// 统一砖缝/块石砌筑绘制（覆盖红砖、青砖、毛石墙、青石路、驳岸石）
function masonry(ctx, bctx, rng, s, rows, pal, pad, rad, b0, b1, mode, wCols, wFrac) {
  const rh = s / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const drawBlock = (x, bw) => {
      const pw = bw - pad * 2, ph = rh - pad * 2;
      ctx.fillStyle = pick(pal, rng);
      box(ctx, x + pad, y + pad, pw, ph, rad);
      if (wCols) {
        ctx.fillStyle = rng() > 0.5 ? wCols[0] : wCols[1];
        ctx.fillRect(x + pad + 1, y + pad + 1, wFrac < 0 ? (pw - 2) * rng() : pw - 2, wFrac < 0 ? ph - 2 : ph * wFrac);
      }
      bctx.fillStyle = gray((b0 + rng() * b1) | 0);
      box(ctx, x + pad, y + pad, pw, ph, rad);
    };
    if (mode > 0) {
      const cols = mode === 2 ? (r % 2 ? 2 : 3) : mode;
      const bw = s / cols, off = mode === 2 ? (r % 2 ? 18 : 0) : (r % 2) * (bw / 2);
      for (let c = -1; c <= cols; c++) drawBlock(c * bw + off, bw);
    } else {
      const minW = mode === -1 ? 28 : 36, spanW = mode === -1 ? 34 : 36;
      for (let x = -(rng() * 20); x < s; ) {
        const bw = minW + rng() * spanW;
        drawBlock(x, bw);
        x += bw;
      }
    }
  }
}

const brickPair = (pal, mortar, seed) =>
  makePair(`br${seed}`, seed, 2, 2, mortar, '#383838', (c, b, r, s) =>
    masonry(c, b, r, s, 8, pal, 2, 0, 175, 55, 4, [rgba(255, 245, 230, 0.08), rgba(30, 20, 10, 0.1)], -1)
  );

const tilePair = (pal, dark, seed) =>
  makePair(`tl${seed}`, seed, 3, 2, dark, '#2a2a2a', (c, b, r, s) => {
    const tw = s / 10, th = s / 8, bs = [0, '#303030', 0.5, '#e8e8e8', 1, '#303030'];
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 10; i++) {
        const x = i * tw, y = j * th, col = pick(pal, r);
        fillGrad(c, x, y, x + tw, y, [0, dark, 0.35, col, 0.7, col, 1, dark], x, y, tw, th - 2);
        fillGrad(b, x, y, x + tw, y, bs, x, y, tw, th - 3);
      }
    }
  });

const plasterPair = (base, streak, seed) =>
  makePair(`pl${seed}`, seed, 2, 2, base, '#808080', (c, b, r, s) => {
    fillGrad(c, 0, s * 0.65, 0, s, [0, rgba(90, 72, 48, 0), 1, rgba(90, 72, 48, 0.28)], 0, s * 0.65, s, s * 0.35);
    speck(c, b, r, s, 650, [streak, rgba(255, 250, 240, 0.08)], 2, 10, 1, 5, 100, 65, 0.5, 1);
  });

const woodPair = (base, grain, seed) =>
  makePair(`wd${seed}`, seed, 2, 2, base, '#909090', (c, b, r, s) => {
    for (let y = 0; y < s; y += 3) {
      c.fillStyle = r() > 0.5 ? grain : rgba(255, 235, 205, 0.06);
      c.fillRect(0, y, s, 1 + r() * 2);
      b.fillStyle = gray((110 + r() * 60) | 0);
      b.fillRect(0, y, s, 2);
    }
    for (let p = 0; p < 6; p++) {
      const py = ((p / 6) * s) | 0;
      c.fillStyle = rgba(35, 22, 12, 0.45); c.fillRect(0, py, s, 2);
      b.fillStyle = '#202020'; b.fillRect(0, py, s, 3);
    }
  });

/**
 * 程序化 256×256 中性明亮宣纸水彩笔触叶簇贴图 + 凹凸贴图（边缘无缝平铺）。
 * 保持明亮中性底色，以便与 Engine3D.js 中 SEASON_THEMES 四季色相自然相乘变色。
 */
export function createFoliageLeafPair(seed = 109, repX = 2, repY = 2) {
  return makePair(`fl_${seed}_${repX}_${repY}`, seed, repX, repY, '#d8dad1', '#6c6c6c', (ctx, bctx, rng, s) => {
    const dab = (c, x, y, rx, ry, ang, fill) => {
      c.fillStyle = fill;
      wrapTile(x, y, Math.max(rx, ry) + 2, s, (px, py) => {
        c.save();
        c.translate(px, py);
        c.rotate(ang);
        c.scale(rx, ry);
        c.beginPath();
        c.arc(0, 0, 1, 0, Math.PI * 2);
        c.fill();
        c.restore();
      });
    };

    for (let i = 0; i < 30; i++) {
      const x = rng() * s, y = rng() * s, rad = 22 + rng() * 34, hi = rng() > 0.44;
      const wc = hi ? rgba(251, 250, 242, 0.3) : rgba(150, 154, 144, 0.25);
      const bc = hi ? rgba(192, 192, 192, 0.28) : rgba(74, 74, 74, 0.28);
      wrapTile(x, y, rad, s, (px, py) => {
        fillRad(ctx, px, py, 2, rad, [0, wc, 1, rgba(0, 0, 0, 0)]);
        fillRad(bctx, px, py, 2, rad, [0, bc, 1, rgba(128, 128, 128, 0)]);
      });
    }

    const paintLayer = (n, rx0, rx1, ry0, ry1, pal, b0, b1, bSc) => {
      for (let i = 0; i < n; i++) {
        const x = rng() * s, y = rng() * s, rx = rx0 + rng() * rx1, ry = ry0 + rng() * ry1, ang = rng() * Math.PI;
        dab(ctx, x, y, rx, ry, ang, pick(pal, rng));
        dab(bctx, x, y, rx * bSc, ry * bSc, ang, gray((b0 + rng() * b1) | 0));
      }
    };
    paintLayer(150, 7, 9, 3.5, 4.5, [rgba(156, 160, 150, 0.46), rgba(168, 171, 161, 0.44), rgba(180, 182, 172, 0.4)], 72, 34, 0.95);

    const midPal = [rgba(220, 222, 214, 0.74), rgba(231, 232, 224, 0.76), rgba(240, 240, 232, 0.72)];
    for (let c = 0; c < 68; c++) {
      const cx = rng() * s, cy = rng() * s, cnt = 3 + ((rng() * 2) | 0), base = rng() * Math.PI * 2;
      for (let k = 0; k < cnt; k++) {
        const ang = base + (k / cnt) * Math.PI * 2 + (rng() - 0.5) * 0.45, dist = 3 + rng() * 8;
        const lx = (cx + Math.cos(ang) * dist + s) % s, ly = (cy + Math.sin(ang) * dist + s) % s;
        const rx = 6.2 + rng() * 6.5, ry = 3 + rng() * 3.4;
        dab(ctx, lx, ly, rx, ry, ang, pick(midPal, rng));
        dab(bctx, lx, ly, rx * 0.92, ry * 0.92, ang, gray((150 + rng() * 46) | 0));
      }
    }

    paintLayer(185, 4.2, 5.2, 2.2, 2.6, [rgba(248, 248, 241, 0.82), rgba(254, 253, 247, 0.76)], 208, 42, 0.88);
    drawLines(ctx, bctx, rng, s, 85, rgba(126, 130, 120, 0.28), 1.2, '#3c3c3c', 1.4, 5, 9, Math.PI * 2, 0);
    speck(ctx, null, rng, s, 340, [rgba(255, 253, 245, 0.18), rgba(130, 134, 124, 0.14)], 2, 0, 2, 0);
  });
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

const std = (o) => new THREE.MeshStandardMaterial(o);

export function createMaterialLibrary() {
  const redBrick = brickPair(['#a84c3a', '#9c4333', '#b55642', '#8e3d2f'], '#cbbba2', 11);
  const greyBrick = brickPair(['#7c8287', '#6d7378', '#8b9196', '#62686d'], '#b7b4ac', 19);
  const redTile = tilePair(['#b64433', '#a63c2c', '#c14f3c'], '#6f2318', 23);
  const greyTile = tilePair(['#565c62', '#4c5258', '#636a70'], '#32363b', 29);
  const adobe = plasterPair('#d8c49e', rgba(122, 98, 64, 0.12), 31);
  const whiteWall = plasterPair('#efe8d9', rgba(130, 115, 92, 0.1), 37);
  const wood = woodPair('#7d5432', rgba(48, 30, 14, 0.22), 41);
  const woodLight = woodPair('#a67848', rgba(72, 48, 24, 0.18), 43);

  const thatch = makePair('th', 47, 3, 2, '#b48d46', '#707070', (c, b, r, s) => {
    const pal = ['#c5a15a', '#b68f48', '#d2b26e', '#9e7a3c'];
    c.lineWidth = 1.4; b.lineWidth = 1.5;
    for (let i = 0; i < 1400; i++) {
      const x = r() * s, y = r() * s, len = 14 + r() * 28;
      c.strokeStyle = pick(pal, r); line(c, x, y, x + (r() - 0.5) * 4, y + len);
      b.strokeStyle = gray((90 + r() * 140) | 0); line(b, x, y, x, y + len);
    }
  });

  const soil = makePair('so', 53, 2, 2, null, null, (c, b, r, s) => {
    const fw = s / 12, cs = [0, '#4d331d', 0.45, '#735032', 0.65, '#664528', 1, '#442c18'], bs = [0, '#222', 0.5, '#f0f0f0', 1, '#222'];
    for (let i = 0; i < 12; i++) {
      const y = i * fw;
      fillGrad(c, 0, y, 0, y + fw, cs, 0, y, s, fw + 1);
      fillGrad(b, 0, y, 0, y + fw, bs, 0, y, s, fw + 1);
    }
    speck(c, null, r, s, 900, [rgba(30, 18, 8, 0.25), rgba(180, 145, 105, 0.18)], 2.5, 0, 2.5, 0);
  });

  const stoneWall = makePair('sw', 59, 3, 1, '#4e483f', '#202020', (c, b, r, s) =>
    masonry(c, b, r, s, 6, ['#948b7c', '#827a6c', '#a39a8a', '#756e61', '#8b8475'], 2, 5, 150, 85, -1)
  );

  const grass = makePair('gr', 61, 38, 29, '#758f4e', '#808080', (c, b, r, s) => {
    const pal = [rgba(92, 120, 56, 0.22), rgba(148, 158, 86, 0.18), rgba(136, 118, 74, 0.12)];
    for (let i = 0; i < 420; i++) {
      const x = r() * s, y = r() * s, rad = 14 + r() * 44, col = pick(pal, r);
      wrapTile(x, y, rad, s, (px, py) => fillRad(c, px, py, 2, rad, [0, col, 1, rgba(0, 0, 0, 0)]));
    }
    speck(c, b, r, s, 2600, [rgba(65, 92, 38, 0.34), rgba(170, 185, 105, 0.26)], 2, 0, 5, 0, 95, 90, 1, 0.8);
  }, 512);

  const dirtRoad = makePair('dr', 67, 1, 8, null, '#909090', (c, b, r, s) => {
    fillGrad(c, 0, 0, s, 0, [0, '#96875c', 0.18, '#c7ae80', 0.32, '#aa9064', 0.5, '#ceb688', 0.68, '#aa9064', 0.82, '#c7ae80', 1, '#96875c'], 0, 0, s, s);
    b.fillStyle = '#555'; b.fillRect(s * 0.27, 0, s * 0.1, s); b.fillRect(s * 0.63, 0, s * 0.1, s);
    speck(c, null, r, s, 700, [rgba(90, 70, 42, 0.22), rgba(240, 224, 190, 0.2)], 3, 0, 2, 0);
  });

  const stoneRoad = makePair('sr', 73, 1, 1, '#4e5558', '#242424', (c, b, r, s) => {
    masonry(c, b, r, s, 4, ['#7d8890', '#707b84', '#89939a', '#69757e', '#828b90', '#768088'], 3, 4, 172, 58, 2, [rgba(225, 236, 245, 0.09), rgba(28, 36, 42, 0.11)], 0.45);
    speck(c, null, r, s, 420, [rgba(84, 112, 72, 0.22), rgba(235, 242, 248, 0.12), rgba(32, 38, 44, 0.16)], 2, 0, 2, 0);
  });

  const steel = makePair('st', 0, 2, 2, null, null, (c, b, _r, s) => {
    const stops = [0, '#9ba3ab', 0.5, '#d5dde4', 1, '#8c959e'];
    for (let y = 0; y < s; y += 8) {
      fillGrad(c, 0, y, 0, y + 8, stops, 0, y, s, 8);
      b.fillStyle = '#d0d0d0'; b.fillRect(0, y + 2, s, 4);
      b.fillStyle = '#404040'; b.fillRect(0, y, s, 2);
    }
  });

  const walnutWood = makePair('wn', 79, 12, 1, '#3e2718', '#848484', (c, b, r, s) => {
    const pal = [rgba(28, 15, 7, 0.36), rgba(84, 52, 30, 0.28), rgba(116, 74, 42, 0.16)];
    b.lineWidth = 1.2;
    for (let y = 0; y < s; y += 2) {
      const wv = Math.sin(y * 0.09) * 14 + Math.cos(y * 0.21) * 6;
      c.strokeStyle = pick(pal, r); c.lineWidth = 1.4 + r() * 1.4;
      c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(s * 0.33, y + wv * 0.35, s * 0.66, y - wv * 0.35, s, y); c.stroke();
      b.strokeStyle = gray((110 + r() * 44) | 0); line(b, 0, y, s, y);
    }
    speck(c, null, r, s, 420, [rgba(20, 10, 4, 0.24)], 6, 18, 1, 0);
  });

  const geologySkirt = makePair('gs', 83, 1, 1, '#d6d2cb', '#808080', (c, b, r, s) => {
    for (let y = 0; y < s; y += 4) {
      const sh = (188 + r() * 48) | 0;
      c.fillStyle = rgba(sh, sh - 3, sh - 8, 0.34); c.fillRect(0, y, s, 2 + r() * 3);
      b.fillStyle = gray((72 + r() * 112) | 0); b.fillRect(0, y, s, 2 + r() * 2);
    }
    speck(c, b, r, s, 950, [rgba(60, 54, 48, 0.22), rgba(255, 250, 242, 0.18)], 2, 8, 1.5, 3.5, 55, 140, 0.7, 1);
  });

  const dryRiverbed = makePair('rb', 89, 1, 1, '#8e7c63', '#9e9e9e', (c, b, r, s) => {
    for (let i = 0; i < 90; i++) {
      const x = r() * s, y = r() * s, rad = 12 + r() * 30;
      fillRad(c, x, y, 2, rad, [0, r() > 0.5 ? rgba(168, 150, 120, 0.26) : rgba(104, 88, 66, 0.24), 1, rgba(0, 0, 0, 0)]);
    }
    const pts = Array.from({ length: 7 }, (_, j) =>
      Array.from({ length: 7 }, (_, i) => [
        (i / 6) * s + (i > 0 && i < 6 ? (r() - 0.5) * 20 : 0),
        (j / 6) * s + (j > 0 && j < 6 ? (r() - 0.5) * 20 : 0)
      ])
    );
    c.strokeStyle = rgba(66, 52, 36, 0.62); c.lineWidth = 2;
    b.strokeStyle = '#242424'; b.lineWidth = 2.6;
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 6; i++) {
        const p0 = pts[j][i];
        for (const p1 of [pts[j][i + 1], pts[j + 1][i]]) { line(c, p0[0], p0[1], p1[0], p1[1]); line(b, p0[0], p0[1], p1[0], p1[1]); }
      }
    }
    speck(c, b, r, s, 620, ['#a89b87', '#756857', '#b9ad97', '#675e52'], 1.5, 3.5, 1.2, 2.8, 135, 95);
  });

  const canalStone = makePair('cs', 97, 1, 1, '#474f4c', '#222', (c, b, r, s) => {
    masonry(c, b, r, s, 5, ['#767c78', '#6b7370', '#818782', '#646c69', '#7b827d'], 2, 0, 155, 75, -2, [rgba(220, 230, 226, 0.08), rgba(24, 32, 30, 0.12)], 0.45);
    speck(c, null, r, s, 360, [rgba(66, 98, 56, 0.34), rgba(35, 42, 40, 0.22)], 2, 6, 2, 4);
  });

  const limestone = makePair('ls', 101, 2, 2, '#7b8286', '#848484', (c, b, r, s) => {
    speck(c, b, r, s, 240, [rgba(150, 158, 162, 0.24), rgba(72, 78, 84, 0.26), rgba(84, 102, 74, 0.22)], 10, 34, 5, 16, 65, 140, 0.8, 0.7);
    drawLines(c, b, r, s, 36, rgba(42, 47, 52, 0.42), 1.4, '#2c2c2c', 1.8, 18, 48, 1.4, 0.5);
  });

  const waterBump = makeSingle('wb', 256, 4, 1, false, true, (c, r, s) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 180; i++) {
      const x = r() * s, y = r() * s, rx = 10 + r() * 24, ry = 3 + r() * 6;
      c.save(); c.translate(x, y); c.scale(1, ry / rx);
      fillRad(c, 0, 0, 1, rx, [0, r() > 0.5 ? rgba(230, 230, 230, 0.45) : rgba(40, 40, 40, 0.45), 1, rgba(128, 128, 128, 0)]);
      c.restore();
    }
  }, 71);

  const solarMap = makeSingle('sol', 256, 1, 1, true, true, (c, _r, s) => {
    c.fillStyle = '#183459'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#6da0d6'; c.lineWidth = 2;
    for (let x = 0; x <= s; x += 32) line(c, x, 0, x, s);
    for (let y = 0; y <= s; y += 64) line(c, 0, y, s, y);
  });

  const cloudSprite = makeSingle('cld', 256, 1, 1, true, false, (c, _r, s) =>
    fillRad(c, 128, 128, 12, 124, [0, rgba(248, 244, 235, 0.88), 0.45, rgba(242, 236, 225, 0.58), 1, rgba(242, 236, 225, 0)], 0, 0, s, s)
  );

  const particleSprite = makeSingle('prt', 64, 1, 1, true, false, (c, _r, s) =>
    fillRad(c, 32, 32, 2, 31, [0, rgba(255, 255, 255, 1), 0.42, rgba(255, 255, 255, 0.55), 0.75, rgba(255, 255, 255, 0.16), 1, rgba(255, 255, 255, 0)], 0, 0, s, s)
  );

  const gridOverlayTex = makeSingle('grd', 64, 36, 26, true, true, (c, _r, s) => {
    c.clearRect(0, 0, s, s);
    c.fillStyle = rgba(248, 232, 184, 0.07); c.fillRect(2, 2, s - 4, s - 4);
    c.strokeStyle = rgba(246, 218, 138, 0.86); c.lineWidth = 2; c.strokeRect(1, 1, s - 2, s - 2);
    c.fillStyle = rgba(255, 240, 190, 0.95);
    for (const cx of [0, s - 5]) for (const cy of [0, s - 2]) c.fillRect(cx, cy, 5, 2);
    for (const cx of [0, s - 2]) for (const cy of [0, s - 5]) c.fillRect(cx, cy, 2, 5);
  });

  const foliageLeaf = createFoliageLeafPair(109, 2, 2);
  const windUniform = { value: 0 };
  const DS = THREE.DoubleSide;
  const lib = {
    windUniform,
    textures: {
      waterBump,
      cloudSprite,
      particleSprite,
      gridOverlayTex,
      foliageLeafMap: foliageLeaf.map,
      foliageLeafBump: foliageLeaf.bumpMap
    },
    solar: std({ map: solarMap, roughness: 0.22, metalness: 0.65 }),
    gridOverlay: new THREE.MeshBasicMaterial({ map: gridOverlayTex, transparent: true, opacity: 0.42, depthWrite: false, side: DS }),
    lightShaft: new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.11, depthWrite: false, side: DS, blending: THREE.AdditiveBlending }),
    villagerShirts: [0x3c5f82, 0x557348, 0x8c4a3c, 0x4d5d6e].map((color) => std({ color, roughness: 0.85 })),
    cloudSprite: new THREE.SpriteMaterial({ map: cloudSprite, transparent: true, opacity: 0.82, depthWrite: false }),
    readySprite: new THREE.SpriteMaterial({ map: particleSprite, color: 0xffe073, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
  };

  for (const [k, p, bumpScale, roughness, metalness, vc] of [
    ['grass', grass, 0.14, 0.92, 0, 1], ['walnutWood', walnutWood, 0.06, 0.55, 0.06],
    ['geologySkirt', geologySkirt, 0.18, 0.94, 0, 1], ['dryRiverbed', dryRiverbed, 0.18, 0.95, 0],
    ['canalStone', canalStone, 0.16, 0.88, 0.04], ['limestone', limestone, 0.18, 0.9, 0.03],
    ['dirtRoad', dirtRoad, 0.12, 0.95, 0], ['stoneRoad', stoneRoad, 0.14, 0.86, 0.04],
    ['redBrick', redBrick, 0.08, 0.86], ['greyBrick', greyBrick, 0.08, 0.85],
    ['redTile', redTile, 0.12, 0.72], ['greyTile', greyTile, 0.12, 0.74],
    ['adobe', adobe, 0.07, 0.94], ['whiteWall', whiteWall, 0.05, 0.9],
    ['wood', wood, 0.07, 0.85], ['woodLight', woodLight, 0.06, 0.82],
    ['thatch', thatch, 0.14, 0.96], ['plowedSoil', soil, 0.22, 0.94],
    ['stoneWall', stoneWall, 0.18, 0.9], ['steel', steel, 0.08, 0.36, 0.72],
    ['dryCanal', dryRiverbed, 0.18, 0.95]
  ]) {
    const o = { map: p.map, bumpMap: p.bumpMap, bumpScale, roughness };
    if (metalness !== undefined) o.metalness = metalness;
    if (vc) o.vertexColors = true;
    lib[k] = std(o);
  }
  lib.soilNormal = lib.plowedSoil;

  for (const [k, color, roughness, p, bumpScale, metalness] of [
    ['strataTop', 0x5a422b, 0.95, geologySkirt, 0.14], ['strataClay', 0x866544, 0.94, geologySkirt, 0.14],
    ['strataRock', 0x4e4b47, 0.92, geologySkirt, 0.18], ['riverCobble', 0x918b80, 0.84, limestone, 0.08, 0.03],
    ['soilDry', 0xa07e52, 0.97, soil, 0.22], ['soilWet', 0x46301f, 0.74, soil, 0.24]
  ]) lib[k] = std({ color, roughness, bumpMap: p.bumpMap, bumpScale, ...(metalness !== undefined ? { metalness } : null) });

  for (const [k, color, bumpScale, roughness] of [
    ['shrubDark', 0x466d39, 0.11, 0.9], ['foliageDeep', 0x3f6936, 0.12, 0.9], ['foliageMid', 0x568243, 0.11, 0.89],
    ['foliageWillow', 0x739c52, 0.1, 0.87], ['foliageBamboo', 0x4d8242, 0.09, 0.8], ['foliagePine', 0x325a36, 0.13, 0.9]
  ]) lib[k] = std({ color, map: foliageLeaf.map, bumpMap: foliageLeaf.bumpMap, bumpScale, roughness, metalness: 0 });

  for (const [k, color, bumpScale, roughness, metalness, opacity, dw] of [
    ['wetlandPuddle', 0x5d8d8a, 0.05, 0.15, 0.14, 0.72, 1],
    ['water', 0x2d7b98, 0.14, 0.14, 0.18, 0.84],
    ['paddyWater', 0x457d72, 0.08, 0.18, 0.12, 0.76]
  ]) lib[k] = std({ color, bumpMap: waterBump, bumpScale, roughness, metalness, transparent: true, opacity, ...(dw ? { depthWrite: false } : null) });

  for (const [k, color, emissive, emissiveIntensity, roughness, opacity] of [
    ['ghostValid', 0x38b86a, 0x165c32, 0.22, 0.52, 0.56], ['ghostInvalid', 0xd93829, 0x6b140d, 0.24, 0.52, 0.56],
    ['lanternGlow', 0xd93829, 0xff5a1f, 0.7, 0.48], ['windowWarm', 0xffe4b0, 0xffc970, 0.55, 0.35],
    ['bulbGlow', 0xfff3cc, 0xffc870, 1.4, 0.2], ['skyPane', 0xdcf0ff, 0xfff1cf, 0.85, 0.2],
    ['consoleGlow', 0x35d6b4, 0x1fc7a0, 0.9, 0.25]
  ]) lib[k] = std({ color, emissive, emissiveIntensity, roughness, ...(opacity ? { transparent: true, opacity, depthWrite: false } : null) });

  for (const [k, color, roughness, metalness, opacity, ds, dw] of [
    ['bambooCulm', 0x5c8a47, 0.62, 0.04], ['distantHill', 0x9eb3bc, 1, 0, 0.55, 1, 1], ['dryReed', 0x9e8a5b, 0.92],
    ['glass', 0x99ccd9, 0.14, 0.25, 0.68], ['darkMetal', 0x3b4248, 0.45, 0.7], ['redFlag', 0xc92c22, 0.6, , , 1],
    ['gold', 0xd9a133, 0.55, 0.15], ['biogasGreen', 0x3b7a57, 0.55, 0.15], ['oxBrown', 0x7c4a26, 0.86],
    ['pigPink', 0xe3a497, 0.82], ['strawHay', 0xd4b25f, 0.94], ['burlap', 0xb99864, 0.95],
    ['reedMat', 0x5c7f43, 0.88], ['duckWhite', 0xf4efe3, 0.82], ['duckBeak', 0xe38b2c, 0.65],
    ['blossom', 0xf3b8c8, 0.85], ['snowCap', 0xf4f7fb, 0.92], ['lampEnamel', 0x2f6b4f, 0.32, 0.25, , 1],
    ['villagerSkin', 0xefc9a5, 0.85], ['villagerHat', 0xd9b664, 0.9]
  ]) {
    const o = { color, roughness };
    if (metalness !== undefined) o.metalness = metalness;
    if (opacity) { o.transparent = true; o.opacity = opacity; }
    if (ds) o.side = DS;
    if (dw) o.depthWrite = false;
    lib[k] = std(o);
  }

  for (const [k, color, roughness] of [
    ['cropWheat', 0x6b9a3d, 0.85], ['cropRice', 0x43873b, 0.84], ['cropSoy', 0x59944a, 0.86],
    ['cropHybrid', 0x2f7539, 0.82], ['cropRipe', 0xdca432, 0.8]
  ]) lib[k] = applyCropWind(std({ color, roughness }), windUniform);

  return lib;
}
