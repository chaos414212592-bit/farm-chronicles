// 青禾村编年史 3D · 实时游戏 HUD 视图模板（顶部栏 / 次级条 / Toast / 镜头控制 / 快捷操控条 / 3D 世界名牌与室内热点）

import { icon, seasonKey } from './icons.js';
import { renderVillagerPortraitSvg } from './villagerPortrait.js';
import { CROPS } from '../data/crops.js';
import { DAYS_PER_TERM } from '../data/solarTerms.js';
import { renderOrdersHudButtonHtml } from './ordersView.js';
import { renderP1HudButtonHtml } from './p1Views.js';
import { renderP2HudButtonHtml } from './p2Views.js';
import {
  getMatchingSpecialtiesForTile,
  getIdleMatchingVillagers,
  getVillagerSpecialty,
  MAX_STARS,
  findRosterEntryForVillager
} from '../engine/specialties.js';
import { pickVillagerVoice, getVillagerVoiceOffset } from '../data/villagerVoices.js';
import { getBatchFarmSummary } from '../engine/batchFarmOps.js';

const VOICE_MOOD_COLORS = {
  cheerful: '#2f6a37',
  focused: '#1f617a',
  alert: '#b53126',
  weary: '#8a5708',
  steady: '#7d5936'
};

const VILLAGER_TIER_LABELS = {
  strong: '青壮劳力',
  tech: '农技专才',
  half: '半劳力',
  elder: '老把式'
};

const VILLAGER_AGE_LABELS = {
  youth: '青年',
  adult: '壮年',
  elder: '长者'
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripParen(name) {
  return String(name || '').replace(/（.*）/, '');
}

function formatRunway(runwayTerms) {
  if (!Number.isFinite(runwayTerms)) return '充裕';
  const v = runwayTerms >= 10
    ? Math.floor(runwayTerms)
    : Math.max(0, Number(runwayTerms.toFixed(1)));
  return `约${v}节`;
}

function getWeatherIconName(weather, weatherClass, droughtActive) {
  if (weatherClass === 'drought' || droughtActive || /旱/.test(weather || '')) return 'weather-drought';
  if (weatherClass === 'rain' || /雨/.test(weather || '')) return 'weather-rain';
  if (weatherClass === 'snow' || /雪/.test(weather || '')) return 'weather-snow';
  return 'weather-sun';
}

function getWeatherChipClass(weather, weatherClass, droughtActive) {
  if (weatherClass) return weatherClass;
  if (droughtActive || /旱/.test(weather || '')) return 'drought';
  if (/雨/.test(weather || '')) return 'rain';
  if (/雪/.test(weather || '')) return 'snow';
  return '';
}

function getIndoorSpotIconName(spot) {
  if (!spot) return 'locate';
  if (spot.kind === 'indoor_feed_ox') return 'ox';
  if (spot.kind === 'indoor_manure') return 'manure-apply';
  if (spot.kind === 'indoor_bonus') {
    return spot.tileId === 'A2' ? 'grain' : 'crop-hybrid_rice';
  }
  if (spot.kind === 'upgrade_building') return 'upgrade';
  if (spot.kind === 'open_drawer') {
    if (spot.drawer === 'tech') return 'tab-tech';
    if (spot.drawer === 'ledger') return 'tab-ledger';
    if (spot.drawer === 'contest') return 'tab-contest';
    return 'detail';
  }
  return 'locate';
}

function fallbackDormStats(level = 1) {
  const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
  if (lv === 3) return { cap: 12, restBonus: 0.28, title: '二层新村小楼' };
  if (lv === 2) return { cap: 7, restBonus: 0.18, title: '青砖瓦房院' };
  return { cap: 4, restBonus: 0.10, title: '土坯民房' };
}

const GUIDE_DRAWER_LABELS = {
  orders: '公社任务板',
  p1: '工坊村务',
  p2: '风物志'
};

function applyGuideHighlight(btnHtml, btnId, highlightBtnId) {
  if (!btnHtml || !highlightBtnId || btnId !== highlightBtnId) return btnHtml;
  return btnHtml.replace(/\bclass="([^"]*)"/, (_, cls) => (
    /\bguide-pulse\b/.test(cls) ? `class="${cls}"` : `class="${cls.trim()} guide-pulse"`
  ));
}

/**
 * 移动端首局新玩家（generation === 1 && totalTermsElapsed < 2 且未手动折叠过）默认展开引导正文一次；
 * 用户手动折叠后记住偏好；多周目老玩家默认折叠零打扰；桌面端默认展开。
 */
export function resolveInitialGuideCollapsed(state, { mobile = false, storedPref = null } = {}) {
  if (storedPref === '1' || storedPref === true) return true;
  if (storedPref === '0' || storedPref === false) return false;
  if (!mobile) return false;
  const generation = (state && state.legacy && Number(state.legacy.generation)) || 1;
  const termsElapsed = (state && Number(state.totalTermsElapsed)) || 0;
  const isFirstRunNovice = generation === 1 && termsElapsed < 2;
  return !isFirstRunNovice;
}

/**
 * 计算顶部安全区投影边界：一并纳入 .hud-top-area、.hud-sub-stack 与劳累提醒胶囊，
 * 并为 3D 名牌向上偏移（translateY(-100% - 6px)）预留净空，避免移动端大队部标签与劳累胶囊重叠。
 */
export function computeTopSafeBounds({
  topAreaBottom = 0,
  subStackBottom = 0,
  tiredChipBottom = 0,
  mobile = false,
  landscapeShort = false
} = {}) {
  const chromeBottom = Math.ceil(Math.max(
    Number(topAreaBottom) || 0,
    Number(subStackBottom) || 0,
    Number(tiredChipBottom) || 0
  ));
  if (chromeBottom <= 0) {
    return {
      chromeBottom: landscapeShort ? 52 : mobile ? 156 : 76,
      topSafeY: landscapeShort ? 56 : mobile ? 194 : 88
    };
  }
  const tagClearance = landscapeShort ? 12 : mobile ? 38 : 14;
  const floorSafeY = landscapeShort ? 52 : mobile ? 148 : 68;
  return {
    chromeBottom,
    topSafeY: Math.max(floorSafeY, chromeBottom + tagClearance)
  };
}

/**
 * 1. 顶部主控条（印章品牌 + 节气进度与天气 + 凹槽变速轨道 + 静音 + 5 列资源条）
 */
