import * as THREE from 'three';
import { createInitialState } from '../data/initialState.js';
import { getSolarTerm, DAYS_PER_TERM } from '../data/solarTerms.js';
import { CROPS, getUnlockedCrops } from '../data/crops.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { STAGE1_EVENTS } from '../data/events.js';
import {
  tickDay,
  getTileWorkers,
  getIdleVillagers,
  getMilestones,
  getGuideStep,
  hasTech,
  assignVillager,
  unassignVillager,
  quickAssignToTile,
  quickUnassignFromTile,
  fillTileWorkers,
  autoAssignIdleVillagers,
  plantCrop,
  applyManure,
  emergencyWater,
  startLaborContest,
  researchTech,
  getNextBuildingUpgrade,
  upgradeBuilding,
  performIndoorAction,
  resolveEventChoice
} from '../engine/simulation.js';
import { FarmWorld3D } from '../world3d/Engine3D.js';
import { NODE_WORLD_POS, getTerrainHeight } from '../world3d/TerrainAndFoliage.js';

const SAVE_KEY = 'farm_chronicles_three_v1';
const isMobileViewport = () => window.innerWidth <= 768;

let state = loadState();
let openDrawer = null;
// 两级渐进式面板：'none'（全屏欣赏村庄） -> 'quick'（轻量底部快捷栏，1键派工/换种/进室内） -> 'detail'（按需展开完整卡片）
let panelMode = 'none';
let cropPickerOpen = false;
let guideCollapsed = isMobileViewport();
let touchMode = 'pan'; // 'pan' | 'orbit'（手机单指模式切换）
let world3d = null;
let worldDirty = true;
let lastHudKey = '';

const hasSelection = () => panelMode !== 'none';

function haptic(ms = 10) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // ignore unsupported environments
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.tiles && p.villagers) {
        if (!p.buildingLevels) p.buildingLevels = { A1: 1, A2: 1, A3: 1, D2: 1 };
        if (!p.indoorCooldowns) p.indoorCooldowns = {};
        return p;
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialState();
}

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function markDirty() {
  worldDirty = true;
}

function handleInteriorAction(act) {
  if (!act) return;
  haptic(12);
  if (act.kind === 'open_drawer') {
    openDrawer = act.drawer;
    panelMode = 'none';
    cropPickerOpen = false;
  } else if (act.kind === 'upgrade_building') {
    upgradeBuilding(state, act.tileId);
    markDirty();
  } else {
    performIndoorAction(state, act.kind, act.tileId);
    markDirty();
  }
  saveState();
  renderHud(true);
}

function initThreeWorld() {
  const canvas = document.getElementById('canvas3d');
  world3d = new FarmWorld3D(canvas, {
    onSelectTile(tileId) {
      haptic(8);
      state.selectedTileId = tileId;
      panelMode = 'quick';
      cropPickerOpen = false;
      openDrawer = null;
      markDirty();
      renderHud(true);
    },
    onClearSelect() {
      if (panelMode !== 'none' || openDrawer) {
        panelMode = 'none';
        cropPickerOpen = false;
        openDrawer = null;
        markDirty();
        renderHud(true);
      }
    },
    onInteriorAction(act) {
      handleInteriorAction(act);
    }
  });
  world3d.syncWorld(state, hasSelection());
  worldDirty = false;

  let prevTs = performance.now();
  function animate(ts) {
    const dt = Math.min(0.05, (ts - prevTs) * 0.001);
    prevTs = ts;
    if (worldDirty) {
      world3d.syncWorld(state, hasSelection());
      worldDirty = false;
    }
    world3d.renderFrame(ts * 0.001, dt);
    updateFloatingLabels();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}

function getShortStatus(tile) {
  if (tile.fog === 'shrouded') return '未探';
  if (tile.fog === 'preview') return `${Math.round((tile.projectProgress / tile.projectRequired) * 100)}%`;
  if (tile.kind === 'field') {
    if (tile.moisture < 32) return '缺水!';
    const c = tile.cropId ? CROPS[tile.cropId] : null;
    return c ? `${c.shortName} ${Math.round(tile.cropProgress)}%` : `地力${Math.round(tile.fertility)}`;
  }
  if (tile.kind === 'livestock') return `Lv.${state.buildingLevels.A3 || 1}`;
  if (tile.kind === 'self_plot') return state.selfPlotPausedTerms > 0 ? '暂缓' : `${Math.round(tile.harvestProgress)}%`;
  if (tile.kind === 'canal') return '通水';
  if (tile.kind === 'research') return `Lv.${state.buildingLevels.D2 || 1}`;
  if (tile.kind === 'outpost') return '驿口';
  if (tile.kind === 'granary') return `${Math.floor(state.grain)}斤`;
  return `Lv.${state.buildingLevels.A1 || 1}`;
}

function updateFloatingLabels() {
  if (!world3d) return;
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;

  const mobile = isMobileViewport();

  if (world3d.mode === 'interior') {
    const spots = world3d.interiorHotspots || [];
    const sigAll = `in|${world3d.interiorTileId}|${spots.map((s) => s.label).join('|')}`;
    if (wrap.dataset.modeSig !== sigAll) {
      wrap.dataset.modeSig = sigAll;
      wrap.innerHTML = spots.map((sp, i) => `
        <button class="world-tag interior-tag" id="ihot-${i}" data-action="interior-hot" data-idx="${i}">
          <span class="wt-name">${sp.label}</span>
        </button>`).join('');
    }
    spots.forEach((sp, i) => {
      const el = document.getElementById(`ihot-${i}`);
      if (!el) return;
      const scr = world3d.projectToScreen(sp.pos);
      if (!scr) {
        el.style.display = 'none';
      } else {
        el.style.display = 'inline-flex';
        const padX = mobile ? 92 : 76;
        const minY = mobile ? 176 : 110;
        const maxY = window.innerHeight - (mobile ? 104 : 90);
        el.style.left = `${Math.max(padX, Math.min(window.innerWidth - padX, scr.x)).toFixed(1)}px`;
        el.style.top = `${Math.max(minY, Math.min(maxY, scr.y)).toFixed(1)}px`;
      }
    });
    return;
  }

  if (wrap.dataset.modeSig !== 'outdoor') {
    wrap.dataset.modeSig = 'outdoor';
    wrap.innerHTML = state.tiles.map((t) => `<div class="world-tag" id="wtag-${t.id}" data-action="select-tile" data-tile="${t.id}"></div>`).join('');
  }

  const minOutY = mobile ? 160 : 70;
  const maxOutY = window.innerHeight - (mobile ? 88 : 50);
  for (const tile of state.tiles) {
    const el = document.getElementById(`wtag-${tile.id}`);
    if (!el) continue;
    const pos = NODE_WORLD_POS[tile.id];
    const baseY = getTerrainHeight(pos.x, pos.z);
    const scr = world3d.projectToScreen(new THREE.Vector3(pos.x, baseY + pos.labelY, pos.z));
    if (!scr || scr.x < -50 || scr.x > window.innerWidth + 50 || scr.y < minOutY || scr.y > maxOutY) {
      el.style.display = 'none';
      continue;
    }
    el.style.display = 'inline-flex';
    el.style.left = `${scr.x.toFixed(1)}px`;
    el.style.top = `${scr.y.toFixed(1)}px`;

    const sel = state.selectedTileId === tile.id && hasSelection();
    const workers = getTileWorkers(state, tile.id).length;
    const stat = getShortStatus(tile);
    const warn = tile.fog === 'unlocked' && tile.kind === 'field' && (tile.moisture < 32 || tile.fertility < 45);
    const shortName = tile.name.replace(/（.*）/, '');
    const canEnter = pos.enterable && tile.fog === 'unlocked';
    const sig = `${mobile}|${sel}|${tile.fog}|${shortName}|${stat}|${workers}|${canEnter}`;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.className = `world-tag fog-${tile.fog} ${sel ? 'selected' : ''}`;
      el.innerHTML = `<span class="wt-code">${tile.id}</span><span class="wt-name">${shortName}</span><span class="wt-stat ${warn ? 'warn' : ''}">${stat}</span>${canEnter ? `<span class="wt-enter" data-action="enter-interior" data-tile="${tile.id}" title="一键进入室内">${mobile ? '进' : '可进入'}</span>` : ''}${tile.maxWorkers > 0 && tile.fog !== 'shrouded' ? `<span class="wt-workers">${workers}/${tile.maxWorkers}</span>` : ''}`;
    }
  }
}

