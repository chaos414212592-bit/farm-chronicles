// 青禾村编年史 · 1960–70年代温润绘本插画风 2D SVG 社员肖像生成器
// 严格遵循 villagerRoster.js 共享外观 DNA 契约，零 <defs>/id 冲突 + Map 缓存，支持百人名录零卡顿渲染

import {
  resolveVillagerAppearance,
  getRosterById,
  getRosterByName
} from '../data/villagerRoster.js';

const INK = '#2b2019';
const INK_SOFT = '#4b372b';
const IRIS_DARK = '#231b18';
const IRIS_WARM = '#4f3b31';
const portraitCache = new Map();

const TIER_BG = {
  strong: { base: '#f5e1be', glow: '#fff6e2', haze: '#efd0a1', ring: '#c68232', tint: '#b53126' },
  tech:   { base: '#d6ebe7', glow: '#f2fcf9', haze: '#bddcd7', ring: '#347d8c', tint: '#1f617a' },
  half:   { base: '#dfecd2', glow: '#f5fcee', haze: '#c8deb4', ring: '#538648', tint: '#3f6e36' },
  elder:  { base: '#ebdab6', glow: '#fcf4df', haze: '#dec596', ring: '#986c32', tint: '#8a5708' }
};

const SKIN_PALETTE = {
  fair:   { fill: '#fde5ce', shade: '#e9bd98', blush: '#e68576', hi: '#fff4e8', lip: '#c97669' },
  warm:   { fill: '#f4cea9', shade: '#d99f73', blush: '#dc7766', hi: '#fce4ca', lip: '#be6a5d' },
  tan:    { fill: '#e0ab7e', shade: '#bf8253', blush: '#cb6857', hi: '#f1c7a1', lip: '#ae5e51' },
  bronze: { fill: '#c88d60', shade: '#a2673d', blush: '#b75a4a', hi: '#dda87e', lip: '#9b5246' }
};

const HAIR_PALETTE = {
  ink_black:   { fill: '#262124', deep: '#171316', hi: '#4d444a', sheen: '#6d6169', brow: '#2a211d' },
  charcoal:    { fill: '#413c3e', deep: '#2b2729', hi: '#676064', sheen: '#888085', brow: '#3a3335' },
  warm_brown:  { fill: '#5f3f2c', deep: '#41291b', hi: '#886046', sheen: '#aa7e5f', brow: '#4d3223' },
  silver_grey: { fill: '#a2a09a', deep: '#7b7973', hi: '#ceccc6', sheen: '#e7e5df', brow: '#6e6a64' }
};

const OUTFIT_PALETTE = {
  indigo_blue:    { main: '#36567e', dark: '#233b59', light: '#557ba8' },
  army_green:     { main: '#526a40', dark: '#394c2b', light: '#708c5a' },
  terracotta_red: { main: '#ba4939', dark: '#8d3124', light: '#d66959' },
  slate_grey:     { main: '#646e75', dark: '#485057', light: '#848f98' },
  ochre_cotton:   { main: '#c69348', dark: '#986c2c', light: '#e0af64' },
  cream_shirt:    { main: '#ede4d0', dark: '#cbbca0', light: '#faf5e8' },
  forest_green:   { main: '#2f6547', dark: '#1f4731', light: '#4a8865' },
  plum_floral:    { main: '#8a4560', dark: '#632e43', light: '#ab6480' },
  navy_blue:      { main: '#273a59', dark: '#18263d', light: '#425b84' },
  mustard_cloth:  { main: '#c59932', dark: '#96711d', light: '#dfb752' }
};

function escAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveRosterMeta(villager) {
  if (!villager || typeof villager !== 'object') return null;
  if (villager.rosterId) {
    const byId = getRosterById(villager.rosterId);
    if (byId) return byId;
  }
  if (villager.name) {
    const byName = getRosterByName(villager.name);
    if (byName) return byName;
    const stripped = String(villager.name).replace(/\d+$/, '');
    if (stripped && stripped !== villager.name) {
      return getRosterByName(stripped);
    }
  }
  return null;
}

function resolveGender(villager, rosterMeta, app) {
  if (villager && (villager.gender === 'f' || villager.gender === 'm')) {
    return villager.gender;
  }
  if (rosterMeta && (rosterMeta.gender === 'f' || rosterMeta.gender === 'm')) {
    return rosterMeta.gender;
  }
  if (
    app.hairStyle === 'twin_braids' ||
    app.hairStyle === 'single_braid' ||
    app.hairStyle === 'bun' ||
    app.hairStyle === 'bob' ||
    app.outfitStyle === 'floral_blouse' ||
    app.hat === 'red_kerchief'
  ) {
    return 'f';
  }
  return 'm';
}

function renderBackHat(hat) {
  if (hat === 'straw_conical') {
    return `
      <g>
        <path d="M4.8 24.4 Q32 31.6 59.2 24.4 L55.4 21.4 Q32 25.2 8.6 21.4 Z" fill="#b08439" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M10.5 24.4 Q32 28.8 53.5 24.4" fill="none" stroke="#855f23" stroke-width="0.75" opacity="0.65"/>
        <path d="M17.5 25.8 L15.5 22.8 M24.5 26.8 L23.5 23.8 M39.5 26.8 L40.5 23.8 M46.5 25.8 L48.5 22.8" stroke="#855f23" stroke-width="0.7" opacity="0.5"/>
      </g>`;
  }
  if (hat === 'straw_brim') {
    return `
      <g>
        <ellipse cx="32" cy="23.6" rx="25.6" ry="7.3" fill="#ba8e3f" stroke="${INK}" stroke-width="1.25"/>
        <ellipse cx="32" cy="24.1" rx="22.2" ry="5.5" fill="none" stroke="#8f6724" stroke-width="0.75" opacity="0.55"/>
        <ellipse cx="32" cy="24.4" rx="17.8" ry="4.1" fill="none" stroke="#8f6724" stroke-width="0.7" stroke-dasharray="2.2 1.6" opacity="0.45"/>
      </g>`;
  }
  if (hat === 'red_kerchief') {
    return `
      <g>
        <path d="M15.8 24.2 C14.2 34.2, 15.2 44.2, 21.2 49.6 L42.8 49.6 C48.8 44.2, 49.8 34.2, 48.2 24.2 C46.6 13.8, 17.4 13.8, 15.8 24.2 Z" fill="#b42e24" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M17.4 27.6 C16.6 34.6, 17.4 42.2, 21.4 47.4" fill="none" stroke="#841c14" stroke-width="1.05" stroke-linecap="round" opacity="0.58"/>
        <path d="M46.6 27.6 C47.4 34.6, 46.6 42.2, 42.6 47.4" fill="none" stroke="#841c14" stroke-width="1.05" stroke-linecap="round" opacity="0.58"/>
        <path d="M19.8 39.2 Q22.4 42.8 24.6 47.4 M44.2 39.2 Q41.6 42.8 39.4 47.4" fill="none" stroke="#de5649" stroke-width="0.8" stroke-linecap="round" opacity="0.45"/>
        <g fill="#f9e3c6" opacity="0.84">
          <circle cx="18.2" cy="35.6" r="1.05"/>
          <circle cx="45.8" cy="35.6" r="1.05"/>
          <circle cx="19.4" cy="42.8" r="0.9"/>
          <circle cx="44.6" cy="42.8" r="0.9"/>
          <circle cx="17.5" cy="30.6" r="0.72" opacity="0.7"/>
          <circle cx="46.5" cy="30.6" r="0.72" opacity="0.7"/>
        </g>
      </g>`;
  }
  return '';
}

function renderBackHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'twin_braids') {
    return `
      <g>
        <g stroke="${INK}" stroke-width="1.25" stroke-linejoin="round">
          <path d="M19.6 30.8 C16.5 34, 15.5 38.8, 16.4 43.8 C15.1 46.6, 15.3 50.2, 16.6 53.6 C17.8 54.5, 19.6 54.2, 20.4 52.8 C20.9 49.5, 20.7 46.1, 20.3 43.1 C20.9 39.2, 21.3 35.4, 21.7 32.4 Z" fill="${hair.fill}"/>
          <path d="M44.4 30.8 C47.5 34, 48.5 38.8, 47.6 43.8 C48.9 46.6, 48.7 50.2, 47.4 53.6 C46.2 54.5, 44.4 54.2, 43.6 52.8 C43.1 49.5, 43.3 46.1, 43.7 43.1 C43.1 39.2, 42.7 35.4, 42.3 32.4 Z" fill="${hair.fill}"/>
        </g>
        <path d="M19.8 34.4 C19.4 39.2, 19.6 45.2, 19.4 50.8" fill="none" stroke="${hair.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M44.2 34.4 C44.6 39.2, 44.4 45.2, 44.6 50.8" fill="none" stroke="${hair.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M16.4 38.8 Q18.4 40.3 20.3 38.5 M16.0 43.6 Q18.1 45.1 20.2 43.3 M16.1 48.2 Q18.1 49.7 20.1 48.0" fill="none" stroke="${hair.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M47.6 38.8 Q45.6 40.3 43.7 38.5 M48.0 43.6 Q45.9 45.1 43.8 43.3 M47.9 48.2 Q45.9 49.7 43.9 48.0" fill="none" stroke="${hair.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M16.7 36.6 Q17.9 37.5 19.1 36.6 M16.5 41.3 Q17.8 42.2 19.0 41.2 M47.3 36.6 Q46.1 37.5 44.9 36.6 M47.5 41.3 Q46.2 42.2 45.0 41.2" fill="none" stroke="${hair.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.72"/>
        <g stroke="${INK}" stroke-width="0.85" stroke-linejoin="round">
          <path d="M15.1 51.8 L18.3 50.6 L21.3 52.1 L18.2 53.3 Z" fill="#cf3327"/>
          <path d="M16.8 53.0 L15.8 55.6 L17.9 54.4 Z M19.6 53.0 L20.4 55.5 L18.6 54.3 Z" fill="#b3261c"/>
          <circle cx="18.3" cy="51.9" r="1.15" fill="#e65344"/>
          <path d="M48.9 51.8 L45.7 50.6 L42.7 52.1 L45.8 53.3 Z" fill="#cf3327"/>
          <path d="M47.2 53.0 L48.2 55.6 L46.1 54.4 Z M44.4 53.0 L43.6 55.5 L45.4 54.3 Z" fill="#b3261c"/>
          <circle cx="45.7" cy="51.9" r="1.15" fill="#e65344"/>
        </g>
      </g>`;
  }
  if (hairStyle === 'single_braid') {
    return `
      <g>
        <path d="M43.4 31.8 C47.3 35.2, 48.5 41, 47.6 46.8 C48.7 50.2, 48.3 54.1, 46.6 57.6 C45 58.4, 43.1 57.7, 42.6 55.6 C42.3 52.2, 42.8 48.7, 43.1 45.5 C42.6 41.3, 42.2 36.8, 41.7 33.4 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M43.6 35.8 C44.2 41.2, 44.0 47.8, 43.6 53.8" fill="none" stroke="${hair.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M47.3 41.2 Q45.2 42.6 43.2 41.0 M47.5 46.3 Q45.3 47.7 43.1 46.1 M47.3 51.3 Q45.2 52.6 43.0 51.0" fill="none" stroke="${hair.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M46.9 38.7 Q45.5 39.7 44.3 38.7 M47.1 43.8 Q45.6 44.8 44.3 43.7 M46.9 48.8 Q45.5 49.8 44.3 48.8" fill="none" stroke="${hair.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.72"/>
        <g stroke="${INK}" stroke-width="0.85" stroke-linejoin="round">
          <path d="M48.6 54.4 L45.2 53.2 L42.1 54.6 L45.3 55.9 Z" fill="#cf3327"/>
          <path d="M46.8 55.6 L47.7 58.4 L45.7 57.1 Z M43.9 55.6 L43.0 58.3 L44.9 57.0 Z" fill="#b3261c"/>
          <circle cx="45.3" cy="54.5" r="1.2" fill="#e65344"/>
        </g>
      </g>`;
  }
  if (hairStyle === 'bun') {
    if (!hasHat) {
      return `
        <g>
          <line x1="23.2" y1="12.8" x2="40.6" y2="10.1" stroke="#b9832c" stroke-width="1.75" stroke-linecap="round"/>
          <line x1="24.2" y1="12.3" x2="39.4" y2="10.0" stroke="#e4b75c" stroke-width="0.65" stroke-linecap="round" opacity="0.75"/>
          <circle cx="41.4" cy="9.9" r="1.45" fill="#d94534" stroke="${INK}" stroke-width="0.8"/>
          <circle cx="41.0" cy="9.4" r="0.42" fill="#ffd9cf" opacity="0.85"/>
          <circle cx="32" cy="13.2" r="6.3" fill="${hair.fill}" stroke="${INK}" stroke-width="1.3"/>
          <path d="M26.6 15.2 Q32 18.6 37.4 15.2" fill="none" stroke="${hair.deep}" stroke-width="1.3" opacity="0.6"/>
          <path d="M28.2 11.4 Q32 9.0 35.8 11.4" fill="none" stroke="${hair.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M29.4 13.0 Q32 11.4 34.8 12.9" fill="none" stroke="${hair.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>
        </g>`;
    }
    return `
      <g>
        <circle cx="44.4" cy="40.5" r="4.6" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25"/>
        <path d="M42.2 38.8 Q44.6 37.4 46.8 39.2" fill="none" stroke="${hair.hi}" stroke-width="0.95" stroke-linecap="round"/>
        <line x1="41.2" y1="43.6" x2="48.9" y2="37.1" stroke="#c08a30" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="49.2" cy="36.8" r="1.15" fill="#d94534" stroke="${INK}" stroke-width="0.7"/>
      </g>`;
  }
  if (hairStyle === 'bob') {
    return `
      <g>
        <path d="M18.2 24.8 C14.9 30.6, 15.0 38.8, 19.8 43.2 C21.8 43.8, 24.4 43.4, 26.2 42.6 L37.8 42.6 C39.6 43.4, 42.2 43.8, 44.2 43.2 C49.0 38.8, 49.1 30.6, 45.8 24.8 C43.5 17.2, 20.5 17.2, 18.2 24.8 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M19.8 41.2 C22.5 42.6, 41.5 42.6, 44.2 41.2 L43.4 43.0 L20.6 43.0 Z" fill="${hair.deep}" opacity="0.7"/>
        <path d="M17.2 31.4 C16.6 35.2, 17.4 38.8, 19.6 41.2 M46.8 31.4 C47.4 35.2, 46.6 38.8, 44.4 41.2" fill="none" stroke="${hair.hi}" stroke-width="0.95" stroke-linecap="round" opacity="0.75"/>
      </g>`;
  }
  return '';
}

