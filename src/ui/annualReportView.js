// 年度丰收志纪念战报卡片视图（零新增 CSS，复用既有 chron-hero / modal-kpi-grid / kpi-cell / syn-chip / btn-sm）
import { icon } from './icons.js';
import { computeAnnualReport } from '../engine/annualReport.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function gradeChipTone(grade) {
  if (grade === 'S') return 'syn-gold';
  if (grade === 'A') return 'syn-green';
  if (grade === 'B') return 'syn-blue';
  return 'syn-blue';
}

function kpiCellHtml(ico, label, value) {
  return `<div class="kpi-cell"><span class="kpi-k">${icon(ico, { size: 12 })}<span>${escapeHtml(label)}</span></span><span class="kpi-v tabular">${escapeHtml(value)}</span></div>`;
}

/**
 * 渲染「年度丰收志」评级卡片 HTML（全字段 escapeHtml 防 XSS）
 */
export function renderAnnualReportCardHtml(state) {
  const r = computeAnnualReport(state);
  const sealCls = r.grade === 'S' ? 'modal-type gold' : 'modal-type';
  const gradeTone = gradeChipTone(r.grade);
  const starText = r.starVillager
    ? `${r.starVillager.name}（${r.starVillager.stars}★${r.starVillager.specialtyName} · ${r.starVillager.workpoints}分）`
    : '待评定';

  const kpis = [
    ['grain', '累计收粮 / 余粮', `${r.totalGrainHarvested}斤 / 余${r.currentGrain}斤`],
    ['red-flag', '红旗 · 村容评分', `${r.redFlags}面 · ${r.villageScore}分`],
    ['workpoints', '公社订单 · 集市', `${r.ordersCompleted}单 · ${r.marketTrades}笔`],
    ['milestone', '承包留成 · 农谚', `${r.contractSurplusGrain}斤 · ${r.proverbsUnlocked}/${r.proverbsTotal}`]
  ].map(([ico, lbl, val]) => kpiCellHtml(ico, lbl, val)).join('');

  return [
    `<section class="chron-hero" aria-label="年度丰收志纪念战报" data-annual-grade="${escapeHtml(r.grade)}">`,
    `<div class="chron-hero-top">`,
    `<div class="chron-hero-title">${icon('tab-chronicle', { size: 16 })}<span>${r.year}年 · 年度丰收志</span></div>`,
    `<span class="${sealCls} tabular" aria-label="年度综合评级">${escapeHtml(r.grade)}级 · ${r.totalScore}分</span>`,
    `</div>`,
    `<div class="chron-stats"><span><strong>${escapeHtml(r.gradeTitle)}</strong> · ${escapeHtml(r.headline)}</span></div>`,
    `<div class="modal-kpi-grid">${kpis}</div>`,
    `<div class="insp-syn-chips">`,
    `<span class="syn-chip ${gradeTone}">${icon('season-autumn', { size: 11 })}<span>${escapeHtml(r.eraLabel)}</span></span>`,
    `<span class="syn-chip syn-gold">${icon('morale', { size: 11 })}<span>高光社员：${escapeHtml(starText)}</span></span>`,
    `<span class="syn-chip syn-green">${icon('tab-ledger', { size: 11 })}<span>人物志 ${r.storiesUnlocked}/${r.storiesTotal} · 农技 ${r.techCount}/${r.techTotal}</span></span>`,
    `</div>`,
    `<div class="chron-hero-top">`,
    `<div class="chron-stats tabular"><span>第 ${r.yearsElapsed} 载 · ${escapeHtml(r.termName)}</span><span>${escapeHtml(r.villageTierLabel)}</span></div>`,
    `<button id="btn-copy-annual-report" class="btn-primary btn-sm" data-action="copy-annual-report" title="复制适合微信转发的纯文本年度战报">${icon('check-seal', { size: 13 })}<span>一键复制战报</span></button>`,
    `</div>`,
    `</section>`
  ].join('');
}
