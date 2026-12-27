// 公社任务板 UI：顶部 HUD「任务板」按钮（可交付角标）+ 红头文件风格抽屉
import { icon } from './icons.js';
import { getGoodDef } from '../data/processing.js';
import {
  getOrderBoardSummary,
  getDeliverableOrderCount,
  getOrderSlots,
  REPUTATION_TIERS,
  MAX_ORDER_SLOTS
} from '../engine/orders.js';
import {
  esc,
  renderRewardPills,
  renderProgressBar,
  renderHudDrawerButton,
  renderDrawerShell
} from './marketView.js';

const KIND_ICON = {
  grain: 'grain',
  crop: 'wheat',
  good: 'grain',
  manure: 'manure',
  workpoints: 'workpoints',
  field_yield: 'red-flag',
  sown_fields: 'plow',
  fertility: 'soil'
};
const CONSUMES_KINDS = new Set(['grain', 'crop', 'good', 'manure', 'workpoints']);
const ORDER_REWARD_KEYS = ['workpoints', 'grain', 'manure', 'reputation'];

function orderIconFor(order) {
  const k = order.req && order.req.kind;
  if (k === 'crop') {
    const ids = (order.req && order.req.cropIds) || [];
    if (ids.some((id) => id === 'rice' || id === 'hybrid_rice')) return 'rice';
    if (ids.includes('soybean')) return 'crop-soybean';
    return 'wheat';
  }
  if (k === 'good') {
    const def = getGoodDef(order.req.goodId);
    return (def && def.icon) || 'grain';
  }
  return KIND_ICON[k] || 'detail';
}

/** 顶部 HUD 签名片段（用于 app.js topKey 缓存失效） */
export function getOrdersHudKey(state) {
  if (!state || !state.orderBoard) return 'orders:none';
  return `orders:${getDeliverableOrderCount(state)}:${state.orderBoard.orders.length}`;
}

/** 顶部 HUD「任务板」按钮，角标显示可交付单数 */
export function renderOrdersHudButtonHtml({ state, mobile = false } = {}) {
  if (!state || !state.orderBoard) return '';
  const ready = getDeliverableOrderCount(state);
  const total = state.orderBoard.orders.length;
  return renderHudDrawerButton(
    'btn-orders',
    `orders-hud-btn${ready > 0 ? ' has-ready' : ''}`,
    'orders',
    ready > 0 ? `公社任务板：${ready} 张任务单可交付` : `公社任务板（${total} 张在办）`,
    'dispatch-bell',
    mobile,
    'orders-hud-label',
    '任务板',
    ready > 0 ? `<em class="orders-hud-badge tabular">${ready}</em>` : ''
  );
}

/** 抽屉签名（用于 app.js panelKey 缓存失效） */
export function getOrdersPanelKey(state, mobile = false) {
  if (!state || !state.orderBoard) return 'drawer|orders|none';
  const b = state.orderBoard;
  const g = state.goods || {};
  return [
    'drawer|orders',
    mobile,
    Math.round(state.reputation || 0),
    Math.floor(state.grain || 0),
    Math.floor(state.workpoints || 0),
    state.manure,
    `${Math.floor(g.flour || 0)}:${Math.floor(g.oil || 0)}:${Math.floor(g.baskets || 0)}`,
    state.totalTermsElapsed,
    b.lastRerollTerm,
    b.completedCount,
    b.expiredCount,
    getOrderSlots(state),
    (state.tiles || []).map((t) => (t.kind === 'field' ? `${t.cropId || ''}${Math.round(t.fertility || 0)}` : '')).join(''),
    b.orders.map((o) => `${o.id}:${Math.floor(o.progress || 0)}:${o.best || 0}`).join(',')
  ].join('|');
}

