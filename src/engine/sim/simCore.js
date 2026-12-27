import { getSolarTerm } from '../../data/solarTerms.js';
import { getLegacyBonuses } from '../legacy.js';

export function getStamp(state) {
  const term = getSolarTerm(state.termIndex);
  return `${state.year}年 · ${term.name}`;
}

export function addChronicle(state, title, text) {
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
