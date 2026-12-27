import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

import { VILLAGER_ROSTER } from '../src/data/villagerRoster.js';
import { CROPS } from '../src/data/crops.js';
import { createInitialState } from '../src/data/initialState.js';
import { ensureSpecialtyState } from '../src/engine/specialties.js';
import {
  pickVillagerVoice,
  pickHarvestChatter,
  getVillagerVoiceOffset,
  setVillagerVoiceOffset
} from '../src/data/villagerVoices.js';
import { renderVillagerCardHtml } from '../src/ui/hudViews.js';

if (typeof registerHooks === 'function') {
  registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.css')) {
        return { format: 'module', shortCircuit: true, source: '' };
      }
      return nextLoad(url, context);
    }
  });
}

const { createVillagerCardController } = await import('../src/ui/controllers/villagerCardController.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const VALID_MOODS = new Set(['cheerful', 'focused', 'alert', 'weary', 'steady']);

test('pickVillagerVoice deterministically covers all 120 roster villagers with non-empty quote, tag, and mood', () => {
  assert.equal(VILLAGER_ROSTER.length, 120);
  const state = createInitialState();
  state.termIndex = 2; // 惊蛰 (春)
  state.weather = '晴暖';
  state.droughtActive = false;
  state.morale = 70;

  const seenQuotes = new Set();
  for (const entry of VILLAGER_ROSTER) {
    const vA = pickVillagerVoice(entry, state, 0);
    const vB = pickVillagerVoice(entry, state, 0);
    assert.deepEqual(vA, vB, `Expected deterministic voice for ${entry.rosterId}`);
    assert.equal(typeof vA.quote, 'string');
    assert.ok(vA.quote.trim().length >= 8, `Expected meaningful quote for ${entry.rosterId}`);
    assert.equal(typeof vA.tag, 'string');
    assert.ok(vA.tag.trim().length > 0, `Expected non-empty tag for ${entry.rosterId}`);
    assert.ok(VALID_MOODS.has(vA.mood), `Unexpected mood "${vA.mood}" for ${entry.rosterId}`);
    seenQuotes.add(vA.quote);
  }
  assert.ok(seenQuotes.size >= 16, `Expected rich variety across 120 villagers, got ${seenQuotes.size}`);

  // Null / partial fallback safety
  const fallback = pickVillagerVoice(null, null, NaN);
  assert.ok(fallback.quote.length > 0 && fallback.tag.length > 0 && VALID_MOODS.has(fallback.mood));
});

test('pickVillagerVoice differentiates 4 seasons, weather types, stamina/sick, morale, and specialties', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);
  const villager = state.villagers[0];
  villager.stamina = 82;
  villager.sickTerms = 0;

  // 1. Four seasons differentiation (normal sunny weather, neutral morale)
  const seasonTerms = [
    { name: '春', termIndex: 2 },  // 惊蛰
    { name: '夏', termIndex: 8 },  // 芒种
    { name: '秋', termIndex: 15 }, // 秋分
    { name: '冬', termIndex: 20 }  // 大雪
  ];
  const seasonQuotes = new Set();
  const seasonTags = new Set();
  for (const s of seasonTerms) {
    const st = { ...state, termIndex: s.termIndex, weather: '晴暖', droughtActive: false, morale: 68 };
    const v0 = pickVillagerVoice(villager, st, 0);
    const v1 = pickVillagerVoice(villager, st, 1);
    seasonQuotes.add(v0.quote);
    seasonTags.add(v1.tag);
  }
  assert.equal(seasonQuotes.size, 4, 'All 4 seasons should produce distinct primary quotes');
  assert.equal(seasonTags.size, 4, 'All 4 seasons should produce distinct seasonal tags');

  // 2. Weather differentiation (晴 / 雨 / 旱 / 雪 / 大风)
  const weatherCases = [
    { key: 'sun', weather: '晴暖', droughtActive: false, termIndex: 3 },
    { key: 'rain', weather: '喜雨', droughtActive: false, termIndex: 5, expectTag: /喜雨/, expectMood: 'cheerful' },
    { key: 'drought', weather: '伏旱高温', droughtActive: true, termIndex: 10, expectTag: /抗旱/, expectMood: 'alert' },
    { key: 'snow', weather: '瑞雪', droughtActive: false, termIndex: 20, expectTag: /瑞雪/, expectMood: 'cheerful' },
    { key: 'wind', weather: '大风', droughtActive: false, termIndex: 7, expectTag: /防风/, expectMood: 'alert' }
  ];
  const weatherQuotes = new Set();
  for (const wc of weatherCases) {
    const st = { ...state, termIndex: wc.termIndex, weather: wc.weather, droughtActive: wc.droughtActive, morale: 68 };
    const v = pickVillagerVoice(villager, st, 0);
    weatherQuotes.add(v.quote);
    if (wc.expectTag) assert.match(v.tag, wc.expectTag);
    if (wc.expectMood) assert.equal(v.mood, wc.expectMood);
  }
  assert.equal(weatherQuotes.size, 5, 'All 5 weather modes should produce distinct quotes');

  // 3. Stamina / Sick / High morale / Low morale differentiation
  const normalState = { ...state, termIndex: 4, weather: '晴暖', droughtActive: false, morale: 68 };
  const tiredV = { ...villager, stamina: 16, sickTerms: 0 };
  const sickV = { ...villager, stamina: 40, sickTerms: 2 };
  const tiredVoice = pickVillagerVoice(tiredV, normalState, 0);
  const sickVoice = pickVillagerVoice(sickV, normalState, 0);
  const highMoraleVoice = pickVillagerVoice(villager, { ...normalState, morale: 92 }, 0);
  const lowMoraleVoice = pickVillagerVoice(villager, { ...normalState, morale: 28 }, 0);

  assert.equal(tiredVoice.mood, 'weary');
  assert.equal(tiredVoice.tag, '歇脚唠嗑');
  assert.equal(sickVoice.mood, 'weary');
  assert.equal(sickVoice.tag, '病休叮嘱');
  assert.notEqual(tiredVoice.quote, sickVoice.quote);

  assert.equal(highMoraleVoice.mood, 'cheerful');
  assert.match(highMoraleVoice.tag, /士气高涨/);
  assert.equal(lowMoraleVoice.mood, 'weary');
  assert.match(lowMoraleVoice.tag, /鼓劲宽心/);
  assert.notEqual(highMoraleVoice.quote, lowMoraleVoice.quote);

  // 4. Specialty & craft differentiation
  const waterV = { ...villager, specialty: { id: 'water', stars: 3, exp: 0 } };
  const livestockV = { ...villager, specialty: { id: 'livestock', stars: 3, exp: 0 } };
  const cookV = VILLAGER_ROSTER.find((r) => /炊事/.test(r.role));
  const woodV = VILLAGER_ROSTER.find((r) => /木工/.test(r.role));

  const wVoice = pickVillagerVoice(waterV, normalState, 0);
  const lVoice = pickVillagerVoice(livestockV, normalState, 0);
  const cVoice = pickVillagerVoice(cookV, normalState, 0);
  const wdVoice = pickVillagerVoice(woodV, normalState, 0);

  assert.match(wVoice.tag, /水利能手/);
  assert.match(lVoice.tag, /饲养员/);
  assert.match(cVoice.tag, /炊事帮厨/);
  assert.match(wdVoice.tag, /匠人好手/);
  assert.equal(new Set([wVoice.quote, lVoice.quote, cVoice.quote, wdVoice.quote]).size, 4);
});

