// 青禾村编年史 · 1960–70年代木刻插画风 2D SVG 社员肖像生成器
// 严格遵循 villagerRoster.js 共享外观 DNA 契约，零 SVG ID 冲突 + Map 缓存，支持百人名录零卡顿渲染

import { resolveVillagerAppearance } from '../data/villagerRoster.js';

const INK = '#2a211b';
const portraitCache = new Map();

const TIER_BG = {
  strong: { base: '#f5e1be', glow: '#fff5df', ring: '#c68232', tint: '#b53126' },
  tech:   { base: '#d6ebe7', glow: '#f0fbf8', ring: '#347d8c', tint: '#1f617a' },
  half:   { base: '#dfecd2', glow: '#f4fbed', ring: '#538648', tint: '#3f6e36' },
  elder:  { base: '#ebdab6', glow: '#fbf2dc', ring: '#986c32', tint: '#8a5708' }
};

const SKIN_PALETTE = {
  fair:   { fill: '#fde3ca', shade: '#ecc09b', blush: '#e68879' },
  warm:   { fill: '#f4cca6', shade: '#dda477', blush: '#dc7a69' },
  tan:    { fill: '#dfa97c', shade: '#c28555', blush: '#cb6b5a' },
  bronze: { fill: '#c68a5d', shade: '#a56a3e', blush: '#b75c4b' }
};

const HAIR_PALETTE = {
  ink_black:  { fill: '#242023', hi: '#433c41' },
  charcoal:   { fill: '#3f3b3d', hi: '#615b5e' },
  warm_brown: { fill: '#5d3e2b', hi: '#7f583f' },
  silver_grey:{ fill: '#9f9d98', hi: '#c7c5bf' }
};

const OUTFIT_PALETTE = {
  indigo_blue:    { main: '#36567e', dark: '#233b59', light: '#5176a3' },
  army_green:     { main: '#526a40', dark: '#394c2b', light: '#6c8757' },
  terracotta_red: { main: '#ba4939', dark: '#8d3124', light: '#d46656' },
  slate_grey:     { main: '#646e75', dark: '#485057', light: '#818c94' },
  ochre_cotton:   { main: '#c69348', dark: '#986c2c', light: '#ddab61' },
  cream_shirt:    { main: '#ede4d0', dark: '#cfc1a5', light: '#f8f2e4' },
  forest_green:   { main: '#2f6547', dark: '#1f4731', light: '#468361' },
  plum_floral:    { main: '#8a4560', dark: '#632e43', light: '#a8617d' },
  navy_blue:      { main: '#273a59', dark: '#18263d', light: '#3e567d' },
  mustard_cloth:  { main: '#c59932', dark: '#96711d', light: '#dcb34d' }
};

function escAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderBackHat(hat) {
  if (hat === 'straw_conical') {
    return `
      <path d="M5 24.5 Q32 31.5 59 24.5 L55 21.5 Q32 25 9 21.5 Z" fill="#b48a3c" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`;
  }
  if (hat === 'straw_brim') {
    return `
      <ellipse cx="32" cy="23.5" rx="25.5" ry="7.2" fill="#bf9444" stroke="${INK}" stroke-width="1.4"/>`;
  }
  if (hat === 'red_kerchief') {
    return `
      <path d="M16 24 C14.5 34, 15.5 44, 21.5 49.5 L42.5 49.5 C48.5 44, 49.5 34, 48 24 C46.5 14, 17.5 14, 16 24 Z" fill="#b42e24" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="18.2" cy="36" r="1.1" fill="#f7dec0" opacity="0.82"/>
      <circle cx="45.8" cy="36" r="1.1" fill="#f7dec0" opacity="0.82"/>
      <circle cx="19.5" cy="43" r="0.95" fill="#f7dec0" opacity="0.78"/>
      <circle cx="44.5" cy="43" r="0.95" fill="#f7dec0" opacity="0.78"/>`;
  }
  return '';
}

function renderBackHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'twin_braids') {
    return `
      <g stroke="${INK}" stroke-width="1.35" stroke-linejoin="round">
        <path d="M19.5 31 C16.5 34, 15.6 39, 16.4 44 C15.2 46.8, 15.4 50.2, 16.6 53.5 C17.8 54.4, 19.6 54.2, 20.4 52.8 C20.8 49.6, 20.6 46.2, 20.2 43.2 C20.8 39.2, 21.2 35.5, 21.6 32.5 Z" fill="${hair.fill}"/>
        <path d="M16.4 39.5 Q18.4 40.6 20.3 39.2 M16.1 44.2 Q18.2 45.3 20.2 43.9 M16.2 48.6 Q18.2 49.7 20.1 48.4" fill="none" stroke="${hair.hi}" stroke-width="1"/>
        <path d="M44.5 31 C47.5 34, 48.4 39, 47.6 44 C48.8 46.8, 48.6 50.2, 47.4 53.5 C46.2 54.4, 44.4 54.2, 43.6 52.8 C43.2 49.6, 43.4 46.2, 43.8 43.2 C43.2 39.2, 42.8 35.5, 42.4 32.5 Z" fill="${hair.fill}"/>
        <path d="M47.6 39.5 Q45.6 40.6 43.7 39.2 M47.9 44.2 Q45.8 45.3 43.8 43.9 M47.8 48.6 Q45.8 49.7 43.9 48.4" fill="none" stroke="${hair.hi}" stroke-width="1"/>
      </g>
      <g stroke="${INK}" stroke-width="0.9">
        <path d="M15.4 51.8 L18.4 50.8 L21.1 52.1 L18.3 53.2 Z" fill="#ce3428"/>
        <circle cx="18.3" cy="52" r="1.15" fill="#e24b3d"/>
        <path d="M48.6 51.8 L45.6 50.8 L42.9 52.1 L45.7 53.2 Z" fill="#ce3428"/>
        <circle cx="45.7" cy="52" r="1.15" fill="#e24b3d"/>
      </g>`;
  }
  if (hairStyle === 'single_braid') {
    return `
      <g stroke="${INK}" stroke-width="1.35" stroke-linejoin="round">
        <path d="M43.6 32 C47.4 35.5, 48.4 41.2, 47.6 47 C48.6 50.2, 48.2 54, 46.6 57.5 C45 58.3, 43.1 57.6, 42.7 55.6 C42.4 52.2, 42.9 48.8, 43.2 45.6 C42.7 41.4, 42.3 36.8, 41.8 33.4 Z" fill="${hair.fill}"/>
        <path d="M47.3 41.5 Q45.2 42.7 43.3 41.3 M47.5 46.5 Q45.3 47.7 43.2 46.3 M47.3 51.5 Q45.2 52.6 43.1 51.3" fill="none" stroke="${hair.hi}" stroke-width="1"/>
      </g>
      <g stroke="${INK}" stroke-width="0.9">
        <path d="M48.4 54.4 L45.2 53.3 L42.3 54.6 L45.3 55.8 Z" fill="#ce3428"/>
        <circle cx="45.3" cy="54.5" r="1.2" fill="#e24b3d"/>
      </g>`;
  }
  if (hairStyle === 'bun') {
    if (!hasHat) {
      return `
        <g>
          <line x1="23.5" y1="12.5" x2="40.5" y2="10.2" stroke="#c89232" stroke-width="1.7" stroke-linecap="round"/>
          <circle cx="41.2" cy="10.1" r="1.4" fill="#d94534" stroke="${INK}" stroke-width="0.8"/>
          <circle cx="32" cy="13.2" r="6.2" fill="${hair.fill}" stroke="${INK}" stroke-width="1.4"/>
          <path d="M28.5 11.4 Q32 9.4 35.5 11.4" fill="none" stroke="${hair.hi}" stroke-width="1.1" stroke-linecap="round"/>
        </g>`;
    }
    return `
      <g>
        <circle cx="44.5" cy="40.5" r="4.6" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35"/>
        <line x1="41.5" y1="43.5" x2="48.8" y2="37.2" stroke="#c89232" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="49.1" cy="36.9" r="1.1" fill="#d94534"/>
      </g>`;
  }
  if (hairStyle === 'bob') {
    return `
      <path d="M18.4 25 C15.2 30.5, 15.2 38.8, 19.6 42.8 L44.4 42.8 C48.8 38.8, 48.8 30.5, 45.6 25 C43.5 17.5, 20.5 17.5, 18.4 25 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round"/>`;
  }
  return '';
}

