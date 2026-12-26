// 青禾村编年史 3D · 触感反馈与微动效引擎（飞穗入仓 / 朱红印章 / 节气水墨横幅 / 移动端抽屉下拉手势）

const targetGlowTimers = new WeakMap();
let activeSealTimer = null;
let activeSealFadeTimer = null;
let activeTermTimer = null;

function getFxLayer() {
  if (typeof document === 'undefined') return null;
  return document.getElementById('fx-layer') || document.body;
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function sanitizeToken(raw, fallback) {
  const cleaned = String(raw || '').trim().replace(/[^a-z0-9_-]/gi, '');
  return cleaned || fallback;
}

function normalizeSeasonKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'spring' || s === '春') return 'spring';
  if (s === 'summer' || s === '夏') return 'summer';
  if (s === 'autumn' || s === 'fall' || s === '秋') return 'autumn';
  if (s === 'winter' || s === '冬') return 'winter';
  return 'spring';
}

function applyTargetGlow(targetSelector, fallbackEl) {
  const el = (targetSelector && document.querySelector(targetSelector)) || fallbackEl;
  if (!el || !el.isConnected) return null;

  const prevTimer = targetGlowTimers.get(el);
  if (prevTimer) clearTimeout(prevTimer);

  el.classList.remove('fx-target-glow');
  void el.offsetWidth;
  el.classList.add('fx-target-glow');

  const timer = setTimeout(() => {
    el.classList.remove('fx-target-glow');
    if (targetGlowTimers.get(el) === timer) {
      targetGlowTimers.delete(el);
    }
  }, 320);

  targetGlowTimers.set(el, timer);
  return el;
}

/**
 * 1. 资源颗粒抛物线飞入顶部 HUD（金穗 / 农肥叶滴 / 工分算珠）
 */
