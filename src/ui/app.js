import * as THREE from 'three';
import { createInitialState } from '../data/initialState.js';
import { getSolarTerm, DAYS_PER_TERM, isWinterTerm } from '../data/solarTerms.js';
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
  resolveEventChoice,
  computeCropYieldBreakdown,
  getGrainForecast,
  getTiredVillagers,
  restTiredVillagers,
  isIndoorActionReady
} from '../engine/simulation.js';
import { FarmWorld3D } from '../world3d/Engine3D.js';
import { NODE_WORLD_POS, getTerrainHeight } from '../world3d/TerrainAndFoliage.js';
import { sfx } from './sound.js';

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

// 解耦 HUD 持久挂载节点与独立签名缓存（600ms 跳动不再重置滚动条或打断过渡动画）
let mounts = null;
const mountKeys = { vignette: '', top: '', sub: '', thumb: '', panel: '', dock: '', modal: '' };
let lastPanelKind = 'none';

// 资源脉冲反馈与自动消失 Toast
let prevRes = {
  grain: Math.floor(state.grain),
  workpoints: Math.floor(state.workpoints),
  manure: state.manure,
  redFlags: state.redFlags
};
const resBump = { grain: '', workpoints: '', manure: '', redFlags: '' };
const resBumpTimers = {};

let lastFeedbackId = getMaxFeedbackId(state);
let toastVisible = Boolean(state.lastToast);
let lastSeenToast = state.lastToast || '';
let toastTimer = null;

// 缓存上下安全区边界，避免在 60fps 标签投影循环中触发布局重排
let cachedTopSafeY = isMobileViewport() ? 156 : 76;
let cachedBottomSafeY = window.innerHeight - (isMobileViewport() ? 88 : 64);
let boundsRaf = 0;

// 世界标签拖拽透传到 3D 镜头平移
let suppressNextLabelClick = false;

const hasSelection = () => panelMode !== 'none';

function getMaxFeedbackId(st) {
  if (!st || !Array.isArray(st.recentFeedback) || st.recentFeedback.length === 0) return 0;
  return st.recentFeedback.reduce((m, f) => (f && f.id > m ? f.id : m), 0);
}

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
        if (!Array.isArray(p.recentFeedback)) p.recentFeedback = [];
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

function showToast(msg) {
  if (!msg) return;
  state.lastToast = msg;
  lastSeenToast = msg;
  toastVisible = true;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastVisible = false;
    renderHud();
  }, 3400);
}

function syncToastFromState() {
  if (state.lastToast && state.lastToast !== lastSeenToast) {
    showToast(state.lastToast);
  }
}

function triggerResBump(key, cls) {
  resBump[key] = cls;
  if (resBumpTimers[key]) clearTimeout(resBumpTimers[key]);
  resBumpTimers[key] = setTimeout(() => {
    resBump[key] = '';
    const el = document.getElementById(`res-val-${key}`);
    if (el) el.classList.remove('bump-up', 'bump-down');
  }, 460);
}

function trackResourceChanges() {
  const cur = {
    grain: Math.floor(state.grain),
    workpoints: Math.floor(state.workpoints),
    manure: state.manure,
    redFlags: state.redFlags
  };
  const dGrain = cur.grain - prevRes.grain;
  if (dGrain >= 1) triggerResBump('grain', 'bump-up');
  else if (dGrain <= -15) triggerResBump('grain', 'bump-down');

  const dWp = cur.workpoints - prevRes.workpoints;
  if (dWp >= 8) triggerResBump('workpoints', 'bump-up');
  else if (dWp <= -1) triggerResBump('workpoints', 'bump-down');

  const dManure = cur.manure - prevRes.manure;
  if (dManure > 0) triggerResBump('manure', 'bump-up');
  else if (dManure < 0) triggerResBump('manure', 'bump-down');

  const dFlags = cur.redFlags - prevRes.redFlags;
  if (dFlags > 0) triggerResBump('redFlags', 'bump-up');
  else if (dFlags < 0) triggerResBump('redFlags', 'bump-down');

  prevRes = cur;
}

function resetResourceSnapshot() {
  prevRes = {
    grain: Math.floor(state.grain),
    workpoints: Math.floor(state.workpoints),
    manure: state.manure,
    redFlags: state.redFlags
  };
  for (const k of Object.keys(resBump)) {
    resBump[k] = '';
    if (resBumpTimers[k]) clearTimeout(resBumpTimers[k]);
  }
}

function spawnWorldPopup(tileId, text, tone = 'gold', staggerIdx = 0) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !text) return;

  let x = window.innerWidth * 0.5;
  let y = window.innerHeight * 0.42;

  if (world3d && world3d.mode === 'outdoor' && tileId && NODE_WORLD_POS[tileId]) {
    const pos = NODE_WORLD_POS[tileId];
    const baseY = getTerrainHeight(pos.x, pos.z);
    const scr = world3d.projectToScreen(new THREE.Vector3(pos.x, baseY + (pos.labelY || 2.2) + 0.55, pos.z));
    if (scr && scr.x >= 20 && scr.x <= window.innerWidth - 20 && scr.y >= 60 && scr.y <= window.innerHeight - 60) {
      x = scr.x;
      y = scr.y;
    }
  }

  const jitterX = (Math.random() - 0.5) * 24;
  const clampedX = Math.max(56, Math.min(window.innerWidth - 56, x + jitterX));
  const clampedY = Math.max(96, Math.min(window.innerHeight - 96, y - staggerIdx * 24));

  const el = document.createElement('div');
  el.className = `fx-float tone-${tone || 'gold'}`;
  el.textContent = text;
  el.style.left = `${clampedX.toFixed(1)}px`;
  el.style.top = `${clampedY.toFixed(1)}px`;
  layer.appendChild(el);

  const cleanup = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
  el.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 1250);
}