export function renderTopHudHtml({
  state,
  term,
  inMode,
  inTile,
  mobile,
  idleCount,
  msDone,
  forecast,
  popSummary = null,
  muted,
  qualityMode = 'hd',
  grainDanger,
  weatherClass,
  resBump = {},
  highlightBtnId = null
}) {
  const fc = forecast || { runwayTerms: Infinity, burnPerTerm: 0 };
  const runwayText = formatRunway(fc.runwayTerms);
  const lowRunway = Number.isFinite(fc.runwayTerms) && fc.runwayTerms <= 4;
  const tp = Math.max(0, Math.min(100, Math.round(((state.dayInTerm - 1) / DAYS_PER_TERM) * 100)));
  const grainFloor = Math.floor(state.grain);
  const wpFloor = Math.floor(state.workpoints);
  const moraleRound = Math.round(state.morale);
  const sKey = seasonKey(term?.season);
  const wIcon = getWeatherIconName(state.weather, weatherClass, state.droughtActive);
  const wChipCls = getWeatherChipClass(state.weather, weatherClass, state.droughtActive);

  const popCount = popSummary?.count ?? (Array.isArray(state?.villagers) ? state.villagers.length : 0);
  const popCap = popSummary?.cap ?? Math.max(popCount, 10);
  const popVacant = popSummary?.vacant ?? Math.max(0, popCap - popCount);
  const popBurn = Math.round(popSummary?.burnPerTerm ?? fc.burnPerTerm ?? popCount * 9);

  const grainLabel = mobile
    ? (grainDanger || lowRunway ? `粮·${runwayText}` : '口粮')
    : `口粮 · ${runwayText}`;

  const popLabel = idleCount > 0
    ? (mobile ? `人·闲${idleCount}` : `人口·闲${idleCount}`)
    : '人口';

  const wpLabel = '工分';

  const manureLabel = mobile
    ? `肥·气${moraleRound}`
    : `农家肥·气${moraleRound}`;

  const flagLabel = mobile ? '红旗' : '红旗·跃迁';
  const brandSub = inMode === 'interior' && inTile
    ? `室内场景 · ${inTile.name}`
    : '1965–1978 · 红星三小队';
  const isEco = qualityMode === 'eco';

  return `
    <header class="hud-top">
      <div class="hud-pill hud-brand-pill">
        <div class="seal-mini" aria-hidden="true">禾</div>
        <div class="brand-txt">
          <h1 class="hud-title">青禾村编年史</h1>
          <div class="hud-sub">${brandSub}</div>
        </div>
        <div class="term-box">
          <div class="term-line tabular">
            <span class="season-ico" aria-hidden="true">${icon(`season-${sKey}`, { size: mobile ? 13 : 14 })}</span>
            <span class="term-date">${state.year}·${term.name}</span>
            <span class="w-chip ${wChipCls}">${icon(wIcon, { size: 11 })}<span>${state.weather}</span></span>
          </div>
          <div class="thin-bar" aria-hidden="true"><div class="thin-fill" style="width:${tp}%"></div></div>
        </div>
        <div class="speed-row" role="group" aria-label="时间流速">
          <button id="btn-speed-0" class="speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="speed" data-val="0" title="暂停 (Space)" aria-label="暂停">${mobile ? icon('pause', { size: 14 }) : `${icon('pause', { size: 12 })}<span>暂停</span>`}</button>
          <button id="btn-speed-1" class="speed-btn tabular ${state.speed === 1 ? 'active' : ''}" data-action="speed" data-val="1" title="1倍速 (1)">1×</button>
          <button id="btn-speed-2" class="speed-btn tabular ${state.speed === 2 ? 'active' : ''}" data-action="speed" data-val="2" title="2倍速 (2)">2×</button>
          <button id="btn-speed-4" class="speed-btn tabular ${state.speed === 4 ? 'active' : ''}" data-action="speed" data-val="4" title="4倍速 (4)">4×</button>
        </div>
        <div class="hud-quick-btns" role="group" aria-label="公社快捷功能">
          ${applyGuideHighlight(renderOrdersHudButtonHtml({ state, mobile }), 'btn-orders', highlightBtnId)}
          ${applyGuideHighlight(renderP1HudButtonHtml({ state, mobile }), 'btn-p1', highlightBtnId)}
          ${applyGuideHighlight(renderP2HudButtonHtml({ state, mobile }), 'btn-p2', highlightBtnId)}
          <button id="btn-quality" class="quality-btn ${isEco ? 'is-eco' : ''}" data-action="toggle-quality" title="${isEco ? '当前：清凉省电（30FPS·无毛玻璃），点击切高清' : '当前：高清流畅（60FPS），点击切清凉省电'}" aria-label="${isEco ? '切换至高清模式' : '切换至清凉省电模式'}">${mobile ? (isEco ? '省' : '清') : (isEco ? '省电' : '高清')}</button>
          <button id="btn-mute" class="mute-btn ${muted ? 'muted' : ''}" data-action="toggle-mute" title="${muted ? '开启音效' : '静音'}" aria-label="${muted ? '开启音效' : '静音'}">${icon(muted ? 'sound-off' : 'sound-on', { size: 16 })}</button>
        </div>
      </div>

      <div class="hud-pill res-group">
        <div class="res-item ${grainDanger ? 'danger' : ''}" title="每节气 ${popCount}人×9斤=${popBurn}斤，底线 ${state.grainWarningLine} 斤">
          <span class="res-k">${icon('grain', { size: 13, className: 'res-ico grain' })}<span>${grainLabel}</span></span>
          <span id="res-val-grain" class="res-val tabular ${resBump.grain || ''}">${grainFloor}斤</span>
        </div>
        <div id="btn-pop-ledger" class="res-item res-pop ${popVacant > 0 ? 'has-vacant' : ''}" role="button" tabindex="0" data-action="open-drawer" data-drawer="ledger" title="全村人口 ${popCount}/${popCap}（空余 ${popVacant} 床位，闲置 ${idleCount} 人）· 点击打开社员与人口账本">
          <span class="res-k">${icon('workers', { size: 13, className: 'res-ico pop' })}<span>${popLabel}</span>${popVacant > 0 ? `<em class="pop-vacant-badge tabular">空${popVacant}</em>` : ''}</span>
          <span id="res-val-pop" class="res-val tabular ${resBump.pop || ''}">${popCount}/${popCap}</span>
        </div>
        <div class="res-item ${idleCount > 0 ? 'clickable' : ''}" ${idleCount > 0 ? 'id="btn-auto-assign" role="button" tabindex="0" data-action="auto-assign" title="点击一键智能派工"' : ''}>
          <span class="res-k">${icon('workpoints', { size: 13, className: 'res-ico wp' })}<span>${wpLabel}</span>${idleCount > 0 ? '<em class="idle-cta">派</em>' : ''}</span>
          <span id="res-val-workpoints" class="res-val tabular ${resBump.workpoints || ''}">${wpFloor}分</span>
        </div>
        <div class="res-item">
          <span class="res-k">${icon('manure', { size: 13, className: 'res-ico manure' })}<span>${manureLabel}</span></span>
          <span id="res-val-manure" class="res-val tabular ${resBump.manure || ''}">${state.manure}份</span>
        </div>
        <div class="res-item">
          <span class="res-k">${icon('red-flag', { size: 13, className: 'res-ico flag' })}<span>${flagLabel}</span></span>
          <span id="res-val-redFlags" class="res-val tabular ${resBump.redFlags || ''}">${state.redFlags}·${msDone}/4</span>
        </div>
      </div>
    </header>`;
}

const BATCH_CROP_ICON_IDS = new Set(['wheat', 'dwarf_wheat', 'rice', 'hybrid_rice', 'soybean']);

/**
 * 2A. 田间集体一键农事条（一键浇旱田 / 一键施农家肥 / 一键补种休耕田）
 * 三项均为 0 时自动收起返回空字符串，零遮挡 3D 视口且无需新增任何 CSS 规则。
 */