function renderQuickBar() {
  if (panelMode !== 'quick' || (world3d && world3d.mode === 'interior')) return '';
  const tile = state.tiles.find((t) => t.id === state.selectedTileId);
  if (!tile) return '';

  const pos = NODE_WORLD_POS[tile.id];
  const workers = getTileWorkers(state, tile.id);
  const idleCount = getIdleVillagers(state).length;
  const shortName = tile.name.replace(/（.*）/, '');
  const canEnter = pos && pos.enterable && tile.fog === 'unlocked';
  const nextUp = tile.fog === 'unlocked' ? getNextBuildingUpgrade(state, tile.id) : null;
  const curLv = (state.buildingLevels && state.buildingLevels[tile.id]) || 1;
  const unlockedCrops = getUnlockedCrops(state.techs);

  // 顶行紧凑状态胶囊（一眼看懂核心数值，不弹大卡）
  let metaHtml = '';
  if (tile.fog === 'shrouded') {
    metaHtml = `<span class="qb-pill">未探索</span>`;
  } else if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    metaHtml = `<span class="qb-pill accent">${tile.projectName} ${pct}%</span><span class="qb-pill">耗粮${tile.projectGrainCost}</span>`;
  } else if (tile.kind === 'field') {
    const fertWarn = tile.fertility < 48 ? 'warn' : '';
    const waterWarn = tile.moisture < 36 ? 'warn' : '';
    metaHtml = `<span class="qb-pill ${fertWarn}">地力 ${Math.round(tile.fertility)}</span><span class="qb-pill ${waterWarn}">墒情 ${Math.round(tile.moisture)}${tile.irrigated ? '·渠' : ''}</span>`;
  } else if (tile.kind === 'livestock') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span><span class="qb-pill">牛${tile.oxHealth}% · 肥${Math.round(tile.manureProgress)}%</span>`;
  } else if (tile.kind === 'self_plot') {
    metaHtml = `<span class="qb-pill">自留收成 ${Math.round(tile.harvestProgress)}%</span>`;
  } else if (tile.kind === 'granary') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span><span class="qb-pill">存粮 ${Math.floor(state.grain)}斤</span>`;
  } else if (tile.kind === 'research' || tile.kind === 'hq') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span>`;
  }

  // 主操作行：左「劳力 - / 人数 / + / 满」，右「该地块最高频 1-2 个直达按钮」
  let laborCtrl = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const full = workers.length >= tile.maxWorkers;
    const canFill = !full && idleCount > 0;
    laborCtrl = `
      <div class="qb-stepper" aria-label="快捷派工">
        <button id="qb-minus" class="qb-step-btn" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''} title="调回一人">－</button>
        <span class="qb-step-val tabular">${workers.length}/${tile.maxWorkers}人</span>
        <button id="qb-plus" class="qb-step-btn ${canFill ? 'primary' : ''}" data-action="quick-assign" data-tile="${tile.id}" ${full || idleCount === 0 ? 'disabled' : ''} title="派驻一人">＋</button>
        ${canFill && tile.maxWorkers - workers.length > 1 ? `<button id="qb-fill" class="qb-chip-btn" data-action="fill-tile" data-tile="${tile.id}" title="一键派满">满员</button>` : ''}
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
    const cropLabel = crop ? `${crop.shortName} ${Math.round(tile.cropProgress)}%` : '选种';
    const fertHot = tile.fertility < 55 && state.manure > 0;
    const waterHot = tile.moisture < 42 && workers.length > 0;
    extraOps = `
      <button id="qb-crop-toggle" class="qb-act-btn ${cropPickerOpen ? 'active' : ''}" data-action="toggle-crop-picker" title="快捷换种">${cropLabel} ▾</button>
      <button id="qb-manure" class="qb-act-btn ${fertHot ? 'btn-green' : ''}" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''}>肥(${state.manure})</button>
      <button id="qb-water" class="qb-act-btn ${waterHot ? 'btn-water' : ''}" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>浇水</button>`;

    if (cropPickerOpen) {
      cropPop = `
        <div class="quick-crop-pop" aria-label="快捷换种">
          ${unlockedCrops.map((c) => `
            <button class="qcrop-btn ${tile.cropId === c.id ? 'active' : ''}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}">
              <span>${c.shortName}</span>
              <small>产${c.baseYield} · 力${c.fertilityDelta > 0 ? '+' + c.fertilityDelta : c.fertilityDelta}</small>
            </button>`).join('')}
        </div>`;
    }
  } else {
    const ops = [];
    if (canEnter) {
      ops.push(`<button id="btn-enter-interior" class="qb-act-btn btn-water" data-action="enter-interior" data-tile="${tile.id}">进室内</button>`);
    }
    if (nextUp) {
      const canAfford = state.grain >= nextUp.costGrain && state.workpoints >= nextUp.costWorkpoints;
      ops.push(`<button id="btn-upgrade-building" class="qb-act-btn btn-primary" data-action="upgrade-building" data-tile="${tile.id}" ${canAfford ? '' : 'disabled'} title="需粮${nextUp.costGrain}·分${nextUp.costWorkpoints}">升Lv.${nextUp.nextLevel}</button>`);
    }
    if (tile.kind === 'hq' && idleCount > 0) {
      ops.push(`<button class="qb-act-btn btn-primary" data-action="auto-assign">全队派工(${idleCount})</button>`);
    }
    extraOps = ops.join('');
  }

  return `
    <div id="quick-bar" class="quick-bar" aria-label="地块快捷操控">
      ${cropPop}
      <div class="qb-head">
        <div class="qb-title-group">
          <span class="qb-name">${shortName}</span>
          ${metaHtml}
        </div>
        <div class="qb-head-btns">
          <button id="qb-detail-btn" class="qb-link-btn" data-action="open-detail">详情</button>
          <button class="qb-close-btn" data-action="close-panel" title="关闭">×</button>
        </div>
      </div>
      <div class="qb-actions">
        ${laborCtrl}
        <div class="qb-extra">${extraOps}</div>
      </div>
    </div>`;
}