test('variantOffset cycles across distinct contextual voices and handles negative/large offsets safely', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);
  const v = state.villagers[0]; // assigned to B1 (wheat)
  state.weather = '晴暖';
  state.droughtActive = false;
  state.morale = 68;

  const cycleQuotes = [0, 1, 2, 3].map((off) => pickVillagerVoice(v, state, off));
  assert.equal(new Set(cycleQuotes.map((x) => x.quote)).size, 4, 'Offsets 0..3 should yield 4 distinct quotes');
  assert.equal(cycleQuotes[3].tag, '农忙唠嗑', 'Assigned field villager slot 3 should surface crop chatter');

  const negVoice = pickVillagerVoice(v, state, -3);
  const posVoice = pickVillagerVoice(v, state, 3);
  assert.deepEqual(negVoice, posVoice);

  const highVoice = pickVillagerVoice(v, state, 99);
  assert.ok(highVoice.quote.length > 0 && highVoice.tag.length > 0);
});

test('pickHarvestChatter covers all defined crops and unknown crop fallback deterministically', () => {
  const state = createInitialState();
  const villager = state.villagers[0];
  const cropIds = Object.keys(CROPS);
  assert.ok(cropIds.length >= 8);

  const seen = new Set();
  for (const cropId of cropIds) {
    const a = pickHarvestChatter(villager, cropId, state);
    const b = pickHarvestChatter(villager, cropId, state);
    assert.equal(a, b);
    assert.equal(typeof a, 'string');
    assert.ok(a.trim().length >= 8, `Expected non-empty harvest chatter for ${cropId}`);
    seen.add(a);
  }
  assert.equal(seen.size, cropIds.length, 'Every crop should have tailored harvest chatter');

  const fallback = pickHarvestChatter(null, 'unknown_crop', null);
  assert.equal(typeof fallback, 'string');
  assert.ok(fallback.trim().length > 0);
});