export function renderBatchFarmBarHtml(state, { mobile = false } = {}) {
  const summary = getBatchFarmSummary(state);
  if (!summary.hasActionable) return '';

  const btnBase = mobile
    ? 'display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:4px 9px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;line-height:1.15;'
    : 'display:inline-flex;align-items:center;gap:4px;min-height:30px;padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;line-height:1.15;';
  const btns = [];

  if (summary.dryCount > 0) {
    const canWaterNow = summary.waterableDryCount > 0;
    const waterTitle = canWaterNow
      ? `一键挑水浇灌 ${summary.waterableDryCount}/${summary.dryCount} 块旱田（每块 +24 墒情、+10 工分，耗驻地社员 8 体力）`
      : `有 ${summary.dryCount} 块旱田缺水，请先派驻健康社员后再一键挑水`;
    const waterStyle = `${btnBase}background:${canWaterNow ? '#e7f4f8' : '#f4efe6'};color:#174b5f;border:1px solid ${canWaterNow ? '#1f617a78' : '#1f617a40'};${canWaterNow ? '' : 'opacity:0.82;'}`;
    btns.push(
      `<button type="button" id="btn-batch-water" class="batch-farm-btn batch-water tabular" data-batch-farm-op="water" data-action="batch-farm-op" title="${escapeHtml(waterTitle)}" style="${waterStyle}">${icon('water-drop', { size: 12 })}<span>${mobile ? '浇旱' : '一键浇旱'}(${summary.dryCount})</span></button>`
    );
  }

  if (summary.fertilizableCount > 0) {
    const manureTitle = `一键给 ${summary.fertilizableCount} 块低地力熟田施农家肥（现有农家肥 ${summary.availableManure} 份，每块 +18 地力）`;
    const manureStyle = `${btnBase}background:#eaf5ec;color:#225129;border:1px solid #2f6a3775;`;
    btns.push(
      `<button type="button" id="btn-batch-manure" class="batch-farm-btn batch-manure tabular" data-batch-farm-op="manure" data-action="batch-farm-op" title="${escapeHtml(manureTitle)}" style="${manureStyle}">${icon('manure-apply', { size: 12 })}<span>${mobile ? '施肥' : '一键施肥'}(${summary.fertilizableCount})</span></button>`
    );
  }

  if (summary.fallowCount > 0 && summary.recommendedCropId) {
    const cropIdSafe = escapeHtml(summary.recommendedCropId);
    const cropNameSafe = escapeHtml(summary.recommendedCropName || '应季作');
    const cropIcon = BATCH_CROP_ICON_IDS.has(summary.recommendedCropId)
      ? `crop-${summary.recommendedCropId}`
      : 'grain';
    const sowTitle = `一键向 ${summary.fallowCount} 块休耕田补种应季推荐作物「${summary.recommendedCropName || summary.recommendedCropId}」`;
    const sowStyle = `${btnBase}background:#fbf1dc;color:#7a4b06;border:1px solid #c88c227a;`;
    const sowLabel = mobile
      ? `补种(${summary.fallowCount})`
      : `补种${cropNameSafe}(${summary.fallowCount})`;
    btns.push(
      `<button type="button" id="btn-batch-sow" class="batch-farm-btn batch-sow tabular" data-batch-farm-op="sow" data-action="batch-farm-op" data-crop="${cropIdSafe}" title="${escapeHtml(sowTitle)}" style="${sowStyle}">${icon(cropIcon, { size: 12 })}<span>${sowLabel}</span></button>`
    );
  }

  if (btns.length === 0) return '';

  return `
      <div id="batch-farm-bar" class="batch-farm-bar" role="group" aria-label="田间集体一键农事" style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:4px 6px;border-radius:12px;background:#fbf5e9eb;border:1px solid #8a724f54;box-shadow:0 4px 14px #1d140a24;pointer-events:auto;touch-action:manipulation;width:fit-content;max-width:100%;">
        ${btns.join('')}
      </div>`;
}

/**
 * 2. 次级信息堆叠（仅含 室内返回条 OR 任务引导条 + 劳累一键休整 + 室外集体一键农事条；不含 Toast 与桌面镜头条）
 */
export function renderSubHudHtml({ state, inMode, inTile, guide, guideCollapsed, tiredCount, mobile = false }) {
  let primaryBanner = '';

  if (inMode === 'interior') {
    const shortRoom = inTile ? inTile.name.replace(/（.*）/, '') : '室内场景';
    const roomLv = inTile && state?.buildingLevels ? (state.buildingLevels[inTile.id] || 1) : 1;
    primaryBanner = `
      <div class="interior-banner">
        <button id="btn-exit-interior" class="btn-primary btn-sm interior-exit-btn" data-action="exit-interior">${icon('arrow-left', { size: 14 })}<span>返回村庄</span></button>
        <div class="interior-meta">
          <span class="interior-room-chip"><strong>${shortRoom}</strong><em class="tabular">Lv.${roomLv}</em></span>
          <span class="interior-hint">单指旋转 · 双指缩放</span>
        </div>
      </div>`;
  } else if (guide) {
    const actionDrawer = guide.actionDrawer ? String(guide.actionDrawer) : '';
    const drawerName = GUIDE_DRAWER_LABELS[actionDrawer] || '对应面板';
    const drawerBtnLabel = guide.actionLabel || (actionDrawer === 'orders' ? '查看' : '前往');
    const drawerTabAttr = guide.actionTab ? ` data-guide-tab="${escapeHtml(guide.actionTab)}"` : '';
    const actionBtnHtml = actionDrawer
      ? `<button class="btn-sm guide-locate-btn guide-drawer-btn" data-action="drawer" data-drawer="${escapeHtml(actionDrawer)}"${drawerTabAttr} title="前往${escapeHtml(drawerName)}"><span>${escapeHtml(drawerBtnLabel)}</span>${icon('arrow-right', { size: 12 })}</button>`
      : `<button class="btn-sm guide-locate-btn" data-action="focus-tile" data-tile="${escapeHtml(guide.focusTileId)}" title="定位至任务地块">${icon('locate', { size: 12 })}<span>定位</span></button>`;
    const ctxCls = actionDrawer ? ` is-context ctx-${escapeHtml(actionDrawer)}` : '';
    primaryBanner = `
      <div class="guide-chip ${guideCollapsed ? 'collapsed' : 'expanded'}${ctxCls}">
        <div class="guide-head">
          <button type="button" class="guide-toggle" data-action="toggle-guide" aria-expanded="${!guideCollapsed}" title="${escapeHtml(guide.title)}">
            <span class="guide-seal-dot" aria-hidden="true"></span>
            <span class="guide-tag">${escapeHtml(guide.title)}</span>
            <span class="guide-chev" aria-hidden="true">${icon(guideCollapsed ? 'chevron-down' : 'chevron-up', { size: 12 })}</span>
          </button>
          ${actionBtnHtml}
        </div>
        <div class="guide-msg">${escapeHtml(guide.text)}</div>
      </div>`;
  }

  const tiredChip = tiredCount > 0
    ? `
      <button id="btn-rest-tired" class="tired-chip" data-action="rest-tired" title="一键调回体力过低社员休整，防止劳累病倒">
        <span class="tired-dot" aria-hidden="true"></span>
        ${icon('tired-alert', { size: 14, className: 'tired-ico' })}
        <span class="tabular">劳累(${tiredCount}) · 一键休整</span>
      </button>`
    : '';

  const batchFarmBar = inMode !== 'interior' ? renderBatchFarmBarHtml(state, { mobile }) : '';

  return `<div class="hud-sub-stack">${primaryBanner}${tiredChip}${batchFarmBar}</div>`;
}

/**
 * 3. 独立脱离文档流的 Toast 浮条（置于 .hud-top-area 之外，绝不抖动 cachedTopSafeY）
 */
export function renderToastHtml({ toastText, toastTone = '', toastShake = false }) {
  if (!toastText) return '';
  const cls = ['toast-float', toastTone || '', toastShake ? 'shake' : '']
    .filter(Boolean)
    .join(' ');
  return `<div class="${cls}" role="status" aria-live="polite">${toastText}</div>`;
}

/**
 * 4. 桌面端左下角镜头控制条（>768px 显示，释放左上 3D 村庄视野）
 */
export function renderDesktopCamChipHtml({ inMode }) {
  const fullHint = inMode === 'interior'
    ? '拖拽旋转室内 · 滚轮缩放'
    : '左键拖动地图 · 右键旋转 · WASD / R重置';
  const shortHint = inMode === 'interior'
    ? '拖拽旋转 · 滚轮缩放'
    : '左拖 · 右旋 · WASD · R重置';

  return `
    <div class="cam-chip" aria-label="镜头快捷操控">
      <div class="cam-chip-btns">
        <button class="cam-icon-btn" data-action="cam-rot-l" title="绕当前屏幕中心左转 (Q)" aria-label="左转">${icon('cam-rot-l', { size: 14 })}</button>
        <button class="cam-icon-btn" data-action="cam-rot-r" title="绕当前屏幕中心右转 (E)" aria-label="右转">${icon('cam-rot-r', { size: 14 })}</button>
        <button class="cam-icon-btn" data-action="cam-zoom-in" title="拉近 (+)" aria-label="拉近">${icon('zoom-in', { size: 14 })}</button>
        <button class="cam-icon-btn" data-action="cam-zoom-out" title="拉远 (-)" aria-label="拉远">${icon('zoom-out', { size: 14 })}</button>
        <button class="cam-reset-btn" data-action="cam-reset" title="重置视角 (R)" aria-label="重置视角">${icon('cam-reset', { size: 14 })}<span>全景</span></button>
      </div>
      <span class="cam-hint" title="${fullHint}">${shortHint}</span>
    </div>`;
}