function renderInspector() {
  if (panelMode !== 'detail' || (world3d && world3d.mode === 'interior')) return '';
  const tile = state.tiles.find((t) => t.id === state.selectedTileId) || state.tiles[0];
  const pos = NODE_WORLD_POS[tile.id];
  const workers = getTileWorkers(state, tile.id);
  const unlockedCrops = getUnlockedCrops(state.techs);
  const term = getSolarTerm(state.termIndex);
  const canEnter = pos && pos.enterable && tile.fog === 'unlocked';
  const nextUp = tile.fog === 'unlocked' ? getNextBuildingUpgrade(state, tile.id) : null;
  const curLv = (state.buildingLevels && state.buildingLevels[tile.id]) || 1;
  const kicker = tile.kind === 'livestock' ? '牧场饲养日志' : tile.kind === 'research' ? '科技屋试验簿' : tile.fog === 'preview' ? '勘探工程簿' : '农活日记页';

  let body = '';
  if (tile.fog === 'shrouded') {
    const cond = tile.requiresTile
      ? `需先疏通地图节点「${tile.requiresTile}」`
      : tile.requiresEvent
      ? '开垦至 3 块熟田或 1966 年惊蛰触发「修梯田运动」后显露'
      : `需累计拥有至少 ${tile.requiresUnlockedFields} 块熟田`;
    body = `<div class="stat-box"><div class="stat-top"><span>驱雾前置条件</span></div><div>${cond}</div></div>`;
  } else if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    body = `
      <div class="stat-box">
        <div class="stat-top"><span>${tile.projectName}</span><span class="stat-v tabular">${pct}%</span></div>
        <div class="mini-track" style="height:7px"><div class="mini-fill project" style="width:${pct}%"></div></div>
      </div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-top"><span>预计耗粮</span><span class="stat-v tabular">${tile.projectGrainCost} 斤</span></div></div>
        <div class="stat-box"><div class="stat-top"><span>落成变为</span><span class="stat-v">${tile.unlockTargetName.replace(/（.*）/, '')}</span></div></div>
      </div>`;
  } else if (tile.kind === 'field') {
    const crop = tile.cropId ? CROPS[tile.cropId] : null;
    body = `
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-top"><span>土壤地力</span><span class="stat-v tabular">${Math.round(tile.fertility)}</span></div>
          <div class="mini-track"><div class="mini-fill fert" style="width:${Math.round(tile.fertility)}%"></div></div>
        </div>
        <div class="stat-box">
          <div class="stat-top"><span>墒情 ${tile.irrigated ? '· 渠灌' : ''}</span><span class="stat-v tabular">${Math.round(tile.moisture)}</span></div>
          <div class="mini-track"><div class="mini-fill water" style="width:${Math.round(tile.moisture)}%"></div></div>
        </div>
      </div>
      <div>
        <div class="stat-top" style="margin-bottom:5px"><span>${crop ? crop.name : '休耕待播'}</span><span class="stat-v tabular">${crop ? Math.round(tile.cropProgress) + '%' : ''}</span></div>
        ${crop ? `<div class="mini-track" style="height:6px;margin-bottom:7px"><div class="mini-fill crop" style="width:${Math.round(tile.cropProgress)}%"></div></div>` : ''}
        <div class="crop-grid">
          ${unlockedCrops.map((c) => `
            <button class="crop-btn ${tile.cropId === c.id ? 'active' : ''}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}">
              <span class="crop-n">${c.shortName}</span>
              <span class="crop-m">产${c.baseYield} | 地力${c.fertilityDelta > 0 ? '+' + c.fertilityDelta : c.fertilityDelta}</span>
            </button>`).join('')}
        </div>
      </div>
      <div class="row-wrap">
        <button class="btn-green btn-sm" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''}>施农家肥 (+18 / 剩${state.manure})</button>
        <button class="btn-water btn-sm" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>挑水灌溉 (+24)</button>
      </div>`;
  } else if (tile.kind === 'livestock') {
    body = `<div class="stat-grid"><div class="stat-box"><div class="stat-top"><span>黄牛健康</span><span class="stat-v tabular">${tile.oxHealth}%</span></div></div><div class="stat-box"><div class="stat-top"><span>沤肥进度</span><span class="stat-v tabular">${Math.round(tile.manureProgress)}%</span></div></div></div>`;
  } else if (tile.kind === 'self_plot') {
    body = `<div class="stat-box"><div class="stat-top"><span>自留地收成</span><span class="stat-v tabular">${Math.round(tile.harvestProgress)}%</span></div><div class="mini-track"><div class="mini-fill crop" style="width:${Math.round(tile.harvestProgress)}%"></div></div></div>`;
  } else if (tile.kind === 'research') {
    body = `<div class="stat-box">点击上方进入 <strong>科技屋 3D 室内场景</strong>，或在底栏「农技」研发矮秆小麦与三系杂交水稻。</div>`;
  } else if (tile.kind === 'hq') {
    body = `<div class="stat-box"><strong>${term.name}农谚：</strong>${term.proverb}</div><div class="row-wrap"><button class="btn-sm" data-action="toggle-autopause">事件自动暂停：${state.autoPause ? '开' : '关'}</button><button class="btn-sm" data-action="reset">重新开局</button></div>`;
  }

  let buildingOps = '';
  if (canEnter || nextUp) {
    const canAffordUp = nextUp && state.grain >= nextUp.costGrain && state.workpoints >= nextUp.costWorkpoints;
    buildingOps = `
      <div class="building-ops-box">
        ${canEnter ? `<button id="btn-enter-interior" class="btn-water" style="width:100%" data-action="enter-interior" data-tile="${tile.id}">进入「${tile.name.replace(/（.*）/, '')}」独立 3D 室内</button>` : ''}
        ${nextUp ? `
          <div class="upgrade-card">
            <div class="stat-top"><span class="stat-v">升级 3D 形态：Lv.${curLv} → Lv.${nextUp.nextLevel}</span><span class="tabular">粮${nextUp.costGrain} · 分${nextUp.costWorkpoints}</span></div>
            <div style="font-size:11.5px;color:var(--ink-2)">${nextUp.name}：${nextUp.desc}</div>
            <button id="btn-upgrade-building" class="btn-primary btn-sm" data-action="upgrade-building" data-tile="${tile.id}" ${canAffordUp ? '' : 'disabled'}>扩建蜕变至 Lv.${nextUp.nextLevel}</button>
          </div>` : canEnter ? `<div style="font-size:11.5px;color:var(--green);font-weight:700">✓ 已蜕变为最高级 Lv.3 现代 3D 建筑形态</div>` : ''}
      </div>`;
  }

  let labor = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const canC = !state.contest.active && state.contest.cooldownTerms === 0 && workers.length > 0;
    labor = `
      <div style="border-top:1px dashed var(--glass-border);padding-top:9px;display:flex;flex-direction:column;gap:7px">
        <div class="stat-top"><span>劳力派驻（工分池）</span><span class="stat-v tabular">${workers.length}/${tile.maxWorkers}人</span></div>
        <div class="row-wrap">
          ${workers.length ? workers.map((w) => `<span class="w-pill">${w.name}·体${Math.round(w.stamina)}<button data-action="unassign" data-villager="${w.id}">×</button></span>`).join('') : '<span style="font-size:11.5px;color:var(--ink-muted)">暂未派驻社员</span>'}
        </div>
        <div class="row-wrap">
          <button id="btn-quick-assign" class="btn-primary btn-sm" data-action="quick-assign" data-tile="${tile.id}" ${workers.length >= tile.maxWorkers ? 'disabled' : ''}>+ 速派社员</button>
          <button class="btn-sm" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>- 调回一人</button>
          <button class="btn-sm" data-action="contest" data-tile="${tile.id}" ${canC ? '' : 'disabled'}>${state.contest.active && state.contest.targetTileId === tile.id ? '竞赛中' : state.contest.cooldownTerms > 0 ? `冷却(${state.contest.cooldownTerms})` : '插红旗竞赛'}</button>
        </div>
      </div>`;
  }

  return `
    <aside class="inspector-card" aria-label="建筑与农活详情">
      <div class="sheet-handle"></div>
      <div class="insp-head">
        <div>
          <div class="insp-kicker">${kicker} · ${term.name}</div>
          <h2 class="insp-title">${tile.id} · ${tile.name}</h2>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="qb-link-btn" data-action="back-quick" title="切回快捷条">精简</button>
          <button class="insp-close" data-action="close-panel" title="收起面板">×</button>
        </div>
      </div>
      <div class="diary-note">“${tile.diaryNote}”</div>
      ${buildingOps}
      ${body}
      ${labor}
    </aside>`;
}

