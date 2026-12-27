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

const unpack = (keys, tbl) => Object.fromEntries(
  Object.entries(tbl).map(([k, v]) => [
    k,
    Object.fromEntries(v.split(' ').map((hex, i) => [keys[i], `#${hex}`]))
  ])
);

const TIER_BG = unpack(['base', 'glow', 'haze', 'ring', 'tint'], {
  strong: 'f5e1be fff6e2 efd0a1 c68232 b53126',
  tech: 'd6ebe7 f2fcf9 bddcd7 347d8c 1f617a',
  half: 'dfecd2 f5fcee c8deb4 538648 3f6e36',
  elder: 'ebdab6 fcf4df dec596 986c32 8a5708'
});

const SKIN_PALETTE = unpack(['fill', 'shade', 'blush', 'hi', 'lip'], {
  fair: 'fde5ce e9bd98 e68576 fff4e8 c97669',
  warm: 'f4cea9 d99f73 dc7766 fce4ca be6a5d',
  tan: 'e0ab7e bf8253 cb6857 f1c7a1 ae5e51',
  bronze: 'c88d60 a2673d b75a4a dda87e 9b5246'
});

const HAIR_PALETTE = unpack(['fill', 'deep', 'hi', 'sheen', 'brow'], {
  ink_black: '262124 171316 4d444a 6d6169 2a211d',
  charcoal: '413c3e 2b2729 676064 888085 3a3335',
  warm_brown: '5f3f2c 41291b 886046 aa7e5f 4d3223',
  silver_grey: 'a2a09a 7b7973 ceccc6 e7e5df 6e6a64'
});

const OUTFIT_PALETTE = unpack(['main', 'dark', 'light'], {
  indigo_blue: '36567e 233b59 557ba8',
  army_green: '526a40 394c2b 708c5a',
  terracotta_red: 'ba4939 8d3124 d66959',
  slate_grey: '646e75 485057 848f98',
  ochre_cotton: 'c69348 986c2c e0af64',
  cream_shirt: 'ede4d0 cbbca0 faf5e8',
  forest_green: '2f6547 1f4731 4a8865',
  plum_floral: '8a4560 632e43 ab6480',
  navy_blue: '273a59 18263d 425b84',
  mustard_cloth: 'c59932 96711d dfb752'
});

const OP = (o) => (o ? ` opacity="${o}"` : '');
const DS = (d) => (d ? ` stroke-dasharray="${d}"` : '');
const JN = ' stroke-linejoin="round"';
const CP = ' stroke-linecap="round"';
const G = (s, a = '') => `<g${a}>${s}</g>`;
const SYM = (s) => `${s}<g transform="translate(64 0) scale(-1 1)">${s}</g>`;
const P = (d, fill, sw, st = INK, ex = '') =>
  `<path d="${d}"${fill ? ` fill="${fill}"` : ''}${sw ? ` stroke="${st}" stroke-width="${sw}"` : ''}${ex}/>`;
const S = (d, st, sw, op, dash, cap = 1) =>
  `<path d="${d}" fill="none" stroke="${st}" stroke-width="${sw}"${cap ? CP : ''}${DS(dash)}${OP(op)}/>`;