function renderShouldersAndOutfit(outfitStyle, outfit, skin, gender) {
  const isF = gender === 'f';
  const neckL = isF ? 28.2 : 27.6;
  const neckR = isF ? 35.8 : 36.4;
  const neck = `
    <path d="M${neckL} 41.4 L${neckR} 41.4 L${(neckR + 0.4).toFixed(1)} 49.6 Q32 52.4 ${(neckL - 0.4).toFixed(1)} 49.6 Z" fill="${skin.fill}" stroke="${INK}" stroke-width="1.25"/>
    <path d="M${(neckL + 0.2).toFixed(1)} 42.8 Q32 47.1 ${(neckR - 0.2).toFixed(1)} 42.8 L${(neckR - 0.1).toFixed(1)} 45.6 Q32 48.6 ${(neckL + 0.1).toFixed(1)} 45.6 Z" fill="${skin.shade}" opacity="0.66"/>
    <path d="M29.4 48.4 Q32 49.5 34.6 48.4" fill="none" stroke="${skin.hi}" stroke-width="0.75" stroke-linecap="round" opacity="0.55"/>`;

  const baseBody = `M8.6 65 C9.8 52.4, 17.2 47.4, 25.5 46.6 L38.5 46.6 C46.8 47.4, 54.2 52.4, 55.4 65 Z`;
  const shoulderFolds = (shadeColor, hiColor) => `
    <path d="M12.4 55.6 Q16.6 50.6 22.8 48.6 M51.6 55.6 Q47.4 50.6 41.2 48.6" fill="none" stroke="${hiColor}" stroke-width="0.95" stroke-linecap="round" opacity="0.52"/>
    <path d="M15.8 53.6 C16.6 57.4, 16.4 61.2, 15.4 64.4 M48.2 53.6 C47.4 57.4, 47.6 61.2, 48.6 64.4" fill="none" stroke="${shadeColor}" stroke-width="0.95" stroke-linecap="round" opacity="0.46"/>`;

  if (outfitStyle === 'cotton_vest') {
    return `
      ${neck}
      <path d="${baseBody}" fill="#efe6d3" stroke="${INK}" stroke-width="1.35"/>
      <path d="M12.4 55.8 Q15.4 51.6 18.8 49.6 M51.6 55.8 Q48.6 51.6 45.2 49.6" fill="none" stroke="#fffaf0" stroke-width="0.95" stroke-linecap="round" opacity="0.65"/>
      <path d="M14.4 56.2 Q15.2 60.4 14.2 64.2 M49.6 56.2 Q48.8 60.4 49.8 64.2" fill="none" stroke="#c9bba0" stroke-width="0.95" stroke-linecap="round" opacity="0.7"/>
      <path d="M18.4 47.6 L25.5 46.6 L32 54.2 L38.5 46.6 L45.6 47.6 C47.5 52.5, 48.2 58.2, 48.4 65 L15.6 65 C15.8 58.2, 16.5 52.5, 18.4 47.6 Z" fill="${outfit.main}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
      <path d="M25.6 48.0 L32 55.6 L38.4 48.0" fill="none" stroke="${outfit.light}" stroke-width="0.75" stroke-dasharray="1.6 1.3" opacity="0.72"/>
      <path d="M19.8 51.8 Q23.2 52.5 26.2 51.8 M44.2 51.8 Q40.8 52.5 37.8 51.8 M18.4 57.6 Q23.6 58.4 28.4 57.6 M45.6 57.6 Q40.4 58.4 35.6 57.6" fill="none" stroke="${outfit.dark}" stroke-width="0.8" stroke-linecap="round" opacity="0.48"/>
      <line x1="32" y1="54.2" x2="32" y2="65" stroke="${INK}" stroke-width="1.15"/>
      <line x1="33.3" y1="55.2" x2="33.3" y2="64.5" stroke="${outfit.light}" stroke-width="0.7" stroke-dasharray="1.5 1.4" opacity="0.58"/>
      <circle cx="29.9" cy="57.2" r="1.1" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.55"/>
      <circle cx="29.6" cy="56.9" r="0.32" fill="${outfit.light}" opacity="0.85"/>
      <circle cx="29.9" cy="61.6" r="1.1" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.55"/>
      <circle cx="29.6" cy="61.3" r="0.32" fill="${outfit.light}" opacity="0.85"/>`;
  }

  if (outfitStyle === 'floral_blouse') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.35"/>
      ${shoulderFolds(outfit.dark, outfit.light)}
      <path d="M25.6 46.7 Q32 50.8 38.4 46.7 L39.8 49.4 Q32 53.6 24.2 49.4 Z" fill="${outfit.dark}" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M25.4 49.1 Q32 52.5 38.6 49.1" fill="none" stroke="#f7e8d0" stroke-width="0.72" stroke-dasharray="1.5 1.3" opacity="0.72"/>
      <path d="M33.2 50.8 Q41.5 53.5 46.5 60.5" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M32.4 51.6 Q40.6 54.4 45.4 61.1" fill="none" stroke="${outfit.light}" stroke-width="0.75" opacity="0.55"/>
      <line x1="36.2" y1="52.4" x2="39.4" y2="51.8" stroke="#f7e8cf" stroke-width="1.25" stroke-linecap="round"/>
      <circle cx="39.6" cy="51.8" r="0.75" fill="#f7e8cf" stroke="${INK}" stroke-width="0.45"/>
      <line x1="40.5" y1="55.6" x2="43.5" y2="54.8" stroke="#f7e8cf" stroke-width="1.25" stroke-linecap="round"/>
      <circle cx="43.7" cy="54.8" r="0.75" fill="#f7e8cf" stroke="${INK}" stroke-width="0.45"/>
      <g fill="#f9ead4" opacity="0.88">
        <circle cx="20.5" cy="55.5" r="1.25"/><circle cx="26.5" cy="59.2" r="1.15"/>
        <circle cx="16.2" cy="60.8" r="1.05"/><circle cx="43.2" cy="61.2" r="1.15"/>
        <circle cx="33.5" cy="61.6" r="1.1"/><circle cx="47.2" cy="55.5" r="1.05"/>
      </g>
      <g fill="#e98f84" opacity="0.88">
        <circle cx="20.5" cy="55.5" r="0.52"/><circle cx="26.5" cy="59.2" r="0.48"/>
        <circle cx="43.2" cy="61.2" r="0.48"/><circle cx="33.5" cy="61.6" r="0.45"/>
        <circle cx="22.9" cy="57.5" r="0.75"/><circle cx="29.4" cy="56.8" r="0.75"/>
        <circle cx="38.5" cy="59.4" r="0.75"/><circle cx="18.6" cy="58.2" r="0.7"/>
      </g>
      <g fill="#b8d19e" opacity="0.72">
        <ellipse cx="21.9" cy="54.8" rx="0.9" ry="0.45" transform="rotate(-24 21.9 54.8)"/>
        <ellipse cx="27.8" cy="58.5" rx="0.85" ry="0.42" transform="rotate(20 27.8 58.5)"/>
        <ellipse cx="44.5" cy="60.4" rx="0.85" ry="0.42" transform="rotate(-18 44.5 60.4)"/>
      </g>`;
  }

  if (outfitStyle === 'work_overalls') {
    return `
      ${neck}
      <path d="${baseBody}" fill="#efe5d1" stroke="${INK}" stroke-width="1.35"/>
      <path d="M12.4 55.6 Q15.4 51.4 19.6 49.4 M51.6 55.6 Q48.6 51.4 44.4 49.4" fill="none" stroke="#fffaf0" stroke-width="0.95" stroke-linecap="round" opacity="0.65"/>
      <path d="M14.8 55.4 Q15.8 59.8 14.8 64.2 M49.2 55.4 Q48.2 59.8 49.2 64.2" fill="none" stroke="#c8ba9f" stroke-width="0.95" stroke-linecap="round" opacity="0.7"/>
      <path d="M21 47.4 L26 46.8 L26 55.2 L38 55.2 L38 46.8 L43 47.4 L45 65 L19 65 Z" fill="${outfit.main}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M22.2 48.2 L22.6 54.5 M24.8 47.8 L24.8 54.5 M39.2 47.8 L39.2 54.5 M41.8 48.2 L41.4 54.5" stroke="${outfit.light}" stroke-width="0.7" stroke-dasharray="1.4 1.3" opacity="0.65"/>
      <rect x="26.4" y="57.4" width="11.2" height="5.6" rx="1.2" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.95"/>
      <line x1="27.4" y1="58.7" x2="36.6" y2="58.7" stroke="${outfit.light}" stroke-width="0.7" stroke-dasharray="1.4 1.2" opacity="0.7"/>
      <circle cx="23.6" cy="54.8" r="1.5" fill="#dfa93a" stroke="${INK}" stroke-width="0.85"/>
      <circle cx="23.2" cy="54.4" r="0.45" fill="#fff2c2" opacity="0.9"/>
      <circle cx="40.4" cy="54.8" r="1.5" fill="#dfa93a" stroke="${INK}" stroke-width="0.85"/>
      <circle cx="40.0" cy="54.4" r="0.45" fill="#fff2c2" opacity="0.9"/>`;
  }

  if (outfitStyle === 'tech_shirt') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.35"/>
      ${shoulderFolds(outfit.dark, outfit.light)}
      <path d="M26.8 46.7 L32 54.1 L37.2 46.7 Z" fill="#fbf6ec"/>
      <path d="M25 46.6 L21.3 51.6 L28.4 53.7 L32 54.1 L26.8 46.6 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M39 46.6 L42.7 51.6 L35.6 53.7 L32 54.1 L37.2 46.6 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M22.8 51.0 L28.6 52.7 M41.2 51.0 L35.4 52.7" fill="none" stroke="${outfit.dark}" stroke-width="0.68" stroke-dasharray="1.3 1.2" opacity="0.58"/>
      <line x1="32" y1="54.1" x2="32" y2="65" stroke="${INK}" stroke-width="1.1"/>
      <line x1="33.2" y1="55.2" x2="33.2" y2="64.6" stroke="${outfit.dark}" stroke-width="0.7" opacity="0.36"/>
      <circle cx="32" cy="57.8" r="0.95" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.45"/>
      <circle cx="32" cy="62" r="0.95" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.45"/>
      <rect x="37.2" y="56.5" width="7.8" height="6.2" rx="1" fill="${outfit.dark}" opacity="0.28" stroke="${INK}" stroke-width="0.95"/>
      <line x1="38.1" y1="57.6" x2="44.1" y2="57.6" stroke="${outfit.light}" stroke-width="0.7" opacity="0.75"/>
      <line x1="39.8" y1="53.4" x2="39.8" y2="58.6" stroke="${INK}" stroke-width="1.45" stroke-linecap="round"/>
      <line x1="39.8" y1="53.4" x2="39.8" y2="55.4" stroke="#c83428" stroke-width="1.55" stroke-linecap="round"/>
      <line x1="40.6" y1="54.1" x2="40.6" y2="56.6" stroke="#e4b756" stroke-width="0.75" stroke-linecap="round"/>`;
  }

  if (outfitStyle === 'apron_tunic') {
    return `
      ${neck}
      <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.35"/>
      ${shoulderFolds(outfit.dark, outfit.light)}
      <path d="M21.2 47.4 L24.6 46.9 L25.6 54.4 L38.4 54.4 L39.4 46.9 L42.8 47.4 L44.4 65 L19.6 65 Z" fill="#f5eddc" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
      <path d="M25.6 55.6 L38.4 55.6" stroke="#c8b698" stroke-width="0.75" stroke-dasharray="1.6 1.3"/>
      <path d="M21.2 58.6 Q22.0 61.5 21.4 64.2 M42.8 58.6 Q42.0 61.5 42.6 64.2" fill="none" stroke="#d5c6ab" stroke-width="0.85" stroke-linecap="round"/>
      <rect x="26.5" y="57.6" width="11" height="5.4" rx="1.2" fill="#e8dbc2" stroke="${INK}" stroke-width="0.95"/>
      <line x1="27.4" y1="58.8" x2="36.6" y2="58.8" stroke="#b9a582" stroke-width="0.7" stroke-dasharray="1.4 1.2"/>`;
  }

  // Default: mao_jacket (中山装 / 人民装)
  return `
    ${neck}
    <path d="${baseBody}" fill="${outfit.main}" stroke="${INK}" stroke-width="1.35"/>
    ${shoulderFolds(outfit.dark, outfit.light)}
    <path d="M25.4 46.5 L26.6 50.6 L32 51.7 L37.4 50.6 L38.6 46.5 Q32 48.2 25.4 46.5 Z" fill="${outfit.light}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M26.9 49.4 L32 50.4 L37.1 49.4" fill="none" stroke="${outfit.dark}" stroke-width="0.7" stroke-dasharray="1.4 1.2" opacity="0.62"/>
    <line x1="32" y1="51.7" x2="32" y2="65" stroke="${INK}" stroke-width="1.15"/>
    <line x1="33.3" y1="52.6" x2="33.3" y2="64.6" stroke="${outfit.light}" stroke-width="0.68" stroke-dasharray="1.5 1.4" opacity="0.52"/>
    <circle cx="29.9" cy="55.4" r="1.05" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.55"/>
    <circle cx="29.6" cy="55.1" r="0.3" fill="${outfit.light}" opacity="0.8"/>
    <circle cx="29.9" cy="60.4" r="1.05" fill="${outfit.dark}" stroke="${INK}" stroke-width="0.55"/>
    <circle cx="29.6" cy="60.1" r="0.3" fill="${outfit.light}" opacity="0.8"/>
    <path d="M18.5 55.6 L26.2 55.6 L25.8 58.3 L18.9 58.3 Z M37.8 55.6 L45.5 55.6 L45.1 58.3 L38.2 58.3 Z" fill="${outfit.dark}" opacity="0.42" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>
    <line x1="19.3" y1="56.5" x2="25.4" y2="56.5" stroke="${outfit.light}" stroke-width="0.68" opacity="0.62"/>
    <line x1="38.6" y1="56.5" x2="44.7" y2="56.5" stroke="${outfit.light}" stroke-width="0.68" opacity="0.62"/>`;
}