function renderDrawer() {
  if (!openDrawer) return '';
  const selectedTile = state.tiles.find((t) => t.id === state.selectedTileId);
  let title = '';
  let content = '';

  if (openDrawer === 'ledger') {
    title = '生产大队账本 · 10 名社员工分池';
    content = `<div class="card-grid">${state.villagers.map((v) => {
      const as = v.assignedTileId ? state.tiles.find((t) => t.id === v.assignedTileId) : null;
      const canAs = selectedTile && selectedTile.fog !== 'shrouded' && selectedTile.maxWorkers > 0 && v.sickTerms <= 0 && v.assignedTileId !== selectedTile.id;
      return `
        <div class="sub-card ${v.sickTerms > 0 ? 'sick' : ''}">
          <div class="stat-top"><span class="stat-v">${v.name}</span><span>${v.role}</span></div>
          <div class="mini-track"><div class="mini-fill ${v.stamina < 30 ? 'project' : 'crop'}" style="width:${Math.round(v.stamina)}%"></div></div>
          <div class="stat-top"><span>${v.sickTerms > 0 ? '病休中' : as ? `在岗：${as.id} ${as.name.replace(/（.*）/, '')}` : '村口闲置'}</span><span class="tabular">${Math.floor(v.workpoints)}分</span></div>
          <div class="row-wrap">
            ${canAs ? `<button class="btn-sm" data-action="assign" data-villager="${v.id}" data-tile="${selectedTile.id}">派往 ${selectedTile.id}</button>` : ''}
            ${as ? `<button class="btn-sm" data-action="unassign" data-villager="${v.id}">调回</button>` : ''}
          </div>
        </div>`;
    }).join('')}</div>`;
  } else if (openDrawer === 'contest') {
    title = '全队劳动竞赛 & 流动红旗（方案 C）';
    const eligible = state.tiles.filter((t) => t.fog !== 'shrouded' && t.maxWorkers > 0 && getTileWorkers(state, t.id).length > 0);
    const canStart = !state.contest.active && state.contest.cooldownTerms === 0;
    content = `
      <div class="stat-grid">
        <div class="sub-card">
          <div class="stat-top"><span class="stat-v">发起劳动竞赛</span><span>${state.contest.active ? `进行中(${state.contest.remainingTerms}节气)` : state.contest.cooldownTerms > 0 ? `冷却(${state.contest.cooldownTerms})` : '就绪'}</span></div>
          <div style="font-size:12px;color:var(--ink-2)">目标地块 <strong>效率 +35%、工分 +20%</strong>（持续 2 节气），体力消耗 +40%、口粮消耗 +15%。</div>
          <div class="row-wrap">
            ${eligible.length ? eligible.map((t) => `<button class="btn-primary btn-sm" data-action="contest" data-tile="${t.id}" ${canStart ? '' : 'disabled'}>${t.id} ${t.name.replace(/（.*）/, '')} 插红旗</button>`).join('') : '<span style="color:var(--ink-muted)">请先派驻社员</span>'}
          </div>
        </div>
        <div class="sub-card">
          <div class="stat-top"><span class="stat-v">流动红旗（秋分/大寒）</span><span class="stat-v">已获 ${state.redFlags} 面</span></div>
          <div style="font-size:12px;color:var(--ink-2);line-height:1.65">
            • 存粮 ≥ ${state.grainWarningLine} 斤（当前 ${Math.floor(state.grain)}）<br/>
            • 本季工分 ≥ 160（当前 ${Math.floor(state.seasonWorkpoints)}）<br/>
            • 全员无病倒（${state.hadSickThisSeason ? '有病倒' : '全员健康'}）
          </div>
        </div>
      </div>`;
  } else if (openDrawer === 'tech') {
    title = `土法农技与良种革命（${state.techs.length}/${STAGE1_TECHS.length}）`;
    content = `<div class="card-grid">${STAGE1_TECHS.map((tech) => {
      const done = hasTech(state, tech.id);
      const rt = tech.requiresTile ? state.tiles.find((t) => t.id === tech.requiresTile) : null;
      const tok = !rt || rt.fog === 'unlocked';
      const tk = !tech.requiresTech || hasTech(state, tech.requiresTech);
      const buy = !done && tok && tk && state.grain >= tech.costGrain && state.workpoints >= tech.costWorkpoints;
      const lm = !tok ? `需解锁 ${rt.id}` : !tk ? '需前置良种' : '';
      return `
        <div class="sub-card ${done ? 'done' : ''}">
          <div style="font-size:10.5px;color:var(--gold);font-weight:700">${tech.branch} · ${tech.eraHint}</div>
          <div style="font-family:var(--font-serif);font-weight:700;font-size:13.5px">${tech.name}</div>
          <div style="font-size:11.5px;color:var(--ink-2)">${tech.effectText}</div>
          <div class="stat-top" style="margin-top:auto;padding-top:4px">
            <span class="tabular">${done ? '已生效' : `粮${tech.costGrain} · 分${tech.costWorkpoints}`}</span>
            ${done ? '<span style="color:var(--green);font-weight:700">✓</span>' : `<button class="btn-primary btn-sm" data-action="tech" data-tech="${tech.id}" ${buy ? '' : 'disabled'}>${lm || '研发'}</button>`}
          </div>
        </div>`;
    }).join('')}</div>`;
  } else {
    title = '青禾村志 · 第一阶段跃迁里程碑';
    const ms = getMilestones(state);
    content = `
      <div class="card-grid" style="margin-bottom:10px">
        ${ms.map((m) => `<div class="sub-card ${m.done ? 'done' : ''}"><div class="stat-v">${m.done ? '✓ ' : '○ '}${m.title}</div><div style="font-size:11.5px;color:var(--ink-2)">${m.detail}</div></div>`).join('')}
      </div>
      <div>
        ${state.chronicle.slice(0, 12).map((c) => `<div class="chronicle-item"><strong style="color:var(--red)">${c.stamp} · ${c.title}</strong><div>${c.text}</div></div>`).join('')}
      </div>`;
  }

  return `
    <section class="hud-drawer" aria-label="${title}">
      <div class="sheet-handle"></div>
      <div class="drawer-head">
        <span class="drawer-title">${title}</span>
        <button class="insp-close" data-action="close-drawer">×</button>
      </div>
      ${content}
    </section>`;
}