test('renderVillagerCardHtml includes seasonal voice bar, respects voiceOffset, and prevents HTML injection', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);
  const villager = state.villagers[0];
  const tileB1 = state.tiles.find((t) => t.id === 'B1');

  const html0 = renderVillagerCardHtml({ state, villager, assignedTile: tileB1, voiceOffset: 0 });
  const html1 = renderVillagerCardHtml({ state, villager, assignedTile: tileB1, voiceOffset: 1 });
  const voice0 = pickVillagerVoice(villager, state, 0);
  const voice1 = pickVillagerVoice(villager, state, 1);

  assert.match(html0, /id="vc-voice-btn"/);
  assert.match(html0, /data-villager-voice-next="v1"/);
  assert.match(html0, /data-voice-offset="0"/);
  assert.ok(html0.includes(voice0.quote));
  assert.ok(html0.includes(voice0.tag));

  assert.match(html1, /data-voice-offset="1"/);
  assert.ok(html1.includes(voice1.quote));
  assert.notEqual(voice0.quote, voice1.quote);

  // Voice bar sits before bottom .vc-actions so bottom buttons are never obscured
  assert.ok(html0.indexOf('vc-voice-btn') < html0.indexOf('class="vc-actions"'));

  // XSS / HTML injection defense
  const evilVillager = {
    ...villager,
    id: 'v1" onclick="alert(1)',
    name: '<script>alert(1)</script>',
    role: '<img src=x onerror=alert(1)>',
    bio: '<b>恶意注入</b>"test'
  };
  const evilState = { ...state, weather: '<svg onload=alert(1)>' };
  const safeHtml = renderVillagerCardHtml({ state: evilState, villager: evilVillager, voiceOffset: 0 });
  assert.doesNotMatch(safeHtml, /<script>/i);
  assert.doesNotMatch(safeHtml, /<img\s+src=x/i);
  assert.doesNotMatch(safeHtml, /<svg\s+onload/i);
  assert.doesNotMatch(safeHtml, /onclick="alert\(1\)"/);
  assert.ok(safeHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(safeHtml.includes('&quot; onclick=&quot;alert(1)'));
});