/**
 * 5. 手机端单手大拇指镜头操控垫（44×44px 圆角方格 + 18px SVG + 清晰短标签）
 */
export function renderThumbPadHtml({
  panelMode,
  openDrawer,
  cropPickerOpen,
  inMode,
  touchMode,
  placementActive = false,
  villagerCardOpen = false
}) {
  if (panelMode === 'detail' || openDrawer || villagerCardOpen) return '';
  const cls = [
    'mobile-thumb-pad',
    placementActive ? 'with-build-bar' : (panelMode === 'quick' ? 'with-quick-bar' : ''),
    cropPickerOpen ? 'hidden-by-pop' : ''
  ].filter(Boolean).join(' ');

  return `
    <div class="${cls}" aria-label="手机单手镜头操控">
      ${inMode === 'outdoor' ? `
        <button id="btn-touch-mode" class="thumb-btn ${touchMode === 'orbit' ? 'mode-orbit' : ''}" data-action="toggle-touch-mode" title="切换单指平移或绕屏心旋转">
          <span class="thumb-btn-icon">${icon(touchMode === 'orbit' ? 'cam-orbit' : 'cam-pan', { size: 18 })}</span>
          <span class="thumb-btn-lbl">${touchMode === 'orbit' ? '旋转' : '拖动'}</span>
        </button>
      ` : ''}
      <button class="thumb-btn" data-action="cam-rot-r" title="绕屏心顺时针转45°">
        <span class="thumb-btn-icon">${icon('cam-rot-r', { size: 18 })}</span>
        <span class="thumb-btn-lbl">转角</span>
      </button>
      <button class="thumb-btn" data-action="cam-reset" title="重置全景">
        <span class="thumb-btn-icon">${icon('cam-reset', { size: 18 })}</span>
        <span class="thumb-btn-lbl">全景</span>
      </button>
    </div>`;
}

function compactAuraTag(aura, auraLabel) {
  if (aura && typeof aura === 'object') {
    const r = aura.radius || 0;
    if (aura.kind === 'well' && r > 0) return `${r}m灌溉圈`;
    if (aura.kind === 'granary' && r > 0) return `${r}m粮仓+6%`;
    if (aura.kind === 'livestock' && r > 0) return `${r}m畜圈护地`;
    if (aura.kind === 'research' && r > 0) return `${r}m农技+10%`;
    if (aura.kind === 'threshing' && r > 0) return `${r}m碾场+15%`;
    if (aura.kind === 'dorm') return '民房扩人口·休整';
    if (aura.label) return aura.label;
  }
  return auraLabel || '';
}

function buildQuickSynergyPills(tile) {
  if (!tile || tile.fog !== 'unlocked' || tile.kind !== 'field') return [];
  const pills = [];
  if (tile.irrigated) {
    pills.push({ cls: 'syn-water', label: '渠灌', title: '受古渠或电灌机井覆盖，保墒抗旱' });
  }
  if (tile.soilType === 'paddy') {
    pills.push({ cls: 'syn-water', label: '水田+15%', title: '湿滩/水田稻作产量天然 +15%' });
  } else if (tile.soilType === 'terrace') {
    pills.push({ cls: 'syn-green', label: '梯田抗旱', title: '北岭梯田自带抗旱保水' });
  }
  const syn = tile.synergies;
  if (syn && typeof syn === 'object') {
    if (syn.granary) {
      pills.push({ cls: 'syn-gold', label: '粮仓+6%', title: '14m内有分粮仓，产粮 +6%' });
    }
    if (syn.livestock) {
      pills.push({ cls: 'syn-green', label: '畜圈护地', title: '12m内有集体畜圈，地力衰减 -20%' });
    }
    if (syn.research) {
      pills.push({ cls: 'syn-blue', label: '农技+10%', title: '14m内有赤脚农技站，作物长势 +10%' });
    }
    if (syn.threshing) {
      pills.push({ cls: 'syn-gold', label: '碾场+15%', title: '12m内有晒谷石碾场，收获工分 +15%' });
    }
  }
  return pills;
}

/**
 * 5B. 建造 / 搬迁 / 拆路 底部确认操控条（#build-bar）
 */
export function renderBuildBarHtml({ placement, catalogItem, mobile = false } = {}) {
  if (!placement) return '';
  const mode = placement.mode;
  if (mode !== 'build' && mode !== 'move' && mode !== 'road_erase') return '';

  const isErase = mode === 'road_erase';
  const isMove = mode === 'move';
  const valid = Boolean(placement.valid);

  const modeLabel = isErase ? '拆路模式' : isMove ? '搬迁中' : '建造中';
  const modeIcon = isErase ? 'trash' : isMove ? 'move' : 'tab-build';
  const itemName = (catalogItem && catalogItem.name)
    ? catalogItem.name
    : (placement.name || (isErase ? '铲除道路' : '选址建造'));

  const isRoad1x1 = Boolean(
    catalogItem && (catalogItem.isRoad || (catalogItem.w === 1 && catalogItem.d === 1))
  );
  const dimChip = (!isErase && catalogItem && catalogItem.w && catalogItem.d)
    ? `<span class="bb-dim tabular">${catalogItem.w}×${catalogItem.d}</span>`
    : '';

  let statusHtml = '';
  let bonusHtml = '';

  if (!isErase) {
    if (valid) {
      statusHtml = `<span class="bb-status valid">${icon('check', { size: 12 })}<span>可落子</span></span>`;
      const rawTags = Array.isArray(placement.terrainTags) ? placement.terrainTags.filter(Boolean) : [];
      const seen = new Set(rawTags);
      const auraShort = compactAuraTag(catalogItem?.aura, placement.auraLabel);
      const tags = [...rawTags];
      if (auraShort && !seen.has(auraShort)) {
        tags.push(auraShort);
      }
      if (tags.length > 0) {
        bonusHtml = tags.slice(0, 3).map((tag) => (
          `<span class="bb-bonus-tag" title="${tag}">${tag}</span>`
        )).join('');
      }
    } else {
      const reason = placement.reason || '此处不可落子';
      statusHtml = `<span class="bb-status invalid">${icon('tired-alert', { size: 12 })}<span>${reason}</span></span>`;
    }
  } else {
    statusHtml = `<span class="bb-status erase">${icon('road', { size: 12 })}<span>点路铲除</span></span>`;
  }

  const actionsHtml = isErase
    ? `
      <div class="bb-erase-hint">${icon('road', { size: 14 })}<span>轻点任意已铺道路即可铲除</span></div>
      <button id="btn-build-cancel" class="bb-btn bb-done-btn btn-primary" data-action="build-cancel">
        ${icon('check', { size: 14 })}<span>完成退出</span>
      </button>`
    : `
      ${isRoad1x1 ? '' : `
        <button id="btn-build-rotate" class="bb-btn bb-rotate-btn" data-action="build-rotate" title="顺时针旋转 90° (R)">
          ${icon('rotate', { size: 15 })}<span>旋转</span>
        </button>`}
      <button id="btn-build-confirm" class="bb-btn bb-confirm-btn btn-green" data-action="build-confirm" ${valid ? '' : 'disabled'}>
        ${icon('check', { size: 15 })}<span>${isMove ? '确认搬迁' : '确认摆放'}</span>
      </button>
      <button id="btn-build-cancel" class="bb-btn bb-cancel-btn" data-action="build-cancel" title="取消退出 (Esc)">
        ${icon('close', { size: 14 })}<span>取消</span>
      </button>`;

  const tipText = isErase
    ? (mobile ? '轻点道路格即可铲除，拖空白处移动地图' : '左键点选道路铲除 · 右键旋转视角 · Esc退出')
    : (mobile ? '拖虚影或移地图选址，点 ✓ 落子' : '鼠标选址 · R旋转 · 左键落子 · Esc退出');

  return `
    <div id="build-bar" class="build-bar mode-${mode} ${valid || isErase ? 'is-valid' : 'is-invalid'} enter-anim" role="region" aria-label="${modeLabel} · ${itemName}">
      <div class="bb-row-top">
        <div class="bb-title-wrap">
          <span class="bb-mode-badge mode-${mode}">${icon(modeIcon, { size: 12 })}<span>${modeLabel}</span></span>
          <strong class="bb-name">${itemName}</strong>
          ${dimChip}
        </div>
        <div class="bb-status-wrap">
          ${statusHtml}
          ${bonusHtml}
        </div>
      </div>
      <div class="bb-row-actions">
        ${actionsHtml}
      </div>
      <div class="bb-tip">${tipText}</div>
    </div>`;
}