function renderShouldersAndOutfit(outfitStyle, outfit, skin) {
  const neck = `
    <path d="M27.6 41.2 L36.4 41.2 L36.8 49.4 Q32 52.2 27.2 49.4 Z" fill="${skin.fill}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M27.8 43.2 Q32 46.8 36.2 43.2 L36.3 45.6 Q32 48.2 27.7 45.6 Z" fill="${skin.shade}" opacity="0.72"/>`;

  const baseBody = `M8.5 65 C9.5 52.2, 17 47.4, 25.5 46.6 L38.5 46.6 C47 47.4, 54.5 52.2, 55.5 65 Z`;

  if (outfitStyle === 'cotton_vest') {
    return `
      ${neck}
      <path d="${baseBody}" fill="#efe6d3" stroke="${INK}" stroke-width="1.5"/>
      <path d="M18.5 47.6 L25.5 46.6 L32 54.2 L38.5 46.6 L45.5 47.6 C47.5 52.5, 48.2 58.2, 48.4 65 L15.6 65 C15.8 58.2, 16.5 52.5, 18.5 47.6 Z" fill="${outfit.main}" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round"/>
      <line x1="32" y1="54.2" x2="32" y2="65" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="30" cy="57.2" r="1.05" fill="${outfit.dark}"/>
      <circle cx="30" cy="61.5" r="1.05" fill="${outfit.dark}"/>
      <path d="M20.5 52 L24.5 52 M39.5 52 L43.5 52" stroke="${outfit.light}" stroke-width="1" stroke-linecap="round" opacity="0.65"/>`;
  }

  if (outfitStyle === 'floral_blouse') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.5"/>
      <path d="M25.6 46.7 Q32 50.8 38.4 46.7 L39.8 49.4 Q32 53.6 24.2 49.4 Z" fill="${outfit.dark}" stroke="${INK}" stroke-width="1.2"/>
      <path d="M33.2 50.8 Q41.5 53.5 46.5 60.5" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>
      <line x1="36.2" y1="52.4" x2="39.4" y2="51.8" stroke="#f5e6cf" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="40.5" y1="55.6" x2="43.5" y2="54.8" stroke="#f5e6cf" stroke-width="1.3" stroke-linecap="round"/>
      <g fill="#f9e9d2" opacity="0.88">
        <circle cx="20.5" cy="55.5" r="1.25"/><circle cx="26.5" cy="59.2" r="1.15"/>
        <circle cx="16.2" cy="60.8" r="1.05"/><circle cx="43.2" cy="61.2" r="1.15"/>
        <circle cx="33.5" cy="61.6" r="1.1"/><circle cx="47.2" cy="55.5" r="1.05"/>
      </g>
      <g fill="#e98f84" opacity="0.85">
        <circle cx="22.8" cy="57.4" r="0.85"/><circle cx="29.4" cy="56.8" r="0.85"/>
        <circle cx="38.5" cy="59.4" r="0.85"/><circle cx="18.6" cy="58.2" r="0.8"/>
      </g>`;
  }

  if (outfitStyle === 'work_overalls') {
    return `
      ${neck}
      <path d="${baseBody}" fill="#efe5d1" stroke="${INK}" stroke-width="1.5"/>
      <path d="M21 47.4 L26 46.8 L26 55.2 L38 55.2 L38 46.8 L43 47.4 L45 65 L19 65 Z" fill="${outfit.main}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
      <rect x="26.4" y="57.4" width="11.2" height="5.4" rx="1.2" fill="${outfit.dark}" stroke="${INK}" stroke-width="1"/>
      <circle cx="23.6" cy="54.8" r="1.45" fill="#dfaa3c" stroke="${INK}" stroke-width="0.9"/>
      <circle cx="40.4" cy="54.8" r="1.45" fill="#dfaa3c" stroke="${INK}" stroke-width="0.9"/>`;
  }

  if (outfitStyle === 'tech_shirt') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.5"/>
      <path d="M26.8 46.7 L32 54 L37.2 46.7 Z" fill="#faf5ea"/>
      <path d="M25 46.6 L21.4 51.6 L28.4 53.6 L32 54 L26.8 46.6 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M39 46.6 L42.6 51.6 L35.6 53.6 L32 54 L37.2 46.6 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
      <line x1="32" y1="54" x2="32" y2="65" stroke="${INK}" stroke-width="1.15"/>
      <circle cx="32" cy="57.8" r="0.95" fill="${outfit.dark}"/>
      <circle cx="32" cy="62" r="0.95" fill="${outfit.dark}"/>
      <rect x="37.2" y="56.5" width="7.8" height="6.2" rx="1" fill="${outfit.dark}" opacity="0.32" stroke="${INK}" stroke-width="1"/>
      <line x1="39.8" y1="53.6" x2="39.8" y2="58.6" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="39.8" y1="53.6" x2="39.8" y2="55.4" stroke="#c83428" stroke-width="1.6" stroke-linecap="round"/>`;
  }

  if (outfitStyle === 'apron_tunic') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.5"/>
      <path d="M21.2 47.4 L24.6 46.9 L25.6 54.4 L38.4 54.4 L39.4 46.9 L42.8 47.4 L44.4 65 L19.6 65 Z" fill="#f3ead7" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
      <rect x="26.5" y="57.5" width="11" height="5.2" rx="1.2" fill="#e5d7bd" stroke="${INK}" stroke-width="1"/>`;
  }

  // Default: mao_jacket (中山装 / 人民装)
  return `
    ${neck}
    <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.5"/>
    <path d="M25.4 46.5 L26.6 50.6 L32 51.6 L37.4 50.6 L38.6 46.5 Q32 48.2 25.4 46.5 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <line x1="32" y1="51.6" x2="32" y2="65" stroke="${INK}" stroke-width="1.25"/>
    <circle cx="30" cy="55.4" r="1.05" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.6"/>
    <circle cx="30" cy="60.4" r="1.05" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.6"/>
    <path d="M18.5 55.6 L26.2 55.6 L25.8 58.2 L18.9 58.2 Z M37.8 55.6 L45.5 55.6 L45.1 58.2 L38.2 58.2 Z" fill="${outfit.dark}" opacity="0.45" stroke="${INK}" stroke-width="0.95"/>`;
}

function renderTorsoAccessory(accessory) {
  if (accessory === 'red_scarf') {
    return `
      <g stroke="${INK}" stroke-width="1.2" stroke-linejoin="round">
        <path d="M24.2 46.8 Q32 52.8 39.8 46.8 L41.2 49.4 Q32 56.2 22.8 49.4 Z" fill="#cc3226"/>
        <path d="M30.2 53.2 L26.4 61.2 L31.2 59.4 L32.2 54.4 Z" fill="#b4261c"/>
        <path d="M33.6 53.2 L38 61.6 L33.2 59.8 L31.8 54.4 Z" fill="#d93e30"/>
        <circle cx="32" cy="53.2" r="2.2" fill="#de4536"/>
      </g>`;
  }
  if (accessory === 'towel_neck') {
    return `
      <g stroke="${INK}" stroke-width="1.2" stroke-linejoin="round">
        <path d="M23.5 46.8 C22.5 51.5, 22.4 58, 23.2 64.5 L28 64.5 C27.8 58.5, 28.2 53.4, 29.4 50.6 Q32 52.2 34.6 50.6 C35.8 53.4, 36.2 58.5, 36 64.5 L40.8 64.5 C41.6 58, 41.5 51.5, 40.5 46.8 Q32 51.6 23.5 46.8 Z" fill="#f7f2e5"/>
        <line x1="23.2" y1="60.2" x2="27.8" y2="60.2" stroke="#c84035" stroke-width="1.4"/>
        <line x1="36.2" y1="60.2" x2="40.8" y2="60.2" stroke="#c84035" stroke-width="1.4"/>
        <line x1="23.2" y1="62.2" x2="27.8" y2="62.2" stroke="#36658c" stroke-width="1"/>
        <line x1="36.2" y1="62.2" x2="40.8" y2="62.2" stroke="#36658c" stroke-width="1"/>
      </g>`;
  }
  if (accessory === 'satchel') {
    return `
      <g>
        <path d="M41.5 47 L46.2 48.2 L23.5 65 L17.6 65 Z" fill="#8b7748" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        <rect x="33.4" y="52.8" width="4.4" height="3.2" rx="0.7" transform="rotate(-34 35.6 54.4)" fill="#d6a338" stroke="${INK}" stroke-width="0.9"/>
      </g>`;
  }
  return '';
}

function renderFaceDetails(expression, ageGroup, tier, accessory, hair) {
  let brows = '';
  let eyes = '';
  let mouth = '';

  if (expression === 'determined') {
    brows = `
      <path d="M22.8 27.2 Q26.4 26.2 29.5 27.6" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M41.2 27.2 Q37.6 26.2 34.5 27.6" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
    eyes = `
      <ellipse cx="26.4" cy="31.1" rx="1.95" ry="2.1" fill="${INK}"/>
      <ellipse cx="37.6" cy="31.1" rx="1.95" ry="2.1" fill="${INK}"/>
      <circle cx="25.8" cy="30.3" r="0.65" fill="#fffaf2"/>
      <circle cx="37.0" cy="30.3" r="0.65" fill="#fffaf2"/>`;
    mouth = `<path d="M28.6 38.9 Q32 39.8 35.6 38.4" fill="none" stroke="${INK}" stroke-width="1.45" stroke-linecap="round"/>`;
  } else if (expression === 'cheerful') {
    brows = `
      <path d="M23 26.8 Q26.3 25.1 29.3 26.5" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M41 26.8 Q37.7 25.1 34.7 26.5" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>`;
    eyes = `
      <path d="M24 31.6 Q26.4 28.8 28.8 31.6" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M35.2 31.6 Q37.6 28.8 40 31.6" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>`;
    mouth = `
      <path d="M28.2 37.9 Q32 42.2 35.8 37.9 Z" fill="#c75248" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M29.4 38.3 L34.6 38.3" stroke="#fff8ef" stroke-width="1.1" stroke-linecap="round"/>`;
  } else if (expression === 'gentle') {
    brows = `
      <path d="M23.2 27.4 Q26.4 25.9 29.2 26.9" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M40.8 27.4 Q37.6 25.9 34.8 26.9" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round"/>`;
    eyes = `
      <circle cx="26.4" cy="31.2" r="1.9" fill="${INK}"/>
      <circle cx="37.6" cy="31.2" r="1.9" fill="${INK}"/>
      <circle cx="25.8" cy="30.5" r="0.65" fill="#fffaf2"/>
      <circle cx="37.0" cy="30.5" r="0.65" fill="#fffaf2"/>`;
    mouth = `<path d="M29 38.6 Q32 40.8 35 38.6" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>`;
  } else {
    // smile
    brows = `
      <path d="M23 27.1 Q26.4 25.6 29.4 26.8" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M41 27.1 Q37.6 25.6 34.6 26.8" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>`;
    eyes = `
      <ellipse cx="26.4" cy="31.2" rx="1.9" ry="2.05" fill="${INK}"/>
      <ellipse cx="37.6" cy="31.2" rx="1.9" ry="2.05" fill="${INK}"/>
      <circle cx="25.8" cy="30.4" r="0.68" fill="#fffaf2"/>
      <circle cx="37.0" cy="30.4" r="0.68" fill="#fffaf2"/>`;
    mouth = `<path d="M28.2 38.2 Q32 41.3 35.8 38.2" fill="none" stroke="${INK}" stroke-width="1.45" stroke-linecap="round"/>`;
  }

  const elderLines = (ageGroup === 'elder' || tier === 'elder')
    ? `
      <path d="M21.4 31.8 L22.8 32.3 M42.6 31.8 L41.2 32.3" stroke="${INK}" stroke-width="0.85" stroke-linecap="round" opacity="0.45"/>
      <path d="M26.2 37.6 Q25.6 39.2 26.4 40.4 M37.8 37.6 Q38.4 39.2 37.6 40.4" fill="none" stroke="${INK}" stroke-width="0.75" stroke-linecap="round" opacity="0.34"/>`
    : '';

  const nose = `<path d="M31.6 32.8 Q32.8 34.6 31.2 35.2" fill="none" stroke="${INK}" stroke-width="1.15" stroke-linecap="round" opacity="0.72"/>`;

  const mustache = accessory === 'mustache'
    ? `<path d="M26.4 38.2 C27.8 36.2, 30.8 36.2, 32 37.3 C33.2 36.2, 36.2 36.2, 37.6 38.2 C35.6 38.8, 33.4 38.5, 32 38.1 C30.6 38.5, 28.4 38.8, 26.4 38.2 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="0.95" stroke-linejoin="round"/>`
    : '';

  const glasses = accessory === 'glasses'
    ? `
      <g>
        <circle cx="26.4" cy="31.3" r="4.1" fill="#fffdf6" fill-opacity="0.28" stroke="#3c322b" stroke-width="1.35"/>
        <circle cx="37.6" cy="31.3" r="4.1" fill="#fffdf6" fill-opacity="0.28" stroke="#3c322b" stroke-width="1.35"/>
        <path d="M30.5 31.2 Q32 30.3 33.5 31.2" fill="none" stroke="#3c322b" stroke-width="1.3"/>
        <line x1="22.3" y1="30.8" x2="19.3" y2="30.4" stroke="#3c322b" stroke-width="1.2"/>
        <line x1="41.7" y1="30.8" x2="44.7" y2="30.4" stroke="#3c322b" stroke-width="1.2"/>
        <line x1="24.2" y1="29.4" x2="25.6" y2="28.3" stroke="#ffffff" stroke-width="1" stroke-linecap="round" opacity="0.82"/>
        <line x1="35.4" y1="29.4" x2="36.8" y2="28.3" stroke="#ffffff" stroke-width="1" stroke-linecap="round" opacity="0.82"/>
      </g>`
    : '';

  return `${elderLines}${brows}${eyes}${nose}${mouth}${mustache}${glasses}`;
}

function renderFrontHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'balding_elder') {
    return `
      <g fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round">
        <path d="M18.6 28.5 C18.2 24.4, 19.6 21.6, 22.4 20.6 C21.8 23.6, 21.4 26.8, 21.2 29.8 Z"/>
        <path d="M45.4 28.5 C45.8 24.4, 44.4 21.6, 41.6 20.6 C42.2 23.6, 42.6 26.8, 42.8 29.8 Z"/>
      </g>`;
  }

  if (hairStyle === 'crew') {
    const topY = hasHat ? 18.8 : 16.2;
    return `
      <path d="M19.2 28.4 C18.6 21.2, 23 ${topY}, 32 ${topY} C41 ${topY}, 45.4 21.2, 44.8 28.4 L43.4 28.4 C43 24.8, 41.6 22.6, 38.8 22.2 L25.2 22.2 C22.4 22.6, 21 24.8, 20.6 28.4 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }

  if (hairStyle === 'side_part') {
    const topY = hasHat ? 18.2 : 15.2;
    return `
      <path d="M19 29.4 C18 20.8, 23.2 ${topY}, 32.4 ${topY} C41.4 ${topY}, 45.8 20.8, 44.8 29.4 L43.3 29.2 C43.2 25.4, 41.4 23.4, 38.2 22.6 C33.8 25.2, 27.6 24.4, 24.6 22.2 C22.2 24.2, 21 26.4, 20.6 29.4 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
      ${hasHat ? '' : `<path d="M25.6 18.8 Q32.5 17.2 38.8 19.6" fill="none" stroke="${hair.hi}" stroke-width="1.15" stroke-linecap="round"/>`}`;
  }

  if (hairStyle === 'twin_braids' || hairStyle === 'bob') {
    const topY = hasHat ? 18.4 : 15.6;
    return `
      <path d="M18.8 29.8 C18.2 20.6, 23.4 ${topY}, 32 ${topY} C40.6 ${topY}, 45.8 20.6, 45.2 29.8 L43.3 29.6 C42.8 25.8, 40.6 23.6, 36.8 23.4 L33.2 25.4 L32 22.4 L30.6 25.4 L27 23.4 C23.2 23.6, 21.2 25.8, 20.7 29.6 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
      ${hasHat ? '' : `<path d="M25.5 18.8 Q32 16.8 38.5 18.8" fill="none" stroke="${hair.hi}" stroke-width="1.1" stroke-linecap="round"/>`}`;
  }

  if (hairStyle === 'single_braid' || hairStyle === 'bun') {
    const topY = hasHat ? 18.4 : 15.8;
    return `
      <path d="M19 29.4 C18.4 20.8, 23.5 ${topY}, 32 ${topY} C40.5 ${topY}, 45.6 20.8, 45 29.4 L43.4 29.4 C43 25.4, 40.6 23.2, 36.2 22.8 C32.6 23.4, 28.4 24.8, 24.4 23.2 C22 24.4, 21 26.6, 20.6 29.4 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }

  // Default: short_crop
  const topY = hasHat ? 18.4 : 15.4;
  return `
    <path d="M19 29 C18.2 20.5, 23.2 ${topY}, 32 ${topY} C40.8 ${topY}, 45.8 20.5, 45 29 L43.3 29 C43 25.2, 41.2 23.2, 38.2 22.8 L35.6 24.5 L33.2 22.4 L30.2 24.6 L27.2 22.5 L24.6 24.1 C22.2 24.2, 21 26.4, 20.7 29 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
    ${hasHat ? '' : `<path d="M26 18.6 Q32 16.8 38 18.6" fill="none" stroke="${hair.hi}" stroke-width="1.1" stroke-linecap="round"/>`}`;
}

