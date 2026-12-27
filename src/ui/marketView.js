// 青禾自由集市 UI 渲染视图（江淮手绘账本风 · 节气行市看板与应急农资调剂）
// 全部交互按钮统一挂载 `data-market-action="..."`，便于后续无缝接入主抽屉事件委托。

import { icon } from './icons.js';
import {
  MARKET_ITEM_IDS,
  MARKET_SUPPLY_IDS,
  getMarketSnapshot,
  sellMarketItem,
  buyMarketSupply
} from '../engine/market.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function trendBadgeStyle(trend) {
  if (trend === 'up') {
    return 'background:#c43b2b1f;color:#9e271b;border:1px solid #c43b2b44;';
  }
  if (trend === 'down') {
    return 'background:#1f617a1a;color:#174b5f;border:1px solid #1f617a38;';
  }
  return 'background:#c88c2220;color:#7a4f0a;border:1px solid #c88c2240;';
}

/**
 * 自由集市面板缓存签名（用于主抽屉 panelKey 脏检查）
 */
export function getMarketPanelKey(state, opts = {}) {
  if (!state || typeof state !== 'object') return 'panel|market|none';
  const mobile = Boolean(opts && opts.mobile);
  const snap = getMarketSnapshot(state);
  const m = state.market || {};
  const soldSig = MARKET_ITEM_IDS.map((id) => (m.soldThisTerm && m.soldThisTerm[id]) || 0).join(',');
  const boughtSig = MARKET_SUPPLY_IDS.map((id) => (m.boughtThisTerm && m.boughtThisTerm[id]) || 0).join(',');
  const stockSig = snap.items.map((it) => `${it.id}:${it.owned}`).join(',');

  return [
    'panel|market',
    mobile,
    snap.year,
    snap.termIndex,
    snap.grain,
    snap.grainSafetyReserve,
    snap.workpoints,
    snap.manure,
    snap.stallCount,
    snap.hasContractTech ? 1 : 0,
    stockSig,
    soldSig,
    boughtSig,
    snap.totals.trades
  ].join('|');
}

function renderItemCard(item) {
  const capRatio = item.termCap > 0
    ? Math.min(100, Math.round((item.soldThisTerm / item.termCap) * 100))
    : 0;
  const sellOneDisabled = !item.canSell;
  const showMaxBtn = item.canSell && item.sellableQty > item.batchQty;
  const sellTitle = sellOneDisabled
    ? item.blockReason
    : `按 ${item.effectiveUnitWp.toFixed(2)} 工分/${item.unit} 卖出 ${item.batchQty}${item.unit}${item.name}`;

  return `
    <article class="market-item-card trend-${esc(item.trend)} ${sellOneDisabled ? 'is-disabled' : ''}" data-market-item-card="${esc(item.id)}" style="background:#fbf6ec;border:1px solid #8a724f4d;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px;">
      <header class="market-item-head" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
        <div class="market-item-title" style="display:flex;align-items:center;gap:5px;min-width:0;">
          <span class="market-item-ico" style="color:#6e4b22;flex-shrink:0;">${icon(item.icon, { size: 15 })}</span>
          <strong style="font-size:13px;color:#231b12;white-space:nowrap;">${esc(item.name)}</strong>
          <span class="market-item-cat" style="font-size:10px;color:#6e5c48;background:#e8dcc5;border-radius:4px;padding:1px 5px;white-space:nowrap;">${esc(item.category)}</span>
        </div>
        <span class="market-trend-badge trend-${esc(item.trend)} tabular" style="font-size:10.5px;font-weight:700;border-radius:4px;padding:1px 6px;white-space:nowrap;${trendBadgeStyle(item.trend)}">${esc(item.trendLabel)} ${item.multiplier.toFixed(2)}×</span>
      </header>
      <div class="market-item-price-row tabular" style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;">
        <span class="market-unit-price" style="font-size:14px;font-weight:700;color:#8a5708;">
          ${icon('workpoints', { size: 12 })} ${item.effectiveUnitWp.toFixed(2)} 分/${esc(item.unit)}
        </span>
        <span class="market-stock-text" style="font-size:11.5px;color:#4a3b2c;">
          库存 <strong>${item.owned}</strong>${esc(item.unit)}${item.respectsGrainSafetyReserve ? ` · 安全可售 <strong>${item.sellableQty}</strong>${esc(item.unit)}` : ''}
        </span>
      </div>
      <div class="market-cap-row" style="display:flex;flex-direction:column;gap:3px;">
        <div class="market-cap-meta tabular" style="display:flex;justify-content:space-between;font-size:10.5px;color:#6e5c48;">
          <span>本节气防通胀收购额</span>
          <span>${item.soldThisTerm} / ${item.termCap}${esc(item.unit)}（剩 ${item.remainingCap}）</span>
        </div>
        <div class="market-cap-bar" style="height:5px;border-radius:3px;background:#e5d8c0;overflow:hidden;">
          <div class="market-cap-fill" style="height:100%;width:${capRatio}%;background:${capRatio >= 100 ? '#b53126' : '#2f6a37'};"></div>
        </div>
      </div>
      ${sellOneDisabled && item.blockReason ? `<div class="market-item-reason" style="font-size:11px;color:#9e271b;">${esc(item.blockReason)}</div>` : ''}
      <footer class="market-item-actions" style="display:flex;gap:6px;margin-top:auto;padding-top:2px;">
        <button class="btn-primary btn-sm market-sell-btn" data-market-action="sell" data-market-item="${esc(item.id)}" data-market-qty="${item.batchQty}" ${sellOneDisabled ? 'disabled' : ''} title="${esc(sellTitle)}" style="flex:1;">
          卖出 ${item.batchQty}${esc(item.unit)}（+${item.batchPayoutWp}分）
        </button>
        ${showMaxBtn ? `
          <button class="btn-ghost btn-sm market-sell-max-btn" data-market-action="sell-max" data-market-item="${esc(item.id)}" title="按本节气上限与口粮安全线一键全售（${item.sellableQty}${esc(item.unit)}）">
            全售(${item.sellableQty})
          </button>` : ''}
      </footer>
    </article>`;
}