/**
 * 6. 底部紧凑快捷操控条 + 单行横向吸附选种带
 */
export function renderQuickBarHtml({
  state,
  tile,
  pos,
  workers,
  idleCount,
  unlockedCrops,
  winterNow,
  cropPickerOpen,
  mobile,
  enterAnim,
  nextUp,
  curLv,
  popSummary = null,
  dormStats = null,
  computeCropYieldBreakdown
}) {
  if (!tile) return '';
  const shortName = tile.name.replace(/（.*）/, '');
  const canEnter = Boolean(pos && pos.enterable && tile.fog === 'unlocked');
  const canMove = Boolean(tile.movable !== false && tile.fog !== 'shrouded' && tile.kind !== 'canal');

  let metaHtml = '';
  let progHtml = '';

  if (tile.fog === 'shrouded') {
    metaHtml = '<span class="qb-pill">未探索</span>';
  } else if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / Math.max(1, tile.projectRequired || 1)) * 100);
    metaHtml = `
      <span class="qb-pill accent tabular">${tile.projectName} ${pct}%</span>
      <span class="qb-pill tabular">耗粮${tile.projectGrainCost}</span>`;
    progHtml = `<div class="qb-prog"><div class="qb-prog-fill project" style="width:${Math.min(100, pct)}%"></div></div>`;
  } else if (tile.kind === 'field') {
    const fertWarn = tile.fertility < 48 ? 'warn' : '';
    const waterWarn = tile.moisture < 36 ? 'warn' : '';
    metaHtml = `
      <span class="qb-pill tabular ${fertWarn}" title="土壤地力">${icon('soil', { size: 12 })}${mobile ? '' : '<span>地力</span>'}<span>${Math.round(tile.fertility)}</span></span>
      <span class="qb-pill tabular ${waterWarn}" title="土壤墒情">${icon('water-drop', { size: 12 })}${mobile ? '' : '<span>墒情</span>'}<span>${Math.round(tile.moisture)}${tile.irrigated ? '·渠' : ''}</span></span>`;
    if (tile.cropId) {
      const pct = Math.min(100, Math.round(tile.cropProgress || 0));
      progHtml = `<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${pct}%"></div></div>`;
    }
  } else if (tile.kind === 'livestock') {
    metaHtml = `
      <span class="qb-pill tabular">Lv.${curLv}</span>
      <span class="qb-pill tabular" title="黄牛健康">${icon('ox', { size: 12 })}<span>${tile.oxHealth}%</span></span>
      <span class="qb-pill tabular" title="沤肥进度">${icon('manure', { size: 12 })}<span>${Math.round(tile.manureProgress)}%</span></span>`;
  } else if (tile.kind === 'self_plot') {
    const pct = Math.min(100, Math.round(tile.harvestProgress || 0));
    metaHtml = `<span class="qb-pill tabular">自留 ${pct}%</span>`;
    progHtml = `<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${pct}%"></div></div>`;
  } else if (tile.kind === 'granary') {
    metaHtml = `
      <span class="qb-pill tabular">Lv.${curLv}</span>
      <span class="qb-pill tabular">${icon('grain', { size: 12 })}<span>${Math.floor(state.grain)}斤</span></span>`;
  } else if (tile.kind === 'research' || tile.kind === 'hq') {
    metaHtml = `<span class="qb-pill tabular">Lv.${curLv}</span>`;
  } else if (tile.kind === 'well') {
    metaHtml = `<span class="qb-pill syn-water">${icon('well', { size: 12 })}<span>12m灌溉圈</span></span>`;
  } else if (tile.kind === 'dorm') {
    const ds = dormStats || fallbackDormStats(curLv);
    const popCount = popSummary?.count ?? (Array.isArray(state?.villagers) ? state.villagers.length : 0);
    const popCap = popSummary?.cap ?? Math.max(popCount, 10);
    const restPct = Math.round((ds.restBonus ?? 0.1) * 100);
    metaHtml = `
      <span class="qb-pill tabular">Lv.${curLv}</span>
      <span class="qb-pill syn-green tabular">${icon('dorm', { size: 12 })}<span>床位 +${ds.cap}</span></span>
      <span class="qb-pill tabular">${icon('workers', { size: 12 })}<span>人口 ${popCount}/${popCap}</span></span>
      <span class="qb-pill syn-green tabular">休整+${restPct}%</span>`;
  } else if (tile.kind === 'threshing') {
    metaHtml = `<span class="qb-pill syn-gold">${icon('threshing', { size: 12 })}<span>12m工分+15%</span></span>`;
  } else if (tile.kind === 'outpost') {
    metaHtml = `<span class="qb-pill">${icon('tractor', { size: 12 })}<span>农机联络点</span></span>`;
  }

  const synergyPills = buildQuickSynergyPills(tile);
  const synergyStripHtml = synergyPills.length > 0
    ? `<div class="qb-synergies" aria-label="空间协同加成">${synergyPills.map((p) => `<span class="qb-syn-pill ${p.cls}" title="${p.title}">${p.label}</span>`).join('')}</div>`
    : '';

  let laborCtrl = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const full = workers.length >= tile.maxWorkers;
    const canFill = !full && idleCount > 0;
    const matchSpecs = getMatchingSpecialtiesForTile(tile);
    const idleMatched = getIdleMatchingVillagers(state, tile);
    const primaryNames = matchSpecs.slice(0, mobile ? 1 : 2).map((s) => s.name).join('/');
    const allNames = matchSpecs.map((s) => s.name).join('、');
    const plusTip = allNames
      ? `派驻一人（对口：${allNames}${idleMatched.length > 0 ? `，闲置对口${idleMatched.length}人` : ''}）`
      : '派驻一人';
    const specHintHtml = primaryNames
      ? `<span class="qb-spec-hint ${idleMatched.length > 0 ? 'has-match' : ''}" title="${`对口特长：${allNames}${idleMatched.length > 0 ? `（当前有 ${idleMatched.length} 名闲置对口社员，点 + 优先派入）` : ''}`.replace(/"/g, '&quot;')}">对口：${primaryNames}</span>`
      : '';
    const pipsHtml = workers.length > 0
      ? `<span class="qb-pips qb-avatars" aria-label="在岗社员">${workers.map((w) => {
        const ringCls = w.sickTerms > 0 ? 'sick' : w.stamina < 28 ? 'low' : w.stamina < 55 ? 'mid' : 'high';
        const sp = getVillagerSpecialty(w);
        const spText = sp ? ` · ${sp.name}★${sp.stars}` : '';
        const tip = `${w.name || '社员'} (${w.role || '社员'}${spText}) 体力${Math.round(w.stamina)}`.replace(/"/g, '&quot;');
        return `<span class="qb-avatar-ring ${ringCls}" title="${tip}">${renderVillagerPortraitSvg(w, { size: 22, className: 'qb-avatar-svg' })}</span>`;
      }).join('')}</span>`
      : '';
    laborCtrl = `
      <div class="qb-stepper" aria-label="快捷派工">
        <button id="qb-minus" class="qb-step-btn" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''} title="调回一人" aria-label="调回一人">${icon('zoom-out', { size: 14 })}</button>
        <div class="qb-step-center">
          <span class="qb-step-val tabular">${workers.length}/${tile.maxWorkers}${mobile ? '' : '人'}</span>
          ${pipsHtml}
        </div>
        <button id="qb-plus" class="qb-step-btn ${canFill ? 'primary' : ''}" data-action="quick-assign" data-tile="${tile.id}" ${full || idleCount === 0 ? 'disabled' : ''} title="${plusTip.replace(/"/g, '&quot;')}" aria-label="${plusTip.replace(/"/g, '&quot;')}">${icon('zoom-in', { size: 14 })}</button>
        ${specHintHtml}
        ${canFill && tile.maxWorkers - workers.length > 1 ? `<button id="qb-fill" class="qb-chip-btn" data-action="fill-tile" data-tile="${tile.id}" title="一键派满">${mobile ? '满' : `${icon('fill-all', { size: 12 })}<span>满员</span>`}</button>` : ''}
      </div>`;
  }

  let extraOps = '';
  let cropPop = '';

  if (tile.fog === 'shrouded') {
    const cond = tile.requiresTile
      ? `需先完成节点「${tile.requiresTile}」解锁`
      : tile.requiresEvent
      ? '开垦至 3 块熟田或 1966 年惊蛰后显露'
      : `需累计拥有至少 ${tile.requiresUnlockedFields} 块熟田`;
    extraOps = `<span class="qb-hint">${cond}</span>`;
  } else if (tile.fog === 'unlocked' && tile.kind === 'field') {
    const crop = tile.cropId ? CROPS[tile.cropId] : null;
    const cropShort = crop ? (mobile ? crop.shortName.slice(0, 2) : crop.shortName) : '';
    const cropLabel = crop ? `${cropShort} ${Math.round(tile.cropProgress)}%` : '选种';
    const fertHot = tile.fertility < 55 && state.manure > 0;
    const waterHot = tile.moisture < 42 && workers.length > 0;

    extraOps = `
      <button id="qb-crop-toggle" class="qb-act-btn qb-crop-toggle ${cropPickerOpen ? 'active' : ''}" data-action="toggle-crop-picker" title="快捷换种">
        <span class="qb-btn-txt tabular">${cropLabel}</span>
        ${icon(cropPickerOpen ? 'chevron-up' : 'chevron-down', { size: 12 })}
      </button>
      <button id="qb-manure" class="qb-act-btn ${fertHot ? 'btn-green' : ''}" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''} title="施农家肥 (+18地力)">
        ${icon('manure-apply', { size: 13 })}
        <span class="tabular">${mobile ? `肥${state.manure}` : `肥(${state.manure})`}</span>
      </button>
      <button id="qb-water" class="qb-act-btn ${waterHot ? 'btn-water' : ''}" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''} title="挑水灌溉 (+24墒情)">
        ${icon('water-drop', { size: 13 })}
        <span>浇水</span>
      </button>`;

    if (cropPickerOpen) {
      cropPop = `
        <div class="quick-crop-pop" aria-label="快捷换种">
          ${unlockedCrops.map((c) => {
            const bd = computeCropYieldBreakdown(state, tile, c);
            const ideal = Array.isArray(c.idealSowTerms) && c.idealSowTerms.includes(state.termIndex);
            const winterLocked = winterNow && !c.isWinterHardy;
            const cls = [
              'qcrop-btn',
              tile.cropId === c.id ? 'active' : '',
              ideal && !winterLocked ? 'ideal' : '',
              winterLocked ? 'winter-locked' : ''
            ].filter(Boolean).join(' ');
            const badge = winterLocked
              ? '<em class="qcrop-badge winter">冬闲</em>'
              : ideal
              ? '<em class="qcrop-badge ideal">适期+15%</em>'
              : '';
            const fertSign = c.fertilityDelta > 0 ? `+${c.fertilityDelta}` : `${c.fertilityDelta}`;
            const fertCls = c.fertilityDelta > 0 ? 'pos' : 'neg';
            return `
              <button class="${cls}" style="--crop-color:${c.color || '#6b9454'}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}" ${winterLocked ? 'disabled' : ''}>
                <span class="qcrop-top">
                  <span class="qcrop-ico" aria-hidden="true">${icon(`crop-${c.id}`, { size: 14 })}</span>
                  <span class="qcrop-name">${c.shortName}</span>
                </span>
                ${badge ? `<span class="qcrop-badge-row">${badge}</span>` : ''}
                <span class="qcrop-meta tabular">
                  <span>预产${bd.total}</span>
                  <span class="qcrop-fert ${fertCls}">力${fertSign}</span>
                </span>
              </button>`;
          }).join('')}
        </div>`;
    }
  } else {
    const ops = [];
    if (canEnter) {
      ops.push(`<button id="btn-enter-interior" class="qb-act-btn btn-water" data-action="enter-interior" data-tile="${tile.id}">${icon('enter-door', { size: 14 })}<span>进室内</span></button>`);
    }
    if (tile.kind === 'dorm' && tile.fog === 'unlocked') {
      const ps = popSummary || {
        count: state.villagers.length,
        cap: state.villagers.length,
        vacant: 0,
        canRecruitNow: false,
        recruitCostGrain: 55,
        recruitOnCooldown: false
      };
      const recruitCost = ps.recruitCostGrain ?? 55;
      const canRecruit = Boolean(ps.canRecruitNow);
      const recruitBtnLabel = ps.vacant <= 0
        ? '床位已满'
        : ps.recruitOnCooldown
        ? '本节已招'
        : `招募(-${recruitCost}斤)`;
      ops.push(`<button id="qb-recruit" class="qb-act-btn ${canRecruit ? 'btn-green' : ''}" data-action="recruit-villager" data-tile="${tile.id}" ${!canRecruit ? 'disabled' : ''} title="花 ${recruitCost} 斤口粮立即招募 1 名新社员（每节气限 1 次）">${icon('workers', { size: 13 })}<span>${recruitBtnLabel}</span></button>`);
    }
    if (nextUp) {
      const canAfford = state.grain >= nextUp.costGrain && state.workpoints >= nextUp.costWorkpoints;
      ops.push(`<button id="btn-upgrade-building" class="qb-act-btn btn-primary" data-action="upgrade-building" data-tile="${tile.id}" ${canAfford ? '' : 'disabled'} title="需粮${nextUp.costGrain}·分${nextUp.costWorkpoints}">${icon('upgrade', { size: 14 })}<span class="tabular">升Lv.${nextUp.nextLevel}</span></button>`);
    }
    if (tile.kind === 'hq' && idleCount > 0) {
      ops.push(`<button class="qb-act-btn btn-primary" data-action="auto-assign">${icon('workers', { size: 14 })}<span class="tabular">全队派工(${idleCount})</span></button>`);
    }
    extraOps = ops.join('');
  }

  return `
    <div id="quick-bar" class="quick-bar ${enterAnim ? 'enter-anim' : ''}" aria-label="地块快捷操控">
      ${cropPop}
      <div class="qb-head">
        <div class="qb-title-group">
          <span class="qb-name">${shortName}</span>
          ${metaHtml}
        </div>
        <div class="qb-head-btns">
          ${canMove ? `<button id="qb-move-btn" class="qb-link-btn qb-move-btn" data-action="start-move" data-tile="${tile.id}" title="免费搬迁位置" aria-label="搬迁">${icon('move', { size: 13 })}<span>搬迁</span></button>` : ''}
          <button id="qb-detail-btn" class="qb-link-btn" data-action="open-detail" title="展开完整详情">${icon('detail', { size: 13 })}<span>详情</span></button>
          <button class="qb-close-btn" data-action="close-panel" title="关闭" aria-label="关闭">${icon('close', { size: 14 })}</button>
        </div>
      </div>
      ${synergyStripHtml}
      ${progHtml}
      <div class="qb-actions">
        ${laborCtrl}
        <div class="qb-extra">${extraOps}</div>
      </div>
    </div>`;
}

