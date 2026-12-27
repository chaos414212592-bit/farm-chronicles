import { getEntityWorldPos, getTerrainHeight } from '../../world3d/TerrainAndFoliage.js';
import { sfx } from '../sound.js';
import { launchFlyingTokens, triggerSealStamp } from '../fxJuice.js';

export function getMaxFeedbackId(st) {
  if (!st || !Array.isArray(st.recentFeedback) || st.recentFeedback.length === 0) return 0;
  return st.recentFeedback.reduce((m, f) => (f && f.id > m ? f.id : m), 0);
}

export function haptic(ms = 10) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // ignore unsupported environments
  }
}

export function formatQualityModeFeedback(mode) {
  return (mode?.mode || mode) === 'eco'
    ? '已切换省电画质：30帧自适应 · 关抗锯齿模糊，显著降温省电'
    : '已切换高清画质：60帧柔影细节，适合电脑大屏';
}

export function notifyQualityModeChange(mode, target) {
  const msg = formatQualityModeFeedback(mode);
  if (typeof target === 'function') target(msg);
  else target?.showToast?.(msg);
  return msg;
}

export function createFeedbackController(ctx) {
  const initState = ctx.getState();
  let prevRes = {
    grain: Math.floor(initState.grain),
    pop: initState.villagers.length,
    workpoints: Math.floor(initState.workpoints),
    manure: initState.manure,
    redFlags: initState.redFlags
  };
  const resBump = { grain: '', pop: '', workpoints: '', manure: '', redFlags: '' };
  const resBumpTimers = {};

  let lastFeedbackId = getMaxFeedbackId(initState);
  let toastVisible = Boolean(initState.lastToast);
  let toastTone = '';
  let toastShake = false;
  let toastSeq = 0;
  let lastSeenToast = initState.lastToast || '';
  let toastTimer = null;

  function showToast(msg, { tone = '', shake = false } = {}) {
    if (!msg) return;
    const state = ctx.getState();
    state.lastToast = msg;
    lastSeenToast = msg;
    toastTone = tone;
    toastShake = shake;
    toastSeq += 1;
    toastVisible = true;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastVisible = false;
      toastShake = false;
      ctx.renderHud();
    }, 3400);
  }

  function syncToastFromState() {
    const state = ctx.getState();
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
    const state = ctx.getState();
    const cur = {
      grain: Math.floor(state.grain),
      pop: state.villagers.length,
      workpoints: Math.floor(state.workpoints),
      manure: state.manure,
      redFlags: state.redFlags
    };
    const dGrain = cur.grain - prevRes.grain;
    if (dGrain >= 1) triggerResBump('grain', 'bump-up');
    else if (dGrain <= -15) triggerResBump('grain', 'bump-down');

    const dPop = cur.pop - prevRes.pop;
    if (dPop > 0) triggerResBump('pop', 'bump-up');
    else if (dPop < 0) triggerResBump('pop', 'bump-down');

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
    const state = ctx.getState();
    prevRes = {
      grain: Math.floor(state.grain),
      pop: state.villagers.length,
      workpoints: Math.floor(state.workpoints),
      manure: state.manure,
      redFlags: state.redFlags
    };
    for (const k of Object.keys(resBump)) {
      resBump[k] = '';
      if (resBumpTimers[k]) clearTimeout(resBumpTimers[k]);
    }
  }

  function syncFeedbackCursor() {
    lastFeedbackId = getMaxFeedbackId(ctx.getState());
  }

  function projectTileScreen(tileId) {
    let x = window.innerWidth * 0.5;
    let y = window.innerHeight * 0.42;
    const world3d = ctx.getWorld3d();
    const tile = tileId ? ctx.getTileById(tileId) : null;
    if (world3d && world3d.mode === 'outdoor' && tile) {
      const pos = getEntityWorldPos(tile);
      const baseY = getTerrainHeight(pos.x, pos.z);
      ctx.projVec.set(pos.x, baseY + (pos.labelY || 2.4) + 0.55, pos.z);
      const scr = world3d.projectToScreen(ctx.projVec);
      if (scr && scr.x >= 20 && scr.x <= window.innerWidth - 20 && scr.y >= 40 && scr.y <= window.innerHeight - 40) {
        x = scr.x;
        y = scr.y;
      }
    }
    return { x, y };
  }

  function spawnWorldPopup(tileId, text, tone = 'gold', staggerIdx = 0) {
    const layer = document.getElementById('fx-layer');
    if (!layer || !text) return;

    while (layer.children.length >= 6) {
      layer.removeChild(layer.firstElementChild);
    }

    const origin = projectTileScreen(tileId);
    const jitterX = (Math.random() - 0.5) * 24;
    const { topSafeY, bottomSafeY } = ctx.getSafeBounds();
    const minY = topSafeY + 12;
    const maxY = Math.max(minY + 32, bottomSafeY - 12);
    const clampedX = Math.max(56, Math.min(window.innerWidth - 56, origin.x + jitterX));
    const clampedY = Math.max(minY, Math.min(maxY, origin.y - staggerIdx * 24));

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
    const state = ctx.getState();
    const world3d = ctx.getWorld3d();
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
      const origin = projectTileScreen(fb.tileId);

      let burstKind = null;
      if (fb.type === 'harvest' || fb.type === 'self_plot') {
        burstKind = 'harvest';
        launchFlyingTokens({
          fromX: origin.x,
          fromY: origin.y,
          targetSelector: '#res-val-grain',
          count: fb.type === 'harvest' ? 7 : 4,
          kind: 'grain',
          onArrive: () => triggerResBump('grain', 'bump-up')
        });
        if (!playedHarvest) {
          sfx.harvest();
          playedHarvest = true;
        }
      } else if (fb.type === 'upgrade' || fb.type === 'project' || fb.type === 'unlock' || fb.type === 'tech') {
        burstKind = 'upgrade';
        triggerSealStamp({
          label: fb.type === 'upgrade' ? '建筑蜕变' : fb.type === 'tech' ? '农技已推广' : '工程落成',
          sub: fb.text,
          tone: fb.type === 'upgrade' ? 'gold' : 'red'
        });
        if (!playedUpgrade) {
          sfx.upgrade();
          playedUpgrade = true;
        }
      } else if (fb.type === 'water') {
        burstKind = 'water';
      } else if (fb.type === 'manure') {
        burstKind = 'manure';
        launchFlyingTokens({
          fromX: origin.x,
          fromY: origin.y,
          targetSelector: '#res-val-manure',
          count: 4,
          kind: 'manure',
          onArrive: () => triggerResBump('manure', 'bump-up')
        });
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

  function handleSimAction(res, { onOk, burstTileId, burstKind, popupTileId, popupText, popupTone } = {}) {
    if (res && res.ok === false) {
      showToast(res.msg || '当前无法执行此操作', { tone: 'error', shake: true });
      sfx.error();
      haptic(18);
      return false;
    }
    syncToastFromState();
    if (res && res.msg && res.msg !== lastSeenToast) {
      showToast(res.msg);
    }
    const drained = drainFeedback();
    if (popupText && popupTileId && drained.burstKeys.size === 0) {
      spawnWorldPopup(popupTileId, popupText, popupTone || 'gold', 0);
    }
    const world3d = ctx.getWorld3d();
    if (burstTileId && burstKind && !drained.burstKeys.has(`${burstTileId}:${burstKind}`)) {
      world3d?.spawnBurst?.(burstTileId, burstKind);
    }
    if (onOk) onOk(res, drained);
    return true;
  }

  return {
    getResBump: () => resBump,
    getToastState: () => ({ toastVisible, toastTone, toastShake, toastSeq }),
    showToast,
    notifyQualityModeChange: (mode) => notifyQualityModeChange(mode, showToast),
    syncToastFromState,
    triggerResBump,
    trackResourceChanges,
    resetResourceSnapshot,
    syncFeedbackCursor,
    projectTileScreen,
    spawnWorldPopup,
    drainFeedback,
    handleSimAction
  };
}
