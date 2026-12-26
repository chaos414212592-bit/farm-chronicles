import * as THREE from 'three';
import {
  resolveVillagerAppearance,
  getRosterById,
  getRosterByName
} from '../data/villagerRoster.js';

const DEFAULT_APPEARANCE = {
  skin: 'warm',
  hairStyle: 'short_crop',
  hairColor: 'ink_black',
  hat: 'straw_brim',
  outfitStyle: 'mao_jacket',
  outfitColor: 'indigo_blue',
  pantsColor: 'deep_navy',
  accessory: 'none',
  tool: 'hoe',
  bodyScale: { h: 1.0, w: 1.0 },
  expression: 'smile'
};

const SKIN_HEX = {
  fair: '#f6d2ae',
  warm: '#e9ba8e',
  tan: '#d59a69',
  bronze: '#b97b4c'
};

const SKIN_SHADOW_HEX = {
  fair: '#d9a47c',
  warm: '#c78c5f',
  tan: '#ad7044',
  bronze: '#8f552d'
};

const HAIR_HEX = {
  ink_black: '#1f1c20',
  charcoal: '#3c393e',
  warm_brown: '#5b3d2b',
  silver_grey: '#b8bec4'
};

const OUTFIT_HEX = {
  indigo_blue: '#2d4e75',
  army_green: '#52653d',
  terracotta_red: '#c64c3c',
  slate_grey: '#6a747d',
  ochre_cotton: '#c4944a',
  cream_shirt: '#f0e8d6',
  forest_green: '#386747',
  plum_floral: '#8e4363',
  navy_blue: '#253650',
  mustard_cloth: '#c08e33'
};

const PANTS_HEX = {
  deep_navy: '#1e2c40',
  charcoal: '#34383e',
  khaki: '#9e8863',
  olive: '#465438',
  indigo: '#2b4464'
};

let cachedPalette = null;
let cachedGeos = null;
const faceMatCache = new Map();
const clothMatCache = new Map();
const pantsMatCache = new Map();
const hatTexCache = new Map();

function canUseCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makeCanvas(w, h) {
  if (!canUseCanvas()) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function createSharedTex(canvas, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = opts.wrapS ?? THREE.ClampToEdgeWrapping;
  tex.wrapT = opts.wrapT ?? THREE.ClampToEdgeWrapping;
  if (opts.repeatX || opts.repeatY) {
    tex.repeat.set(opts.repeatX || 1, opts.repeatY || 1);
  }
  tex.anisotropy = 4;
  tex.userData.sharedVillagerTex = true;
  tex.needsUpdate = true;
  return tex;
}

function createSharedMat(color, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.map ? 0xffffff : color,
    map: opts.map || null,
    roughness: opts.roughness ?? 0.84,
    metalness: opts.metalness ?? 0.03,
    ...(opts.side ? { side: opts.side } : {})
  });
  mat.userData.sharedVillagerMat = true;
  return mat;
}

function tagSharedGeo(geo) {
  geo.userData.sharedVillagerGeo = true;
  geo.userData.shared = true;
  return geo;
}