/**
 * 7. 3D 室外世界悬浮建筑名牌内部模板（#wtag-${tile.id}）
 */
export function renderWorldTagInnerHtml({ tile, shortName, stat, warn, canEnter, workers, mobile }) {
  const enterChip = canEnter
    ? `<span class="wt-enter" data-action="enter-interior" data-tile="${tile.id}" title="一键进入室内">${icon('enter-door', { size: 11 })}<span>${mobile ? '进' : '可进入'}</span></span>`
    : '';
  const workersChip = tile.maxWorkers > 0 && tile.fog !== 'shrouded'
    ? `<span class="wt-workers tabular">${icon('workers', { size: 11 })}<span>${workers}/${tile.maxWorkers}</span></span>`
    : '';

  return `<span class="wt-code">${tile.id}</span><span class="wt-name">${shortName}</span><span class="wt-stat tabular ${warn ? 'warn' : ''}">${stat}</span>${enterChip}${workersChip}`;
}

/**
 * 8. 3D 室内互动热点标注内部模板（#ihot-${i}）
 */
export function renderIndoorHotspotInnerHtml({ spot, ready, isAction }) {
  const icoName = getIndoorSpotIconName(spot);
  const badge = isAction
    ? (ready
      ? '<span class="wt-badge ready">可照料</span>'
      : `<span class="wt-badge done">${icon('check-seal', { size: 11 })}<span>已照料</span></span>`)
    : '';

  return `<span class="ihot-ico" aria-hidden="true">${icon(icoName, { size: 14 })}</span><span class="wt-name">${spot.label}</span>${badge}`;
}

