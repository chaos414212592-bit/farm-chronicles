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
let cachedContactShadowMat = null;
const faceMatCache = new Map();
const clothMatCache = new Map();
const pantsMatCache = new Map();
const hatTexCache = new Map();
const weatherTexCache = new Map();

const VALID_EXPRESSIONS = new Set(['smile', 'determined', 'gentle', 'cheerful', 'focus', 'talk']);

function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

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

/**
 * Shared low-cost radial-gradient ground contact shadow material (Node-safe).
 */
function getContactShadowMaterial() {
  if (cachedContactShadowMat) return cachedContactShadowMat;
  const canvas = makeCanvas(64, 64);
  if (!canvas) {
    const fallback = new THREE.MeshBasicMaterial({
      color: 0x16120d,
      transparent: true,
      depthWrite: false,
      opacity: 0.34
    });
    fallback.userData.sharedVillagerMat = true;
    cachedContactShadowMat = fallback;
    return fallback;
  }
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(18, 14, 10, 0.96)');
  g.addColorStop(0.42, 'rgba(18, 14, 10, 0.68)');
  g.addColorStop(0.76, 'rgba(18, 14, 10, 0.24)');
  g.addColorStop(1.0, 'rgba(18, 14, 10, 0.0)');
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = createSharedTex(canvas);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.34
  });
  mat.userData.sharedVillagerMat = true;
  cachedContactShadowMat = mat;
  return mat;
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
 * Supports blink state (closed curved lashes) and expression variants:
 * 'smile' | 'determined' | 'gentle' | 'cheerful' | 'focus' | 'talk'.
 * Horizontal coordinates are aspect-corrected (~0.56x) for equirectangular projection.
 */