function renderTorsoAccessory(accessory) {
  if (accessory === 'red_scarf') {
    return `
      <g stroke="${INK}" stroke-width="1.1" stroke-linejoin="round">
        <path d="M24.2 46.8 Q32 52.8 39.8 46.8 L41.2 49.4 Q32 56.2 22.8 49.4 Z" fill="#cc3226"/>
        <path d="M25.2 48.9 Q32 53.6 38.8 48.9" fill="none" stroke="#ef6d5d" stroke-width="0.8" stroke-linecap="round" opacity="0.68"/>
        <path d="M30.2 53.2 L26.4 61.3 L31.2 59.4 L32.2 54.4 Z" fill="#b0241a"/>
        <path d="M33.6 53.2 L38 61.6 L33.2 59.8 L31.8 54.4 Z" fill="#db4032"/>
        <path d="M33.4 55.0 L36.1 59.9" fill="none" stroke="#f07262" stroke-width="0.72" stroke-linecap="round" opacity="0.65"/>
        <circle cx="32" cy="53.2" r="2.2" fill="#e24a3b"/>
        <path d="M30.9 52.4 Q32 51.7 33.1 52.4" fill="none" stroke="#f79688" stroke-width="0.7" stroke-linecap="round" opacity="0.72"/>
      </g>`;
  }
  if (accessory === 'towel_neck') {
    return `
      <g>
        <path d="M23.5 46.8 C22.5 51.5, 22.4 58, 23.2 64.5 L28 64.5 C27.8 58.5, 28.2 53.4, 29.4 50.6 Q32 52.2 34.6 50.6 C35.8 53.4, 36.2 58.5, 36 64.5 L40.8 64.5 C41.6 58, 41.5 51.5, 40.5 46.8 Q32 51.6 23.5 46.8 Z" fill="#f7f2e5" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M24.8 49.4 C24.3 53.5, 24.4 56.8, 25.0 59.2 M39.2 49.4 C39.7 53.5, 39.6 56.8, 39.0 59.2" fill="none" stroke="#d5c9b0" stroke-width="0.85" stroke-linecap="round"/>
        <path d="M26.5 51.6 Q26.1 55.4 26.6 58.8 M37.5 51.6 Q37.9 55.4 37.4 58.8" fill="none" stroke="#fffdf7" stroke-width="0.8" stroke-linecap="round" opacity="0.85"/>
        <line x1="23.2" y1="60.1" x2="27.8" y2="60.1" stroke="#c84035" stroke-width="1.35"/>
        <line x1="36.2" y1="60.1" x2="40.8" y2="60.1" stroke="#c84035" stroke-width="1.35"/>
        <line x1="23.2" y1="62.1" x2="27.8" y2="62.1" stroke="#36658c" stroke-width="0.95"/>
        <line x1="36.2" y1="62.1" x2="40.8" y2="62.1" stroke="#36658c" stroke-width="0.95"/>
      </g>`;
  }
  if (accessory === 'satchel') {
    return `
      <g>
        <path d="M41.5 47 L46.2 48.2 L23.5 65 L17.6 65 Z" fill="#8d7949" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M42.2 48.3 L20.2 64.5 M44.9 49.1 L22.9 65" fill="none" stroke="#b8a16b" stroke-width="0.7" stroke-dasharray="1.6 1.4" opacity="0.72"/>
        <rect x="33.4" y="52.8" width="4.4" height="3.2" rx="0.7" transform="rotate(-34 35.6 54.4)" fill="#daa538" stroke="${INK}" stroke-width="0.85"/>
        <circle cx="34.9" cy="53.6" r="0.42" fill="#fff2c4" opacity="0.88"/>
      </g>`;
  }
  return '';
}

function renderStorybookEye(cx, cy, side, { isF, variant, skin }) {
  // side: -1 for viewer's left eye, +1 for viewer's right eye
  const dir = side;
  const irisX = cx + dir * -0.05;
  const irisY = cy + 0.08;
  const catchMainX = irisX - 0.62;
  const catchMainY = irisY - 0.72;
  const catchSubX = irisX + 0.62;
  const catchSubY = irisY + 0.68;

  if (variant === 'cheerful') {
    const outerX = cx + dir * 2.55;
    const innerX = cx - dir * 2.3;
    const wing = isF
      ? `<path d="M${outerX.toFixed(2)} ${(cy + 0.35).toFixed(2)} Q${(outerX + dir * 0.75).toFixed(2)} ${(cy - 0.1).toFixed(2)} ${(outerX + dir * 1.05).toFixed(2)} ${(cy - 0.45).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="0.95" stroke-linecap="round"/>`
      : '';
    return `
      <g>
        <path d="M${(cx - dir * 1.8).toFixed(2)} ${(cy - 2.3).toFixed(2)} Q${cx.toFixed(2)} ${(cy - 3.35).toFixed(2)} ${(cx + dir * 2.05).toFixed(2)} ${(cy - 2.0).toFixed(2)}" fill="none" stroke="${INK_SOFT}" stroke-width="0.7" stroke-linecap="round" opacity="0.44"/>
        <path d="M${innerX.toFixed(2)} ${(cy + 0.45).toFixed(2)} Q${cx.toFixed(2)} ${(cy - 2.25).toFixed(2)} ${outerX.toFixed(2)} ${(cy + 0.35).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="${isF ? 1.4 : 1.45}" stroke-linecap="round"/>
        ${wing}
        <path d="M${(cx - dir * 1.35).toFixed(2)} ${(cy + 1.55).toFixed(2)} Q${cx.toFixed(2)} ${(cy + 1.05).toFixed(2)} ${(cx + dir * 1.55).toFixed(2)} ${(cy + 1.5).toFixed(2)}" fill="none" stroke="${skin.shade}" stroke-width="0.75" stroke-linecap="round" opacity="0.62"/>
      </g>`;
  }

  const scleraRy = variant === 'determined' ? 1.85 : variant === 'gentle' ? 2.05 : 2.0;
  const irisRy = variant === 'determined' ? 1.78 : 1.94;
  const lidTopY = variant === 'determined' ? cy - 2.25 : cy - 2.55;
  const lidOuterY = variant === 'determined' ? cy - 0.4 : cy - 0.25;
  const lidInnerY = cy - 0.15;
  const outerX = cx + dir * 2.55;
  const innerX = cx - dir * 2.35;

  const creasePath = `M${(cx - dir * 1.75).toFixed(2)} ${(cy - 2.65).toFixed(2)} Q${cx.toFixed(2)} ${(cy - 3.65).toFixed(2)} ${(cx + dir * 2.15).toFixed(2)} ${(cy - 2.4).toFixed(2)}`;
  const lashPath = isF
    ? `M${innerX.toFixed(2)} ${lidInnerY.toFixed(2)} Q${cx.toFixed(2)} ${lidTopY.toFixed(2)} ${outerX.toFixed(2)} ${lidOuterY.toFixed(2)} Q${(outerX + dir * 0.72).toFixed(2)} ${(lidOuterY - 0.35).toFixed(2)} ${(outerX + dir * 0.98).toFixed(2)} ${(lidOuterY - 0.72).toFixed(2)}`
    : `M${innerX.toFixed(2)} ${lidInnerY.toFixed(2)} Q${cx.toFixed(2)} ${lidTopY.toFixed(2)} ${outerX.toFixed(2)} ${lidOuterY.toFixed(2)}`;

  return `
    <g>
      <ellipse cx="${cx.toFixed(2)}" cy="${(cy + 0.1).toFixed(2)}" rx="2.45" ry="${scleraRy.toFixed(2)}" fill="#fffaf3" opacity="0.94"/>
      <ellipse cx="${irisX.toFixed(2)}" cy="${irisY.toFixed(2)}" rx="1.78" ry="${irisRy.toFixed(2)}" fill="${IRIS_DARK}"/>
      <ellipse cx="${irisX.toFixed(2)}" cy="${(irisY + 0.82).toFixed(2)}" rx="1.22" ry="0.76" fill="${IRIS_WARM}" opacity="0.9"/>
      <circle cx="${irisX.toFixed(2)}" cy="${(irisY - 0.15).toFixed(2)}" r="0.78" fill="#17110f"/>
      <circle cx="${catchMainX.toFixed(2)}" cy="${catchMainY.toFixed(2)}" r="0.62" fill="#fffdf8"/>
      <circle cx="${catchSubX.toFixed(2)}" cy="${catchSubY.toFixed(2)}" r="0.31" fill="#fff4e2" opacity="0.84"/>
      <path d="${lashPath}" fill="none" stroke="${INK}" stroke-width="${isF ? 1.38 : 1.32}" stroke-linecap="round"/>
      <path d="${creasePath}" fill="none" stroke="${INK_SOFT}" stroke-width="0.7" stroke-linecap="round" opacity="0.46"/>
      <path d="M${(cx - dir * 1.4).toFixed(2)} ${(cy + 2.1).toFixed(2)} Q${cx.toFixed(2)} ${(cy + 2.45).toFixed(2)} ${(cx + dir * 1.65).toFixed(2)} ${(cy + 1.98).toFixed(2)}" fill="none" stroke="${skin.shade}" stroke-width="0.72" stroke-linecap="round" opacity="0.54"/>
    </g>`;
}

