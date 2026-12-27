// S2 家庭联产承包责任制（contract_responsibility）：分田包干到户定额与季末超产留成结算
import { getSolarTerm } from '../data/solarTerms.js';
import { addChronicle, pushFeedback, hasTech } from './sim/simCore.js';

export const CONTRACT_TECH_ID = 'contract_responsibility';
export const CONTRACT_QUOTA_MIN = 60;
export const CONTRACT_QUOTA_MAX = 110;
const BASE_FULFILL_WP = 12;
const SURPLUS_WP_RATE = 0.25;
const MAX_PLOT_BONUS_WP = 120;
const MAX_SEASON_MORALE_GAIN = 6;
const SEASON_BOUNDARY_PREV = Object.freeze({ 0: '冬', 6: '春', 12: '夏', 18: '秋' });

const nonNegInt = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n) : fb; };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const isContractableField = (t) => Boolean(t && t.kind === 'field' && t.fog === 'unlocked');

export function computeContractQuota(tile) {
  const soil = tile?.soilType || (tile?.type === 'paddy_field' ? 'paddy' : tile?.type === 'terrace' ? 'terrace' : 'loam');
  const soilAdj = soil === 'paddy' ? 12 : soil === 'terrace' ? 8 : 0;
  const area = (Number(tile?.w) || 4) * (Number(tile?.d) || 4);
  const areaAdj = area >= 20 ? 8 : area <= 12 ? -6 : 0;
  const fert = Number.isFinite(Number(tile?.fertility)) ? Number(tile.fertility) : 60;
  const fertAdj = Math.round(((clamp(fert, 30, 100) - 55) / 45) * 18);
  return clamp(Math.round((70 + soilAdj + areaAdj + fertAdj) / 5) * 5, CONTRACT_QUOTA_MIN, CONTRACT_QUOTA_MAX);
}

export function isContractSystemUnlocked(state) {
  return Boolean(state && hasTech(state, CONTRACT_TECH_ID));
}

export function ensureContractState(state) {
  if (!state || typeof state !== 'object') return null;
  if (!state.contracts || typeof state.contracts !== 'object' || Array.isArray(state.contracts)) {
    state.contracts = { plots: {}, totalSurplusGrain: 0, totalBonusWp: 0, settledSeasons: 0, lastSettlement: null };
  }
  const c = state.contracts;
  if (!c.plots || typeof c.plots !== 'object' || Array.isArray(c.plots)) {
    c.plots = {};
  } else {
    for (const [tid, raw] of Object.entries(c.plots)) {
      if (!raw || typeof raw !== 'object' || !raw.villagerId) {
        delete c.plots[tid];
        continue;
      }
      raw.tileId = raw.tileId || tid;
      raw.villagerId = String(raw.villagerId);
      raw.villagerName = String(raw.villagerName || '社员');
      raw.quotaGrain = clamp(nonNegInt(raw.quotaGrain, 80), CONTRACT_QUOTA_MIN, CONTRACT_QUOTA_MAX);
      raw.deliveredGrain = nonNegInt(raw.deliveredGrain, 0);
      raw.assignedTerm = nonNegInt(raw.assignedTerm, 0);
      raw.seasonsCompleted = nonNegInt(raw.seasonsCompleted, 0);
    }
  }
  c.totalSurplusGrain = nonNegInt(c.totalSurplusGrain, 0);
  c.totalBonusWp = nonNegInt(c.totalBonusWp, 0);
  c.settledSeasons = nonNegInt(c.settledSeasons, 0);
  if (c.lastSettlement !== null && typeof c.lastSettlement !== 'object') c.lastSettlement = null;
  return c;
}

export function getPlotContract(state, tileId) {
  return (state && tileId && state.contracts && state.contracts.plots && state.contracts.plots[tileId]) || null;
}

export function assignContractPlot(state, tileId, villagerId) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'invalid_state', msg: '无效状态' };
  ensureContractState(state);
  if (!isContractSystemUnlocked(state)) {
    return { ok: false, reason: 'locked', msg: '尚未研发「联产承包责任制」，暂不可分田包干到户' };
  }
  const tile = Array.isArray(state.tiles) ? state.tiles.find((t) => t.id === tileId) : null;
  if (!isContractableField(tile)) {
    return { ok: false, reason: 'invalid_tile', msg: '仅已开垦的熟田、水田或梯田可分田包干到户' };
  }
  const villager = villagerId && Array.isArray(state.villagers)
    ? state.villagers.find((v) => v.id === villagerId)
    : null;
  if (!villager) {
    return { ok: false, reason: 'invalid_villager', msg: villagerId ? '未找到指定承包社员' : '请指定一名社员承包该地块' };
  }

  const prev = state.contracts.plots[tile.id] || null;
  const quotaGrain = computeContractQuota(tile);
  const plot = {
    tileId: tile.id,
    villagerId: villager.id,
    villagerName: villager.name,
    quotaGrain,
    deliveredGrain: prev ? nonNegInt(prev.deliveredGrain, 0) : 0,
    assignedTerm: nonNegInt(state.totalTermsElapsed, 0),
    seasonsCompleted: prev ? nonNegInt(prev.seasonsCompleted, 0) : 0
  };
  state.contracts.plots[tile.id] = plot;

  const shortTile = String(tile.name || tile.id).replace(/（.*）/, '');
  const msg = `已将「${shortTile}」包干给社员 ${villager.name}（季度定额 ${quotaGrain} 斤，超产归户留成奖工分）！`;
  state.lastToast = msg;
  pushFeedback(state, { type: 'contract', tileId: tile.id, text: `${villager.name}包干·定额${quotaGrain}斤`, tone: 'gold' });
  return { ok: true, plot, msg };
}

