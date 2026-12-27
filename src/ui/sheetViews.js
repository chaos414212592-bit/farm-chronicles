import { icon } from './icons.js';
import { renderVillagerPortraitSvg } from './villagerPortrait.js';
import { CROPS } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { STAGE1_EVENTS } from '../data/events.js';
import { isWinterTerm } from '../data/solarTerms.js';
import {
  VILLAGER_ROSTER,
  TOOL_LABELS,
  resolveVillagerAppearance
} from '../data/villagerRoster.js';
import {
  BUILDING_CATALOG,
  BUILDABLE_IDS,
  BUILDING_CATEGORIES
} from '../data/buildingCatalog.js';
import {
  SPECIALTIES,
  SPECIALTY_IDS,
  MAX_STARS,
  getVillagerSpecialty
} from '../engine/specialties.js';
import {
  isContractSystemUnlocked,
  getPlotContract,
  getContractSummary,
  computeContractQuota
} from '../engine/contractPlots.js';
import { renderAnnualReportCardHtml } from './annualReportView.js';

const CN_INDEX = ['一', '二', '三', '四', '五', '六'];
const TIER_LABELS = { strong: '青壮劳力', tech: '农技专才', half: '半劳力', elder: '老把式' };
const TIER_ICONS = { tech: 'tier-tech', elder: 'tier-elder', half: 'tier-half' };
const KIND_CN_NAME = {
  hq: '村口大队部', granary: '分粮仓', livestock: '集体畜圈', research: '赤脚农技站',
  outpost: '农机驿棚', canal: '古渠水闸', well: '电灌机井', dorm: '社员民房', threshing: '晒谷石碾场'
};
const BRANCH_CLS = { '动力与农具': 'branch-forge', '仓储与后勤': 'branch-grain', '良种革命': 'branch-seed', '农田水利': 'branch-water' };

let _rosterById = null;
let _rosterByName = null;

function ensureRosterIndex() {
  if (_rosterById) return;
  _rosterById = new Map();
  _rosterByName = new Map();
  if (Array.isArray(VILLAGER_ROSTER)) {
    for (const ch of VILLAGER_ROSTER) {
      if (ch.rosterId) _rosterById.set(ch.rosterId, ch);
      if (ch.name) _rosterByName.set(ch.name, ch);
    }
  }
}

function findRosterMatch(v) {
  ensureRosterIndex();
  if (!v) return null;
  if (v.rosterId && _rosterById.has(v.rosterId)) return _rosterById.get(v.rosterId);
  if (v.name && _rosterByName.has(v.name)) return _rosterByName.get(v.name);
  return null;
}

function buildActiveVillagerMaps(state) {
  const byId = new Map();
  const byName = new Map();
  for (const v of (state && Array.isArray(state.villagers) ? state.villagers : [])) {
    if (v.rosterId) byId.set(v.rosterId, v);
    if (v.name) byName.set(v.name, v);
  }
  return { byId, byName };
}

