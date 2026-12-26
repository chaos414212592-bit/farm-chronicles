// 社员特长与熟练度引擎：特长归属、1–5 星熟练度、地块/全队加成、优先派工
// 加成 = 特长基础值 × (1 + 0.12 × (星级 - 1))；不对口不惩罚。

import {
  SPECIALTIES,
  SPECIALTY_IDS,
  CHANNEL_CAPS,
  MAX_STARS,
  STAR_BONUS_STEP,
  STAR_TITLES,
  getSpecialtyDef,
  getStarThreshold,
  getRosterDefaultSpecialtyId,
  getSpecialtyCandidates,
  findRosterEntryForVillager,
  hashSeed
} from '../data/specialties.js';

export const SPECIALTY_STATE_VERSION = 1;

function clampStars(stars) {
  return Math.max(1, Math.min(MAX_STARS, Math.floor(Number(stars) || 1)));
}

function makeSpecialtyRecord(id, stars = 1, exp = 0) {
  return { id, stars: clampStars(stars), exp: Math.max(0, Number(exp) || 0) };
}

export function normalizeVillagerSpecialty(v) {
  if (!v || typeof v !== 'object') return null;
  const raw = v.specialty;
  let id = null;
  let stars = 1;
  let exp = 0;
  if (raw && typeof raw === 'object') {
    id = raw.id;
    stars = raw.stars;
    exp = raw.exp;
  } else if (typeof raw === 'string') {
    id = raw;
  }
  if (!SPECIALTIES[id]) id = getRosterDefaultSpecialtyId(v);
  if (!SPECIALTIES[id]) id = 'veteran';
  const rec = makeSpecialtyRecord(id, stars, exp);
  if (rec.stars >= MAX_STARS) rec.exp = 0;
  v.specialty = rec;
  return rec;
}

// 旧存档 / 新开局规范化：为每名社员补齐特长与熟练度
export function ensureSpecialtyState(state) {
  if (!state || typeof state !== 'object') return state;
  if (!Array.isArray(state.villagers)) return state;
  state.villagers.forEach((v) => normalizeVillagerSpecialty(v));
  state.specialtyVersion = SPECIALTY_STATE_VERSION;
  return state;
}

// 新招募/迁入社员：在其档位+农具候选池里随机抽取特长（不消耗游戏主 rng，避免扰动事件序列）
export function rollRecruitSpecialty(state, entry, seq = 0, rng = null) {
  const pool = getSpecialtyCandidates(entry);
  const roll = typeof rng === 'function'
    ? rng()
    : (hashSeed(`recruit|${seq}|${entry && entry.rosterId}|${state && state.year}|${state && state.totalTermsElapsed}|${state && state.feedbackSeq}`) % 10007) / 10007;
  const idx = Math.max(0, Math.min(pool.length - 1, Math.floor(roll * pool.length)));
  return makeSpecialtyRecord(pool[idx], 1, 0);
}

export function getVillagerSpecialty(v) {
  if (!v) return null;
  const raw = v.specialty;
  let id = raw && typeof raw === 'object' ? raw.id : raw;
  if (!SPECIALTIES[id]) id = getRosterDefaultSpecialtyId(v);
  const def = getSpecialtyDef(id) || SPECIALTIES.veteran;
  const stars = clampStars(raw && typeof raw === 'object' ? raw.stars : 1);
  const exp = stars >= MAX_STARS ? 0 : Math.max(0, Number(raw && raw.exp) || 0);
  const need = getStarThreshold(stars);
  return {
    id: def.id,
    def,
    name: def.name,
    stars,
    exp,
    need,
    progress: Number.isFinite(need) ? Math.min(1, exp / need) : 1,
    title: STAR_TITLES[stars] || '',
    mult: getStarMultiplier(stars)
  };
}

export function getStarMultiplier(stars) {
  return 1 + STAR_BONUS_STEP * (clampStars(stars) - 1);
}

export function computeSpecialtyBonus(baseValue, stars) {
  return +(Number(baseValue || 0) * getStarMultiplier(stars)).toFixed(4);
}

// 特长是否对口该地块（cropId 可覆盖 tile.cropId，供作物预估使用）
export function specialtyMatchesTile(specId, tile, opts = {}) {
  const def = getSpecialtyDef(specId);
  if (!def || !tile || tile.fog === 'shrouded') return false;
  const m = def.match || {};
  if (def.teamWide) return false;
  if (m.fog === 'preview') return tile.fog === 'preview';
  if (m.orPreviewKinds && tile.fog === 'preview' && m.orPreviewKinds.includes(tile.kind)) return true;
  if (Array.isArray(m.kinds) && !m.kinds.includes(tile.kind)) return false;
  if (!m.anyFog && m.fog && tile.fog !== m.fog) return false;
  if (Array.isArray(m.crops)) {
    const cropId = opts.cropId !== undefined ? opts.cropId : tile.cropId;
    if (!cropId || !m.crops.includes(cropId)) return false;
  }
  return true;
}