function renderFrontHat(hat) {
  if (!hat || hat === 'none') return '';

  if (hat === 'straw_conical') {
    return `
      <g>
        <path d="M21 24.5 Q24.5 41.5 32 45.4 Q39.5 41.5 43 24.5" fill="none" stroke="#6f4f28" stroke-width="0.95" stroke-dasharray="2 1.2" opacity="0.72"/>
        <path d="M4.5 23.8 L32 6.2 L59.5 23.8 Q32 19.2 4.5 23.8 Z" fill="#e5c572" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M12.5 21.8 L32 8.8 M21.5 20.6 L32 9.4 M42.5 20.6 L32 9.4 M51.5 21.8 L32 8.8" stroke="#b68c3d" stroke-width="1" stroke-linecap="round"/>
        <path d="M15.5 17.5 Q32 14.5 48.5 17.5" fill="none" stroke="#b68c3d" stroke-width="0.95"/>
        <path d="M28.2 9.2 Q32 6.4 35.8 9.2" fill="#cfa64f" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>
      </g>`;
  }

  if (hat === 'straw_brim') {
    return `
      <g>
        <path d="M17.5 21.8 C17.8 11.4, 46.2 11.4, 46.5 21.8 Z" fill="#e9cb7b" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round"/>
        <path d="M21.5 16.2 Q32 13.8 42.5 16.2" fill="none" stroke="#bd9443" stroke-width="1"/>
        <path d="M17.7 20.2 Q32 22.8 46.3 20.2 L46.5 22.2 Q32 25 17.5 22.2 Z" fill="#b7362a" stroke="${INK}" stroke-width="1.05"/>
        <path d="M8.5 23.4 Q32 18.2 55.5 23.4 Q32 26.8 8.5 23.4 Z" fill="#e2c16d" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
      </g>`;
  }

  if (hat === 'liberation_cap') {
    return `
      <g>
        <path d="M18 22.8 C17.8 14.4, 23 11.4, 32 11.4 C41 11.4, 46.2 14.4, 46 22.8 Z" fill="#556d42" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round"/>
        <path d="M21 15.2 Q32 13.4 43 15.2" fill="none" stroke="#6f8b58" stroke-width="1.1" stroke-linecap="round"/>
        <path d="M18.2 22.2 Q32 19.6 45.8 22.2 Q41.5 25.4 32 24.8 Q22.5 25.4 18.2 22.2 Z" fill="#3a4d2b" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
        <polygon points="32,14.5 32.85,16.9 35.4,16.95 33.35,18.45 34.1,20.85 32,19.4 29.9,20.85 30.65,18.45 28.6,16.95 31.15,16.9" fill="#d42f25" stroke="#851b14" stroke-width="0.55" stroke-linejoin="round"/>
      </g>`;
  }

  if (hat === 'blue_worker_cap') {
    return `
      <g>
        <path d="M17.8 23 C17.4 14.2, 23 11.2, 32 11.2 C41 11.2, 46.6 14.2, 46.2 23 Z" fill="#33537c" stroke="${INK}" stroke-width="1.45" stroke-linejoin="round"/>
        <path d="M25.5 12.6 Q24 17.4 24.2 21.8 M38.5 12.6 Q40 17.4 39.8 21.8" fill="none" stroke="#4d73a3" stroke-width="0.95" opacity="0.72"/>
        <circle cx="32" cy="11.2" r="1.4" fill="#233b59" stroke="${INK}" stroke-width="0.9"/>
        <path d="M18.4 22.2 Q32 19.6 45.6 22.2 Q41 25.5 32 24.9 Q23 25.5 18.4 22.2 Z" fill="#213856" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
      </g>`;
  }

  if (hat === 'towel_wrap') {
    return `
      <g stroke="${INK}" stroke-width="1.35" stroke-linejoin="round">
        <path d="M44 17.5 C47.2 13.5, 51.6 13.8, 51.4 17.4 C51.2 19.4, 48.2 20.6, 45.2 20.4 Z" fill="#f7f2e4"/>
        <path d="M44.6 19.8 C48.4 19.2, 52.4 20.8, 51.2 23.6 C50.2 25.2, 46.8 24.2, 44.2 22.4 Z" fill="#ebe2cf"/>
        <path d="M17.4 23.8 C17.2 16.6, 23 13.6, 32 13.6 C41 13.6, 46.8 16.6, 46.6 23.8 Q32 20.4 17.4 23.8 Z" fill="#faf5e9"/>
        <path d="M19.8 19.4 Q32 16.8 44.2 19.4" fill="none" stroke="#c8bc9f" stroke-width="1.05" stroke-linecap="round"/>
        <circle cx="44.8" cy="19.6" r="2.2" fill="#f4ecd9"/>
      </g>`;
  }

  if (hat === 'red_kerchief') {
    return `
      <g>
        <path d="M17.2 26.4 C17 16.8, 23.4 13.6, 32 13.6 C40.6 13.6, 47 16.8, 46.8 26.4 C45.2 22.2, 40.6 19.4, 32 19.4 C23.4 19.4, 18.8 22.2, 17.2 26.4 Z" fill="#ca372c" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="24.8" cy="17.2" r="1.15" fill="#fae2c4"/>
        <circle cx="32" cy="16.2" r="1.2" fill="#fae2c4"/>
        <circle cx="39.2" cy="17.2" r="1.15" fill="#fae2c4"/>
        <path d="M27.8 45.2 L32 46.8 L36.2 45.2 L35.2 49.4 L32 47.6 L28.8 49.4 Z" fill="#ca372c" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="32" cy="46.4" r="1.65" fill="#e04b3d" stroke="${INK}" stroke-width="0.9"/>
      </g>`;
  }

  return '';
}