/**
 * 9. 3D 社员悬停名牌（宣纸朱红微缩浮标，pointer-events: none，紧随鼠标/社员头顶上方）
 */
export function renderVillagerHoverTagHtml({
  villager,
  assignedTile = null,
  screenX = 0,
  screenY = 0
} = {}) {
  if (!villager) return '';
  const spec = getVillagerSpecialty(villager);
  const stars = spec ? Math.max(1, Math.min(MAX_STARS, spec.stars || 1)) : 0;
  const starsText = stars > 0 ? '★'.repeat(stars) : '';
  const isSick = (villager.sickTerms || 0) > 0;
  const stam = Math.round(villager.stamina ?? 100);
  const isLowStam = !isSick && stam < 28;

  let statusCls = 'idle';
  let statusText = isLowStam ? '待命·劳累' : '闲置待命';
  if (isSick) {
    statusCls = 'sick';
    statusText = `病休(${villager.sickTerms}节)`;
  } else if (assignedTile) {
    statusCls = isLowStam ? 'tired' : 'busy';
    statusText = `在岗·${stripParen(assignedTile.name)}${isLowStam ? '·乏' : ''}`;
  } else if (villager.assignedTileId) {
    statusCls = isLowStam ? 'tired' : 'busy';
    statusText = `在岗·${villager.assignedTileId}`;
  }

  const sx = Number.isFinite(screenX) ? screenX.toFixed(1) : '0';
  const sy = Number.isFinite(screenY) ? screenY.toFixed(1) : '0';
  const specHtml = spec && spec.def
    ? `<span class="vh-spec" style="--spec-c:${spec.def.color}"><span class="vh-spec-ico" aria-hidden="true">${spec.def.icon}</span><span>${escapeHtml(spec.name)}</span></span><span class="vh-stars tabular" aria-label="${stars}星">${starsText}</span>`
    : '';

  return `
    <div id="villager-hover-tag" class="villager-hover-tag status-${statusCls}" style="left:${sx}px;top:${sy}px;" role="tooltip" aria-hidden="true">
      <span class="vh-seal-dot" aria-hidden="true"></span>
      <span class="vh-name">${escapeHtml(villager.name || '社员')}</span>
      ${specHtml}
      <span class="vh-status ${statusCls}">${escapeHtml(statusText)}</span>
    </div>`;
}

/**
 * 10. 3D 场景点击社员弹出的轻量悬浮人物卡片（#villager-card，不阻断全屏，复用现有 data-action 委托）
 */