function getFaceMaterial(skin, expression, gender, ageGroup, hasMustache, hairColor, blink = false) {
  const expr = VALID_EXPRESSIONS.has(expression) ? expression : 'smile';
  const isBlink = Boolean(blink);
  const browTone = hairColor === 'silver_grey' ? 'silver_grey' : hairColor === 'warm_brown' ? 'warm_brown' : 'ink_black';
  const key = `${skin}|${expr}|${gender}|${ageGroup}|${hasMustache ? 1 : 0}|${browTone}|${isBlink ? 1 : 0}`;
  if (faceMatCache.has(key)) return faceMatCache.get(key);

  const skinHex = SKIN_HEX[skin] || SKIN_HEX.warm;
  const shadowHex = SKIN_SHADOW_HEX[skin] || SKIN_SHADOW_HEX.warm;
  const canvas = makeCanvas(256, 256);

  if (!canvas) {
    const fallback = createSharedMat(skinHex, { roughness: 0.72 });
    fallback.userData.faceKey = key;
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

    if (isBlink) {
      // Closed relaxed curved eyelash arc (自然闭眼弯睫毛)
      ctx.strokeStyle = 'rgba(132, 80, 56, 0.30)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4.8, -3.4 * eyeScaleY);
      ctx.quadraticCurveTo(0, -1.2 * eyeScaleY, 4.8, -3.4 * eyeScaleY);
      ctx.stroke();

      ctx.strokeStyle = '#221713';
      ctx.lineWidth = isFemale ? 2.8 : 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5.8, -0.4);
      ctx.quadraticCurveTo(0, 4.4 * eyeScaleY, 5.8, -0.4);
      ctx.stroke();

      if (isFemale) {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(side * 5.0, 0.2);
        ctx.lineTo(side * 7.2, -1.5);
        ctx.stroke();
      }
    } else if (expr === 'cheerful' && (isYouth || isFemale)) {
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

      // Determined / focused slight upper brow-lid shade
      if (expr === 'determined' || expr === 'focus') {
        const lidDrop = expr === 'focus' ? 0.16 : 0.0;
        ctx.fillStyle = skinHex;
        ctx.beginPath();
        ctx.moveTo(-rx - 1.5, -ry - 2.5);
        ctx.lineTo(rx + 1.5, -ry - 2.5);
        ctx.lineTo(rx + 1.5, side > 0 ? -ry * (0.65 - lidDrop) : -ry * (0.28 - lidDrop));
        ctx.lineTo(-rx - 1.5, side > 0 ? -ry * (0.28 - lidDrop) : -ry * (0.65 - lidDrop));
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
    if (expr === 'focus') {
      ctx.moveTo(-side * 5.8, 3.0);
      ctx.quadraticCurveTo(0, -1.2, side * 5.6, -2.4);
    } else if (expr === 'determined') {
      ctx.moveTo(-side * 5.6, 2.2);
      ctx.quadraticCurveTo(0, -1.4, side * 5.6, -2.0);
    } else if (expr === 'gentle') {
      ctx.moveTo(-side * 5.4, -1.2);
      ctx.quadraticCurveTo(0, -4.2, side * 5.6, 1.4);
    } else if (expr === 'cheerful') {
      ctx.moveTo(-side * 5.2, 0.6);
      ctx.quadraticCurveTo(0, -4.8, side * 5.6, 0.4);
    } else if (expr === 'talk') {
      ctx.moveTo(-side * 5.4, -0.6);
      ctx.quadraticCurveTo(0, -4.4, side * 5.6, 0.2);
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
  if (expr === 'talk') {
    // Open conversational speaking mouth (张嘴说话)
    ctx.fillStyle = '#a8443e';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 1.8, 5.8, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Soft tongue highlight
    ctx.fillStyle = '#d46b62';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 4.4, 3.6, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle upper teeth hint
    ctx.fillStyle = '#fff9f2';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY - 1.2, 4.0, 1.4, 0, 0, Math.PI);
    ctx.fill();
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 1.8, 5.8, 5.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (expr === 'focus') {
    // Firm focused effort mouth (发力专注)
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 5.8, mouthY + 1.4);
    ctx.quadraticCurveTo(cx, mouthY - 0.8, cx + 5.8, mouthY + 1.2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130, 72, 52, 0.34)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(cx - 3.2, mouthY + 4.8);
    ctx.quadraticCurveTo(cx, mouthY + 6.0, cx + 3.2, mouthY + 4.8);
    ctx.stroke();
  } else if (expr === 'cheerful') {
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
  } else if (expr === 'determined') {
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
  } else if (expr === 'gentle') {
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
  mat.userData.faceKey = key;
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
 * Generates 128x128 procedural shared textures for seasonal/weather villager gear
 * (1960s-70s quilted cotton winter coat, knit scarf, Jianghuai woven palm/straw rain cloak,
 * and traditional tung-oil / vermilion bamboo-ribbed oil-paper umbrella). Node-safe.
 */
function getWeatherTexture(kind) {
  if (weatherTexCache.has(kind)) return weatherTexCache.get(kind);
  const canvas = makeCanvas(128, 128);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  const W = 128;
  const H = 128;
  const cx = 64; // u = 0.5 -> front center (+Z)

  if (
    kind === 'winter_quilted_indigo' ||
    kind === 'winter_quilted_olive' ||
    kind === 'winter_quilted_maroon'
  ) {
    const baseHex =
      kind === 'winter_quilted_olive'
        ? '#495838'
        : kind === 'winter_quilted_maroon'
          ? '#7c3534'
          : '#2a3e5c';
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, W, H);

    // Thick quilted cotton batting channels with puffy highlight/shadow shading
    const rowH = 16;
    for (let y = 0; y < H; y += rowH) {
      const puff = ctx.createLinearGradient(0, y, 0, y + rowH);
      puff.addColorStop(0.0, 'rgba(14, 12, 14, 0.24)');
      puff.addColorStop(0.32, 'rgba(255, 248, 236, 0.14)');
      puff.addColorStop(0.68, 'rgba(255, 248, 236, 0.04)');
      puff.addColorStop(1.0, 'rgba(14, 12, 14, 0.26)');
      ctx.fillStyle = puff;
      ctx.fillRect(0, y, W, rowH);
    }

    // Subtle vertical quilting seams & cotton weave grain
    ctx.strokeStyle = 'rgba(16, 14, 16, 0.18)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Classic 1960s-70s padded coat center placket + frog knots (棉袄盘扣)
    ctx.fillStyle = 'rgba(14, 12, 14, 0.24)';
    ctx.fillRect(cx - 3, 6, 6, H - 8);
    ctx.strokeStyle = 'rgba(244, 236, 220, 0.28)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(cx - 3, 6, 6, H - 8);
    for (const by of [24, 46, 68, 90, 110]) {
      ctx.fillStyle = '#e8dec8';
      ctx.fillRect(cx - 6, by - 1, 12, 2.2);
      ctx.beginPath();
      ctx.arc(cx, by, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'winter_scarf_red' || kind === 'winter_scarf_ochre') {
    const baseHex = kind === 'winter_scarf_ochre' ? '#c58a34' : '#b94132';
    const stripeHex = kind === 'winter_scarf_ochre' ? '#7a4522' : '#efd7a2';
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, W, H);
    // Chunky knit rib texture
    for (let x = 0; x < W; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(255, 246, 228, 0.14)' : 'rgba(20, 12, 10, 0.15)';
      ctx.fillRect(x, 0, 2, H);
    }
    for (let y = 0; y < H; y += 6) {
      ctx.fillStyle = 'rgba(20, 12, 10, 0.08)';
      ctx.fillRect(0, y, W, 1.5);
    }
    // Warm traditional knitted stripes
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 18, W, 7);
    ctx.fillRect(0, 30, W, 3);
    ctx.fillRect(0, 96, W, 7);
    ctx.fillRect(0, 108, W, 3);
  } else if (kind === 'rain_cloak_straw') {
    // Jianghuai woven palm/rice-straw rain cloak (棕褐蓑衣) derived from straw/bamboo weave
    ctx.fillStyle = '#7e5a30';
    ctx.fillRect(0, 0, W, H);
    const rng = seededRand('rain_cloak_straw_v1');

    // Dense vertical layered palm/straw thatch fibers
    for (let i = 0; i < 260; i++) {
      const fx = rng() * W;
      const fy = rng() * H;
      const fh = 12 + rng() * 26;
      const shade = rng();
      ctx.fillStyle =
        shade > 0.68
          ? 'rgba(196, 152, 82, 0.42)'
          : shade > 0.34
            ? 'rgba(84, 54, 24, 0.44)'
            : 'rgba(148, 106, 52, 0.36)';
      ctx.fillRect(fx, fy, 1.4 + rng() * 1.6, fh);
    }

    // Horizontal braided hemp binding courses across the layered cape
    for (const ry of [12, 42, 74, 104]) {
      ctx.fillStyle = 'rgba(54, 34, 16, 0.56)';
      ctx.fillRect(0, ry, W, 3.5);
      ctx.fillStyle = 'rgba(218, 178, 104, 0.28)';
      for (let x = 0; x < W; x += 6) {
        ctx.fillRect(x, ry, 3, 2);
      }
    }

    // Wet darkened rain sheen toward lower shaggy fringe
    const dampGrad = ctx.createLinearGradient(0, 0, 0, H);
    dampGrad.addColorStop(0.0, 'rgba(255, 240, 200, 0.10)');
    dampGrad.addColorStop(0.65, 'rgba(28, 18, 10, 0.08)');
    dampGrad.addColorStop(1.0, 'rgba(26, 16, 8, 0.34)');
    ctx.fillStyle = dampGrad;
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'umbrella_tung' || kind === 'umbrella_vermilion') {
    const isVermilion = kind === 'umbrella_vermilion';
    // Traditional Jianghuai oiled-paper canopy (u = angle around canopy, v = rim -> apex)
    const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isVermilion) {
      baseGrad.addColorStop(0.0, '#9f2a20');
      baseGrad.addColorStop(0.28, '#c63d2d');
      baseGrad.addColorStop(0.82, '#d14a35');
      baseGrad.addColorStop(1.0, '#8d241b');
    } else {
      baseGrad.addColorStop(0.0, '#c48324');
      baseGrad.addColorStop(0.28, '#dfa43c');
      baseGrad.addColorStop(0.82, '#e8b954');
      baseGrad.addColorStop(1.0, '#b57420');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    // Traditional outer tung-oil border & lacquer ring near rim (bottom of canvas, v near 0)
    ctx.fillStyle = isVermilion ? '#dca23d' : '#9c4e1c';
    ctx.fillRect(0, H - 14, W, 9);
    ctx.fillStyle = '#47281a';
    ctx.fillRect(0, H - 5, W, 5);
    ctx.fillRect(0, H - 22, W, 2.5);

    // Radial split-bamboo umbrella ribs (16 ribs spaced every 8px along u)
    for (let x = 0; x < W; x += 8) {
      ctx.fillStyle = 'rgba(64, 38, 18, 0.42)';
      ctx.fillRect(x, 0, 1.6, H);
      ctx.fillStyle = 'rgba(255, 246, 214, 0.14)';
      ctx.fillRect(x + 1.6, 0, 1.0, H);
    }

    // Subtle decorative Jianghuai ink/floral accents between ribs
    ctx.fillStyle = isVermilion ? 'rgba(255, 236, 194, 0.48)' : 'rgba(138, 48, 28, 0.42)';
    for (let x = 4; x < W; x += 16) {
      ctx.beginPath();
      ctx.arc(x, H - 36, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 8, H - 46, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = createSharedTex(canvas, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
  weatherTexCache.set(kind, tex);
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
  const winterIndigoTex = getWeatherTexture('winter_quilted_indigo');
  const winterOliveTex = getWeatherTexture('winter_quilted_olive');
  const winterMaroonTex = getWeatherTexture('winter_quilted_maroon');
  const winterScarfRedTex = getWeatherTexture('winter_scarf_red');
  const winterScarfOchreTex = getWeatherTexture('winter_scarf_ochre');
  const rainCloakTex = getWeatherTexture('rain_cloak_straw');
  const umbrellaTungTex = getWeatherTexture('umbrella_tung');
  const umbrellaVermilionTex = getWeatherTexture('umbrella_vermilion');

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
    woodPin: createSharedMat(0x6e4625, { roughness: 0.68 }),
    // Seasonal & weather gear shared materials (pooled, zero transmission)
    winterCoatIndigo: createSharedMat(0x2a3e5c, { map: winterIndigoTex, roughness: 0.90 }),
    winterCoatOlive: createSharedMat(0x495838, { map: winterOliveTex, roughness: 0.90 }),
    winterCoatMaroon: createSharedMat(0x7c3534, { map: winterMaroonTex, roughness: 0.90 }),
    winterFleece: createSharedMat(0xece1cd, { roughness: 0.94, side: THREE.DoubleSide }),
    winterScarfRed: createSharedMat(0xb94132, { map: winterScarfRedTex, roughness: 0.92 }),
    winterScarfOchre: createSharedMat(0xc58a34, { map: winterScarfOchreTex, roughness: 0.92 }),
    rainCloakStraw: createSharedMat(0x7e5a30, { map: rainCloakTex, roughness: 0.92, side: THREE.DoubleSide }),
    umbrellaTung: createSharedMat(0xdfa43c, {
      map: umbrellaTungTex,
      roughness: 0.52,
      metalness: 0.04,
      side: THREE.DoubleSide
    }),
    umbrellaVermilion: createSharedMat(0xc63d2d, {
      map: umbrellaVermilionTex,
      roughness: 0.52,
      metalness: 0.04,
      side: THREE.DoubleSide
    }),
    umbrellaBamboo: createSharedMat(0x9b7238, { roughness: 0.72 }),
    umbrellaLacquer: createSharedMat(0x3a241b, { roughness: 0.48 })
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
 * contoured waist, and neatly tucked lower core overlapped by the swaying coat hem.
 * Evenly spaced in Y so garment textures align cleanly from collar (v=1) to hem (v=0).
 */
function createTorsoGeo(isFemale) {
  const profile = isFemale
    ? [
      [0.010, -0.050],
      [0.168, -0.040], // tucked inner base beneath animated coat hem
      [0.190, 0.025],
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
      [0.010, -0.048],
      [0.166, -0.038], // tucked inner base beneath animated coat hem
      [0.192, 0.028],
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
 * Flared lower jacket/blouse coat hem (衣摆) pivoted at waist-hip (torso y = 0.045)
 * for subtle secondary sway. UVs are remapped into [0.0, 0.15] so woven cloth grain,
 * floral calico print, and bottom hem stitching continue seamlessly without pockets.
 */
function createCoatHemGeo(isFemale) {
  const profile = isFemale
    ? [
      [0.186, -0.094], // subtle inward-turned hem lip for cloth thickness
      [0.214, -0.104],
      [0.220, -0.090],
      [0.208, -0.036],
      [0.192, 0.014]
    ]
    : [
      [0.182, -0.088],
      [0.206, -0.096],
      [0.212, -0.082],
      [0.202, -0.030],
      [0.195, 0.014]
    ];
  const geo = createOvalLatheGeo(profile, 20, 0.79);
  const uv = geo.attributes.uv;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, uv.getY(i) * 0.15);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/**
 * Builds a continuous skinned tubular BufferGeometry from one or more ring segments.
 * Each segment is `{ rings: [{ y, rx, rz?, zOffset?, v }], materialIndex }` ordered
 * from bottom to top (increasing y) for outward-facing counter-clockwise normals.
 * `weightFn(y)` returns `[w0, w1, w2]` for bones `[0, 1, 2]` (normalized to sum 1.0).
 */
function createSkinnedTubeGeo(segments, radialSegs, weightFn) {
  const positions = [];
  const uvs = [];
  const skinIndices = [];
  const skinWeights = [];
  const indices = [];
  const groups = [];
  const cols = radialSegs + 1;
  let baseVert = 0;

  for (const seg of segments) {
    const rings = seg.rings;
    const indexStart = indices.length;

    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const y = ring.y;
      const rx = Math.max(0.0015, ring.rx);
      const rz = Math.max(0.0015, ring.rz ?? ring.rx);
      const zOff = ring.zOffset || 0;
      const v = ring.v ?? (rings.length > 1 ? i / (rings.length - 1) : 0);

      const rawW = weightFn(y);
      let w0 = Math.max(0, rawW[0] || 0);
      let w1 = Math.max(0, rawW[1] || 0);
      let w2 = Math.max(0, rawW[2] || 0);
      const sum = w0 + w1 + w2;
      if (sum > 1e-6) {
        w0 /= sum;
        w1 /= sum;
        w2 /= sum;
      } else {
        w0 = 0;
        w1 = 1;
        w2 = 0;
      }

      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const a = u * Math.PI * 2;
        const x = rx * Math.sin(a);
        const z = zOff + rz * Math.cos(a);
        positions.push(x, y, z);
        uvs.push(u, v);
        skinIndices.push(0, 1, 2, 0);
        skinWeights.push(w0, w1, w2, 0);
      }
    }

    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = baseVert + i * cols + j;
        const b = baseVert + i * cols + (j + 1);
        const c = baseVert + (i + 1) * cols + (j + 1);
        const d = baseVert + (i + 1) * cols + j;
        indices.push(a, b, c);
        indices.push(a, c, d);
      }
    }

    const indexCount = indices.length - indexStart;
    groups.push({ start: indexStart, count: indexCount, materialIndex: seg.materialIndex ?? 0 });
    baseVert += rings.length * cols;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  if (groups.length > 1) {
    for (const g of groups) {
      geo.addGroup(g.start, g.count, g.materialIndex);
    }
  }
  geo.computeVertexNormals();
  return tagSharedGeo(geo);
}

/**
 * Continuous skinned trouser leg tube (hip -> thigh -> knee -> calf -> ankle cuff).
 * Local space origin is the hip bone (y = 0); knee bone is at y = -0.26.
 * Bones: 0 = bodyRoot, 1 = hip (leftLeg/rightLeg), 2 = knee (leftKnee/rightKnee).
 */
function createSkinnedLegGeo() {
  const rings = [
    { y: -0.474, rx: 0.002, v: 0.00 },
    { y: -0.468, rx: 0.054, v: 0.02 },
    { y: -0.438, rx: 0.056, v: 0.08 },
    { y: -0.400, rx: 0.058, v: 0.16 },
    { y: -0.360, rx: 0.060, v: 0.24 },
    { y: -0.325, rx: 0.061, v: 0.30 },
    { y: -0.300, rx: 0.062, v: 0.35 },
    { y: -0.280, rx: 0.063, zOffset: 0.002, v: 0.39 },
    { y: -0.260, rx: 0.065, zOffset: 0.004, v: 0.43 }, // knee center
    { y: -0.240, rx: 0.067, zOffset: 0.003, v: 0.47 },
    { y: -0.215, rx: 0.070, v: 0.52 },
    { y: -0.185, rx: 0.073, v: 0.58 },
    { y: -0.140, rx: 0.076, v: 0.67 },
    { y: -0.090, rx: 0.078, v: 0.77 },
    { y: -0.045, rx: 0.078, v: 0.86 },
    { y: -0.010, rx: 0.074, v: 0.93 },
    { y: 0.018, rx: 0.056, v: 0.98 },
    { y: 0.036, rx: 0.002, v: 1.00 }
  ];

  const legWeightFn = (y) => {
    const tKnee = smoothstep(-0.205, -0.315, y); // smooth ±0.055m transition around knee (-0.26)
    const wRoot = 0.35 * smoothstep(-0.02, 0.036, y); // gentle blend into bodyRoot at hip crown
    const wKnee = (1 - wRoot) * tKnee;
    const wHip = 1 - wRoot - wKnee;
    return [wRoot, wHip, wKnee];
  };

  return createSkinnedTubeGeo([{ rings, materialIndex: 0 }], 12, legWeightFn);
}

function armSkinWeightFn(y) {
  const tElbow = smoothstep(-0.152, -0.252, y); // smooth ±0.050m transition around elbow (-0.202)
  const wTorso = 0.30 * smoothstep(0.005, 0.054, y); // gentle blend into torsoPivot at shoulder dome
  const wElbow = (1 - wTorso) * tElbow;
  const wShoulder = 1 - wTorso - wElbow;
  return [wTorso, wShoulder, wElbow];
}

/**
 * Continuous skinned long-sleeve arm tube (shoulder cap -> upper arm -> elbow -> forearm -> wrist).
 * Local space origin is the shoulder bone (y = 0); elbow bone is at y = -0.202.
 * Bones: 0 = torsoPivot, 1 = shoulder (leftArm/rightArm), 2 = elbow (leftElbow/rightElbow).
 */
function createSkinnedArmLongGeo() {
  const rings = [
    { y: -0.376, rx: 0.002, v: 0.00 },
    { y: -0.365, rx: 0.040, v: 0.03 },
    { y: -0.335, rx: 0.043, v: 0.10 },
    { y: -0.300, rx: 0.046, v: 0.18 },
    { y: -0.265, rx: 0.048, v: 0.26 },
    { y: -0.235, rx: 0.049, v: 0.33 },
    { y: -0.218, rx: 0.050, v: 0.37 },
    { y: -0.202, rx: 0.050, zOffset: -0.002, v: 0.41 }, // elbow center
    { y: -0.185, rx: 0.051, v: 0.45 },
    { y: -0.165, rx: 0.052, v: 0.50 },
    { y: -0.130, rx: 0.054, v: 0.58 },
    { y: -0.085, rx: 0.056, v: 0.68 },
    { y: -0.040, rx: 0.059, v: 0.78 },
    { y: -0.005, rx: 0.060, v: 0.87 },
    { y: 0.025, rx: 0.050, v: 0.94 },
    { y: 0.045, rx: 0.030, v: 0.98 },
    { y: 0.054, rx: 0.002, v: 1.00 }
  ];
  return createSkinnedTubeGeo([{ rings, materialIndex: 0 }], 12, armSkinWeightFn);
}

/**
 * Continuous skinned short-sleeve arm tube using 2 material groups:
 * group 0 (materialIndex 0 = cloth sleeve): shoulder dome -> short sleeve cuff hem
 * group 1 (materialIndex 1 = skin): tucked upper bare arm -> elbow -> bare forearm -> wrist
 */
function createSkinnedArmShortGeo() {
  const skinRings = [
    { y: -0.378, rx: 0.002, v: 0.00 },
    { y: -0.366, rx: 0.034, v: 0.06 },
    { y: -0.330, rx: 0.038, v: 0.24 },
    { y: -0.290, rx: 0.041, v: 0.44 },
    { y: -0.252, rx: 0.042, v: 0.64 },
    { y: -0.226, rx: 0.043, v: 0.77 },
    { y: -0.202, rx: 0.043, zOffset: -0.002, v: 0.89 }, // bare elbow
    { y: -0.180, rx: 0.044, v: 1.00 }                  // tucked cleanly inside sleeve cuff
  ];
  const sleeveRings = [
    { y: -0.188, rx: 0.045, v: 0.00 }, // inner sleeve hem lip meeting skin
    { y: -0.194, rx: 0.053, v: 0.03 }, // outer short-sleeve hem
    { y: -0.165, rx: 0.054, v: 0.15 },
    { y: -0.125, rx: 0.055, v: 0.31 },
    { y: -0.080, rx: 0.057, v: 0.48 },
    { y: -0.040, rx: 0.060, v: 0.64 },
    { y: -0.005, rx: 0.060, v: 0.78 },
    { y: 0.025, rx: 0.050, v: 0.90 },
    { y: 0.045, rx: 0.030, v: 0.97 },
    { y: 0.054, rx: 0.002, v: 1.00 }
  ];
  return createSkinnedTubeGeo(
    [
      { rings: sleeveRings, materialIndex: 0 },
      { rings: skinRings, materialIndex: 1 }
    ],
    12,
    armSkinWeightFn
  );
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
 * 1960s-70s quilted rural winter cotton padded vest/jacket outer shell (棉袄/棉马甲外衬).
 * Tapers cleanly inside shoulder arm sockets to prevent arm-swing clipping.
 */
function createWinterVestGeo(isFemale) {
  const pad = 0.022;
  const profile = isFemale
    ? [
      [0.194 + pad, -0.018],
      [0.204 + pad, 0.040],
      [0.188 + pad, 0.115],
      [0.194 + pad, 0.195],
      [0.204 + pad, 0.285],
      [0.200 + pad, 0.355],
      [0.168 + pad, 0.415],
      [0.112 + pad, 0.456]
    ]
    : [
      [0.202 + pad, -0.018],
      [0.212 + pad, 0.045],
      [0.204 + pad, 0.120],
      [0.212 + pad, 0.205],
      [0.220 + pad, 0.295],
      [0.214 + pad, 0.365],
      [0.178 + pad, 0.422],
      [0.118 + pad, 0.460]
    ];
  return createOvalLatheGeo(profile, 20, 0.84);
}

/**
 * Layered Jianghuai woven palm/rice-straw rain cloak (蓑衣) shoulder cape with subtle
 * shaggy bottom-edge thatch flutes.
 */
function createRainCloakLayerGeo(profilePts, scaleZ = 0.86, fluteAmp = 0.012, radialSegs = 22) {
  const geo = createOvalLatheGeo(profilePts, radialSegs, scaleZ);
  const minY = profilePts[0][1];
  const maxY = profilePts[profilePts.length - 1][1];
  const span = Math.max(0.01, maxY - minY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lowerFactor = 1 - Math.max(0, Math.min(1, (y - minY) / span));
    if (lowerFactor > 0.2) {
      const ang = Math.atan2(z, x);
      const flute = Math.sin(ang * 11) * fluteAmp * lowerFactor * lowerFactor;
      const r = Math.hypot(x, z) || 1;
      pos.setX(i, x + (x / r) * flute);
      pos.setZ(i, z + (z / r) * flute);
      pos.setY(i, y + Math.cos(ang * 11) * fluteAmp * 0.45 * lowerFactor * lowerFactor);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Traditional 16-rib Jianghuai oiled-paper umbrella canopy (桐油黄/朱红竹骨油纸伞).
 */
function createUmbrellaCanopyGeo() {
  const profile = [
    [0.585, 0.825],
    [0.485, 0.874],
    [0.345, 0.925],
    [0.188, 0.968],
    [0.056, 0.994],
    [0.004, 1.002]
  ];
  return createOvalLatheGeo(profile, 16, 1.0);
}

/**
 * Module-level cached shared geometries for all sculpted body parts, hair, hats, accessories, and tools.
 */
function getCharacterGeometries() {
  if (cachedGeos) return cachedGeos;

  // Curved organic braid paths — rooted at (0, 0, 0) for secondary swing pivots!
  const makeTwinBraidGeo = (side) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.037, -0.080, -0.013),
      new THREE.Vector3(side * 0.047, -0.173, 0.010),
      new THREE.Vector3(side * 0.030, -0.260, 0.043)
    ]);
    return createTaperedTubeGeo(
      curve,
      12,
      (t) => (0.044 * (1 - 0.42 * t)) * (1 + 0.12 * Math.sin(t * Math.PI * 7)),
      8
    );
  };

  const singleBraidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, -0.090, -0.036),
    new THREE.Vector3(-0.012, -0.190, -0.044),
    new THREE.Vector3(0.006, -0.290, -0.033)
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

  // Draped shoulder towel (搭肩毛巾): rigid upper neck arch + pivot-rooted hanging ends
  const towelArchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.128, 0.345, 0.155),
    new THREE.Vector3(-0.118, 0.478, 0.038),
    new THREE.Vector3(0, 0.502, -0.118),
    new THREE.Vector3(0.118, 0.478, 0.038),
    new THREE.Vector3(0.128, 0.345, 0.155)
  ]);

  const makeTowelEndGeo = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.006, 0),
      new THREE.Vector3(-side * 0.006, -0.075, 0.010),
      new THREE.Vector3(-side * 0.013, -0.150, 0.017)
    ]);
    return createTaperedTubeGeo(c, 8, (t) => 0.031 - 0.003 * t, 7);
  };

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

  // Towel-wrap tucked side knot loops (rooted at (0, 0, 0) for secondary tail pivot)
  const makeKnotLoop = (side) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.070, 0.060, -0.023),
      new THREE.Vector3(side * 0.042, -0.008, -0.010),
      new THREE.Vector3(side * 0.056, -0.026, -0.006)
    ]);
    return createTaperedTubeGeo(c, 8, (t) => 0.022 + 0.015 * Math.sin(t * Math.PI), 6);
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

  // Contoured linen apron upper bib (rigid) + lower skirt flap (pivoted at y = 0.115 for secondary sway)
  const apronBibGeo = createOvalLatheGeo([
    [0.190, 0.105],
    [0.187, 0.145],
    [0.185, 0.225],
    [0.194, 0.335]
  ], 14, 0.82, Math.PI * 0.72, Math.PI * 0.56);

  const apronSkirtGeo = createOvalLatheGeo([
    [0.226, -0.165],
    [0.212, -0.095],
    [0.200, -0.035],
    [0.192, 0.005]
  ], 14, 0.82, Math.PI * 0.70, Math.PI * 0.60);

  // Sculpted rounded satchel bag
  const satchelBagGeo = createOvalLatheGeo([
    [0.002, -0.105],
    [0.082, -0.095],
    [0.096, -0.035],
    [0.094, 0.055],
    [0.080, 0.098],
    [0.002, 0.104]
  ], 14, 0.56);

  // Low-cost circular ground contact shadow disk (lies flat in XZ plane)
  const contactShadowGeo = new THREE.CircleGeometry(0.28, 16);
  contactShadowGeo.rotateX(-Math.PI * 0.5);
  tagSharedGeo(contactShadowGeo);

  cachedGeos = {
    // Continuous skinned limbs & rigid terminal cuffs/shoes/hands
    legSkinned: createSkinnedLegGeo(),
    armLongSkinned: createSkinnedArmLongGeo(),
    armShortSkinned: createSkinnedArmShortGeo(),
    contactShadow: contactShadowGeo,

    legCuff: tagSharedGeo(new THREE.TorusGeometry(0.059, 0.013, 6, 12)),
    ankle: tagSharedGeo(new THREE.CylinderGeometry(0.042, 0.038, 0.058, 8)),
    shoeSole: createShoeSoleGeo(),
    shoeUpper: createShoeUpperGeo(),

    // Sculpted torsos, swaying coat hems, collars & vests
    torsoMale: createTorsoGeo(false),
    torsoFemale: createTorsoGeo(true),
    coatHemMale: createCoatHemGeo(false),
    coatHemFemale: createCoatHemGeo(true),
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
    apronBib: apronBibGeo,
    apronSkirt: apronSkirtGeo,
    apronTieBow: createTaperedTubeGeo(bowLoopCurve, 14, () => 0.015, 6),

    // Organic torso accessories
    towelNeckArch: createTaperedTubeGeo(towelArchCurve, 16, (t) => 0.029 + 0.007 * Math.sin(t * Math.PI), 7),
    towelEndL: makeTowelEndGeo(1),
    towelEndR: makeTowelEndGeo(-1),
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

    // Rigid arm cuff & soft sculpted hands
    sleeveCuff: tagSharedGeo(new THREE.TorusGeometry(0.049, 0.011, 6, 10)),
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
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.032, -0.070, -0.033),
        new THREE.Vector3(0.055, -0.143, -0.047)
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
    basketArch: tagSharedGeo(new THREE.TorusGeometry(0.160, 0.013, 5, 12, Math.PI)),

    // Seasonal & weather gear (pooled shared geometries)
    winterVestMale: createWinterVestGeo(false),
    winterVestFemale: createWinterVestGeo(true),
    winterLapelCollar: createOvalLatheGeo(
      [
        [0.146, 0.432],
        [0.142, 0.464],
        [0.126, 0.492],
        [0.106, 0.496]
      ],
      16,
      0.88,
      -Math.PI * 0.74,
      Math.PI * 1.48
    ),
    winterScarfRing: tagSharedGeo(new THREE.TorusGeometry(0.114, 0.029, 8, 18)),
    winterScarfDrape: createTaperedTubeGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.042, 0.464, 0.132),
        new THREE.Vector3(0.064, 0.376, 0.186),
        new THREE.Vector3(0.056, 0.278, 0.190)
      ]),
      8,
      (t) => 0.028 * (1 - 0.18 * t),
      7
    ),
    rainCloakLower: createRainCloakLayerGeo(
      [
        [0.274, 0.042],
        [0.264, 0.125],
        [0.252, 0.215],
        [0.234, 0.305]
      ],
      0.86,
      0.014,
      22
    ),
    rainCloakUpper: createRainCloakLayerGeo(
      [
        [0.292, 0.256],
        [0.276, 0.326],
        [0.246, 0.394],
        [0.184, 0.444],
        [0.116, 0.468]
      ],
      0.86,
      0.011,
      22
    ),
    rainCloakCollar: tagSharedGeo(new THREE.TorusGeometry(0.116, 0.016, 6, 16)),
    umbrellaShaft: tagSharedGeo(new THREE.CylinderGeometry(0.010, 0.012, 0.98, 6)),
    umbrellaHandle: tagSharedGeo(new THREE.CylinderGeometry(0.017, 0.016, 0.11, 7)),
    umbrellaCanopy: createUmbrellaCanopyGeo(),
    umbrellaFinial: tagSharedGeo(new THREE.CylinderGeometry(0.012, 0.022, 0.042, 7)),
    umbrellaHub: tagSharedGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 7)),
    umbrellaStretcher: createOvalLatheGeo(
      [
        [0.220, 0.896],
        [0.024, 0.785]
      ],
      8,
      1.0
    )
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
  if (opts.lodDetail) {
    opts.lodDetail.push(m);
  }
  return m;
}