test('villagerCardController opens card at offset 0, cycles voice via data-villager-voice-next click, and resets on clear', () => {
  const state = createInitialState();
  ensureSpecialtyState(state);
  const v = state.villagers[0];

  let selectedVillagerId = null;
  let hoveredVillager = null;
  const mounts = {
    panel: { innerHTML: '' },
    villagerHover: { innerHTML: '' }
  };
  const mountKeys = { panel: '', villagerHover: '' };
  const listeners = new Map();
  const fakeDoc = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type);
    }
  };

  const ctrl = createVillagerCardController({
    document: fakeDoc,
    getState: () => state,
    getTileById: (id) => state.tiles.find((t) => t.id === id) || null,
    getWorld3d: () => ({ mode: 'outdoor', setSelectedTile() {}, setSelectedVillager() {}, focusVillager() {} }),
    getMounts: () => mounts,
    getMountKeys: () => mountKeys,
    getPlacementInfo: () => null,
    getOpenDrawer: () => null,
    getSelectedVillagerId: () => selectedVillagerId,
    setSelectedVillagerId: (id) => { selectedVillagerId = id; },
    getHoveredVillager: () => hoveredVillager,
    setHoveredVillager: (h) => { hoveredVillager = h; },
    setPanelMode: () => {},
    setCropPickerOpen: () => {},
    setOpenDrawer: () => {},
    isMobileViewport: () => false
  });

  // Pre-set non-zero offset and verify selectVillagerInWorld resets cleanly to 0
  setVillagerVoiceOffset(v, 3);
  assert.equal(ctrl.selectVillagerInWorld(v.id), true);
  assert.equal(getVillagerVoiceOffset(v), 0);
  assert.equal(ctrl.renderSelectedVillagerCard({ enterAnim: true }), true);

  const initialVoice = pickVillagerVoice(v, state, 0);
  assert.ok(mounts.panel.innerHTML.includes(initialVoice.quote));
  assert.match(mounts.panel.innerHTML, /data-voice-offset="0"/);

  // Simulate delegated document click on [data-villager-voice-next]
  const clickHandler = listeners.get('click');
  assert.equal(typeof clickHandler, 'function');
  const fakeEvent = {
    target: {
      closest: (sel) => (sel === '[data-villager-voice-next]' ? { dataset: { villagerVoiceNext: v.id } } : null)
    }
  };
  clickHandler(fakeEvent);

  const nextVoice = pickVillagerVoice(v, state, 1);
  assert.equal(ctrl.getVoiceOffset(v.id), 1);
  assert.ok(mounts.panel.innerHTML.includes(nextVoice.quote));
  assert.match(mounts.panel.innerHTML, /data-voice-offset="1"/);
  assert.doesNotMatch(mounts.panel.innerHTML, /class="villager-card enter-anim"/, 'Soft voice switch should not replay slide-up animation');

  // Clear resets offset back to 0 and dispose cleans listener
  ctrl.clearVillagerSelection();
  assert.equal(getVillagerVoiceOffset(v), 0);
  ctrl.dispose();
  assert.equal(listeners.has('click'), false);
});

test('file size guardrails keep villagerVoices.js concise and hudViews.js well below 1800 lines / 85 KB', () => {
  const voicesPath = path.join(REPO_ROOT, 'src/data/villagerVoices.js');
  const hudPath = path.join(REPO_ROOT, 'src/ui/hudViews.js');

  const voicesLines = fs.readFileSync(voicesPath, 'utf8').split('\n').length;
  const hudBuf = fs.readFileSync(hudPath);
  const hudLines = hudBuf.toString('utf8').split('\n').length;

  assert.ok(voicesLines >= 100 && voicesLines <= 230, `Expected compact villagerVoices.js (100-230 lines), got ${voicesLines}`);
  assert.ok(hudLines < 1800, `Expected hudViews.js < 1800 lines, got ${hudLines}`);
  assert.ok(hudBuf.byteLength < 85 * 1024, `Expected hudViews.js < 85 KB, got ${hudBuf.byteLength}`);
});
