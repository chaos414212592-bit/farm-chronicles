// 青禾自由集市 UI 渲染视图（江淮手绘账本风 · 节气行市看板与应急农资调剂）
// 全部交互按钮统一挂载 `data-market-action="..."`，便于后续无缝接入主抽屉事件委托。
// 同时导出抽屉视图公共模板辅助函数，供 ordersView / p1Views / p2Views 复用以消除重复 HTML 模板。

import { icon } from './icons.js';
import {
  MARKET_ITEM_IDS,
  MARKET_SUPPLY_IDS,
  getMarketSnapshot,
  sellMarketItem,
  buyMarketSupply
} from '../engine/market.js';

export const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const REWARD_SPECS = {
  grain: ['grain', 'grain', '余粮'],
  workpoints: ['wp', 'workpoints', '工分'],
  manure: ['manure', 'manure', '农家肥'],
  reputation: ['rep', 'red-flag', '声望'],
  morale: ['morale', 'morale', '士气']
};

export function renderRewardPills(reward, pillCls, keys) {
  if (!reward || typeof reward !== 'object') return '';
  let out = '';
  for (const k of keys) {
    if (!reward[k]) continue;
    const [mod, ico, label] = REWARD_SPECS[k];
    out += `<span class="${pillCls} ${mod} tabular">${icon(ico, { size: 11 })}${label} +${reward[k]}</span>`;
  }
  return out;
}

export const renderProgressBar = (cls, fillCls, pct, extra = '') =>
  `<div class="${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="${fillCls}" style="width:${pct}%"></div>${extra}</div>`;

export const renderHudDrawerButton = (id, cls, drawer, title, iconName, mobile, labelCls, label, badgeHtml = '', extraAttrs = '') =>
  `<button id="${id}" class="${cls}" data-action="drawer" data-drawer="${drawer}"${extraAttrs} title="${title}" aria-label="${title}">${icon(iconName, { size: 15 })}${mobile ? '' : `<span class="${labelCls}">${label}</span>`}${badgeHtml}</button>`;

export const renderDrawerShell = (cls, ariaLabel, iconName, title, bodyCls, bodyHtml, pillHtml = '', navHtml = '', closeAttrs = '') =>
  `<section class="hud-drawer ${cls}" aria-label="${ariaLabel}"><header class="sheet-head drawer-sheet-head"><div class="sheet-handle" aria-hidden="true"></div><div class="drawer-head"><div class="drawer-title-wrap"><span class="drawer-title-ico">${icon(iconName, { size: 17 })}</span><span class="drawer-title">${title}</span>${pillHtml}</div><button class="insp-close" data-action="close-drawer"${closeAttrs} title="关闭抽屉" aria-label="关闭抽屉">${icon('close', { size: 15 })}</button></div>${navHtml}</header><div class="sheet-body drawer-body ${bodyCls}">${bodyHtml}</div></section>`;

export const renderTabNav = (navCls, ariaLabel, tabs, activeId, btnCls, actionAttr, tabAttr, badgeMap) =>
  `<nav class="${navCls}" role="tablist" aria-label="${ariaLabel}">${tabs.map((t) => {
    const active = t.id === activeId;
    const count = badgeMap ? badgeMap[t.id] || 0 : 0;
    return `<button class="${btnCls}${active ? ' active' : ''}" role="tab" aria-selected="${active ? 'true' : 'false'}" ${actionAttr} ${tabAttr}="${t.id}">${icon(t.icon, { size: 14 })}<span>${esc(t.label)}</span>${count > 0 ? `<em class="p2-tab-badge tabular">${count}</em>` : ''}</button>`;
  }).join('')}</nav>`;