function createSecondaryPivot(parent, x, y, z, secondaryList, spec, initRot = null) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  if (initRot) {
    pivot.rotation.set(initRot.x || 0, initRot.y || 0, initRot.z || 0);
  }
  pivot.userData.restRot = pivot.rotation.clone();
  parent.add(pivot);
  secondaryList.push({
    pivot,
    kind: spec.kind,
    stiffness: spec.stiffness,
    damping: spec.damping,
    maxAngle: spec.maxAngle,
    mass: spec.mass
  });
  return pivot;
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
 * Continuous skinned 2-bone leg: hipBone -> kneeBone + rigid cuff, ankle, cloth shoe & IK foot marker.
 * Hip bone at y = 0.58; knee bone at y = -0.26; shoe sole bottom & footMarker at local y = -0.320 -> world y = 0.000!
 */
function buildSkinnedLegRig(root, bodyRoot, sideName, hipX, geos, pal, pantsMat, skinMat) {
  const hipBone = new THREE.Bone();
  hipBone.name = `${sideName}Leg`;
  hipBone.position.set(hipX, 0.58, 0);
  bodyRoot.add(hipBone);

  const kneeBone = new THREE.Bone();
  kneeBone.name = `${sideName}Knee`;
  kneeBone.position.set(0, -0.26, 0);
  hipBone.add(kneeBone);

  // Rigid lower cuff, ankle, and rounded cloth shoe (千层底布鞋) resting strictly at local y = -0.320 (world y = 0.000)
  addPart(kneeBone, geos.legCuff, pal.whiteCloth, 0, -0.208, 0, { rx: Math.PI * 0.5 });
  addPart(kneeBone, geos.ankle, skinMat, 0, -0.244, 0);
  addPart(kneeBone, geos.shoeSole, pal.shoeSole, 0, -0.320, 0);
  addPart(kneeBone, geos.shoeUpper, pal.shoe, 0, -0.302, 0);

  // Ground-contact IK marker at exact shoe sole bottom
  const footMarker = new THREE.Object3D();
  footMarker.name = `${sideName}Foot`;
  footMarker.position.set(0, -0.320, 0);
  kneeBone.add(footMarker);

  // Continuous skinned trouser tube (bound after root.updateMatrixWorld(true) in unit rotation)
  const legMesh = new THREE.SkinnedMesh(geos.legSkinned, pantsMat);
  legMesh.name = `${sideName}LegMesh`;
  legMesh.position.set(hipX, 0.58, 0);
  legMesh.frustumCulled = false;
  legMesh.castShadow = false;
  legMesh.receiveShadow = false;
  root.add(legMesh);

  return {
    hipBone,
    kneeBone,
    footMarker,
    legMesh,
    bones: [bodyRoot, hipBone, kneeBone]
  };
}

