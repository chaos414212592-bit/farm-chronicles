// P2 长线留存统一抽屉 UI：节气农谚图鉴 & 节气限时盛事 + 社员故事人物志 + 时代传承（村志点）
// 全部交互按钮统一使用 `data-p2-action` 以便 app.js 单点事件委托接线。

import { icon } from './icons.js';
import {
  LEGACY_PERKS,
  ensureLegacyState,
  calculateChroniclePoints,
  canAscendEra,
  canPurchaseLegacyPerk,
  getLegacyBonuses,
  getAffordableLegacyPerkCount
} from '../engine/legacy.js';
import { getAlmanacSummary } from '../engine/solarFestivals.js';
import { getStoriesSummary, STORY_THEMES } from '../engine/villagerStories.js';
import { getEra2PreviewSummary, evaluateEra2Badges } from '../data/era2Preview.js';
import { getVillageChronicleHighlights } from '../engine/sim/milestoneCheck.js';

export const P2_TABS = [
  { id: 'almanac', label: '节气农谚', icon: 'season-spring' },
  { id: 'stories', label: '社员故事', icon: 'workers' },
  { id: 'legacy', label: '时代传承', icon: 'tab-chronicle' }
];

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRewardBadges(reward) {
  if (!reward || typeof reward !== 'object') return '';
  const parts = [];
  if (reward.grain) parts.push(`<span class="p2-reward-pill grain tabular">${icon('grain', { size: 11 })}余粮 +${reward.grain}</span>`);
  if (reward.workpoints) parts.push(`<span class="p2-reward-pill wp tabular">${icon('workpoints', { size: 11 })}工分 +${reward.workpoints}</span>`);
  if (reward.manure) parts.push(`<span class="p2-reward-pill manure tabular">${icon('manure', { size: 11 })}农家肥 +${reward.manure}</span>`);
  if (reward.reputation) parts.push(`<span class="p2-reward-pill rep tabular">${icon('red-flag', { size: 11 })}声望 +${reward.reputation}</span>`);
  if (reward.morale) parts.push(`<span class="p2-reward-pill morale tabular">${icon('morale', { size: 11 })}士气 +${reward.morale}</span>`);
  return parts.join('');
}

/** 计算 P2 抽屉各维度角标计数（待读故事 + 可领节气奖 + 可购传承项） */
export function getP2BadgeCount(state) {
  if (!state || typeof state !== 'object') {
    return { total: 0, stories: 0, almanac: 0, legacy: 0 };
  }
  const almanac = getAlmanacSummary(state);
  const stories = getStoriesSummary(state);
  const legacy = getAffordableLegacyPerkCount(state);
  const almanacCount = almanac.totalClaimableCount;
  const storiesCount = stories.pendingCount;
  return {
    total: storiesCount + almanacCount + legacy,
    stories: storiesCount,
    almanac: almanacCount,
    legacy
  };
}

/**
 * 解析点击「风物志」按钮打开抽屉时的默认落页（无显式引导页签时按红点优先级）：
 * 待读社员故事 (stories) > 可领节气/农谚奖励 (almanac) > 可购时代传承 (legacy) > 保持 currentTab
 */
export function resolveDefaultP2Tab(state, currentTab = 'almanac') {
  const fallback = P2_TABS.some((t) => t.id === currentTab) ? currentTab : 'almanac';
  if (!state || typeof state !== 'object') return fallback;
  const badge = getP2BadgeCount(state);
  if (badge.stories > 0) return 'stories';
  if (badge.almanac > 0) return 'almanac';
  if (badge.legacy > 0) return 'legacy';
  return fallback;
}

/** 顶部 HUD 按钮缓存签名（用于 app.js topKey 失效检测） */
export function getP2HudKey(state) {
  if (!state || typeof state !== 'object') return 'p2:none';
  const badge = getP2BadgeCount(state);
  const af = state.almanac && state.almanac.activeFestival;
  const gen = (state.legacy && state.legacy.generation) || 1;
  return `p2:${badge.total}:${badge.stories}:${badge.almanac}:${badge.legacy}:${af ? `${af.id}.${af.completed}.${af.claimed}` : 'nofest'}:g${gen}`;
}