function drainFeedback() {
  const empty = { burstKeys: new Set(), playedHarvest: false, playedUpgrade: false };
  if (!Array.isArray(state.recentFeedback) || state.recentFeedback.length === 0) return empty;
  const fresh = state.recentFeedback.filter((fb) => fb && fb.id > lastFeedbackId);
  if (fresh.length === 0) return empty;

  let playedHarvest = false;
  let playedUpgrade = false;
  const burstKeys = new Set();

  fresh.forEach((fb, idx) => {
    if (fb.id > lastFeedbackId) lastFeedbackId = fb.id;
    spawnWorldPopup(fb.tileId, fb.text, fb.tone || 'gold', idx);

    let burstKind = null;
    if (fb.type === 'harvest' || fb.type === 'self_plot') {
      burstKind = 'harvest';
      if (!playedHarvest) {
        sfx.harvest();
        playedHarvest = true;
      }
    } else if (fb.type === 'upgrade' || fb.type === 'project' || fb.type === 'unlock' || fb.type === 'tech') {
      burstKind = 'upgrade';
      if (!playedUpgrade) {
        sfx.upgrade();
        playedUpgrade = true;
      }
    } else if (fb.type === 'water') {
      burstKind = 'water';
    } else if (fb.type === 'manure') {
      burstKind = 'manure';
    } else if (fb.type === 'work' || fb.type === 'contest') {
      burstKind = 'work';
    }

    if (burstKind && fb.tileId) {
      const bk = `${fb.tileId}:${burstKind}`;
      burstKeys.add(bk);
      world3d?.spawnBurst?.(fb.tileId, burstKind);
    }
  });

  return { burstKeys, playedHarvest, playedUpgrade };
}

function handleSimAction(res, { onOk, burstTileId, burstKind } = {}) {
  if (res && res.ok === false) {
    showToast(res.msg || '当前无法执行此操作');
    sfx.error();
    haptic(18);
    return false;
  }
  syncToastFromState();
  if (res && res.msg && res.msg !== lastSeenToast) {
    showToast(res.msg);
  }
  const drained = drainFeedback();
  if (burstTileId && burstKind && !drained.burstKeys.has(`${burstTileId}:${burstKind}`)) {
    world3d?.spawnBurst?.(burstTileId, burstKind);
  }
  if (onOk) onOk(res, drained);
  return true;
}

function scheduleMeasureBounds() {
  if (boundsRaf) return;
  boundsRaf = requestAnimationFrame(() => {
    boundsRaf = 0;
    const mobile = isMobileViewport();
    const topArea = document.querySelector('.hud-top-area');
    if (topArea) {
      const r = topArea.getBoundingClientRect();
      cachedTopSafeY = Math.max(mobile ? 112 : 70, Math.ceil(r.bottom) + 8);
    } else {
      cachedTopSafeY = mobile ? 156 : 76;
    }

    const qb = document.getElementById('quick-bar');
    const dock = document.querySelector('.hud-dock');
    const anchor = qb || dock;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      cachedBottomSafeY = Math.max(cachedTopSafeY + 60, Math.floor(r.top) - 10);
    } else {
      cachedBottomSafeY = window.innerHeight - (mobile ? 88 : 64);
    }
  });
}

function focusSelectedTile(tileId, { onlyIfOccluded = true, zoom = false } = {}) {
  if (!world3d || !tileId) return;
  const mobile = isMobileViewport();
  world3d.focusTile(tileId, {
    uiOffsetY: mobile ? 0.11 : 0,
    uiOffsetX: !mobile && panelMode === 'detail' ? -0.10 : 0,
    onlyIfOccluded,
    zoom
  });
}

function selectTileInWorld(tileId, { zoom = false, onlyIfOccluded = true } = {}) {
  state.selectedTileId = tileId;
  panelMode = 'quick';
  cropPickerOpen = false;
  openDrawer = null;
  world3d?.setSelectedTile?.(tileId);
  focusSelectedTile(tileId, { onlyIfOccluded, zoom });
}

function clearSelectionInWorld() {
  panelMode = 'none';
  cropPickerOpen = false;
  openDrawer = null;
  world3d?.setSelectedTile?.(null);
}

function handleInteriorAction(act) {
  if (!act) return;
  haptic(12);
  if (act.kind === 'open_drawer') {
    sfx.tap();
    openDrawer = act.drawer;
    panelMode = 'none';
    cropPickerOpen = false;
  } else if (act.kind === 'upgrade_building') {
    const res = upgradeBuilding(state, act.tileId);
    if (handleSimAction(res, { onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); } })) {
      markDirty();
    }
  } else {
    const res = performIndoorAction(state, act.kind, act.tileId);
    if (handleSimAction(res, {
      onOk: (_r, d) => {
        if (act.kind === 'indoor_manure') sfx.manure();
        else if (!d.playedHarvest) sfx.harvest();
      }
    })) {
      markDirty();
    }
  }
  saveState();
  renderHud();
}

function initHudMounts() {
  const root = document.getElementById('hud-root');
  root.innerHTML = `
    <div id="hud-vignette" class="climate-vignette" aria-hidden="true"></div>
    <div class="hud-top-area">
      <div id="hud-top-mount" class="hud-mount"></div>
      <div id="hud-sub-mount" class="hud-mount"></div>
    </div>
    <div id="hud-thumb-mount" class="hud-mount"></div>
    <div id="hud-panel-mount" class="hud-mount"></div>
    <div id="hud-dock-mount" class="hud-mount"></div>
    <div id="hud-modal-mount" class="hud-mount"></div>
  `;
  mounts = {
    vignette: document.getElementById('hud-vignette'),
    top: document.getElementById('hud-top-mount'),
    sub: document.getElementById('hud-sub-mount'),
    thumb: document.getElementById('hud-thumb-mount'),
    panel: document.getElementById('hud-panel-mount'),
    dock: document.getElementById('hud-dock-mount'),
    modal: document.getElementById('hud-modal-mount')
  };
}