/**
 * Continuous skinned 2-bone arm: shoulderBone -> elbowBone + rigid cuff & soft sculpted hand.
 * Bones remain at unit rotation until skeleton binding; default relaxed pose is applied post-bind.
 */
function buildSkinnedArmRig(
  root,
  torsoPivot,
  sideName,
  shoulderX,
  geos,
  pal,
  sleeveMat,
  cuffMat,
  skinMat,
  longSleeve,
  sideSign,
  lodDetail
) {
  const shoulderBone = new THREE.Bone();
  shoulderBone.name = `${sideName}Arm`;
  shoulderBone.position.set(shoulderX, 0.415, 0);
  torsoPivot.add(shoulderBone);

  const elbowBone = new THREE.Bone();
  elbowBone.name = `${sideName}Elbow`;
  elbowBone.position.set(0, -0.202, 0);
  shoulderBone.add(elbowBone);

  if (longSleeve) {
    addPart(elbowBone, geos.sleeveCuff, cuffMat, 0, -0.158, 0, {
      rx: Math.PI * 0.5,
      sx: 0.90,
      sy: 0.90,
      sz: 0.90
    });
  } else {
    addPart(shoulderBone, geos.sleeveCuff, cuffMat, 0, -0.184, 0, { rx: Math.PI * 0.5 });
  }

  // Soft sculpted hand with subtle thumb silhouette (thumb listed in LOD details)
  addPart(elbowBone, geos.handPalm, skinMat, 0, -0.188, 0.008, { sx: 0.88, sy: 1.05, sz: 0.95 });
  addPart(elbowBone, geos.handThumb, skinMat, -sideSign * 0.030, -0.182, 0.032, {
    rx: 0.55,
    rz: sideSign * 0.45,
    lodDetail
  });

  // Continuous skinned arm tube (long sleeve single-mat or short sleeve 2-material-group)
  const armGeo = longSleeve ? geos.armLongSkinned : geos.armShortSkinned;
  const armMat = longSleeve ? sleeveMat : [sleeveMat, skinMat];
  const armMesh = new THREE.SkinnedMesh(armGeo, armMat);
  armMesh.name = `${sideName}ArmMesh`;
  armMesh.position.set(shoulderX, 0.57 + 0.415, 0);
  armMesh.frustumCulled = false;
  armMesh.castShadow = false;
  armMesh.receiveShadow = false;
  root.add(armMesh);

  return {
    shoulderBone,
    elbowBone,
    armMesh,
    bones: [torsoPivot, shoulderBone, elbowBone]
  };
}