/** 顶部 HUD「风物志」入口按钮（附综合角标） */
export function renderP2HudButtonHtml({ state, mobile = false } = {}) {
  if (!state || typeof state !== 'object') return '';
  const badge = getP2BadgeCount(state);
  const af = state.almanac && state.almanac.activeFestival;
  const titleParts = [];
  if (badge.stories > 0) titleParts.push(`${badge.stories} 篇待读社员故事`);
  if (badge.almanac > 0) titleParts.push(`${badge.almanac} 项节气奖励可领`);
  if (badge.legacy > 0) titleParts.push(`${badge.legacy} 项村志传承可升`);
  const title = titleParts.length > 0
    ? `风物志：${titleParts.join('、')}`
    : '风物志（节气农谚 · 社员故事 · 时代传承）';
  return `<button id="btn-p2" class="p2-hud-btn ${badge.total > 0 ? 'has-badge' : ''} ${af && !af.claimed ? 'has-festival' : ''}" data-action="drawer" data-drawer="p2" data-p2-action="open-drawer" title="${esc(title)}" aria-label="${esc(title)}">
    ${icon('tab-chronicle', { size: 15 })}${mobile ? '' : '<span class="p2-hud-label">风物志</span>'}
    ${badge.total > 0 ? `<em class="p2-hud-badge tabular">${badge.total}</em>` : ''}
  </button>`;
}

/** P2 抽屉缓存签名（用于 app.js panelKey 失效检测） */
export function getP2PanelKey(state, tab = 'almanac', mobile = false) {
  if (!state || typeof state !== 'object') return `drawer|p2|${tab}|none`;
  const activeTab = P2_TABS.some((t) => t.id === tab) ? tab : 'almanac';
  const badge = getP2BadgeCount(state);
  const alm = state.almanac || {};
  const st = state.stories || {};
  const leg = state.legacy || {};
  const af = alm.activeFestival;
  const era2Badges = evaluateEra2Badges(state);
  const era2BadgeSig = `${era2Badges.unlockedCount}/${era2Badges.total}:${era2Badges.badges.map((b) => `${b.unlocked ? 1 : 0}.${b.progress}.${b.summary}`).join(',')}`;
  const hl = activeTab === 'legacy' ? getVillageChronicleHighlights(state) : null;
  const hlSig = hl
    ? `${hl.totalGrainHarvested}.${hl.processedGoodsTotal}.${hl.ordersCompleted}.${hl.peakVillageScore}.${hl.starredVillagersCount}.${hl.maxVillagerStars}.${hl.marketTradesCount}`
    : '';
  return [
    'drawer|p2',
    activeTab,
    Boolean(mobile),
    state.year,
    state.termIndex,
    Math.floor(state.grain || 0),
    Math.floor(state.workpoints || 0),
    Math.floor(state.seasonGrainHarvested || 0),
    Math.floor(state.seasonWorkpoints || 0),
    Math.round(state.reputation || 0),
    Math.round(state.morale || 0),
    state.redFlags || 0,
    Boolean(state.victoryAchieved),
    badge.total,
    (alm.collectedIds || []).length,
    (alm.claimedSeasons || []).join(','),
    af ? `${af.id}:${af.completed}:${af.claimed}` : 'nf',
    (st.pending || []).map((p) => p.id).join(','),
    (st.unlockedIds || []).length,
    st.migrationBoostTerms || 0,
    leg.generation || 1,
    leg.points || 0,
    LEGACY_PERKS.map((p) => (leg.perks && leg.perks[p.id]) || 0).join('.'),
    Array.isArray(state.techs) ? state.techs.join(',') : '',
    Array.isArray(state.tiles) ? state.tiles.filter((t) => t && t.kind === 'field' && t.fog === 'unlocked').length : 0,
    era2BadgeSig,
    hlSig
  ].join('|');
}