const FX = 'display:flex;';
const FC = `${FX}flex-direction:column;`;
const FA = `${FX}align-items:center;`;
const FB = `${FA}justify-content:space-between;`;
const CARD_S = `border-radius:10px;padding:10px;${FC}gap:6px;`;
const PILL_S = 'font-size:11px;padding:2px 7px;border-radius:999px;';
const S_MUTED_10 = 'font-size:10.5px;color:#6e5c48;';
const S_MUTED_11 = 'font-size:11px;color:#6e5c48;';
const S_TITLE = 'font-size:13px;color:#231b12;';
const S_NOWRAP = 'white-space:nowrap;';
const TREND_STYLE = {
  up: 'background:#c43b2b1f;color:#9e271b;border:1px solid #c43b2b44;',
  down: 'background:#1f617a1a;color:#174b5f;border:1px solid #1f617a38;',
  flat: 'background:#c88c2220;color:#7a4f0a;border:1px solid #c88c2240;'
};

const secHead = (title, meta, mt = '') =>
  `<div class="market-section-head" style="${FB}font-size:12px;color:#4a3b2c;${mt}"><strong>${title}</strong><span class="tabular" style="${S_MUTED_11}">${meta}</span></div>`;

/**
 * 自由集市面板缓存签名（用于主抽屉 panelKey 脏检查）
 */
export function getMarketPanelKey(state, opts = {}) {
  if (!state || typeof state !== 'object') return 'panel|market|none';
  const snap = getMarketSnapshot(state);
  const m = state.market || {};
  return [
    'panel|market',
    Boolean(opts && opts.mobile),
    snap.year,
    snap.termIndex,
    snap.grain,
    snap.grainSafetyReserve,
    snap.workpoints,
    snap.manure,
    snap.stallCount,
    snap.hasContractTech ? 1 : 0,
    snap.items.map((it) => `${it.id}:${it.owned}`).join(','),
    MARKET_ITEM_IDS.map((id) => (m.soldThisTerm && m.soldThisTerm[id]) || 0).join(','),
    MARKET_SUPPLY_IDS.map((id) => (m.boughtThisTerm && m.boughtThisTerm[id]) || 0).join(','),
    snap.totals.trades
  ].join('|');
}

function renderItemCard(item) {
  const capRatio = item.termCap > 0 ? Math.min(100, Math.round((item.soldThisTerm / item.termCap) * 100)) : 0;
  const dis = !item.canSell;
  const u = esc(item.unit);
  const id = esc(item.id);
  const trend = esc(item.trend);
  const sellTitle = dis ? item.blockReason : `按 ${item.effectiveUnitWp.toFixed(2)} 工分/${item.unit} 卖出 ${item.batchQty}${item.unit}${item.name}`;

  return `<article class="market-item-card trend-${trend}${dis ? ' is-disabled' : ''}" data-market-item-card="${id}" style="background:#fbf6ec;border:1px solid #8a724f4d;${CARD_S}"><header class="market-item-head" style="${FB}gap:6px;"><div class="market-item-title" style="${FA}gap:5px;min-width:0;"><span class="market-item-ico" style="color:#6e4b22;flex-shrink:0;">${icon(item.icon, { size: 15 })}</span><strong style="${S_TITLE}${S_NOWRAP}">${esc(item.name)}</strong><span class="market-item-cat" style="font-size:10px;color:#6e5c48;background:#e8dcc5;border-radius:4px;padding:1px 5px;${S_NOWRAP}">${esc(item.category)}</span></div><span class="market-trend-badge trend-${trend} tabular" style="font-size:10.5px;font-weight:700;border-radius:4px;padding:1px 6px;${S_NOWRAP}${TREND_STYLE[item.trend] || TREND_STYLE.flat}">${esc(item.trendLabel)} ${item.multiplier.toFixed(2)}×</span></header><div class="market-item-price-row tabular" style="${FX}align-items:baseline;justify-content:space-between;gap:6px;"><span class="market-unit-price" style="font-size:14px;font-weight:700;color:#8a5708;">${icon('workpoints', { size: 12 })} ${item.effectiveUnitWp.toFixed(2)} 分/${u}</span><span class="market-stock-text" style="font-size:11.5px;color:#4a3b2c;">库存 <strong>${item.owned}</strong>${u}${item.respectsGrainSafetyReserve ? ` · 安全可售 <strong>${item.sellableQty}</strong>${u}` : ''}</span></div><div class="market-cap-row" style="${FC}gap:3px;"><div class="market-cap-meta tabular" style="${FX}justify-content:space-between;${S_MUTED_10}"><span>本节气防通胀收购额</span><span>${item.soldThisTerm} / ${item.termCap}${u}（剩 ${item.remainingCap}）</span></div><div class="market-cap-bar" style="height:5px;border-radius:3px;background:#e5d8c0;overflow:hidden;"><div class="market-cap-fill" style="height:100%;width:${capRatio}%;background:${capRatio >= 100 ? '#b53126' : '#2f6a37'};"></div></div></div>${dis && item.blockReason ? `<div class="market-item-reason" style="font-size:11px;color:#9e271b;">${esc(item.blockReason)}</div>` : ''}<footer class="market-item-actions" style="${FX}gap:6px;margin-top:auto;padding-top:2px;"><button class="btn-primary btn-sm market-sell-btn" data-market-action="sell" data-market-item="${id}" data-market-qty="${item.batchQty}" ${dis ? 'disabled' : ''} title="${esc(sellTitle)}" style="flex:1;">卖出 ${item.batchQty}${u}（+${item.batchPayoutWp}分）</button>${item.canSell && item.sellableQty > item.batchQty ? `<button class="btn-ghost btn-sm market-sell-max-btn" data-market-action="sell-max" data-market-item="${id}" title="按本节气上限与口粮安全线一键全售（${item.sellableQty}${u}）">全售(${item.sellableQty})</button>` : ''}</footer></article>`;
}