/**
 * Attaches held working tool to the rightElbow hand socket at a natural working grip angle.
 * Registers hanging bucket / bamboo basket pivots into `secondaryList`.
 */
function attachToolToElbow(rightElbow, tool, geos, pal, secondaryList, lodDetail) {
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
    const hang = createSecondaryPivot(
      toolGroup,
      -0.02,
      -0.04,
      0.02,
      secondaryList,
      { kind: 'hang', stiffness: 18, damping: 3.6, maxAngle: 0.45, mass: 1.4 },
      { x: 0.28 } // Counter-rotate against elbow bend so bucket hangs plumb
    );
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
    addPart(board, geos.pencil, pal.toolWood, 0.072, 0.02, 0.026, { rz: 0.22, lodDetail });
  } else if (tool === 'basket') {
    const basket = createSecondaryPivot(
      toolGroup,
      -0.03,
      -0.04,
      0.03,
      secondaryList,
      { kind: 'hang', stiffness: 20, damping: 4.0, maxAngle: 0.42, mass: 1.1 },
      { x: 0.28 }
    );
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

function addOutfitDetails(torsoPivot, style, isFemale, outfitTexMat, baseTorsoMat, pantsMat, geos, pal, secondaryList, lodDetail) {
  // Flared coat / tunic hem with subtle secondary sway (all non-overalls outfits)
  if (style !== 'work_overalls') {
    const hemPivot = createSecondaryPivot(torsoPivot, 0, 0.045, 0, secondaryList, {
      kind: 'hem',
      stiffness: 30,
      damping: 6.0,
      maxAngle: 0.22,
      mass: 0.70
    });
    const hemGeo = isFemale ? geos.coatHemFemale : geos.coatHemMale;
    addPart(hemPivot, hemGeo, baseTorsoMat, 0, 0, 0);
  }

  if (style === 'cotton_vest') {
    const vestGeo = isFemale ? geos.vestFemale : geos.vestMale;
    addPart(torsoPivot, vestGeo, outfitTexMat, 0, 0, 0);
    for (const by of [0.34, 0.25, 0.16]) {
      addPart(torsoPivot, geos.tinyButton, pal.whiteCloth, 0, by, isFemale ? 0.158 : 0.172, { lodDetail });
    }
  } else if (style === 'work_overalls') {
    addPart(torsoPivot, geos.overallStrapL, pantsMat, 0, 0, 0);
    addPart(torsoPivot, geos.overallStrapR, pantsMat, 0, 0, 0);
    for (const sx of [-0.092, 0.092]) {
      addPart(torsoPivot, geos.tinyButton, pal.buckle, sx, 0.315, 0.164, { lodDetail });
    }
  } else if (style === 'tech_shirt') {
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01);
    addPart(torsoPivot, geos.collarFlap, pal.whiteCloth, 0, 0.458, 0.01, { sx: -1 });
  } else if (style === 'apron_tunic') {
    addPart(torsoPivot, geos.apronBib, pal.apronCloth, 0, 0, 0);
    const apronSkirtPivot = createSecondaryPivot(torsoPivot, 0, 0.115, 0, secondaryList, {
      kind: 'hem',
      stiffness: 24,
      damping: 5.0,
      maxAngle: 0.28,
      mass: 0.55
    });
    addPart(apronSkirtPivot, geos.apronSkirt, pal.apronCloth, 0, 0, 0);
    addPart(torsoPivot, geos.apronTieBow, pal.apronCloth, 0, 0.105, -0.162, {
      sx: 1.5,
      sy: 1.5,
      sz: 1.2,
      lodDetail
    });
  } else if (style === 'mao_jacket') {
    for (const by of [0.36, 0.27, 0.18]) {
      addPart(torsoPivot, geos.tinyButton, pal.button, 0, by, isFemale ? 0.150 : 0.166, { lodDetail });
    }
  }
  // 'floral_blouse' carries its rich woven calico print + diagonal 斜襟 piping in the Cloth CanvasTexture
}