// ==================== Tab 1: 节气农谚 & 节气限时盛事 ====================
function renderFestivalBanner(af) {
  if (!af) {
    return `
      <section class="p2-festival-card idle">
        <div class="p2-festival-head">
          <span class="p2-festival-tag">节气盛事</span>
          <span class="p2-festival-sub">本节气暂无限时盛事</span>
        </div>
        <p class="p2-festival-desc">到达清明「抢种大会战」、谷雨「育秧比武」、芒种「双抢突击」、大暑「抗旱护苗」、秋分「丰收庆典」、冬至「冬修水利节」时自动开启盛事增益与限时嘉奖。</p>
      </section>`;
  }
  const pct = Math.round((af.ratio || 0) * 100);
  const btnText = af.claimed ? '已领嘉奖' : af.canClaim ? '领取盛事嘉奖' : '进行中';
  return `
    <section class="p2-festival-card active ${af.canClaim ? 'ready' : ''} ${af.claimed ? 'claimed' : ''}">
      <div class="p2-festival-head">
        <div class="p2-festival-title-row">
          <span class="p2-festival-ico">${icon(af.def.icon || 'red-flag', { size: 16 })}</span>
          <h3 class="p2-festival-title">${esc(af.name)}</h3>
        </div>
        <span class="p2-festival-atmo">${esc(af.atmosphereTag)}</span>
      </div>
      <p class="p2-festival-desc">${esc(af.desc)}</p>
      <div class="p2-festival-buff">
        <strong>节气增益：</strong>${esc(af.buffLabel)}
      </div>
      <div class="p2-festival-goal">
        <div class="p2-festival-goal-row">
          <span>限时目标：${esc(af.goalLabel)}</span>
          <span class="tabular">${esc(af.detail)}</span>
        </div>
        <div class="p2-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
          <div class="p2-progress-fill" style="width:${pct}%"></div>
        </div>
      </div>
      <footer class="p2-festival-foot">
        <div class="p2-reward-list">${formatRewardBadges(af.reward)}</div>
        <button class="btn-primary btn-sm p2-claim-btn" data-p2-action="claim-festival" ${af.canClaim ? '' : 'disabled'}>${btnText}</button>
      </footer>
    </section>`;
}

function renderAlmanacTab(state) {
  const summary = getAlmanacSummary(state);
  return `
    <div class="p2-tab-pane p2-almanac-pane">
      ${renderFestivalBanner(summary.activeFestival)}
      <div class="p2-section-bar">
        <div class="p2-section-title">二十四节气农谚图鉴</div>
        <div class="p2-section-stat tabular">已点亮 <strong>${summary.collectedCount}</strong> / ${summary.totalCount}</div>
      </div>
      <div class="p2-season-groups">
        ${summary.seasons.map((s) => `
          <section class="p2-season-block season-${s.key}" style="--p2-season-color:${s.color};--p2-season-tint:${s.tint}">
            <header class="p2-season-head">
              <div class="p2-season-info">
                <span class="p2-season-seal">${esc(s.seal)}</span>
                <div>
                  <div class="p2-season-name">${esc(s.title)}</div>
                  <div class="p2-season-progress tabular">集齐进度 ${s.litCount}/${s.total} 张 · 奖励：${formatRewardBadges(s.reward)}</div>
                </div>
              </div>
              <button class="btn-sm ${s.canClaim ? 'btn-primary' : 'btn-ghost'} p2-season-claim" data-p2-action="claim-season" data-p2-season="${esc(s.season)}" ${s.canClaim ? '' : 'disabled'}>
                ${s.claimed ? '已领取' : s.canClaim ? '领季节奖' : `差 ${s.total - s.litCount} 张`}
              </button>
            </header>
            <div class="p2-almanac-grid">
              ${s.cards.map((c) => `
                <article class="p2-almanac-card ${c.collected ? 'lit' : 'locked'} ${c.isCurrent ? 'current' : ''}">
                  <div class="p2-almanac-top">
                    <span class="p2-almanac-emblem" aria-hidden="true">${c.collected ? c.emblem : '？'}</span>
                    <strong class="p2-almanac-name">${esc(c.name)}</strong>
                    ${c.isCurrent ? '<span class="p2-now-pill">今节</span>' : ''}
                    ${c.festival ? `<span class="p2-fest-dot" title="${esc(c.festival.name)}">盛</span>` : ''}
                  </div>
                  ${c.collected ? `
                    <div class="p2-almanac-pheno">${esc(c.phenology)}</div>
                    <p class="p2-almanac-proverb">「${esc(c.proverb)}」</p>
                    <p class="p2-almanac-tip"><strong>农事：</strong>${esc(c.farmingTip)}</p>
                    <p class="p2-almanac-hist">${esc(c.historyNote)}</p>
                  ` : `
                    <p class="p2-almanac-locked-hint">随节气自然推进经过「${esc(c.name)}」即可自动点亮收藏卡。</p>
                  `}
                </article>
              `).join('')}
            </div>
          </section>
        `).join('')}
      </div>
    </div>`;
}