function bindWorldLabelDragPassthrough() {
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;

  wrap.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pid = e.pointerId;
    const ptype = e.pointerType;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    const onMove = (me) => {
      if (me.pointerId !== pid) return;
      if (!moved && Math.hypot(me.clientX - startX, me.clientY - startY) > 10) {
        moved = true;
        suppressNextLabelClick = true;
        window.removeEventListener('pointermove', onMove);
        world3d?.startExternalDrag?.(me.clientX, me.clientY, pid, ptype);
      }
    };

    const onUp = (ue) => {
      if (ue.pointerId !== pid) return;
      cleanup();
      if (moved) {
        setTimeout(() => { suppressNextLabelClick = false; }, 120);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function initThreeWorld() {
  const canvas = document.getElementById('canvas3d');
  world3d = new FarmWorld3D(canvas, {
    onSelectTile(tileId) {
      haptic(8);
      sfx.tap();
      selectTileInWorld(tileId, { onlyIfOccluded: true, zoom: false });
      renderHud();
    },
    onClearSelect() {
      if (panelMode !== 'none' || openDrawer) {
        clearSelectionInWorld();
        renderHud();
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
    return c ? `${c.shortName} ${Math.round(tile.cropProgress)}%` : '待播!';
  }
  if (tile.kind === 'livestock') return `Lv.${state.buildingLevels.A3 || 1}`;
  if (tile.kind === 'self_plot') return state.selfPlotPausedTerms > 0 ? '暂缓' : `${Math.round(tile.harvestProgress)}%`;
  if (tile.kind === 'canal') return '通水';
  if (tile.kind === 'research') return `Lv.${state.buildingLevels.D2 || 1}`;
  if (tile.kind === 'outpost') return '驿口';
  if (tile.kind === 'granary') return `${Math.floor(state.grain)}斤`;
  return `Lv.${state.buildingLevels.A1 || 1}`;
}

function isActionableIndoorKind(kind) {
  return kind === 'indoor_feed_ox' || kind === 'indoor_manure' || kind === 'indoor_bonus';
}

function updateFloatingLabels() {
  if (!world3d) return;
  const wrap = document.getElementById('world-labels');
  if (!wrap) return;

  const mobile = isMobileViewport();

  if (world3d.mode === 'interior') {
    const spots = world3d.interiorHotspots || [];
    const spotStates = spots.map((sp) => {
      if (!isActionableIndoorKind(sp.kind)) return '';
      return isIndoorActionReady(state, sp.kind, sp.tileId || world3d.interiorTileId) ? 'ready' : 'done';
    });
    const sigAll = `in|${world3d.interiorTileId}|${spots.map((s, i) => `${s.label}:${spotStates[i]}`).join('|')}`;
    if (wrap.dataset.modeSig !== sigAll) {
      wrap.dataset.modeSig = sigAll;
      wrap.innerHTML = spots.map((sp, i) => {
        const badge = spotStates[i] === 'ready'
          ? '<span class="wt-badge ready">可照料</span>'
          : spotStates[i] === 'done'
          ? '<span class="wt-badge done">已照料</span>'
          : '';
        return `
          <button class="world-tag interior-tag" id="ihot-${i}" data-action="interior-hot" data-idx="${i}">
            <span class="wt-name">${sp.label}</span>${badge}
          </button>`;
      }).join('');
    }
    const padX = mobile ? 92 : 76;
    const minY = Math.max(mobile ? 148 : 96, cachedTopSafeY);
    const maxY = Math.min(window.innerHeight - (mobile ? 88 : 74), cachedBottomSafeY);
    spots.forEach((sp, i) => {
      const el = document.getElementById(`ihot-${i}`);
      if (!el) return;
      const scr = world3d.projectToScreen(sp.pos);
      if (!scr) {
        el.style.display = 'none';
      } else {
        el.style.display = 'inline-flex';
        const x = Math.max(padX, Math.min(window.innerWidth - padX, scr.x));
        const y = Math.max(minY, Math.min(maxY, scr.y));
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    });
    return;
  }

  if (wrap.dataset.modeSig !== 'outdoor') {
    wrap.dataset.modeSig = 'outdoor';
    wrap.innerHTML = state.tiles.map((t) => `<div class="world-tag" id="wtag-${t.id}" data-action="select-tile" data-tile="${t.id}"></div>`).join('');
  }

  const minOutY = cachedTopSafeY;
  const maxOutY = cachedBottomSafeY;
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
    el.style.transform = `translate3d(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px, 0) translate(-50%, -100%)`;

    const sel = state.selectedTileId === tile.id && hasSelection();
    const workers = getTileWorkers(state, tile.id).length;
    const stat = getShortStatus(tile);
    const urgentWater = tile.fog === 'unlocked' && tile.kind === 'field' && tile.moisture < 32;
    const urgentFert = tile.fog === 'unlocked' && tile.kind === 'field' && tile.fertility < 40;
    const fallow = tile.fog === 'unlocked' && tile.kind === 'field' && !tile.cropId;
    const contestActive = state.contest.active && state.contest.targetTileId === tile.id;
    const warn = urgentWater || urgentFert || fallow;
    const shortName = tile.name.replace(/（.*）/, '');
    const canEnter = pos.enterable && tile.fog === 'unlocked';
    const sig = `${mobile}|${sel}|${tile.fog}|${shortName}|${stat}|${workers}|${canEnter}|${urgentWater}|${urgentFert}|${contestActive}|${warn}`;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.className = `world-tag fog-${tile.fog}${sel ? ' selected' : ''}${urgentWater ? ' urgent-water' : ''}${urgentFert ? ' urgent-fert' : ''}${contestActive ? ' contest-active' : ''}`;
      el.innerHTML = `<span class="wt-code">${tile.id}</span><span class="wt-name">${shortName}</span><span class="wt-stat ${warn ? 'warn' : ''}">${stat}</span>${canEnter ? `<span class="wt-enter" data-action="enter-interior" data-tile="${tile.id}" title="一键进入室内">${mobile ? '进' : '可进入'}</span>` : ''}${tile.maxWorkers > 0 && tile.fog !== 'shrouded' ? `<span class="wt-workers">${workers}/${tile.maxWorkers}</span>` : ''}`;
    }
  }
}

function hasAffordableTech() {
  return STAGE1_TECHS.some((tech) => {
    if (hasTech(state, tech.id)) return false;
    if (tech.requiresTech && !hasTech(state, tech.requiresTech)) return false;
    if (tech.requiresTile) {
      const rt = state.tiles.find((t) => t.id === tech.requiresTile);
      if (!rt || rt.fog !== 'unlocked') return false;
    }
    return state.grain >= tech.costGrain && state.workpoints >= tech.costWorkpoints;
  });
}

function formatRunway(runwayTerms) {
  if (!Number.isFinite(runwayTerms)) return '充裕';
  const v = runwayTerms >= 10 ? Math.floor(runwayTerms) : Math.max(0, Number(runwayTerms.toFixed(1)));
  return `约${v}节`;
}

function renderQuickBar(enterAnim) {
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
  const winterNow = isWinterTerm(state.termIndex);

  // 顶行紧凑状态胶囊（一眼看懂核心数值，不弹大卡）
  let metaHtml = '';
  let progHtml = '';
  if (tile.fog === 'shrouded') {
    metaHtml = `<span class="qb-pill">未探索</span>`;
  } else if (tile.fog === 'preview') {
    const pct = Math.round((tile.projectProgress / tile.projectRequired) * 100);
    metaHtml = `<span class="qb-pill accent">${tile.projectName} ${pct}%</span><span class="qb-pill">耗粮${tile.projectGrainCost}</span>`;
    progHtml = `<div class="qb-prog"><div class="qb-prog-fill project" style="width:${Math.min(100, pct)}%"></div></div>`;
  } else if (tile.kind === 'field') {
    const fertWarn = tile.fertility < 48 ? 'warn' : '';
    const waterWarn = tile.moisture < 36 ? 'warn' : '';
    metaHtml = `<span class="qb-pill ${fertWarn}">地力 ${Math.round(tile.fertility)}</span><span class="qb-pill ${waterWarn}">墒情 ${Math.round(tile.moisture)}${tile.irrigated ? '·渠' : ''}</span>`;
    if (tile.cropId) {
      const pct = Math.min(100, Math.round(tile.cropProgress || 0));
      progHtml = `<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${pct}%"></div></div>`;
    }
  } else if (tile.kind === 'livestock') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span><span class="qb-pill">牛${tile.oxHealth}% · 肥${Math.round(tile.manureProgress)}%</span>`;
  } else if (tile.kind === 'self_plot') {
    const pct = Math.min(100, Math.round(tile.harvestProgress || 0));
    metaHtml = `<span class="qb-pill">自留收成 ${pct}%</span>`;
    progHtml = `<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${pct}%"></div></div>`;
  } else if (tile.kind === 'granary') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span><span class="qb-pill">存粮 ${Math.floor(state.grain)}斤</span>`;
  } else if (tile.kind === 'research' || tile.kind === 'hq') {
    metaHtml = `<span class="qb-pill">Lv.${curLv}</span>`;
  }

  const mobile = isMobileViewport();
  // 主操作行：左「劳力 - / 人数+体力点 / + / 满」，右「该地块最高频 1-2 个直达按钮」
  let laborCtrl = '';
  if (tile.fog !== 'shrouded' && tile.maxWorkers > 0) {
    const full = workers.length >= tile.maxWorkers;
    const canFill = !full && idleCount > 0;
    const pipsHtml = workers.length > 0
      ? `<span class="qb-pips" aria-label="在岗体力">${workers.map((w) => `<i class="qb-pip ${w.stamina < 28 ? 'low' : w.stamina < 55 ? 'mid' : 'high'}" title="${w.name} 体力${Math.round(w.stamina)}"></i>`).join('')}</span>`
      : '';
    laborCtrl = `
      <div class="qb-stepper" aria-label="快捷派工">
        <button id="qb-minus" class="qb-step-btn" data-action="quick-unassign" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''} title="调回一人">－</button>
        <div class="qb-step-center">
          <span class="qb-step-val tabular">${workers.length}/${tile.maxWorkers}${mobile ? '' : '人'}</span>
          ${pipsHtml}
        </div>
        <button id="qb-plus" class="qb-step-btn ${canFill ? 'primary' : ''}" data-action="quick-assign" data-tile="${tile.id}" ${full || idleCount === 0 ? 'disabled' : ''} title="派驻一人">＋</button>
        ${canFill && tile.maxWorkers - workers.length > 1 ? `<button id="qb-fill" class="qb-chip-btn" data-action="fill-tile" data-tile="${tile.id}" title="一键派满">${mobile ? '满' : '满员'}</button>` : ''}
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
      <button id="qb-crop-toggle" class="qb-act-btn ${cropPickerOpen ? 'active' : ''}" data-action="toggle-crop-picker" title="快捷换种">${cropLabel} ▾</button>
      <button id="qb-manure" class="qb-act-btn ${fertHot ? 'btn-green' : ''}" data-action="manure" data-tile="${tile.id}" ${state.manure < 1 ? 'disabled' : ''}>肥(${state.manure})</button>
      <button id="qb-water" class="qb-act-btn ${waterHot ? 'btn-water' : ''}" data-action="water" data-tile="${tile.id}" ${workers.length === 0 ? 'disabled' : ''}>浇水</button>`;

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
            return `
              <button class="${cls}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}" ${winterLocked ? 'disabled' : ''}>
                <span class="qcrop-top"><span>${c.shortName}</span>${badge}</span>
                <small>预产${bd.total} · 力${c.fertilityDelta > 0 ? '+' + c.fertilityDelta : c.fertilityDelta}</small>
              </button>`;
          }).join('')}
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
    <div id="quick-bar" class="quick-bar ${enterAnim ? 'enter-anim' : ''}" aria-label="地块快捷操控">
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
      ${progHtml}
      <div class="qb-actions">
        ${laborCtrl}
        <div class="qb-extra">${extraOps}</div>
      </div>
    </div>`;
}

function renderInspector(enterAnim) {
  if (panelMode !== 'detail' || (world3d && world3d.mode === 'interior')) return '';
  const tile = state.tiles.find((t) => t.id === state.selectedTileId) || state.tiles[0];
  const pos = NODE_WORLD_POS[tile.id];
  const workers = getTileWorkers(state, tile.id);
  const unlockedCrops = getUnlockedCrops(state.techs);
  const term = getSolarTerm(state.termIndex);
  const winterNow = isWinterTerm(state.termIndex);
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
          ${unlockedCrops.map((c) => {
            const bd = computeCropYieldBreakdown(state, tile, c);
            const ideal = Array.isArray(c.idealSowTerms) && c.idealSowTerms.includes(state.termIndex);
            const winterLocked = winterNow && !c.isWinterHardy;
            return `
              <button class="crop-btn ${tile.cropId === c.id ? 'active' : ''} ${ideal && !winterLocked ? 'ideal' : ''} ${winterLocked ? 'winter-locked' : ''}" data-action="plant" data-tile="${tile.id}" data-crop="${c.id}" ${winterLocked ? 'disabled' : ''}>
                <span class="crop-n">${c.shortName}${winterLocked ? ' · 冬闲' : ideal ? ' · 适期+15%' : ''}</span>
                <span class="crop-m">预产${bd.total} | 地力${c.fertilityDelta > 0 ? '+' + c.fertilityDelta : c.fertilityDelta}</span>
              </button>`;
          }).join('')}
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
    <aside class="inspector-card ${enterAnim ? 'enter-anim' : ''}" aria-label="建筑与农活详情">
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

function renderDrawer(enterAnim) {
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
    <section class="hud-drawer ${enterAnim ? 'enter-anim' : ''}" aria-label="${title}">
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

function renderHud() {
  if (!mounts) initHudMounts();
  trackResourceChanges();

  const term = getSolarTerm(state.termIndex);
  const inMode = world3d ? world3d.mode : 'outdoor';
  const inTileId = world3d ? world3d.interiorTileId : '';
  const mobile = isMobileViewport();
  const idleCount = getIdleVillagers(state).length;
  const tired = getTiredVillagers(state);
  const sickCount = state.villagers.filter((v) => v.sickTerms > 0).length;
  const fc = getGrainForecast(state);
  const runwayText = formatRunway(fc.runwayTerms);
  const lowRunway = Number.isFinite(fc.runwayTerms) && fc.runwayTerms <= 4;
  const tp = Math.round(((state.dayInTerm - 1) / DAYS_PER_TERM) * 100);
  const gd = state.grain < state.grainWarningLine;
  const ms = getMilestones(state);
  const msDone = ms.filter((m) => m.done).length;
  const wc = state.droughtActive ? 'drought' : state.weather === '喜雨' ? 'rain' : '';
  const guide = getGuideStep(state);
  const inTile = inTileId ? state.tiles.find((t) => t.id === inTileId) : null;
  const muted = sfx.isMuted();
  let boundsChanged = false;

  // 1. 气候/饥荒屏幕边缘氛围滤镜（原地改 className，平滑过渡）
  const vignetteState = inMode === 'outdoor'
    ? (gd ? 'starve' : state.droughtActive ? 'drought' : '')
    : '';
  if (vignetteState !== mountKeys.vignette) {
    mountKeys.vignette = vignetteState;
    mounts.vignette.className = `climate-vignette${vignetteState ? ` ${vignetteState}` : ''}`;
  }

  // 2. 顶部主控条（品牌 + 节气 + 变速/静音 + 四项核心资源）
  const grainFloor = Math.floor(state.grain);
  const wpFloor = Math.floor(state.workpoints);
  const moraleRound = Math.round(state.morale);
  const topKey = `${mobile}|${inMode}|${inTileId}|${inTile ? inTile.name : ''}|${state.year}|${state.termIndex}|${state.dayInTerm}|${state.speed}|${muted}|${grainFloor}|${state.grainWarningLine}|${wpFloor}|${state.manure}|${moraleRound}|${idleCount}|${state.redFlags}|${msDone}|${state.weather}|${state.droughtActive}|${runwayText}|${lowRunway}`;
  if (topKey !== mountKeys.top) {
    mountKeys.top = topKey;
    const grainLabel = mobile
      ? (gd || lowRunway ? `口粮·${runwayText}` : '口粮')
      : `集体口粮 · ${runwayText}`;
    mounts.top.innerHTML = `
      <header class="hud-top">
        <div class="hud-pill">
          <div class="seal-mini">禾</div>
          <div class="brand-txt">
            <h1 class="hud-title">青禾村编年史</h1>
            <div class="hud-sub">${inMode === 'interior' && inTile ? `室内场景 · ${inTile.name}` : '1965–1978 · 红星三小队'}</div>
          </div>
          <div class="term-box">
            <div class="term-line tabular"><span>${state.year}·${term.name}</span><span class="w-chip ${wc}">${state.weather}</span></div>
            <div class="thin-bar"><div class="thin-fill" style="width:${tp}%"></div></div>
          </div>
          <div class="speed-row">
            <button id="btn-speed-0" class="speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="speed" data-val="0">暂停</button>
            <button id="btn-speed-1" class="speed-btn ${state.speed === 1 ? 'active' : ''}" data-action="speed" data-val="1">1x</button>
            <button id="btn-speed-2" class="speed-btn ${state.speed === 2 ? 'active' : ''}" data-action="speed" data-val="2">2x</button>
            <button id="btn-speed-4" class="speed-btn ${state.speed === 4 ? 'active' : ''}" data-action="speed" data-val="4">4x</button>
          </div>
          <button id="btn-mute" class="mute-btn ${muted ? 'muted' : ''}" data-action="toggle-mute" title="${muted ? '开启音效' : '静音'}" aria-label="${muted ? '开启音效' : '静音'}">${muted ? '🔇' : '🔊'}</button>
        </div>

        <div class="hud-pill res-group">
          <div class="res-item ${gd ? 'danger' : ''}" title="每节气约耗粮 ${Math.round(fc.burnPerTerm)} 斤，底线 ${state.grainWarningLine} 斤">
            <span class="res-k">${grainLabel}</span>
            <span id="res-val-grain" class="res-val tabular ${resBump.grain}">${grainFloor}斤</span>
          </div>
          <div class="res-item ${idleCount > 0 ? 'clickable' : ''}" ${idleCount > 0 ? 'id="btn-auto-assign" data-action="auto-assign" title="点击一键智能派工"' : ''}>
            <span class="res-k">${mobile ? `工分·闲${idleCount}` : `工分 (闲置${idleCount}人)`}${idleCount > 0 ? '<em class="idle-cta">派</em>' : ''}</span>
            <span id="res-val-workpoints" class="res-val tabular ${resBump.workpoints}">${wpFloor}分</span>
          </div>
          <div class="res-item">
            <span class="res-k">${mobile ? `肥·气${moraleRound}` : `农家肥 · 士气${moraleRound}`}</span>
            <span id="res-val-manure" class="res-val tabular ${resBump.manure}">${state.manure}份</span>
          </div>
          <div class="res-item">
            <span class="res-k">${mobile ? '红旗/跃迁' : '红旗 · 跃迁'}</span>
            <span id="res-val-redFlags" class="res-val tabular ${resBump.redFlags}">${state.redFlags}·${msDone}/4</span>
          </div>
        </div>
      </header>`;
    boundsChanged = true;
  }

  // 3. 次级悬浮条（任务引导 + 一键疲劳轮休 + 桌面镜头条 + 自动消失 Toast）
  const showToastNow = toastVisible && Boolean(state.lastToast) && (!mobile || (panelMode !== 'detail' && !openDrawer));
  const toastStr = showToastNow ? state.lastToast : '';
  const subKey = `${mobile}|${guideCollapsed}|${inMode}|${inTileId}|${guide.step}|${guide.focusTileId}|${tired.length}|${toastStr}`;
  if (subKey !== mountKeys.sub) {
    mountKeys.sub = subKey;
    mounts.sub.innerHTML = `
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
        ${tired.length > 0 ? `
          <button id="btn-rest-tired" class="tired-chip" data-action="rest-tired" title="一键调回体力过低社员休整，防止劳累病倒">
            <span class="tired-dot"></span>
            <span>劳累(${tired.length}) · 一键休整</span>
          </button>
        ` : ''}
        <div class="cam-chip">
          <button class="btn-sm" data-action="cam-rot-l" title="绕当前屏幕中心左转 (Q)">⟲</button>
          <button class="btn-sm" data-action="cam-rot-r" title="绕当前屏幕中心右转 (E)">⟳</button>
          <button class="btn-sm" data-action="cam-zoom-in" title="拉近 (+)">＋</button>
          <button class="btn-sm" data-action="cam-zoom-out" title="拉远 (-)">－</button>
          <button class="btn-sm" data-action="cam-reset" title="重置视角 (R)">全景</button>
          <span>${inMode === 'interior' ? '拖拽旋转室内 · 滚轮缩放' : '左键拖动地图 · 右键旋转 · WASD / R重置'}</span>
        </div>
        ${showToastNow ? `<div class="toast-float">${toastStr}</div>` : ''}
      </div>`;
    boundsChanged = true;
  }

  // 4. 手机单手大拇指镜头垫（展开快捷选种弹出层时自动隐藏，绝不遮挡）
  const showThumb = panelMode !== 'detail' && !openDrawer;
  const thumbKey = `${mobile}|${showThumb}|${touchMode}|${inMode}|${panelMode}|${cropPickerOpen}`;
  if (thumbKey !== mountKeys.thumb) {
    mountKeys.thumb = thumbKey;
    mounts.thumb.innerHTML = showThumb ? `
      <div class="mobile-thumb-pad ${panelMode === 'quick' ? 'with-quick-bar' : ''} ${cropPickerOpen ? 'hidden-by-pop' : ''}" aria-label="手机单手镜头操控">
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
      </div>` : '';
  }

  // 5. 面板挂载层（快捷条 / 详情卡 / 抽屉；保持 scrollTop 且仅在切换面板时播放入场动效）
  const selTile = state.tiles.find((t) => t.id === state.selectedTileId);
  let curPanelKind = 'none';
  let panelKey = 'none';
  if (openDrawer) {
    curPanelKind = `drawer:${openDrawer}`;
    if (openDrawer === 'ledger') {
      panelKey = `drawer|ledger|${state.selectedTileId}|${selTile ? selTile.fog : ''}|${state.villagers.map((v) => `${v.id}:${v.assignedTileId || ''}:${Math.round(v.stamina)}:${Math.floor(v.workpoints)}:${v.sickTerms}`).join(',')}`;
    } else if (openDrawer === 'contest') {
      panelKey = `drawer|contest|${state.contest.active}|${state.contest.targetTileId}|${state.contest.remainingTerms}|${state.contest.cooldownTerms}|${state.redFlags}|${grainFloor}|${Math.floor(state.seasonWorkpoints)}|${state.hadSickThisSeason}|${state.tiles.map((t) => `${t.id}:${t.fog}:${getTileWorkers(state, t.id).length}`).join(',')}`;
    } else if (openDrawer === 'tech') {
      panelKey = `drawer|tech|${state.techs.join(',')}|${grainFloor}|${wpFloor}|${state.tiles.map((t) => `${t.id}:${t.fog}`).join(',')}`;
    } else {
      panelKey = `drawer|chronicle|${ms.map((m) => `${m.done}:${m.detail}`).join('|')}|${state.chronicle.length}|${state.chronicle[0]?.stamp || ''}|${state.chronicle[0]?.title || ''}`;
    }
  } else if (inMode !== 'interior' && panelMode !== 'none' && selTile) {
    curPanelKind = panelMode;
    const workers = getTileWorkers(state, selTile.id);
    const curLv = (state.buildingLevels && state.buildingLevels[selTile.id]) || 1;
    panelKey = [
      panelMode,
      cropPickerOpen,
      selTile.id,
      selTile.fog,
      selTile.name,
      selTile.cropId || '',
      Math.round(selTile.cropProgress || 0),
      Math.round(selTile.fertility || 0),
      Math.round(selTile.moisture || 0),
      selTile.irrigated,
      Math.round(selTile.projectProgress || 0),
      selTile.oxHealth || 0,
      Math.round(selTile.manureProgress || 0),
      Math.round(selTile.harvestProgress || 0),
      idleCount,
      state.manure,
      grainFloor,
      wpFloor,
      state.termIndex,
      state.techs.join(','),
      state.contest.active,
      state.contest.targetTileId || '',
      state.contest.cooldownTerms,
      state.autoPause,
      curLv,
      workers.map((w) => `${w.id}:${Math.round(w.stamina)}`).join(',')
    ].join('|');
  }

  if (panelKey !== mountKeys.panel) {
    const enterAnim = curPanelKind !== lastPanelKind && curPanelKind !== 'none';
    const prevScroller = mounts.panel.querySelector('.hud-drawer, .inspector-card');
    const prevScrollTop = (!enterAnim && prevScroller) ? prevScroller.scrollTop : 0;

    mountKeys.panel = panelKey;
    lastPanelKind = curPanelKind;

    let html = '';
    if (openDrawer) html = renderDrawer(enterAnim);
    else if (panelMode === 'quick') html = renderQuickBar(enterAnim);
    else if (panelMode === 'detail') html = renderInspector(enterAnim);

    mounts.panel.innerHTML = html;
    if (prevScrollTop > 0) {
      const nextScroller = mounts.panel.querySelector('.hud-drawer, .inspector-card');
      if (nextScroller) nextScroller.scrollTop = prevScrollTop;
    }
    boundsChanged = true;
  }

  // 6. 底部 Dock（带动态角标红点）
  const ledgerAlert = tired.length > 0 || sickCount > 0;
  const techAlert = hasAffordableTech();
  const contestAlert = Boolean(state.contest.active);
  const dockKey = `${mobile}|${openDrawer || ''}|${state.techs.length}|${msDone}|${ledgerAlert}|${techAlert}|${contestAlert}`;
  if (dockKey !== mountKeys.dock) {
    mountKeys.dock = dockKey;
    mounts.dock.innerHTML = `
      <nav class="hud-dock" aria-label="核心工作台">
        <button id="tab-ledger" class="dock-btn ${openDrawer === 'ledger' ? 'active' : ''}" data-action="drawer" data-drawer="ledger">
          ${mobile ? '账本' : '账本派工 (10)'}${ledgerAlert ? '<span class="dock-dot warn" aria-hidden="true"></span>' : ''}
        </button>
        <button id="tab-contest" class="dock-btn ${openDrawer === 'contest' ? 'active' : ''}" data-action="drawer" data-drawer="contest">
          ${mobile ? '竞赛' : '劳动竞赛'}${contestAlert ? '<span class="dock-dot active" aria-hidden="true"></span>' : ''}
        </button>
        <button id="tab-tech" class="dock-btn ${openDrawer === 'tech' ? 'active' : ''}" data-action="drawer" data-drawer="tech">
          ${mobile ? `农技${state.techs.length}/6` : `土法农技 (${state.techs.length}/6)`}${techAlert ? '<span class="dock-dot" aria-hidden="true"></span>' : ''}
        </button>
        <button id="tab-chronicle" class="dock-btn ${openDrawer === 'chronicle' ? 'active' : ''}" data-action="drawer" data-drawer="chronicle">
          ${mobile ? `村志${msDone}/4` : `村志跃迁 (${msDone}/4)`}
        </button>
      </nav>`;
    boundsChanged = true;
  }

  // 7. 弹框层（独立挂载，不随背景跳动闪烁）
  const modalKey = state.activeModal ? JSON.stringify(state.activeModal) : 'none';
  if (modalKey !== mountKeys.modal) {
    mountKeys.modal = modalKey;
    mounts.modal.innerHTML = renderModal();
  }

  if (boundsChanged) scheduleMeasureBounds();
}

document.addEventListener('click', (e) => {
  if (suppressNextLabelClick && e.target.closest('#world-labels')) {
    suppressNextLabelClick = false;
    return;
  }
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const a = el.dataset.action;

  switch (a) {
    case 'speed':
      haptic(8);
      sfx.tap();
      state.speed = Number(el.dataset.val);
      break;
    case 'toggle-mute':
      haptic(6);
      sfx.toggleMute();
      renderHud();
      return;
    case 'toggle-guide':
      sfx.tap();
      guideCollapsed = !guideCollapsed;
      renderHud();
      return;
    case 'toggle-touch-mode':
      haptic(10);
      sfx.tap();
      touchMode = touchMode === 'pan' ? 'orbit' : 'pan';
      if (world3d) world3d.setTouchMode(touchMode);
      showToast(touchMode === 'orbit' ? '单指模式：绕屏幕中心 360° 旋转（双指随时缩放）' : '单指模式：拖动平移大地图（双指随时旋转/缩放）');
      renderHud();
      return;
    case 'select-tile':
      haptic(8);
      sfx.tap();
      selectTileInWorld(el.dataset.tile, { onlyIfOccluded: true, zoom: false });
      break;
    case 'focus-tile':
      haptic(8);
      sfx.tap();
      selectTileInWorld(el.dataset.tile, { onlyIfOccluded: false, zoom: true });
      break;
    case 'open-detail':
      haptic(8);
      sfx.tap();
      panelMode = 'detail';
      cropPickerOpen = false;
      openDrawer = null;
      if (!isMobileViewport() && state.selectedTileId) {
        focusSelectedTile(state.selectedTileId, { onlyIfOccluded: true, zoom: false });
      }
      break;
    case 'back-quick':
      haptic(6);
      sfx.tap();
      panelMode = 'quick';
      cropPickerOpen = false;
      break;
    case 'close-panel':
      sfx.tap();
      clearSelectionInWorld();
      break;
    case 'toggle-crop-picker':
      haptic(6);
      sfx.tap();
      cropPickerOpen = !cropPickerOpen;
      renderHud();
      return;
    case 'enter-interior':
      haptic(14);
      sfx.tap();
      if (world3d) {
        openDrawer = null;
        panelMode = 'none';
        cropPickerOpen = false;
        world3d.enterInterior(el.dataset.tile, state);
      }
      break;
    case 'exit-interior':
      haptic(10);
      sfx.tap();
      if (world3d) {
        const prevTile = world3d.interiorTileId;
        world3d.exitInterior();
        if (prevTile) {
          selectTileInWorld(prevTile, { onlyIfOccluded: true, zoom: false });
        } else {
          clearSelectionInWorld();
        }
      }
      break;
    case 'interior-hot': {
      const idx = Number(el.dataset.idx);
      const act = world3d && world3d.interiorHotspots && world3d.interiorHotspots[idx];
      if (act) handleInteriorAction(act);
      return;
    }
    case 'upgrade-building': {
      haptic(18);
      const res = upgradeBuilding(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
        burstTileId: el.dataset.tile,
        burstKind: 'upgrade'
      })) {
        markDirty();
      }
      break;
    }
    case 'drawer':
      haptic(8);
      sfx.tap();
      openDrawer = openDrawer === el.dataset.drawer ? null : el.dataset.drawer;
      if (openDrawer) {
        panelMode = 'none';
        cropPickerOpen = false;
        world3d?.setSelectedTile?.(null);
      }
      break;
    case 'close-drawer':
      sfx.tap();
      openDrawer = null;
      break;
    case 'cam-rot-l':
      sfx.tap();
      if (world3d) world3d.rotateBy(-0.48);
      return;
    case 'cam-rot-r':
      sfx.tap();
      if (world3d) world3d.rotateBy(0.48);
      return;
    case 'cam-zoom-in':
      sfx.tap();
      if (world3d) world3d.zoomBy(-5);
      return;
    case 'cam-zoom-out':
      sfx.tap();
      if (world3d) world3d.zoomBy(5);
      return;
    case 'cam-reset':
      sfx.tap();
      if (world3d) world3d.resetCamera();
      return;
    case 'quick-assign': {
      haptic(10);
      const res = quickAssignToTile(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.assign(1),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'quick-unassign': {
      haptic(8);
      const res = quickUnassignFromTile(state, el.dataset.tile);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'fill-tile': {
      haptic(14);
      const res = fillTileWorkers(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (r) => sfx.assign(r?.assigned || 2),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'auto-assign': {
      haptic(14);
      const res = autoAssignIdleVillagers(state);
      if (handleSimAction(res, { onOk: (r) => sfx.assign(Math.min(4, r?.assigned || 2)) })) {
        markDirty();
      }
      break;
    }
    case 'rest-tired': {
      haptic(10);
      const res = restTiredVillagers(state);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'assign': {
      haptic(8);
      const res = assignVillager(state, el.dataset.villager, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.assign(1),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'unassign': {
      const res = unassignVillager(state, el.dataset.villager);
      if (handleSimAction(res, { onOk: () => sfx.unassign() })) {
        markDirty();
      }
      break;
    }
    case 'plant': {
      haptic(10);
      const res = plantCrop(state, el.dataset.tile, el.dataset.crop);
      if (handleSimAction(res, {
        onOk: () => sfx.plant(),
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        cropPickerOpen = false;
        markDirty();
      }
      break;
    }
    case 'manure': {
      haptic(10);
      const res = applyManure(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.manure(),
        burstTileId: el.dataset.tile,
        burstKind: 'manure'
      })) {
        markDirty();
      }
      break;
    }
    case 'water': {
      haptic(10);
      const res = emergencyWater(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: () => sfx.water(),
        burstTileId: el.dataset.tile,
        burstKind: 'water'
      })) {
        markDirty();
      }
      break;
    }
    case 'contest': {
      haptic(16);
      const res = startLaborContest(state, el.dataset.tile);
      if (handleSimAction(res, {
        onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); },
        burstTileId: el.dataset.tile,
        burstKind: 'work'
      })) {
        markDirty();
      }
      break;
    }
    case 'tech': {
      haptic(16);
      const res = researchTech(state, el.dataset.tech);
      if (handleSimAction(res, { onOk: (_r, d) => { if (!d.playedUpgrade) sfx.upgrade(); } })) {
        markDirty();
      }
      break;
    }
    case 'resolve': {
      haptic(10);
      const res = resolveEventChoice(state, el.dataset.choice);
      if (handleSimAction(res, { onOk: () => sfx.tap() })) {
        markDirty();
      }
      break;
    }
    case 'toggle-autopause':
      sfx.tap();
      state.autoPause = !state.autoPause;
      break;
    case 'reset':
      sfx.tap();
      state = createInitialState();
      lastFeedbackId = getMaxFeedbackId(state);
      openDrawer = null;
      panelMode = 'none';
      cropPickerOpen = false;
      resetResourceSnapshot();
      showToast(state.lastToast || '已重新开局（1965年 · 惊蛰）');
      if (world3d) {
        world3d.exitInterior();
        world3d.setSelectedTile?.(null);
        world3d.resetCamera();
      }
      markDirty();
      break;
    default:
      return;
  }

  saveState();
  renderHud();
});

window.addEventListener('resize', () => {
  scheduleMeasureBounds();
  renderHud();
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    sfx.tap();
    state.speed = state.speed === 0 ? 1 : 0;
    renderHud();
  } else if (e.key === '1') {
    sfx.tap();
    state.speed = 1;
    renderHud();
  } else if (e.key === '2') {
    sfx.tap();
    state.speed = 2;
    renderHud();
  } else if (e.key === '3' || e.key === '4') {
    sfx.tap();
    state.speed = 4;
    renderHud();
  } else if (e.code === 'KeyR') {
    sfx.tap();
    if (world3d) world3d.resetCamera();
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
    if (world3d) world3d.zoomBy(-5);
  } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
    if (world3d) world3d.zoomBy(5);
  } else if (e.code === 'Escape') {
    if (world3d && world3d.mode === 'interior') {
      sfx.tap();
      const prevTile = world3d.interiorTileId;
      world3d.exitInterior();
      if (prevTile) selectTileInWorld(prevTile, { onlyIfOccluded: true, zoom: false });
      else clearSelectionInWorld();
      renderHud();
    } else if (panelMode !== 'none' || openDrawer) {
      sfx.tap();
      clearSelectionInWorld();
      renderHud();
    }
  }
});

initHudMounts();
bindWorldLabelDragPassthrough();
initThreeWorld();
if (state.lastToast) showToast(state.lastToast);
renderHud();
scheduleMeasureBounds();

setInterval(() => {
  if (state.speed === 0 || state.activeModal) return;
  const steps = state.speed === 4 ? 4 : state.speed === 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    if (state.activeModal) break;
    tickDay(state);
  }
  syncToastFromState();
  drainFeedback();
  markDirty();
  if (state.dayInTerm === 1) saveState();
  renderHud();
}, 600);
