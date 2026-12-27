// P1 综合村务抽屉 UI：集体工坊（加工链） / 村委自动化（三岗） / 村容评比
// 所有交互按钮统一挂载 data-p1-action 属性，便于 app.js 一行事件委托接管

import { icon } from './icons.js';
import {
  getProcessingSummary,
  sellProcessedGood,
  convertFlourToGrain,
  toggleWorkshopAuto
} from '../engine/processing.js';
import {
  getAutomationSummary,
  unlockAutomationRole,
  assignAutomationOfficer,
  toggleAutomationOption
} from '../engine/automation.js';
import { getVillageScoreSummary } from '../engine/villageScore.js';
import { getMarketPanelKey, renderMarketPanelHtml } from './marketView.js';

export const P1_TABS = [
  { id: 'processing', label: '集体工坊', icon: 'threshing' },
  { id: 'automation', label: '村委自动化', icon: 'workers' },
  { id: 'village', label: '村容评比', icon: 'red-flag' },
  { id: 'market', label: '自由集市', icon: 'abacus' }
];

const STATUS_LABELS = {
  running: '运转中',
  paused: '已暂停',
  no_workers: '缺在岗社员',
  no_input: '待补原料',
  constructing: '施工中',
  idle: '待命'
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeTab(tab) {
  return P1_TABS.some((t) => t.id === tab) ? tab : 'processing';
}

/** 顶部 HUD 签名片段（用于 app.js topKey 缓存失效） */
export function getP1HudKey(state) {
  if (!state) return 'p1:none';
  const g = state.goods || {};
  const auto = state.automation && state.automation.roles ? state.automation.roles : {};
  const autoKey = ['captain', 'scorer', 'keeper']
    .map((id) => `${auto[id]?.unlocked ? 1 : 0}${auto[id]?.enabled ? 1 : 0}`)
    .join('');
  const vEval = getVillageScoreSummary(state);
  return `p1:${Math.floor(g.flour || 0)}:${Math.floor(g.oil || 0)}:${Math.floor(g.baskets || 0)}:${autoKey}:${vEval.score}:${vEval.tier}`;
}

/** 顶部 HUD「村务」入口按钮（显示村容评分或待操作角标） */
export function renderP1HudButtonHtml({ state, mobile = false } = {}) {
  if (!state) return '';
  const vSummary = getVillageScoreSummary(state);
  const autoSummary = getAutomationSummary(state);
  const unlockableRoles = autoSummary.roles.filter((r) => r.canUnlock).length;
  const g = state.goods || {};
  const hasGoods = (g.flour || 0) > 0 || (g.oil || 0) > 0 || (g.baskets || 0) > 0;
  const title = `集体工坊 · 村委自动化 · 村容评比 · 自由集市（${vSummary.tierLabel} ${vSummary.score}分）`;
  return `<button id="btn-p1" class="p1-hud-btn ${unlockableRoles > 0 ? 'has-ready' : ''}" data-action="drawer" data-drawer="p1" title="${esc(title)}" aria-label="${esc(title)}">
    ${icon('threshing', { size: 15 })}${mobile ? '' : '<span class="p1-hud-label">工坊村务</span>'}
    ${unlockableRoles > 0
      ? `<em class="p1-hud-badge tabular">${unlockableRoles}</em>`
      : hasGoods
        ? `<em class="p1-hud-badge soft tabular">${vSummary.score}</em>`
        : ''}
  </button>`;
}

/** 抽屉签名（用于 app.js panelKey 缓存失效） */
export function getP1PanelKey(state, tab = 'processing', mobile = false) {
  if (!state) return 'drawer|p1|none';
  const activeTab = normalizeTab(tab);
  const g = state.goods || {};
  const proc = state.processing || {};
  const auto = state.automation && state.automation.roles ? state.automation.roles : {};
  const vSummary = getVillageScoreSummary(state);
  const workshopsKey = (state.tiles || [])
    .filter((t) => t && (t.kind === 'mill' || t.kind === 'oil_press' || t.kind === 'bamboo_shop'))
    .map((t) => `${t.id}:${t.fog}:${Math.round(t.processProgress || 0)}:${t.processPaused ? 1 : 0}:${t.processStatus || ''}`)
    .join(',');
  const autoKey = ['captain', 'scorer', 'keeper']
    .map((id) => {
      const r = auto[id];
      if (!r) return '0';
      const opts = r.options ? Object.values(r.options).map((v) => (v ? 1 : 0)).join('') : '';
      return `${r.unlocked ? 1 : 0}${r.enabled ? 1 : 0}:${r.officerId || ''}:${opts}`;
    })
    .join(';');

  return [
    'drawer|p1',
    activeTab,
    Boolean(mobile),
    Math.floor(state.grain || 0),
    Math.floor(state.workpoints || 0),
    Math.floor(state.manure || 0),
    Math.round(state.reputation || 0),
    state.termIndex,
    Math.floor(g.flour || 0),
    Math.floor(g.oil || 0),
    Math.floor(g.baskets || 0),
    proc.autoEnabled ? Object.values(proc.autoEnabled).map((v) => (v ? 1 : 0)).join('') : '',
    workshopsKey,
    autoKey,
    vSummary.score,
    vSummary.reviewCount,
    vSummary.stats ? `${vSummary.stats.canalOpen ? 1 : 0}:${vSummary.stats.facilityKindCount || 0}:${vSummary.stats.fieldCount || 0}:${vSummary.stats.stoneRoads || 0}` : '',
    getMarketPanelKey(state, { mobile })
  ].join('|');
}

function renderProcessingTab(state) {
  const summary = getProcessingSummary(state);
  const basket = summary.basketBonus;

  return `
    <div class="p1-section">
      <div class="p1-banner">
        <div class="p1-banner-main">
          <strong>集体工坊 · 副业深加工库存</strong>
          <span class="p1-banner-sub">持箩筐享全场收获 <b class="tabular">+${basket.bonusPct}%</b>（上限 +12%）${summary.keeperBoostActive ? ' · 保管员补给提速 +15%' : ''}</span>
        </div>
      </div>

      <div class="p1-goods-grid">
        ${summary.goodsList.map((g) => {
          const canSell = g.count > 0;
          const canConvert = g.id === 'flour' && g.count > 0;
          const sellBatch = Math.min(g.count, g.sellBatchSize || 10);
          return `
            <article class="p1-good-card" style="--good-accent:${g.color}">
              <div class="p1-good-head">
                <span class="p1-good-ico">${icon(g.icon, { size: 15 })}</span>
                <div class="p1-good-title">
                  <h4>${esc(g.name)}</h4>
                  <span class="p1-good-stock tabular">${g.count}<em>${esc(g.unit)}</em></span>
                </div>
              </div>
              <p class="p1-good-desc">${esc(g.desc)}</p>
              <div class="p1-good-actions">
                ${g.id === 'flour' ? `
                  <button class="btn-primary btn-sm" data-p1-action="convert-flour" data-amount="${Math.min(g.count, 10) || 10}" ${canConvert ? '' : 'disabled'} title="1 斤面粉兑 2.2 斤集体口粮">
                    兑口粮${canConvert ? `(${Math.min(g.count, 10)}斤)` : ''}
                  </button>` : ''}
                <button class="btn-ghost btn-sm" data-p1-action="sell-good" data-good="${g.id}" data-amount="${sellBatch || g.sellBatchSize}" ${canSell ? '' : 'disabled'}>
                  统购${canSell ? `(${sellBatch}${esc(g.unit)})` : ''}
                </button>
                <button class="btn-ghost btn-sm" data-p1-action="sell-good" data-good="${g.id}" data-amount="all" ${canSell ? '' : 'disabled'}>
                  全售
                </button>
              </div>
            </article>`;
        }).join('')}
      </div>

      <div class="p1-subhead">工坊配方与运行开关</div>
      <div class="p1-workshop-list">
        ${summary.recipes.map((r) => {
          const instances = summary.workshops.filter((w) => w.kind === r.buildingKind);
          return `
            <article class="p1-recipe-card">
              <div class="p1-recipe-top">
                <div class="p1-recipe-name">
                  <strong>${esc(r.buildingName)}</strong>
                  <span class="p1-chip tabular">已建 ${r.builtCount}${r.buildingCount > 0 ? `（在建 ${r.buildingCount}）` : ''}</span>
                </div>
                <button class="p1-toggle-btn ${r.autoEnabled ? 'on' : ''}" data-p1-action="toggle-workshop" data-target="${r.buildingKind}" aria-pressed="${r.autoEnabled ? 'true' : 'false'}">
                  ${r.autoEnabled ? '自动加工：开' : '自动加工：关'}
                </button>
              </div>
              <div class="p1-recipe-flow">
                <span class="p1-flow-in">${esc(r.inputLabel)}</span>
                <span class="p1-flow-arrow">→</span>
                <span class="p1-flow-out">${esc(r.outputLabel)}</span>
              </div>
              <p class="p1-recipe-usage">${esc(r.usageLabel)}</p>
              ${instances.length > 0 ? `
                <div class="p1-instance-list">
                  ${instances.map((w) => {
                    const pct = Math.round(w.ratio * 100);
                    return `
                      <div class="p1-instance-row">
                        <span class="p1-inst-name">${esc(w.name)}</span>
                        <span class="p1-inst-meta tabular">在岗 ${w.workersCount}/${w.maxWorkers}${w.specBonusPct > 0 ? ` · 特长+${w.specBonusPct}%` : ''}</span>
                        <span class="p1-inst-status status-${w.status}">${STATUS_LABELS[w.status] || w.status}</span>
                        <div class="p1-mini-bar"><i style="width:${pct}%"></i></div>
                        <button class="btn-ghost btn-xs" data-p1-action="toggle-workshop" data-target="${w.id}">${w.paused ? '恢复' : '暂停'}</button>
                      </div>`;
                  }).join('')}
                </div>` : `<div class="p1-empty-hint">尚未修建${esc(r.buildingName)}，请前往底栏「营造」建造。</div>`}
            </article>`;
        }).join('')}
      </div>

      <div class="p1-subhead">农工生态闭环一览</div>
      <div class="p1-loops-grid">
        ${summary.loops.map((lp) => `
          <div class="p1-loop-card">
            <div class="p1-loop-title">${esc(lp.title)}</div>
            <div class="p1-loop-steps">${lp.steps.map((s) => `<span>${esc(s)}</span>`).join('<em>→</em>')}</div>
            <div class="p1-loop-hi">${esc(lp.highlight)}</div>
          </div>`).join('')}
      </div>
    </div>`;
}

function renderAutomationTab(state) {
  const summary = getAutomationSummary(state);

  return `
    <div class="p1-section">
      <div class="p1-banner">
        <div class="p1-banner-main">
          <strong>生产队村委自动化岗位</strong>
          <span class="p1-banner-sub tabular">已设立 ${summary.unlockedCount}/${summary.totalCount} 岗 · 运行中 ${summary.activeCount} 岗 · 里程碑 ${summary.doneMilestones}</span>
        </div>
      </div>

      <div class="p1-role-list">
        ${summary.roles.map((role) => `
          <article class="p1-role-card ${role.unlocked ? (role.enabled ? 'active' : 'paused') : 'locked'}" style="--role-accent:${role.color}">
            <header class="p1-role-head">
              <div class="p1-role-badge">${esc(role.badge)}</div>
              <div class="p1-role-title-wrap">
                <div class="p1-role-name-row">
                  <h4>${esc(role.name)}</h4>
                  <span class="p1-role-effect">${esc(role.effectReadout)}</span>
                </div>
                <p class="p1-role-summary">${esc(role.summary)}</p>
              </div>
              ${role.unlocked ? `
                <button class="p1-toggle-btn ${role.enabled ? 'on' : ''}" data-p1-action="toggle-auto-opt" data-role="${role.id}" data-key="enabled" aria-pressed="${role.enabled ? 'true' : 'false'}">
                  ${role.enabled ? '运行中' : '已暂停'}
                </button>` : `
                <button class="btn-primary btn-sm" data-p1-action="unlock-role" data-role="${role.id}" ${role.canUnlock ? '' : 'disabled'} title="${esc(role.unlockReason || role.unlockHint)}">
                  设立 (${role.unlockCostWorkpoints}工分)
                </button>`}
            </header>

            ${!role.unlocked ? `
              <div class="p1-role-lock-hint">${icon('lock', { size: 12 })}<span>${esc(role.unlockReason || role.unlockHint)}</span></div>
            ` : `
              <div class="p1-officer-row">
                <span class="p1-officer-label">委任社员：</span>
                <select class="p1-officer-select" data-p1-action="assign-officer" data-role="${role.id}" aria-label="委任${esc(role.name)}">
                  <option value="">暂未委任（基础运行）</option>
                  ${summary.availableOfficers.map((v) => {
                    const isPref = role.preferredSpecialties.includes(v.specId);
                    return `<option value="${esc(v.id)}" ${role.officerId === v.id ? 'selected' : ''}>${esc(v.name)} · ${esc(v.specName)}${v.stars}★${isPref ? '（对口）' : ''}</option>`;
                  }).join('')}
                </select>
                ${role.officer ? `<button class="btn-ghost btn-xs" data-p1-action="assign-officer" data-role="${role.id}" data-villager="">卸任</button>` : ''}
              </div>
              <div class="p1-opt-list">
                ${role.options.map((opt) => `
                  <button class="p1-opt-row ${opt.value ? 'on' : ''}" data-p1-action="toggle-auto-opt" data-role="${role.id}" data-key="${opt.key}" aria-pressed="${opt.value ? 'true' : 'false'}">
                    <span class="p1-opt-check">${opt.value ? '✓' : ''}</span>
                    <span class="p1-opt-text"><strong>${esc(opt.label)}</strong><em>${esc(opt.desc)}</em></span>
                  </button>`).join('')}
              </div>
            `}
          </article>`).join('')}
      </div>

      ${summary.log.length > 0 ? `
        <div class="p1-subhead">近期岗位简报</div>
        <ul class="p1-log">${summary.log.slice(0, 6).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
      ` : ''}
    </div>`;
}

function renderVillageScoreTab(state) {
  const summary = getVillageScoreSummary(state);
  const migPct = Math.round(summary.migrationBonus * 100);
  const coveredDorms = Object.values(summary.canteenDormBonusMap || {}).filter((v) => v > 0).length;
  const totalDorms = Object.keys(summary.canteenDormBonusMap || {}).length;
  const canalPaddies = Object.keys(summary.canalPaddyBonusMap || {}).length;

  return `
    <div class="p1-section">
      <div class="p1-score-hero tier-${summary.tier}">
        <div class="p1-score-dial tabular">
          <strong>${summary.score}</strong>
          <span>/ 100</span>
        </div>
        <div class="p1-score-meta">
          <div class="p1-score-tier-row">
            <span class="p1-tier-seal tier-${summary.tier}">${esc(summary.tierLabel)}</span>
            <span class="p1-mig-pill tabular">自然迁入 +${migPct}%</span>
          </div>
          <p class="p1-score-desc">${esc(summary.tierDesc)}</p>
          <div class="p1-score-next tabular">
            下次季末评比：<b>${esc(summary.nextReviewTermName)}</b>（${summary.nextReviewInTerms === 0 ? '本节气评定' : `还有 ${summary.nextReviewInTerms} 节气`}）· 历史最高 ${summary.bestScore} 分
          </div>
        </div>
      </div>

      <div class="p1-tier-strip">
        ${summary.tiers.map((t) => `
          <div class="p1-tier-step ${summary.tier === t.id ? 'cur' : summary.score >= t.min ? 'done' : ''}">
            <strong>${esc(t.label)}</strong>
            <span class="tabular">${t.min === 0 ? '<45分' : `${t.min}+分`} · 迁入+${Math.round(t.migrationBonus * 100)}%</span>
          </div>`).join('')}
      </div>

      <div class="p1-subhead">村容四维拆解（满分 100 分）</div>
      <div class="p1-breakdown-list">
        ${summary.breakdown.map((b) => {
          const pct = Math.round((b.score / b.max) * 100);
          return `
            <article class="p1-dim-card">
              <div class="p1-dim-head">
                <strong>${esc(b.label)}</strong>
                <span class="p1-dim-val tabular">${b.score} / ${b.max}</span>
              </div>
              <div class="p1-dim-bar"><i style="width:${pct}%"></i></div>
              ${b.detail ? `<p class="p1-dim-tip tabular">构成：${esc(b.detail)}</p>` : ''}
              <p class="p1-dim-tip">建议：${esc(b.tip)}</p>
            </article>`;
        }).join('')}
      </div>

      <div class="p1-subhead">村落邻接与风貌要点</div>
      <div class="p1-synergy-box">
        <div class="p1-syn-item"><span>大队食堂覆盖民房</span><strong class="tabular">${coveredDorms}/${totalDorms} 院（体力恢复 +25%）</strong></div>
        <div class="p1-syn-item"><span>临活水古渠水田</span><strong class="tabular">${canalPaddies} 块（稻作增产 +8%）</strong></div>
        <div class="p1-syn-item"><span>畜圈卫生违章（&lt;6m）</span><strong class="tabular">${summary.stats.hygieneViolations} 处</strong></div>
        <div class="p1-syn-item"><span>古渠活水绕村</span><strong class="tabular">${summary.stats.canalOpen ? '已通水（+6绿化/+1用水）' : '待疏通（通水+7分）'}</strong></div>
        <div class="p1-syn-item"><span>配套建筑多样性</span><strong class="tabular">${summary.stats.facilityKindCount || 0} 类（新增 ${summary.stats.extraFacilityKinds || 0}/6）</strong></div>
        <div class="p1-syn-item"><span>成片熟田与青石街</span><strong class="tabular">${summary.stats.fieldCount || 0} 块田 · 青石 ${summary.stats.stoneRoads || 0}/12 格</strong></div>
      </div>

      ${summary.history.length > 0 ? `
        <div class="p1-subhead">历季村容评比公榜</div>
        <ul class="p1-log">
          ${summary.history.slice(0, 6).map((h) => `
            <li>${esc(h.stamp)}：<strong>${esc(h.tierLabel)}</strong>（${h.score}分）${h.workpoints > 0 ? ` · 奖工分 +${h.workpoints}、声望 +${h.reputation}` : ''}</li>`).join('')}
        </ul>
      ` : '<div class="p1-empty-hint">每逢季末（谷雨 / 大暑 / 霜降 / 大寒）公社将下村评比并发放工分与声望奖励。</div>'}
    </div>`;
}

/** P1 综合抽屉（4 标签页：集体工坊 / 村委自动化 / 村容评比 / 自由集市） */
export function renderP1DrawerHtml(stateOrOpts, maybeOpts = {}) {
  const isWrapped = stateOrOpts && typeof stateOrOpts === 'object' && 'state' in stateOrOpts && !('tiles' in stateOrOpts);
  const state = isWrapped ? stateOrOpts.state : stateOrOpts;
  const opts = isWrapped ? stateOrOpts : (maybeOpts || {});
  if (!state) return '';

  const activeTab = normalizeTab(opts.activeTab);
  const mobile = Boolean(opts.mobile);
  const enterAnim = Boolean(opts.enterAnim);

  const tabBody = activeTab === 'automation'
    ? renderAutomationTab(state)
    : activeTab === 'village'
      ? renderVillageScoreTab(state)
      : activeTab === 'market'
        ? renderMarketPanelHtml(state, { mobile })
        : renderProcessingTab(state);

  return `
    <section class="hud-drawer drawer-p1 ${mobile ? 'is-mobile' : ''} ${enterAnim ? 'enter-anim' : ''}" aria-label="集体工坊与村务建设">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${icon('threshing', { size: 17 })}</span>
            <span class="drawer-title">工坊 · 村委 · 村容 · 集市</span>
          </div>
          <button class="insp-close" data-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${icon('close', { size: 15 })}</button>
        </div>
        <nav class="p1-tabs" role="tablist" aria-label="村务标签页">
          ${P1_TABS.map((t) => `
            <button
              class="p1-tab-btn ${activeTab === t.id ? 'active' : ''}"
              role="tab"
              aria-selected="${activeTab === t.id ? 'true' : 'false'}"
              data-p1-action="switch-tab"
              data-tab="${t.id}"
            >${icon(t.icon, { size: 14 })}<span>${esc(t.label)}</span></button>`).join('')}
        </nav>
      </header>
      <div class="sheet-body drawer-body p1-body">
        ${tabBody}
      </div>
    </section>`;
}

/** 一站式事件委托调度器（供 app.js 接管 data-p1-action 点击与 select 变更） */
export function handleP1Action(state, action, dataset = {}, { setTab } = {}) {
  if (!state || !action) return { ok: false, handled: false };
  switch (action) {
    case 'switch-tab': {
      const tab = normalizeTab(dataset.tab);
      if (typeof setTab === 'function') setTab(tab);
      return { ok: true, handled: true, tab };
    }
    case 'convert-flour':
      return { ...convertFlourToGrain(state, dataset.amount === 'all' ? 'all' : Number(dataset.amount) || 10), handled: true };
    case 'sell-good':
      return { ...sellProcessedGood(state, dataset.good, dataset.amount === 'all' ? 'all' : Number(dataset.amount) || 1), handled: true };
    case 'toggle-workshop':
      return { ...toggleWorkshopAuto(state, dataset.target), handled: true };
    case 'unlock-role':
      return { ...unlockAutomationRole(state, dataset.role), handled: true };
    case 'assign-officer':
      return { ...assignAutomationOfficer(state, dataset.role, dataset.villager || null), handled: true };
    case 'toggle-auto-opt':
      return { ...toggleAutomationOption(state, dataset.role, dataset.key), handled: true };
    default:
      return { ok: false, handled: false };
  }
}