// ==================== Tab 2: 社员小故事 & 人物志图鉴 ====================
function renderStoryPendingCard(story) {
  const theme = STORY_THEMES[story.theme] || STORY_THEMES.craft;
  const castText = story.partnerName
    ? `${story.leadName}（${story.leadRole}） · ${story.partnerName}（${story.partnerRole}）`
    : `${story.leadName}（${story.leadRole}）`;
  return `
    <article class="p2-story-card" style="--p2-theme-color:${theme.color}">
      <header class="p2-story-head">
        <span class="p2-story-theme-pill">${esc(theme.name)} · ${esc(story.badge)}</span>
        <span class="p2-story-stamp">${esc(story.stamp)}</span>
      </header>
      <h3 class="p2-story-title">${esc(story.title)}</h3>
      <div class="p2-story-cast">${icon('workers', { size: 13 })}<span>${esc(castText)}</span></div>
      <p class="p2-story-text">${esc(story.text)}</p>
      <div class="p2-story-choices">
        ${story.choices.map((ch) => `
          <button class="p2-choice-btn" data-p2-action="story-choice" data-p2-story="${esc(story.id)}" data-p2-choice="${esc(ch.id)}">
            <span class="p2-choice-label">${esc(ch.label)}</span>
            <span class="p2-choice-hint">${esc(ch.hint)}</span>
          </button>
        `).join('')}
      </div>
    </article>`;
}

function renderStoriesTab(state) {
  const summary = getStoriesSummary(state);
  return `
    <div class="p2-tab-pane p2-stories-pane">
      ${summary.migrationBoost.active ? `
        <div class="p2-boost-banner">
          ${icon('red-flag', { size: 14 })}
          <span>喜事传十里：邻村投亲迁入概率 +${Math.round(summary.migrationBoost.bonus * 100)}%（余 ${summary.migrationBoost.remainingTerms} 节气）</span>
        </div>
      ` : ''}

      <div class="p2-section-bar">
        <div class="p2-section-title">待阅社员小故事</div>
        <div class="p2-section-stat tabular">待回应 <strong>${summary.pendingCount}</strong> 篇</div>
      </div>

      ${summary.pending.length > 0 ? `
        <div class="p2-story-list">
          ${summary.pending.map(renderStoryPendingCard).join('')}
        </div>
      ` : `
        <div class="p2-empty-card">
          暂无待回应的村里故事。随着节气推进，老把式传艺、知青夜读、婚嫁添丁与邻里巧手革新会陆续悄悄记在册中，绝不打断你的排兵布阵。
        </div>
      `}

      ${summary.resolvedHistory.length > 0 ? `
        <div class="p2-section-bar">
          <div class="p2-section-title">近期佳话记录</div>
          <div class="p2-section-stat tabular">共 ${summary.resolvedHistory.length} 篇</div>
        </div>
        <ul class="p2-story-log">
          ${summary.resolvedHistory.slice(0, 6).map((h) => `
            <li>
              <div class="p2-story-log-head">
                <strong>${esc(h.title)}</strong>
                <span>${esc(h.castNames.join('、'))} · ${esc(h.stamp)}</span>
              </div>
              <p>${esc(h.outcomeText)}${h.effectsSummary ? ` <em>（${esc(h.effectsSummary)}）</em>` : ''}</p>
            </li>
          `).join('')}
        </ul>
      ` : ''}

      <div class="p2-section-bar">
        <div class="p2-section-title">青禾人物志图鉴</div>
        <div class="p2-section-stat tabular">已收录 <strong>${summary.unlockedCount}</strong> / ${summary.totalTemplates}</div>
      </div>
      <div class="p2-theme-grid">
        ${summary.themes.map((th) => `
          <section class="p2-theme-card" style="--p2-theme-color:${th.color}">
            <header class="p2-theme-head">
              <strong>${icon(th.icon, { size: 14 })} ${esc(th.name)}</strong>
              <span class="tabular">${th.unlockedCount}/${th.total}</span>
            </header>
            <div class="p2-theme-chips">
              ${th.items.map((it) => `
                <span class="p2-story-chip ${it.unlocked ? 'unlocked' : 'locked'}" title="${it.unlocked ? esc(it.title) : '尚未触发'}">
                  ${it.unlocked ? esc(it.title) : '未收录'}
                </span>
              `).join('')}
            </div>
          </section>
        `).join('')}
      </div>
    </div>`;
}