function renderModal() {
  if (!state.activeModal) return '';
  const { kind, payload: p } = state.activeModal;
  if (kind === 'event') {
    const ev = STAGE1_EVENTS[p.eventId];
    return `<div class="modal-backdrop"><div class="modal-sheet"><span class="modal-type">${ev.type}</span><h2 class="modal-title">${ev.title}</h2><div style="font-size:12px;color:var(--ink-muted)">汇报人：${ev.speaker}</div><div class="modal-body">${ev.desc}</div><div style="display:flex;flex-direction:column;gap:8px">${ev.choices.map((c) => `<button class="choice-btn" data-action="resolve" data-choice="${c.id}"><strong style="font-size:13px">${c.label}</strong><span style="font-size:11.5px;color:var(--ink-2)">${c.hint}</span></button>`).join('')}</div></div></div>`;
  }
  if (kind === 'settlement') {
    return `<div class="modal-backdrop"><div class="modal-sheet"><span class="modal-type">${p.year}年 · ${p.termName}工分结算</span><h2 class="modal-title">${p.wonRedFlag ? '喜获「流动红旗」· 按工分粮！' : '生产大队季度工分盘点'}</h2><div class="stat-grid"><div class="stat-box"><div class="stat-top"><span>本季收获</span><span class="stat-v tabular">${p.seasonHarvested} 斤</span></div></div><div class="stat-box"><div class="stat-top"><span>当前存粮</span><span class="stat-v tabular">${p.currentGrain} 斤</span></div></div><div class="stat-box"><div class="stat-top"><span>本季工分</span><span class="stat-v tabular">${p.seasonWorkpoints} 分</span></div></div><div class="stat-box"><div class="stat-top"><span>每10分折粮</span><span class="stat-v tabular">${p.workpointValue} 斤</span></div></div></div><div class="modal-body">${p.wonRedFlag ? '全队口粮稳固且全员健康，公社授予「流动红旗」一面！' : '账本已核清，下季稳住口粮与社员体力，力争流动红旗！'}</div><button class="btn-primary" data-action="resolve" data-choice="ok">合上账本，继续生产</button></div></div>`;
  }
  if (kind === 'rescue') {
    return `<div class="modal-backdrop"><div class="modal-sheet"><span class="modal-type">软失败兜底</span><h2 class="modal-title">上级紧急调拨「返销粮」</h2><div class="modal-body">粮仓告罄！公社紧急调拨 <strong>+${p.grainAdded} 斤返销粮</strong> 渡过难关。声望 -${p.reputationLost}，次年口粮指标上浮 15%。</div><button class="btn-primary" data-action="resolve" data-choice="ok">领粮救荒，重整旗鼓</button></div></div>`;
  }
  if (kind === 'victory') {
    return `<div class="modal-backdrop"><div class="modal-sheet"><span class="modal-type">阶段跃迁 · 1978–1979</span><h2 class="modal-title">按下红手印 · 迈向联产承包新时代！</h2><div class="stat-grid"><div class="stat-box"><div class="stat-top"><span>历时年份</span><span class="stat-v tabular">${p.yearsSpent} 年</span></div></div><div class="stat-box"><div class="stat-top"><span>集体存粮</span><span class="stat-v tabular">${p.grain} 斤</span></div></div><div class="stat-box"><div class="stat-top"><span>流动红旗</span><span class="stat-v tabular">${p.redFlags} 面</span></div></div><div class="stat-box"><div class="stat-top"><span>杂交稻丰收</span><span class="stat-v tabular">${p.hybridRiceHarvested} 季</span></div></div></div><div class="modal-body">第一阶段全部里程碑圆满达成！你可以继续在 3D 青禾村体验建筑升级与室内互动。</div><div class="row-wrap"><button class="btn-primary" data-action="resolve" data-choice="ok">继续留在 3D 青禾村</button><button data-action="reset">重新开局（1965）</button></div></div></div>`;
  }
  return '';
}

