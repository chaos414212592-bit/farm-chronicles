import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateVisualUx } from '../scripts/evolution/evaluator.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function extractZIndex(css, regex) {
  const re = new RegExp(regex.source, 'g');
  let found = null;
  let m;
  while ((m = re.exec(css)) !== null) {
    const z = m[0].match(/z-index\s*:\s*(\d+)/);
    if (z) found = Number(z[1]);
  }
  assert.notEqual(found, null, `Expected z-index inside block matching ${regex}`);
  return found;
}

test('HUD & overlay z-index hierarchy maintains world-labels < hud-root <= hud-drawer < modal-backdrop', () => {
  const hudCss = readRepoFile('src/styles/hud.css');
  const sheetsCss = readRepoFile('src/styles/sheets.css');
  const tokensCss = readRepoFile('src/styles/tokens.css');

  const zWorldLabels = extractZIndex(hudCss, /#world-labels,\s*\.world-labels\s*\{[^}]*\}/);
  const zHudRoot = extractZIndex(hudCss, /\.hud-root\s*\{[^}]*\}/);
  const zDrawer = extractZIndex(sheetsCss, /(?:^|\n)\.hud-drawer\s*\{[^}]*\}/);
  const zModal = extractZIndex(sheetsCss, /\.modal-backdrop\s*\{[^}]*\}/);

  assert.equal(zWorldLabels, 5);
  assert.equal(zHudRoot, 20);
  assert.equal(zDrawer, 30);
  assert.equal(zModal, 100);
  assert.ok(zWorldLabels < zHudRoot && zHudRoot <= zDrawer && zDrawer < zModal);

  // Mobile portrait & landscape drawer rules should also keep z-index: 30
  const mobileDrawerMatches = [...sheetsCss.matchAll(/\.inspector-card,\s*\.hud-drawer\s*\{[^}]*z-index\s*:\s*(\d+)[^}]*\}/g)];
  assert.ok(mobileDrawerMatches.length >= 2, 'Expected mobile portrait and landscape drawer z-index rules');
  for (const m of mobileDrawerMatches) {
    assert.equal(Number(m[1]), 30);
  }

  // Guardrail: preserve overscroll-behavior: none
  assert.match(tokensCss, /overscroll-behavior\s*:\s*none/);
});

test('#world-labels defines smooth opacity suppression and disables .world-tag pointer-events when obscured', () => {
  const hudCss = readRepoFile('src/styles/hud.css');

  assert.match(
    hudCss,
    /#world-labels\.drawer-open,\s*#world-labels\.modal-open,\s*#world-labels\[data-obscured="true"\]\s*\{[^}]*opacity\s*:\s*0;[^}]*pointer-events\s*:\s*none;[^}]*transition\s*:\s*opacity\s+160ms\s+ease;[^}]*\}/
  );

  assert.match(
    hudCss,
    /#world-labels\.drawer-open\s+\.world-tag,\s*#world-labels\.modal-open\s+\.world-tag,\s*#world-labels\[data-obscured="true"\]\s+\.world-tag\s*\{[^}]*pointer-events\s*:\s*none;[^}]*\}/
  );
});

test('1280px top HUD layout prevents brand/term/speed overlap via flex-shrink guards and compact desktop rules', () => {
  const hudCss = readRepoFile('src/styles/hud.css');

  assert.match(hudCss, /\.brand-txt\s*\{[^}]*flex-shrink\s*:\s*0;[^}]*\}/);
  assert.match(hudCss, /\.term-box\s*\{[^}]*flex-shrink\s*:\s*0;[^}]*\}/);
  assert.match(hudCss, /@media\s*\(min-width:\s*1121px\)\s*and\s*\(max-width:\s*1400px\)\s*\{[\s\S]*\.hud-brand-pill\s+\.orders-hud-btn/);
});