function renderOrderCard(entry, canReroll, idx) {
  const { order, progress, remainingTerms, requirementText, template } = entry;
  const urgent = remainingTerms <= 1;
  const isGoodOrder = order.req && order.req.kind === 'good';
  const pct = Math.round(progress.ratio * 100);
  const unit = progress.unit;
  const goodDef = isGoodOrder ? getGoodDef(order.req.goodId) : null;
  const premiumPct = isGoodOrder && template && template.reward && typeof template.reward.premium === 'number'
    ? Math.round((template.reward.premium - 1) * 100)
    : 0;
  const goodBadgeHtml = isGoodOrder
    ? `<div class="order-good-tags" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:-2px 0 1px"><span class="order-good-badge order-reward-pill wp">${icon('milestone', { size: 11 })}${esc((template && template.featuredTag) || '精加工高奖单')}${premiumPct > 0 ? ` · 较统购 +${premiumPct}%` : ''}</span>${goodDef ? `<span class="order-term-chip" style="font-size:10.5px">${esc(goodDef.name)}（${esc(goodDef.unit)}）</span>` : ''}</div>`
    : '';
  return `<article class="order-card${isGoodOrder ? ' order-good' : ''}${progress.deliverable ? ' ready' : ''}${urgent ? ' urgent' : ''}" style="--order-i:${idx}${isGoodOrder && !progress.deliverable && !urgent ? ';border-top-color:var(--harvest-gold, #c88c22)' : ''}">${progress.deliverable ? '<div class="order-ready-stamp" aria-hidden="true">可交付</div>' : ''}<header class="order-card-head"><span class="order-no tabular">第${String(idx + 1).padStart(2, '0')}号</span><span class="order-issuer">${esc(order.issuer)}</span><span class="order-term-chip tabular${urgent ? ' urgent' : ''}" title="到期后扣少量声望，不罚资源">${urgent ? '本节气到期' : `剩 ${remainingTerms} 节气`}</span></header><h3 class="order-title">${esc(order.title)}</h3>${goodBadgeHtml}${template && template.text ? `<p class="order-text">${esc(template.text)}</p>` : ''}<div class="order-req"><span class="order-req-ico">${icon(orderIconFor(order), { size: 14 })}</span><span class="order-req-text">${esc(requirementText)}${CONSUMES_KINDS.has(order.req.kind) ? '' : '<em class="order-req-note">（达标即可，不扣库存）</em>'}</span></div>${renderProgressBar('order-progress', 'order-progress-fill', pct, `<span class="order-progress-label tabular">${progress.current}${unit} / ${progress.amount}${unit}</span>`)}${!progress.deliverable && progress.reason ? `<div class="order-reason">${esc(progress.reason)}</div>` : ''}<footer class="order-foot"><div class="order-rewards">${renderRewardPills(order.reward, 'order-reward-pill', ORDER_REWARD_KEYS)}</div><div class="order-actions"><button class="btn-ghost btn-sm order-reroll-btn" data-action="order-reroll" data-order="${order.id}" ${canReroll ? '' : 'disabled'} title="${canReroll ? '免费换一张新任务单（每节气限 1 次）' : '本节气换单机会已用'}">换单</button><button class="btn-primary btn-sm order-deliver-btn" data-action="order-deliver" data-order="${order.id}" ${progress.deliverable ? '' : 'disabled'} title="${progress.deliverable ? '交付并领取奖励' : esc(progress.reason)}">交付</button></div></footer></article>`;
}

function renderReputationPanel(rep) {
  const nextText = rep.next
    ? `再得 <strong class="tabular">${rep.toNext}</strong> 点声望评为「${rep.next.name}」`
    : '已是全公社学习的榜样';
  return `<section class="orders-rep"><div class="orders-rep-seal tier-${rep.tier.id}" aria-hidden="true">${rep.tier.name.slice(0, 2)}</div><div class="orders-rep-body"><div class="orders-rep-top"><strong class="orders-rep-name">${rep.tier.name}</strong><span class="orders-rep-val tabular">声望 ${rep.reputation}</span></div><div class="orders-rep-track" aria-label="声望档位">${REPUTATION_TIERS.map((t, i) => `<span class="orders-rep-seg${i < rep.tierIndex ? ' done' : i === rep.tierIndex ? ' cur' : ''}">${i === rep.tierIndex ? `<i style="width:${Math.round(rep.ratio * 100)}%"></i>` : ''}<b>${t.name}</b></span>`).join('')}</div><div class="orders-rep-hint">${nextText}</div><div class="orders-rep-perks">${rep.tier.perks.map((p) => `<span class="orders-perk">${esc(p)}</span>`).join('')}</div></div></section>`;
}

/** 红头文件风格「公社任务板」抽屉 */
export function renderOrdersDrawerHtml({ state, enterAnim = false } = {}) {
  if (!state || !state.orderBoard) return '';
  const summary = getOrderBoardSummary(state);
  const lockedSlots = Math.max(0, MAX_ORDER_SLOTS - summary.slots);
  const title = '公社任务板 · 上级交办';
  const hasRepSlot = summary.reputation.tierIndex >= 1;
  const hasMsSlot = (summary.slots - 3 - (hasRepSlot ? 1 : 0)) >= 1;
  const lockedHints = [];
  if (!hasRepSlot) lockedHints.push('评上「先进生产队」可多挂 1 张');
  if (!hasMsSlot) lockedHints.push('完成 2 项跃迁里程碑可多挂 1 张');
  const lockedCard = lockedSlots > 0
    ? `<div class="order-card locked"><span class="order-locked-ico">${icon('lock', { size: 16 })}</span><span class="order-locked-text">${lockedHints.join('；')}</span></div>`.repeat(lockedSlots)
    : '';

  return renderDrawerShell(
    `drawer-orders${enterAnim ? ' enter-anim' : ''}`,
    title,
    'dispatch-bell',
    title,
    'orders-body',
    `<div class="orders-masthead"><div class="orders-masthead-org">红星人民公社革命委员会</div><div class="orders-masthead-title">任 务 通 知</div><div class="orders-masthead-rule"><span>公社发〔${state.year}〕${String(summary.completedCount + summary.expiredCount + 1).padStart(2, '0')}号</span></div></div>${renderReputationPanel(summary.reputation)}<div class="orders-meta tabular"><span>已完成 ${summary.completedCount} 张</span><span>逾期 ${summary.expiredCount} 张</span><span class="${summary.canReroll ? '' : 'used'}">${summary.canReroll ? '本节气可免费换单 1 次' : '本节气换单已用'}</span></div><div class="orders-grid">${summary.orders.map((e, i) => renderOrderCard(e, summary.canReroll, i)).join('')}${lockedCard}</div>${summary.log.length ? `<div class="chron-divider"><span>任务记录</span></div><ul class="orders-log">${summary.log.slice(0, 6).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}<p class="orders-foot-note">逾期未完成只扣少量声望，不罚口粮与工分；每节气交替时公社会补派新任务。</p>`,
    `<span class="drawer-pill tabular">${summary.orders.length}/${summary.slots}</span>`
  );
}