function renderSupplyCard(sup) {
  const disabled = !sup.canBuy;
  const title = disabled ? sup.blockReason : `消耗 ${sup.costWorkpoints} 工分购入 ${sup.grantLabel}`;
  return `
    <article class="market-supply-card ${disabled ? 'is-disabled' : ''}" data-market-supply-card="${esc(sup.id)}" style="background:#f8f1e2;border:1px dashed #8a724f66;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px;">
      <header class="market-supply-head" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
        <div style="display:flex;align-items:center;gap:5px;">
          <span style="color:#2f6a37;">${icon(sup.icon, { size: 15 })}</span>
          <strong style="font-size:13px;color:#231b12;">${esc(sup.name)}</strong>
        </div>
        <span class="market-supply-cap tabular" style="font-size:10.5px;color:#6e5c48;">本节气剩 ${sup.remainingCap}/${sup.termCap} 次</span>
      </header>
      <p style="margin:0;font-size:11.5px;color:#5a4936;line-height:1.45;">${esc(sup.desc)}</p>
      <footer style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;">
        <span class="market-supply-grant tabular" style="font-size:12px;font-weight:700;color:#225129;">${esc(sup.grantLabel)}</span>
        <button class="btn-primary btn-sm market-buy-btn" data-market-action="buy" data-market-supply="${esc(sup.id)}" ${disabled ? 'disabled' : ''} title="${esc(title)}">
          ${icon('workpoints', { size: 12 })} ${sup.costWorkpoints} 分购入
        </button>
      </footer>
      ${disabled && sup.blockReason ? `<div class="market-supply-reason" style="font-size:10.5px;color:#9e271b;">${esc(sup.blockReason)}</div>` : ''}
    </article>`;
}

/**
 * 渲染江淮手绘风「青禾自由集市」行情看板 HTML（可直接嵌入抽屉或独立卡片）
 */