function renderSupplyCard(sup) {
  const dis = !sup.canBuy;
  const id = esc(sup.id);
  const title = dis ? sup.blockReason : `消耗 ${sup.costWorkpoints} 工分购入 ${sup.grantLabel}`;
  return `<article class="market-supply-card${dis ? ' is-disabled' : ''}" data-market-supply-card="${id}" style="background:#f8f1e2;border:1px dashed #8a724f66;${CARD_S}"><header class="market-supply-head" style="${FB}gap:6px;"><div style="${FA}gap:5px;"><span style="color:#2f6a37;">${icon(sup.icon, { size: 15 })}</span><strong style="${S_TITLE}">${esc(sup.name)}</strong></div><span class="market-supply-cap tabular" style="${S_MUTED_10}">本节气剩 ${sup.remainingCap}/${sup.termCap} 次</span></header><p style="margin:0;font-size:11.5px;color:#5a4936;line-height:1.45;">${esc(sup.desc)}</p><footer style="${FB}gap:8px;margin-top:auto;"><span class="market-supply-grant tabular" style="font-size:12px;font-weight:700;color:#225129;">${esc(sup.grantLabel)}</span><button class="btn-primary btn-sm market-buy-btn" data-market-action="buy" data-market-supply="${id}" ${dis ? 'disabled' : ''} title="${esc(title)}">${icon('workpoints', { size: 12 })} ${sup.costWorkpoints} 分购入</button></footer>${dis && sup.blockReason ? `<div class="market-supply-reason" style="font-size:10.5px;color:#9e271b;">${esc(sup.blockReason)}</div>` : ''}</article>`;
}

/**
 * 渲染江淮手绘风「青禾自由集市」行情看板 HTML（可直接嵌入抽屉或独立卡片）
 */