function addTorsoAccessory(torsoPivot, accessory, geos, pal, secondaryList, lodDetail) {
  if (accessory === 'red_scarf') {
    addPart(torsoPivot, geos.scarfCollar, pal.redRibbon, 0, 0.468, 0.01, { rx: Math.PI * 0.52 });
    addPart(torsoPivot, geos.scarfBib, pal.redRibbon, 0, 0.455, 0.135, { rx: -0.18 });
    const leftTailPivot = createSecondaryPivot(torsoPivot, -0.008, 0.435, 0.148, secondaryList, {
      kind: 'tail',
      stiffness: 28,
      damping: 4.6,
      maxAngle: 0.40,
      mass: 0.42
    });
    addPart(leftTailPivot, geos.scarfTail, pal.redRibbon, 0, 0, 0, { sx: -1 });
    const rightTailPivot = createSecondaryPivot(torsoPivot, 0.008, 0.435, 0.148, secondaryList, {
      kind: 'tail',
      stiffness: 26,
      damping: 4.5,
      maxAngle: 0.40,
      mass: 0.44
    });
    addPart(rightTailPivot, geos.scarfTail, pal.redRibbon, 0, 0, 0);
  } else if (accessory === 'towel_neck') {
    // Organic draped cotton towel over shoulders + independent swaying front ends (搭肩毛巾)
    addPart(torsoPivot, geos.towelNeckArch, pal.whiteCloth, 0, 0, 0);
    const rightEndPivot = createSecondaryPivot(torsoPivot, -0.128, 0.345, 0.155, secondaryList, {
      kind: 'tail',
      stiffness: 26,
      damping: 5.0,
      maxAngle: 0.36,
      mass: 0.60
    });
    addPart(rightEndPivot, geos.towelEndR, pal.whiteCloth, 0, 0, 0);
    addPart(rightEndPivot, geos.towelStripe, pal.redRibbon, 0.010, -0.120, 0.015, { rx: Math.PI * 0.5, lodDetail });

    const leftEndPivot = createSecondaryPivot(torsoPivot, 0.128, 0.345, 0.155, secondaryList, {
      kind: 'tail',
      stiffness: 25,
      damping: 4.9,
      maxAngle: 0.36,
      mass: 0.62
    });
    addPart(leftEndPivot, geos.towelEndL, pal.whiteCloth, 0, 0, 0);
    addPart(leftEndPivot, geos.towelStripe, pal.redRibbon, -0.010, -0.120, 0.015, { rx: Math.PI * 0.5, lodDetail });
  } else if (accessory === 'satchel') {
    // Contoured curved strap + swinging canvas bag pivoted at top strap attachment on left hip (+X)
    addPart(torsoPivot, geos.satchelStrap, pal.satchelStrap, 0, 0, 0);
    const bagPivot = createSecondaryPivot(torsoPivot, 0.212, 0.172, 0.005, secondaryList, {
      kind: 'bag',
      stiffness: 22,
      damping: 4.5,
      maxAngle: 0.34,
      mass: 1.2
    });
    addPart(bagPivot, geos.satchelBag, pal.satchelCanvas, 0, -0.090, 0, { ry: Math.PI * 0.5 });
  }
}

function addHairStyle(headGroup, hairStyle, hairMat, hat, geos, pal, secondaryList, lodDetail) {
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
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032, { lodDetail });
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032, { lodDetail });
  } else if (hairStyle === 'side_part') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, 0);
    addPart(headGroup, geos.sideburnLock, hairMat, -0.184, 0.212, 0.032, { lodDetail });
    addPart(headGroup, geos.sideburnLock, hairMat, 0.184, 0.212, 0.032, { lodDetail });
  } else if (hairStyle === 'twin_braids') {
    // Organic sweeping curved bangs + dual swinging pigtails with red ribbon bows
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0);
    for (const side of [-1, 1]) {
      const braidPivot = createSecondaryPivot(headGroup, side * 0.175, 0.205, -0.055, secondaryList, {
        kind: 'braid',
        stiffness: 26,
        damping: 5.2,
        maxAngle: 0.42,
        mass: 0.85
      });
      addPart(braidPivot, side > 0 ? geos.twinBraidL : geos.twinBraidR, hairMat, 0, 0, 0);
      addPart(braidPivot, geos.ribbonBow, pal.redRibbon, side * 0.037, -0.230, 0.035, {
        rz: side * 0.22,
        lodDetail
      });
      addPart(braidPivot, geos.ribbonKnot, pal.redRibbon, side * 0.037, -0.230, 0.043, { lodDetail });
    }
  } else if (hairStyle === 'single_braid') {
    addPart(headGroup, geos.archBangs, hairMat, 0, 0.004, -0.004, { sx: 0.96 });
    const braidPivot = createSecondaryPivot(headGroup, 0, 0.185, -0.182, secondaryList, {
      kind: 'braid',
      stiffness: 22,
      damping: 4.8,
      maxAngle: 0.45,
      mass: 1.0
    });
    addPart(braidPivot, geos.singleBraid, hairMat, 0, 0, 0);
    addPart(braidPivot, geos.ribbonBow, pal.redRibbon, 0.004, -0.257, -0.046, { lodDetail });
    addPart(braidPivot, geos.ribbonKnot, pal.redRibbon, 0.004, -0.257, -0.054, { lodDetail });
  } else if (hairStyle === 'bun') {
    addPart(headGroup, geos.sideSweepFringe, hairMat, 0, 0.004, -0.006, { sx: 0.92, sy: 0.85, sz: 0.90 });
    const bunY = wearingTightCap ? 0.205 : 0.258;
    addPart(headGroup, geos.hairBun, hairMat, 0, bunY, -0.208);
    addPart(headGroup, geos.hairpin, pal.woodPin, 0, bunY + 0.008, -0.218, { rz: 0.72, lodDetail });
    addPart(headGroup, geos.hairpinBead, pal.redRibbon, 0.075, bunY + 0.082, -0.218, { lodDetail });
  } else if (hairStyle === 'bob') {
    // Smooth enveloping curved chin-length bob + sweeping curved bangs
    addPart(headGroup, geos.bobShell, hairMat, 0, 0, 0);
    addPart(headGroup, geos.archBangs, hairMat, 0, 0, 0.004);
  }
}