export function renderMarketPanelHtml(state, opts = {}) {
  if (!state || typeof state !== 'object') return '';
  const mobile = Boolean(opts && opts.mobile);
  const snap = getMarketSnapshot(state);
  const safetyDanger = snap.safeSellableGrain <= 0;

  return `
    <section class="market-panel ${mobile ? 'is-mobile' : ''}" aria-label="青禾自由集市行情看板" style="display:flex;flex-direction:column;gap:10px;">
      <header class="market-banner" style="background:linear-gradient(135deg,#f8efe0 0%,#f0e1c4 100%);border:1px solid #8a724f55;border-radius:10px;padding:11px 12px;display:flex;flex-direction:column;gap:6px;">
        <div class="market-banner-top" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="color:#b53126;">${icon('abacus', { size: 16 })}</span>
            <strong style="font-size:14px;color:#231b12;">青禾自由集市 · ${esc(snap.year)}年 ${esc(snap.termName)}（${esc(snap.season)}）</strong>
          </div>
          <div class="market-bonus-pills tabular" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span class="market-stall-pill" style="font-size:11px;padding:2px 7px;border-radius:999px;background:${snap.stallCount > 0 ? '#2f6a371f' : '#8a724f1f'};color:${snap.stallCount > 0 ? '#225129' : '#6e5c48'};">
              集市摊位 ×${snap.stallCount}${snap.stallBonusPct > 0 ? ` · 溢价 +${snap.stallBonusPct}%` : '（每座+8%，上限+24%）'}
            </span>
            ${snap.hasContractTech ? `
              <span class="market-tech-pill" style="font-size:11px;padding:2px 7px;border-radius:999px;background:#c43b2b1f;color:#9e271b;">
                ${icon('red-handprint', { size: 11 })} 联产承包 +${snap.techBonusPct}%
              </span>` : ''}
          </div>
        </div>
        <div class="market-bulletin" style="font-size:12px;color:#3d2f20;line-height:1.5;display:flex;align-items:flex-start;gap:5px;">
          <span style="color:#b53126;flex-shrink:0;margin-top:1px;">${icon('dispatch-bell', { size: 13 })}</span>
          <span>${esc(snap.headline)}</span>
        </div>
        <div class="market-season-tip" style="font-size:11px;color:#6e5c48;">${esc(snap.seasonTip)}</div>
      </header>

      <div class="market-safety-bar ${safetyDanger ? 'is-danger' : 'is-safe'} tabular" role="status" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;border:1px solid ${safetyDanger ? '#c43b2b66' : '#2f6a3744'};background:${safetyDanger ? '#c43b2b14' : '#2f6a3712'};color:${safetyDanger ? '#8e1f14' : '#225129'};font-size:11.5px;">
        <span style="display:flex;align-items:center;gap:5px;">
          ${icon('check-seal', { size: 13 })}
          <strong>最低口粮安全线保护：${snap.grainSafetyReserve} 斤</strong>（绝不允许卖到低于安全线）
        </span>
        <span>
          当前余粮 <strong>${snap.grain}</strong> 斤 · ${safetyDanger ? '已触及安全线，余粮禁售' : `安全可售 <strong>${snap.safeSellableGrain}</strong> 斤`}
        </span>
      </div>

      <div class="market-section-head" style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#4a3b2c;">
        <strong>当季集市收购行市（0.80×–1.35× 节气波动）</strong>
        <span class="tabular" style="font-size:11px;color:#6e5c48;">当前工分 ${snap.workpoints} 分 · 累计成交 ${snap.totals.trades} 笔</span>
      </div>

      <div class="market-items-grid" style="display:grid;grid-template-columns:${mobile ? '1fr' : 'repeat(2,minmax(0,1fr))'};gap:8px;">
        ${snap.items.map((item) => renderItemCard(item)).join('')}
      </div>

      <div class="market-section-head" style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#4a3b2c;margin-top:2px;">
        <strong>应急农资调剂（工分急购）</strong>
        <span class="tabular" style="font-size:11px;color:#6e5c48;">农家肥 ${snap.manure} 份 · 每节气限购 3 次</span>
      </div>

      <div class="market-supplies-grid" style="display:grid;grid-template-columns:${mobile ? '1fr' : 'repeat(2,minmax(0,1fr))'};gap:8px;">
        ${snap.supplies.map((sup) => renderSupplyCard(sup)).join('')}
      </div>

      ${snap.log.length > 0 ? `
        <div class="market-log-section" style="border-top:1px dashed #8a724f55;padding-top:8px;">
          <div style="font-size:11px;color:#6e5c48;margin-bottom:4px;">近期集市成交账本</div>
          <ul class="market-log-list" style="margin:0;padding-left:16px;font-size:11px;color:#4a3b2c;line-height:1.55;">
            ${snap.log.slice(0, 5).map((entry) => `<li>${esc(entry)}</li>`).join('')}
          </ul>
        </div>` : ''}
    </section>`;
}

/**
 * 统一事件委托分发器（处理 data-market-action="sell" | "sell-max" | "buy"）
 */
export function handleMarketAction(state, { action, itemId, qty, supplyId } = {}) {
  if (!state || typeof state !== 'object') {
    return { ok: false, msg: '无效的游戏状态' };
  }
  switch (action) {
    case 'sell':
      return sellMarketItem(state, itemId, qty != null ? Number(qty) : undefined);
    case 'sell-max':
      return sellMarketItem(state, itemId, 'max');
    case 'buy':
      return buyMarketSupply(state, supplyId);
    default:
      return { ok: false, msg: `未知的集市操作：${action || ''}` };
  }
}
