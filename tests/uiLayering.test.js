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