export function renderMarketPanelHtml(state, opts = {}) {
  if (!state || typeof state !== 'object') return '';
  const mobile = Boolean(opts && opts.mobile);
  const snap = getMarketSnapshot(state);
  const danger = snap.safeSellableGrain <= 0;
  const gStyle = `display:grid;grid-template-columns:${mobile ? '1fr' : 'repeat(2,minmax(0,1fr))'};gap:8px;`;

  return `<section class="market-panel${mobile ? ' is-mobile' : ''}" aria-label="青禾自由集市行情看板" style="${FC}gap:10px;"><header class="market-banner" style="background:linear-gradient(135deg,#f8efe0 0%,#f0e1c4 100%);border:1px solid #8a724f55;border-radius:10px;padding:11px 12px;${FC}gap:6px;"><div class="market-banner-top" style="${FB}gap:8px;flex-wrap:wrap;"><div style="${FA}gap:6px;"><span style="color:#b53126;">${icon('abacus', { size: 16 })}</span><strong style="font-size:14px;color:#231b12;">青禾自由集市 · ${esc(snap.year)}年 ${esc(snap.termName)}（${esc(snap.season)}）</strong></div><div class="market-bonus-pills tabular" style="${FA}gap:5px;flex-wrap:wrap;"><span class="market-stall-pill" style="${PILL_S}background:${snap.stallCount > 0 ? '#2f6a371f' : '#8a724f1f'};color:${snap.stallCount > 0 ? '#225129' : '#6e5c48'};">集市摊位 ×${snap.stallCount}${snap.stallBonusPct > 0 ? ` · 溢价 +${snap.stallBonusPct}%` : '（每座+8%，上限+24%）'}</span>${snap.hasContractTech ? `<span class="market-tech-pill" style="${PILL_S}background:#c43b2b1f;color:#9e271b;">${icon('red-handprint', { size: 11 })} 联产承包 +${snap.techBonusPct}%</span>` : ''}</div></div><div class="market-bulletin" style="font-size:12px;color:#3d2f20;line-height:1.5;${FX}align-items:flex-start;gap:5px;"><span style="color:#b53126;flex-shrink:0;margin-top:1px;">${icon('dispatch-bell', { size: 13 })}</span><span>${esc(snap.headline)}</span></div><div class="market-season-tip" style="${S_MUTED_11}">${esc(snap.seasonTip)}</div></header><div class="market-safety-bar ${danger ? 'is-danger' : 'is-safe'} tabular" role="status" style="${FB}gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;border:1px solid ${danger ? '#c43b2b66' : '#2f6a3744'};background:${danger ? '#c43b2b14' : '#2f6a3712'};color:${danger ? '#8e1f14' : '#225129'};font-size:11.5px;"><span style="${FA}gap:5px;">${icon('check-seal', { size: 13 })}<strong>最低口粮安全线保护：${snap.grainSafetyReserve} 斤</strong>（绝不允许卖到低于安全线）</span><span>当前余粮 <strong>${snap.grain}</strong> 斤 · ${danger ? '已触及安全线，余粮禁售' : `安全可售 <strong>${snap.safeSellableGrain}</strong> 斤`}</span></div>${secHead('当季集市收购行市（0.80×–1.35× 节气波动）', `当前工分 ${snap.workpoints} 分 · 累计成交 ${snap.totals.trades} 笔`)}<div class="market-items-grid" style="${gStyle}">${snap.items.map(renderItemCard).join('')}</div>${secHead('应急农资调剂（工分急购）', `农家肥 ${snap.manure} 份 · 每节气限购 3 次`, 'margin-top:2px;')}<div class="market-supplies-grid" style="${gStyle}">${snap.supplies.map(renderSupplyCard).join('')}</div>${snap.log.length > 0 ? `<div class="market-log-section" style="border-top:1px dashed #8a724f55;padding-top:8px;"><div style="${S_MUTED_11}margin-bottom:4px;">近期集市成交账本</div><ul class="market-log-list" style="margin:0;padding-left:16px;font-size:11px;color:#4a3b2c;line-height:1.55;">${snap.log.slice(0, 5).map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul></div>` : ''}</section>`;
}

/**
 * 统一事件委托分发器（处理 data-market-action="sell" | "sell-max" | "buy"）
 */
export function handleMarketAction(state, { action, itemId, qty, supplyId } = {}) {
  if (!state || typeof state !== 'object') return { ok: false, msg: '无效的游戏状态' };
  if (action === 'sell') return sellMarketItem(state, itemId, qty != null ? Number(qty) : undefined);
  if (action === 'sell-max') return sellMarketItem(state, itemId, 'max');
  if (action === 'buy') return buyMarketSupply(state, supplyId);
  return { ok: false, msg: `未知的集市操作：${action || ''}` };
}