function defaultPopSummary(state, hasDorm) {
  const count = state.villagers.length;
  const cap = Math.max(count, 10);
  return {
    count, cap, vacant: Math.max(0, cap - count), hasDorm, burnPerTerm: count * 9,
    canRecruitNow: false, recruitCostGrain: 55, recruitOnCooldown: false,
    migrationReady: false, migrationChance: 0, migrationReason: '需空余床位与充足口粮'
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const stripParen = (str) => String(str || '').replace(/（.*）/, '');
const tierIconName = (tier) => TIER_ICONS[tier] || 'tier-strong';
const cropIconName = (cropId) => `crop-${cropId}`;
const clampPct = (n) => Math.max(0, Math.min(100, Math.round(n || 0)));

function staminaZone(v) {
  if (v.sickTerms > 0) return 'sick';
  if (v.stamina < 28) return 'low';
  if (v.stamina < 55) return 'mid';
  return 'high';
}

function fallbackDormStats(level = 1) {
  const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
  if (lv === 3) return { cap: 12, restBonus: 0.28, title: '二层新村小楼' };
  if (lv === 2) return { cap: 7, restBonus: 0.18, title: '青砖瓦房院' };
  return { cap: 4, restBonus: 0.10, title: '土坯民房' };
}

function blueprintIconName(id, item) {
  if (id === 'dorm' || id === 'threshing') return id;
  if (item && item.isRoad) return 'road';
  return (item && item.icon) || 'tab-build';
}

const branchMeta = (branch) => ({ cls: BRANCH_CLS[branch] || 'branch-grain', label: branch || '农技' });

// --- Reusable HTML template helpers ---
const miniBar = (fillCls, pct, tall = false, style = '') =>
  `<div class="mini-track${tall ? ' tall' : ''}"${style ? ` style="${style}"` : ''}><div class="mini-fill ${fillCls}" style="width:${pct}%"></div></div>`;

const statBarBox = (ico, label, valText, fillCls, pct, { warn = false, extraLabel = '' } = {}) =>
  `<div class="stat-box ${warn ? 'warn-box' : ''}"><div class="stat-top"><span class="stat-k">${icon(ico, { size: 12 })}${label}${extraLabel}</span><span class="stat-v tabular${warn ? ' txt-warn' : ''}">${valText}</span></div>${miniBar(`${fillCls}${warn ? ' low' : ''}`, pct)}</div>`;

const infoBox = (ico, html) => `<div class="stat-box info-box">${icon(ico, { size: 15 })}<span>${html}</span></div>`;

const costPills = (costGrain, costWp, grainOk, wpOk, { sp = ' ', wrapCls = '', free = false, showZero = true } = {}) => {
  const inner = (free && costGrain === 0 && costWp === 0)
    ? '<span class="cost-pill">免费</span>'
    : `${(showZero || costGrain > 0) ? `<span class="cost-pill tabular ${grainOk ? '' : 'short'}">${icon('grain', { size: 11 })}粮${sp}${costGrain}</span>` : ''}${(showZero || costWp > 0) ? `<span class="cost-pill tabular ${wpOk ? '' : 'short'}">${icon('workpoints', { size: 11 })}分${sp}${costWp}</span>` : ''}`;
  return `<span class="cost-pills${wrapCls ? ` ${wrapCls}` : ''}">${inner}</span>`;
};

const portraitWrap = (person, tier, size, wrapCls, svgCls, title, badgeTitle = '') =>
  `<div class="${wrapCls} tier-${tier}"${title ? ` title="${title}"` : ''}>${renderVillagerPortraitSvg(person, { size, className: svgCls })}<span class="v-tier-badge tier-${tier}"${badgeTitle ? ` title="${badgeTitle}"` : ''}>${icon(tierIconName(tier), { size: 10 })}</span></div>`;

const kpiGrid = (cells) =>
  `<div class="modal-kpi-grid">${cells.map(([ico, label, val]) => `<div class="kpi-cell"><span class="kpi-k">${ico ? icon(ico, { size: 12 }) : ''}${label}</span><span class="kpi-v tabular">${val}</span></div>`).join('')}</div>`;

const modalShell = (ariaLabel, sheetCls, ico, org, typeText, typeCls, title, bodyHtml) =>
  `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="${ariaLabel}"><div class="modal-sheet ${sheetCls}"><header class="modal-masthead"><div class="masthead-top"><span class="masthead-org">${icon(ico, { size: 15 })}<span>${org}</span></span><span class="modal-type${typeCls ? ` ${typeCls}` : ''}">${typeText}</span></div><div class="masthead-rule" aria-hidden="true"></div><h2 class="modal-title">${title}</h2></header><div class="modal-scroll">${bodyHtml}</div></div></div>`;

const rfRow = (rowCls, ico, label, valText, valCls, fillCls, pct) =>
  `<div class="rf-row ${rowCls}"><div class="rf-row-head"><span class="rf-check">${icon(ico, { size: 14 })}<span>${label}</span></span><span class="rf-val${valCls ? ` ${valCls}` : ''}">${valText}</span></div>${miniBar(fillCls, pct)}</div>`;

function renderSpecialtyRowHtml(spec) {
  if (!spec || !spec.def) return '';
  const starsText = `${'★'.repeat(spec.stars)}${'☆'.repeat(Math.max(0, MAX_STARS - spec.stars))}`;
  const isMax = spec.stars >= MAX_STARS;
  const expPct = isMax ? 100 : clampPct((spec.progress || 0) * 100);
  const expText = isMax ? '满星' : `${spec.exp}/${spec.need}`;
  const tagTitle = `${spec.name}（${spec.def.effectLabel}）· 对口：${spec.def.duty} — ${spec.def.desc}`;
  const starTitle = `${spec.stars}星·${spec.title}，当前特长系数 ×${spec.mult.toFixed(2)}`;
  const expTitle = isMax ? '已达 5 星满级熟练度' : `对口岗位每干满 1 节气 +1 经验（当前 ${spec.exp}/${spec.need}）`;
  return `<div class="v-spec-row"><span class="v-spec-tag" style="--spec-c:${spec.def.color}" title="${escapeHtml(tagTitle)}"><span class="v-spec-ico" aria-hidden="true">${spec.def.icon}</span><span>${escapeHtml(spec.name)}</span></span><span class="v-spec-stars tabular" title="${escapeHtml(starTitle)}">${starsText}</span><div class="v-spec-exp-wrap" title="${escapeHtml(expTitle)}"><div class="v-spec-exp-track"><div class="v-spec-exp-fill ${isMax ? 'maxed' : ''}" style="width:${expPct}%"></div></div><span class="v-spec-exp-val tabular">${expText}</span></div></div>`;
}

export function renderRosterGalleryItemsHtml(state, { rosterFilter = 'all', rosterSpecFilter = 'all', rosterSearch = '' } = {}) {
  const roster = Array.isArray(VILLAGER_ROSTER) ? VILLAGER_ROSTER : [];
  const { byId: activeByRosterId, byName: activeByName } = buildActiveVillagerMaps(state);
  const q = String(rosterSearch || '').trim().toLowerCase();

  const filtered = roster.filter((ch) => {
    if (rosterFilter !== 'all' && ch.tier !== rosterFilter) return false;
    const liveV = (ch.rosterId && activeByRosterId.get(ch.rosterId)) || activeByName.get(ch.name) || null;
    const spec = getVillagerSpecialty(liveV || ch);
    if (rosterSpecFilter !== 'all' && (!spec || spec.id !== rosterSpecFilter)) return false;
    if (!q) return true;
    const toolName = TOOL_LABELS[resolveVillagerAppearance(ch).tool] || '';
    const tierName = TIER_LABELS[ch.tier] || '';
    const hay = `${ch.name || ''} ${ch.role || ''} ${ch.bio || ''} ${toolName} ${tierName} ${spec ? spec.name : ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    const reason = rosterSearch ? `符合「${escapeHtml(rosterSearch)}」` : '符合当前筛选条件';
    return { matchCount: 0, totalCount: roster.length, html: `<div class="roster-empty">未找到${reason}的社员档案，试试清空筛选条件。</div>` };
  }

  const html = filtered.map((ch) => {
    const tier = ch.tier || 'strong';
    const tierLabel = TIER_LABELS[tier] || '社员';
    const toolLabel = TOOL_LABELS[resolveVillagerAppearance(ch).tool] || '农具';
    const liveV = (ch.rosterId && activeByRosterId.get(ch.rosterId)) || activeByName.get(ch.name) || null;
    const inTeam = Boolean(liveV);
    const spec = getVillagerSpecialty(liveV || ch);
    return `<article class="roster-card ${inTeam ? 'in-team' : ''}" data-roster-id="${escapeHtml(ch.rosterId || ch.name)}"><div class="roster-card-head">${portraitWrap(ch, tier, 56, 'roster-portrait-wrap', 'roster-portrait-svg', `${escapeHtml(ch.name)} · ${escapeHtml(ch.role)}`, tierLabel)}<div class="roster-card-meta"><div class="roster-name-row"><strong class="roster-name">${escapeHtml(ch.name)}</strong><span class="roster-status ${inTeam ? 'in-team' : 'available'}">${inTeam ? '已在队' : '待招募'}</span></div><div class="roster-role-row"><span class="v-role-tag tier-${tier}">${escapeHtml(ch.role || tierLabel)}</span><span class="roster-eff tabular">×${ch.efficiency}</span></div><div class="roster-tags-row"><span class="roster-tier-pill tier-${tier}">${tierLabel}</span><span class="v-tool-tag">${escapeHtml(toolLabel)}</span></div></div></div>${renderSpecialtyRowHtml(spec)}${ch.bio ? `<p class="roster-bio" title="${escapeHtml(ch.bio)}">${escapeHtml(ch.bio)}</p>` : ''}</article>`;
  }).join('');

  return { matchCount: filtered.length, totalCount: roster.length, html };
}

function parseSpeaker(raw) {
  const text = String(raw || '队部干部');
  const m = text.match(/^([^（(]+)(?:[（(]([^）)]+)[）)])?/);
  const name = (m && m[1] ? m[1] : text).trim();
  const role = (m && m[2] ? m[2] : '').trim();
  let tier = 'strong';
  if (/农技|育种|专家/.test(role)) tier = 'tech';
  else if (/老把式|饲养|长者/.test(role)) tier = 'elder';
  else if (/半劳力/.test(role)) tier = 'half';
  return { name, role, tier, surname: name.slice(0, 1) || '队' };
}

function parseChoiceLabel(label, fallbackId) {
  const text = String(label || '');
  const m = text.match(/^分支\s*([A-Z])\s*[：:]\s*(.+)$/);
  return m ? { letter: m[1], headline: m[2].trim() } : { letter: String(fallbackId || 'A'), headline: text };
}

function extractEffectChips(hint) {
  const text = String(hint || '');
  const chips = [];
  const seen = new Set();
  const push = (tone, label) => {
    const key = `${tone}:${label}`;
    if (seen.has(key) || chips.length >= 4) return;
    seen.add(key);
    chips.push({ tone, label });
  };

  const signedRe = /(墒情|蓄墒|工分|声望|体力|口粮|农家肥|士气|地力|生长进度)\s*([+-]\d+%?)/g;
  let m;
  while ((m = signedRe.exec(text)) !== null) {
    const metric = m[1] === '蓄墒' ? '墒情' : m[1] === '生长进度' ? '长势' : m[1];
    push(m[2].startsWith('+') ? 'pos' : 'neg', `${metric}${m[2]}`);
  }

  const rules = [
    ['pos', /推进\s*(\d+%)\s*(?:工程)?进度/, (x) => `工程+${x[1]}`],
    ['pos', /获得\s*(\d+)\s*工分/, (x) => `工分+${x[1]}`],
    ['pos', /(?:应急补贴|补贴)\s*(\d+)\s*斤/, (x) => `口粮+${x[1]}斤`],
    ['pos', /免除全部冻害|免冻害/, () => '免冻害'],
    ['pos', /零粮损/, () => '零粮损'],
    ['neg', /(?:消耗(?:集体)?口粮|口粮消耗|口粮受损|损失口粮)\s*(\d+)\s*斤/, (x) => `口粮-${x[1]}斤`],
    ['neg', /消耗(?:农家肥)?\s*(\d+)\s*份/, (x) => `农家肥-${x[1]}份`],
    ['neg', /倒退\s*(\d+%)/, (x) => `长势-${x[1]}`],
    ['neg', /自留地.*暂缓/, () => '自留地暂缓'],
    ['info', /显露\s*D1|山地层叠梯田|梯田.*解锁/, () => '解锁梯田蓝图'],
    ['info', /不耗(?:社员)?体力|不消耗口粮和体力/, () => '不耗体力'],
    ['info', /不耗农家肥/, () => '不耗农家肥'],
    ['info', /若.*农家肥/, () => '视农家肥存量'],
    ['info', /若\s*A2\s*粮仓|粮仓/, () => '视防潮粮仓/科技']
  ];
  for (const [tone, re, fmt] of rules) {
    const hit = text.match(re);
    if (hit) push(tone, fmt(hit));
  }
  return chips;
}

/* ============================================================================
 * 1. Bottom 5-Tab Icon Dock (Build / Ledger / Contest / Tech / Chronicle)
 * ============================================================================ */
export function renderDockHtml({
  openDrawer = null,
  mobile = false,
  techCount = 0,
  techTotal = STAGE1_TECHS.length,
  msDone = 0,
  villagerCount = 10,
  popSummary = null,
  ledgerAlert = false,
  contestActive = false,
  techReady = false
} = {}) {
  const icoSize = mobile ? 17 : 16;
  const popCount = popSummary?.count ?? villagerCount;
  const popCap = popSummary?.cap ?? null;
  const tabs = [
    ['build', '营造图鉴', '营造', '', '', 'dock-btn-build', ''],
    ['ledger', '账本派工', '账本', popCap ? `${popCount}/${popCap}` : String(popCount), '', '', ledgerAlert ? 'warn' : ''],
    ['contest', '劳动竞赛', '竞赛', contestActive ? '赛中' : '', contestActive ? 'live' : '', '', contestActive ? 'active' : ''],
    ['tech', '土法农技', '农技', `${techCount}/${techTotal}`, '', '', techReady ? 'ready' : ''],
    ['chronicle', '村志跃迁', '村志', `${msDone}/4`, '', '', '']
  ];

  return `<nav class="hud-dock" aria-label="核心工作台">${tabs.map(([drawer, full, short, badge, badgeCls, extraCls, dotCls]) => {
    const active = openDrawer === drawer;
    const btnCls = ['dock-btn', extraCls, active ? 'active' : ''].filter(Boolean).join(' ');
    return `<button id="tab-${drawer}" class="${btnCls}" data-action="drawer" data-drawer="${drawer}" aria-pressed="${active ? 'true' : 'false'}"><span class="dock-ico-wrap">${icon(`tab-${drawer}`, { size: icoSize, className: 'dock-ico' })}${dotCls ? `<span class="dock-dot ${dotCls}" aria-hidden="true"></span>` : ''}</span><span class="dock-text"><span class="dock-label">${mobile ? short : full}</span><span class="dock-label-short" aria-hidden="true">${short}</span>${badge ? `<span class="dock-badge tabular ${badgeCls}">${badge}</span>` : ''}</span></button>`;
  }).join('')}</nav>`;
}

function renderFieldContractHtml(state, tile, workers = []) {
  if (!isContractSystemUnlocked(state) || !tile || tile.kind !== 'field' || tile.fog !== 'unlocked') return '';
  const plot = getPlotContract(state, tile.id);
  const summary = getContractSummary(state);
  const villagers = Array.isArray(state.villagers) ? state.villagers : [];

  if (plot) {
    const contractor = villagers.find((v) => v.id === plot.villagerId);
    const contractorName = contractor ? contractor.name : (plot.villagerName || '社员');
    const quota = Math.max(1, Math.round(plot.quotaGrain || 80));
    const delivered = Math.max(0, Math.round(plot.deliveredGrain || 0));
    const pct = clampPct((delivered / quota) * 100);
    const surplus = Math.max(0, delivered - quota);
    const statusChip = delivered >= quota
      ? `<span class="syn-chip syn-gold">${icon('check-seal', { size: 11 })}<span>${surplus > 0 ? `已超产 +${surplus}斤` : '本季已达标'}</span></span>`
      : `<span class="syn-chip syn-green">${icon('grain', { size: 11 })}<span>距定额差 ${quota - delivered}斤</span></span>`;
    const totalChip = summary.totalSurplusGrain > 0
      ? `<span class="syn-chip syn-gold">${icon('workpoints', { size: 11 })}<span>累计留成 ${summary.totalSurplusGrain}斤</span></span>`
      : '';
    return `<div class="stat-box" aria-label="联产承包包干到户"><div class="stat-top"><span class="stat-k">${icon('red-handprint', { size: 12 })}联产承包·包干到户</span><span class="stat-v tabular">${delivered}/${quota}斤</span></div>${miniBar('crop', pct, false, 'margin:4px 0 6px')}<div class="insp-syn-chips" style="margin-bottom:6px"><span class="syn-chip syn-blue">${icon('workers', { size: 11 })}<span>承包户：${escapeHtml(contractorName)}</span></span>${statusChip}${totalChip}</div><div class="row-wrap"><button class="btn-sm" data-action="contract-clear" data-tile="${tile.id}">${icon('close', { size: 12 })}<span>解除包干</span></button></div></div>`;
  }

  const estQuota = computeContractQuota(tile);
  const busyIds = new Set(summary.plots.map((p) => p.villagerId));
  const seen = new Set();
  const candidates = [];
  const pushFrom = (list) => {
    for (const v of list) {
      if (!v || !v.id || seen.has(v.id) || candidates.length >= 3) continue;
      seen.add(v.id);
      candidates.push(v);
    }
  };
  pushFrom(workers.filter((w) => !busyIds.has(w.id)));
  pushFrom(villagers.filter((v) => !v.assignedTileId && !busyIds.has(v.id)));
  pushFrom(workers);
  pushFrom(villagers.filter((v) => !busyIds.has(v.id)));
  pushFrom(villagers);

  const btns = candidates.length
    ? candidates.map((v) => `<button class="btn-primary btn-sm" data-action="contract-assign" data-tile="${tile.id}" data-villager="${escapeHtml(v.id)}">${icon('red-handprint', { size: 12 })}<span>包干给 ${escapeHtml(v.name)}</span></button>`).join('')
    : '<span class="empty-hint">暂无可包干社员</span>';
  const sumNote = summary.contractedCount > 0
    ? `<span class="syn-chip syn-gold">${icon('grain', { size: 11 })}<span>全村包干 ${summary.contractedCount} 块 · 累计留成 ${summary.totalSurplusGrain}斤</span></span>`
    : '<span class="syn-chip syn-green"><span>跨季达标奖工分与士气 · 超产留成</span></span>';
  return `<div class="stat-box" aria-label="联产承包包干到户"><div class="stat-top"><span class="stat-k">${icon('red-handprint', { size: 12 })}联产承包·包干到户</span><span class="stat-v tabular">定额 ${estQuota}斤/季</span></div><div class="insp-syn-chips" style="margin:4px 0 6px">${sumNote}</div><div class="row-wrap">${btns}</div></div>`;
}

/* ============================================================================
 * 2. Detail Inspector Sheet
 * ============================================================================ */
export function renderInspectorHtml({
  state,
  tile,
  pos,
  workers = [],
  unlockedCrops = [],
  term,
  canEnter = false,
  nextUp = null,
  curLv = 1,
  enterAnim = false,
  popSummary = null,
  dormStats = null,
  computeCropYieldBreakdown
} = {}) {
  if (!state || !tile) return '';
  const winterNow = isWinterTerm(state.termIndex);
  const shortTitle = stripParen(tile.name);
  const kicker = tile.kind === 'livestock' ? '牧场饲养日志'
    : tile.kind === 'research' ? '科技屋试验簿'
    : tile.kind === 'dorm' ? '民房安置簿'
    : tile.fog === 'preview' ? '勘探工程簿'
    : tile.fog === 'shrouded' ? '未探明地界' : '农活日记页';

  let buildingOps = '';
  const isMaxedDorm = tile.kind === 'dorm' && tile.fog === 'unlocked' && !nextUp && curLv >= 3;
  if (canEnter || nextUp || isMaxedDorm) {
    const grainOk = nextUp ? state.grain >= nextUp.costGrain : false;
    const wpOk = nextUp ? state.workpoints >= nextUp.costWorkpoints : false;
    const canAffordUp = Boolean(nextUp && grainOk && wpOk);
    buildingOps = `<div class="building-ops-box">${canEnter ? `<button id="btn-enter-interior" class="btn-water insp-enter-btn" data-action="enter-interior" data-tile="${tile.id}">${icon('enter-door', { size: 16 })}<span>进入「${shortTitle}」独立 3D 室内</span>${icon('arrow-right', { size: 14, className: 'insp-enter-arrow' })}</button>` : ''}${nextUp ? `<div class="upgrade-card"><div class="upgrade-head"><span class="upgrade-lv-pill tabular">Lv.${curLv} ${icon('arrow-right', { size: 11 })} Lv.${nextUp.nextLevel}</span>${costPills(nextUp.costGrain, nextUp.costWorkpoints, grainOk, wpOk)}</div><div class="upgrade-desc"><strong>${nextUp.name}</strong>：${nextUp.desc}</div><button id="btn-upgrade-building" class="btn-primary btn-sm insp-upgrade-btn" data-action="upgrade-building" data-tile="${tile.id}" ${canAffordUp ? '' : 'disabled'}>${icon('upgrade', { size: 14 })}<span>扩建蜕变至 Lv.${nextUp.nextLevel}</span></button></div>` : (canEnter || isMaxedDorm) ? `<div class="maxed-seal-strip">${icon('check-seal', { size: 15 })}<span>${tile.kind === 'dorm' ? '已扩建为最高级 Lv.3 二层新村小楼' : '已蜕变为最高级 Lv.3 现代 3D 建筑形态'}</span></div>` : ''}</div>`;
  }

  let body = '';
  if (tile.fog === 'shrouded') {
    const cond = tile.requiresTile ? `需先疏通地图节点「${tile.requiresTile}」`
      : tile.requiresEvent ? '开垦至 3 块熟田或 1966 年惊蛰触发「修梯田运动」后显露'
      : `需累计拥有至少 ${tile.requiresUnlockedFields} 块熟田`;
    body = `<div class="stat-box shrouded-box"><div class="stat-top"><span>驱雾前置条件</span><span class="stat-tag">未探明</span></div><div class="shrouded-cond">${cond}</div></div>`;
  } else if (tile.fog === 'preview') {
    const pct = Math.min(100, Math.round((tile.projectProgress / Math.max(1, tile.projectRequired)) * 100));
    body = `<div class="stat-box"><div class="stat-top"><span>${tile.projectName}</span><span class="stat-v tabular">${pct}%</span></div>${miniBar('project', pct, true)}</div><div class="stat-grid"><div class="stat-box"><div class="stat-top"><span>${icon('grain', { size: 12 })} 预计耗粮</span><span class="stat-v tabular">${tile.projectGrainCost} 斤</span></div></div><div class="stat-box"><div class="stat-top"><span>落成变为</span><span class="stat-v">${stripParen(tile.unlockTargetName)}</span></div></div></div>`;
  } else if (tile.kind === 'field') {
    const crop = tile.cropId ? CROPS[tile.cropId] : null;
    const fertVal = Math.round(tile.fertility || 0);
    const moistVal = Math.round(tile.moisture || 0);
    const cropPct = Math.round(tile.cropProgress || 0);

    const synChips = [];
    if (tile.irrigated) synChips.push(['syn-water', 'water-drop', '渠灌保墒']);
    if (tile.soilType === 'paddy') synChips.push(['syn-water', 'crop-rice', '水田稻作+15%']);
    else if (tile.soilType === 'terrace') synChips.push(['syn-green', 'soil', '梯田抗旱保水']);
    const syn = tile.synergies;
    if (syn && typeof syn === 'object') {
      if (syn.granary) synChips.push(['syn-gold', 'granary', '分粮仓 · 产粮+6%']);
      if (syn.livestock) synChips.push(['syn-green', 'ox', '畜圈 · 地力衰减-20%']);
      if (syn.research) synChips.push(['syn-blue', 'tab-tech', '农技站 · 长势+10%']);
      if (syn.threshing) synChips.push(['syn-gold', 'threshing', '石碾场 · 工分+15%']);
    }
    const synHtml = synChips.length
      ? `<div class="insp-synergy-box" aria-label="空间协同加成"><span class="insp-syn-title">空间加成</span><div class="insp-syn-chips">${synChips.map(([cls, ico, lbl]) => `<span class="syn-chip ${cls}">${icon(ico, { size: 11 })}<span>${lbl}</span></span>`).join('')}</div></div>`
      : '';

    const contractHtml = renderFieldContractHtml(state, tile, workers);
    body = `<div class="stat-grid">${statBarBox('soil', '土壤地力', fertVal, 'fert', fertVal, { warn: fertVal < 48 })}${statBarBox('water-drop', '墒情', moistVal, 'water', moistVal, { warn: moistVal < 36, extraLabel: tile.irrigated ? '<em class="canal-tag">渠灌</em>' : '' })}</div>${synHtml}<div class="insp-crop-block"><div class="stat-top insp-crop-head"><span class="stat-k">${crop ? `${icon(cropIconName(crop.id), { size: 13 })}${crop.name}` : '休耕待播 · 择种下秧'}</span><span class="stat-v tabular">${crop ? `${cropPct}%` : ''}</span></div>${crop ? miniBar('crop', cropPct, true, 'margin-bottom:8px') : ''}<div class="crop-grid">${unlockedCrops.map((c) => {
      const bd = computeCropYieldBreakdown ? computeCropYieldBreakdown(state, tile, c) : { total: c.baseYield };
      const ideal = Array.isArray(c.idealSowTerms) && c.idealSowTerms.includes(state.termIndex);
      const winterLocked = winterNow && !c.isWinterHardy;
      const cls = ['crop-btn', tile.cropId === c.id ? 'active' : '', ideal && !winterLocked ? 'ideal' : '', winterLocked ? 'winter-locked' : ''].filter(Boolean).join(' ');
      const badge = winterLocked ? '<em class="qcrop-badge winter">冬闲</em>' : ideal ? '<em class="qcrop-badge ideal">适期+15%</em>' : '';
      return `<button class="${cls}" style="--crop-accent:${c.color}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}" ${winterLocked ? 'disabled' : ''}><span class="crop-btn-top"><span class="crop-n">${icon(cropIconName(c.id), { size: 13 })}${c.shortName}</span>${badge}</span><span class="crop-btn-meta"><span class="crop-m tabular">预产 ${bd.total}斤</span><span class="crop-fert-pill tabular ${c.fertilityDelta > 0 ? 'pos' : 'neg'}">地力${c.fertilityDelta > 0 ? `+${c.fertilityDelta}` : c.fertilityDelta}</span></span></button>`;
    }).join('')}</div></div><div class="row-wrap insp-field-ops"><button class="btn-green btn-sm" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''}>${icon('manure-apply', { size: 14 })}<span>施农家肥 +18 (剩${state.manure})</span></button><button class="btn-water btn-sm" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>${icon('water-drop', { size: 14 })}<span>挑水灌溉 +24</span></button></div>${contractHtml}`;
  } else if (tile.kind === 'livestock') {
    const oxVal = clampPct(tile.oxHealth);
    const manVal = clampPct(tile.manureProgress);
    body = `<div class="stat-grid">${statBarBox('ox', '黄牛健康', `${oxVal}%`, 'ox', oxVal, { warn: oxVal < 50 })}${statBarBox('manure', '沤肥进度', `${manVal}%`, 'fert', manVal)}</div>`;
  } else if (tile.kind === 'self_plot') {
    const hp = clampPct(tile.harvestProgress);
    body = `<div class="stat-box"><div class="stat-top"><span>自留地收成</span><span class="stat-v tabular">${hp}%</span></div>${miniBar('crop', hp, true)}</div>`;
  } else if (tile.kind === 'research') {
    body = infoBox('tab-tech', '点击上方进入 <strong>科技屋 3D 室内场景</strong>，或在底栏「农技」研发矮秆小麦与三系杂交水稻。14m 内农田长势 +10%。');
  } else if (tile.kind === 'well') {
    body = infoBox('well', '<strong>12m 电灌圈</strong>持续为周边农田提供自动渠灌保墒，抵御伏旱缺水。');
  } else if (tile.kind === 'dorm') {
    const ds = dormStats || fallbackDormStats(curLv);
    const ps = popSummary || defaultPopSummary(state, true);
    const restPct = Math.round((ds.restBonus ?? 0.1) * 100);
    const occPct = Math.min(100, Math.round((ps.count / Math.max(1, ps.cap)) * 100));
    const recruitCost = ps.recruitCostGrain ?? 55;
    const canRecruit = Boolean(ps.canRecruitNow);
    const disabledReason = canRecruit ? ''
      : ps.vacant <= 0 ? '全村床位已满，请升级本院或加建民房扩充床位'
      : ps.recruitOnCooldown ? '本节气已完成招募（每节气限 1 次），下个节气可再招'
      : state.grain < recruitCost ? `集体口粮不足（需 ${recruitCost} 斤，当前 ${Math.floor(state.grain)} 斤）`
      : '暂不满足招募条件';
    body = `<div class="stat-grid"><div class="stat-box"><div class="stat-top"><span class="stat-k">${icon('dorm', { size: 12 })}本院等级与床位</span><span class="stat-v tabular">Lv.${curLv}</span></div><div class="dorm-stat-main tabular">+${ds.cap} 床位 · ${ds.title}</div><div class="dorm-stat-sub tabular">休整体力恢复 +${restPct}%</div></div><div class="stat-box ${ps.vacant <= 0 ? 'warn-box' : ''}"><div class="stat-top"><span class="stat-k">${icon('workers', { size: 12 })}全村人口</span><span class="stat-v tabular ${ps.vacant <= 0 ? 'txt-warn' : ''}">${ps.count}/${ps.cap}人</span></div><div class="dorm-stat-main tabular">${ps.vacant > 0 ? `空余 ${ps.vacant} 床位` : '床位已满'}</div>${miniBar(ps.vacant <= 0 ? 'project' : 'crop', occPct, false, 'margin-top:5px')}</div></div><div class="dorm-recruit-card"><div class="dorm-recruit-head"><span class="dorm-recruit-title">${icon('workers', { size: 14 })}<span>人口招募与自然迁入</span></span><span class="migration-badge ${ps.migrationReady ? 'ready' : 'blocked'}">${ps.migrationReady ? '自然迁入就绪' : '暂未触发迁入'}</span></div><div class="dorm-migration-note">${ps.migrationReason || '满足空床与口粮条件后每节气有概率自然迁入新社员'}</div><button id="insp-recruit-btn" class="btn-green btn-sm dorm-recruit-btn" data-action="recruit-villager" data-tile="${tile.id}" ${canRecruit ? '' : 'disabled'}>${icon('workers', { size: 14 })}<span class="tabular">招募新社员（-${recruitCost} 斤口粮）</span></button>${disabledReason ? `<div class="dorm-recruit-reason">${disabledReason}</div>` : ''}</div>`;
  } else if (tile.kind === 'threshing') {
    body = infoBox('threshing', '就近碾谷脱粒，<strong>12m 范围内</strong>所有熟田收获工分额外 <strong>+15%</strong>。');
  } else if (tile.kind === 'outpost') {
    body = infoBox('tractor', '已修通公社农机联络点，可在底栏「农技」立项研发 <strong>机井灌溉</strong> 与 <strong>手扶拖拉机</strong>。');
  } else if (tile.kind === 'hq') {
    body = `<div class="stat-box proverb-box"><strong>${term ? term.name : ''}农谚：</strong>${term ? term.proverb : ''}</div><div class="row-wrap insp-hq-ops"><button class="btn-sm" data-action="toggle-autopause">事件自动暂停：${state.autoPause ? '开' : '关'}</button><button class="btn-sm" data-action="reset">重新开局</button></div>`;
  }

  let labor = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const canContest = !state.contest.active && state.contest.cooldownTerms === 0 && workers.length > 0;
    const isContestHere = state.contest.active && state.contest.targetTileId === tile.id;
    const contestLabel = isContestHere ? '竞赛中' : state.contest.cooldownTerms > 0 ? `冷却(${state.contest.cooldownTerms})` : '插红旗竞赛';
    labor = `<div class="insp-labor-section"><div class="stat-top"><span class="stat-k">${icon('workers', { size: 13 })}劳力派驻（工分池）</span><span class="stat-v tabular">${workers.length}/${tile.maxWorkers}人</span></div><div class="row-wrap">${workers.length ? workers.map((w) => `<span class="w-pill"><span class="w-pill-avatar ${staminaZone(w)}" title="${escapeHtml(w.name)} (${escapeHtml(w.role || '')}) 体力${Math.round(w.stamina)}">${renderVillagerPortraitSvg(w, { size: 24, className: 'w-pill-svg' })}</span><span class="w-pill-name">${escapeHtml(w.name)}</span><span class="w-pill-stam tabular">体${Math.round(w.stamina)}</span><button class="w-pill-x" data-action="unassign" data-villager="${w.id}" aria-label="调回${escapeHtml(w.name)}">${icon('close', { size: 11 })}</button></span>`).join('') : '<span class="empty-hint">暂未派驻社员</span>'}</div><div class="row-wrap insp-labor-btns"><button id="btn-quick-assign" class="btn-primary btn-sm" data-action="quick-assign" data-tile="${tile.id}" ${workers.length >= tile.maxWorkers ? 'disabled' : ''}>+ 速派社员</button><button class="btn-sm" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>- 调回一人</button><button class="btn-sm insp-contest-btn ${isContestHere ? 'active' : ''}" data-action="contest" data-tile="${tile.id}" ${canContest ? '' : 'disabled'}>${icon('red-flag', { size: 13 })}<span>${contestLabel}</span></button></div></div>`;
  }

  const canMove = Boolean(tile.fog !== 'shrouded' && tile.movable !== false && tile.kind !== 'canal');
  const canDemolish = Boolean(tile.fog !== 'shrouded' && tile.demolishable !== false && tile.kind !== 'hq' && tile.kind !== 'canal');
  const manageBar = (canMove || canDemolish)
    ? `<div class="insp-manage-bar" aria-label="地块布局管理">${canMove ? `<button id="insp-move-btn" class="btn-sm insp-move-btn" data-action="start-move" data-tile="${tile.id}" title="免费搬迁建筑位置并重新布局">${icon('move', { size: 13 })}<span>免费搬迁</span></button>` : ''}${canDemolish ? `<button id="insp-demolish-btn" class="btn-sm insp-demolish-btn" data-action="demolish-tile" data-tile="${tile.id}" title="拆除并返还部分建造消耗">${icon('trash', { size: 13 })}<span>拆除</span></button>` : ''}</div>`
    : '';

  return `<aside class="inspector-card ${enterAnim ? 'enter-anim' : ''}" aria-label="建筑与农活详情"><header class="sheet-head insp-sheet-head"><div class="sheet-handle" aria-hidden="true"></div><div class="insp-head"><div class="insp-head-left"><span class="tile-stamp kind-${tile.kind}">${tile.id}</span><div class="insp-head-txt"><div class="insp-kicker"><span>${kicker}</span>${term ? `<span class="insp-term-chip">${term.name}</span>` : ''}</div><h2 class="insp-title">${tile.name}</h2></div></div><div class="insp-head-actions"><button class="qb-link-btn" data-action="back-quick" title="切回快捷条">精简</button><button class="insp-close" data-action="close-panel" title="收起面板" aria-label="收起面板">${icon('close', { size: 15 })}</button></div></div></header><div class="sheet-body insp-body">${tile.diaryNote ? `<blockquote class="diary-note">${tile.diaryNote}</blockquote>` : ''}${buildingOps}${body}${labor}${manageBar}</div></aside>`;
}

/* ============================================================================
 * 3. Bottom Drawers (Build / Ledger / Contest / Tech / Chronicle)
 * ============================================================================ */
export function renderDrawerHtml({
  state,
  openDrawer,
  selectedTile = null,
  enterAnim = false,
  buildCategory = 'all',
  ledgerTab = 'team',
  rosterFilter = 'all',
  rosterSpecFilter = 'all',
  rosterSearch = '',
  popSummary = null,
  isBlueprintUnlocked,
  getPlacedCount,
  getTileWorkers,
  getIdleVillagers,
  getTiredVillagers,
  hasTech,
  getMilestones
} = {}) {
  if (!state || !openDrawer) return '';

  let title = '';
  let headIcon = 'tab-ledger';
  let headBadge = '';
  let headSubBar = '';
  let content = '';

  if (openDrawer === 'build') {
    headIcon = 'tab-build';
    title = '营造图鉴 · 自由规划青禾村';
    const allIds = Array.isArray(BUILDABLE_IDS) ? BUILDABLE_IDS : Object.keys(BUILDING_CATALOG || {});
    const checkUnlock = (id, item) => {
      if (typeof isBlueprintUnlocked === 'function') {
        const res = isBlueprintUnlocked(state, id);
        return res && typeof res === 'object' ? res : { unlocked: Boolean(res), reason: item?.unlock?.label || '' };
      }
      return { unlocked: !item?.unlock || item.unlock.kind === 'always', reason: item?.unlock?.label || '未解锁' };
    };
    const countPlaced = (id, item) => {
      if (typeof getPlacedCount === 'function') return getPlacedCount(state, id);
      if (item && item.isRoad) return Array.isArray(state.roads) ? state.roads.filter((r) => r.kind === item.roadKind).length : 0;
      return Array.isArray(state.tiles) ? state.tiles.filter((t) => t.type === id || (!t.type && t.kind === item?.kind)).length : 0;
    };

    const unlockedTotal = allIds.filter((id) => BUILDING_CATALOG[id] && checkUnlock(id, BUILDING_CATALOG[id]).unlocked).length;
    headBadge = `<span class="drawer-pill tabular">${unlockedTotal}/${allIds.length}</span>`;
    headSubBar = `<div class="build-toolbar" role="toolbar" aria-label="营造分类筛选"><div class="build-cats" role="tablist" aria-label="建筑分类">${BUILDING_CATEGORIES.map((c) => `<button class="build-cat-btn ${buildCategory === c.id ? 'active' : ''}" data-action="build-cat" data-cat="${c.id}" role="tab" aria-selected="${buildCategory === c.id ? 'true' : 'false'}">${c.label}</button>`).join('')}</div><button id="btn-road-erase" class="btn-sm build-erase-btn" data-action="start-road-erase" title="进入拆路模式，点击已铺道路即可铲除">${icon('trash', { size: 13 })}<span>铲路</span></button></div>`;

    const visibleIds = allIds.filter((id) => BUILDING_CATALOG[id] && (buildCategory === 'all' || BUILDING_CATALOG[id].category === buildCategory));
    content = `<div class="build-grid">${visibleIds.map((id) => {
      const item = BUILDING_CATALOG[id];
      const unlockInfo = checkUnlock(id, item);
      const unlocked = Boolean(unlockInfo.unlocked);
      const lockReason = unlockInfo.reason || item.unlock?.label || '暂未解锁';
      const placed = countPlaced(id, item);
      const maxCount = item.maxCount || 99;
      const maxed = placed >= maxCount;
      const costGrain = item.costGrain || 0;
      const costWp = item.costWorkpoints || 0;
      const grainOk = state.grain >= costGrain;
      const wpOk = state.workpoints >= costWp;
      const canPlace = unlocked && !maxed && grainOk && wpOk;
      const isConstruct = item.buildMode === 'construct';
      const cardCls = ['bp-card', !unlocked ? 'locked' : '', unlocked && maxed ? 'maxed' : '', canPlace ? 'affordable' : ''].filter(Boolean).join(' ');

      return `<article class="${cardCls}" data-bp="${id}"><div class="bp-top"><span class="bp-ico-box cat-${item.category || 'village'}" aria-hidden="true">${icon(blueprintIconName(id, item), { size: 18 })}</span><div class="bp-head-meta"><div class="bp-title-row"><h3 class="bp-name">${item.name}</h3><span class="bp-dim tabular">${item.w}×${item.d}</span></div><div class="bp-sub-row"><span class="bp-mode-tag ${isConstruct ? 'construct' : 'instant'}">${isConstruct ? '需派工施工' : '瞬间落成'}</span><span class="bp-count tabular ${maxed ? 'maxed' : ''}">${placed}/${maxCount}</span></div></div></div>${item.aura && item.aura.label ? `<div class="bp-aura-chip">${item.aura.label}</div>` : ''}<p class="bp-desc">${item.desc || ''}</p><div class="bp-foot">${unlocked ? `${costPills(costGrain, costWp, grainOk, wpOk, { sp: '', wrapCls: 'bp-costs', free: true, showZero: false })}<button class="btn-primary btn-sm bp-place-btn" data-action="start-build" data-type="${id}" ${canPlace ? '' : 'disabled'}>${maxed ? '已满' : (item.isRoad ? '铺设' : '摆放')}</button>` : `<span class="bp-lock-badge" title="${lockReason}">${icon('lock', { size: 12 })}<span>${lockReason}</span></span>`}</div></article>`;
    }).join('')}</div>`;
  } else if (openDrawer === 'ledger') {
    headIcon = 'tab-ledger';
    const isRosterTab = ledgerTab === 'roster';
    const rosterTotal = Array.isArray(VILLAGER_ROSTER) ? VILLAGER_ROSTER.length : 120;
    title = isRosterTab ? '青禾村百人名录 · 社员图鉴' : '生产大队账本 · 社员工分池';
    const idleList = getIdleVillagers ? getIdleVillagers(state) : [];
    const tiredList = getTiredVillagers ? getTiredVillagers(state) : [];
    const sickCount = state.villagers.filter((v) => v.sickTerms > 0).length;
    const ps = popSummary || defaultPopSummary(state, state.tiles.some((t) => t.kind === 'dorm' && t.fog === 'unlocked'));
    headBadge = `<span class="drawer-pill tabular">${ps.count}/${ps.cap}人</span>${ps.vacant > 0 ? `<span class="drawer-pill pop-vacant tabular">空${ps.vacant}</span>` : ''}`;

    const ledgerTabsHtml = `<div class="ledger-tabs" role="tablist" aria-label="社员账本视图切换"><button id="ledger-tab-team" class="ledger-tab-btn ${!isRosterTab ? 'active' : ''}" data-action="ledger-tab" data-tab="team" role="tab" aria-selected="${!isRosterTab ? 'true' : 'false'}">${icon('workers', { size: 13 })}<span class="tabular">本队社员 (${ps.count}/${ps.cap})</span></button><button id="ledger-tab-roster" class="ledger-tab-btn ${isRosterTab ? 'active' : ''}" data-action="ledger-tab" data-tab="roster" role="tab" aria-selected="${isRosterTab ? 'true' : 'false'}">${icon('tab-ledger', { size: 13 })}<span class="tabular">百人名录 (${rosterTotal}人)</span></button></div>`;

    if (isRosterTab) {
      const rosterCounts = { all: rosterTotal, strong: 0, tech: 0, half: 0, elder: 0 };
      const specCounts = Object.fromEntries(SPECIALTY_IDS.map((id) => [id, 0]));
      const { byId: activeByRosterId, byName: activeByName } = buildActiveVillagerMaps(state);
      if (Array.isArray(VILLAGER_ROSTER)) {
        for (const ch of VILLAGER_ROSTER) {
          if (ch.tier && Object.prototype.hasOwnProperty.call(rosterCounts, ch.tier)) rosterCounts[ch.tier] += 1;
          const liveV = (ch.rosterId && activeByRosterId.get(ch.rosterId)) || activeByName.get(ch.name) || null;
          const sp = getVillagerSpecialty(liveV || ch);
          if (sp && Object.prototype.hasOwnProperty.call(specCounts, sp.id)) specCounts[sp.id] += 1;
        }
      }
      const gallery = renderRosterGalleryItemsHtml(state, { rosterFilter, rosterSpecFilter, rosterSearch });
      const filterDefs = [
        ['all', `全部 ${rosterCounts.all}`],
        ['strong', `青壮劳力 (${rosterCounts.strong})`],
        ['tech', `农技专才 (${rosterCounts.tech})`],
        ['half', `半劳力 (${rosterCounts.half})`],
        ['elder', `老把式 (${rosterCounts.elder})`]
      ];
      headSubBar = `${ledgerTabsHtml}<div class="roster-toolbar" role="toolbar" aria-label="百人名录筛选与搜索"><div class="roster-filters" role="group" aria-label="劳力档位筛选">${filterDefs.map(([id, label]) => `<button class="roster-filter-btn ${rosterFilter === id ? 'active' : ''}" data-action="roster-filter" data-filter="${id}" aria-pressed="${rosterFilter === id ? 'true' : 'false'}">${label}</button>`).join('')}</div><div class="roster-search-wrap"><input id="roster-search-input" class="roster-search-input" type="search" data-action="roster-search" value="${escapeHtml(rosterSearch)}" placeholder="搜姓名 / 工种 / 特长…" aria-label="搜索百人名录" autocomplete="off" spellcheck="false" /><span id="roster-match-count" class="roster-match-count tabular">共 ${gallery.matchCount}/${gallery.totalCount}</span></div><div class="roster-spec-filters" role="group" aria-label="社员特长筛选"><button class="roster-filter-btn spec-filter-btn ${rosterSpecFilter === 'all' ? 'active' : ''}" data-action="roster-spec-filter" data-spec="all" aria-pressed="${rosterSpecFilter === 'all' ? 'true' : 'false'}">全部特长</button>${SPECIALTY_IDS.map((id) => {
        const def = SPECIALTIES[id];
        return `<button class="roster-filter-btn spec-filter-btn ${rosterSpecFilter === id ? 'active' : ''}" data-action="roster-spec-filter" data-spec="${id}" style="--spec-c:${def.color}" aria-pressed="${rosterSpecFilter === id ? 'true' : 'false'}">${def.icon}${escapeHtml(def.name)} (${specCounts[id] || 0})</button>`;
      }).join('')}</div></div>`;
      content = `<div id="roster-grid" class="roster-grid">${gallery.html}</div>`;
    } else {
      const hasValidTarget = Boolean(selectedTile && selectedTile.fog !== 'shrouded' && selectedTile.maxWorkers > 0);
      const targetWorkersCount = hasValidTarget && getTileWorkers ? getTileWorkers(state, selectedTile.id).length : 0;
      headSubBar = `${ledgerTabsHtml}<div class="ledger-toolbar"><div class="ledger-target">${hasValidTarget ? `<span class="toolbar-k">当前目标</span><span class="tile-stamp mini kind-${selectedTile.kind}">${selectedTile.id}</span><strong class="toolbar-tname">${stripParen(selectedTile.name)}</strong><span class="toolbar-cap tabular">${targetWorkersCount}/${selectedTile.maxWorkers}</span>` : '<span class="toolbar-hint">点选地图可派工地块即可定向派遣</span>'}</div><div class="ledger-toolbar-right"><span class="toolbar-stat tabular">闲 ${idleList.length}${tiredList.length > 0 ? ` · 累 ${tiredList.length}` : ''}${sickCount > 0 ? ` · 病 ${sickCount}` : ''}</span>${idleList.length > 0 ? `<button class="btn-primary btn-sm toolbar-act" data-action="auto-assign">${icon('fill-all', { size: 13 })}<span>一键派工</span></button>` : ''}${tiredList.length > 0 ? `<button class="btn-sm toolbar-act warn-act" data-action="rest-tired">${icon('tired-alert', { size: 13 })}<span>休整(${tiredList.length})</span></button>` : ''}</div></div>`;

      const recruitCost = ps.recruitCostGrain ?? 55;
      const canRecruit = Boolean(ps.canRecruitNow);
      const popCtaHtml = (ps.vacant > 0 && ps.hasDorm)
        ? `<button id="ledger-recruit-btn" class="${canRecruit ? 'btn-green' : ''} btn-sm pop-cta-btn" data-action="recruit-villager" ${canRecruit ? '' : 'disabled'} title="${canRecruit ? `花 ${recruitCost} 斤口粮立即招募 1 名新社员（每节气限 1 次）` : (ps.recruitOnCooldown ? '本节气已完成招募' : `集体口粮需满 ${recruitCost} 斤`)}">${icon('workers', { size: 13 })}<span class="tabular">${ps.recruitOnCooldown ? '本节已招' : `招募 (-${recruitCost}斤)`}</span></button>`
        : `<button id="ledger-build-dorm-btn" class="btn-primary btn-sm pop-cta-btn" data-action="open-build-dorm" title="选址建造社员民房扩充床位">${icon('dorm', { size: 13 })}<span>建民房扩床位</span></button>`;

      content = `<div class="pop-summary-bar"><div class="pop-summary-info"><div class="pop-summary-metrics tabular"><span class="pop-metric"><strong>全村人口</strong> ${ps.count}/${ps.cap}</span><span class="pop-sep" aria-hidden="true">·</span><span class="pop-metric">每节气耗粮 <strong>${Math.round(ps.burnPerTerm || 0)}斤</strong></span></div><div class="pop-migration-line"><span class="migration-dot ${ps.migrationReady ? 'ready' : 'blocked'}" aria-hidden="true"></span><span>迁入状态：${ps.migrationReason || '需空余床位与充足口粮'}</span></div></div><div class="pop-summary-cta">${popCtaHtml}</div></div><div class="ledger-grid">${state.villagers.map((v) => {
        const as = v.assignedTileId ? state.tiles.find((t) => t.id === v.assignedTileId) : null;
        const canAs = hasValidTarget && v.sickTerms <= 0 && v.assignedTileId !== selectedTile.id;
        const zone = staminaZone(v);
        const stamPct = clampPct(v.stamina);
        const tier = v.tier || 'strong';
        const tierLabel = TIER_LABELS[tier] || '社员';
        const rosterMatch = findRosterMatch(v);
        const toolLabel = TOOL_LABELS[resolveVillagerAppearance(v).tool] || '农具';
        const bioText = v.bio || (rosterMatch && rosterMatch.bio) || '';
        return `<div class="v-card ${zone === 'sick' ? 'sick' : zone === 'low' ? 'low-stam' : ''}">${portraitWrap(v, tier, 52, 'v-portrait-wrap', 'v-portrait-svg', `${escapeHtml(v.name)} · ${escapeHtml(v.role || tierLabel)}`, tierLabel)}<div class="v-main"><div class="v-top-row"><span class="v-name">${escapeHtml(v.name)}</span><span class="v-role-tag tier-${tier}">${escapeHtml(v.role || tierLabel)}</span><span class="v-tool-tag">${escapeHtml(toolLabel)}</span><span class="v-eff tabular">×${v.efficiency}</span></div>${renderSpecialtyRowHtml(getVillagerSpecialty(v))}${bioText ? `<div class="v-bio" title="${escapeHtml(bioText)}">${escapeHtml(bioText)}</div>` : ''}<div class="v-stam-row"><div class="v-stam-track"><div class="v-stam-fill ${zone}" style="width:${zone === 'sick' ? 100 : stamPct}%"></div></div><span class="v-stam-val tabular ${zone}">${v.sickTerms > 0 ? `${icon('status-sick', { size: 11 })}病休(${v.sickTerms}节)` : `${stamPct}%`}</span>${zone === 'low' ? '<span class="v-alert-pill">疲劳</span>' : ''}</div><div class="v-foot-row"><span class="v-status-pill ${v.sickTerms > 0 ? 'sick' : as ? 'busy' : 'idle'}">${v.sickTerms > 0 ? '病休调养' : as ? `在岗·${as.id} ${stripParen(as.name)}` : '村口闲置'}</span><span class="v-wp tabular">${icon('workpoints', { size: 11 })}${Math.floor(v.workpoints)}分</span></div></div><div class="v-actions">${canAs ? `<button class="btn-primary btn-sm v-act-btn" data-action="assign" data-villager="${v.id}" data-tile="${selectedTile.id}">派往 ${selectedTile.id}</button>` : ''}${as ? `<button class="btn-sm v-act-btn" data-action="unassign" data-villager="${v.id}">调回</button>` : ''}</div></div>`;
      }).join('')}</div>`;
    }
  } else if (openDrawer === 'contest') {
    headIcon = 'tab-contest';
    title = '全队劳动竞赛 & 流动红旗';
    const eligible = state.tiles.filter((t) => t.fog !== 'shrouded' && t.maxWorkers > 0 && (getTileWorkers ? getTileWorkers(state, t.id).length : 0) > 0);
    const canStart = !state.contest.active && state.contest.cooldownTerms === 0;
    const activeTile = state.contest.active ? state.tiles.find((t) => t.id === state.contest.targetTileId) : null;
    const grainCur = Math.floor(state.grain);
    const grainReq = state.grainWarningLine;
    const grainOk = state.grain >= grainReq;
    const grainPct = Math.min(100, Math.round((state.grain / Math.max(1, grainReq)) * 100));
    const wpCur = Math.floor(state.seasonWorkpoints);
    const wpReq = 160;
    const wpOk = state.seasonWorkpoints >= wpReq;
    const wpPct = Math.min(100, Math.round((state.seasonWorkpoints / wpReq) * 100));
    const healthOk = !state.hadSickThisSeason;
    const statusPill = state.contest.active
      ? `<span class="sprint-status active tabular">${activeTile ? `${activeTile.id} ${stripParen(activeTile.name)}` : state.contest.targetTileId} · 剩 ${state.contest.remainingTerms} 节气</span>`
      : state.contest.cooldownTerms > 0
      ? `<span class="sprint-status cool tabular">冷却中 · 剩 ${state.contest.cooldownTerms} 节气</span>`
      : '<span class="sprint-status ready">已就绪 · 持续 2 节气</span>';

    content = `<div class="contest-grid"><div class="redflag-hero"><div class="redflag-banner"><div class="redflag-emblem">${icon('red-flag', { size: 22 })}</div><div class="redflag-banner-txt"><div class="redflag-title">流动红旗评优榜</div><div class="redflag-sub">秋分 · 大寒双季公社考评</div></div><div class="redflag-counter tabular"><span class="rf-num">${state.redFlags}</span><span class="rf-unit">面红旗</span></div></div><div class="rf-criteria">${rfRow(grainOk ? 'pass' : '', grainOk ? 'check-seal' : 'circle-open', `存粮 ≥ ${grainReq} 斤`, `${grainCur} / ${grainReq} 斤`, 'tabular', grainOk ? 'crop' : 'project', grainPct)}${rfRow(wpOk ? 'pass' : '', wpOk ? 'check-seal' : 'circle-open', `本季工分 ≥ ${wpReq} 分`, `${wpCur} / ${wpReq} 分`, 'tabular', wpOk ? 'crop' : 'project', wpPct)}${rfRow(healthOk ? 'pass' : 'fail', healthOk ? 'check-seal' : 'tired-alert', '全员健康无病倒', healthOk ? '全员健康' : '本季有病倒', '', healthOk ? 'crop' : 'low', healthOk ? 100 : 18)}</div></div><div class="sprint-card"><div class="sprint-head"><span class="sprint-title">${icon('dispatch-bell', { size: 15 })}发起劳动竞赛</span>${statusPill}</div><div class="sprint-chips"><span class="sprint-chip gain">效率 +35%</span><span class="sprint-chip gold">工分 +20%</span><span class="sprint-chip cost">体力耗 +40%</span><span class="sprint-chip cost">口粮耗 +15%</span></div><div class="sprint-targets-label">选择插红旗冲刺地块（需已派驻社员）</div><div class="sprint-targets">${eligible.length ? eligible.map((t) => `<button class="sprint-tile-btn ${state.contest.active && state.contest.targetTileId === t.id ? 'is-target' : ''}" data-action="contest" data-tile="${t.id}" ${canStart ? '' : 'disabled'}><span class="tile-stamp mini kind-${t.kind}">${t.id}</span><span class="sprint-tname">${stripParen(t.name)}</span><span class="sprint-tw tabular">${getTileWorkers ? getTileWorkers(state, t.id).length : 0}人</span>${icon('red-flag', { size: 13, className: 'sprint-flag-ico' })}</button>`).join('') : '<div class="empty-box">暂无在岗地块，请先在地图或账本派驻社员。</div>'}</div></div></div>`;
  } else if (openDrawer === 'tech') {
    headIcon = 'tab-tech';
    title = '土法农技与良种革命';
    const doneCount = state.techs.length;
    const totalCount = STAGE1_TECHS.length;
    const pct = Math.round((doneCount / Math.max(1, totalCount)) * 100);
    headBadge = `<span class="drawer-pill tabular">${doneCount}/${totalCount}</span>`;
    headSubBar = `<div class="tech-progress-strip">${miniBar('crop', pct, true)}<span class="tech-prog-pct tabular">推广进度 ${pct}%</span></div>`;

    content = `<div class="tech-grid">${STAGE1_TECHS.map((tech) => {
      const done = hasTech ? hasTech(state, tech.id) : state.techs.includes(tech.id);
      const reqKind = tech.requiresKind || null;
      const rt = reqKind ? state.tiles.find((t) => t.kind === reqKind && t.fog === 'unlocked') : (tech.requiresTile ? state.tiles.find((t) => t.id === tech.requiresTile) : null);
      const tok = reqKind ? Boolean(rt) : (!rt || rt.fog === 'unlocked');
      const reqBuildingLabel = reqKind ? (KIND_CN_NAME[reqKind] || reqKind) : (rt ? `${rt.id} ${stripParen(rt.name)}` : '');
      const reqTechObj = tech.requiresTech ? STAGE1_TECHS.find((x) => x.id === tech.requiresTech) : null;
      const tk = !tech.requiresTech || (hasTech ? hasTech(state, tech.requiresTech) : state.techs.includes(tech.requiresTech));
      const grainOk = state.grain >= tech.costGrain;
      const wpOk = state.workpoints >= tech.costWorkpoints;
      const buy = !done && tok && tk && grainOk && wpOk;
      const bm = branchMeta(tech.branch);
      const lockLabel = !tok ? (reqKind ? `需建「${reqBuildingLabel}」` : `需解锁 ${rt.id}`) : !tk ? `需「${reqTechObj ? reqTechObj.name : tech.requiresTech}」` : '立项研发';
      const prereqs = [];
      if (reqKind || rt) prereqs.push(`<span class="prereq-pill ${tok ? 'met' : 'locked'}">${icon(tok ? 'check-seal' : 'circle-open', { size: 11 })}${reqBuildingLabel}</span>`);
      if (reqTechObj) prereqs.push(`<span class="prereq-pill ${tk ? 'met' : 'locked'}">${icon(tk ? 'check-seal' : 'circle-open', { size: 11 })}前置：${reqTechObj.name}</span>`);

      return `<article class="tech-card ${done ? 'done' : buy ? 'affordable' : ''}">${done ? '<div class="tech-seal-stamp" aria-label="已推广">已推广</div>' : ''}<div class="tech-card-head"><span class="tech-branch-tag ${bm.cls}">${icon(tech.icon, { size: 13 })}<span>${bm.label}</span></span><span class="tech-era">${tech.eraHint}</span></div><h3 class="tech-name">${tech.name}</h3><p class="tech-desc">${tech.effectText}</p>${prereqs.length ? `<div class="tech-prereqs">${prereqs.join('')}</div>` : ''}<div class="tech-foot">${done ? `<span class="tech-done-label">${icon('check-seal', { size: 14 })}<span>全队已生效</span></span>` : `${costPills(tech.costGrain, tech.costWorkpoints, grainOk, wpOk)}<button class="btn-primary btn-sm tech-buy-btn" data-action="tech" data-tech="${tech.id}" ${buy ? '' : 'disabled'}>${lockLabel}</button>`}</div></article>`;
    }).join('')}</div>`;
  } else {
    headIcon = 'tab-chronicle';
    title = '青禾村志 · 时代跃迁';
    const ms = getMilestones ? getMilestones(state) : [];
    const msDone = ms.filter((m) => m.done).length;
    headBadge = `<span class="drawer-pill tabular">${msDone}/${ms.length}</span>`;
    content = `${renderAnnualReportCardHtml(state)}<div class="chron-hero"><div class="chron-hero-top"><div class="chron-hero-title">${icon('milestone', { size: 16 })}<span>第一阶段跃迁进度 (1965–1978)</span></div><span class="chron-counter tabular">${msDone} / ${ms.length} 达成</span></div><div class="chron-seg-bar" aria-label="跃迁里程碑进度">${ms.map((m) => `<span class="chron-seg ${m.done ? 'done' : ''}"></span>`).join('')}</div><div class="chron-stats tabular"><span>第 ${Math.max(1, state.year - 1964)} 年</span><span>存粮 ${Math.floor(state.grain)} 斤</span><span>红旗 ${state.redFlags} 面</span><span>农技 ${state.techs.length}/${STAGE1_TECHS.length}</span></div></div><div class="ms-grid">${ms.map((m, idx) => `<div class="ms-card ${m.done ? 'done' : ''}"><div class="ms-index">${m.done ? icon('check-seal', { size: 16 }) : (CN_INDEX[idx] || (idx + 1))}</div><div class="ms-body"><div class="ms-top"><strong class="ms-title">${m.title}</strong><span class="ms-state ${m.done ? 'done' : ''}">${m.done ? '已达成' : '进行中'}</span></div><div class="ms-detail">${m.detail}</div></div></div>`).join('')}</div><div class="chron-divider"><span>大队纪事录</span></div><div class="chron-timeline">${state.chronicle.slice(0, 12).map((c, idx) => `<div class="chron-item ${idx === 0 ? 'latest' : ''}"><span class="chron-dot" aria-hidden="true"></span><div class="chron-entry"><div class="chron-entry-head"><span class="chron-stamp tabular">${c.stamp}</span><strong class="chron-entry-title">${c.title}</strong></div><div class="chron-entry-text">${c.text}</div></div></div>`).join('')}</div>`;
  }

  return `<section class="hud-drawer drawer-${openDrawer} ${enterAnim ? 'enter-anim' : ''}" aria-label="${title}"><header class="sheet-head drawer-sheet-head"><div class="sheet-handle" aria-hidden="true"></div><div class="drawer-head"><div class="drawer-title-wrap"><span class="drawer-title-ico">${icon(headIcon, { size: 17 })}</span><span class="drawer-title">${title}</span>${headBadge}</div><button class="insp-close" data-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${icon('close', { size: 15 })}</button></div>${headSubBar}</header><div class="sheet-body drawer-body">${content}</div></section>`;
}

/* ============================================================================
 * 4. Vintage Red-Header Commune Dispatch Modals
 * ============================================================================ */
export function renderModalHtml({ state } = {}) {
  if (!state || !state.activeModal) return '';
  const { kind, payload: p = {} } = state.activeModal;

  if (kind === 'event') {
    const ev = STAGE1_EVENTS[p.eventId];
    if (!ev) return '';
    const sp = parseSpeaker(ev.speaker);
    const spVillager = (Array.isArray(state.villagers) && state.villagers.find((v) => v.name === sp.name)) || findRosterMatch(sp) || sp;
    return modalShell(ev.title, 'modal-event', 'dispatch-bell', '红星生产大队 · 农事通报', ev.type, '', ev.title,
      `<div class="speaker-strip">${portraitWrap(spVillager, sp.tier, 46, 'v-portrait-wrap speaker-portrait-wrap', 'speaker-portrait-svg', '')}<div class="speaker-meta"><span class="speaker-k">${icon('speaker-badge', { size: 12 })}汇报人</span><div class="speaker-name-row"><strong class="speaker-name">${sp.name}</strong>${sp.role ? `<span class="v-role-tag tier-${sp.tier}">${sp.role}</span>` : ''}</div></div></div><div class="modal-body">${ev.desc}</div><div class="choice-list">${ev.choices.map((c) => {
        const parsed = parseChoiceLabel(c.label, c.id);
        const chips = extractEffectChips(c.hint);
        return `<button class="choice-btn" data-action="resolve" data-choice="${c.id}"><span class="choice-head"><span class="choice-seal">${parsed.letter}</span><strong class="choice-headline">${parsed.headline}</strong></span>${chips.length ? `<span class="choice-chips">${chips.map((ch) => `<span class="effect-chip ${ch.tone} tabular">${ch.label}</span>`).join('')}</span>` : ''}<span class="choice-hint">${c.hint}</span></button>`;
      }).join('')}</div>`
    );
  }

  if (kind === 'settlement') {
    return modalShell('季度工分结算', `modal-settlement ${p.wonRedFlag ? 'has-redflag' : ''}`, 'abacus', '公社季度核算榜', `${p.year}年 · ${p.termName}`, 'tabular',
      p.wonRedFlag ? '喜获「流动红旗」· 按工分粮！' : '生产大队季度工分盘点',
      `${p.wonRedFlag ? `<div class="modal-honor-ribbon"><span class="honor-flag-ico">${icon('red-flag', { size: 20 })}</span><span>全队口粮稳固、全员健康，公社特授「流动红旗」一面！</span></div>` : ''}${kpiGrid([
        ['grain', '本季收获', `${p.seasonHarvested} 斤`],
        ['granary', '当前存粮', `${p.currentGrain} 斤`],
        ['workpoints', '本季工分', `${p.seasonWorkpoints} 分`],
        ['abacus', '每10分折粮', `${p.workpointValue} 斤`]
      ])}<div class="modal-body">${p.wonRedFlag ? '全队口粮稳固且全员健康，公社授予「流动红旗」一面！' : '账本已核清，下季稳住口粮与社员体力，力争流动红旗！'}</div><button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">合上账本，继续生产</button>`
    );
  }

  if (kind === 'rescue') {
    return modalShell('返销粮紧急调拨', 'modal-rescue', 'relief-sack', '紧急救荒调令', '软失败兜底', 'urgent', '上级紧急调拨「返销粮」',
      `<div class="rescue-callout"><div class="rescue-callout-main"><span class="rescue-ico">${icon('relief-sack', { size: 22 })}</span><div><div class="rescue-k">公社急调救荒口粮</div><div class="rescue-v tabular">+${p.grainAdded} 斤返销粮</div></div></div><div class="rescue-tags tabular"><span class="effect-chip neg">声望 -${p.reputationLost}</span><span class="effect-chip neg">次年口粮指标 +15%</span></div></div><div class="modal-body">粮仓告罄！公社紧急调拨 <strong>+${p.grainAdded} 斤返销粮</strong> 渡过难关。声望 -${p.reputationLost}，次年口粮指标上浮 15%。</div><button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">领粮救荒，重整旗鼓</button>`
    );
  }

  if (kind === 'victory') {
    return modalShell('阶段跃迁纪念状', 'modal-victory', 'milestone', '时代跃迁纪念状', '1978–1979', 'gold tabular', '按下红手印 · 迈向联产承包新时代！',
      `<div class="victory-emblem-bar"><div class="victory-seal">${icon('red-handprint', { size: 30 })}</div><div class="victory-emblem-txt"><strong>青禾村第一阶段圆满达成</strong><span>十余载战天斗地，终于迎来丰衣足食的新篇章</span></div></div>${kpiGrid([
        ['', '历时年份', `${p.yearsSpent} 年`],
        ['grain', '集体存粮', `${p.grain} 斤`],
        ['red-flag', '流动红旗', `${p.redFlags} 面`],
        ['crop-hybrid_rice', '杂交稻丰收', `${p.hybridRiceHarvested} 季`]
      ])}<div class="modal-body">第一阶段全部里程碑圆满达成！你可以继续在 3D 青禾村体验建筑升级与室内互动。</div><div class="modal-cta-row"><button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">继续留在 3D 青禾村</button><button class="modal-cta-sec" data-action="reset">重新开局（1965）</button></div>`
    );
  }

  return '';
}
