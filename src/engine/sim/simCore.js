import { DAYS_PER_TERM, getSolarTerm } from '../../data/solarTerms.js';
import { getLegacyBonuses } from '../legacy.js';

function clampFinite(val, fallback, min, max) {
  const n = typeof val === 'number'
    ? val
    : (typeof val === 'string' && val.trim() !== '' ? Number(val) : NaN);
  if (!Number.isFinite(n)) return fallback;
  return n < min ? min : n > max ? max : n;
}

export function sanitizeCoreResources(state) {
  if (!state || typeof state !== 'object') return state;
  const grainCap = clampFinite(state.grainCap, 2000, 300, 1e7);
  state.grainCap = grainCap;
  state.grain = clampFinite(state.grain, Math.min(460, grainCap), 0, grainCap);
  state.grainWarningLine = clampFinite(state.grainWarningLine, 300, 0, grainCap);
  state.workpoints = clampFinite(state.workpoints, 0, 0, 1e9);
  state.seasonWorkpoints = clampFinite(state.seasonWorkpoints, 0, 0, 1e9);
  state.seasonGrainHarvested = clampFinite(state.seasonGrainHarvested, 0, 0, 1e9);
  state.manure = clampFinite(state.manure, 0, 0, 1e6);
  state.morale = clampFinite(state.morale, 76, 0, 100);
  state.reputation = clampFinite(state.reputation, 55, 0, 100);
  state.redFlags = Math.floor(clampFinite(state.redFlags, 0, 0, 1e5));
  state.year = Math.floor(clampFinite(state.year, 1965, 1965, 9999));
  const rawTerm = clampFinite(state.termIndex, 2, -1e6, 1e6);
  state.termIndex = ((Math.floor(rawTerm) % 24) + 24) % 24;
  state.dayInTerm = Math.floor(clampFinite(state.dayInTerm, 1, 1, DAYS_PER_TERM));
  state.totalTermsElapsed = Math.floor(clampFinite(state.totalTermsElapsed, 0, 0, 1e7));
  state.starveTerms = Math.floor(clampFinite(state.starveTerms, 0, 0, 1e5));
  state.rescueCount = Math.floor(clampFinite(state.rescueCount, 0, 0, 1e5));
  state.safeHarvestStreak = Math.floor(clampFinite(state.safeHarvestStreak, 0, 0, 1e5));
  state.hybridRiceHarvested = Math.floor(clampFinite(state.hybridRiceHarvested, 0, 0, 1e6));
  state.quotaMultiplier = clampFinite(state.quotaMultiplier, 1, 0.5, 3);
  state.speed = Math.floor(clampFinite(state.speed, 1, 0, 4));
  if (Array.isArray(state.villagers)) {
    for (let i = 0; i < state.villagers.length; i++) {
      const v = state.villagers[i];
      if (!v || typeof v !== 'object') continue;
      v.stamina = clampFinite(v.stamina, 90, 0, 100);
      v.workpoints = clampFinite(v.workpoints, 0, 0, 1e9);
      v.sickTerms = Math.floor(clampFinite(v.sickTerms, 0, 0, 100));
    }
  }
  if (Array.isArray(state.tiles)) {
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      if (!t || typeof t !== 'object' || t.kind !== 'field') continue;
      t.fertility = clampFinite(t.fertility, 60, 0, 100);
      t.moisture = clampFinite(t.moisture, 55, 0, 100);
      t.cropProgress = clampFinite(t.cropProgress, 0, 0, 100);
    }
  }
  return state;
}

export function getStamp(state) {
  const idx = Math.floor(clampFinite(state && state.termIndex, 2, -1e6, 1e6));
  const year = Math.floor(clampFinite(state && state.year, 1965, 0, 9999));
  return `${year}年 · ${getSolarTerm(idx).name}`;
}

export function addChronicle(state, title, text) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  state.chronicle.unshift({
    stamp: getStamp(state),
    title,
    text
  });
  if (state.chronicle.length > 40) state.chronicle.pop();
}

export function pushFeedback(state, { type, tileId, text, tone = 'gold' }) {
  if (!Array.isArray(state.recentFeedback)) state.recentFeedback = [];
  state.feedbackSeq = (state.feedbackSeq || 0) + 1;
  const entry = { id: state.feedbackSeq, type, tileId, text, tone };
  state.recentFeedback.push(entry);
  if (state.recentFeedback.length > 12) {
    state.recentFeedback.splice(0, state.recentFeedback.length - 12);
  }
  return entry;
}

const DEFAULT_LEGACY_BONUSES = Object.freeze({
  yieldMult: 1,
  evapMult: 1,
  restBonus: 0,
  buildCostMult: 1
});

export function getFastLegacyBonuses(state) {
  const perks = state && state.legacy && state.legacy.perks;
  if (!perks || typeof perks !== 'object') return DEFAULT_LEGACY_BONUSES;
  for (const k in perks) {
    if (perks[k] > 0) return getLegacyBonuses(state);
  }
  return DEFAULT_LEGACY_BONUSES;
}

export function isIndoorActionReady(state, kind, tileId) {
  return ((state.indoorCooldowns && state.indoorCooldowns[`${kind}_${tileId || ''}`]) || 0) <= state.totalTermsElapsed;
}

export function hasTech(state, techId) {
  return Array.isArray(state.techs) && state.techs.includes(techId);
}

export function isTileUnlocked(state, tileId) {
  const t = state.tiles.find((x) => x.id === tileId);
  return Boolean(t && t.fog === 'unlocked');
}

export function hasUnlockedKind(state, kind) {
  return state.tiles.some((t) => t.kind === kind && t.fog === 'unlocked');
}

export function getMaxBuildingLevelByKind(state, kind) {
  let maxLv = 0;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (t.kind === kind && t.fog === 'unlocked') {
      const lv = (state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1;
      if (lv > maxLv) maxLv = lv;
    }
  }
  return maxLv;
}

export function getUnlockedFields(state) {
  return state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked');
}

export function isCanalUnlocked(state) {
  return hasUnlockedKind(state, 'canal');
}

export function openModal(state, kind, payload) {
  state.activeModal = { kind, payload };
  if (state.autoPause) {
    state.speed = 0;
  }
}