export function launchFlyingTokens({
  fromX,
  fromY,
  targetSelector,
  count = 6,
  kind = 'grain',
  onArrive
} = {}) {
  const targetEl = targetSelector ? document.querySelector(targetSelector) : null;
  if (!targetEl || prefersReducedMotion()) {
    onArrive?.();
    return;
  }

  const targetRect = targetEl.getBoundingClientRect();
  if (targetRect.width === 0 && targetRect.height === 0) {
    onArrive?.();
    return;
  }

  const layer = getFxLayer();
  if (!layer) {
    onArrive?.();
    return;
  }

  const layerRect = layer === document.body
    ? { left: 0, top: 0 }
    : layer.getBoundingClientRect();

  const startViewportX = Number.isFinite(fromX) ? fromX : window.innerWidth * 0.5;
  const startViewportY = Number.isFinite(fromY) ? fromY : window.innerHeight * 0.45;
  const originX = startViewportX - layerRect.left;
  const originY = startViewportY - layerRect.top;
  const destX = (targetRect.left + targetRect.width * 0.5) - layerRect.left;
  const destY = (targetRect.top + targetRect.height * 0.5) - layerRect.top;

  const safeCount = Math.min(10, Math.max(1, Math.round(Number(count) || 1)));
  const safeKind = sanitizeToken(kind, 'grain');
  const duration = 540;
  const stagger = 36;

  const dx = destX - originX;
  const dy = destY - originY;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 1 ? -dy / dist : 0;
  const ny = dist > 1 ? dx / dist : -1;
  const maxBow = Math.min(58, Math.max(20, dist * 0.17));
  const liftY = Math.min(54, Math.max(18, dist * 0.14));

  const particles = [];
  for (let i = 0; i < safeCount; i++) {
    const el = document.createElement('span');
    el.className = `fx-fly-token kind-${safeKind}`;
    el.setAttribute('aria-hidden', 'true');

    const angle = (i / safeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const spreadR = safeCount === 1 ? 0 : 7 + Math.random() * 11;
    const sx = originX + Math.cos(angle) * spreadR;
    const sy = originY + Math.sin(angle) * spreadR;

    const fan = safeCount === 1 ? 0.35 : ((i / (safeCount - 1)) - 0.5) * 2;
    const bow = fan * maxBow + (Math.random() - 0.5) * 14;
    const ctrlX = (sx + destX) * 0.5 + nx * bow;
    const ctrlY = (sy + destY) * 0.5 + ny * bow - liftY;

    el.style.opacity = '0';
    el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(0.55)`;
    layer.appendChild(el);

    particles.push({
      el,
      sx,
      sy,
      ctrlX,
      ctrlY,
      delay: i * stagger,
      done: false
    });
  }

  const startTime = performance.now();
  let remaining = safeCount;

  const step = (now) => {
    const elapsed = now - startTime;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.done) continue;

      const localElapsed = elapsed - p.delay;
      if (localElapsed < 0) continue;

      const rawT = Math.min(1, localElapsed / duration);
      if (rawT >= 1) {
        p.done = true;
        remaining -= 1;
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
        continue;
      }

      if (!p.el.isConnected) continue;

      // Snappy launch with smooth magnetic deceleration into target
      const t = 1 - Math.pow(1 - rawT, 2.35);
      const inv = 1 - t;
      const x = inv * inv * p.sx + 2 * inv * t * p.ctrlX + t * t * destX;
      const y = inv * inv * p.sy + 2 * inv * t * p.ctrlY + t * t * destY;

      // Organic scale pop along flight arc
      const scale = rawT < 0.25
        ? 0.55 + (rawT / 0.25) * 0.57
        : 1.12 - ((rawT - 0.25) / 0.75) * 0.44;

      const opacity = rawT < 0.12
        ? rawT / 0.12
        : rawT > 0.88
          ? Math.max(0.15, (1 - rawT) / 0.12)
          : 1;

      p.el.style.opacity = opacity.toFixed(3);
      p.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    }

    if (remaining > 0) {
      requestAnimationFrame(step);
    } else {
      const firstTarget = applyTargetGlow(targetSelector, targetEl);
      onArrive?.();
      if (firstTarget && !firstTarget.isConnected && targetSelector) {
        applyTargetGlow(targetSelector, null);
      }
    }
  };

  requestAnimationFrame(step);
}

/**
 * 2. 中式朱红/鎏金双框印章落印动效（自动去重，不叠印）
 */
export function triggerSealStamp({ label, sub = '', tone = 'red' } = {}) {
  const cleanLabel = String(label || '').trim();
  if (!cleanLabel) return;

  const layer = getFxLayer();
  if (!layer) return;

  if (activeSealFadeTimer) {
    clearTimeout(activeSealFadeTimer);
    activeSealFadeTimer = null;
  }
  if (activeSealTimer) {
    clearTimeout(activeSealTimer);
    activeSealTimer = null;
  }

  for (const prev of layer.querySelectorAll('.fx-seal-overlay')) {
    prev.remove();
  }

  const safeTone = sanitizeToken(tone, 'red');
  const overlay = document.createElement('div');
  overlay.className = `fx-seal-overlay tone-${safeTone}`;
  overlay.setAttribute('aria-hidden', 'true');

  const ring = document.createElement('div');
  ring.className = 'fx-seal-ring';

  const box = document.createElement('div');
  box.className = 'fx-seal-box';

  const inner = document.createElement('div');
  inner.className = 'fx-seal-inner';

  const labelEl = document.createElement('span');
  labelEl.className = 'fx-seal-label';
  labelEl.textContent = cleanLabel;
  inner.appendChild(labelEl);

  const cleanSub = String(sub || '').trim();
  if (cleanSub) {
    const subEl = document.createElement('span');
    subEl.className = 'fx-seal-sub';
    subEl.textContent = cleanSub;
    inner.appendChild(subEl);
  }

  box.appendChild(inner);
  overlay.appendChild(ring);
  overlay.appendChild(box);
  layer.appendChild(overlay);

  const reduced = prefersReducedMotion();
  activeSealFadeTimer = setTimeout(() => {
    activeSealFadeTimer = null;
    if (overlay.isConnected) {
      overlay.classList.add('is-fading');
    }
  }, 1150);

  activeSealTimer = setTimeout(() => {
    activeSealTimer = null;
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
  }, reduced ? 1160 : 1410);
}

/**
 * 3. 二十四节气交替宣纸水墨横幅（非阻塞，自动替换旧横幅）
 */
export function triggerTermTransition({
  year,
  termName,
  seasonKey = 'spring',
  keyNode = '',
  proverb = ''
} = {}) {
  const cleanTerm = String(termName || '').trim();
  if (!cleanTerm) return;

  const layer = getFxLayer();
  if (!layer) return;

  if (activeTermTimer) {
    clearTimeout(activeTermTimer);
    activeTermTimer = null;
  }

  for (const prev of layer.querySelectorAll('.fx-term-banner')) {
    prev.remove();
  }

  const safeSeason = normalizeSeasonKey(seasonKey);
  const banner = document.createElement('div');
  banner.className = `fx-term-banner season-${safeSeason}`;
  banner.setAttribute('aria-hidden', 'true');

  const ruleL = document.createElement('span');
  ruleL.className = 'fx-term-rule fx-term-rule-l';

  const content = document.createElement('div');
  content.className = 'fx-term-content';

  const head = document.createElement('div');
  head.className = 'fx-term-head';

  const titleEl = document.createElement('span');
  titleEl.className = 'fx-term-title';
  const hasYear = year !== undefined && year !== null && String(year).trim() !== '';
  titleEl.textContent = hasYear ? `${year}年 · ${cleanTerm}` : cleanTerm;
  head.appendChild(titleEl);

  const cleanKeyNode = String(keyNode || '').trim();
  if (cleanKeyNode) {
    const chip = document.createElement('span');
    chip.className = 'fx-term-seal';
    chip.textContent = cleanKeyNode;
    head.appendChild(chip);
  }

  content.appendChild(head);

  const cleanProverb = String(proverb || '').trim();
  if (cleanProverb) {
    const proverbEl = document.createElement('div');
    proverbEl.className = 'fx-term-proverb';
    proverbEl.textContent = cleanProverb;
    content.appendChild(proverbEl);
  }

  const ruleR = document.createElement('span');
  ruleR.className = 'fx-term-rule fx-term-rule-r';

  banner.appendChild(ruleL);
  banner.appendChild(content);
  banner.appendChild(ruleR);
  layer.appendChild(banner);

  activeTermTimer = setTimeout(() => {
    activeTermTimer = null;
    if (banner.parentNode) banner.parentNode.removeChild(banner);
  }, 1580);
}

/**
 * 4. 移动端竖屏抽屉/详情卡下拉关闭手势（事件委托，被动监听）
 */
export function attachSheetSwipeDismiss(panelMountEl, onDismiss) {
  if (!panelMountEl || typeof panelMountEl.addEventListener !== 'function') {
    return () => {};
  }

  const SHEET_SELECTOR = '.inspector-card, .hud-drawer';
  const isMobilePortrait = () =>
    typeof window !== 'undefined' &&
    window.innerWidth <= 768 &&
    window.innerHeight >= window.innerWidth;

  let gesture = null;
  let resetTimer = null;

  const clearResetTimer = () => {
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
  };

  const clearInlineStyles = (sheet) => {
    if (!sheet) return;
    sheet.classList.remove('is-swiping');
    sheet.style.transform = '';
    sheet.style.transition = '';
    sheet.style.opacity = '';
    sheet.style.willChange = '';
    delete sheet.dataset.fxDismissing;
  };

  const findTrackedTouch = (touchList, id) => {
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === id) return touchList[i];
    }
    return null;
  };

  const onTouchStart = (e) => {
    if (!isMobilePortrait()) return;
    if (!e.touches || e.touches.length !== 1) return;

    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const sheet = target.closest(SHEET_SELECTOR);
    if (!sheet || !panelMountEl.contains(sheet)) return;
    if (sheet.dataset.fxDismissing === '1') return;

    const inHead = Boolean(target.closest('.sheet-head, .sheet-handle'));
    const sheetBody = target.closest('.sheet-body');

    if (!inHead && (!sheetBody || sheetBody.scrollTop > 0)) {
      return;
    }

    const touch = e.touches[0];
    const now = performance.now();

    gesture = {
      touchId: touch.identifier,
      sheet,
      fromHead: inHead,
      sheetBody,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: now,
      lastY: touch.clientY,
      lastTime: now,
      velocity: 0,
      dy: 0,
      mode: 'pending'
    };
  };

  const onTouchMove = (e) => {
    if (!gesture) return;
    if (!e.touches || e.touches.length !== 1) {
      if (gesture.mode === 'swiping') {
        clearInlineStyles(gesture.sheet);
      }
      gesture = null;
      return;
    }

    const touch = findTrackedTouch(e.touches, gesture.touchId);
    if (!touch) return;

    // Re-resolve sheet gracefully if panel re-rendered mid-drag
    if (!gesture.sheet.isConnected) {
      const nextSheet = panelMountEl.querySelector(SHEET_SELECTOR);
      if (!nextSheet) {
        gesture = null;
        return;
      }
      gesture.sheet = nextSheet;
      if (gesture.mode === 'swiping') {
        nextSheet.classList.add('is-swiping');
      }
    }

    const dx = touch.clientX - gesture.startX;
    const dy = touch.clientY - gesture.startY;

    if (gesture.mode === 'pending') {
      if (!gesture.fromHead && gesture.sheetBody && gesture.sheetBody.scrollTop > 0) {
        gesture.mode = 'scrolling';
        return;
      }

      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        return;
      }

      if (dy <= 0 || Math.abs(dx) > dy * 1.15) {
        gesture.mode = 'scrolling';
        return;
      }

      gesture.mode = 'swiping';
      clearResetTimer();
      gesture.sheet.style.transition = '';
      gesture.sheet.style.willChange = 'transform';
      gesture.sheet.classList.add('is-swiping');
    }

    if (gesture.mode !== 'swiping') return;

    const clampedDy = Math.max(0, dy);
    const now = performance.now();
    const dt = now - gesture.lastTime;
    if (dt > 0) {
      const instVelocity = (touch.clientY - gesture.lastY) / dt;
      gesture.velocity = gesture.velocity * 0.4 + instVelocity * 0.6;
      gesture.lastY = touch.clientY;
      gesture.lastTime = now;
    }

    gesture.dy = clampedDy;
    gesture.sheet.style.transform = `translate3d(0, ${clampedDy.toFixed(1)}px, 0)`;
  };

  const finishGesture = (cancelled) => {
    if (!gesture) return;
    const g = gesture;
    gesture = null;

    if (g.mode !== 'swiping') return;

    const sheet = g.sheet.isConnected ? g.sheet : panelMountEl.querySelector(SHEET_SELECTOR);
    if (!sheet) return;

    const totalDt = Math.max(1, performance.now() - g.startTime);
    const avgVelocity = g.dy / totalDt;
    const effectiveVelocity = g.velocity < -0.15 ? g.velocity : Math.max(g.velocity, avgVelocity);
    const shouldDismiss = !cancelled && (g.dy > 68 || effectiveVelocity > 0.55);

    if (shouldDismiss) {
      if (prefersReducedMotion()) {
        clearInlineStyles(sheet);
        onDismiss?.();
        return;
      }

      sheet.dataset.fxDismissing = '1';
      sheet.classList.remove('is-swiping');
      sheet.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out';
      sheet.style.transform = 'translate3d(0, 100%, 0)';
      sheet.style.opacity = '0.25';

      clearResetTimer();
      resetTimer = setTimeout(() => {
        resetTimer = null;
        clearInlineStyles(sheet);
        onDismiss?.();
      }, 160);
    } else {
      sheet.classList.remove('is-swiping');
      if (prefersReducedMotion()) {
        clearInlineStyles(sheet);
        return;
      }

      sheet.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      sheet.style.transform = 'translate3d(0, 0, 0)';

      clearResetTimer();
      resetTimer = setTimeout(() => {
        resetTimer = null;
        clearInlineStyles(sheet);
      }, 230);
    }
  };

  const onTouchEnd = () => finishGesture(false);
  const onTouchCancel = () => finishGesture(true);

  panelMountEl.addEventListener('touchstart', onTouchStart, { passive: true });
  panelMountEl.addEventListener('touchmove', onTouchMove, { passive: true });
  panelMountEl.addEventListener('touchend', onTouchEnd, { passive: true });
  panelMountEl.addEventListener('touchcancel', onTouchCancel, { passive: true });

  return () => {
    clearResetTimer();
    panelMountEl.removeEventListener('touchstart', onTouchStart);
    panelMountEl.removeEventListener('touchmove', onTouchMove);
    panelMountEl.removeEventListener('touchend', onTouchEnd);
    panelMountEl.removeEventListener('touchcancel', onTouchCancel);
  };
}