const C = (x, y, r, fill, sw, st = INK, op, ex = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}"${fill ? ` fill="${fill}"` : ''}${sw ? ` stroke="${st}" stroke-width="${sw}"` : ''}${OP(op)}${ex}/>`;
const E = (x, y, rx, ry, fill, sw, st = INK, op, ex = '') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"${fill ? ` fill="${fill}"` : ''}${sw ? ` stroke="${st}" stroke-width="${sw}"` : ''}${OP(op)}${ex}/>`;
const L = (x1, y1, x2, y2, st, sw, op, dash, cap) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${st}" stroke-width="${sw}"${cap ? CP : ''}${DS(dash)}${OP(op)}/>`;
const RC = (x, y, w, h, rx, fill, sw, st = INK, ex = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${sw ? ` stroke="${st}" stroke-width="${sw}"` : ''}${ex}/>`;
const BTN = (x, y, r, fill, sw, hi, hr, hop = .85) =>
  C(x, y, r, fill, sw) + C((x - r * .28).toFixed(1), (y - r * .28).toFixed(1), hr, hi, 0, '', hop);
const F2 = (n) => n.toFixed(2);
const F1 = (n) => n.toFixed(1);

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
    if (stripped && stripped !== villager.name) return getRosterByName(stripped);
  }
  return null;
}

const FEMALE_HAIR = new Set(['twin_braids', 'single_braid', 'bun', 'bob']);

function resolveGender(villager, rosterMeta, app) {
  if (villager && (villager.gender === 'f' || villager.gender === 'm')) return villager.gender;
  if (rosterMeta && (rosterMeta.gender === 'f' || rosterMeta.gender === 'm')) return rosterMeta.gender;
  if (FEMALE_HAIR.has(app.hairStyle) || app.outfitStyle === 'floral_blouse' || app.hat === 'red_kerchief') return 'f';
  return 'm';
}

function renderBackHat(hat) {
  if (hat === 'straw_conical') {
    return G(
      P('M4.8 24.4 Q32 31.6 59.2 24.4 L55.4 21.4 Q32 25.2 8.6 21.4 Z', '#b08439', 1.2, INK, JN) +
      S('M10.5 24.4 Q32 28.8 53.5 24.4', '#855f23', .75, .65, '', 0) +
      SYM(P('M17.5 25.8 L15.5 22.8 M24.5 26.8 L23.5 23.8', '', .7, '#855f23', OP(.5)))
    );
  }
  if (hat === 'straw_brim') {
    return G(
      E(32, 23.6, 25.6, 7.3, '#ba8e3f', 1.25) +
      E(32, 24.1, 22.2, 5.5, 'none', .75, '#8f6724', .55) +
      E(32, 24.4, 17.8, 4.1, 'none', .7, '#8f6724', .45, DS('2.2 1.6'))
    );
  }
  if (hat === 'red_kerchief') {
    return G(
      P('M15.8 24.2 C14.2 34.2 15.2 44.2 21.2 49.6 L42.8 49.6 C48.8 44.2 49.8 34.2 48.2 24.2 C46.6 13.8 17.4 13.8 15.8 24.2 Z', '#b42e24', 1.3, INK, JN) +
      SYM(
        S('M17.4 27.6 C16.6 34.6 17.4 42.2 21.4 47.4', '#841c14', 1.05, .58) +
        S('M19.8 39.2 Q22.4 42.8 24.6 47.4', '#de5649', .8, .45) +
        G(C(18.2, 35.6, 1.05) + C(19.4, 42.8, .9) + C(17.5, 30.6, .72, '', 0, '', .7), ' fill="#f9e3c6" opacity=".84"')
      )
    );
  }
  return '';
}

function renderBackHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'twin_braids') {
    return G(SYM(
      P('M19.6 30.8 C16.5 34 15.5 38.8 16.4 43.8 C15.1 46.6 15.3 50.2 16.6 53.6 C17.8 54.5 19.6 54.2 20.4 52.8 C20.9 49.5 20.7 46.1 20.3 43.1 C20.9 39.2 21.3 35.4 21.7 32.4 Z', hair.fill, 1.25, INK, JN) +
      S('M19.8 34.4 C19.4 39.2 19.6 45.2 19.4 50.8', hair.deep, 1.15, .65, '', 0) +
      S('M16.4 38.8 Q18.4 40.3 20.3 38.5 M16 43.6 Q18.1 45.1 20.2 43.3 M16.1 48.2 Q18.1 49.7 20.1 48', hair.hi, 1) +
      S('M16.7 36.6 Q17.9 37.5 19.1 36.6 M16.5 41.3 Q17.8 42.2 19 41.2', hair.sheen, .72, .72) +
      G(
        P('M15.1 51.8 L18.3 50.6 L21.3 52.1 L18.2 53.3 Z', '#cf3327') +
        P('M16.8 53 L15.8 55.6 L17.9 54.4 Z M19.6 53 L20.4 55.5 L18.6 54.3 Z', '#b3261c') +
        C(18.3, 51.9, 1.15, '#e65344'),
        ` stroke="${INK}" stroke-width=".85"${JN}`
      )
    ));
  }
  if (hairStyle === 'single_braid') {
    return G(
      P('M43.4 31.8 C47.3 35.2 48.5 41 47.6 46.8 C48.7 50.2 48.3 54.1 46.6 57.6 C45 58.4 43.1 57.7 42.6 55.6 C42.3 52.2 42.8 48.7 43.1 45.5 C42.6 41.3 42.2 36.8 41.7 33.4 Z', hair.fill, 1.25, INK, JN) +
      S('M43.6 35.8 C44.2 41.2 44 47.8 43.6 53.8', hair.deep, 1.15, .65, '', 0) +
      S('M47.3 41.2 Q45.2 42.6 43.2 41 M47.5 46.3 Q45.3 47.7 43.1 46.1 M47.3 51.3 Q45.2 52.6 43 51', hair.hi, 1) +
      S('M46.9 38.7 Q45.5 39.7 44.3 38.7 M47.1 43.8 Q45.6 44.8 44.3 43.7 M46.9 48.8 Q45.5 49.8 44.3 48.8', hair.sheen, .72, .72) +
      G(
        P('M48.6 54.4 L45.2 53.2 L42.1 54.6 L45.3 55.9 Z', '#cf3327') +
        P('M46.8 55.6 L47.7 58.4 L45.7 57.1 Z M43.9 55.6 L43 58.3 L44.9 57 Z', '#b3261c') +
        C(45.3, 54.5, 1.2, '#e65344'),
        ` stroke="${INK}" stroke-width=".85"${JN}`
      )
    );
  }
  if (hairStyle === 'bun') {
    return !hasHat
      ? G(
          L(23.2, 12.8, 40.6, 10.1, '#b9832c', 1.75, 0, '', 1) +
          L(24.2, 12.3, 39.4, 10, '#e4b75c', .65, .75, '', 1) +
          C(41.4, 9.9, 1.45, '#d94534', .8) +
          C(41, 9.4, .42, '#ffd9cf', 0, '', .85) +
          C(32, 13.2, 6.3, hair.fill, 1.3) +
          S('M26.6 15.2 Q32 18.6 37.4 15.2', hair.deep, 1.3, .6, '', 0) +
          S('M28.2 11.4 Q32 9 35.8 11.4', hair.hi, 1.15) +
          S('M29.4 13 Q32 11.4 34.8 12.9', hair.sheen, .75, .74)
        )
      : G(
          C(44.4, 40.5, 4.6, hair.fill, 1.25) +
          S('M42.2 38.8 Q44.6 37.4 46.8 39.2', hair.hi, .95) +
          L(41.2, 43.6, 48.9, 37.1, '#c08a30', 1.4, 0, '', 1) +
          C(49.2, 36.8, 1.15, '#d94534', .7)
        );
  }
  if (hairStyle === 'bob') {
    return G(
      P('M18.2 24.8 C14.9 30.6 15 38.8 19.8 43.2 C21.8 43.8 24.4 43.4 26.2 42.6 L37.8 42.6 C39.6 43.4 42.2 43.8 44.2 43.2 C49 38.8 49.1 30.6 45.8 24.8 C43.5 17.2 20.5 17.2 18.2 24.8 Z', hair.fill, 1.35, INK, JN) +
      P('M19.8 41.2 C22.5 42.6 41.5 42.6 44.2 41.2 L43.4 43 L20.6 43 Z', hair.deep, 0, '', OP(.7)) +
      SYM(S('M17.2 31.4 C16.6 35.2 17.4 38.8 19.6 41.2', hair.hi, .95, .75))
    );
  }
  return '';
}

const BASE_BODY = 'M8.6 65 C9.8 52.4 17.2 47.4 25.5 46.6 L38.5 46.6 C46.8 47.4 54.2 52.4 55.4 65 Z';
const shoulderFolds = (shade, hi) => SYM(
  S('M12.4 55.6 Q16.6 50.6 22.8 48.6', hi, .95, .52) +
  S('M15.8 53.6 C16.6 57.4 16.4 61.2 15.4 64.4', shade, .95, .46)
);

function renderShouldersAndOutfit(outfitStyle, outfit, skin, gender) {
  const nL = gender === 'f' ? 28.2 : 27.6;
  const nR = 64 - nL;
  const neck =
    P(`M${nL} 41.4 L${nR} 41.4 L${F1(nR + .4)} 49.6 Q32 52.4 ${F1(nL - .4)} 49.6 Z`, skin.fill, 1.25) +
    P(`M${F1(nL + .2)} 42.8 Q32 47.1 ${F1(nR - .2)} 42.8 L${F1(nR - .1)} 45.6 Q32 48.6 ${F1(nL + .1)} 45.6 Z`, skin.shade, 0, '', OP(.66)) +
    S('M29.4 48.4 Q32 49.5 34.6 48.4', skin.hi, .75, .55);

  if (outfitStyle === 'cotton_vest') {
    return neck +
      P(BASE_BODY, '#efe6d3', 1.35) +
      SYM(S('M12.4 55.8 Q15.4 51.6 18.8 49.6', '#fffaf0', .95, .65) + S('M14.4 56.2 Q15.2 60.4 14.2 64.2', '#c9bba0', .95, .7)) +
      P('M18.4 47.6 L25.5 46.6 L32 54.2 L38.5 46.6 L45.6 47.6 C47.5 52.5 48.2 58.2 48.4 65 L15.6 65 C15.8 58.2 16.5 52.5 18.4 47.6 Z', outfit.main, 1.35, INK, JN) +
      S('M25.6 48 L32 55.6 L38.4 48', outfit.light, .75, .72, '1.6 1.3', 0) +
      SYM(S('M19.8 51.8 Q23.2 52.5 26.2 51.8 M18.4 57.6 Q23.6 58.4 28.4 57.6', outfit.dark, .8, .48)) +
      L(32, 54.2, 32, 65, INK, 1.15) +
      L(33.3, 55.2, 33.3, 64.5, outfit.light, .7, .58, '1.5 1.4') +
      BTN(29.9, 57.2, 1.1, outfit.dark, .55, outfit.light, .32) +
      BTN(29.9, 61.6, 1.1, outfit.dark, .55, outfit.light, .32);
  }

  const base = neck + P(BASE_BODY, outfitStyle === 'work_overalls' ? '#efe5d1' : outfit.main, 1.35);

  if (outfitStyle === 'floral_blouse') {
    const fl1 = [[20.5, 55.5, 1.25], [26.5, 59.2, 1.15], [16.2, 60.8, 1.05], [43.2, 61.2, 1.15], [33.5, 61.6, 1.1], [47.2, 55.5, 1.05]];
    const fl2 = [[20.5, 55.5, .52], [26.5, 59.2, .48], [43.2, 61.2, .48], [33.5, 61.6, .45], [22.9, 57.5, .75], [29.4, 56.8, .75], [38.5, 59.4, .75], [18.6, 58.2, .7]];
    const lvs = [[21.9, 54.8, .9, .45, -24], [27.8, 58.5, .85, .42, 20], [44.5, 60.4, .85, .42, -18]];
    return base + shoulderFolds(outfit.dark, outfit.light) +
      P('M25.6 46.7 Q32 50.8 38.4 46.7 L39.8 49.4 Q32 53.6 24.2 49.4 Z', outfit.dark, 1.15, INK, JN) +
      S('M25.4 49.1 Q32 52.5 38.6 49.1', '#f7e8d0', .72, .72, '1.5 1.3', 0) +
      S('M33.2 50.8 Q41.5 53.5 46.5 60.5', INK, 1.25) +
      S('M32.4 51.6 Q40.6 54.4 45.4 61.1', outfit.light, .75, .55, '', 0) +
      L(36.2, 52.4, 39.4, 51.8, '#f7e8cf', 1.25, 0, '', 1) + C(39.6, 51.8, .75, '#f7e8cf', .45) +
      L(40.5, 55.6, 43.5, 54.8, '#f7e8cf', 1.25, 0, '', 1) + C(43.7, 54.8, .75, '#f7e8cf', .45) +
      G(fl1.map(([x, y, r]) => C(x, y, r)).join(''), ' fill="#f9ead4" opacity=".88"') +
      G(fl2.map(([x, y, r]) => C(x, y, r)).join(''), ' fill="#e98f84" opacity=".88"') +
      G(lvs.map(([x, y, rx, ry, a]) => E(x, y, rx, ry, '', 0, '', 0, ` transform="rotate(${a} ${x} ${y})"`)).join(''), ' fill="#b8d19e" opacity=".72"');
  }

  if (outfitStyle === 'work_overalls') {
    return base +
      SYM(
        S('M12.4 55.6 Q15.4 51.4 19.6 49.4', '#fffaf0', .95, .65) +
        S('M14.8 55.4 Q15.8 59.8 14.8 64.2', '#c8ba9f', .95, .7)
      ) +
      P('M21 47.4 L26 46.8 L26 55.2 L38 55.2 L38 46.8 L43 47.4 L45 65 L19 65 Z', outfit.main, 1.3, INK, JN) +
      SYM(P('M22.2 48.2 L22.6 54.5 M24.8 47.8 L24.8 54.5', '', .7, outfit.light, DS('1.4 1.3') + OP(.65))) +
      RC(26.4, 57.4, 11.2, 5.6, 1.2, outfit.dark, .95) +
      L(27.4, 58.7, 36.6, 58.7, outfit.light, .7, .7, '1.4 1.2') +
      BTN(23.6, 54.8, 1.5, '#dfa93a', .85, '#fff2c2', .45, .9) +
      BTN(40.4, 54.8, 1.5, '#dfa93a', .85, '#fff2c2', .45, .9);
  }

  if (outfitStyle === 'tech_shirt') {
    return base + shoulderFolds(outfit.dark, outfit.light) +
      P('M26.8 46.7 L32 54.1 L37.2 46.7 Z', '#fbf6ec') +
      SYM(
        P('M25 46.6 L21.3 51.6 L28.4 53.7 L32 54.1 L26.8 46.6 Z', outfit.light, 1.15, INK, JN) +
        S('M22.8 51 L28.6 52.7', outfit.dark, .68, .58, '1.3 1.2', 0)
      ) +
      L(32, 54.1, 32, 65, INK, 1.1) +
      L(33.2, 55.2, 33.2, 64.6, outfit.dark, .7, .36) +
      C(32, 57.8, .95, outfit.dark, .45) +
      C(32, 62, .95, outfit.dark, .45) +
      RC(37.2, 56.5, 7.8, 6.2, 1, outfit.dark, .95, INK, OP(.28)) +
      L(38.1, 57.6, 44.1, 57.6, outfit.light, .7, .75) +
      L(39.8, 53.4, 39.8, 58.6, INK, 1.45, 0, '', 1) +
      L(39.8, 53.4, 39.8, 55.4, '#c83428', 1.55, 0, '', 1) +
      L(40.6, 54.1, 40.6, 56.6, '#e4b756', .75, 0, '', 1);
  }

  if (outfitStyle === 'apron_tunic') {
    return base + shoulderFolds(outfit.dark, outfit.light) +
      P('M21.2 47.4 L24.6 46.9 L25.6 54.4 L38.4 54.4 L39.4 46.9 L42.8 47.4 L44.4 65 L19.6 65 Z', '#f5eddc', 1.25, INK, JN) +
      P('M25.6 55.6 L38.4 55.6', '', .75, '#c8b698', DS('1.6 1.3')) +
      SYM(S('M21.2 58.6 Q22 61.5 21.4 64.2', '#d5c6ab', .85)) +
      RC(26.5, 57.6, 11, 5.4, 1.2, '#e8dbc2', .95) +
      L(27.4, 58.8, 36.6, 58.8, '#b9a582', .7, 0, '1.4 1.2');
  }

  // Default: mao_jacket (中山装 / 人民装)
  return base + shoulderFolds(outfit.dark, outfit.light) +
    P('M25.4 46.5 L26.6 50.6 L32 51.7 L37.4 50.6 L38.6 46.5 Q32 48.2 25.4 46.5 Z', outfit.light, 1.2, INK, JN) +
    S('M26.9 49.4 L32 50.4 L37.1 49.4', outfit.dark, .7, .62, '1.4 1.2', 0) +
    L(32, 51.7, 32, 65, INK, 1.15) +
    L(33.3, 52.6, 33.3, 64.6, outfit.light, .68, .52, '1.5 1.4') +
    BTN(29.9, 55.4, 1.05, outfit.dark, .55, outfit.light, .3, .8) +
    BTN(29.9, 60.4, 1.05, outfit.dark, .55, outfit.light, .3, .8) +
    SYM(
      P('M18.5 55.6 L26.2 55.6 L25.8 58.3 L18.9 58.3 Z', outfit.dark, .9, INK, OP(.42) + JN) +
      L(19.3, 56.5, 25.4, 56.5, outfit.light, .68, .62)
    );
}

function renderTorsoAccessory(accessory) {
  if (accessory === 'red_scarf') {
    return G(
      P('M24.2 46.8 Q32 52.8 39.8 46.8 L41.2 49.4 Q32 56.2 22.8 49.4 Z', '#cc3226') +
      S('M25.2 48.9 Q32 53.6 38.8 48.9', '#ef6d5d', .8, .68) +
      P('M30.2 53.2 L26.4 61.3 L31.2 59.4 L32.2 54.4 Z', '#b0241a') +
      P('M33.6 53.2 L38 61.6 L33.2 59.8 L31.8 54.4 Z', '#db4032') +
      S('M33.4 55 L36.1 59.9', '#f07262', .72, .65) +
      C(32, 53.2, 2.2, '#e24a3b') +
      S('M30.9 52.4 Q32 51.7 33.1 52.4', '#f79688', .7, .72),
      ` stroke="${INK}" stroke-width="1.1"${JN}`
    );
  }
  if (accessory === 'towel_neck') {
    return G(
      P('M23.5 46.8 C22.5 51.5 22.4 58 23.2 64.5 L28 64.5 C27.8 58.5 28.2 53.4 29.4 50.6 Q32 52.2 34.6 50.6 C35.8 53.4 36.2 58.5 36 64.5 L40.8 64.5 C41.6 58 41.5 51.5 40.5 46.8 Q32 51.6 23.5 46.8 Z', '#f7f2e5', 1.15, INK, JN) +
      SYM(
        S('M24.8 49.4 C24.3 53.5 24.4 56.8 25 59.2', '#d5c9b0', .85) +
        S('M26.5 51.6 Q26.1 55.4 26.6 58.8', '#fffdf7', .8, .85) +
        L(23.2, 60.1, 27.8, 60.1, '#c84035', 1.35) +
        L(23.2, 62.1, 27.8, 62.1, '#36658c', .95)
      )
    );
  }
  if (accessory === 'satchel') {
    return G(
      P('M41.5 47 L46.2 48.2 L23.5 65 L17.6 65 Z', '#8d7949', 1.15, INK, JN) +
      S('M42.2 48.3 L20.2 64.5 M44.9 49.1 L22.9 65', '#b8a16b', .7, .72, '1.6 1.4', 0) +
      RC(33.4, 52.8, 4.4, 3.2, .7, '#daa538', .85, INK, ' transform="rotate(-34 35.6 54.4)"') +
      C(34.9, 53.6, .42, '#fff2c4', 0, '', .88)
    );
  }
  return '';
}

function renderStorybookEye(cx, cy, dir, { isF, variant, skin }) {
  const ox = cx + dir * 2.55;
  if (variant === 'cheerful') {
    const ix = cx - dir * 2.3;
    const wing = isF
      ? S(`M${F2(ox)} ${F2(cy + .35)} Q${F2(ox + dir * .75)} ${F2(cy - .1)} ${F2(ox + dir * 1.05)} ${F2(cy - .45)}`, INK, .95)
      : '';
    return G(
      S(`M${F2(cx - dir * 1.8)} ${F2(cy - 2.3)} Q${F2(cx)} ${F2(cy - 3.35)} ${F2(cx + dir * 2.05)} ${F2(cy - 2)}`, INK_SOFT, .7, .44) +
      S(`M${F2(ix)} ${F2(cy + .45)} Q${F2(cx)} ${F2(cy - 2.25)} ${F2(ox)} ${F2(cy + .35)}`, INK, isF ? 1.4 : 1.45) +
      wing +
      S(`M${F2(cx - dir * 1.35)} ${F2(cy + 1.55)} Q${F2(cx)} ${F2(cy + 1.05)} ${F2(cx + dir * 1.55)} ${F2(cy + 1.5)}`, skin.shade, .75, .62)
    );
  }

  const ix = cx + dir * -.05;
  const iy = cy + .08;
  const det = variant === 'determined';
  const sRy = det ? 1.85 : variant === 'gentle' ? 2.05 : 2;
  const iRy = det ? 1.78 : 1.94;
  const lTop = cy - (det ? 2.25 : 2.55);
  const lOut = cy - (det ? .4 : .25);
  const lIn = cy - .15;
  const innerX = cx - dir * 2.35;
  const lash = `M${F2(innerX)} ${F2(lIn)} Q${F2(cx)} ${F2(lTop)} ${F2(ox)} ${F2(lOut)}` +
    (isF ? ` Q${F2(ox + dir * .72)} ${F2(lOut - .35)} ${F2(ox + dir * .98)} ${F2(lOut - .72)}` : '');

  return G(
    E(F2(cx), F2(cy + .1), 2.45, F2(sRy), '#fffaf3', 0, '', .94) +
    E(F2(ix), F2(iy), 1.78, F2(iRy), IRIS_DARK) +
    E(F2(ix), F2(iy + .82), 1.22, .76, IRIS_WARM, 0, '', .9) +
    C(F2(ix), F2(iy - .15), .78, '#17110f') +
    C(F2(ix - .62), F2(iy - .72), .62, '#fffdf8') +
    C(F2(ix + .62), F2(iy + .68), .31, '#fff4e2', 0, '', .84) +
    S(lash, INK, isF ? 1.38 : 1.32) +
    S(`M${F2(cx - dir * 1.75)} ${F2(cy - 2.65)} Q${F2(cx)} ${F2(cy - 3.65)} ${F2(cx + dir * 2.15)} ${F2(cy - 2.4)}`, INK_SOFT, .7, .46) +
    S(`M${F2(cx - dir * 1.4)} ${F2(cy + 2.1)} Q${F2(cx)} ${F2(cy + 2.45)} ${F2(cx + dir * 1.65)} ${F2(cy + 1.98)}`, skin.shade, .72, .54)
  );
}

const EXPR_CFG = {
  determined: ['M22.7 27 Q26.4 25.9 29.5 27.3', .08, 31.15, 'M28.8 38.7 Q32 39.7 35.4 38.3', 1.25, 'M30.5 40 Q32 40.4 33.5 39.9', .85, .48],
  cheerful: ['M22.9 26.5 Q26.3 24.8 29.3 26.2', 0, 31.3],
  gentle: ['M23.1 27.1 Q26.4 25.5 29.3 26.6', -.05, 31.25, 'M29.1 38.4 Q32 40.5 34.9 38.4', 1.15, 'M30.4 39.9 Q32 40.5 33.6 39.9', .9, .52],
  smile: ['M22.9 26.8 Q26.4 25.3 29.4 26.5', 0, 31.2, 'M28.4 38.1 Q32 41 35.6 38.1', 1.2, 'M30.3 39.9 Q32 40.6 33.7 39.9', .88, .5]
};

function renderFaceDetails(expression, ageGroup, tier, accessory, hair, skin, gender) {
  const isF = gender === 'f';
  const variant = EXPR_CFG[expression] ? expression : 'smile';
  const [browD, bwOff, eyeY, mD, mW, lipD, lipW, lipOp] = EXPR_CFG[variant];
  const brows = SYM(S(browD, hair.brow || INK, F2((isF ? 1.12 : 1.38) + bwOff)));
  const eyes = renderStorybookEye(26.35, eyeY, -1, { isF, variant, skin }) +
    renderStorybookEye(37.65, eyeY, 1, { isF, variant, skin });
  const mouth = variant === 'cheerful'
    ? P('M28.3 37.9 Q32 42.1 35.7 37.9 Z', '#b9483e', 1.05, INK, JN) +
      P('M29.9 40.2 Q32 39.1 34.1 40.2 Q32 41.3 29.9 40.2 Z', '#d96e62', 0, '', OP(.88)) +
      P('M29.4 38.3 L34.6 38.3', '', 1.05, '#fff8ef', CP)
    : S(mD, INK, mW) + S(lipD, skin.lip, lipW, lipOp);

  const elderLines = (ageGroup === 'elder' || tier === 'elder')
    ? SYM(
        P('M21.2 31.5 L22.7 32.1 M21.4 32.8 L22.6 32.9', '', .72, INK_SOFT, CP + OP(.44)) +
        S('M26.2 37.4 Q25.4 39.1 26.4 40.5', INK_SOFT, .72, .34)
      )
    : '';

  const nose =
    S('M31.6 32.5 Q32.7 34.5 31.2 35.2', INK_SOFT, .98, .74) +
    S('M31.1 35.5 Q32.1 36.1 32.9 35.5', skin.shade, .85, .62) +
    C(31.3, 34.1, .42, skin.hi, 0, '', .72);

  const mustache = accessory === 'mustache'
    ? G(
        P('M26.2 38.3 C27.8 36.1 30.8 36.1 32 37.3 C33.2 36.1 36.2 36.1 37.8 38.3 C35.7 38.9 33.4 38.5 32 38 C30.6 38.5 28.3 38.9 26.2 38.3 Z', hair.fill, .9, INK, JN) +
        SYM(S('M28.2 37.5 Q30.1 36.9 31.3 37.5', hair.hi, .75, .82))
      )
    : '';

  const glasses = accessory === 'glasses'
    ? G(
        SYM(
          C(26.35, 31.3, 4.15, '#fffdf6', 1.25, '#3c3027', 0, ' fill-opacity=".24"') +
          C(26.35, 31.3, 3.6, 'none', .55, '#9b7b56', .45) +
          L(22.2, 30.7, 19.2, 30.3, '#3c3027', 1.1)
        ) +
        S('M30.5 31.1 Q32 30.2 33.5 31.1', '#3c3027', 1.2, 0, '', 0) +
        P('M24 29.4 L25.6 28.1 M24.7 30.1 L25.5 29.4 M35.3 29.4 L36.9 28.1 M36 30.1 L36.8 29.4', '', .9, '#ffffff', CP + OP(.82))
      )
    : '';

  return elderLines + brows + eyes + nose + mouth + mustache + glasses;
}

function renderFrontHair(hairStyle, hair, hat) {
  const hasHat = hat && hat !== 'none';
  if (hairStyle === 'balding_elder') {
    return G(SYM(
      P('M18.6 28.6 C18.1 24.4 19.6 21.5 22.4 20.5 C21.8 23.6 21.4 26.8 21.2 29.8 Z', hair.fill, 1.15, INK, JN) +
      S('M19.8 25.6 Q20.4 23.5 21.3 22.1', hair.hi, .8)
    ));
  }

  let deepD, deepOp, mainD, mid = '', hatHi = '', noHatHi = '';
  if (hairStyle === 'crew') {
    const t = hasHat ? 18.8 : 16;
    deepD = 'M20.6 26.2 Q26.4 23.2 32 23.4 Q37.6 23.2 43.4 26.2 L43.2 22.2 L20.8 22.2 Z';
    deepOp = .52;
    mainD = `M19.2 28.5 C18.6 21 23 ${t} 32 ${t} C41 ${t} 45.4 21 44.8 28.5 L43.4 28.5 C43 24.8 41.5 22.7 38.7 22.3 C34.5 22.8 29.5 22.8 25.3 22.3 C22.5 22.7 21 24.8 20.6 28.5 Z`;
    noHatHi = S('M24.6 19.2 Q32 17.5 39.4 19.2', hair.hi, 1.15) + S('M27.4 18 Q32 16.9 36.6 18', hair.sheen, .72, .7);
  } else if (hairStyle === 'side_part') {
    const t = hasHat ? 18.2 : 15;
    deepD = 'M20.6 27.8 C22.2 24.2 27.4 25.4 34.4 24.4 C38.6 23.8 41.8 24.8 43.4 28 L43.6 22.4 L20.4 22.4 Z';
    deepOp = .54;
    mainD = `M18.9 29.4 C17.9 20.6 23.2 ${t} 32.5 ${t} C41.5 ${t} 45.9 20.6 44.9 29.4 L43.4 29.2 C43.1 25.4 41.3 23.3 38.1 22.5 C34.2 25.1 28.2 24.6 24.8 22.2 C22.3 24.1 21 26.3 20.6 29.4 Z`;
    mid = S('M26.6 23.5 Q29.4 25.1 32.2 24.5', INK, .8, .65);
    hatHi = S('M21.4 24.6 Q24.4 22.6 28.4 23.3', hair.hi, .85, .75);
    noHatHi = S('M24.8 19 Q32.4 17 39.2 19.6', hair.hi, 1.2) +
      S('M27.6 17.6 Q33.2 16.3 37.8 18', hair.sheen, .75, .72) +
      S('M36.5 20.8 Q39.5 21.8 41.8 24.2', hair.hi, .85, .75);
  } else if (hairStyle === 'twin_braids' || hairStyle === 'bob') {
    const t = hasHat ? 18.4 : 15.4;
    deepD = 'M20.6 28.4 C22.4 24.5 26.8 24.6 30.2 26 C31.4 24.2 32.6 24.2 33.8 26 C37.2 24.6 41.6 24.5 43.4 28.4 L43.8 22.4 L20.2 22.4 Z';
    deepOp = .56;
    mainD = `M18.7 29.8 C18.1 20.5 23.4 ${t} 32 ${t} C40.6 ${t} 45.9 20.5 45.3 29.8 L43.4 29.5 C42.8 25.6 40.5 23.5 36.8 23.3 C35.5 24.4 34.4 25.3 33.4 25.5 C32.8 24.3 32.4 23.2 32 22.3 C31.6 23.2 31.2 24.3 30.6 25.5 C29.6 25.3 28.5 24.4 27.2 23.3 C23.5 23.5 21.2 25.6 20.6 29.5 Z`;
    mid = SYM(S('M25.6 23.4 Q26.6 25.1 27.4 25.9', hair.deep, .8, .72));
    hatHi = SYM(S('M22.2 24 Q25 22.4 28.2 23.2', hair.hi, .82, .75));
    noHatHi = S('M24.6 19.2 Q32 16.9 39.4 19.2', hair.hi, 1.2) +
      S('M27.2 17.8 Q32 16.3 36.8 17.8', hair.sheen, .75, .76) +
      SYM(S('M21.8 22.8 Q24.2 20.8 27.6 21.2', hair.hi, .82, .7));
  } else if (hairStyle === 'single_braid' || hairStyle === 'bun') {
    const t = hasHat ? 18.4 : 15.6;
    deepD = 'M20.6 28 C22.5 24.4 27.6 25.4 32.2 24.4 C36.8 23.5 41.4 24.4 43.4 28 L43.6 22.4 L20.4 22.4 Z';
    deepOp = .52;
    mainD = `M18.9 29.4 C18.3 20.6 23.5 ${t} 32 ${t} C40.5 ${t} 45.7 20.6 45.1 29.4 L43.4 29.3 C43 25.3 40.5 23.1 36.2 22.7 C32.6 23.4 28.4 24.9 24.4 23.1 C22 24.4 21 26.6 20.6 29.3 Z`;
    mid = SYM(S('M21.5 25.8 Q22 27.8 21.4 29.2', hair.fill, .85));
    hatHi = S('M23 23.8 Q27.6 22.4 33.4 22.9', hair.hi, .82, .72);
    noHatHi = S('M24.8 19.3 Q32 17.2 39.2 19.3', hair.hi, 1.15) + S('M27.6 18 Q32 16.7 36.4 18', hair.sheen, .75, .74);
  } else {
    // Default: short_crop
    const t = hasHat ? 18.4 : 15.2;
    deepD = 'M20.6 28 C22.4 24.2 26.8 25.2 31.8 24.6 C36.8 25.2 41.6 24.2 43.4 28 L43.6 22.4 L20.4 22.4 Z';
    deepOp = .54;
    mainD = `M18.9 29 C18.1 20.3 23.2 ${t} 32 ${t} C40.8 ${t} 45.9 20.3 45.1 29 L43.4 28.9 C43 25.1 41.2 23.2 38.2 22.8 C37.2 23.8 36.4 24.6 35.5 24.9 C34.8 23.8 34 23 33.1 22.4 C32 23.8 31 24.7 30 25 C29.1 23.8 28.2 23 27.2 22.5 C26.2 23.5 25.4 24.2 24.6 24.4 C22.2 24.4 21 26.4 20.6 28.9 Z`;
    hatHi = S('M22.4 23.8 Q26.4 22.5 31.4 23.2', hair.hi, .82, .72);
    noHatHi = S('M25 18.9 Q32 16.9 39 18.9', hair.hi, 1.2) +
      S('M27.6 17.6 Q32 16.3 36.4 17.6', hair.sheen, .75, .74) +
      SYM(S('M22.4 22.4 Q24.8 20.7 27.6 21.1', hair.hi, .8, .68));
  }

  return G(
    P(deepD, hair.deep, 0, '', OP(deepOp)) +
    P(mainD, hair.fill, 1.25, INK, JN) +
    mid +
    (hasHat ? hatHi : noHatHi)
  );
}

function renderFrontHat(hat) {
  if (!hat || hat === 'none') return '';

  if (hat === 'straw_conical') {
    return G(
      S('M20.8 24.4 Q24.4 41.6 32 45.4 Q39.6 41.6 43.2 24.4', '#6f4f28', .9, .7, '1.8 1.2', 0) +
      P('M4.4 23.8 L32 6 L59.6 23.8 Q32 19.2 4.4 23.8 Z', '#e6c674', 1.38, INK, JN) +
      P('M32 6.8 L56.8 22.9 Q44.2 20.6 32 20.8 Z', '#cca34b', 0, '', OP(.44)) +
      P('M7.6 22.6 L32 7.4 L22.2 21.2 Z', '#f7e2a3', 0, '', OP(.42)) +
      SYM(
        P('M12.2 21.8 L32 8.6 M18.6 20.9 L32 9 M25.2 20.3 L32 9.4', '', .82, '#b38838', CP + OP(.85)) +
        P('M15.2 19.4 L17.4 18.2 M23.4 17.8 L25.6 16.9', '', .68, '#8f6724', CP + OP(.58))
      ) +
      S('M10.4 20.3 Q32 16.6 53.6 20.3 M16.4 16.4 Q32 13.7 47.6 16.4 M22.6 12.6 Q32 10.9 41.4 12.6', '#ae8334', .8, .78, '2.4 1.2', 0) +
      P('M28.1 9.1 Q32 6.2 35.9 9.1', '#cfa64f', 1.05, INK, JN)
    );
  }

  if (hat === 'straw_brim') {
    return G(
      P('M17.4 21.8 C17.8 11.2 46.2 11.2 46.6 21.8 Z', '#eacc7d', 1.35, INK, JN) +
      P('M34.2 12.2 C41.6 13 45.6 16.4 46.2 21.6 L36.6 21.6 C37.2 17.2 36.2 14 34.2 12.2 Z', '#cca24b', 0, '', OP(.38)) +
      S('M20.2 17.8 Q32 15.6 43.8 17.8 M22.2 14.9 Q32 13.1 41.8 14.9', '#b58b3a', .82, .82, '2.2 1.2', 0) +
      SYM(P('M22.8 19.2 L24.2 16.2 M28.2 19 L28.8 15.4', '', .7, '#b58b3a', OP(.55))) +
      S('M21.4 13.8 Q26.2 12.2 30.8 12.6', '#faf0c8', .9, .7) +
      P('M17.6 20.1 Q32 22.7 46.4 20.1 L46.6 22.3 Q32 25.1 17.4 22.3 Z', '#b7362a', 1) +
      S('M20 21.2 Q32 23.2 44 21.2', '#e46b5c', .7, .65, '', 0) +
      P('M8.2 23.4 Q32 18.2 55.8 23.4 Q32 26.9 8.2 23.4 Z', '#e4c470', 1.32, INK, JN) +
      S('M12.6 23.3 Q32 20.2 51.4 23.3', '#b58b3a', .78, .72, '2.2 1.3', 0) +
      S('M14.2 22 Q24.4 20 34.4 20.3', '#fbf0ca', .85, .62)
    );
  }

  if (hat === 'liberation_cap') {
    return G(
      P('M17.9 22.8 C17.7 14.2 23 11.2 32 11.2 C41 11.2 46.3 14.2 46.1 22.8 Z', '#556d42', 1.35, INK, JN) +
      P('M36.8 12.2 C42.4 13.4 45.8 16.4 45.9 22.4 L39.2 22.4 C39.4 17.2 38.6 14 36.8 12.2 Z', '#3f5430', 0, '', OP(.45)) +
      S('M20.8 15.2 Q32 13.3 43.2 15.2', '#75945d', 1) +
      S('M22.2 20.6 Q32 19 41.8 20.6', '#75945d', .72, .62, '1.6 1.3', 0) +
      P('M18.1 22.2 Q32 19.5 45.9 22.2 Q41.5 25.5 32 24.9 Q22.5 25.5 18.1 22.2 Z', '#3a4d2b', 1.28, INK, JN) +
      S('M21.4 22.6 Q32 21 42.6 22.6', '#5b7547', .75, .65, '', 0) +
      `<polygon points="32,14.3 32.85,16.75 35.45,16.8 33.35,18.35 34.12,20.75 32,19.3 29.88,20.75 30.65,18.35 28.55,16.8 31.15,16.75" fill="#d42f25" stroke="#851b14" stroke-width=".55"${JN}/>` +
      C(31.7, 17.1, .45, '#ff9e8f', 0, '', .72)
    );
  }

  if (hat === 'blue_worker_cap') {
    return G(
      P('M17.7 23 C17.3 14 23 11 32 11 C41 11 46.7 14 46.3 23 Z', '#33537c', 1.35, INK, JN) +
      P('M37.4 12.2 C42.8 13.5 46.1 16.6 46.1 22.6 L39.6 22.6 C39.8 17.4 39 14.1 37.4 12.2 Z', '#233b59', 0, '', OP(.46)) +
      SYM(S('M25.5 12.5 Q24 17.4 24.2 21.8', '#5780b4', .88, .75, '1.8 1.2', 0)) +
      S('M21.8 15.2 Q26.8 13.4 31.4 13.6', '#6b94c7', .9, .62) +
      BTN(32, 11.1, 1.45, '#233b59', .85, '#7da4d4', .42) +
      P('M18.3 22.2 Q32 19.5 45.7 22.2 Q41 25.6 32 25 Q23 25.6 18.3 22.2 Z', '#213856', 1.28, INK, JN) +
      S('M21.4 22.5 Q32 21 42.6 22.5', '#486e9e', .75, .68, '', 0)
    );
  }

  if (hat === 'towel_wrap') {
    return G(
      G(
        P('M44 17.5 C47.3 13.4 51.7 13.7 51.5 17.4 C51.2 19.5 48.2 20.6 45.2 20.4 Z', '#f8f3e6') +
        P('M44.6 19.8 C48.4 19.2 52.5 20.8 51.2 23.7 C50.2 25.3 46.8 24.3 44.2 22.4 Z', '#ebe1cc') +
        P('M17.3 23.8 C17.1 16.5 23 13.5 32 13.5 C41 13.5 46.9 16.5 46.7 23.8 Q32 20.3 17.3 23.8 Z', '#fbf6ea'),
        ` stroke="${INK}" stroke-width="1.25"${JN}`
      ) +
      S('M45.8 17.6 Q48.3 16 50.1 16.9 M45.6 21.3 Q48.2 21.5 50 22.6', '#c8ba9b', .85) +
      S('M19 21.4 Q32 18.2 44.8 21.4', '#c7b898', .95) +
      S('M20.2 18.4 Q32 15.8 43.4 18.4', '#d4c7ab', .9) +
      S('M23 16 Q32 14.3 40.6 16', '#ffffff', .85, .82) +
      C(44.8, 19.6, 2.25, '#f3ebd6', 1.15) +
      S('M43.8 19.2 Q44.8 18.4 45.8 19.4', '#c8ba9b', .75)
    );
  }

  if (hat === 'red_kerchief') {
    return G(
      P('M17.1 26.4 C16.9 16.7 23.4 13.5 32 13.5 C40.6 13.5 47.1 16.7 46.9 26.4 C45.2 22.1 40.6 19.3 32 19.3 C23.4 19.3 18.8 22.1 17.1 26.4 Z', '#cb372c', 1.3, INK, JN) +
      S('M18.6 23.2 Q25 17.8 32 18 Q39 17.8 45.4 23.2', '#962119', .95, .62) +
      S('M21.4 16.8 Q32 14.2 42.6 16.8', '#ea6b5d', .85, .58) +
      G(C(32, 16.1, 1.18) + SYM(C(24.8, 17.2, 1.12) + C(20.4, 20.2, .72, '', 0, '', .82)), ' fill="#fae3c6"') +
      P('M27.6 45.2 L32 46.9 L36.4 45.2 L35.4 49.6 L32 47.7 L28.6 49.6 Z', '#cb372c', 1.05, INK, JN) +
      SYM(P('M29.4 47.8 L31.2 46.8', '', .75, '#962119', CP + OP(.7))) +
      BTN(32, 46.4, 1.65, '#e34d3e', .85, '#f9a496', .45, .72)
    );
  }

  return '';
}

function renderToolBadge(tool) {
  let glyph;
  if (tool === 'hoe') {
    glyph = L(48.8, 57.2, 56.4, 49.4, '#7d532b', 1.75, 0, '', 1) +
      P('M54 48.2 L58.4 51.6 L56.8 53.2 L53.2 49.8 Z', '#64707a', .8, INK, JN);
  } else if (tool === 'shovel') {
    glyph = L(49, 57, 55.6, 50.4, '#7d532b', 1.65, 0, '', 1) +
      P('M54.2 48.8 L58 48.2 L57.4 52.2 L54.6 51.8 Z', '#6a7782', .8, INK, JN);
  } else if (tool === 'sickle') {
    glyph = L(49.6, 56.8, 52.6, 53.8, '#7d532b', 1.75, 0, '', 1) +
      P('M52.4 53.6 C54 48.6 58.2 48.6 57.6 52.8 C56.2 50.8 54.4 51.2 53.6 53.8 Z', '#7c8a94', .82, INK, JN);
  } else if (tool === 'bucket') {
    glyph = P('M49.6 51.4 L56.4 51.4 L55.4 57.2 L50.6 57.2 Z', '#3a7a99', .88, INK, JN) +
      S('M50.4 51.4 Q53 47.6 55.6 51.4', INK, .9, 0, '', 0);
  } else if (tool === 'clipboard') {
    glyph = RC(49.5, 48.8, 7, 8.6, 1, '#f7eedb', .9) +
      RC(51.4, 47.8, 3.2, 1.7, .5, '#9a6c34', .68) +
      L(51, 51.8, 55, 51.8, '#2f6a37', .88) +
      L(51, 54.2, 54.4, 54.2, INK, .82);
  } else {
    glyph = P('M49.2 52.2 L56.8 52.2 L55.8 57 L50.2 57 Z', '#cfa052', .9, INK, JN) +
      S('M50.4 52.2 Q53 48 55.6 52.2', '#8c6226', .95, 0, '', 0);
  }

  return G(
    C(53, 53, 8.8, '#fcf6e9', 1.2) +
    C(53, 53, 7.5, 'none', .7, '#d8c39b', .75) +
    glyph
  );
}

function buildFacePath(gender, ageGroup) {
  if (gender === 'f') {
    return 'M19.5 28.1 C19.4 18.1 44.6 18.1 44.5 28.1 C44.4 33.4 42.7 38.2 38.7 41.6 C36.3 43.7 34 44.7 32 44.8 C30 44.7 27.7 43.7 25.3 41.6 C21.3 38.2 19.6 33.4 19.5 28.1 Z';
  }
  if (ageGroup === 'youth') {
    return 'M19.4 28.2 C19.3 18 44.7 18 44.6 28.2 C44.5 33.8 43.1 38.6 39.4 41.8 C37 43.8 34.4 44.7 32 44.8 C29.6 44.7 27 43.8 24.6 41.8 C20.9 38.6 19.5 33.8 19.4 28.2 Z';
  }
  return 'M19.2 28.1 C19.2 17.9 44.8 17.9 44.8 28.1 C44.8 33.8 43.6 38.6 40.2 41.9 C37.8 43.9 34.9 44.8 32 44.9 C29.1 44.8 26.2 43.9 23.8 41.9 C20.4 38.6 19.2 33.8 19.2 28.1 Z';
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

  const idSeed = `${(villager && (villager.rosterId || villager.name)) || ''}|${tier}|${gender}|${ageGroup}|${app.skin}|${app.hairStyle}|${app.hairColor}|${app.hat}|${app.outfitStyle}|${app.outfitColor}|${app.accessory}|${app.tool}|${app.expression}`;
  const cacheKey = `${idSeed}|${px}|${showTool ? 1 : 0}|${className}`;

  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const bg = TIER_BG[tier] || TIER_BG.strong;
  const skin = SKIN_PALETTE[app.skin] || SKIN_PALETTE.warm;
  const hair = HAIR_PALETTE[app.hairColor] || HAIR_PALETTE.ink_black;
  const outfit = OUTFIT_PALETTE[app.outfitColor] || OUTFIT_PALETTE.indigo_blue;

  const cls = ['vp-svg', className].filter(Boolean).join(' ');
  const label = escAttr((villager && villager.name) ? `${villager.name}肖像` : '社员肖像');

  const faceLayer = G(
    SYM(
      E(18.8, 32.5, 2.35, 3.25, skin.fill, 1.2) +
      S('M18.3 31.1 C17.7 32.1 17.8 33.4 18.6 34', INK_SOFT, .72, .62)
    ) +
    P(buildFacePath(gender, ageGroup), skin.fill, 1.32, INK, JN) +
    E(28.6, 26.2, 6.4, 3.6, skin.hi, 0, '', .46) +
    P('M21.2 25 Q32 21.8 42.8 25 Q32 23.8 21.2 25 Z', skin.shade, 0, '', OP(.26)) +
    P('M21.4 37.8 C24 42.1 27.8 43.9 32 44.1 C36.2 43.9 40 42.1 42.6 37.8 C40.1 40.9 36.4 42.5 32 42.6 C27.6 42.5 23.9 40.9 21.4 37.8 Z', skin.shade, 0, '', OP(.34)) +
    S('M21 31.4 C21.2 35.6 23.1 39.2 26.8 41.6', '#fff7e6', 1, .58) +
    S('M43 30.8 C42.8 34.6 41.4 38 38.6 40.6', skin.hi, .8, .46) +
    SYM(
      E(23.8, 35.3, 3.45, 2, skin.blush, 0, '', .22) +
      E(23.8, 35.3, 2.05, 1.15, skin.blush, 0, '', .28)
    ) +
    C(22.8, 34.5, .52, '#fffaf0', 0, '', .62) +
    C(39.2, 34.5, .52, '#fffaf0', 0, '', .62)
  );

  const svg = `<svg class="${escAttr(cls)}" width="${px}" height="${px}" viewBox="0 0 64 64" role="img" aria-label="${label}" style="border-radius:50%;overflow:hidden;display:block;flex-shrink:0">` +
    `<rect width="64" height="64" fill="${bg.base}"/>` +
    C(22, 18, 27, bg.glow, 0, '', .82) +
    C(20, 16, 15, '#fffdf6', 0, '', .34) +
    E(32, 60, 35, 14, bg.haze, 0, '', .42) +
    E(32, 62, 34, 11, bg.ring, 0, '', .12) +
    C(13.5, 16.5, 2.1, '#fffdf5', 0, '', .28) +
    C(51.5, 14.5, 1.5, '#fffdf5', 0, '', .24) +
    C(54.2, 23.5, 1.05, '#fffdf5', 0, '', .22) +
    C(32, 32, 29.4, 'none', 1, '#fffaf0', .55) +
    C(32, 32, 30.2, 'none', .8, bg.ring, .36) +
    renderBackHat(app.hat) +
    renderBackHair(app.hairStyle, hair, app.hat) +
    renderShouldersAndOutfit(app.outfitStyle, outfit, skin, gender) +
    renderTorsoAccessory(app.accessory) +
    faceLayer +
    renderFaceDetails(app.expression, ageGroup, tier, app.accessory, hair, skin, gender) +
    renderFrontHair(app.hairStyle, hair, app.hat) +
    renderFrontHat(app.hat) +
    (showTool ? renderToolBadge(app.tool) : '') +
    C(32, 32, 31.1, 'none', 1.1, INK, .2) +
    '</svg>';

  portraitCache.set(cacheKey, svg);
  return svg;
}