export function unassignContractPlot(state, tileId) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'invalid_state', msg: '无效状态' };
  ensureContractState(state);
  if (!isContractSystemUnlocked(state)) return { ok: false, reason: 'locked', msg: '尚未研发「联产承包责任制」' };
  const prev = state.contracts.plots[tileId];
  if (!prev) return { ok: false, reason: 'not_assigned', msg: '该地块当前尚未包干到户' };
  delete state.contracts.plots[tileId];
  const tile = Array.isArray(state.tiles) ? state.tiles.find((t) => t.id === tileId) : null;
  const shortTile = tile ? String(tile.name || tileId).replace(/（.*）/, '') : tileId;
  const msg = `已解除「${shortTile}」的联产包干（原承包户：${prev.villagerName}），转为集体统筹耕作。`;
  state.lastToast = msg;
  return { ok: true, prev, msg };
}

export function recordContractHarvest(state, tileId, yieldGrain) {
  if (!state || !isContractSystemUnlocked(state)) return { ok: false, recorded: 0 };
  const c = ensureContractState(state);
  const plot = c && c.plots ? c.plots[tileId] : null;
  const num = Number(yieldGrain);
  if (!plot || !Number.isFinite(num) || num <= 0) return { ok: false, recorded: 0 };

  const added = Math.round(num);
  plot.deliveredGrain = nonNegInt(plot.deliveredGrain, 0) + added;
  return {
    ok: true,
    tileId,
    recorded: added,
    deliveredGrain: plot.deliveredGrain,
    quotaGrain: plot.quotaGrain,
    surplus: Math.max(0, plot.deliveredGrain - plot.quotaGrain)
  };
}

function resolveSettledSeason(state, explicitPrevSeason) {
  if (explicitPrevSeason) return explicitPrevSeason;
  const idx = ((Number(state.termIndex) || 0) % 24 + 24) % 24;
  return SEASON_BOUNDARY_PREV[idx] || getSolarTerm(idx).season;
}