test('app.js wires syncWorldLabelVisibility for drawers, modals, offline report, and mobile detail without breaking build/interior modes or offline boot order', () => {
  const appJs = readRepoFile('src/ui/app.js');

  assert.match(appJs, /function syncWorldLabelVisibility\s*\(/);
  assert.match(appJs, /wrap\.classList\.toggle\('drawer-open',\s*drawerOpen\)/);
  assert.match(appJs, /wrap\.classList\.toggle\('modal-open',\s*modalOpen\)/);
  assert.match(appJs, /wrap\.dataset\.obscured\s*=\s*'true'/);
  assert.match(appJs, /Boolean\(state\.activeModal\)\s*\|\|\s*isOfflineReportOpen\(\)/);
  assert.match(appJs, /panelMode\s*===\s*'detail'/);

  // Synced from renderHud, updateFloatingLabels, and presentOfflineReport
  const callMatches = appJs.match(/syncWorldLabelVisibility\(/g) || [];
  assert.ok(callMatches.length >= 3, `Expected >= 3 syncWorldLabelVisibility() call sites, got ${callMatches.length}`);

  // Build / move / road_erase and interior hotspot logic remain intact
  assert.match(appJs, /world3d\.mode === 'build' \|\| world3d\.mode === 'move' \|\| world3d\.mode === 'road_erase'/);
  assert.match(appJs, /world3d\.mode === 'interior'/);

  // Guardrail: ensure*State runs before settleOffline
  const ensureIdx = appJs.indexOf('ensureOfflineState(state);');
  const settleIdx = appJs.indexOf('settleOffline(state, Date.now());');
  assert.ok(ensureIdx > 0 && settleIdx > ensureIdx, 'ensureOfflineState must precede settleOffline');
});

test('evaluateVisualUx reports zOrderOk=true, hasDrawerLabelSuppression=true, and full 4/4 modalLabelLayering score', () => {
  const res = evaluateVisualUx({ repoRoot: REPO_ROOT });
  assert.equal(res.metrics.zOrderOk, true);
  assert.equal(res.metrics.hasDrawerLabelSuppression, true);
  assert.equal(res.breakdown.modalLabelLayering, 4);
  assert.equal(res.findings.some((f) => f.id === 'visual_drawer_label_occlusion'), false);
  assert.equal(res.findings.some((f) => f.id === 'visual_zindex_order'), false);
});

function extractMediaBlocks(css, headerRegex) {
  const blocks = [];
  const re = new RegExp(headerRegex.source, 'g');
  let m;
  while ((m = re.exec(css)) !== null) {
    const startBrace = css.indexOf('{', m.index);
    if (startBrace < 0) continue;
    let depth = 0;
    let end = startBrace;
    for (let i = startBrace; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    blocks.push(css.slice(m.index, end));
  }
  return blocks;
}

function assertCompactIconButtonRules(cssBlock, prefix, contextLabel) {
  const btnRe = new RegExp(`\\.${prefix}-hud-btn[^{]*\\{([^}]*)\\}`);
  const btnMatch = cssBlock.match(btnRe);
  assert.ok(btnMatch, `[${contextLabel}] Expected .${prefix}-hud-btn rule`);
  const btnBody = btnMatch[1];
  const minW = btnBody.match(/min-width\s*:\s*(\d+)px/);
  const minH = btnBody.match(/min-height\s*:\s*(\d+)px/);
  assert.ok(minW && Number(minW[1]) >= 36, `[${contextLabel}] Expected .${prefix}-hud-btn min-width >= 36px`);
  assert.ok(minH && Number(minH[1]) >= 36, `[${contextLabel}] Expected .${prefix}-hud-btn min-height >= 36px`);

  const labelRe = new RegExp(`\\.${prefix}-hud-label[^{]*\\{[^}]*display\\s*:\\s*none`);
  assert.match(cssBlock, labelRe, `[${contextLabel}] Expected .${prefix}-hud-label to be hidden via display: none`);

  const badgeRe = new RegExp(`\\.${prefix}-hud-badge[^{]*\\{([^}]*)\\}`);
  const badgeMatch = cssBlock.match(badgeRe);
  assert.ok(badgeMatch, `[${contextLabel}] Expected .${prefix}-hud-badge rule`);
  const badgeTop = badgeMatch[1].match(/top\s*:\s*(-?\d+)px/);
  const badgeRight = badgeMatch[1].match(/right\s*:\s*(-?\d+)px/);
  assert.ok(badgeTop && Number(badgeTop[1]) >= -3, `[${contextLabel}] Expected .${prefix}-hud-badge top tucked (>= -3px)`);
  assert.ok(badgeRight && Number(badgeRight[1]) >= -3, `[${contextLabel}] Expected .${prefix}-hud-badge right tucked (>= -3px)`);
}

test('mobile portrait (<=768px) enforces >=36px icon-only 3 buttons, tucked badges, safe-area padding, and readable wrap', () => {
  const hudCss = readRepoFile('src/styles/hud.css');
  const ordersCss = readRepoFile('src/styles/orders.css');
  const p1Css = readRepoFile('src/styles/p1.css');
  const p2Css = readRepoFile('src/styles/p2.css');

  const portraitHeader = /@media\s*\(max-width:\s*768px\)/;
  const hudPortrait = extractMediaBlocks(hudCss, portraitHeader).join('\n');
  const ordersPortrait = extractMediaBlocks(ordersCss, portraitHeader).join('\n');
  const p1Portrait = extractMediaBlocks(p1Css, portraitHeader).join('\n');
  const p2Portrait = extractMediaBlocks(p2Css, portraitHeader).join('\n');

  assert.ok(hudPortrait.length > 0, 'Expected @media (max-width: 768px) block in hud.css');
  assert.match(hudPortrait, /\.hud-brand-pill\s*\{[^}]*flex-wrap\s*:\s*wrap/);
  assert.match(hudPortrait, /\.hud-top-area\s*\{[^}]*var\(--safe-top\)/);
  assert.match(hudPortrait, /\.hud-quick-btns\s*\{[^}]*display\s*:\s*inline-flex/);
  assert.match(hudCss, /@media\s*\(max-width:\s*560px\)\s*\{[\s\S]*\.hud-brand-pill\s+\.term-box/);

  for (const prefix of ['orders', 'p1', 'p2']) {
    assertCompactIconButtonRules(hudPortrait, prefix, `hud.css <=768px`);
  }
  assertCompactIconButtonRules(ordersPortrait, 'orders', 'orders.css <=768px');
  assertCompactIconButtonRules(p1Portrait, 'p1', 'p1.css <=768px');
  assertCompactIconButtonRules(p2Portrait, 'p2', 'p2.css <=768px');
});

test('mobile landscape (max-height: 540px and orientation: landscape) hides 3 button labels, enforces >=36px targets, and keeps single-row safe layout', () => {
  const hudCss = readRepoFile('src/styles/hud.css');
  const ordersCss = readRepoFile('src/styles/orders.css');
  const p1Css = readRepoFile('src/styles/p1.css');
  const p2Css = readRepoFile('src/styles/p2.css');

  const landscapeHeader = /@media\s*\(max-height:\s*540px\)\s*and\s*\(orientation:\s*landscape\)/;
  const hudLandscape = extractMediaBlocks(hudCss, landscapeHeader).join('\n');
  const ordersLandscape = extractMediaBlocks(ordersCss, landscapeHeader).join('\n');
  const p1Landscape = extractMediaBlocks(p1Css, landscapeHeader).join('\n');
  const p2Landscape = extractMediaBlocks(p2Css, landscapeHeader).join('\n');

  assert.ok(hudLandscape.length > 0, 'Expected landscape <=540px block in hud.css');
  assert.match(hudLandscape, /\.hud-brand-pill\s*\{[^}]*flex-wrap\s*:\s*nowrap/);
  assert.match(hudLandscape, /\.hud-top-area\s*\{[^}]*var\(--safe-left/);
  assert.match(hudLandscape, /\.hud-top-area\s*\{[^}]*var\(--safe-right/);

  for (const prefix of ['orders', 'p1', 'p2']) {
    assertCompactIconButtonRules(hudLandscape, prefix, 'hud.css landscape <=540px');
  }
  assertCompactIconButtonRules(ordersLandscape, 'orders', 'orders.css landscape <=540px');
  assertCompactIconButtonRules(p1Landscape, 'p1', 'p1.css landscape <=540px');
  assertCompactIconButtonRules(p2Landscape, 'p2', 'p2.css landscape <=540px');
});

test('desktop top HUD preserves text labels, keeps .hud-quick-btns transparent on desktop, and adds breathing room to .idle-cta', () => {
  const hudCss = readRepoFile('src/styles/hud.css');
  const hudViewsJs = readRepoFile('src/ui/hudViews.js');

  assert.match(hudCss, /\.hud-quick-btns\s*\{\s*display\s*:\s*contents;\s*\}/);
  const idleMatch = hudCss.match(/\.idle-cta\s*\{([^}]*)\}/);
  assert.ok(idleMatch, 'Expected base .idle-cta rule in hud.css');
  const marginLeft = idleMatch[1].match(/margin-left\s*:\s*(\d+)px/);
  assert.ok(marginLeft && Number(marginLeft[1]) >= 4, `Expected desktop .idle-cta margin-left >= 4px, got ${marginLeft?.[0]}`);

  assert.match(hudViewsJs, /<div class="hud-quick-btns"[^>]*>[\s\S]*renderOrdersHudButtonHtml[\s\S]*renderP1HudButtonHtml[\s\S]*renderP2HudButtonHtml[\s\S]*id="btn-mute"[\s\S]*<\/div>/);
});

test('build catalog grid cards enforce equal-height flex alignment, 3-line description clamp, and bottom-anchored footer', () => {
  const sheetsCss = readRepoFile('src/styles/sheets.css');

  assert.match(sheetsCss, /\.build-grid\s*\{[^}]*align-items\s*:\s*stretch;/);
  assert.match(
    sheetsCss,
    /\.bp-card\s*\{[^}]*display\s*:\s*flex;[^}]*flex-direction\s*:\s*column;[^}]*height\s*:\s*100%;/
  );
  assert.match(
    sheetsCss,
    /\.bp-desc\s*\{[^}]*-webkit-line-clamp\s*:\s*3;[^}]*overflow\s*:\s*hidden;/
  );
  assert.match(sheetsCss, /\.bp-foot\s*\{[^}]*margin-top\s*:\s*auto;/);
  assert.match(sheetsCss, /\.bp-aura-chip\s*\{[^}]*text-overflow\s*:\s*ellipsis;/);
});

test('p1.css provides Jianghuai hand-painted ledger styling for Free Market classes matching marketView.js', () => {
  const p1Css = readRepoFile('src/styles/p1.css');
  const marketViewJs = readRepoFile('src/ui/marketView.js');

  for (const cls of [
    'market-panel',
    'market-banner',
    'market-safety-bar',
    'market-items-grid',
    'market-supplies-grid',
    'market-item-card',
    'market-supply-card',
    'market-item-actions',
    'market-log-section'
  ]) {
    assert.ok(marketViewJs.includes(cls), `Expected marketView.js to emit .${cls}`);
    assert.ok(p1Css.includes(`.${cls}`), `Expected p1.css to style .${cls}`);
  }

  assert.match(p1Css, /\.market-item-card\.trend-up\s*\{[^}]*border-top\s*:/);
  assert.match(p1Css, /\.market-item-card\.trend-down\s*\{[^}]*border-top\s*:/);
  assert.match(p1Css, /\.market-item-card\.trend-flat\s*\{[^}]*border-top\s*:/);
  assert.match(p1Css, /\.market-item-actions\s*\{[^}]*margin-top\s*:\s*auto;/);

  const p1Portrait = extractMediaBlocks(p1Css, /@media\s*\(max-width:\s*768px\)/).join('\n');
  assert.match(p1Portrait, /\.market-items-grid,\s*\.market-supplies-grid\s*\{[^}]*grid-template-columns\s*:\s*1fr;/);
});

test('sound.js exports playMarketDeal and playFestivalChime with headless Node safety and mute-switch gating', async () => {
  const { sfx, playMarketDeal, playFestivalChime } = await import('../src/ui/sound.js');

  assert.equal(typeof sfx.playMarketDeal, 'function');
  assert.equal(typeof sfx.playFestivalChime, 'function');
  assert.equal(typeof playMarketDeal, 'function');
  assert.equal(typeof playFestivalChime, 'function');

  // 1) Headless Node environment without window / AudioContext: must degrade cleanly without throwing
  assert.doesNotThrow(() => playMarketDeal());
  assert.doesNotThrow(() => playFestivalChime());
  assert.doesNotThrow(() => sfx.playMarketDeal());
  assert.doesNotThrow(() => sfx.playFestivalChime());

  // 2) Mock WebAudio context verifies note synthesis and mute switch enforcement
  let oscCount = 0;
  class MockAudioContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    resume() {
      return Promise.resolve();
    }
    createOscillator() {
      oscCount += 1;
      return {
        type: 'sine',
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {}
        },
        connect() {},
        start() {},
        stop() {}
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {}
        },
        connect() {}
      };
    }
  }

  const prevWindow = globalThis.window;
  const wasMuted = sfx.isMuted();
  try {
    globalThis.window = { AudioContext: MockAudioContext };
    if (sfx.isMuted()) sfx.toggleMute();

    oscCount = 0;
    playMarketDeal();
    assert.ok(oscCount >= 4, `Expected playMarketDeal to schedule >= 4 tones (abacus double-tap + wood echo), got ${oscCount}`);

    oscCount = 0;
    playFestivalChime();
    assert.ok(oscCount >= 6, `Expected playFestivalChime to schedule >= 6 tones (3-step pentatonic chord chime), got ${oscCount}`);

    // Mute must suppress all new tones
    sfx.toggleMute();
    assert.equal(sfx.isMuted(), true);
    oscCount = 0;
    playMarketDeal();
    playFestivalChime();
    assert.equal(oscCount, 0, 'Muted state must block playMarketDeal and playFestivalChime tones');
  } finally {
    if (sfx.isMuted() !== wasMuted) sfx.toggleMute();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});