export function renderVillagerCardHtml({
  state = null,
  villager,
  assignedTile = null,
  selectedTile = null,
  selectedTileWorkersCount = null,
  mobile = false,
  enterAnim = false,
  voiceOffset = null
} = {}) {
  if (!villager) return '';

  const rosterMatch = findRosterEntryForVillager(villager);
  const tier = villager.tier || (rosterMatch && rosterMatch.tier) || 'strong';
  const tierLabel = VILLAGER_TIER_LABELS[tier] || '社员';
  const ageGroup = villager.ageGroup || (rosterMatch && rosterMatch.ageGroup) || (tier === 'elder' ? 'elder' : 'adult');
  const ageLabel = VILLAGER_AGE_LABELS[ageGroup] || '壮年';
  const roleLabel = villager.role || (rosterMatch && rosterMatch.role) || tierLabel;
  const bioText = villager.bio || (rosterMatch && rosterMatch.bio) || '';

  const spec = getVillagerSpecialty(villager);
  const stars = spec ? Math.max(1, Math.min(MAX_STARS, spec.stars || 1)) : 1;
  const isMaxStar = stars >= MAX_STARS;
  const starsText = `${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, MAX_STARS - stars))}`;
  const expPct = isMaxStar ? 100 : Math.max(0, Math.min(100, Math.round(((spec && spec.progress) || 0) * 100)));
  const expText = isMaxStar ? '满星' : `${spec ? spec.exp : 0}/${spec ? spec.need : 1}`;

  const isSick = (villager.sickTerms || 0) > 0;
  const stamPct = Math.max(0, Math.min(100, Math.round(villager.stamina ?? 100)));
  const stamZone = isSick ? 'sick' : stamPct < 28 ? 'low' : stamPct < 55 ? 'mid' : 'high';
  const wpFloor = Math.floor(villager.workpoints || 0);
  const effText = villager.efficiency != null ? `×${villager.efficiency}` : '';

  const dutyTile = assignedTile || (
    villager.assignedTileId && Array.isArray(state && state.tiles)
      ? state.tiles.find((t) => t.id === villager.assignedTileId) || null
      : null
  );
  const isAssigned = Boolean(dutyTile || villager.assignedTileId);

  let dutyCls = 'idle';
  let dutyLabel = '闲置待命';
  if (isSick) {
    dutyCls = 'sick';
    dutyLabel = `病休调养（余 ${villager.sickTerms} 节）`;
  } else if (dutyTile) {
    dutyCls = 'busy';
    dutyLabel = `在岗 · ${dutyTile.id} ${stripParen(dutyTile.name)}`;
  } else if (villager.assignedTileId) {
    dutyCls = 'busy';
    dutyLabel = `在岗 · ${villager.assignedTileId}`;
  }

  const selTile = selectedTile || (
    state && state.selectedTileId && Array.isArray(state.tiles)
      ? state.tiles.find((t) => t.id === state.selectedTileId) || null
      : null
  );
  const selWorkersCount = typeof selectedTileWorkersCount === 'number'
    ? selectedTileWorkersCount
    : (selTile && Array.isArray(state && state.villagers)
      ? state.villagers.filter((v) => v.assignedTileId === selTile.id).length
      : 0);
  const canAssignSelected = Boolean(
    selTile &&
    selTile.fog !== 'shrouded' &&
    (selTile.maxWorkers || 0) > 0 &&
    selWorkersCount < selTile.maxWorkers &&
    !isSick &&
    villager.assignedTileId !== selTile.id
  );

  const specRowHtml = spec && spec.def
    ? `
      <div class="vc-spec-row">
        <span class="vc-spec-badge" style="--spec-c:${spec.def.color}" title="${escapeHtml(`${spec.name}（${spec.def.effectLabel}）· ${spec.def.desc}`)}">
          <span class="vc-spec-ico" aria-hidden="true">${spec.def.icon}</span>
          <span>${escapeHtml(spec.name)}</span>
        </span>
        <span class="vc-spec-stars tabular" title="${escapeHtml(`${stars}星·${spec.title}，系数 ×${spec.mult.toFixed(2)}`)}">${starsText}</span>
        <div class="vc-spec-exp-wrap" title="${escapeHtml(isMaxStar ? '已达 5 星满级熟练度' : `对口岗位每干满 1 节气 +1 经验（${expText}）`)}">
          <div class="vc-spec-exp-track"><div class="vc-spec-exp-fill ${isMaxStar ? 'maxed' : ''}" style="width:${expPct}%"></div></div>
          <span class="vc-spec-exp-val tabular">${expText}</span>
        </div>
      </div>`
    : '';

  const actionBtns = [];
  if (isAssigned) {
    actionBtns.push(
      `<button id="vc-btn-unassign" class="vc-act-btn btn-primary" data-action="unassign" data-villager="${escapeHtml(villager.id)}">${icon('zoom-out', { size: 13 })}<span>调回休整</span></button>`
    );
    if (canAssignSelected) {
      actionBtns.push(
        `<button id="vc-btn-assign" class="vc-act-btn" data-action="assign" data-villager="${escapeHtml(villager.id)}" data-tile="${escapeHtml(selTile.id)}">${icon('workers', { size: 13 })}<span>调往 ${escapeHtml(selTile.id)}</span></button>`
      );
    }
    actionBtns.push(
      `<button id="vc-btn-ledger" class="vc-act-btn" data-action="open-drawer" data-drawer="ledger">${icon('tab-ledger', { size: 13 })}<span>打开账本</span></button>`
    );
  } else {
    if (canAssignSelected) {
      actionBtns.push(
        `<button id="vc-btn-assign" class="vc-act-btn btn-green" data-action="assign" data-villager="${escapeHtml(villager.id)}" data-tile="${escapeHtml(selTile.id)}">${icon('workers', { size: 13 })}<span>派往 ${escapeHtml(selTile.id)} ${escapeHtml(stripParen(selTile.name))}</span></button>`
      );
      actionBtns.push(
        `<button id="vc-btn-ledger" class="vc-act-btn" data-action="open-drawer" data-drawer="ledger">${icon('tab-ledger', { size: 13 })}<span>打开账本派工</span></button>`
      );
    } else {
      actionBtns.push(
        `<button id="vc-btn-ledger" class="vc-act-btn btn-primary" data-action="open-drawer" data-drawer="ledger">${icon('tab-ledger', { size: 13 })}<span>打开账本派工</span></button>`
      );
    }
  }
  actionBtns.push(
    `<button id="vc-btn-close" class="vc-act-btn vc-act-close" data-action="close-villager-card"><span>关闭</span></button>`
  );

  const portraitSvg = renderVillagerPortraitSvg(villager, {
    size: mobile ? 52 : 58,
    className: 'vc-portrait-svg'
  });

  const resolvedVoiceOffset = typeof voiceOffset === 'number' && Number.isFinite(voiceOffset)
    ? Math.max(0, Math.trunc(voiceOffset))
    : getVillagerVoiceOffset(villager);
  const voice = pickVillagerVoice(villager, state, resolvedVoiceOffset);
  const voiceAccent = VOICE_MOOD_COLORS[voice.mood] || VOICE_MOOD_COLORS.steady;
  const voiceHtml = `
      <button type="button" id="vc-voice-btn" class="vc-voice-bar mood-${escapeHtml(voice.mood)}" data-villager-voice-next="${escapeHtml(villager.id)}" data-voice-offset="${resolvedVoiceOffset}" title="点击换一句节气心声" aria-label="节气心声：${escapeHtml(voice.quote)}，点击切换下一句" style="display:flex;align-items:flex-start;gap:6px;width:100%;padding:5px 8px;border:1px solid #8a724f38;border-left:3px solid ${voiceAccent};border-radius:8px;background:#f5ecda;color:#2b2116;text-align:left;cursor:pointer;font:inherit;line-height:1.38;">
        <span class="vc-voice-tag" style="flex-shrink:0;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:999px;background:${voiceAccent}1a;color:${voiceAccent};margin-top:1px;">${escapeHtml(voice.tag)}</span>
        <span class="vc-voice-quote" style="flex:1;min-width:0;font-size:12px;">“${escapeHtml(voice.quote)}”</span>
        <span class="vc-voice-next" aria-hidden="true" style="flex-shrink:0;font-size:10.5px;color:#7a6448;opacity:.82;margin-top:1px;">换一句↻</span>
      </button>`;

  const cardCls = [
    'villager-card',
    enterAnim ? 'enter-anim' : '',
    stamZone === 'sick' ? 'is-sick' : stamZone === 'low' ? 'is-low-stam' : ''
  ].filter(Boolean).join(' ');

  return `
    <div id="villager-card" class="${cardCls}" data-villager-id="${escapeHtml(villager.id)}" role="region" aria-label="社员人物卡片 · ${escapeHtml(villager.name || '社员')}">
      <div class="vc-head">
        <div class="vc-portrait-frame tier-${escapeHtml(tier)}" aria-hidden="true">
          ${portraitSvg}
        </div>
        <div class="vc-identity">
          <div class="vc-title-row">
            <strong class="vc-name">${escapeHtml(villager.name || '社员')}</strong>
            <span class="vc-role-pill tier-${escapeHtml(tier)}">${escapeHtml(roleLabel)}</span>
            <span class="vc-age-pill">${escapeHtml(ageLabel)}</span>
            ${effText ? `<span class="vc-eff tabular" title="劳动效率">${effText}</span>` : ''}
          </div>
          ${specRowHtml}
          ${bioText ? `<p class="vc-bio" title="${escapeHtml(bioText)}">${escapeHtml(bioText)}</p>` : ''}
        </div>
        <button id="vc-btn-close-x" class="vc-close-btn" data-action="close-villager-card" title="关闭" aria-label="关闭">${icon('close', { size: 14 })}</button>
      </div>
      <div class="vc-metrics">
        <div class="vc-stam-wrap" title="当前体力">
          <span class="vc-metric-k">体力</span>
          <div class="vc-stam-track"><div class="vc-stam-fill ${stamZone}" style="width:${isSick ? 100 : stamPct}%"></div></div>
          <span class="vc-stam-val tabular ${stamZone}">${isSick ? `${icon('status-sick', { size: 11 })}病休` : `${stamPct}%`}</span>
        </div>
        <div class="vc-meta-pills">
          <span class="vc-duty-pill ${dutyCls}">${escapeHtml(dutyLabel)}</span>
          <span class="vc-wp-pill tabular" title="累计工分">${icon('workpoints', { size: 11 })}<span>${wpFloor}分</span></span>
        </div>
      </div>${voiceHtml}
      <div class="vc-actions">
        ${actionBtns.join('')}
      </div>
    </div>`;
}