// 派工匹配度权重：让「主业」特长（增产、施工、科研、沤肥）优先于「辅助」特长（浇水、施肥）
const FIT_WEIGHTS = { yield: 1, build: 1, research: 1, manureRate: 0.6, manureApply: 0.25, water: 0.2 };

function emptyChannels() {
  return { yield: 0, build: 0, manureRate: 0, manureApply: 0, water: 0, research: 0 };
}

function channelAppliesToTile(ch, tile) {
  if (ch === 'build') return tile.fog === 'preview';
  if (tile.fog !== 'unlocked') return false;
  if (ch === 'yield' || ch === 'manureApply' || ch === 'water') return tile.kind === 'field';
  if (ch === 'manureRate') return tile.kind === 'livestock';
  if (ch === 'research') return tile.kind === 'research';
  return false;
}

// 单名社员在某地块上的各通道加成（不对口 = 全 0）
export function getVillagerTileBonus(v, tile, opts = {}) {
  const out = emptyChannels();
  const sp = getVillagerSpecialty(v);
  if (!sp || !specialtyMatchesTile(sp.id, tile, opts)) return { matched: false, channels: out, score: 0, spec: sp };
  let score = 0;
  for (const [ch, base] of Object.entries(sp.def.channels || {})) {
    if (!(ch in out)) continue;
    if (!channelAppliesToTile(ch, tile)) continue;
    const val = computeSpecialtyBonus(base, sp.stars);
    out[ch] = val;
    score += val * (FIT_WEIGHTS[ch] ?? 1);
  }
  return { matched: score > 0, channels: out, score: +score.toFixed(5), spec: sp };
}

// 地块当前在岗社员（未病休）汇总加成，按通道上限封顶
export function getTileSpecialtyBonus(state, tile, opts = {}) {
  const channels = emptyChannels();
  const contributors = [];
  if (!state || !tile || !Array.isArray(state.villagers)) return { ...channels, channels, contributors, tags: [] };
  const workers = Array.isArray(opts.workers)
    ? opts.workers
    : state.villagers.filter((v) => v.assignedTileId === tile.id && (v.sickTerms || 0) <= 0);
  for (const w of workers) {
    const b = getVillagerTileBonus(w, tile, opts);
    if (!b.matched) continue;
    contributors.push({ villagerId: w.id, name: w.name, specId: b.spec.id, stars: b.spec.stars, channels: b.channels });
    for (const ch of Object.keys(channels)) channels[ch] += b.channels[ch];
  }
  for (const ch of Object.keys(channels)) {
    channels[ch] = +Math.min(CHANNEL_CAPS[ch] ?? 1, channels[ch]).toFixed(4);
  }
  const tags = [];
  if (channels.yield > 0) tags.push(`社员特长+${Math.round(channels.yield * 100)}%`);
  return { ...channels, channels, contributors, tags };
}

// 全队兼职型特长（记分员、保管员）：取在队且未病休者中最高加成
export function getTeamSpecialtyBonus(state, channel) {
  if (!state || !Array.isArray(state.villagers)) return { value: 0, villager: null };
  let best = 0;
  let bestV = null;
  for (const v of state.villagers) {
    if ((v.sickTerms || 0) > 0) continue;
    const sp = getVillagerSpecialty(v);
    if (!sp || !sp.def.teamWide) continue;
    const base = sp.def.channels && sp.def.channels[channel];
    if (!base) continue;
    const val = computeSpecialtyBonus(base, sp.stars);
    if (val > best) {
      best = val;
      bestV = v;
    }
  }
  return { value: +Math.min(CHANNEL_CAPS[channel] ?? 1, best).toFixed(4), villager: bestV };
}

// 本节气是否在对口岗位上干满（含全队兼职型特长：在队且未病休即算）
export function isOnMatchingDuty(state, v) {
  if (!v || (v.sickTerms || 0) > 0) return false;
  const sp = getVillagerSpecialty(v);
  if (!sp) return false;
  if (sp.def.teamWide) return true;
  if (!v.assignedTileId) return false;
  const tile = state.tiles.find((t) => t.id === v.assignedTileId);
  return Boolean(tile && specialtyMatchesTile(sp.id, tile));
}