function renderToolBadge(tool) {
  let glyph = '';
  if (tool === 'hoe') {
    glyph = `
      <line x1="48.8" y1="57.2" x2="56.4" y2="49.4" stroke="#7d532b" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M54 48.2 L58.4 51.6 L56.8 53.2 L53.2 49.8 Z" fill="#64707a" stroke="${INK}" stroke-width="0.8"/>`;
  } else if (tool === 'shovel') {
    glyph = `
      <line x1="49" y1="57" x2="55.6" y2="50.4" stroke="#7d532b" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M54.2 48.8 L58 48.2 L57.4 52.2 L54.6 51.8 Z" fill="#6a7782" stroke="${INK}" stroke-width="0.8"/>`;
  } else if (tool === 'sickle') {
    glyph = `
      <line x1="49.6" y1="56.8" x2="52.6" y2="53.8" stroke="#7d532b" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M52.4 53.6 C54 48.6, 58.2 48.6, 57.6 52.8 C56.2 50.8, 54.4 51.2, 53.6 53.8 Z" fill="#7c8a94" stroke="${INK}" stroke-width="0.85"/>`;
  } else if (tool === 'bucket') {
    glyph = `
      <path d="M49.6 51.4 L56.4 51.4 L55.4 57.2 L50.6 57.2 Z" fill="#3a7a99" stroke="${INK}" stroke-width="0.9"/>
      <path d="M50.4 51.4 Q53 47.6 55.6 51.4" fill="none" stroke="${INK}" stroke-width="0.95"/>`;
  } else if (tool === 'clipboard') {
    glyph = `
      <rect x="49.5" y="48.8" width="7" height="8.6" rx="1" fill="#f7eedb" stroke="${INK}" stroke-width="0.95"/>
      <rect x="51.4" y="47.8" width="3.2" height="1.7" rx="0.5" fill="#9a6c34" stroke="${INK}" stroke-width="0.7"/>
      <line x1="51" y1="51.8" x2="55" y2="51.8" stroke="#2f6a37" stroke-width="0.9"/>
      <line x1="51" y1="54.2" x2="54.4" y2="54.2" stroke="${INK}" stroke-width="0.85"/>`;
  } else {
    // basket
    glyph = `
      <path d="M49.2 52.2 L56.8 52.2 L55.8 57 L50.2 57 Z" fill="#cfa052" stroke="${INK}" stroke-width="0.95"/>
      <path d="M50.4 52.2 Q53 48 55.6 52.2" fill="none" stroke="#8c6226" stroke-width="1"/>`;
  }

  return `
    <g>
      <circle cx="53" cy="53" r="8.8" fill="#fbf5e8" stroke="${INK}" stroke-width="1.25"/>
      ${glyph}
    </g>`;
}