function seededRand(seedStr) {
  let s = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    s ^= seedStr.charCodeAt(i);
    s = Math.imul(s, 16777619);
  }
  s = s >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function shadeHex(hex, factor) {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)},${clamp(g * factor)},${clamp(b * factor)})`;
}

// ========== Procedural Hand-Painted Textures (Cached, Node-safe) ==========

/**
 * Generates a 256x256 hand-painted storybook face texture mapped onto the sculpted
 * LatheGeometry head (where u = 0.5 faces +Z, v = 1 is crown, v = 0 is chin).
 * Horizontal coordinates are aspect-corrected (~0.56x) for equirectangular projection.
 */
function getFaceMaterial(skin, expression, gender, ageGroup, hasMustache, hairColor) {
  const browTone = hairColor === 'silver_grey' ? 'silver_grey' : hairColor === 'warm_brown' ? 'warm_brown' : 'ink_black';
  const key = `${skin}|${expression}|${gender}|${ageGroup}|${hasMustache ? 1 : 0}|${browTone}`;
  if (faceMatCache.has(key)) return faceMatCache.get(key);

  const skinHex = SKIN_HEX[skin] || SKIN_HEX.warm;
  const shadowHex = SKIN_SHADOW_HEX[skin] || SKIN_SHADOW_HEX.warm;
  const canvas = makeCanvas(256, 256);

  if (!canvas) {
    const fallback = createSharedMat(skinHex, { roughness: 0.72 });
    faceMatCache.set(key, fallback);
    return fallback;
  }

  const ctx = canvas.getContext('2d');
  const W = 256;
  const H = 256;
  const cx = 128; // u = 0.5 -> dead center +Z

  // 1. Warm skin base with soft forehead-to-chin & ambient shading gradient
  const baseGrad = ctx.createLinearGradient(0, 24, 0, H - 12);
  baseGrad.addColorStop(0.0, shadeHex(skinHex, 1.03));
  baseGrad.addColorStop(0.45, skinHex);
  baseGrad.addColorStop(0.78, shadeHex(skinHex, 0.96));
  baseGrad.addColorStop(1.0, shadowHex);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle soft forehead glow & cheek warmth
  const faceGlow = ctx.createRadialGradient(cx, 126, 4, cx, 134, 48);
  faceGlow.addColorStop(0, 'rgba(255, 245, 232, 0.16)');
  faceGlow.addColorStop(1, 'rgba(255, 245, 232, 0)');
  ctx.fillStyle = faceGlow;
  ctx.fillRect(cx - 56, 76, 112, 118);

  // 2. Soft airbrushed rosy cheeks (aspect-corrected ellipse)
  const isFemale = gender === 'f';
  const isYouth = ageGroup === 'youth';
  const isElder = ageGroup === 'elder';
  const blushAlpha = isYouth ? 0.34 : isFemale ? 0.30 : 0.20;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * 23.5, 152);
    ctx.scale(0.62, 1.0);
    const rg = ctx.createRadialGradient(0, 0, 1, 0, 0, 14.5);
    rg.addColorStop(0, `rgba(232, 108, 96, ${blushAlpha})`);
    rg.addColorStop(0.55, `rgba(232, 118, 104, ${blushAlpha * 0.45})`);
    rg.addColorStop(1, 'rgba(232, 118, 104, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Expressive stylized eyes (v ≈ 0.484 -> y ≈ 132, u = 0.5 ± 0.060 -> x = 128 ± 15.5)
  const eyeY = 131;
  const eyeDX = 15.2;
  const eyeScaleY = isYouth ? 1.08 : isFemale ? 1.04 : 0.96;

  for (const side of [-1, 1]) {
    const ex = cx + side * eyeDX;
    ctx.save();
    ctx.translate(ex, eyeY);

    if (expression === 'cheerful' && (isYouth || isFemale)) {
      // Joyful upturned curved storybook eyes + tiny warm cheek sparkle
      ctx.strokeStyle = '#241814';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5.8, 2.2);
      ctx.quadraticCurveTo(0, -6.5 * eyeScaleY, 5.8, 2.2);
      ctx.stroke();

      // Delicate upper lash accent
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(side * 4.8, 0.8);
      ctx.lineTo(side * 6.8, -1.2);
      ctx.stroke();

      // Soft lower lid smile hint
      ctx.strokeStyle = 'rgba(130, 74, 54, 0.30)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4.2, 5.0);
      ctx.quadraticCurveTo(0, 2.5, 4.2, 5.0);
      ctx.stroke();
    } else {
      const rx = 5.4;
      const ry = 9.4 * eyeScaleY;

      // Subtle soft sclera highlight rim
      ctx.fillStyle = 'rgba(255, 251, 245, 0.88)';
      ctx.beginPath();
      ctx.ellipse(0, 0.5, rx + 0.8, ry + 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep warm espresso-ink iris
      const irisGrad = ctx.createLinearGradient(0, -ry, 0, ry);
      irisGrad.addColorStop(0, '#18100d');
      irisGrad.addColorStop(0.62, '#2d1c15');
      irisGrad.addColorStop(1, '#543525');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0.4, rx * 0.90, ry * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm lower iris bounce crescent
      ctx.fillStyle = 'rgba(138, 92, 58, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, ry * 0.44, rx * 0.52, ry * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp upper lash arch
      ctx.strokeStyle = '#1b1310';
      ctx.lineWidth = isFemale ? 2.6 : 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rx - 0.6, -1.2);
      ctx.quadraticCurveTo(0, -ry - 2.2, rx + 0.6, -1.0);
      ctx.stroke();

      // Delicate outer eyelash flick for female characters
      if (isFemale) {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(side * (rx + 0.2), -2.2);
        ctx.lineTo(side * (rx + 2.4), -4.2);
        ctx.stroke();
      }

      // Soft upper eyelid crease
      ctx.strokeStyle = 'rgba(132, 80, 56, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.8, -ry - 3.6);
      ctx.quadraticCurveTo(0, -ry - 5.8, rx * 0.8, -ry - 3.2);
      ctx.stroke();

      // Dual specular catchlights (primary upper-left + secondary lower-right)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-1.7, -3.2 * eyeScaleY, 1.85, 2.75, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 252, 245, 0.85)';
      ctx.beginPath();
      ctx.ellipse(1.6, 3.0 * eyeScaleY, 0.95, 1.35, 0, 0, Math.PI * 2);
      ctx.fill();

      // Determined slight upper brow-lid shade
      if (expression === 'determined') {
        ctx.fillStyle = skinHex;
        ctx.beginPath();
        ctx.moveTo(-rx - 1.5, -ry - 2.5);
        ctx.lineTo(rx + 1.5, -ry - 2.5);
        ctx.lineTo(rx + 1.5, side > 0 ? -ry * 0.65 : -ry * 0.28);
        ctx.lineTo(-rx - 1.5, side > 0 ? -ry * 0.28 : -ry * 0.65);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Subtle warm elder laugh lines at outer eye corners
    if (isElder) {
      ctx.strokeStyle = 'rgba(116, 68, 44, 0.38)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side * 6.8, 0.5);
      ctx.lineTo(side * 10.2, -1.2);
      ctx.moveTo(side * 6.8, 3.5);
      ctx.lineTo(side * 10.4, 4.4);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 4. Soft tapered eyebrows matching hairColor & expression
  const browColor = browTone === 'silver_grey' ? '#8c9298' : browTone === 'warm_brown' ? '#4f3424' : '#261d1a';
  const browY = 110;
  for (const side of [-1, 1]) {
    const bx = cx + side * eyeDX;
    ctx.save();
    ctx.translate(bx, browY);
    ctx.strokeStyle = browColor;
    ctx.lineWidth = isFemale ? 2.1 : 2.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (expression === 'determined') {
      ctx.moveTo(-side * 5.6, 2.2);
      ctx.quadraticCurveTo(0, -1.4, side * 5.6, -2.0);
    } else if (expression === 'gentle') {
      ctx.moveTo(-side * 5.4, -1.2);
      ctx.quadraticCurveTo(0, -4.2, side * 5.6, 1.4);
    } else if (expression === 'cheerful') {
      ctx.moveTo(-side * 5.2, 0.6);
      ctx.quadraticCurveTo(0, -4.8, side * 5.6, 0.4);
    } else {
      ctx.moveTo(-side * 5.4, 0.2);
      ctx.quadraticCurveTo(0, -3.2, side * 5.6, 0.8);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5. Delicate nose shadow hint + tiny warm specular tip
  ctx.fillStyle = 'rgba(145, 86, 56, 0.26)';
  ctx.beginPath();
  ctx.ellipse(cx, 151.5, 3.2, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 245, 232, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx - 0.6, 148.5, 1.8, 2.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle elder smile folds around mouth
  if (isElder) {
    ctx.strokeStyle = 'rgba(125, 76, 52, 0.26)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * 8.5, 156);
      ctx.quadraticCurveTo(cx + side * 12.2, 166, cx + side * 9.8, 177);
      ctx.stroke();
    }
  }

  // 6. Warm expressive painted mouth
  const mouthY = 171;
  const mouthStroke = isFemale ? '#b3534a' : '#8e483e';
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = mouthStroke;
  if (expression === 'cheerful') {
    // Happy open warm smile
    ctx.fillStyle = '#c45b52';
    ctx.beginPath();
    ctx.moveTo(cx - 7.8, mouthY - 2.2);
    ctx.quadraticCurveTo(cx, mouthY - 0.5, cx + 7.8, mouthY - 2.2);
    ctx.quadraticCurveTo(cx, mouthY + 9.2, cx - 7.8, mouthY - 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff9f2';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 0.6, 5.2, 1.8, 0, 0, Math.PI);
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 8.0, mouthY - 2.4);
    ctx.quadraticCurveTo(cx, mouthY + 8.8, cx + 8.0, mouthY - 2.4);
    ctx.stroke();
  } else if (expression === 'determined') {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 6.8, mouthY + 1.0);
    ctx.quadraticCurveTo(cx, mouthY - 0.6, cx + 6.8, mouthY + 0.4);
    ctx.stroke();
    // Subtle lower lip shadow
    ctx.strokeStyle = 'rgba(130, 72, 52, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, mouthY + 4.4);
    ctx.quadraticCurveTo(cx, mouthY + 5.6, cx + 3.6, mouthY + 4.4);
    ctx.stroke();
  } else if (expression === 'gentle') {
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(cx - 5.6, mouthY - 0.4);
    ctx.quadraticCurveTo(cx, mouthY + 5.2, cx + 5.6, mouthY - 0.4);
    ctx.stroke();
    if (isFemale) {
      ctx.fillStyle = 'rgba(218, 108, 100, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + 3.8, 3.8, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 'smile'
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(cx - 7.0, mouthY - 1.2);
    ctx.quadraticCurveTo(cx, mouthY + 6.4, cx + 7.0, mouthY - 1.2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(180, 86, 76, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 4.8, 3.8, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 7. Painted soft storybook mustache if accessory === 'mustache'
  if (hasMustache) {
    ctx.save();
    ctx.fillStyle = browColor;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, 159.5);
      ctx.quadraticCurveTo(cx + side * 6.5, 157.5, cx + side * 12.2, 164.2);
      ctx.quadraticCurveTo(cx + side * 6.0, 166.0, cx, 163.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  const tex = createSharedTex(canvas);
  const mat = createSharedMat(skinHex, { map: tex, roughness: 0.72, metalness: 0.02 });
  faceMatCache.set(key, mat);
  return mat;
}

/**
 * Generates a 128x128 woven cloth & garment detail CanvasTexture mapped onto the
 * sculpted LatheGeometry torso (where u = 0.5 faces +Z, v = 1 is collar, v = 0 is hem).
 */
function getClothMaterial(outfitStyle, outfitColor, pantsColor = 'deep_navy') {
  const effectiveKey = outfitStyle === 'work_overalls'
    ? `${outfitStyle}|${outfitColor}|${pantsColor}`
    : `${outfitStyle}|${outfitColor}`;
  if (clothMatCache.has(effectiveKey)) return clothMatCache.get(effectiveKey);

  const baseHex = OUTFIT_HEX[outfitColor] || OUTFIT_HEX.indigo_blue;
  const canvas = makeCanvas(128, 128);
  if (!canvas) {
    const fallback = createSharedMat(baseHex, { roughness: 0.87 });
    clothMatCache.set(effectiveKey, fallback);
    return fallback;
  }

  const ctx = canvas.getContext('2d');
  const W = 128;
  const H = 128;
  const cx = 64; // u = 0.5 -> front center chest
  const rng = seededRand(effectiveKey);

  // Base cloth color
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, W, H);

  // Fine woven cotton twill / linen grain
  ctx.fillStyle = 'rgba(255, 250, 240, 0.06)';
  for (let y = 0; y < H; y += 3) {
    ctx.fillRect(0, y, W, 1);
  }
  ctx.fillStyle = 'rgba(18, 14, 10, 0.06)';
  for (let x = 0; x < W; x += 4) {
    ctx.fillRect(x, 0, 1, H);
  }
  for (let i = 0; i < 140; i++) {
    const x = rng() * W;
    const y = rng() * H;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.055)' : 'rgba(20,16,12,0.065)';
    ctx.fillRect(x, y, 2 + rng() * 5, 1.5);
  }

  // Subtle top-to-hem garment shading (lighter sunlit shoulders, subtle AO depth at waist & hem)
  const shadeGrad = ctx.createLinearGradient(0, 0, 0, H);
  shadeGrad.addColorStop(0.0, 'rgba(255, 250, 240, 0.14)');
  shadeGrad.addColorStop(0.35, 'rgba(255, 250, 240, 0.02)');
  shadeGrad.addColorStop(0.74, 'rgba(15, 12, 10, 0.12)');
  shadeGrad.addColorStop(1.0, 'rgba(15, 12, 10, 0.24)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, W, H);

  // Style-specific painted details aligned cleanly to u = 0.5 (cx = 64)
  if (outfitStyle === 'floral_blouse') {
    // 1960s Chinese calico floral print (碎花布) across the cloth
    const flowerPalette = ['#fff6e3', '#f9c5b8', '#f6d86e', '#ffe4dc'];
    for (let i = 0; i < 42; i++) {
      const fx = 4 + rng() * (W - 8);
      const fy = 10 + rng() * (H - 18);
      const col = flowerPalette[Math.floor(rng() * flowerPalette.length)];
      // Tiny sage leaf pair
      ctx.fillStyle = 'rgba(136, 178, 114, 0.72)';
      ctx.beginPath();
      ctx.ellipse(fx - 3.2, fy + 1.8, 2.2, 1.2, -0.5, 0, Math.PI * 2);
      ctx.ellipse(fx + 3.2, fy - 1.5, 2.2, 1.2, 0.6, 0, Math.PI * 2);
      ctx.fill();
      // 5-petal micro blossom
      ctx.fillStyle = col;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(a) * 2.1, fy + Math.sin(a) * 2.1, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#e89b3c';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    // Classic diagonal side-buttoned piping (斜襟)
    ctx.strokeStyle = 'rgba(248, 240, 224, 0.88)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.quadraticCurveTo(cx + 10, 24, cx + 13, 38);
    ctx.lineTo(cx + 13, H - 6);
    ctx.stroke();
    // Delicate frog-button loops (盘扣)
    ctx.fillStyle = '#f5d276';
    for (const by of [38, 58, 78, 98]) {
      ctx.fillRect(cx + 9, by - 1, 8, 2.2);
      ctx.beginPath();
      ctx.arc(cx + 13, by, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfitStyle === 'mao_jacket') {
    // Classic 1960s Zhongshan / worker jacket: center placket + 4 stitched flap pockets
    ctx.fillStyle = 'rgba(15, 14, 16, 0.22)';
    ctx.fillRect(cx - 2.6, 8, 5.2, H - 10);
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 2.5, 8, 5.0, H - 10);
    // Buttons along placket
    for (const by of [28, 48, 68, 88, 108]) {
      ctx.fillStyle = 'rgba(20, 18, 18, 0.78)';
      ctx.beginPath();
      ctx.arc(cx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 250, 240, 0.35)';
      ctx.beginPath();
      ctx.arc(cx - 0.6, by - 0.6, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    // 4 stitched patch pockets with flaps (2 chest + 2 hip)
    for (const sx of [-1, 1]) {
      // Upper chest pocket
      const px = cx + sx * 12 - 5;
      ctx.fillStyle = 'rgba(15, 14, 16, 0.16)';
      ctx.fillRect(px, 38, 10, 14);
      ctx.fillStyle = 'rgba(255, 250, 240, 0.08)';
      ctx.fillRect(px, 38, 10, 4.5);
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.22)';
      ctx.strokeRect(px, 38, 10, 14);
      // Lower hip pocket
      ctx.fillStyle = 'rgba(15, 14, 16, 0.16)';
      ctx.fillRect(px - 0.5, 76, 11, 16);
      ctx.strokeRect(px - 0.5, 76, 11, 16);
    }
  } else if (outfitStyle === 'work_overalls') {
    // Crisp shirt upper + woven denim/canvas overalls bib & brass studs
    const denimHex = PANTS_HEX[pantsColor] || PANTS_HEX.deep_navy;
    ctx.fillStyle = '#efe8d7';
    ctx.fillRect(0, 0, W, H);
    // Fine cotton shirt weave
    ctx.fillStyle = 'rgba(120, 105, 85, 0.07)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);

    // Lower overall pants rise
    ctx.fillStyle = denimHex;
    ctx.fillRect(0, 74, W, H - 74);
    // Front overall bib centered at cx = 64
    ctx.fillRect(cx - 16, 30, 32, 52);
    // Denim twill grain on bib & lower
    ctx.fillStyle = 'rgba(255, 250, 240, 0.07)';
    for (let y = 30; y < H; y += 4) ctx.fillRect(cx - 16, y, 32, 1);
    // Warm ochre topstitching
    ctx.strokeStyle = 'rgba(222, 178, 98, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2.5, 2]);
    ctx.strokeRect(cx - 14.5, 32, 29, 44);
    ctx.strokeRect(cx - 8, 42, 16, 16);
    ctx.setLineDash([]);
    // Brass overall studs
    ctx.fillStyle = '#d9b252';
    for (const sx of [-11, 11]) {
      ctx.beginPath();
      ctx.arc(cx + sx, 34, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfitStyle === 'cotton_vest') {
    // Soft quilted / vertical ribbed cotton vest weave
    ctx.fillStyle = 'rgba(20, 16, 12, 0.11)';
    for (let x = 0; x < W; x += 6) {
      ctx.fillRect(x, 0, 1.5, H);
    }
    ctx.fillStyle = 'rgba(255, 250, 240, 0.07)';
    for (let x = 2; x < W; x += 6) {
      ctx.fillRect(x, 0, 1.2, H);
    }
    // Center buttoned placket
    ctx.fillStyle = 'rgba(18, 15, 14, 0.20)';
    ctx.fillRect(cx - 2.4, 16, 4.8, H - 18);
    for (const by of [36, 56, 76, 96]) {
      ctx.fillStyle = '#e8dfd0';
      ctx.beginPath();
      ctx.arc(cx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfitStyle === 'tech_shirt') {
    // Crisp woven button-down technician shirt + neat pocket + red pen top
    ctx.fillStyle = 'rgba(255, 252, 245, 0.25)';
    ctx.fillRect(cx - 2.4, 8, 4.8, H - 10);
    ctx.strokeStyle = 'rgba(60, 56, 50, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 2.4, 8, 4.8, H - 10);
    for (const by of [28, 48, 68, 88]) {
      ctx.fillStyle = '#3a3532';
      ctx.beginPath();
      ctx.arc(cx, by, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // Left chest pocket (u > 0.5 -> cx + 10)
    ctx.fillStyle = 'rgba(255, 252, 246, 0.22)';
    ctx.fillRect(cx + 7, 38, 11, 14);
    ctx.strokeStyle = 'rgba(70, 64, 58, 0.34)';
    ctx.strokeRect(cx + 7, 38, 11, 14);
    // Tiny red pen clip tucked into pocket
    ctx.fillStyle = '#c8342b';
    ctx.fillRect(cx + 14.5, 32, 2.2, 10);
  } else if (outfitStyle === 'apron_tunic') {
    // Slub linen weave + soft waist gather folds
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, H - 6);
    ctx.lineTo(W, H - 6);
    ctx.stroke();
  }

  // Soft hem stitching line near bottom
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.18)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);
  ctx.beginPath();
  ctx.moveTo(0, H - 5);
  ctx.lineTo(W, H - 5);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = createSharedTex(canvas, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const mat = createSharedMat(baseHex, { map: tex, roughness: 0.86 });
  clothMatCache.set(effectiveKey, mat);
  return mat;
}

/**
 * Generates a 128x128 woven trouser fabric CanvasTexture (cached by pantsColor).
 */
function getPantsMaterial(pantsColor) {
  if (pantsMatCache.has(pantsColor)) return pantsMatCache.get(pantsColor);
  const baseHex = PANTS_HEX[pantsColor] || PANTS_HEX.deep_navy;
  const canvas = makeCanvas(128, 128);
  if (!canvas) {
    const fallback = createSharedMat(baseHex, { roughness: 0.89 });
    pantsMatCache.set(pantsColor, fallback);
    return fallback;
  }

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle diagonal cotton denim twill
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.055)';
  ctx.lineWidth = 1;
  for (let i = -128; i < 256; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(12, 12, 16, 0.14)');
  grad.addColorStop(0.45, 'rgba(255, 252, 245, 0.05)');
  grad.addColorStop(1, 'rgba(12, 12, 16, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = createSharedTex(canvas, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const mat = createSharedMat(baseHex, { map: tex, roughness: 0.88 });
  pantsMatCache.set(pantsColor, mat);
  return mat;
}

/**
 * Generates 128x128 procedural woven straw / bamboo / calico-kerchief hat textures.
 */
function getHatTexture(kind) {
  if (hatTexCache.has(kind)) return hatTexCache.get(kind);
  const canvas = makeCanvas(128, 128);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  const W = 128;
  const H = 128;

  if (kind === 'bamboo_conical') {
    // Radial bamboo splints (u = angle) & concentric woven rings (v = rim->apex)
    ctx.fillStyle = '#c8a255';
    ctx.fillRect(0, 0, W, H);
    // Concentric woven bamboo bands
    for (let y = 0; y < H; y += 6) {
      ctx.fillStyle = (y / 6) % 2 === 0 ? 'rgba(255, 242, 200, 0.18)' : 'rgba(92, 62, 24, 0.14)';
      ctx.fillRect(0, y, W, 3);
    }
    // Fine radial bamboo spokes
    for (let x = 0; x < W; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(84, 56, 20, 0.26)' : 'rgba(255, 244, 210, 0.14)';
      ctx.fillRect(x, 0, 1.5, H);
    }
    // Darker woven bamboo outer rim binding (v near 0 -> bottom of canvas)
    ctx.fillStyle = '#7c5626';
    ctx.fillRect(0, H - 10, W, 10);
    ctx.fillStyle = '#9b7034';
    ctx.fillRect(0, 0, W, 8);
  } else if (kind === 'straw_brim') {
    // Braided sunlit wheat-straw rings
    ctx.fillStyle = '#dfb96d';
    ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 5) {
      ctx.fillStyle = (y / 5) % 2 === 0 ? 'rgba(255, 246, 212, 0.22)' : 'rgba(128, 92, 34, 0.16)';
      ctx.fillRect(0, y, W, 2.5);
      // Chevron braid ticks
      ctx.fillStyle = 'rgba(105, 72, 26, 0.18)';
      const offset = ((y / 5) % 2) * 4;
      for (let x = offset; x < W; x += 8) {
        ctx.fillRect(x, y, 2, 2.5);
      }
    }
    // Subtle sun-faded crown & rim edge
    ctx.fillStyle = 'rgba(110, 74, 26, 0.24)';
    ctx.fillRect(0, H - 6, W, 6);
  } else if (kind === 'red_kerchief') {
    ctx.fillStyle = '#d63e34';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255, 245, 232, 0.08)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
    // Tiny cream floral border print
    const rng = seededRand('red_kerchief_print');
    for (let i = 0; i < 34; i++) {
      const fx = rng() * W;
      const fy = rng() * H;
      ctx.fillStyle = 'rgba(255, 244, 224, 0.72)';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(246, 206, 98, 0.78)';
      ctx.beginPath();
      ctx.arc(fx + 2.4, fy + 1.6, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = createSharedTex(canvas, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
  hatTexCache.set(kind, tex);
  return tex;
}

/**
 * Module-level cached shared material palette for all 3D sculpted villagers.
 * Zero per-character material allocations; protected from disposeGroup().
 */
export function getCharacterPalette() {
  if (cachedPalette) return cachedPalette;

  const bambooTex = getHatTexture('bamboo_conical');
  const strawTex = getHatTexture('straw_brim');
  const kerchiefTex = getHatTexture('red_kerchief');

  cachedPalette = {
    skin: {
      fair: createSharedMat(SKIN_HEX.fair, { roughness: 0.72 }),
      warm: createSharedMat(SKIN_HEX.warm, { roughness: 0.74 }),
      tan: createSharedMat(SKIN_HEX.tan, { roughness: 0.76 }),
      bronze: createSharedMat(SKIN_HEX.bronze, { roughness: 0.78 })
    },
    hair: {
      ink_black: createSharedMat(HAIR_HEX.ink_black, { roughness: 0.70 }),
      charcoal: createSharedMat(HAIR_HEX.charcoal, { roughness: 0.72 }),
      warm_brown: createSharedMat(HAIR_HEX.warm_brown, { roughness: 0.70 }),
      silver_grey: createSharedMat(HAIR_HEX.silver_grey, { roughness: 0.68 })
    },
    outfit: {
      indigo_blue: createSharedMat(OUTFIT_HEX.indigo_blue, { roughness: 0.86 }),
      army_green: createSharedMat(OUTFIT_HEX.army_green, { roughness: 0.86 }),
      terracotta_red: createSharedMat(OUTFIT_HEX.terracotta_red, { roughness: 0.85 }),
      slate_grey: createSharedMat(OUTFIT_HEX.slate_grey, { roughness: 0.86 }),
      ochre_cotton: createSharedMat(OUTFIT_HEX.ochre_cotton, { roughness: 0.88 }),
      cream_shirt: createSharedMat(OUTFIT_HEX.cream_shirt, { roughness: 0.82 }),
      forest_green: createSharedMat(OUTFIT_HEX.forest_green, { roughness: 0.86 }),
      plum_floral: createSharedMat(OUTFIT_HEX.plum_floral, { roughness: 0.85 }),
      navy_blue: createSharedMat(OUTFIT_HEX.navy_blue, { roughness: 0.86 }),
      mustard_cloth: createSharedMat(OUTFIT_HEX.mustard_cloth, { roughness: 0.86 })
    },
    pants: {
      deep_navy: getPantsMaterial('deep_navy'),
      charcoal: getPantsMaterial('charcoal'),
      khaki: getPantsMaterial('khaki'),
      olive: getPantsMaterial('olive'),
      indigo: getPantsMaterial('indigo')
    },
    shoe: createSharedMat(0x272326, { roughness: 0.86 }),
    shoeSole: createSharedMat(0xe0d8c6, { roughness: 0.90 }),
    redRibbon: createSharedMat(0xd9382d, { roughness: 0.74 }),
    redKerchief: createSharedMat(0xd63e34, { map: kerchiefTex, roughness: 0.82, side: THREE.DoubleSide }),
    whiteCloth: createSharedMat(0xf3eee3, { roughness: 0.84 }),
    apronCloth: createSharedMat(0xe8e2d0, { roughness: 0.88, side: THREE.DoubleSide }),
    strawHat: createSharedMat(0xdfb96d, { map: strawTex, roughness: 0.82, side: THREE.DoubleSide }),
    bambooHat: createSharedMat(0xc8a255, { map: bambooTex, roughness: 0.82, side: THREE.DoubleSide }),
    hatBand: createSharedMat(0x463022, { roughness: 0.86 }),
    hatBandRed: createSharedMat(0xb8352a, { roughness: 0.82 }),
    liberationCap: createSharedMat(0x50633a, { roughness: 0.84 }),
    blueWorkerCap: createSharedMat(0x2c4a70, { roughness: 0.84 }),
    capVisor: createSharedMat(0x1f2f44, { roughness: 0.78 }),
    satchelCanvas: createSharedMat(0x7e7c55, { roughness: 0.88 }),
    satchelStrap: createSharedMat(0x636143, { roughness: 0.88 }),
    belt: createSharedMat(0x3f2f22, { roughness: 0.80 }),
    buckle: createSharedMat(0xcfa852, { roughness: 0.38, metalness: 0.52 }),
    button: createSharedMat(0x2c2725, { roughness: 0.62 }),
    glassesRim: createSharedMat(0x24201f, { roughness: 0.32, metalness: 0.58 }),
    toolWood: createSharedMat(0x8e633a, { roughness: 0.80 }),
    toolIron: createSharedMat(0x4d545c, { roughness: 0.38, metalness: 0.52 }),
    bambooBasket: createSharedMat(0xc2a25e, { map: bambooTex, roughness: 0.84, side: THREE.DoubleSide }),
    basketRim: createSharedMat(0x8d6e36, { roughness: 0.84 }),
    ledgerRed: createSharedMat(0xbc342c, { roughness: 0.74 }),
    ledgerPage: createSharedMat(0xf5efe0, { roughness: 0.88 }),
    waterCyan: createSharedMat(0x5abbd0, { roughness: 0.18, metalness: 0.12 }),
    woodPin: createSharedMat(0x6e4625, { roughness: 0.68 })
  };

  return cachedPalette;
}

// ========== Organic Procedural Geometry Builders (Cached Shared Geometries) ==========

/**
 * Creates a smooth tapered tube along a 3D curve with rounded closed caps.
 * Eliminates blocky boxes and bead-chain braids for hair, ribbons, towels, and straps.
 */
function createTaperedTubeGeo(curve, tubularSegs, rFn, radialSegs = 8) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringCount = tubularSegs + 1;
  const cols = radialSegs + 1;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    // Smoothly pinch tips into soft rounded ends
    const endCap = i === 0 || i === tubularSegs ? 0.002 : 1.0;
    const r = Math.max(0.001, rFn(t) * endCap);

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vx = P.x + r * (ca * N.x + sa * B.x);
      const vy = P.y + r * (ca * N.y + sa * B.y);
      const vz = P.z + r * (ca * N.z + sa * B.z);
      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, t);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Builds an ovalized LatheGeometry rotated by Math.PI so u = 0.5 faces +Z
 * and the UV seam is cleanly hidden along the back (-Z).
 */
function createOvalLatheGeo(profilePts, radialSegs = 20, scaleZ = 1.0, phiStart = 0, phiLength = Math.PI * 2) {
  const pts = profilePts.map(([r, y]) => new THREE.Vector2(Math.max(0.0015, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegs, phiStart, phiLength);
  geo.rotateY(Math.PI);
  if (scaleZ !== 1.0) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, pos.getZ(i) * scaleZ);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return tagSharedGeo(geo);
}

/**
 * Sculpted storybook head (~0.41m tall, ~0.39m wide) with soft tapered chin & warm cheeks.
 * Profile spaced uniformly in polar angle θ so CanvasTexture v maps predictably.
 */
function createSculptedHeadGeo() {
  const steps = 20;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = 0.02 + t * (Math.PI - 0.04);
    const y = 0.235 - 0.205 * Math.cos(theta);
    const chinTaper = Math.exp(-Math.pow((theta - 0.36) / 0.30, 2));
    const cheekFull = Math.sin(2 * theta - 0.65);
    const r = 0.194 * Math.sin(theta) * (1 + 0.048 * cheekFull - 0.075 * chinTaper);
    pts.push([r, y]);
  }
  return createOvalLatheGeo(pts, 24, 0.94);
}

/**
 * Smooth sculpted hair cap hugging the head contour cleanly.
 */
function createHairCapGeo(coverage = 0.56, offset = 0.015) {
  const steps = 12;
  const pts = [];
  const startTheta = Math.PI * (1 - coverage);
  const endTheta = Math.PI - 0.02;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = startTheta + t * (endTheta - startTheta);
    const y = 0.238 - (0.205 + offset) * Math.cos(theta);
    const r = (0.194 + offset) * Math.sin(theta) * (1 + 0.03 * Math.sin(theta));
    pts.push([r, y]);
  }
  return createOvalLatheGeo(pts, 20, 0.96);
}

/**
 * Enveloping chin-length bob hair shell open cleanly across the face (+Z).
 */
function createBobShellGeo() {
  const pts = [
    [0.168, 0.070],
    [0.198, 0.115],
    [0.214, 0.185],
    [0.216, 0.265],
    [0.202, 0.345],
    [0.162, 0.408],
    [0.088, 0.445]
  ];
  // LatheGeometry starts at phi=0 (+Z); after rotateY(PI), phi=0 is -Z,
  // so phiStart = -0.68*PI..+0.68*PI leaves front face (+Z) cleanly framed!
  const phiLength = Math.PI * 1.38;
  const phiStart = -phiLength * 0.5;
  return createOvalLatheGeo(pts, 18, 0.98, phiStart, phiLength);
}

/**
 * Sculpted male & female tailored jacket/tunic torsos with rounded shoulders,
 * contoured waist, and softly flared coat hem (衣摆) overlapping the hips.
 * Evenly spaced in Y so garment textures align cleanly from collar (v=1) to hem (v=0).
 */
function createTorsoGeo(isFemale) {
  const profile = isFemale
    ? [
      [0.010, -0.055],
      [0.214, -0.045], // graceful flared tunic hem
      [0.198, 0.020],
      [0.172, 0.095],  // gently nipped waist
      [0.168, 0.165],
      [0.182, 0.245],
      [0.196, 0.325],  // soft chest
      [0.192, 0.395],  // soft rounded shoulder slope
      [0.155, 0.445],
      [0.092, 0.482],  // neck collar base
      [0.010, 0.488]
    ]
    : [
      [0.010, -0.052],
      [0.208, -0.042], // sturdy straighter coat hem
      [0.196, 0.025],
      [0.188, 0.105],  // contoured waist
      [0.194, 0.185],
      [0.206, 0.270],
      [0.214, 0.350],  // broader chest & shoulders
      [0.208, 0.415],
      [0.165, 0.455],
      [0.098, 0.486],
      [0.010, 0.492]
    ];
  return createOvalLatheGeo(profile, 20, 0.78);
}

/**
 * Sleeveless sculpted cotton vest shell layered smoothly over shirt torso.
 */
function createVestGeo(isFemale) {
  const pad = 0.011;
  const profile = isFemale
    ? [
      [0.192 + pad, 0.015],
      [0.176 + pad, 0.095],
      [0.170 + pad, 0.175],
      [0.186 + pad, 0.270],
      [0.194 + pad, 0.355],
      [0.176 + pad, 0.425],
      [0.115 + pad, 0.468]
    ]
    : [
      [0.200 + pad, 0.015],
      [0.192 + pad, 0.105],
      [0.198 + pad, 0.195],
      [0.210 + pad, 0.290],
      [0.214 + pad, 0.370],
      [0.192 + pad, 0.435],
      [0.120 + pad, 0.472]
    ];
  return createOvalLatheGeo(profile, 18, 0.79);
}

/**
 * Sculpted rounded cloth shoe (千层底布鞋) upper + curved cotton sole — ZERO boxy bricks!
 */
function createShoeUpperGeo() {
  const pts = [
    [0.002, 0.0],
    [0.056, 0.004],
    [0.058, 0.024],
    [0.050, 0.048],
    [0.036, 0.062],
    [0.002, 0.066]
  ];
  const geo = createOvalLatheGeo(pts, 14, 1.62);
  // Shift slightly forward so heel stays under ankle and toe extends softly forward (+Z)
  geo.translate(0, 0, 0.026);
  return geo;
}

function createShoeSoleGeo() {
  const pts = [
    [0.002, 0.0],
    [0.060, 0.002],
    [0.062, 0.012],
    [0.058, 0.022],
    [0.002, 0.024]
  ];
  const geo = createOvalLatheGeo(pts, 14, 1.66);
  geo.translate(0, 0, 0.028);
  return geo;
}

/**
 * Curved rounded cap visor (crescent peak, NOT a flat box).
 */
function createCurvedVisorGeo() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.155, 0);
  shape.quadraticCurveTo(-0.145, 0.11, 0, 0.148);
  shape.quadraticCurveTo(0.145, 0.11, 0.155, 0);
  shape.quadraticCurveTo(0, 0.035, -0.155, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 10
  });
  geo.rotateX(Math.PI * 0.5);
  // Add gentle arched downward curve across X
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, pos.getY(i) - x * x * 1.15 - z * 0.12);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Crisp sculpted 5-point red star for the iconic 1960s liberation cap.
 */
function createFivePointStarGeo(outerR = 0.028, innerR = 0.012) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = Math.PI * 0.5 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false });
  geo.translate(0, 0, -0.004);
  return tagSharedGeo(geo);
}

/**
 * Module-level cached shared geometries for all sculpted body parts, hair, hats, accessories, and tools.
 */
function getCharacterGeometries() {
  if (cachedGeos) return cachedGeos;

  // Curved organic braid paths
  const makeTwinBraidGeo = (side) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.175, 0.205, -0.055),
      new THREE.Vector3(side * 0.212, 0.125, -0.068),
      new THREE.Vector3(side * 0.222, 0.032, -0.045),
      new THREE.Vector3(side * 0.205, -0.055, -0.012)
    ]);
    return createTaperedTubeGeo(
      curve,
      12,
      (t) => (0.044 * (1 - 0.42 * t)) * (1 + 0.12 * Math.sin(t * Math.PI * 7)),
      8
    );
  };

  const singleBraidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.185, -0.182),
    new THREE.Vector3(0.015, 0.095, -0.218),
    new THREE.Vector3(-0.012, -0.005, -0.226),
    new THREE.Vector3(0.006, -0.105, -0.215)
  ]);

  // Sweeping curved forehead bangs (ZERO BoxGeometry bangs!)
  const archBangsCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.148, 0.292, 0.102),
    new THREE.Vector3(-0.075, 0.345, 0.168),
    new THREE.Vector3(0, 0.352, 0.184),
    new THREE.Vector3(0.075, 0.345, 0.168),
    new THREE.Vector3(0.148, 0.292, 0.102)
  ]);

  const sideSweepCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.135, 0.312, 0.118),
    new THREE.Vector3(-0.032, 0.354, 0.176),
    new THREE.Vector3(0.088, 0.336, 0.162),
    new THREE.Vector3(0.162, 0.278, 0.088)
  ]);

  // Draped shoulder towel (搭肩毛巾) continuous organic cloth curve
  const towelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.115, 0.195, 0.172),
    new THREE.Vector3(-0.128, 0.345, 0.155),
    new THREE.Vector3(-0.118, 0.478, 0.038),
    new THREE.Vector3(0, 0.502, -0.118),
    new THREE.Vector3(0.118, 0.478, 0.038),
    new THREE.Vector3(0.128, 0.345, 0.155),
    new THREE.Vector3(0.115, 0.195, 0.172)
  ]);

  // Contoured diagonal satchel strap looping naturally around torso
  const satchelStrapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.135, 0.455, 0.068),
    new THREE.Vector3(-0.015, 0.315, 0.172),
    new THREE.Vector3(0.148, 0.155, 0.125),
    new THREE.Vector3(0.215, 0.095, 0.005),
    new THREE.Vector3(0.142, 0.175, -0.128),
    new THREE.Vector3(-0.015, 0.335, -0.168),
    new THREE.Vector3(-0.135, 0.455, -0.045)
  ], true);

  // Curved overall suspender straps
  const makeOverallStrap = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.092, 0.315, 0.158),
      new THREE.Vector3(side * 0.112, 0.425, 0.108),
      new THREE.Vector3(side * 0.115, 0.468, -0.008),
      new THREE.Vector3(side * 0.105, 0.405, -0.125),
      new THREE.Vector3(side * 0.088, 0.245, -0.158)
    ]);
    return createTaperedTubeGeo(c, 10, () => 0.020, 6);
  };

  // Sculpted horseshoe elder hair band
  const elderBandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.195, 0.225, 0.055),
    new THREE.Vector3(-0.188, 0.215, -0.082),
    new THREE.Vector3(0, 0.210, -0.186),
    new THREE.Vector3(0.188, 0.215, -0.082),
    new THREE.Vector3(0.195, 0.225, 0.055)
  ]);

  // Towel-wrap tucked side knot loops
  const makeKnotLoop = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, 0.365, 0.155),
      new THREE.Vector3(side * 0.165, 0.425, 0.132),
      new THREE.Vector3(side * 0.135, 0.358, 0.145)
    ]);
    return createTaperedTubeGeo(c, 8, (t) => 0.024 + 0.016 * Math.sin(t * Math.PI), 6);
  };

  // Sculpted winged ribbon bow loop
  const bowLoopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.044, 0.016, 0.012),
    new THREE.Vector3(-0.046, -0.016, 0.008),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.044, 0.016, 0.012),
    new THREE.Vector3(0.046, -0.016, 0.008),
    new THREE.Vector3(0, 0, 0)
  ]);

  // Sculpted bamboo conical hat (斗笠) — graceful curved flare, NOT a rigid cone!
  const bambooConicalGeo = createOvalLatheGeo([
    [0.455, 0.000],
    [0.375, 0.036],
    [0.275, 0.085],
    [0.175, 0.142],
    [0.085, 0.194],
    [0.024, 0.222],
    [0.002, 0.228]
  ], 22, 1.0);

  // Softly undulating wide-brim farmer straw hat (草帽)
  const strawBrimGeo = createOvalLatheGeo([
    [0.405, 0.014],
    [0.360, 0.004],
    [0.285, 0.012],
    [0.220, 0.032],
    [0.212, 0.085],
    [0.192, 0.142],
    [0.135, 0.178],
    [0.055, 0.195],
    [0.002, 0.198]
  ], 24, 0.98);
  // Add gentle organic brim wave
  {
    const pos = strawBrimGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.22) {
        const brimT = (r - 0.22) / 0.19;
        const ang = Math.atan2(z, x);
        pos.setY(i, pos.getY(i) + Math.cos(ang * 2) * 0.018 * brimT);
      }
    }
    pos.needsUpdate = true;
    strawBrimGeo.computeVertexNormals();
  }

  // Soft liberation cap crown (解放帽)
  const libCapCrownGeo = createOvalLatheGeo([
    [0.216, 0.000],
    [0.220, 0.055],
    [0.212, 0.112],
    [0.172, 0.142],
    [0.092, 0.152],
    [0.002, 0.155]
  ], 20, 0.97);

  // Soft blue worker cap dome (蓝布工帽)
  const workerCapCrownGeo = createOvalLatheGeo([
    [0.218, 0.000],
    [0.226, 0.048],
    [0.214, 0.106],
    [0.162, 0.152],
    [0.082, 0.174],
    [0.002, 0.180]
  ], 20, 0.97);

  // Draped calico headscarf dome (红花头巾)
  const kerchiefShellGeo = createOvalLatheGeo([
    [0.178, 0.065],
    [0.216, 0.145],
    [0.225, 0.235],
    [0.215, 0.325],
    [0.178, 0.398],
    [0.102, 0.442],
    [0.002, 0.456]
  ], 20, 0.99, -Math.PI * 0.68, Math.PI * 1.36);

  // Contoured linen apron skirt curving smoothly around front of torso
  const apronFrontGeo = createOvalLatheGeo([
    [0.224, -0.050],
    [0.205, 0.045],
    [0.188, 0.135],
    [0.185, 0.225],
    [0.194, 0.335]
  ], 14, 0.82, Math.PI * 0.72, Math.PI * 0.56);

  // Sculpted rounded satchel bag
  const satchelBagGeo = createOvalLatheGeo([
    [0.002, -0.105],
    [0.082, -0.095],
    [0.096, -0.035],
    [0.094, 0.055],
    [0.080, 0.098],
    [0.002, 0.104]
  ], 14, 0.56);

  cachedGeos = {
    // Articulated 2-segment legs & rounded cloth shoes
    thigh: tagSharedGeo(new THREE.CapsuleGeometry(0.072, 0.145, 6, 10)),
    kneeJoint: tagSharedGeo(new THREE.SphereGeometry(0.064, 8, 6)),
    calf: tagSharedGeo(new THREE.CapsuleGeometry(0.058, 0.125, 6, 10)),
    legCuff: tagSharedGeo(new THREE.TorusGeometry(0.059, 0.013, 6, 12)),
    ankle: tagSharedGeo(new THREE.CylinderGeometry(0.042, 0.038, 0.058, 8)),
    shoeSole: createShoeSoleGeo(),
    shoeUpper: createShoeUpperGeo(),

    // Sculpted torsos, collars & vests
    torsoMale: createTorsoGeo(false),
    torsoFemale: createTorsoGeo(true),
    vestMale: createVestGeo(false),
    vestFemale: createVestGeo(true),
    mandarinCollar: createOvalLatheGeo([
      [0.105, 0.000],
      [0.094, 0.025],
      [0.086, 0.055],
      [0.084, 0.062]
    ], 16, 0.90),
    collarFlap: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.032, -0.05),
        new THREE.Vector3(0.072, 0.022, 0.032),
        new THREE.Vector3(0.042, -0.014, 0.118)
      ]),
      8,
      (t) => 0.022 * (1 - 0.25 * t),
      6
    ),
    waistBelt: createOvalLatheGeo([
      [0.194, -0.022],
      [0.198, 0.000],
      [0.194, 0.022]
    ], 18, 0.80),
    waistBeltFemale: createOvalLatheGeo([
      [0.174, -0.018],
      [0.178, 0.000],
      [0.174, 0.018]
    ], 18, 0.80),
    beltBuckle: tagSharedGeo(new THREE.TorusGeometry(0.020, 0.006, 6, 10)),
    tinyButton: tagSharedGeo(new THREE.SphereGeometry(0.011, 6, 5)),
    overallStrapL: makeOverallStrap(1),
    overallStrapR: makeOverallStrap(-1),
    apronFront: apronFrontGeo,
    apronTieBow: createTaperedTubeGeo(bowLoopCurve, 14, () => 0.015, 6),

    // Organic torso accessories
    towelNeck: createTaperedTubeGeo(towelCurve, 22, (t) => 0.028 + 0.008 * Math.sin(t * Math.PI), 7),
    towelStripe: tagSharedGeo(new THREE.TorusGeometry(0.030, 0.006, 6, 10)),
    scarfCollar: tagSharedGeo(new THREE.TorusGeometry(0.096, 0.022, 7, 14)),
    scarfBib: createOvalLatheGeo([
      [0.002, -0.145],
      [0.055, -0.065],
      [0.098, 0.005],
      [0.002, 0.018]
    ], 8, 0.24),
    scarfTail: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.022, -0.055, 0.012),
        new THREE.Vector3(0.036, -0.115, 0.005)
      ]),
      6,
      (t) => 0.016 * (1 - 0.45 * t),
      6
    ),
    satchelStrap: createTaperedTubeGeo(satchelStrapCurve, 24, () => 0.018, 6),
    satchelBag: satchelBagGeo,

    // Articulated 2-segment arms & soft sculpted hands
    shoulderCap: tagSharedGeo(new THREE.SphereGeometry(0.060, 10, 8)),
    upperSleeve: tagSharedGeo(new THREE.CapsuleGeometry(0.050, 0.115, 6, 10)),
    sleeveCuff: tagSharedGeo(new THREE.TorusGeometry(0.049, 0.011, 6, 10)),
    forearm: tagSharedGeo(new THREE.CapsuleGeometry(0.040, 0.110, 6, 10)),
    forearmSleeve: tagSharedGeo(new THREE.CapsuleGeometry(0.045, 0.105, 6, 10)),
    handPalm: tagSharedGeo(new THREE.SphereGeometry(0.044, 10, 8)),
    handThumb: tagSharedGeo(new THREE.CapsuleGeometry(0.014, 0.024, 4, 6)),

    // Sculpted head & subtle 3D features
    neck: tagSharedGeo(new THREE.CylinderGeometry(0.058, 0.068, 0.095, 10)),
    sculptedHead: createSculptedHeadGeo(),
    ear: tagSharedGeo(new THREE.SphereGeometry(0.034, 8, 6)),
    noseTip: tagSharedGeo(new THREE.SphereGeometry(0.014, 6, 6)),
    glassesLens: tagSharedGeo(new THREE.TorusGeometry(0.038, 0.0052, 6, 16)),
    glassesBridge: tagSharedGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.034, 6)),
    glassesArm: tagSharedGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.135, 6)),

    // Organic sculpted hairstyles
    hairCapFull: createHairCapGeo(0.56, 0.016),
    hairCapCrew: createHairCapGeo(0.47, 0.012),
    hairBackVolume: tagSharedGeo(new THREE.SphereGeometry(0.162, 12, 10)),
    sideburnLock: tagSharedGeo(new THREE.CapsuleGeometry(0.018, 0.058, 5, 6)),
    archBangs: createTaperedTubeGeo(archBangsCurve, 14, (t) => 0.024 + 0.014 * Math.sin(t * Math.PI), 7),
    sideSweepFringe: createTaperedTubeGeo(sideSweepCurve, 14, (t) => 0.022 + 0.018 * Math.sin(t * Math.PI), 7),
    twinBraidL: makeTwinBraidGeo(1),
    twinBraidR: makeTwinBraidGeo(-1),
    singleBraid: createTaperedTubeGeo(
      singleBraidCurve,
      14,
      (t) => (0.056 * (1 - 0.42 * t)) * (1 + 0.12 * Math.sin(t * Math.PI * 8)),
      8
    ),
    ribbonBow: createTaperedTubeGeo(bowLoopCurve, 16, () => 0.012, 6),
    ribbonKnot: tagSharedGeo(new THREE.SphereGeometry(0.018, 8, 6)),
    hairBun: createOvalLatheGeo([
      [0.002, -0.072],
      [0.068, -0.055],
      [0.092, 0.000],
      [0.072, 0.056],
      [0.002, 0.074]
    ], 14, 0.90),
    hairpin: tagSharedGeo(new THREE.CylinderGeometry(0.006, 0.009, 0.21, 6)),
    hairpinBead: tagSharedGeo(new THREE.SphereGeometry(0.015, 7, 6)),
    bobShell: createBobShellGeo(),
    elderBand: createTaperedTubeGeo(elderBandCurve, 16, (t) => 0.026 + 0.014 * Math.sin(t * Math.PI), 7),

    // Organic sculpted headwear
    strawConical: bambooConicalGeo,
    strawConicalInner: tagSharedGeo(new THREE.TorusGeometry(0.185, 0.020, 6, 14)),
    strawConicalCord: tagSharedGeo(new THREE.TorusGeometry(0.135, 0.0055, 5, 14, Math.PI)),
    strawBrim: strawBrimGeo,
    strawHatBand: tagSharedGeo(new THREE.TorusGeometry(0.212, 0.016, 7, 20)),
    libCapCrown: libCapCrownGeo,
    workerCapCrown: workerCapCrownGeo,
    curvedVisor: createCurvedVisorGeo(),
    redStar: createFivePointStarGeo(0.026, 0.011),
    towelWrapBand: tagSharedGeo(new THREE.TorusGeometry(0.205, 0.042, 9, 18)),
    towelWrapTop: createHairCapGeo(0.45, 0.022),
    towelKnotL: makeKnotLoop(1),
    towelKnotR: makeKnotLoop(-1),
    kerchiefShell: kerchiefShellGeo,
    kerchiefTail: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.145, -0.185),
        new THREE.Vector3(0.032, 0.075, -0.218),
        new THREE.Vector3(0.055, 0.002, -0.232)
      ]),
      8,
      (t) => 0.034 * (1 - 0.55 * t),
      6
    ),

    // Tools
    hoeHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.96, 7)),
    hoeBlade: tagSharedGeo(new THREE.BoxGeometry(0.19, 0.13, 0.020)),
    hoeSocket: tagSharedGeo(new THREE.CylinderGeometry(0.030, 0.030, 0.052, 7)),
    shovelHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.98, 7)),
    shovelGrip: tagSharedGeo(new THREE.CapsuleGeometry(0.012, 0.075, 4, 6)),
    shovelBlade: tagSharedGeo(new THREE.BoxGeometry(0.18, 0.018, 0.22)),
    shovelTip: tagSharedGeo(new THREE.ConeGeometry(0.092, 0.088, 4)),
    sickleHandle: tagSharedGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.21, 7)),
    sickleArc: tagSharedGeo(new THREE.TorusGeometry(0.140, 0.015, 6, 12, Math.PI * 0.88)),
    bucketBody: tagSharedGeo(new THREE.CylinderGeometry(0.145, 0.114, 0.25, 12)),
    bucketHoop: tagSharedGeo(new THREE.TorusGeometry(0.138, 0.009, 5, 14)),
    bucketBail: tagSharedGeo(new THREE.TorusGeometry(0.140, 0.008, 5, 12, Math.PI)),
    bucketWater: tagSharedGeo(new THREE.CylinderGeometry(0.128, 0.128, 0.018, 12)),
    ledgerCover: tagSharedGeo(new THREE.BoxGeometry(0.19, 0.24, 0.024)),
    ledgerPages: tagSharedGeo(new THREE.BoxGeometry(0.176, 0.224, 0.028)),
    pencil: tagSharedGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)),
    basketBody: tagSharedGeo(new THREE.CylinderGeometry(0.175, 0.118, 0.23, 12)),
    basketRim: tagSharedGeo(new THREE.TorusGeometry(0.175, 0.016, 6, 14)),
    basketArch: tagSharedGeo(new THREE.TorusGeometry(0.160, 0.013, 5, 12, Math.PI))
  };

  return cachedGeos;
}

function addPart(parent, geo, mat, x, y, z, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx || opts.ry || opts.rz) {
    m.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
  }
  if (opts.sx !== undefined || opts.sy !== undefined || opts.sz !== undefined) {
    m.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  }
  m.castShadow = Boolean(opts.castShadow);
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function resolveVillagerMeta(villager) {
  let matched = null;
  if (villager && typeof villager === 'object') {
    if (villager.rosterId) matched = getRosterById(villager.rosterId);
    if (!matched && villager.name) {
      matched = getRosterByName(villager.name);
      if (!matched) {
        const stripped = String(villager.name).replace(/\d+$/, '');
        if (stripped && stripped !== villager.name) matched = getRosterByName(stripped);
      }
    }
  }
  const gender = (villager && villager.gender) || (matched && matched.gender) || 'm';
  const ageGroup = (villager && villager.ageGroup) || (matched && matched.ageGroup) || 'adult';
  return { gender, ageGroup };
}

function normalizeAppearance(villager) {
  let resolved = null;
  try {
    if (typeof resolveVillagerAppearance === 'function') {
      resolved = resolveVillagerAppearance(villager);
    }
  } catch {
    resolved = null;
  }
  const direct = villager && villager.appearance && typeof villager.appearance === 'object'
    ? villager.appearance
    : null;
  const merged = {
    ...DEFAULT_APPEARANCE,
    ...(resolved || {}),
    ...(direct || {})
  };
  const bs = merged.bodyScale && typeof merged.bodyScale === 'object' ? merged.bodyScale : DEFAULT_APPEARANCE.bodyScale;
  const h = typeof bs.h === 'number' && Number.isFinite(bs.h) ? Math.min(1.12, Math.max(0.84, bs.h)) : 1.0;
  const w = typeof bs.w === 'number' && Number.isFinite(bs.w) ? Math.min(1.14, Math.max(0.84, bs.w)) : 1.0;
  merged.bodyScale = { h, w };
  return merged;
}

/**
 * 2-segment articulated leg: hipPivot -> thigh -> kneePivot -> calf + rounded cloth shoe.
 * Hip pivot at y = 0.58; kneePivot at y = -0.26; shoe sole bottom at local y = -0.32 -> grounded at y = 0.000!
 */
function buildArticulatedLeg(geos, pal, pantsMat, skinMat) {
  const hipPivot = new THREE.Group();
  // Smooth tapered thigh overlapping hip & knee seamlessly
  addPart(hipPivot, geos.thigh, pantsMat, 0, -0.135, 0, { sx: 1.04, sy: 1.0, sz: 1.04 });
  addPart(hipPivot, geos.kneeJoint, pantsMat, 0, -0.258, 0);

  const kneePivot = new THREE.Group();
  kneePivot.position.set(0, -0.26, 0);
  hipPivot.add(kneePivot);

  addPart(kneePivot, geos.calf, pantsMat, 0, -0.105, 0);
  addPart(kneePivot, geos.legCuff, pal.whiteCloth, 0, -0.208, 0, { rx: Math.PI * 0.5 });
  addPart(kneePivot, geos.ankle, skinMat, 0, -0.244, 0);

  // Rounded cloth shoe (千层底布鞋) resting strictly at local y = -0.320 (world y = 0.000)
  addPart(kneePivot, geos.shoeSole, pal.shoeSole, 0, -0.320, 0);
  addPart(kneePivot, geos.shoeUpper, pal.shoe, 0, -0.302, 0);

  return { hipPivot, kneePivot };
}

/**
 * 2-segment articulated arm: shoulderPivot -> upperArm -> elbowPivot -> forearm + soft sculpted hand.
 */
function buildArticulatedArm(geos, pal, sleeveMat, cuffMat, skinMat, longSleeve, sideSign) {
  const shoulderPivot = new THREE.Group();
  addPart(shoulderPivot, geos.shoulderCap, sleeveMat, 0, -0.008, 0);
  addPart(shoulderPivot, geos.upperSleeve, sleeveMat, 0, -0.105, 0);
  if (!longSleeve) {
    addPart(shoulderPivot, geos.sleeveCuff, cuffMat, 0, -0.192, 0, { rx: Math.PI * 0.5 });
  }

  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(0, -0.202, 0);
  elbowPivot.rotation.x = -0.28; // Natural relaxed elbow bend
  shoulderPivot.add(elbowPivot);

  if (longSleeve) {
    addPart(elbowPivot, geos.forearmSleeve, sleeveMat, 0, -0.088, 0);
    addPart(elbowPivot, geos.sleeveCuff, cuffMat, 0, -0.158, 0, { rx: Math.PI * 0.5, sx: 0.90, sy: 0.90, sz: 0.90 });
  } else {
    addPart(elbowPivot, geos.forearm, skinMat, 0, -0.090, 0);
  }

  // Soft sculpted hand with subtle thumb silhouette
  addPart(elbowPivot, geos.handPalm, skinMat, 0, -0.188, 0.008, { sx: 0.88, sy: 1.05, sz: 0.95 });
  addPart(elbowPivot, geos.handThumb, skinMat, -sideSign * 0.030, -0.182, 0.032, { rx: 0.55, rz: sideSign * 0.45 });

  return { shoulderPivot, elbowPivot };
}

/**
 * Attaches held working tool to the rightElbow hand socket at a natural working grip angle.
 */
function attachToolToElbow(rightElbow, tool, geos, pal) {
  const toolGroup = new THREE.Group();
  toolGroup.position.set(0, -0.192, 0.020);
  rightElbow.add(toolGroup);

  if (tool === 'shovel') {
    addPart(toolGroup, geos.shovelHandle, pal.toolWood, 0.08, -0.04, 0.28, { rx: Math.PI * 0.42, rz: -0.18 });
    addPart(toolGroup, geos.shovelGrip, pal.toolWood, -0.01, 0.09, -0.17, { rz: Math.PI * 0.5 });
    addPart(toolGroup, geos.shovelBlade, pal.toolIron, 0.16, -0.18, 0.75, { rx: Math.PI * 0.42, ry: -0.16 });
    addPart(toolGroup, geos.shovelTip, pal.toolIron, 0.18, -0.22, 0.87, { rx: Math.PI * 0.92, ry: Math.PI * 0.25, sx: 1.0, sy: 1.0, sz: 0.25 });
  } else if (tool === 'sickle') {
    addPart(toolGroup, geos.sickleHandle, pal.toolWood, 0, -0.01, 0.08, { rx: Math.PI * 0.48 });
    addPart(toolGroup, geos.sickleArc, pal.toolIron, 0.06, 0.01, 0.24, { rx: Math.PI * 0.5, rz: -0.55, sy: 1.0, sz: 0.35 });
  } else if (tool === 'bucket') {
    const hang = new THREE.Group();
    hang.position.set(-0.02, -0.04, 0.02);
    hang.rotation.x = 0.28; // Counter-rotate against elbow bend so bucket hangs plumb
    toolGroup.add(hang);
    addPart(hang, geos.bucketBail, pal.toolIron, 0, -0.02, 0);
    addPart(hang, geos.bucketBody, pal.toolWood, 0, -0.155, 0);
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.085, 0, { rx: Math.PI * 0.5 });
    addPart(hang, geos.bucketHoop, pal.toolIron, 0, -0.215, 0, { rx: Math.PI * 0.5, sx: 0.88, sy: 0.88, sz: 1.0 });
    addPart(hang, geos.bucketWater, pal.waterCyan, 0, -0.042, 0);
  } else if (tool === 'clipboard') {
    const board = new THREE.Group();
    board.position.set(0.11, 0.04, 0.10);
    board.rotation.set(-0.35, -0.28, 0.12);
    toolGroup.add(board);
    addPart(board, geos.ledgerCover, pal.ledgerRed, 0, 0, 0);
    addPart(board, geos.ledgerPages, pal.ledgerPage, 0, 0, 0.004);
    addPart(board, geos.pencil, pal.toolWood, 0.072, 0.02, 0.026, { rz: 0.22 });
  } else if (tool === 'basket') {
    const basket = new THREE.Group();
    basket.position.set(-0.03, -0.04, 0.03);
    basket.rotation.x = 0.28;
    toolGroup.add(basket);
    addPart(basket, geos.basketArch, pal.basketRim, 0, -0.02, 0, { ry: Math.PI * 0.5 });
    addPart(basket, geos.basketBody, pal.bambooBasket, 0, -0.145, 0);
    addPart(basket, geos.basketRim, pal.basketRim, 0, -0.03, 0, { rx: Math.PI * 0.5 });
  } else {
    // Default: 'hoe' (铁锄) angled gently across body for natural 2-handed swing
    addPart(toolGroup, geos.hoeHandle, pal.toolWood, 0.08, -0.04, 0.27, { rx: Math.PI * 0.40, rz: -0.18 });
    addPart(toolGroup, geos.hoeSocket, pal.toolIron, 0.15, -0.17, 0.70, { rx: Math.PI * 0.40 });
    addPart(toolGroup, geos.hoeBlade, pal.toolIron, 0.15, -0.24, 0.72, { rx: 0.26 });
  }
}

function addOutfitDetails(torsoPivot, style, isFemale, outfitTexMat, pantsMat, geos, pal) {
  if (style === 'cotton_vest') {
    const vestGeo = isFemale ? geos.vestFemale : geos.vestMale;
    addPart(torsoPivot, vestGeo, outfitTexMat, 0, 0, 0);
    for (const by of [0.34, 0.25, 0.16]) {
      addPart(torsoPivot, geos.tinyButton, pal.whiteCloth, 0, by, isFemale ? 0.158 : 0.172);
    }
  } else if (style === 'work_overalls') {
    addPart(torsoPivot, geos.overallStrapL, pantsMat, 0, 0, 0);
    addPart(torsoPivot, geos.overallStrapR, pantsMat, 0, 0, 0);
    for (const sx of [-0.092, 0.092]) {
      addPart(torsoPivot, geos.tinyButton, pal.buckle, sx, 0.315, 0.164);
    }
  } else if (style === 'tech_shirt') {
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01);
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01, { sx: -1 });
  } else if (style === 'apron_tunic') {
    addPart(torsoPivot, geos.apronFront, pal.apronCloth, 0, 0, 0);
    addPart(torsoPivot, geos.apronTieBow, pal.apronCloth, 0, 0.105, -0.162, { sx: 1.5, sy: 1.5, sz: 1.2 });
  } else if (style === 'mao_jacket') {
    for (const by of [0.36, 0.27, 0.18]) {
      addPart(torsoPivot, geos.tinyButton, pal.button, 0, by, isFemale ? 0.150 : 0.166);
    }
  }
  // 'floral_blouse' carries its rich woven calico print + diagonal 斜襟 piping in the Cloth CanvasTexture
}

function addTorsoAccessory(torsoPivot, accessory, geos, pal) {
  if (accessory === 'red_scarf') {
    addPart(torsoPivot, geos.scarfCollar, pal.redRibbon, 0, 0.468, 0.01, { rx: Math.PI * 0.52 });
    addPart(torsoPivot, geos.scarfBib, pal.redRibbon, 0, 0.455, 0.135, { rx: -0.18 });
    addPart(torsoPivot, geos.scarfTail, pal.redRibbon, -0.008, 0.435, 0.148, { sx: -1 });
    addPart(torsoPivot, geos.scarfTail, pal.redRibbon, 0.008, 0.435, 0.148);
  } else if (accessory === 'towel_neck') {
    // Organic continuous cotton towel draped over both shoulders (搭肩毛巾)
    addPart(torsoPivot, geos.towelNeck, pal.whiteCloth, 0, 0, 0);
    addPart(torsoPivot, geos.towelStripe, pal.redRibbon, -0.118, 0.225, 0.170, { rx: Math.PI * 0.5 });
    addPart(torsoPivot, geos.towelStripe, pal.redRibbon, 0.118, 0.225, 0.170, { rx: Math.PI * 0.5 });
  } else if (accessory === 'satchel') {
    // Contoured curved strap + sculpted rounded canvas bag on left hip (+X)
    addPart(torsoPivot, geos.satchelStrap, pal.satchelStrap, 0, 0, 0);
    addPart(torsoPivot, geos.satchelBag, pal.satchelCanvas, 0.212, 0.082, 0.005, { ry: Math.PI * 0.5 });
  }
}

function addHairStyle(headGroup, hairStyle, hairMat, hat, geos, pal) {
  const wearingTightCap = hat === 'liberation_cap' || hat === 'blue_worker_cap';

  if (hairStyle === 'balding_elder') {
    addPart(headGroup, geos.elderBand, hairMat, 0, 0, 0);
    return;
  }

  if (hairStyle === 'crew') {
    addPart(headGroup, geos.hairCapCrew, hairMat, 0, 0, 0);
    addPart(headGroup, geos.hairBackVolume, hairMat, 0, 0.205, -0.085, { sx: 1.06, sy: 0.82, sz: 0.76 });
    return;
  }

  // Smooth sculpted hair crown for remaining styles
  addPart(headGroup, geos.hairCapFull, hairMat, 0, 0, 0);
  addPart(headGroup, geos.hairBackVolume, hairMat, 0, 0.195, -0.082, { sx: 1.08, sy: 0.90, sz: 0.80 });

  if (hairStyle === 'short_crop') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, -0.004, -0.008, { sx: 0.94, sy: 0.88, sz: 0.92 });
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032);
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032);
  } else if (hairStyle === 'side_part') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, 0);
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032);
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032);
  } else if (hairStyle === 'twin_braids') {
    // Organic sweeping curved bangs + dual tapering curved pigtails + sculpted red ribbon bows
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0);
    addPart(headGroup, geos.twinBraidL, hairMat, 0, 0, 0);
    addPart(headGroup, geos.twinBraidR, hairMat, 0, 0, 0);
    for (const side of [-1, 1]) {
      addPart(headGroup, geos.ribbonBow, pal.redRibbon, side * 0.212, -0.025, -0.020, { rz: side * 0.22 });
      addPart(headGroup, geos.ribbonKnot, pal.redRibbon, side * 0.212, -0.025, -0.012);
    }
  } else if (hairStyle === 'single_braid') {
    addPart(headGroup, geos.archBangs, hairMat, 0, 0.004, -0.004, { sx: 0.96 });
    addPart(headGroup, geos.singleBraid, hairMat, 0, 0, 0);
    addPart(headGroup, geos.ribbonBow, pal.redRibbon, 0.004, -0.072, -0.228);
    addPart(headGroup, geos.ribbonKnot, pal.redRibbon, 0.004, -0.072, -0.236);
  } else if (hairStyle === 'bun') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, -0.006, { sx: 0.92, sy: 0.85, sz: 0.90 });
    const bunY = wearingTightCap ? 0.205 : 0.258;
    addPart(headGroup, geos.hairBun, hairMat, 0, bunY, -0.208);
    addPart(headGroup, geos.hairpin, pal.woodPin, 0, bunY + 0.008, -0.218, { rz: 0.72 });
    addPart(headGroup, geos.hairpinBead, pal.redRibbon, 0.075, bunY + 0.082, -0.218);
  } else if (hairStyle === 'bob') {
    // Smooth enveloping curved chin-length bob + sweeping curved bangs
    addPart(headGroup, geos.bobShell, hairMat, 0, 0, 0);
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0.004);
  }
}

function addHeadwear(headGroup, hat, geos, pal) {
  if (!hat || hat === 'none') return;

  if (hat === 'straw_conical') {
    // Gracefully curved flared woven bamboo hat (斗笠)
    addPart(headGroup, geos.strawConical, pal.bambooHat, 0, 0.355, -0.006, { castShadow: true });
    addPart(headGroup, geos.strawConicalInner, pal.hatBand, 0, 0.362, -0.006, { rx: Math.PI * 0.5 });
    addPart(headGroup, geos.strawConicalCord, pal.hatBand, 0, 0.228, 0.012, { rx: Math.PI });
  } else if (hat === 'straw_brim') {
    // Softly undulating wide-brim woven straw sunhat (草帽)
    addPart(headGroup, geos.strawBrim, pal.strawHat, 0, 0.352, -0.006, { castShadow: true });
    addPart(headGroup, geos.strawHatBand, pal.hatBandRed, 0, 0.398, -0.006, { rx: Math.PI * 0.5 });
  } else if (hat === 'liberation_cap') {
    // Rounded olive-green 1960s liberation cap + curved visor + 5-point red star (解放帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.325, -0.006);
    cap.rotation.x = -0.10;
    headGroup.add(cap);
    addPart(cap, geos.libCapCrown, pal.liberationCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.curvedVisor, pal.liberationCap, 0, 0.015, 0.165, { rx: 0.16 });
    addPart(cap, geos.redStar, pal.redRibbon, 0, 0.068, 0.214);
  } else if (hat === 'blue_worker_cap') {
    // Soft rounded blue worker cap + curved visor (蓝布工帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.320, -0.006);
    cap.rotation.x = -0.08;
    headGroup.add(cap);
    addPart(cap, geos.workerCapCrown, pal.blueWorkerCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.curvedVisor, pal.capVisor, 0, 0.014, 0.168, { rx: 0.16 });
  } else if (hat === 'towel_wrap') {
    // Iconic knotted white farmer headcloth with organic tucked side loops (白羊肚手巾)
    addPart(headGroup, geos.towelWrapBand, pal.whiteCloth, 0, 0.356, -0.004, { rx: Math.PI * 0.52, castShadow: true });
    addPart(headGroup, geos.towelWrapTop, pal.whiteCloth, 0, 0.012, -0.004);
    addPart(headGroup, geos.towelKnotL, pal.whiteCloth, 0, 0, 0);
    addPart(headGroup, geos.towelKnotR, pal.whiteCloth, 0, 0, 0);
  } else if (hat === 'red_kerchief') {
    // Soft draped calico headscarf framing the face (红花头巾)
    addPart(headGroup, geos.kerchiefShell, pal.redKerchief, 0, 0.006, -0.006, { castShadow: true });
    addPart(headGroup, geos.kerchiefTail, pal.redKerchief, 0, 0, 0);
    addPart(headGroup, geos.kerchiefTail, pal.redKerchief, 0, 0, 0, { sx: -1 });
  }
}

/**
 * Builds a refined, storybook-sculpted, multi-joint 3D villager (~1.58m tall at scale 1.0)
 * with hand-painted stylized face texture, woven cloth textures, 2-segment arms/legs,
 * and organic Lathe/Tube hair & headwear.
 */
export function createSculptedVillager3D(villager, { mode = 'work', idx = 0 } = {}) {
  const pal = getCharacterPalette();
  const geos = getCharacterGeometries();
  const app = normalizeAppearance(villager);
  const { gender, ageGroup } = resolveVillagerMeta(villager);
  const isFemale = gender === 'f';

  const skinMat = pal.skin[app.skin] || pal.skin.warm;
  const hairMat = pal.hair[app.hairColor] || pal.hair.ink_black;
  const pantsMat = pal.pants[app.pantsColor] || pal.pants.deep_navy;
  const clothMat = getClothMaterial(app.outfitStyle, app.outfitColor, app.pantsColor);
  const faceMat = getFaceMaterial(
    app.skin,
    app.expression,
    gender,
    ageGroup,
    app.accessory === 'mustache',
    app.hairColor
  );

  const root = new THREE.Group();
  root.scale.set(app.bodyScale.w, app.bodyScale.h, app.bodyScale.w);

  // Body root allows knee-bend squat lowering while keeping shoes grounded at y = 0.000
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  // 1. Articulated 2-Segment Legs (hips at y = 0.58; knees at -0.26; soles at -0.32 -> y = 0.000)
  const hipX = isFemale ? 0.088 : 0.096;
  const leftLegBuilt = buildArticulatedLeg(geos, pal, pantsMat, skinMat);
  const leftLeg = leftLegBuilt.hipPivot;
  const leftKnee = leftLegBuilt.kneePivot;
  leftLeg.position.set(hipX, 0.58, 0);
  bodyRoot.add(leftLeg);

  const rightLegBuilt = buildArticulatedLeg(geos, pal, pantsMat, skinMat);
  const rightLeg = rightLegBuilt.hipPivot;
  const rightKnee = rightLegBuilt.kneePivot;
  rightLeg.position.set(-hipX, 0.58, 0);
  bodyRoot.add(rightLeg);

  // 2. Sculpted Tailored Torso (pivoted at waist y = 0.57 inside bodyRoot)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.57, 0);
  bodyRoot.add(torsoPivot);

  const torsoGeo = isFemale ? geos.torsoFemale : geos.torsoMale;
  const baseTorsoMat = app.outfitStyle === 'cotton_vest' ? pal.whiteCloth : clothMat;
  addPart(torsoPivot, torsoGeo, baseTorsoMat, 0, 0, 0, { castShadow: true });

  const collarMat = app.outfitStyle === 'tech_shirt' || app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : (pal.outfit[app.outfitColor] || pal.outfit.indigo_blue);
  addPart(torsoPivot, geos.mandarinCollar, collarMat, 0, 0.468, 0);

  if (app.outfitStyle !== 'floral_blouse' && app.outfitStyle !== 'apron_tunic') {
    const beltGeo = isFemale ? geos.waistBeltFemale : geos.waistBelt;
    addPart(torsoPivot, beltGeo, pal.belt, 0, 0.105, 0);
    addPart(torsoPivot, geos.beltBuckle, pal.buckle, 0, 0.105, isFemale ? 0.146 : 0.162);
  }

  addOutfitDetails(torsoPivot, app.outfitStyle, isFemale, clothMat, pantsMat, geos, pal);
  addTorsoAccessory(torsoPivot, app.accessory, geos, pal);

  // 3. Articulated 2-Segment Arms (tucked organically into rounded shoulders)
  // Facing +Z: anatomical left is +X, anatomical right is -X.
  const shoulderX = isFemale ? 0.198 : 0.214;
  const sleeveBaseMat = app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : (pal.outfit[app.outfitColor] || pal.outfit.indigo_blue);
  const cuffMat = app.outfitStyle === 'mao_jacket' ? sleeveBaseMat : pal.whiteCloth;
  const longSleeve = app.outfitStyle === 'mao_jacket' || app.outfitStyle === 'floral_blouse';

  const leftArmBuilt = buildArticulatedArm(geos, pal, sleeveBaseMat, cuffMat, skinMat, longSleeve, 1);
  const leftArm = leftArmBuilt.shoulderPivot;
  const leftElbow = leftArmBuilt.elbowPivot;
  leftArm.position.set(shoulderX, 0.415, 0);
  leftArm.rotation.z = 0.14;
  torsoPivot.add(leftArm);

  const rightArmBuilt = buildArticulatedArm(geos, pal, sleeveBaseMat, cuffMat, skinMat, longSleeve, -1);
  const rightArm = rightArmBuilt.shoulderPivot;
  const rightElbow = rightArmBuilt.elbowPivot;
  rightArm.position.set(-shoulderX, 0.415, 0);
  rightArm.rotation.z = -0.14;
  torsoPivot.add(rightArm);

  if (mode === 'work') {
    attachToolToElbow(rightElbow, app.tool, geos, pal);
  }

  // 4. Sculpted Head with Hand-Painted Face Texture (pivoted at neck y = 0.515 inside torsoPivot)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.515, 0);
  torsoPivot.add(headGroup);

  addPart(headGroup, geos.neck, skinMat, 0, 0.032, 0);
  addPart(headGroup, geos.sculptedHead, faceMat, 0, 0, 0, { castShadow: true });
  addPart(headGroup, geos.ear, skinMat, -0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78 });
  addPart(headGroup, geos.ear, skinMat, 0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78 });
  // Very subtle sculpted nose hint to catch warm sunlight from 3/4 diorama angles
  addPart(headGroup, geos.noseTip, skinMat, 0, 0.182, 0.180, { sx: 0.85, sy: 0.78, sz: 0.65 });

  // Delicate metallic wire-frame glasses when accessory === 'glasses'
  if (app.accessory === 'glasses') {
    addPart(headGroup, geos.glassesLens, pal.glassesRim, -0.068, 0.228, 0.184);
    addPart(headGroup, geos.glassesLens, pal.glassesRim, 0.068, 0.228, 0.184);
    addPart(headGroup, geos.glassesBridge, pal.glassesRim, 0, 0.232, 0.186, { rz: Math.PI * 0.5 });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, -0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: 0.30 });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, 0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: -0.30 });
  }

  // Organic Sculpted Hair & Woven Period Headwear
  addHairStyle(headGroup, app.hairStyle, hairMat, app.hat, geos, pal);
  addHeadwear(headGroup, app.hat, geos, pal);

  const phase = idx * 2.1;
  root.userData.villagerId = villager?.id || null;
  root.userData.mode = mode;
  root.userData.rig = {
    bodyRoot,
    torsoPivot,
    headGroup,
    leftArm,
    leftElbow,
    rightArm,
    rightElbow,
    leftLeg,
    leftKnee,
    rightLeg,
    rightKnee,
    mode,
    phase,
    tool: app.tool
  };

  return root;
}