function addHeadwear(headGroup, hat, geos, pal, secondaryList, lodDetail) {
  if (!hat || hat === 'none') return;

  if (hat === 'straw_conical') {
    // Gracefully curved flared woven bamboo hat (斗笠) + swaying chin cord
    addPart(headGroup, geos.strawConical, pal.bambooHat, 0, 0.355, -0.006, { castShadow: true });
    addPart(headGroup, geos.strawConicalInner, pal.hatBand, 0, 0.362, -0.006, { rx: Math.PI * 0.5, lodDetail });
    const cordPivot = createSecondaryPivot(headGroup, 0, 0.228, 0.012, secondaryList, {
      kind: 'cord',
      stiffness: 20,
      damping: 4.2,
      maxAngle: 0.35,
      mass: 0.35
    });
    addPart(cordPivot, geos.strawConicalCord, pal.hatBand, 0, 0, 0, { rx: Math.PI });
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
    addPart(cap, geos.redStar, pal.redRibbon, 0, 0.068, 0.214, { lodDetail });
  } else if (hat === 'blue_worker_cap') {
    // Soft rounded blue worker cap + curved visor (蓝布工帽)
    const cap = new THREE.Group();
    cap.position.set(0, 0.320, -0.006);
    cap.rotation.x = -0.08;
    headGroup.add(cap);
    addPart(cap, geos.workerCapCrown, pal.blueWorkerCap, 0, 0, 0, { castShadow: true });
    addPart(cap, geos.curvedVisor, pal.capVisor, 0, 0.014, 0.168, { rx: 0.16 });
  } else if (hat === 'towel_wrap') {
    // Iconic knotted white farmer headcloth with fluttering side knot loops (白羊肚手巾)
    addPart(headGroup, geos.towelWrapBand, pal.whiteCloth, 0, 0.356, -0.004, { rx: Math.PI * 0.52, castShadow: true });
    addPart(headGroup, geos.towelWrapTop, pal.whiteCloth, 0, 0.012, -0.004);
    for (const side of [-1, 1]) {
      const knotPivot = createSecondaryPivot(headGroup, side * 0.095, 0.365, 0.155, secondaryList, {
        kind: 'tail',
        stiffness: 32,
        damping: 5.5,
        maxAngle: 0.30,
        mass: 0.45
      });
      addPart(knotPivot, side > 0 ? geos.towelKnotL : geos.towelKnotR, pal.whiteCloth, 0, 0, 0);
    }
  } else if (hat === 'red_kerchief') {
    // Soft draped calico headscarf framing the face + fluttering rear tails (红花头巾)
    addPart(headGroup, geos.kerchiefShell, pal.redKerchief, 0, 0.006, -0.006, { castShadow: true });
    const leftTailPivot = createSecondaryPivot(headGroup, 0.006, 0.145, -0.185, secondaryList, {
      kind: 'tail',
      stiffness: 24,
      damping: 4.5,
      maxAngle: 0.44,
      mass: 0.50
    });
    addPart(leftTailPivot, geos.kerchiefTail, pal.redKerchief, 0, 0, 0);
    const rightTailPivot = createSecondaryPivot(headGroup, -0.006, 0.145, -0.185, secondaryList, {
      kind: 'tail',
      stiffness: 23,
      damping: 4.4,
      maxAngle: 0.44,
      mass: 0.52
    });
    addPart(rightTailPivot, geos.kerchiefTail, pal.redKerchief, 0, 0, 0, { sx: -1 });
  }
}

/**
 * Pre-attaches lightweight default-hidden (visible = false) seasonal & weather gear
 * groups onto existing bones (torsoPivot / headGroup), using strictly pooled shared
 * geometries and materials (sharedVillagerGeo / sharedVillagerMat).
 */
function addWeatherGear(torsoPivot, headGroup, app, isFemale, villager, idx, geos, pal, lodDetail) {
  const idTail = villager?.id ? villager.id.charCodeAt(villager.id.length - 1) : 0;
  const styleBit = Math.abs((idx | 0) + idTail) & 1;

  // 1. Winter quilted cotton vest/coat shell + plush fleece lapel + warm knit scarf
  const winterGroup = new THREE.Group();
  winterGroup.name = 'weatherWinterGear';
  winterGroup.visible = false;
  torsoPivot.add(winterGroup);

  const winterCoatMat = isFemale
    ? (styleBit === 0 ? pal.winterCoatMaroon : pal.winterCoatIndigo)
    : (styleBit === 0 ? pal.winterCoatIndigo : pal.winterCoatOlive);
  const winterScarfMat = styleBit === 0 ? pal.winterScarfRed : pal.winterScarfOchre;

  addPart(winterGroup, isFemale ? geos.winterVestFemale : geos.winterVestMale, winterCoatMat, 0, 0, 0);
  addPart(winterGroup, geos.winterLapelCollar, pal.winterFleece, 0, 0, 0);
  addPart(winterGroup, geos.winterScarfRing, winterScarfMat, 0, 0.476, 0.008, { rx: Math.PI * 0.51 });
  addPart(winterGroup, geos.winterScarfDrape, winterScarfMat, 0, 0, 0, { lodDetail });

  // 2. Jianghuai woven palm/rice-straw rain cloak (蓑衣肩披)
  const rainCloakGroup = new THREE.Group();
  rainCloakGroup.name = 'weatherRainCloak';
  rainCloakGroup.visible = false;
  torsoPivot.add(rainCloakGroup);

  addPart(rainCloakGroup, geos.rainCloakLower, pal.rainCloakStraw, 0, 0, 0);
  addPart(rainCloakGroup, geos.rainCloakUpper, pal.rainCloakStraw, 0, 0, 0);
  addPart(rainCloakGroup, geos.rainCloakCollar, pal.hatBand, 0, 0.468, 0.004, { rx: Math.PI * 0.5, lodDetail });

  // 3. Rain temporary bamboo conical hat (斗笠) — mounted ONLY when original hat === 'none'
  let rainHatGroup = null;
  if (app.hat === 'none') {
    rainHatGroup = new THREE.Group();
    rainHatGroup.name = 'weatherRainHat';
    rainHatGroup.visible = false;
    headGroup.add(rainHatGroup);

    addPart(rainHatGroup, geos.strawConical, pal.bambooHat, 0, 0.355, -0.006);
    addPart(rainHatGroup, geos.strawConicalInner, pal.hatBand, 0, 0.362, -0.006, { rx: Math.PI * 0.5, lodDetail });
  }

  // 4. Traditional Jianghuai tung-oil / vermilion bamboo-ribbed oil-paper umbrella (油纸伞)
  // Mounted on torsoPivot at left-hand holding socket, tilted gracefully overhead without tool conflict
  const umbrellaGroup = new THREE.Group();
  umbrellaGroup.name = 'weatherUmbrella';
  umbrellaGroup.position.set(0.205, 0.22, 0.275);
  umbrellaGroup.rotation.set(-0.20, 0, 0.21);
  umbrellaGroup.userData.restRot = umbrellaGroup.rotation.clone();
  umbrellaGroup.visible = false;
  torsoPivot.add(umbrellaGroup);

  const canopyMat = styleBit === 0 ? pal.umbrellaTung : pal.umbrellaVermilion;
  addPart(umbrellaGroup, geos.umbrellaShaft, pal.umbrellaBamboo, 0, 0.48, 0);
  addPart(umbrellaGroup, geos.umbrellaHandle, pal.umbrellaLacquer, 0, 0.01, 0);
  addPart(umbrellaGroup, geos.umbrellaCanopy, canopyMat, 0, 0, 0);
  addPart(umbrellaGroup, geos.umbrellaFinial, pal.umbrellaLacquer, 0, 1.012, 0, { lodDetail });
  addPart(umbrellaGroup, geos.umbrellaHub, pal.umbrellaBamboo, 0, 0.785, 0, { lodDetail });
  addPart(umbrellaGroup, geos.umbrellaStretcher, pal.umbrellaBamboo, 0, 0, 0, { lodDetail });

  return {
    winterGroup,
    rainCloakGroup,
    rainHatGroup,
    umbrellaGroup
  };
}