/**
 * 渲染 1960–70年代中国乡土插画风 2D SVG 社员半身肖像
 * @param {object} villager - 社员或名录角色对象
 * @param {object} [opts]
 * @param {number} [opts.size=48] - 输出像素尺寸
 * @param {string} [opts.className=''] - 附加 CSS 类名
 * @param {boolean} [opts.showTool=false] - 是否在右下角绘制农具微章
 * @returns {string} SVG 字符串
 */
export function renderVillagerPortraitSvg(villager, { size = 48, className = '', showTool = false } = {}) {
  const app = resolveVillagerAppearance(villager || {});
  const tier = (villager && villager.tier) || 'strong';
  const ageGroup = (villager && villager.ageGroup) || (tier === 'elder' ? 'elder' : 'adult');
  const px = Math.max(16, Math.round(Number(size) || 48));

  const idSeed = villager && villager.rosterId
    ? `${villager.rosterId}|${tier}`
    : `${(villager && villager.name) || ''}|${tier}|${ageGroup}|${app.skin}|${app.hairStyle}|${app.hairColor}|${app.hat}|${app.outfitStyle}|${app.outfitColor}|${app.accessory}|${app.tool}|${app.expression}`;
  const cacheKey = `${idSeed}|${px}|${showTool ? 1 : 0}|${className}`;

  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const bg = TIER_BG[tier] || TIER_BG.strong;
  const skin = SKIN_PALETTE[app.skin] || SKIN_PALETTE.warm;
  const hair = HAIR_PALETTE[app.hairColor] || HAIR_PALETTE.ink_black;
  const outfit = OUTFIT_PALETTE[app.outfitColor] || OUTFIT_PALETTE.indigo_blue;

  const cls = ['vp-svg', className].filter(Boolean).join(' ');
  const label = escAttr((villager && villager.name) ? `${villager.name}肖像` : '社员肖像');

  const svg = `<svg class="${escAttr(cls)}" width="${px}" height="${px}" viewBox="0 0 64 64" role="img" aria-label="${label}" style="border-radius:50%;overflow:hidden;display:block;flex-shrink:0">
    <rect width="64" height="64" fill="${bg.base}"/>
    <circle cx="24" cy="20" r="26" fill="${bg.glow}" opacity="0.78"/>
    <ellipse cx="32" cy="61" rx="34" ry="12" fill="${bg.ring}" opacity="0.14"/>
    <circle cx="32" cy="32" r="29.8" fill="none" stroke="${bg.ring}" stroke-width="0.9" opacity="0.34"/>
    ${renderBackHat(app.hat)}
    ${renderBackHair(app.hairStyle, hair, app.hat)}
    ${renderShouldersAndOutfit(app.outfitStyle, outfit, skin)}
    ${renderTorsoAccessory(app.accessory)}
    <g>
      <ellipse cx="18.6" cy="32.4" rx="2.5" ry="3.4" fill="${skin.fill}" stroke="${INK}" stroke-width="1.35"/>
      <ellipse cx="45.4" cy="32.4" rx="2.5" ry="3.4" fill="${skin.fill}" stroke="${INK}" stroke-width="1.35"/>
      <path d="M19.2 28.4 C19.2 17.6, 44.8 17.6, 44.8 28.4 C44.8 38.2, 39.2 44.5, 32 44.7 C24.8 44.5, 19.2 38.2, 19.2 28.4 Z" fill="${skin.fill}" stroke="${INK}" stroke-width="1.5"/>
      <path d="M21 37.5 C23.6 42, 27.6 43.9, 32 44 C36.4 43.9, 40.4 42, 43 37.5 C40.5 40.8, 36.6 42.4, 32 42.5 C27.4 42.4, 23.5 40.8, 21 37.5 Z" fill="${skin.shade}" opacity="0.44"/>
      <ellipse cx="23.7" cy="35.3" rx="3" ry="1.8" fill="${skin.blush}" opacity="0.38"/>
      <ellipse cx="40.3" cy="35.3" rx="3" ry="1.8" fill="${skin.blush}" opacity="0.38"/>
    </g>
    ${renderFaceDetails(app.expression, ageGroup, tier, app.accessory, hair)}
    ${renderFrontHair(app.hairStyle, hair, app.hat)}
    ${renderFrontHat(app.hat)}
    ${showTool ? renderToolBadge(app.tool) : ''}
    <circle cx="32" cy="32" r="31.1" fill="none" stroke="${INK}" stroke-width="1.2" opacity="0.22"/>
  </svg>`;

  portraitCache.set(cacheKey, svg);
  return svg;
}