function renderHud(force = false) {
  const term = getSolarTerm(state.termIndex);
  const inMode = world3d ? world3d.mode : 'outdoor';
  const inTileId = world3d ? world3d.interiorTileId : '';
  const mobile = isMobileViewport();
  const idleCount = getIdleVillagers(state).length;
  const selTile = state.tiles.find((t) => t.id === state.selectedTileId);
  const selSig = selTile ? `${selTile.fog}|${selTile.cropId}|${Math.round(selTile.cropProgress || 0)}|${Math.round(selTile.fertility || 0)}|${Math.round(selTile.moisture || 0)}|${getTileWorkers(state, selTile.id).length}` : '';
  const key = `${mobile}|${touchMode}|${guideCollapsed}|${inMode}|${inTileId}|${state.year}|${state.termIndex}|${state.dayInTerm}|${state.speed}|${Math.floor(state.grain)}|${Math.floor(state.workpoints)}|${state.manure}|${idleCount}|${state.selectedTileId}|${panelMode}|${cropPickerOpen}|${selSig}|${openDrawer}|${Boolean(state.activeModal)}|${state.lastToast}|${JSON.stringify(state.buildingLevels)}`;
  if (!force && key === lastHudKey) return;
  lastHudKey = key;

  const tp = Math.round(((state.dayInTerm - 1) / DAYS_PER_TERM) * 100);
  const gd = state.grain < state.grainWarningLine;
  const msDone = getMilestones(state).filter((m) => m.done).length;
  const wc = state.droughtActive ? 'drought' : state.weather === '喜雨' ? 'rain' : '';
  const guide = getGuideStep(state);
  const inTile = inTileId ? state.tiles.find((t) => t.id === inTileId) : null;

  document.getElementById('hud-root').innerHTML = `
    <div class="hud-top-area">
      <header class="hud-top">
        <div class="hud-pill">
          <div class="seal-mini">禾</div>
          <div class="brand-txt">
            <h1 class="hud-title">青禾村 Three.js 3D</h1>
            <div class="hud-sub">${inMode === 'interior' && inTile ? `室内 3D 场景 · ${inTile.name}` : '96×72 乡野盆地 · 写实微缩沙盘'}</div>
          </div>
          <div class="term-box">
            <div class="term-line tabular"><span>${state.year}·${term.name}</span><span class="w-chip ${wc}">${state.weather}</span></div>
            <div class="thin-bar"><div class="thin-fill" style="width:${tp}%"></div></div>
          </div>
          <div class="speed-row">
            <button id="btn-speed-0" class="speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="speed" data-val="0">暂停</button>
            <button id="btn-speed-1" class="speed-btn ${state.speed === 1 ? 'active' : ''}" data-action="speed" data-val="1">1x</button>
            <button id="btn-speed-2" class="speed-btn ${state.speed === 2 ? 'active' : ''}" data-action="speed" data-val="2">2x</button>
          </div>
        </div>

        <div class="hud-pill res-group">
          <div class="res-item ${gd ? 'danger' : ''}">
            <span class="res-k">${mobile ? '口粮' : `集体口粮 (底线${state.grainWarningLine})`}</span>
            <span class="res-val tabular">${Math.floor(state.grain)}斤</span>
          </div>
          <div class="res-item ${idleCount > 0 ? 'clickable' : ''}" ${idleCount > 0 ? 'id="btn-auto-assign" data-action="auto-assign" title="点击一键智能派工"' : ''}>
            <span class="res-k">${mobile ? `工分·闲${idleCount}` : `工分 (闲置${idleCount}人)`}${idleCount > 0 ? '<em class="idle-cta">派</em>' : ''}</span>
            <span class="res-val tabular">${Math.floor(state.workpoints)}分</span>
          </div>
          <div class="res-item">
            <span class="res-k">${mobile ? `肥·气${Math.round(state.morale)}` : `农家肥 · 士气${Math.round(state.morale)}`}</span>
            <span class="res-val tabular">${state.manure}份</span>
          </div>
          <div class="res-item">
            <span class="res-k">${mobile ? '红旗/跃迁' : '红旗 · 跃迁'}</span>
            <span class="res-val tabular">${state.redFlags}·${msDone}/4</span>
          </div>
        </div>
      </header>

      <div class="hud-sub-stack">
        ${inMode === 'interior' ? `
          <div class="interior-banner">
            <button id="btn-exit-interior" class="btn-primary btn-sm" data-action="exit-interior">← 返回室外大地图</button>
            <span>单指旋转室内 · 双指缩放</span>
          </div>
        ` : `
          <div class="guide-chip ${guideCollapsed ? 'collapsed' : ''}">
            <div class="guide-head">
              <span class="guide-tag" data-action="toggle-guide" style="cursor:pointer">${guide.title} ${guideCollapsed ? '▾' : '▴'}</span>
              <button class="btn-sm" data-action="focus-tile" data-tile="${guide.focusTileId}">定位</button>
            </div>
            <div class="guide-msg">${guide.text}</div>
          </div>
        `}
        <div class="cam-chip">
          <button class="btn-sm" data-action="cam-rot-l" title="绕当前屏幕中心左转 (Q)">⟲</button>
          <button class="btn-sm" data-action="cam-rot-r" title="绕当前屏幕中心右转 (E)">⟳</button>
          <button class="btn-sm" data-action="cam-zoom-in" title="拉近">＋</button>
          <button class="btn-sm" data-action="cam-zoom-out" title="拉远">－</button>
          <button class="btn-sm" data-action="cam-reset" title="重置视角">全景</button>
          <span>${inMode === 'interior' ? '拖拽旋转室内 · 滚轮缩放' : '左键拖动地图 · 右键绕屏幕中心旋转 · WASD'}</span>
        </div>
        ${state.lastToast && (!mobile || (panelMode !== 'detail' && !openDrawer)) ? `<div class="toast-float">${state.lastToast}</div>` : ''}
      </div>
    </div>

    ${panelMode !== 'detail' && !openDrawer ? `
      <div class="mobile-thumb-pad ${panelMode === 'quick' ? 'with-quick-bar' : ''}" aria-label="手机单手镜头操控">
        ${inMode === 'outdoor' ? `
          <button id="btn-touch-mode" class="thumb-btn ${touchMode === 'orbit' ? 'mode-orbit' : ''}" data-action="toggle-touch-mode" title="切换单指平移或绕屏心旋转">
            <span class="thumb-btn-icon">${touchMode === 'orbit' ? '⟳' : '✥'}</span>
            <span>${touchMode === 'orbit' ? '旋转' : '拖动'}</span>
          </button>
        ` : ''}
        <button class="thumb-btn" data-action="cam-rot-r" title="绕屏心顺时针转45°">
          <span class="thumb-btn-icon">↻</span>
          <span>转角</span>
        </button>
        <button class="thumb-btn" data-action="cam-reset" title="重置全景">
          <span class="thumb-btn-icon">⌖</span>
          <span>全景</span>
        </button>
      </div>
    ` : ''}

    ${renderQuickBar()}
    ${renderInspector()}
    ${renderDrawer()}

    <nav class="hud-dock" aria-label="核心工作台">
      <button id="tab-ledger" class="dock-btn ${openDrawer === 'ledger' ? 'active' : ''}" data-action="drawer" data-drawer="ledger">${mobile ? '账本' : '账本派工 (10)'}</button>
      <button id="tab-contest" class="dock-btn ${openDrawer === 'contest' ? 'active' : ''}" data-action="drawer" data-drawer="contest">${mobile ? '竞赛' : '劳动竞赛'}</button>
      <button id="tab-tech" class="dock-btn ${openDrawer === 'tech' ? 'active' : ''}" data-action="drawer" data-drawer="tech">${mobile ? `农技${state.techs.length}/6` : `土法农技 (${state.techs.length}/6)`}</button>
      <button id="tab-chronicle" class="dock-btn ${openDrawer === 'chronicle' ? 'active' : ''}" data-action="drawer" data-drawer="chronicle">${mobile ? `村志${msDone}/4` : `村志跃迁 (${msDone}/4)`}</button>
    </nav>

    ${renderModal()}
  `;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const a = el.dataset.action;

  switch (a) {
    case 'speed':
      haptic(8);
      state.speed = Number(el.dataset.val);
      break;
    case 'toggle-guide':
      guideCollapsed = !guideCollapsed;
      renderHud(true);
      return;
    case 'toggle-touch-mode':
      haptic(10);
      touchMode = touchMode === 'pan' ? 'orbit' : 'pan';
      if (world3d) world3d.setTouchMode(touchMode);
      state.lastToast = touchMode === 'orbit' ? '单指模式：绕屏幕中心 360° 旋转（双指随时缩放）' : '单指模式：拖动平移大地图（双指随时旋转/缩放）';
      renderHud(true);
      return;
    case 'select-tile':
      haptic(8);
      state.selectedTileId = el.dataset.tile;
      panelMode = 'quick';
      cropPickerOpen = false;
      openDrawer = null;
      markDirty();
      break;
    case 'focus-tile':
      haptic(8);
      state.selectedTileId = el.dataset.tile;
      panelMode = 'quick';
      cropPickerOpen = false;
      openDrawer = null;
      if (world3d) world3d.focusTile(el.dataset.tile);
      markDirty();
      break;
    case 'open-detail':
      haptic(8);
      panelMode = 'detail';
      cropPickerOpen = false;
      openDrawer = null;
      break;
    case 'back-quick':
      haptic(6);
      panelMode = 'quick';
      cropPickerOpen = false;
      break;
    case 'close-panel':
      panelMode = 'none';
      cropPickerOpen = false;
      markDirty();
      break;
    case 'toggle-crop-picker':
      haptic(6);
      cropPickerOpen = !cropPickerOpen;
      renderHud(true);
      return;
    case 'enter-interior':
      haptic(14);
      if (world3d) {
        openDrawer = null;
        panelMode = 'none';
        cropPickerOpen = false;
        world3d.enterInterior(el.dataset.tile, state);
      }
      break;
    case 'exit-interior':
      haptic(10);
      if (world3d) {
        const prevTile = world3d.interiorTileId;
        world3d.exitInterior();
        if (prevTile) state.selectedTileId = prevTile;
        panelMode = 'quick';
        cropPickerOpen = false;
        openDrawer = null;
        markDirty();
      }
      break;
    case 'interior-hot': {
      const idx = Number(el.dataset.idx);
      const act = world3d && world3d.interiorHotspots && world3d.interiorHotspots[idx];
      if (act) handleInteriorAction(act);
      return;
    }
    case 'upgrade-building':
      haptic(18);
      upgradeBuilding(state, el.dataset.tile);
      markDirty();
      break;
    case 'drawer':
      haptic(8);
      openDrawer = openDrawer === el.dataset.drawer ? null : el.dataset.drawer;
      if (openDrawer) {
        panelMode = 'none';
        cropPickerOpen = false;
        markDirty();
      }
      break;
    case 'close-drawer':
      openDrawer = null;
      break;
    case 'cam-rot-l':
      if (world3d) world3d.rotateBy(-0.48);
      return;
    case 'cam-rot-r':
      if (world3d) world3d.rotateBy(0.48);
      return;
    case 'cam-zoom-in':
      if (world3d) world3d.zoomBy(-5);
      return;
    case 'cam-zoom-out':
      if (world3d) world3d.zoomBy(5);
      return;
    case 'cam-reset':
      if (world3d) world3d.resetCamera();
      return;
    case 'quick-assign':
      haptic(10);
      quickAssignToTile(state, el.dataset.tile);
      markDirty();
      break;
    case 'quick-unassign':
      haptic(8);
      quickUnassignFromTile(state, el.dataset.tile);
      markDirty();
      break;
    case 'fill-tile':
      haptic(14);
      fillTileWorkers(state, el.dataset.tile);
      markDirty();
      break;
    case 'auto-assign':
      haptic(14);
      autoAssignIdleVillagers(state);
      markDirty();
      break;
    case 'assign':
      haptic(8);
      assignVillager(state, el.dataset.villager, el.dataset.tile);
      markDirty();
      break;
    case 'unassign':
      unassignVillager(state, el.dataset.villager);
      markDirty();
      break;
    case 'plant':
      haptic(10);
      plantCrop(state, el.dataset.tile, el.dataset.crop);
      cropPickerOpen = false;
      markDirty();
      break;
    case 'manure':
      haptic(10);
      applyManure(state, el.dataset.tile);
      markDirty();
      break;
    case 'water':
      haptic(10);
      emergencyWater(state, el.dataset.tile);
      markDirty();
      break;
    case 'contest':
      haptic(16);
      startLaborContest(state, el.dataset.tile);
      markDirty();
      break;
    case 'tech':
      haptic(16);
      researchTech(state, el.dataset.tech);
      markDirty();
      break;
    case 'resolve':
      haptic(10);
      resolveEventChoice(state, el.dataset.choice);
      markDirty();
      break;
    case 'toggle-autopause':
      state.autoPause = !state.autoPause;
      break;
    case 'reset':
      state = createInitialState();
      openDrawer = null;
      panelMode = 'none';
      cropPickerOpen = false;
      if (world3d) {
        world3d.exitInterior();
        world3d.resetCamera();
      }
      markDirty();
      break;
    default:
      return;
  }

  saveState();
  renderHud(true);
});

window.addEventListener('resize', () => renderHud(true));

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    state.speed = state.speed === 0 ? 1 : 0;
    renderHud(true);
  } else if (e.key === '1') {
    state.speed = 1;
    renderHud(true);
  } else if (e.key === '2') {
    state.speed = 2;
    renderHud(true);
  } else if (e.code === 'Escape') {
    if (world3d && world3d.mode === 'interior') {
      world3d.exitInterior();
      panelMode = 'quick';
      markDirty();
      renderHud(true);
    } else if (panelMode !== 'none' || openDrawer) {
      panelMode = 'none';
      cropPickerOpen = false;
      openDrawer = null;
      markDirty();
      renderHud(true);
    }
  }
});

initThreeWorld();
renderHud(true);

setInterval(() => {
  if (state.speed === 0 || state.activeModal) return;
  const steps = state.speed === 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    if (state.activeModal) break;
    tickDay(state);
  }
  markDirty();
  if (state.dayInTerm === 1) saveState();
  renderHud(false);
}, 600);
