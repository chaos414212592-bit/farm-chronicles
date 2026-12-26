// 「出工日志」弹窗：队长离队期间（离线）社员出工成果汇报
// 独立挂载节点 + 独立点击处理（data-offline-action），不经过 app.js 的 data-action 分发与 state.activeModal，
// 因此不会与事件/结算弹窗互相覆盖。

import { icon } from './icons.js';
import { formatAwayDuration } from '../engine/offline.js';
import '../styles/offline.css';

let layerEl = null;

export function isOfflineReportOpen() {
  return Boolean(layerEl && layerEl.isConnected);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('zh-CN');

export function renderOfflineReportHtml({ report, pendingBonus = { grain: 0, workpoints: 0 }, superviseCost = 0, canSupervise = false } = {}) {
  if (!report) return '';
  const effPct = Math.round((report.efficiency ?? 0.6) * 100);
  const pbGrain = Math.round(pendingBonus.grain || 0);
  const pbWp = Math.round(pendingBonus.workpoints || 0);
  const hasBonus = pbGrain > 0 || pbWp > 0;

  const fieldsHtml = report.fields && report.fields.length
    ? report.fields.map((f) => `
        <li class="ofl-row">
          <span class="ofl-row-name">${icon('wheat', { size: 13 })}${esc(f.name)}<em>${esc((f.crops || []).join('、'))} · 收 ${f.times} 茬</em></span>
          <span class="ofl-row-val tabular">${fmt(f.keptGrain)} 斤<s>${fmt(f.grossGrain)}</s></span>
        </li>`).join('')
    : '<li class="ofl-empty">这段日子没有大田开镰（作物尚未成熟或冬闲停播）。</li>';

  const eventsHtml = report.events && report.events.length
    ? report.events.map((e) => `
        <li class="ofl-event">
          <span class="ofl-event-stamp tabular">${esc(e.stamp)}</span>
          <strong>${esc(e.title)}</strong>
          <span class="ofl-event-choice">${esc(e.choice)}</span>
          ${e.text ? `<span class="ofl-event-text">${esc(e.text)}</span>` : ''}
        </li>`).join('')
    : '<li class="ofl-empty">风调雨顺，队里没出什么岔子。</li>';

  const notes = [];
  if (report.capped) notes.push('离队超过 8 小时，只按 8 小时记工。');
  if (report.truncated) notes.push('账目太多，会计先记到这里，剩下的日子算作歇工。');
  if (report.floorTopUp > 0) notes.push(`口粮守住了 ${fmt(report.grainFloor)} 斤保底线，没让社员饿肚子。`);
  if (report.stoppedByVictory) notes.push('期间迎来了时代转折，请队长亲自主持大会！');

  return `
    <div class="modal-backdrop ofl-backdrop" role="dialog" aria-modal="true" aria-label="出工日志">
      <div class="modal-sheet ofl-sheet">
        <header class="modal-masthead">
          <div class="masthead-top">
            <span class="masthead-org">${icon('tab-chronicle', { size: 15 })}<span>红星三小队 · 出工日志</span></span>
            <span class="modal-type tabular">离队 ${esc(formatAwayDuration(report.awayMs))}</span>
          </div>
          <div class="masthead-rule" aria-hidden="true"></div>
          <h2 class="modal-title">队长不在，社员照常出工</h2>
        </header>
        <div class="modal-scroll">
          <div class="modal-body ofl-lead">
            从 <strong>${esc(report.startStamp)}</strong> 到 <strong>${esc(report.endStamp)}</strong>，
            社员们自觉下地 <strong class="tabular">${fmt(report.simulatedDays)}</strong> 天，
            推进 <strong class="tabular">${fmt(report.termsAdvanced)}</strong> 个节气。
            没有队长盯着，干劲只有平日的 <strong class="tabular">${effPct}%</strong>。
          </div>

          <div class="modal-kpi-grid">
            <div class="kpi-cell">
              <span class="kpi-k">${icon('grain', { size: 12 })}大田收成</span>
              <span class="kpi-v tabular">${fmt(report.keptGrain)} 斤</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${icon('workpoints', { size: 12 })}记工分</span>
              <span class="kpi-v tabular">${fmt(report.keptWorkpoints)} 分</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${icon('granary', { size: 12 })}口粮消耗</span>
              <span class="kpi-v tabular">${fmt(report.grainEaten)} 斤</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${icon('season-spring', { size: 12 })}推进节气</span>
              <span class="kpi-v tabular">${fmt(report.termsAdvanced)} 个</span>
            </div>
          </div>

          <section class="ofl-section">
            <h3 class="ofl-h">各田收成<small>实收 / <s>应收</s></small></h3>
            <ul class="ofl-list">${fieldsHtml}</ul>
          </section>

          <section class="ofl-section">
            <h3 class="ofl-h">期间大事<small>队委会按最稳妥的办法处理</small></h3>
            <ul class="ofl-list">${eventsHtml}</ul>
          </section>

          ${notes.length ? `<div class="ofl-notes">${notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}

          ${hasBonus ? `
            <div class="ofl-bonus">
              ${icon('dispatch-bell', { size: 16 })}
              <span>松劲少收：口粮 <strong class="tabular">${fmt(pbGrain)}</strong> 斤、工分 <strong class="tabular">${fmt(pbWp)}</strong> 分。队长亲自督工可补回。</span>
            </div>` : ''}

          <div class="modal-cta-row">
            <button class="btn-primary modal-cta" data-offline-action="accept">收下</button>
            ${hasBonus ? `
              <button class="modal-cta-sec ofl-supervise" data-offline-action="supervise" ${canSupervise ? '' : 'disabled'}>
                队长亲自督工<span class="tabular">（花 ${fmt(superviseCost)} 工分）</span>
              </button>` : ''}
          </div>
          ${hasBonus && !canSupervise ? '<p class="ofl-hint">工分不够督工，先收下吧。</p>' : ''}
        </div>
      </div>
    </div>`;
}

/**
 * 弹出出工日志。
 * @param {{ report, pendingBonus, superviseCost, canSupervise, onChoose: (mode: 'accept'|'supervise') => {ok:boolean}|void }} opts
 */
export function showOfflineReport(opts = {}) {
  if (typeof document === 'undefined' || !opts.report) return;
  closeOfflineReport();
  layerEl = document.createElement('div');
  layerEl.className = 'ofl-layer';
  layerEl.innerHTML = renderOfflineReportHtml(opts);
  layerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-offline-action]');
    if (!btn || btn.disabled) return;
    e.stopPropagation();
    const mode = btn.dataset.offlineAction;
    const res = typeof opts.onChoose === 'function' ? opts.onChoose(mode) : null;
    if (res && res.ok === false) return;
    closeOfflineReport();
  });
  (document.getElementById('hud-root') || document.body).appendChild(layerEl);
}

export function closeOfflineReport() {
  if (layerEl) layerEl.remove();
  layerEl = null;
}
