import * as THREE from 'three';

export const DEFAULT_APPEARANCE = {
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
let cachedContactShadowMat = null;
const faceMatCache = new Map();
const clothMatCache = new Map();
const pantsMatCache = new Map();
const hatTexCache = new Map();
const weatherTexCache = new Map();

export const VALID_EXPRESSIONS = new Set(['smile', 'determined', 'gentle', 'cheerful', 'focus', 'talk']);

export function smoothstep(edge0, edge1, x) {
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

export function tagSharedGeo(geo) {
  geo.userData.sharedVillagerGeo = true;
  geo.userData.shared = true;
  return geo;
}

/**
 * Shared low-cost radial-gradient ground contact shadow material (Node-safe).
 */
export function getContactShadowMaterial() {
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
export function getFaceMaterial(skin, expression, gender, ageGroup, hasMustache, hairColor, blink = false) {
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
export function getClothMaterial(outfitStyle, outfitColor, pantsColor = 'deep_navy') {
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
export function getPantsMaterial(pantsColor) {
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
export function getHatTexture(kind) {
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
export function getWeatherTexture(kind) {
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