function renderFaceDetails(expression, ageGroup, tier, accessory, hair, skin, gender) {
  const isF = gender === 'f';
  const browColor = hair.brow || INK;
  const browW = isF ? 1.12 : 1.38;
  let brows = '';
  let eyes = '';
  let mouth = '';

  if (expression === 'determined') {
    brows = `
      <path d="M22.7 27.0 Q26.4 25.9 29.5 27.3" fill="none" stroke="${browColor}" stroke-width="${(browW + 0.08).toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.3 27.0 Q37.6 25.9 34.5 27.3" fill="none" stroke="${browColor}" stroke-width="${(browW + 0.08).toFixed(2)}" stroke-linecap="round"/>`;
    eyes =
      renderStorybookEye(26.35, 31.15, -1, { isF, variant: 'determined', skin }) +
      renderStorybookEye(37.65, 31.15, 1, { isF, variant: 'determined', skin });
    mouth = `
      <path d="M28.8 38.7 Q32 39.7 35.4 38.3" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M30.5 40.0 Q32 40.4 33.5 39.9" fill="none" stroke="${skin.lip}" stroke-width="0.85" stroke-linecap="round" opacity="0.48"/>`;
  } else if (expression === 'cheerful') {
    brows = `
      <path d="M22.9 26.5 Q26.3 24.8 29.3 26.2" fill="none" stroke="${browColor}" stroke-width="${browW.toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.1 26.5 Q37.7 24.8 34.7 26.2" fill="none" stroke="${browColor}" stroke-width="${browW.toFixed(2)}" stroke-linecap="round"/>`;
    eyes =
      renderStorybookEye(26.35, 31.3, -1, { isF, variant: 'cheerful', skin }) +
      renderStorybookEye(37.65, 31.3, 1, { isF, variant: 'cheerful', skin });
    mouth = `
      <path d="M28.3 37.9 Q32 42.1 35.7 37.9 Z" fill="#b9483e" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>
      <path d="M29.9 40.2 Q32 39.1 34.1 40.2 Q32 41.3 29.9 40.2 Z" fill="#d96e62" opacity="0.88"/>
      <path d="M29.4 38.3 L34.6 38.3" stroke="#fff8ef" stroke-width="1.05" stroke-linecap="round"/>`;
  } else if (expression === 'gentle') {
    brows = `
      <path d="M23.1 27.1 Q26.4 25.5 29.3 26.6" fill="none" stroke="${browColor}" stroke-width="${(browW - 0.05).toFixed(2)}" stroke-linecap="round"/>
      <path d="M40.9 27.1 Q37.6 25.5 34.7 26.6" fill="none" stroke="${browColor}" stroke-width="${(browW - 0.05).toFixed(2)}" stroke-linecap="round"/>`;
    eyes =
      renderStorybookEye(26.35, 31.25, -1, { isF, variant: 'gentle', skin }) +
      renderStorybookEye(37.65, 31.25, 1, { isF, variant: 'gentle', skin });
    mouth = `
      <path d="M29.1 38.4 Q32 40.5 34.9 38.4" fill="none" stroke="${INK}" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M30.4 39.9 Q32 40.5 33.6 39.9" fill="none" stroke="${skin.lip}" stroke-width="0.9" stroke-linecap="round" opacity="0.52"/>`;
  } else {
    // smile
    brows = `
      <path d="M22.9 26.8 Q26.4 25.3 29.4 26.5" fill="none" stroke="${browColor}" stroke-width="${browW.toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.1 26.8 Q37.6 25.3 34.6 26.5" fill="none" stroke="${browColor}" stroke-width="${browW.toFixed(2)}" stroke-linecap="round"/>`;
    eyes =
      renderStorybookEye(26.35, 31.2, -1, { isF, variant: 'smile', skin }) +
      renderStorybookEye(37.65, 31.2, 1, { isF, variant: 'smile', skin });
    mouth = `
      <path d="M28.4 38.1 Q32 41.0 35.6 38.1" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M30.3 39.9 Q32 40.6 33.7 39.9" fill="none" stroke="${skin.lip}" stroke-width="0.88" stroke-linecap="round" opacity="0.5"/>`;
  }

  const elderLines = (ageGroup === 'elder' || tier === 'elder')
    ? `
      <path d="M21.2 31.5 L22.7 32.1 M21.4 32.8 L22.6 32.9 M42.8 31.5 L41.3 32.1 M42.6 32.8 L41.4 32.9" stroke="${INK_SOFT}" stroke-width="0.72" stroke-linecap="round" opacity="0.44"/>
      <path d="M26.2 37.4 Q25.4 39.1 26.4 40.5 M37.8 37.4 Q38.6 39.1 37.6 40.5" fill="none" stroke="${INK_SOFT}" stroke-width="0.72" stroke-linecap="round" opacity="0.34"/>`
    : '';

  const nose = `
    <path d="M31.6 32.5 Q32.7 34.5 31.2 35.2" fill="none" stroke="${INK_SOFT}" stroke-width="0.98" stroke-linecap="round" opacity="0.74"/>
    <path d="M31.1 35.5 Q32.1 36.1 32.9 35.5" fill="none" stroke="${skin.shade}" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
    <circle cx="31.3" cy="34.1" r="0.42" fill="${skin.hi}" opacity="0.72"/>`;

  const mustache = accessory === 'mustache'
    ? `
      <g>
        <path d="M26.2 38.3 C27.8 36.1, 30.8 36.1, 32 37.3 C33.2 36.1, 36.2 36.1, 37.8 38.3 C35.7 38.9, 33.4 38.5, 32 38.0 C30.6 38.5, 28.3 38.9, 26.2 38.3 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>
        <path d="M28.2 37.5 Q30.1 36.9 31.3 37.5 M35.8 37.5 Q33.9 36.9 32.7 37.5" fill="none" stroke="${hair.hi}" stroke-width="0.75" stroke-linecap="round" opacity="0.82"/>
      </g>`
    : '';

  const glasses = accessory === 'glasses'
    ? `
      <g>
        <circle cx="26.35" cy="31.3" r="4.15" fill="#fffdf6" fill-opacity="0.24" stroke="#3c3027" stroke-width="1.25"/>
        <circle cx="37.65" cy="31.3" r="4.15" fill="#fffdf6" fill-opacity="0.24" stroke="#3c3027" stroke-width="1.25"/>
        <circle cx="26.35" cy="31.3" r="3.6" fill="none" stroke="#9b7b56" stroke-width="0.55" opacity="0.45"/>
        <circle cx="37.65" cy="31.3" r="3.6" fill="none" stroke="#9b7b56" stroke-width="0.55" opacity="0.45"/>
        <path d="M30.5 31.1 Q32 30.2 33.5 31.1" fill="none" stroke="#3c3027" stroke-width="1.2"/>
        <line x1="22.2" y1="30.7" x2="19.2" y2="30.3" stroke="#3c3027" stroke-width="1.1"/>
        <line x1="41.8" y1="30.7" x2="44.8" y2="30.3" stroke="#3c3027" stroke-width="1.1"/>
        <path d="M24.0 29.4 L25.6 28.1 M24.7 30.1 L25.5 29.4" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.82"/>
        <path d="M35.3 29.4 L36.9 28.1 M36.0 30.1 L36.8 29.4" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.82"/>
      </g>`
    : '';

  return `${elderLines}${brows}${eyes}${nose}${mouth}${mustache}${glasses}`;
}

function renderFrontHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'balding_elder') {
    return `
      <g>
        <g fill="${hair.fill}" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round">
          <path d="M18.6 28.6 C18.1 24.4, 19.6 21.5, 22.4 20.5 C21.8 23.6, 21.4 26.8, 21.2 29.8 Z"/>
          <path d="M45.4 28.6 C45.9 24.4, 44.4 21.5, 41.6 20.5 C42.2 23.6, 42.6 26.8, 42.8 29.8 Z"/>
        </g>
        <path d="M19.8 25.6 Q20.4 23.5 21.3 22.1 M44.2 25.6 Q43.6 23.5 42.7 22.1" fill="none" stroke="${hair.hi}" stroke-width="0.8" stroke-linecap="round"/>
      </g>`;
  }

  if (hairStyle === 'crew') {
    const topY = hasHat ? 18.8 : 16.0;
    return `
      <g>
        <path d="M20.6 26.2 Q26.4 23.2 32 23.4 Q37.6 23.2 43.4 26.2 L43.2 22.2 L20.8 22.2 Z" fill="${hair.deep}" opacity="0.52"/>
        <path d="M19.2 28.5 C18.6 21.0, 23.0 ${topY}, 32 ${topY} C41.0 ${topY}, 45.4 21.0, 44.8 28.5 L43.4 28.5 C43.0 24.8, 41.5 22.7, 38.7 22.3 C34.5 22.8, 29.5 22.8, 25.3 22.3 C22.5 22.7, 21.0 24.8, 20.6 28.5 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        ${hasHat ? '' : `
          <path d="M24.6 19.2 Q32 17.5 39.4 19.2" fill="none" stroke="${hair.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M27.4 18.0 Q32 16.9 36.6 18.0" fill="none" stroke="${hair.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.7"/>`}
      </g>`;
  }

  if (hairStyle === 'side_part') {
    const topY = hasHat ? 18.2 : 15.0;
    return `
      <g>
        <path d="M20.6 27.8 C22.2 24.2, 27.4 25.4, 34.4 24.4 C38.6 23.8, 41.8 24.8, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${hair.deep}" opacity="0.54"/>
        <path d="M18.9 29.4 C17.9 20.6, 23.2 ${topY}, 32.5 ${topY} C41.5 ${topY}, 45.9 20.6, 44.9 29.4 L43.4 29.2 C43.1 25.4, 41.3 23.3, 38.1 22.5 C34.2 25.1, 28.2 24.6, 24.8 22.2 C22.3 24.1, 21.0 26.3, 20.6 29.4 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M26.6 23.5 Q29.4 25.1 32.2 24.5" fill="none" stroke="${INK}" stroke-width="0.8" stroke-linecap="round" opacity="0.65"/>
        ${hasHat ? `
          <path d="M21.4 24.6 Q24.4 22.6 28.4 23.3" fill="none" stroke="${hair.hi}" stroke-width="0.85" stroke-linecap="round" opacity="0.75"/>` : `
          <path d="M24.8 19.0 Q32.4 17.0 39.2 19.6" fill="none" stroke="${hair.hi}" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M27.6 17.6 Q33.2 16.3 37.8 18.0" fill="none" stroke="${hair.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.72"/>
          <path d="M36.5 20.8 Q39.5 21.8 41.8 24.2" fill="none" stroke="${hair.hi}" stroke-width="0.85" stroke-linecap="round" opacity="0.75"/>`}
      </g>`;
  }

  if (hairStyle === 'twin_braids' || hairStyle === 'bob') {
    const topY = hasHat ? 18.4 : 15.4;
    return `
      <g>
        <path d="M20.6 28.4 C22.4 24.5, 26.8 24.6, 30.2 26.0 C31.4 24.2, 32.6 24.2, 33.8 26.0 C37.2 24.6, 41.6 24.5, 43.4 28.4 L43.8 22.4 L20.2 22.4 Z" fill="${hair.deep}" opacity="0.56"/>
        <path d="M18.7 29.8 C18.1 20.5, 23.4 ${topY}, 32 ${topY} C40.6 ${topY}, 45.9 20.5, 45.3 29.8 L43.4 29.5 C42.8 25.6, 40.5 23.5, 36.8 23.3 C35.5 24.4, 34.4 25.3, 33.4 25.5 C32.8 24.3, 32.4 23.2, 32.0 22.3 C31.6 23.2, 31.2 24.3, 30.6 25.5 C29.6 25.3, 28.5 24.4, 27.2 23.3 C23.5 23.5, 21.2 25.6, 20.6 29.5 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M25.6 23.4 Q26.6 25.1 27.4 25.9 M38.4 23.4 Q37.4 25.1 36.6 25.9" fill="none" stroke="${hair.deep}" stroke-width="0.8" stroke-linecap="round" opacity="0.72"/>
        ${hasHat ? `
          <path d="M22.2 24.0 Q25.0 22.4 28.2 23.2 M41.8 24.0 Q39.0 22.4 35.8 23.2" fill="none" stroke="${hair.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.75"/>` : `
          <path d="M24.6 19.2 Q32 16.9 39.4 19.2" fill="none" stroke="${hair.hi}" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M27.2 17.8 Q32 16.3 36.8 17.8" fill="none" stroke="${hair.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.76"/>
          <path d="M21.8 22.8 Q24.2 20.8 27.6 21.2 M42.2 22.8 Q39.8 20.8 36.4 21.2" fill="none" stroke="${hair.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.7"/>`}
      </g>`;
  }

  if (hairStyle === 'single_braid' || hairStyle === 'bun') {
    const topY = hasHat ? 18.4 : 15.6;
    return `
      <g>
        <path d="M20.6 28.0 C22.5 24.4, 27.6 25.4, 32.2 24.4 C36.8 23.5, 41.4 24.4, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${hair.deep}" opacity="0.52"/>
        <path d="M18.9 29.4 C18.3 20.6, 23.5 ${topY}, 32 ${topY} C40.5 ${topY}, 45.7 20.6, 45.1 29.4 L43.4 29.3 C43.0 25.3, 40.5 23.1, 36.2 22.7 C32.6 23.4, 28.4 24.9, 24.4 23.1 C22.0 24.4, 21.0 26.6, 20.6 29.3 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M21.5 25.8 Q22.0 27.8 21.4 29.2 M42.5 25.8 Q42.0 27.8 42.6 29.2" fill="none" stroke="${hair.fill}" stroke-width="0.85" stroke-linecap="round"/>
        ${hasHat ? `
          <path d="M23.0 23.8 Q27.6 22.4 33.4 22.9" fill="none" stroke="${hair.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.72"/>` : `
          <path d="M24.8 19.3 Q32 17.2 39.2 19.3" fill="none" stroke="${hair.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M27.6 18.0 Q32 16.7 36.4 18.0" fill="none" stroke="${hair.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>`}
      </g>`;
  }

  // Default: short_crop
  const topY = hasHat ? 18.4 : 15.2;
  return `
    <g>
      <path d="M20.6 28.0 C22.4 24.2, 26.8 25.2, 31.8 24.6 C36.8 25.2, 41.6 24.2, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${hair.deep}" opacity="0.54"/>
      <path d="M18.9 29.0 C18.1 20.3, 23.2 ${topY}, 32 ${topY} C40.8 ${topY}, 45.9 20.3, 45.1 29.0 L43.4 28.9 C43.0 25.1, 41.2 23.2, 38.2 22.8 C37.2 23.8, 36.4 24.6, 35.5 24.9 C34.8 23.8, 34.0 23.0, 33.1 22.4 C32.0 23.8, 31.0 24.7, 30.0 25.0 C29.1 23.8, 28.2 23.0, 27.2 22.5 C26.2 23.5, 25.4 24.2, 24.6 24.4 C22.2 24.4, 21.0 26.4, 20.6 28.9 Z" fill="${hair.fill}" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round"/>
      ${hasHat ? `
        <path d="M22.4 23.8 Q26.4 22.5 31.4 23.2" fill="none" stroke="${hair.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.72"/>` : `
        <path d="M25.0 18.9 Q32 16.9 39.0 18.9" fill="none" stroke="${hair.hi}" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M27.6 17.6 Q32 16.3 36.4 17.6" fill="none" stroke="${hair.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>
        <path d="M22.4 22.4 Q24.8 20.7 27.6 21.1 M41.6 22.4 Q39.2 20.7 36.4 21.1" fill="none" stroke="${hair.hi}" stroke-width="0.8" stroke-linecap="round" opacity="0.68"/>`}
    </g>`;
}

function renderFrontHat(hat) {
  if (!hat || hat === 'none') return '';

  if (hat === 'straw_conical') {
    return `
      <g>
        <path d="M20.8 24.4 Q24.4 41.6 32 45.4 Q39.6 41.6 43.2 24.4" fill="none" stroke="#6f4f28" stroke-width="0.9" stroke-dasharray="1.8 1.2" opacity="0.7"/>
        <path d="M4.4 23.8 L32 6.0 L59.6 23.8 Q32 19.2 4.4 23.8 Z" fill="#e6c674" stroke="${INK}" stroke-width="1.38" stroke-linejoin="round"/>
        <path d="M32 6.8 L56.8 22.9 Q44.2 20.6 32 20.8 Z" fill="#cca34b" opacity="0.44"/>
        <path d="M7.6 22.6 L32 7.4 L22.2 21.2 Z" fill="#f7e2a3" opacity="0.42"/>
        <path d="M12.2 21.8 L32 8.6 M18.6 20.9 L32 9.0 M25.2 20.3 L32 9.4 M38.8 20.3 L32 9.4 M45.4 20.9 L32 9.0 M51.8 21.8 L32 8.6" stroke="#b38838" stroke-width="0.82" stroke-linecap="round" opacity="0.85"/>
        <path d="M10.4 20.3 Q32 16.6 53.6 20.3 M16.4 16.4 Q32 13.7 47.6 16.4 M22.6 12.6 Q32 10.9 41.4 12.6" fill="none" stroke="#ae8334" stroke-width="0.8" stroke-dasharray="2.4 1.2" opacity="0.78"/>
        <path d="M15.2 19.4 L17.4 18.2 M23.4 17.8 L25.6 16.9 M38.4 16.9 L40.6 17.8 M46.6 18.2 L48.8 19.4" stroke="#8f6724" stroke-width="0.68" stroke-linecap="round" opacity="0.58"/>
        <path d="M28.1 9.1 Q32 6.2 35.9 9.1" fill="#cfa64f" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>
      </g>`;
  }

  if (hat === 'straw_brim') {
    return `
      <g>
        <path d="M17.4 21.8 C17.8 11.2, 46.2 11.2, 46.6 21.8 Z" fill="#eacc7d" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M34.2 12.2 C41.6 13.0, 45.6 16.4, 46.2 21.6 L36.6 21.6 C37.2 17.2, 36.2 14.0, 34.2 12.2 Z" fill="#cca24b" opacity="0.38"/>
        <path d="M20.2 17.8 Q32 15.6 43.8 17.8 M22.2 14.9 Q32 13.1 41.8 14.9" fill="none" stroke="#b58b3a" stroke-width="0.82" stroke-dasharray="2.2 1.2" opacity="0.82"/>
        <path d="M22.8 19.2 L24.2 16.2 M28.2 19.0 L28.8 15.4 M35.8 19.0 L35.2 15.4 M41.2 19.2 L39.8 16.2" stroke="#b58b3a" stroke-width="0.7" opacity="0.55"/>
        <path d="M21.4 13.8 Q26.2 12.2 30.8 12.6" fill="none" stroke="#faf0c8" stroke-width="0.9" stroke-linecap="round" opacity="0.7"/>
        <path d="M17.6 20.1 Q32 22.7 46.4 20.1 L46.6 22.3 Q32 25.1 17.4 22.3 Z" fill="#b7362a" stroke="${INK}" stroke-width="1.0"/>
        <path d="M20.0 21.2 Q32 23.2 44.0 21.2" fill="none" stroke="#e46b5c" stroke-width="0.7" opacity="0.65"/>
        <path d="M8.2 23.4 Q32 18.2 55.8 23.4 Q32 26.9 8.2 23.4 Z" fill="#e4c470" stroke="${INK}" stroke-width="1.32" stroke-linejoin="round"/>
        <path d="M12.6 23.3 Q32 20.2 51.4 23.3" fill="none" stroke="#b58b3a" stroke-width="0.78" stroke-dasharray="2.2 1.3" opacity="0.72"/>
        <path d="M14.2 22.0 Q24.4 20.0 34.4 20.3" fill="none" stroke="#fbf0ca" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
      </g>`;
  }

  if (hat === 'liberation_cap') {
    return `
      <g>
        <path d="M17.9 22.8 C17.7 14.2, 23 11.2, 32 11.2 C41 11.2, 46.3 14.2, 46.1 22.8 Z" fill="#556d42" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M36.8 12.2 C42.4 13.4, 45.8 16.4, 45.9 22.4 L39.2 22.4 C39.4 17.2, 38.6 14.0, 36.8 12.2 Z" fill="#3f5430" opacity="0.45"/>
        <path d="M20.8 15.2 Q32 13.3 43.2 15.2" fill="none" stroke="#75945d" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M22.2 20.6 Q32 19.0 41.8 20.6" fill="none" stroke="#75945d" stroke-width="0.72" stroke-dasharray="1.6 1.3" opacity="0.62"/>
        <path d="M18.1 22.2 Q32 19.5 45.9 22.2 Q41.5 25.5 32 24.9 Q22.5 25.5 18.1 22.2 Z" fill="#3a4d2b" stroke="${INK}" stroke-width="1.28" stroke-linejoin="round"/>
        <path d="M21.4 22.6 Q32 21.0 42.6 22.6" fill="none" stroke="#5b7547" stroke-width="0.75" opacity="0.65"/>
        <polygon points="32,14.3 32.85,16.75 35.45,16.8 33.35,18.35 34.12,20.75 32,19.3 29.88,20.75 30.65,18.35 28.55,16.8 31.15,16.75" fill="#d42f25" stroke="#851b14" stroke-width="0.55" stroke-linejoin="round"/>
        <circle cx="31.7" cy="17.1" r="0.45" fill="#ff9e8f" opacity="0.72"/>
      </g>`;
  }

  if (hat === 'blue_worker_cap') {
    return `
      <g>
        <path d="M17.7 23 C17.3 14.0, 23 11.0, 32 11.0 C41 11.0, 46.7 14.0, 46.3 23 Z" fill="#33537c" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M37.4 12.2 C42.8 13.5, 46.1 16.6, 46.1 22.6 L39.6 22.6 C39.8 17.4, 39.0 14.1, 37.4 12.2 Z" fill="#233b59" opacity="0.46"/>
        <path d="M25.5 12.5 Q24.0 17.4 24.2 21.8 M38.5 12.5 Q40.0 17.4 39.8 21.8" fill="none" stroke="#5780b4" stroke-width="0.88" stroke-dasharray="1.8 1.2" opacity="0.75"/>
        <path d="M21.8 15.2 Q26.8 13.4 31.4 13.6" fill="none" stroke="#6b94c7" stroke-width="0.9" stroke-linecap="round" opacity="0.62"/>
        <circle cx="32" cy="11.1" r="1.45" fill="#233b59" stroke="${INK}" stroke-width="0.85"/>
        <circle cx="31.6" cy="10.7" r="0.42" fill="#7da4d4" opacity="0.85"/>
        <path d="M18.3 22.2 Q32 19.5 45.7 22.2 Q41 25.6 32 25.0 Q23 25.6 18.3 22.2 Z" fill="#213856" stroke="${INK}" stroke-width="1.28" stroke-linejoin="round"/>
        <path d="M21.4 22.5 Q32 21.0 42.6 22.5" fill="none" stroke="#486e9e" stroke-width="0.75" opacity="0.68"/>
      </g>`;
  }

  if (hat === 'towel_wrap') {
    return `
      <g>
        <g stroke="${INK}" stroke-width="1.25" stroke-linejoin="round">
          <path d="M44.0 17.5 C47.3 13.4, 51.7 13.7, 51.5 17.4 C51.2 19.5, 48.2 20.6, 45.2 20.4 Z" fill="#f8f3e6"/>
          <path d="M44.6 19.8 C48.4 19.2, 52.5 20.8, 51.2 23.7 C50.2 25.3, 46.8 24.3, 44.2 22.4 Z" fill="#ebe1cc"/>
          <path d="M17.3 23.8 C17.1 16.5, 23 13.5, 32 13.5 C41 13.5, 46.9 16.5, 46.7 23.8 Q32 20.3 17.3 23.8 Z" fill="#fbf6ea"/>
        </g>
        <path d="M45.8 17.6 Q48.3 16.0 50.1 16.9 M45.6 21.3 Q48.2 21.5 50.0 22.6" fill="none" stroke="#c8ba9b" stroke-width="0.85" stroke-linecap="round"/>
        <path d="M19.0 21.4 Q32 18.2 44.8 21.4" fill="none" stroke="#c7b898" stroke-width="0.95" stroke-linecap="round"/>
        <path d="M20.2 18.4 Q32 15.8 43.4 18.4" fill="none" stroke="#d4c7ab" stroke-width="0.9" stroke-linecap="round"/>
        <path d="M23.0 16.0 Q32 14.3 40.6 16.0" fill="none" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.82"/>
        <circle cx="44.8" cy="19.6" r="2.25" fill="#f3ebd6" stroke="${INK}" stroke-width="1.15"/>
        <path d="M43.8 19.2 Q44.8 18.4 45.8 19.4" fill="none" stroke="#c8ba9b" stroke-width="0.75" stroke-linecap="round"/>
      </g>`;
  }

  if (hat === 'red_kerchief') {
    return `
      <g>
        <path d="M17.1 26.4 C16.9 16.7, 23.4 13.5, 32 13.5 C40.6 13.5, 47.1 16.7, 46.9 26.4 C45.2 22.1, 40.6 19.3, 32 19.3 C23.4 19.3, 18.8 22.1, 17.1 26.4 Z" fill="#cb372c" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M18.6 23.2 Q25.0 17.8 32 18.0 Q39.0 17.8 45.4 23.2" fill="none" stroke="#962119" stroke-width="0.95" stroke-linecap="round" opacity="0.62"/>
        <path d="M21.4 16.8 Q32 14.2 42.6 16.8" fill="none" stroke="#ea6b5d" stroke-width="0.85" stroke-linecap="round" opacity="0.58"/>
        <g fill="#fae3c6">
          <circle cx="24.8" cy="17.2" r="1.12"/>
          <circle cx="32" cy="16.1" r="1.18"/>
          <circle cx="39.2" cy="17.2" r="1.12"/>
          <circle cx="20.4" cy="20.2" r="0.72" opacity="0.82"/>
          <circle cx="43.6" cy="20.2" r="0.72" opacity="0.82"/>
        </g>
        <path d="M27.6 45.2 L32 46.9 L36.4 45.2 L35.4 49.6 L32 47.7 L28.6 49.6 Z" fill="#cb372c" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>
        <path d="M29.4 47.8 L31.2 46.8 M34.6 47.8 L32.8 46.8" stroke="#962119" stroke-width="0.75" stroke-linecap="round" opacity="0.7"/>
        <circle cx="32" cy="46.4" r="1.65" fill="#e34d3e" stroke="${INK}" stroke-width="0.85"/>
        <circle cx="31.5" cy="45.9" r="0.45" fill="#f9a496" opacity="0.72"/>
      </g>`;
  }

  return '';
}

function renderToolBadge(tool) {
  let glyph = '';
  if (tool === 'hoe') {
    glyph = `
      <line x1="48.8" y1="57.2" x2="56.4" y2="49.4" stroke="#7d532b" stroke-width="1.75" stroke-linecap="round"/>
      <path d="M54 48.2 L58.4 51.6 L56.8 53.2 L53.2 49.8 Z" fill="#64707a" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`;
  } else if (tool === 'shovel') {
    glyph = `
      <line x1="49" y1="57" x2="55.6" y2="50.4" stroke="#7d532b" stroke-width="1.65" stroke-linecap="round"/>
      <path d="M54.2 48.8 L58 48.2 L57.4 52.2 L54.6 51.8 Z" fill="#6a7782" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`;
  } else if (tool === 'sickle') {
    glyph = `
      <line x1="49.6" y1="56.8" x2="52.6" y2="53.8" stroke="#7d532b" stroke-width="1.75" stroke-linecap="round"/>
      <path d="M52.4 53.6 C54 48.6, 58.2 48.6, 57.6 52.8 C56.2 50.8, 54.4 51.2, 53.6 53.8 Z" fill="#7c8a94" stroke="${INK}" stroke-width="0.82" stroke-linejoin="round"/>`;
  } else if (tool === 'bucket') {
    glyph = `
      <path d="M49.6 51.4 L56.4 51.4 L55.4 57.2 L50.6 57.2 Z" fill="#3a7a99" stroke="${INK}" stroke-width="0.88" stroke-linejoin="round"/>
      <path d="M50.4 51.4 Q53 47.6 55.6 51.4" fill="none" stroke="${INK}" stroke-width="0.9"/>`;
  } else if (tool === 'clipboard') {
    glyph = `
      <rect x="49.5" y="48.8" width="7" height="8.6" rx="1" fill="#f7eedb" stroke="${INK}" stroke-width="0.9"/>
      <rect x="51.4" y="47.8" width="3.2" height="1.7" rx="0.5" fill="#9a6c34" stroke="${INK}" stroke-width="0.68"/>
      <line x1="51" y1="51.8" x2="55" y2="51.8" stroke="#2f6a37" stroke-width="0.88"/>
      <line x1="51" y1="54.2" x2="54.4" y2="54.2" stroke="${INK}" stroke-width="0.82"/>`;
  } else {
    // basket
    glyph = `
      <path d="M49.2 52.2 L56.8 52.2 L55.8 57 L50.2 57 Z" fill="#cfa052" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M50.4 52.2 Q53 48 55.6 52.2" fill="none" stroke="#8c6226" stroke-width="0.95"/>`;
  }

  return `
    <g>
      <circle cx="53" cy="53" r="8.8" fill="#fcf6e9" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="53" cy="53" r="7.5" fill="none" stroke="#d8c39b" stroke-width="0.7" opacity="0.75"/>
      ${glyph}
    </g>`;
}

function buildFacePath(gender, ageGroup) {
  if (gender === 'f') {
    // Graceful softened oval with delicate cheekbones & gently tapered chin
    return 'M19.5 28.1 C19.4 18.1, 44.6 18.1, 44.5 28.1 C44.4 33.4, 42.7 38.2, 38.7 41.6 C36.3 43.7, 34.0 44.7, 32.0 44.8 C30.0 44.7, 27.7 43.7, 25.3 41.6 C21.3 38.2, 19.6 33.4, 19.5 28.1 Z';
  }
  if (ageGroup === 'youth') {
    // Warm softly rounded youthful contour
    return 'M19.4 28.2 C19.3 18.0, 44.7 18.0, 44.6 28.2 C44.5 33.8, 43.1 38.6, 39.4 41.8 C37.0 43.8, 34.4 44.7, 32.0 44.8 C29.6 44.7, 27.0 43.8, 24.6 41.8 C20.9 38.6, 19.5 33.8, 19.4 28.2 Z';
  }
  // Slightly sturdier, warm structured male jawline
  return 'M19.2 28.1 C19.2 17.9, 44.8 17.9, 44.8 28.1 C44.8 33.8, 43.6 38.6, 40.2 41.9 C37.8 43.9, 34.9 44.8, 32.0 44.9 C29.1 44.8, 26.2 43.9, 23.8 41.9 C20.4 38.6, 19.2 33.8, 19.2 28.1 Z';
}

/**
 * 渲染 1960–70年代中国乡土绘本插画风 2D SVG 社员半身肖像
 * @param {object} villager - 社员或名录角色对象
 * @param {object} [opts]
 * @param {number} [opts.size=48] - 输出像素尺寸
 * @param {string} [opts.className=''] - 附加 CSS 类名
 * @param {boolean} [opts.showTool=false] - 是否在右下角绘制农具微章
 * @returns {string} SVG 字符串
 */
export function renderVillagerPortraitSvg(villager, { size = 48, className = '', showTool = false } = {}) {
  const app = resolveVillagerAppearance(villager || {});
  const rosterMeta = resolveRosterMeta(villager);
  const tier = (villager && villager.tier) || (rosterMeta && rosterMeta.tier) || 'strong';
  const ageGroup = (villager && villager.ageGroup) || (rosterMeta && rosterMeta.ageGroup) || (tier === 'elder' ? 'elder' : 'adult');
  const gender = resolveGender(villager, rosterMeta, app);
  const px = Math.max(16, Math.round(Number(size) || 48));

  const idSeed = villager && villager.rosterId
    ? `${villager.rosterId}|${tier}|${gender}|${ageGroup}|${app.skin}|${app.hairStyle}|${app.hairColor}|${app.hat}|${app.outfitStyle}|${app.outfitColor}|${app.accessory}|${app.tool}|${app.expression}`
    : `${(villager && villager.name) || ''}|${tier}|${gender}|${ageGroup}|${app.skin}|${app.hairStyle}|${app.hairColor}|${app.hat}|${app.outfitStyle}|${app.outfitColor}|${app.accessory}|${app.tool}|${app.expression}`;
  const cacheKey = `${idSeed}|${px}|${showTool ? 1 : 0}|${className}`;

  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const bg = TIER_BG[tier] || TIER_BG.strong;
  const skin = SKIN_PALETTE[app.skin] || SKIN_PALETTE.warm;
  const hair = HAIR_PALETTE[app.hairColor] || HAIR_PALETTE.ink_black;
  const outfit = OUTFIT_PALETTE[app.outfitColor] || OUTFIT_PALETTE.indigo_blue;
  const facePath = buildFacePath(gender, ageGroup);

  const cls = ['vp-svg', className].filter(Boolean).join(' ');
  const label = escAttr((villager && villager.name) ? `${villager.name}肖像` : '社员肖像');

  const svg = `<svg class="${escAttr(cls)}" width="${px}" height="${px}" viewBox="0 0 64 64" role="img" aria-label="${label}" style="border-radius:50%;overflow:hidden;display:block;flex-shrink:0">
    <rect width="64" height="64" fill="${bg.base}"/>
    <circle cx="22" cy="18" r="27" fill="${bg.glow}" opacity="0.82"/>
    <circle cx="20" cy="16" r="15" fill="#fffdf6" opacity="0.34"/>
    <ellipse cx="32" cy="60" rx="35" ry="14" fill="${bg.haze}" opacity="0.42"/>
    <ellipse cx="32" cy="62" rx="34" ry="11" fill="${bg.ring}" opacity="0.12"/>
    <circle cx="13.5" cy="16.5" r="2.1" fill="#fffdf5" opacity="0.28"/>
    <circle cx="51.5" cy="14.5" r="1.5" fill="#fffdf5" opacity="0.24"/>
    <circle cx="54.2" cy="23.5" r="1.05" fill="#fffdf5" opacity="0.22"/>
    <circle cx="32" cy="32" r="29.4" fill="none" stroke="#fffaf0" stroke-width="1.0" opacity="0.55"/>
    <circle cx="32" cy="32" r="30.2" fill="none" stroke="${bg.ring}" stroke-width="0.8" opacity="0.36"/>
    ${renderBackHat(app.hat)}
    ${renderBackHair(app.hairStyle, hair, app.hat)}
    ${renderShouldersAndOutfit(app.outfitStyle, outfit, skin, gender)}
    ${renderTorsoAccessory(app.accessory)}
    <g>
      <ellipse cx="18.8" cy="32.5" rx="2.35" ry="3.25" fill="${skin.fill}" stroke="${INK}" stroke-width="1.2"/>
      <path d="M18.3 31.1 C17.7 32.1, 17.8 33.4, 18.6 34.0" fill="none" stroke="${INK_SOFT}" stroke-width="0.72" stroke-linecap="round" opacity="0.62"/>
      <ellipse cx="45.2" cy="32.5" rx="2.35" ry="3.25" fill="${skin.fill}" stroke="${INK}" stroke-width="1.2"/>
      <path d="M45.7 31.1 C46.3 32.1, 46.2 33.4, 45.4 34.0" fill="none" stroke="${INK_SOFT}" stroke-width="0.72" stroke-linecap="round" opacity="0.62"/>
      <path d="${facePath}" fill="${skin.fill}" stroke="${INK}" stroke-width="1.32" stroke-linejoin="round"/>
      <ellipse cx="28.6" cy="26.2" rx="6.4" ry="3.6" fill="${skin.hi}" opacity="0.46"/>
      <path d="M21.2 25.0 Q32 21.8 42.8 25.0 Q32 23.8 21.2 25.0 Z" fill="${skin.shade}" opacity="0.26"/>
      <path d="M21.4 37.8 C24.0 42.1, 27.8 43.9, 32 44.1 C36.2 43.9, 40.0 42.1, 42.6 37.8 C40.1 40.9, 36.4 42.5, 32 42.6 C27.6 42.5, 23.9 40.9, 21.4 37.8 Z" fill="${skin.shade}" opacity="0.34"/>
      <path d="M21.0 31.4 C21.2 35.6, 23.1 39.2, 26.8 41.6" fill="none" stroke="#fff7e6" stroke-width="1.0" stroke-linecap="round" opacity="0.58"/>
      <path d="M43.0 30.8 C42.8 34.6, 41.4 38.0, 38.6 40.6" fill="none" stroke="${skin.hi}" stroke-width="0.8" stroke-linecap="round" opacity="0.46"/>
      <ellipse cx="23.8" cy="35.3" rx="3.45" ry="2.0" fill="${skin.blush}" opacity="0.22"/>
      <ellipse cx="23.8" cy="35.3" rx="2.05" ry="1.15" fill="${skin.blush}" opacity="0.28"/>
      <circle cx="22.8" cy="34.5" r="0.52" fill="#fffaf0" opacity="0.62"/>
      <ellipse cx="40.2" cy="35.3" rx="3.45" ry="2.0" fill="${skin.blush}" opacity="0.22"/>
      <ellipse cx="40.2" cy="35.3" rx="2.05" ry="1.15" fill="${skin.blush}" opacity="0.28"/>
      <circle cx="39.2" cy="34.5" r="0.52" fill="#fffaf0" opacity="0.62"/>
    </g>
    ${renderFaceDetails(app.expression, ageGroup, tier, app.accessory, hair, skin, gender)}
    ${renderFrontHair(app.hairStyle, hair, app.hat)}
    ${renderFrontHat(app.hat)}
    ${showTool ? renderToolBadge(app.tool) : ''}
    <circle cx="32" cy="32" r="31.1" fill="none" stroke="${INK}" stroke-width="1.1" opacity="0.2"/>
  </svg>`;

  portraitCache.set(cacheKey, svg);
  return svg;
}