// 增加熟练度经验；返回 { gained, leveledUp, stars, prevStars }
export function gainProficiency(state, villager, amount = 1) {
  if (!villager) return { gained: 0, leveledUp: false, stars: 0, prevStars: 0 };
  const rec = villager.specialty && typeof villager.specialty === 'object' && SPECIALTIES[villager.specialty.id]
    ? villager.specialty
    : normalizeVillagerSpecialty(villager);
  const prevStars = rec.stars;
  if (rec.stars >= MAX_STARS) {
    rec.exp = 0;
    return { gained: 0, leveledUp: false, stars: rec.stars, prevStars };
  }
  rec.exp += Math.max(0, Number(amount) || 0);
  while (rec.stars < MAX_STARS && rec.exp >= getStarThreshold(rec.stars)) {
    rec.exp -= getStarThreshold(rec.stars);
    rec.stars += 1;
  }
  if (rec.stars >= MAX_STARS) rec.exp = 0;
  rec.exp = +rec.exp.toFixed(3);
  return { gained: amount, leveledUp: rec.stars > prevStars, stars: rec.stars, prevStars };
}

// 节气推进钩子：所有在对口岗位的社员 +1 经验，返回升星名单（由 simulation 负责写村志/飘字）
export function accrueSpecialtyTerm(state) {
  ensureSpecialtyState(state);
  const levelUps = [];
  for (const v of state.villagers) {
    if (!isOnMatchingDuty(state, v)) continue;
    const res = gainProficiency(state, v, 1);
    if (res.leveledUp) {
      const sp = getVillagerSpecialty(v);
      levelUps.push({
        villagerId: v.id,
        name: v.name,
        specId: sp.id,
        specName: sp.name,
        stars: res.stars,
        title: sp.title,
        tileId: v.assignedTileId || null
      });
    }
  }
  return levelUps;
}

// 派工优先度：对口社员在前（加成高者优先）
export function getAssignFitScore(state, v, tile) {
  return getVillagerTileBonus(v, tile).score;
}

export function compareSpecialtyFit(state, tile, a, b) {
  const diff = getAssignFitScore(state, b, tile) - getAssignFitScore(state, a, tile);
  return Math.abs(diff) < 1e-9 ? 0 : diff;
}

// 智能派工预排：把闲置的对口专长社员（不含全能老把式）优先派往对口且有空位的地块
export function planSpecialistAssignments(state, tiles, idleVillagers) {
  const plan = [];
  const vacancy = new Map();
  for (const t of tiles) {
    const used = state.villagers.filter((v) => v.assignedTileId === t.id && (v.sickTerms || 0) <= 0).length;
    vacancy.set(t.id, Math.max(0, (t.maxWorkers || 0) - used));
  }
  const pool = idleVillagers
    .filter((v) => (v.stamina ?? 100) >= 30)
    .map((v) => ({ v, sp: getVillagerSpecialty(v) }))
    .filter(({ sp }) => sp && sp.id !== 'veteran' && !sp.def.teamWide)
    .sort((a, b) => b.sp.stars - a.sp.stars || (b.v.efficiency || 0) - (a.v.efficiency || 0));
  for (const { v } of pool) {
    let bestTile = null;
    let bestScore = 0;
    for (const t of tiles) {
      if ((vacancy.get(t.id) || 0) <= 0) continue;
      const score = getAssignFitScore(state, v, t);
      if (score > bestScore) {
        bestScore = score;
        bestTile = t;
      }
    }
    if (bestTile) {
      plan.push({ villagerId: v.id, tileId: bestTile.id });
      vacancy.set(bestTile.id, vacancy.get(bestTile.id) - 1);
    }
  }
  return plan;
}

// UI 辅助：某地块对口的特长名单（地块快捷栏「对口：xx」提示）
export function getMatchingSpecialtiesForTile(tile, { includeVeteran = false } = {}) {
  if (!tile) return [];
  return SPECIALTY_IDS
    .filter((id) => (includeVeteran || id !== 'veteran') && specialtyMatchesTile(id, tile))
    .map((id) => SPECIALTIES[id]);
}

export function getIdleMatchingVillagers(state, tile) {
  if (!state || !tile) return [];
  return state.villagers.filter(
    (v) => !v.assignedTileId && (v.sickTerms || 0) <= 0 && getAssignFitScore(state, v, tile) > 0
  );
}

export { SPECIALTIES, SPECIALTY_IDS, MAX_STARS, findRosterEntryForVillager };