/**
 * Builds a refined, storybook-sculpted, skinned-mesh 3D villager (~1.58m tall at scale 1.0)
 * with 11-bone hierarchy, continuous smoothstep-skinned limbs, secondary motion pivots,
 * blinking/expressive face rig, LOD detail list, ground contact shadow, and IK foot markers.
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
  const baseExpression = VALID_EXPRESSIONS.has(app.expression) ? app.expression : 'smile';
  const hasMustache = app.accessory === 'mustache';
  const faceMat = getFaceMaterial(
    app.skin,
    baseExpression,
    gender,
    ageGroup,
    hasMustache,
    app.hairColor,
    false
  );

  const secondary = [];
  const lodDetail = [];

  // Keep root at identity scale until after SkinnedMesh.bind() so bind poses are clean & unscaled
  const root = new THREE.Group();

  // Ground contact shadow disk directly under root so squats on bodyRoot keep shadow planted
  const contactShadow = addPart(root, geos.contactShadow, getContactShadowMaterial(), 0, 0.006, 0);
  contactShadow.name = 'contactShadow';

  // Body root bone allows knee-bend squat lowering while keeping shoes grounded at y = 0.000
  const bodyRoot = new THREE.Bone();
  bodyRoot.name = 'bodyRoot';
  root.add(bodyRoot);

  // 1. Continuous Skinned 2-Bone Legs (hips at y = 0.58; knees at -0.26; soles at -0.32 -> y = 0.000)
  const hipX = isFemale ? 0.088 : 0.096;
  const leftLegBuilt = buildSkinnedLegRig(root, bodyRoot, 'left', hipX, geos, pal, pantsMat, skinMat);
  const leftLeg = leftLegBuilt.hipBone;
  const leftKnee = leftLegBuilt.kneeBone;

  const rightLegBuilt = buildSkinnedLegRig(root, bodyRoot, 'right', -hipX, geos, pal, pantsMat, skinMat);
  const rightLeg = rightLegBuilt.hipBone;
  const rightKnee = rightLegBuilt.kneeBone;

  // 2. Sculpted Tailored Torso Bone (pivoted at waist y = 0.57 inside bodyRoot)
  const torsoPivot = new THREE.Bone();
  torsoPivot.name = 'torsoPivot';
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
    addPart(torsoPivot, geos.beltBuckle, pal.buckle, 0, 0.105, isFemale ? 0.146 : 0.162, { lodDetail });
  }

  addOutfitDetails(
    torsoPivot,
    app.outfitStyle,
    isFemale,
    clothMat,
    baseTorsoMat,
    pantsMat,
    geos,
    pal,
    secondary,
    lodDetail
  );
  addTorsoAccessory(torsoPivot, app.accessory, geos, pal, secondary, lodDetail);

  // 3. Continuous Skinned 2-Bone Arms (tucked organically into rounded shoulders)
  // Facing +Z: anatomical left is +X, anatomical right is -X.
  const shoulderX = isFemale ? 0.198 : 0.214;
  const sleeveBaseMat = app.outfitStyle === 'cotton_vest' || app.outfitStyle === 'work_overalls'
    ? pal.whiteCloth
    : (pal.outfit[app.outfitColor] || pal.outfit.indigo_blue);
  const cuffMat = app.outfitStyle === 'mao_jacket' ? sleeveBaseMat : pal.whiteCloth;
  const longSleeve = app.outfitStyle === 'mao_jacket' || app.outfitStyle === 'floral_blouse';

  const leftArmBuilt = buildSkinnedArmRig(
    root,
    torsoPivot,
    'left',
    shoulderX,
    geos,
    pal,
    sleeveBaseMat,
    cuffMat,
    skinMat,
    longSleeve,
    1,
    lodDetail
  );
  const leftArm = leftArmBuilt.shoulderBone;
  const leftElbow = leftArmBuilt.elbowBone;

  const rightArmBuilt = buildSkinnedArmRig(
    root,
    torsoPivot,
    'right',
    -shoulderX,
    geos,
    pal,
    sleeveBaseMat,
    cuffMat,
    skinMat,
    longSleeve,
    -1,
    lodDetail
  );
  const rightArm = rightArmBuilt.shoulderBone;
  const rightElbow = rightArmBuilt.elbowBone;

  if (mode === 'work') {
    attachToolToElbow(rightElbow, app.tool, geos, pal, secondary, lodDetail);
  }

  // 4. Sculpted Head Bone with Blinking/Expressive Face Rig (pivoted at neck y = 0.515 inside torsoPivot)
  const headGroup = new THREE.Bone();
  headGroup.name = 'headGroup';
  headGroup.position.set(0, 0.515, 0);
  torsoPivot.add(headGroup);

  addPart(headGroup, geos.neck, skinMat, 0, 0.032, 0);
  const headMesh = addPart(headGroup, geos.sculptedHead, faceMat, 0, 0, 0, { castShadow: true });
  addPart(headGroup, geos.ear, skinMat, -0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78, lodDetail });
  addPart(headGroup, geos.ear, skinMat, 0.188, 0.215, -0.004, { sx: 0.58, sy: 1.05, sz: 0.78, lodDetail });
  // Very subtle sculpted nose hint to catch warm sunlight from 3/4 diorama angles
  addPart(headGroup, geos.noseTip, skinMat, 0, 0.182, 0.180, { sx: 0.85, sy: 0.78, sz: 0.65, lodDetail });

  // Delicate metallic wire-frame glasses when accessory === 'glasses'
  if (app.accessory === 'glasses') {
    addPart(headGroup, geos.glassesLens, pal.glassesRim, -0.068, 0.228, 0.184, { lodDetail });
    addPart(headGroup, geos.glassesLens, pal.glassesRim, 0.068, 0.228, 0.184, { lodDetail });
    addPart(headGroup, geos.glassesBridge, pal.glassesRim, 0, 0.232, 0.186, { rz: Math.PI * 0.5, lodDetail });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, -0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: 0.30, lodDetail });
    addPart(headGroup, geos.glassesArm, pal.glassesRim, 0.114, 0.228, 0.122, { rx: Math.PI * 0.5, rz: -0.30, lodDetail });
  }

  // Organic Sculpted Hair & Woven Period Headwear (with secondary pivots & LOD detail tagging)
  addHairStyle(headGroup, app.hairStyle, hairMat, app.hat, geos, pal, secondary, lodDetail);
  addHeadwear(headGroup, app.hat, geos, pal, secondary, lodDetail);

  // Pre-attached default-hidden seasonal & weather gear (winter coat/scarf, rain cloak/hat, oil-paper umbrella)
  const weatherGear = addWeatherGear(torsoPivot, headGroup, app, isFemale, villager, idx, geos, pal, lodDetail);

  // 5. Bind all SkinnedMeshes in strict unit-rotation rest pose, then apply relaxed pose & bodyScale
  root.updateMatrixWorld(true);
  leftLegBuilt.legMesh.bind(new THREE.Skeleton(leftLegBuilt.bones));
  rightLegBuilt.legMesh.bind(new THREE.Skeleton(rightLegBuilt.bones));
  leftArmBuilt.armMesh.bind(new THREE.Skeleton(leftArmBuilt.bones));
  rightArmBuilt.armMesh.bind(new THREE.Skeleton(rightArmBuilt.bones));

  // Apply natural relaxed arm pose AFTER skeleton binding
  leftArm.rotation.z = 0.14;
  rightArm.rotation.z = -0.14;
  leftElbow.rotation.x = -0.28;
  rightElbow.rotation.x = -0.28;

  root.scale.set(app.bodyScale.w, app.bodyScale.h, app.bodyScale.w);
  root.updateMatrixWorld(true);

  // 6. Face Rig controller (shared cached material swap, Node-safe)
  let faceBlinking = false;
  let faceExpression = baseExpression;
  const syncFaceMaterial = () => {
    const nextMat = getFaceMaterial(
      app.skin,
      faceExpression,
      gender,
      ageGroup,
      hasMustache,
      app.hairColor,
      faceBlinking
    );
    if (headMesh.material !== nextMat) {
      headMesh.material = nextMat;
    }
  };
  const face = {
    mesh: headMesh,
    baseExpression,
    setBlink(closed) {
      const next = Boolean(closed);
      if (next === faceBlinking) return;
      faceBlinking = next;
      syncFaceMaterial();
    },
    setExpression(name) {
      const next = typeof name === 'string' && VALID_EXPRESSIONS.has(name) ? name : baseExpression;
      if (next === faceExpression) return;
      faceExpression = next;
      syncFaceMaterial();
    }
  };

  // 7. Capture initial Euler restPose for all 11 bones
  const restPose = {
    bodyRoot: bodyRoot.rotation.clone(),
    torsoPivot: torsoPivot.rotation.clone(),
    headGroup: headGroup.rotation.clone(),
    leftArm: leftArm.rotation.clone(),
    leftElbow: leftElbow.rotation.clone(),
    rightArm: rightArm.rotation.clone(),
    rightElbow: rightElbow.rotation.clone(),
    leftLeg: leftLeg.rotation.clone(),
    leftKnee: leftKnee.rotation.clone(),
    rightLeg: rightLeg.rotation.clone(),
    rightKnee: rightKnee.rotation.clone()
  };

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
    tool: app.tool,
    secondary,
    face,
    lod: { detail: lodDetail },
    weatherGear,
    contactShadow,
    feet: { left: leftLegBuilt.footMarker, right: rightLegBuilt.footMarker },
    legLengths: { thigh: 0.26, shin: 0.32 },
    armLengths: { upper: 0.202, lower: 0.19 },
    restPose
  };

  return root;
}