// ==================== Tab 3: 时代传承 / 村志点 ====================
function renderLegacyTab(state) {
  const legacy = ensureLegacyState(state, null);
  const calc = calculateChroniclePoints(state);
  const ascend = canAscendEra(state);
  const bonuses = getLegacyBonuses(state);

  return `
    <div class="p2-tab-pane p2-legacy-pane">
      <section class="p2-legacy-hero">
        <div class="p2-legacy-seal" aria-hidden="true">第${legacy.generation}世</div>
        <div class="p2-legacy-hero-body">
          <div class="p2-legacy-hero-top">
            <h3>青禾村志 · 时代传承</h3>
            <span class="p2-points-pill tabular">可用村志点 <strong>${legacy.points}</strong></span>
          </div>
          <p class="p2-legacy-hero-sub">
            累计村志点 ${legacy.lifetimePoints} · 已保留农谚 ${legacy.archiveAlmanacIds.length}/24 · 已保留人物志 ${legacy.archiveStoryIds.length} 篇
          </p>
          ${bonuses.activePerks.length > 0 ? `
            <div class="p2-active-perks">
              ${bonuses.activePerks.map((p) => `<span class="p2-active-perk-chip">${esc(p.name)} Lv.${p.level}</span>`).join('')}
            </div>
          ` : '<div class="p2-active-perks-empty">尚无已生效传承天赋；完成本周目载入村志后可用村志点永久解锁。</div>'}
        </div>
      </section>

      <section class="p2-ascend-card ${ascend.ok ? 'ready' : 'locked'}">
        <header class="p2-ascend-head">
          <div>
            <h4>本周目村志点预估结算</h4>
            <p>${esc(ascend.reason)}</p>
          </div>
          <div class="p2-ascend-total tabular">+${calc.total} 点</div>
        </header>
        <div class="p2-breakdown-grid">
          ${calc.breakdown.map((row) => `
            <div class="p2-breakdown-row ${row.points > 0 ? 'has-pts' : ''}">
              <span class="p2-bd-label">${esc(row.label)}</span>
              <span class="p2-bd-detail tabular">${esc(row.detail)}</span>
              <strong class="p2-bd-pts tabular">+${row.points}</strong>
            </div>
          `).join('')}
        </div>
        <footer class="p2-ascend-foot">
          <span class="p2-ascend-note">载入村志将重置至 1965 惊蛰开启第 ${legacy.generation + 1} 世，永久保留村志点、天赋、节气农谚与人物志图鉴。</span>
          <button class="btn-primary p2-ascend-btn" data-p2-action="ascend-era" ${ascend.ok ? '' : 'disabled'}>
            载入村志 · 开启第 ${legacy.generation + 1} 世
          </button>
        </footer>
      </section>

      <div class="p2-section-bar">
        <div class="p2-section-title">村志永久传承天赋（Lv.1–3）</div>
        <div class="p2-section-stat tabular">余额 <strong>${legacy.points}</strong> 点</div>
      </div>
      <div class="p2-perks-grid">
        ${LEGACY_PERKS.map((perk) => {
          const check = canPurchaseLegacyPerk(legacy, perk.id);
          const lv = check.currentLevel;
          const maxed = lv >= perk.maxLevel;
          const nextSummary = maxed ? perk.levelSummary[perk.maxLevel - 1] : perk.levelSummary[lv];
          return `
            <article class="p2-perk-card ${lv > 0 ? 'owned' : ''} ${check.ok ? 'affordable' : ''}">
              <header class="p2-perk-head">
                <span class="p2-perk-ico">${icon(perk.icon, { size: 16 })}</span>
                <div class="p2-perk-title-wrap">
                  <strong>${esc(perk.name)}</strong>
                  <span class="p2-perk-tag">${esc(perk.shortTag)}</span>
                </div>
                <div class="p2-perk-pips" aria-label="等级 ${lv}/${perk.maxLevel}">
                  ${Array.from({ length: perk.maxLevel }).map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}
                </div>
              </header>
              <p class="p2-perk-desc">${esc(perk.desc)}</p>
              <div class="p2-perk-effect">
                <span>${maxed ? '满级效果：' : `Lv.${lv + 1} 效果：`}</span>${esc(nextSummary)}
              </div>
              <footer class="p2-perk-foot">
                <span class="p2-perk-lv tabular">当前 Lv.${lv}/${perk.maxLevel}</span>
                <button class="btn-sm ${check.ok ? 'btn-primary' : 'btn-ghost'}" data-p2-action="buy-perk" data-p2-perk="${esc(perk.id)}" ${check.ok ? '' : 'disabled'}>
                  ${maxed ? '已满级' : `升级（${check.cost} 点）`}
                </button>
              </footer>
            </article>`;
        }).join('')}
      </div>

      ${legacy.eraHistory.length > 0 ? `
        <div class="p2-section-bar">
          <div class="p2-section-title">历代村志碑录</div>
          <div class="p2-section-stat tabular">已载 ${legacy.eraHistory.length} 世</div>
        </div>
        <div class="p2-history-list">
          ${legacy.eraHistory.slice(0, 8).map((h) => `
            <div class="p2-history-row tabular">
              <strong>第 ${h.generation} 世</strong>
              <span>止于 ${h.endYear}年·${esc(h.endTerm || '')}</span>
              <span>产粮 ${h.totalGrain} 斤 · ${h.population} 人 · 红旗 ${h.redFlags}</span>
              <em class="p2-history-pts">+${h.pointsEarned} 点${h.victory ? ' · 胜利' : ''}</em>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${renderVillageChronicleBadgesSection(state)}

      ${renderEra2RoadmapSection(state)}
    </div>`;
}

/** 青禾村经营年鉴 & S2 改革先声勋章精简展板（紧邻时代传承页 S2 预告卡） */
export function renderVillageChronicleBadgesSection(state) {
  const hl = getVillageChronicleHighlights(state);
  const badges = hl.era2Badges;
  const topHint = hl.topVillager && hl.maxVillagerStars >= 2
    ? ` · 骨干标兵：${hl.topVillager.name}（${hl.maxVillagerStars}★）`
    : '';

  return `
    <div class="p2-section-bar p2-era2-bar p2-chronicle-badges-bar">
      <div class="p2-section-title">青禾村经营年鉴 &amp; S2 改革先声勋章</div>
      <div class="p2-section-stat tabular">已点亮 <strong>${badges.unlockedCount}</strong> / ${badges.total} 枚</div>
    </div>
    <section class="p2-era2-card p2-chronicle-badges-card" aria-label="青禾村经营年鉴与 S2 改革先声勋章">
      <header class="p2-era2-head">
        <div class="p2-era2-seal" aria-hidden="true">
          <strong>年鉴</strong>
          <span>${hl.year}年</span>
        </div>
        <div class="p2-era2-head-body">
          <div class="p2-era2-title-row">
            <h4>青禾村年度经营年鉴 · 改革先声</h4>
            <span class="p2-era2-tier tabular">勋章 ${badges.unlockedCount}/${badges.total} · ${badges.completionPct}%</span>
          </div>
          <p class="p2-era2-tagline">第 ${hl.generation} 世 · 耕耘第 ${hl.yearsElapsed} 载 · 在队 ${hl.population} 人${esc(topHint)}</p>
          <div class="p2-progress p2-era2-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${badges.completionPct}">
            <div class="p2-progress-fill" style="width:${badges.completionPct}%"></div>
          </div>
        </div>
      </header>

      <div class="p2-era2-subhead">
        <span>本局经营年鉴速览</span>
        <span class="tabular">集市成交 ${hl.marketTradesCount} 笔 · 流动红旗 ${hl.redFlags} 面</span>
      </div>
      <div class="p2-breakdown-grid p2-chronicle-kpis">
        ${hl.items.map((row) => `
          <div class="p2-breakdown-row ${row.active ? 'has-pts' : ''}" data-highlight-id="${esc(row.id)}">
            <span class="p2-bd-label">${esc(row.label)}</span>
            <strong class="p2-bd-pts tabular">${esc(row.display)}</strong>
          </div>
        `).join('')}
      </div>

      <div class="p2-era2-subhead">
        <span>S2 改革先声勋章</span>
        <span class="tabular">点亮进度 ${badges.unlockedCount}/${badges.total}</span>
      </div>
      <div class="p2-era2-crops p2-era2-badges-grid">
        ${badges.badges.map((b) => `
          <article class="p2-era2-crop p2-era2-badge ${b.unlocked ? 'live unlocked' : 'planned locked'}" data-badge-id="${esc(b.id)}" data-badge-state="${b.unlocked ? 'unlocked' : 'locked'}">
            <div class="p2-era2-crop-top">
              ${icon(b.unlocked ? 'check-seal' : 'circle-open', { size: 12 })}
              ${icon(b.icon, { size: 13 })}
              <strong>${esc(b.title)}</strong>
              <span class="p2-era2-pill ${b.unlocked ? 'live' : 'planned'}">${b.unlocked ? '已点亮' : '未达成'}</span>
            </div>
            <div class="p2-era2-crop-meta tabular">${esc(b.eraTag)} · ${esc(b.summary)}（${b.progress}/${b.target}）</div>
            <p>${b.unlocked ? `${esc(b.flavor)}（达成：${esc(b.conditionText)}）` : `达成条件：${esc(b.conditionText)}`}</p>
          </article>
        `).join('')}
      </div>
    </section>`;
}

/** 第二时代前瞻 · 1979–1992 联产承包与自由市集路线卡片（零阻断弹窗，内嵌于时代传承页底部） */
export function renderEra2RoadmapSection(state) {
  const s2 = getEra2PreviewSummary(state);
  const { meta, pillars, crops, bridgeTechs, carryover, market, spotlightMarket } = s2;
  const assets = carryover.carryoverAssets;

  return `
    <div class="p2-section-bar p2-era2-bar">
      <div class="p2-section-title">第二时代前瞻 · ${esc(meta.years)} ${esc(meta.title)}</div>
      <div class="p2-section-stat tabular">就绪度 <strong>${carryover.readinessPct}%</strong> · ${esc(carryover.tier)}</div>
    </div>
    <section class="p2-era2-card" aria-label="第二时代前瞻路线图">
      <header class="p2-era2-head">
        <div class="p2-era2-seal" aria-hidden="true">
          <strong>${esc(meta.code)}</strong>
          <span>${esc(meta.years)}</span>
        </div>
        <div class="p2-era2-head-body">
          <div class="p2-era2-title-row">
            <h4>${esc(meta.title)}</h4>
            <span class="p2-era2-tier tabular">${esc(carryover.tier)} ${carryover.metCount}/${carryover.totalChecks}</span>
          </div>
          <p class="p2-era2-tagline">「${esc(meta.tagline)}」 · 二世接棒：${esc(meta.protagonist.name)}（${esc(meta.protagonist.relation)}）</p>
          <div class="p2-progress p2-era2-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${carryover.readinessPct}">
            <div class="p2-progress-fill" style="width:${carryover.readinessPct}%"></div>
          </div>
        </div>
      </header>

      <div class="p2-era2-pillars">
        ${pillars.map((p) => `
          <article class="p2-era2-pillar">
            <div class="p2-era2-pillar-head">
              ${icon(p.icon, { size: 13 })}
              <strong>${esc(p.title)}</strong>
              <span class="p2-era2-tag">${esc(p.shortTag)}</span>
            </div>
            <p>${esc(p.summary)}</p>
          </article>
        `).join('')}
      </div>

      <div class="p2-era2-subhead">
        <span>新经济作物与过渡农技</span>
        <span class="tabular">过渡农技已研 ${bridgeTechs.filter((t) => t.unlocked).length}/${bridgeTechs.length}</span>
      </div>
      <div class="p2-era2-crops">
        ${crops.map((c) => {
          const statusCls = c.unlockedNow ? 'live' : c.status === 'playable_bridge' ? 'bridge' : 'planned';
          const statusTxt = c.unlockedNow ? '本周目可种' : c.status === 'playable_bridge' ? '农技站可研' : 'S2 解锁';
          return `
            <div class="p2-era2-crop ${statusCls}">
              <div class="p2-era2-crop-top">
                <strong>${esc(c.name)}</strong>
                <span class="p2-era2-pill ${statusCls}">${statusTxt}</span>
              </div>
              <div class="p2-era2-crop-meta tabular">基准价 ¥${c.basePriceYuanPerJin.toFixed(2)}/斤 · 旺季 ${c.peakMultiplier.toFixed(2)}x</div>
              <p>${esc(c.highlight)}</p>
            </div>`;
        }).join('')}
      </div>

      <div class="p2-era2-market">
        <div class="p2-era2-market-head">
          <span>镇上自由市集行情预演（${esc(market.termName)} · ${market.isMarketDay ? '逢集大市' : '平日小市'}）</span>
          <span class="p2-era2-mood">${esc(market.marketMood)}</span>
        </div>
        <div class="p2-era2-quotes">
          ${spotlightMarket.map((g) => `
            <div class="p2-era2-quote trend-${esc(g.trend)} tabular">
              <span class="q-name">${esc(g.name)}</span>
              <strong class="q-price">¥${g.marketPrice.toFixed(2)}/${esc(g.unit)}</strong>
              <span class="q-spread">计划价 ¥${g.planPrice.toFixed(2)} · 溢价 +${g.spreadPct}%</span>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="p2-era2-subhead">
        <span>跨时代传承继承率与起步资产预估</span>
        <span class="tabular">熟田 ${assets.contractPlotCount} 块 · 农技先机 ${assets.techJumpstartCount} 项</span>
      </div>
      <div class="p2-era2-assets tabular">
        <span>启动现金 <strong>¥${assets.startingCashYuan}</strong></span>
        <span>家庭底粮 <strong>${assets.retainedGrain} 斤</strong></span>
        <span>平价农资票 <strong>${assets.fertilizerCoupons} 张</strong></span>
        <span>信用社授信 <strong>¥${assets.creditLimitYuan}</strong></span>
      </div>
      <div class="p2-era2-rates">
        ${carryover.rates.map((r) => `
          <div class="p2-era2-rate-row">
            <span class="p2-era2-rate-pct tabular">${r.ratePct}%</span>
            <strong>${esc(r.label)}</strong>
            <span>${esc(r.ruleText)}</span>
          </div>
        `).join('')}
      </div>
      <div class="p2-era2-checks">
        ${carryover.checks.map((ck) => `
          <div class="p2-era2-check ${ck.met ? 'met' : ''}">
            ${icon(ck.met ? 'check-seal' : 'circle-open', { size: 12 })}
            <span class="ck-label">${esc(ck.label)}</span>
            <span class="ck-detail tabular">${esc(ck.detail)}</span>
          </div>
        `).join('')}
      </div>
    </section>`;
}

/**
 * 渲染 P2 综合抽屉 HTML（3 个标签页：「节气农谚」「社员故事」「时代传承」）
 * 全部交互控件均带 `data-p2-action`，便于 coordinator 在 app.js 统一委托接线。
 */
export function renderP2DrawerHtml(state, { activeTab = 'almanac', mobile = false, enterAnim = false } = {}) {
  if (!state || typeof state !== 'object') return '';
  const tab = P2_TABS.some((t) => t.id === activeTab) ? activeTab : 'almanac';
  const badge = getP2BadgeCount(state);
  const tabBadges = {
    almanac: badge.almanac,
    stories: badge.stories,
    legacy: badge.legacy
  };
  const bodyHtml = tab === 'stories'
    ? renderStoriesTab(state)
    : tab === 'legacy'
      ? renderLegacyTab(state)
      : renderAlmanacTab(state);

  return `
    <section class="hud-drawer drawer-p2 ${mobile ? 'is-mobile' : ''} ${enterAnim ? 'enter-anim' : ''}" aria-label="风物图鉴与时代传承">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${icon('tab-chronicle', { size: 17 })}</span>
            <span class="drawer-title">青禾风物志 · 时代传承</span>
            ${badge.total > 0 ? `<span class="drawer-pill p2-pill-hot tabular">${badge.total} 待办</span>` : ''}
          </div>
          <button class="insp-close" data-action="close-drawer" data-p2-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${icon('close', { size: 15 })}</button>
        </div>
        <nav class="p2-tabbar" role="tablist" aria-label="风物与传承分页">
          ${P2_TABS.map((t) => {
            const count = tabBadges[t.id] || 0;
            const active = t.id === tab;
            return `
              <button class="p2-tab-btn ${active ? 'active' : ''}" role="tab" aria-selected="${active ? 'true' : 'false'}" data-p2-action="switch-tab" data-p2-tab="${t.id}">
                ${icon(t.icon, { size: 14 })}
                <span>${t.label}</span>
                ${count > 0 ? `<em class="p2-tab-badge tabular">${count}</em>` : ''}
              </button>`;
          }).join('')}
        </nav>
      </header>
      <div class="sheet-body drawer-body p2-body">
        ${bodyHtml}
      </div>
    </section>`;
}