export function settleSeasonContracts(state, prevSeason = null) {
  if (!state || !isContractSystemUnlocked(state)) return null;
  const c = ensureContractState(state);
  const settledSeason = resolveSettledSeason(state, prevSeason);
  const isWinterSeason = settledSeason === '冬';
  const tileById = new Map((state.tiles || []).map((t) => [t.id, t]));
  const villagerById = new Map((state.villagers || []).map((v) => [v.id, v]));

  let plotCount = 0;
  let fulfilledCount = 0;
  let remindedCount = 0;
  let exemptCount = 0;
  let surplusGrain = 0;
  let bonusWp = 0;
  const remindedNames = [];

  for (const [tid, plot] of Object.entries(c.plots)) {
    const tile = tileById.get(tid);
    if (!isContractableField(tile)) {
      delete c.plots[tid];
      continue;
    }
    plotCount += 1;
    const villager = villagerById.get(plot.villagerId) || null;
    if (villager) plot.villagerName = villager.name;

    const quota = clamp(nonNegInt(plot.quotaGrain, 80), CONTRACT_QUOTA_MIN, CONTRACT_QUOTA_MAX);
    const delivered = nonNegInt(plot.deliveredGrain, 0);

    if (delivered >= quota) {
      const surplus = Math.max(0, delivered - quota);
      const plotWp = Math.min(MAX_PLOT_BONUS_WP, BASE_FULFILL_WP + Math.round(surplus * SURPLUS_WP_RATE));
      fulfilledCount += 1;
      surplusGrain += surplus;
      bonusWp += plotWp;
      plot.seasonsCompleted = nonNegInt(plot.seasonsCompleted, 0) + 1;
      if (villager) {
        villager.workpoints = (Number.isFinite(Number(villager.workpoints)) ? Number(villager.workpoints) : 0) + plotWp;
      }
      pushFeedback(state, {
        type: 'contract_surplus',
        tileId: tile.id,
        text: surplus > 0 ? `超产留成+${surplus}斤 · 奖工分+${plotWp}` : `包干达标 · 奖工分+${plotWp}`,
        tone: 'gold'
      });
    } else if (isWinterSeason || (!tile.cropId && delivered === 0)) {
      exemptCount += 1;
    } else {
      remindedCount += 1;
      remindedNames.push(plot.villagerName || tile.id);
      pushFeedback(state, { type: 'contract_remind', tileId: tile.id, text: `包干待加劲(${delivered}/${quota}斤)`, tone: 'info' });
    }
    plot.deliveredGrain = 0;
    plot.quotaGrain = computeContractQuota(tile);
  }

  if (plotCount === 0) {
    return { settled: false, season: settledSeason, plotCount: 0, fulfilledCount: 0, remindedCount: 0, exemptCount: 0, surplusGrain: 0, bonusWp: 0, moraleGain: 0 };
  }

  const moraleGain = fulfilledCount > 0 ? Math.min(MAX_SEASON_MORALE_GAIN, fulfilledCount * 2) : 0;
  if (bonusWp > 0) {
    state.workpoints = (Number.isFinite(Number(state.workpoints)) ? Number(state.workpoints) : 0) + bonusWp;
    state.seasonWorkpoints = (Number.isFinite(Number(state.seasonWorkpoints)) ? Number(state.seasonWorkpoints) : 0) + bonusWp;
  }
  if (moraleGain > 0) {
    state.morale = Math.min(100, (Number.isFinite(Number(state.morale)) ? Number(state.morale) : 70) + moraleGain);
  }

  c.totalSurplusGrain = nonNegInt(c.totalSurplusGrain, 0) + surplusGrain;
  c.totalBonusWp = nonNegInt(c.totalBonusWp, 0) + bonusWp;
  c.settledSeasons = nonNegInt(c.settledSeasons, 0) + 1;

  const summary = {
    settled: true, year: state.year || 1965, termIndex: state.termIndex || 0, season: settledSeason,
    plotCount, fulfilledCount, remindedCount, exemptCount, surplusGrain, bonusWp, moraleGain
  };
  c.lastSettlement = summary;

  if (fulfilledCount > 0) {
    const remindNote = remindedCount > 0 ? `；另有 ${remindedCount} 块未达定额，队部已安排农技帮扶指导` : '';
    addChronicle(state, `${settledSeason}季联产承包结算 · 超产留成`, `本${settledSeason}季 ${fulfilledCount}/${plotCount} 块包干田完成定额，超产留成 ${surplusGrain} 斤，发放超产奖工分 +${bonusWp}、全队士气 +${moraleGain}${remindNote}。`);
    state.lastToast = `联产承包${settledSeason}季结算：超产留成 ${surplusGrain} 斤，奖励工分 +${bonusWp}、士气 +${moraleGain}！`;
  } else if (remindedCount > 0) {
    const namesText = remindedNames.slice(0, 3).join('、');
    addChronicle(state, `${settledSeason}季联产承包指导`, `本${settledSeason}季 ${remindedCount} 块包干田（${namesText}等）暂未达定额，队部温和提醒及时施肥浇水与派驻劳力（免予扣罚，下季加油）。`);
    state.lastToast = `联产承包提醒：${namesText}等 ${remindedCount} 块包干田本${settledSeason}季未达定额，请多施肥挑水助其下季丰产。`;
  }
  return summary;
}

export function getContractSummary(state) {
  const unlocked = isContractSystemUnlocked(state);
  const c = state && state.contracts && typeof state.contracts === 'object' ? state.contracts : null;
  const rawPlots = c && c.plots && typeof c.plots === 'object' ? Object.values(c.plots) : [];
  const validTileIds = new Set((state && Array.isArray(state.tiles) ? state.tiles : []).filter(isContractableField).map((t) => t.id));
  const plots = rawPlots.filter((p) => p && p.tileId && validTileIds.has(p.tileId));

  let totalQuotaGrain = 0, totalDeliveredGrain = 0, fulfilledCount = 0;
  for (const p of plots) {
    const q = clamp(nonNegInt(p.quotaGrain, 80), CONTRACT_QUOTA_MIN, CONTRACT_QUOTA_MAX);
    const d = nonNegInt(p.deliveredGrain, 0);
    totalQuotaGrain += q;
    totalDeliveredGrain += d;
    if (d >= q) fulfilledCount += 1;
  }

  return {
    unlocked, contractedCount: plots.length, fulfilledCount, totalQuotaGrain, totalDeliveredGrain,
    progressPct: totalQuotaGrain > 0 ? Math.min(100, Math.round((totalDeliveredGrain / totalQuotaGrain) * 100)) : 0,
    totalSurplusGrain: c ? nonNegInt(c.totalSurplusGrain, 0) : 0,
    totalBonusWp: c ? nonNegInt(c.totalBonusWp, 0) : 0,
    settledSeasons: c ? nonNegInt(c.settledSeasons, 0) : 0,
    lastSettlement: (c && c.lastSettlement) || null,
    plots
  };
}
