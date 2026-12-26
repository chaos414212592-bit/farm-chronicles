import test from 'node:test';
import assert from 'node:assert/strict';

import { VILLAGER_ROSTER } from '../src/data/villagerRoster.js';
import { CROPS } from '../src/data/crops.js';
import { DAYS_PER_TERM } from '../src/data/solarTerms.js';
import { createInitialState } from '../src/data/initialState.js';
import {
  SPECIALTIES,
  SPECIALTY_IDS,
  ROSTER_SPECIALTY_MAP,
  STAR_THRESHOLDS,
  MAX_STARS,
  getSpecialtyDistribution,
  mapRosterEntryToSpecialty
} from '../src/data/specialties.js';
import {
  ensureSpecialtyState,
  getVillagerSpecialty,
  getTileSpecialtyBonus,
  getTeamSpecialtyBonus,
  computeSpecialtyBonus,
  gainProficiency,
  getMatchingSpecialtiesForTile
} from '../src/engine/specialties.js';
import {
  assignVillager,
  quickAssignToTile,
  autoAssignIdleVillagers,
  computeCropYieldBreakdown,
  applyManure,
  emergencyWater,
  placeBuilding,
  harvestField,
  tickDay,
  recruitVillager,
  getTileWorkers
} from '../src/engine/simulation.js';
import { renderRosterGalleryItemsHtml, renderDrawerHtml } from '../src/ui/sheetViews.js';
import { renderQuickBarHtml } from '../src/ui/hudViews.js';

const fixedRng = () => 0.5;

test('specialties catalog defines 10 specialties and assigns all 120 roster villagers deterministically with balanced distribution', () => {
  assert.equal(SPECIALTY_IDS.length, 10);
  for (const id of SPECIALTY_IDS) {
    const def = SPECIALTIES[id];
    assert.ok(def, `specialty ${id} exists`);
    assert.ok(def.name && def.icon && def.color && def.duty && def.desc);
    assert.ok(def.channels && Object.keys(def.channels).length >= 1);
  }

  assert.equal(VILLAGER_ROSTER.length, 120);
  for (const entry of VILLAGER_ROSTER) {
    const mapped = ROSTER_SPECIALTY_MAP[entry.rosterId];
    assert.ok(SPECIALTIES[mapped], `${entry.name} (${entry.rosterId}) has valid specialty: ${mapped}`);
    // Deterministic check
    assert.equal(mapRosterEntryToSpecialty(entry), mapped);
  }

  const dist = getSpecialtyDistribution();
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  assert.equal(total, 120);
  for (const id of SPECIALTY_IDS) {
    assert.ok(dist[id] >= 5 && dist[id] <= 28, `balanced count for ${id}: ${dist[id]}`);
  }
});

test('specialty bonus formula scales as base * (1 + 0.12 * (stars - 1)) and gives zero penalty when mismatched', () => {
  const base = SPECIALTIES.rice.channels.yield; // 0.10
  assert.equal(computeSpecialtyBonus(base, 1), 0.10);
  assert.equal(computeSpecialtyBonus(base, 2), +(base * 1.12).toFixed(4));
  assert.equal(computeSpecialtyBonus(base, 3), +(base * 1.24).toFixed(4));
  assert.equal(computeSpecialtyBonus(base, 4), +(base * 1.36).toFixed(4));
  assert.equal(computeSpecialtyBonus(base, 5), +(base * 1.48).toFixed(4));

  const s = createInitialState();
  s.villagers.forEach((v) => { v.assignedTileId = null; });
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.fertility = 70;
  b1.moisture = 70;
  b1.sownIdeal = false;
  b1.synergies.granary = false;
  b1.cropId = 'rice';

  const baseBreakdown = computeCropYieldBreakdown(s, b1, CROPS.rice);

  // Assign a wheat specialist (mismatched on rice field) -> no penalty
  const wheatV = s.villagers.find((v) => v.specialty.id === 'wheat');
  assert.ok(wheatV);
  wheatV.assignedTileId = 'B1';
  const mismatched = computeCropYieldBreakdown(s, b1, CROPS.rice);
  assert.equal(mismatched.total, baseBreakdown.total, 'mismatched specialty imposes zero penalty');
  assert.ok(!mismatched.tags.some((t) => t.startsWith('社员特长')));

  // Swap to a rice specialist -> +10% at 1 star, +48% of base (+14.8%) at 5 stars
  wheatV.assignedTileId = null;
  const riceV = s.villagers.find((v) => v.specialty.id === 'rice');
  assert.ok(riceV);
  riceV.specialty = { id: 'rice', stars: 1, exp: 0 };
  riceV.assignedTileId = 'B1';
  const star1 = computeCropYieldBreakdown(s, b1, CROPS.rice);
  assert.ok(star1.tags.includes('社员特长+10%'));
  assert.equal(star1.total, Math.round(CROPS.rice.baseYield * 1.10));

  riceV.specialty = { id: 'rice', stars: 5, exp: 0 };
  const star5 = computeCropYieldBreakdown(s, b1, CROPS.rice);
  assert.equal(getTileSpecialtyBonus(s, b1, { cropId: 'rice' }).yield, 0.148);
  assert.ok(star5.tags.includes('社员特长+15%'));
  assert.ok(star5.total > star1.total);
});

test('building and field actions apply specialty bonuses (manure, water, build, livestock, research, scorer, keeper)', () => {
  // 1. Manure apply (积肥能手)
  const s1 = createInitialState();
  s1.villagers.forEach((v) => { v.assignedTileId = null; });
  const b2 = s1.tiles.find((t) => t.id === 'B2');
  b2.fertility = 40;
  const manureV = s1.villagers.find((v) => v.specialty.id === 'manure');
  manureV.specialty = { id: 'manure', stars: 1, exp: 0 };
  manureV.assignedTileId = 'B2';
  applyManure(s1, 'B2');
  // 18 * 1.30 = 23.4 -> round 23 -> 40 + 23 = 63
  assert.equal(b2.fertility, 63, 'manure specialist boosts applyManure fertility gain');

  // 2. Emergency water (水利能手)
  b2.moisture = 30;
  manureV.assignedTileId = null;
  const waterV = s1.villagers[0];
  waterV.specialty = { id: 'water', stars: 1, exp: 0 };
  waterV.assignedTileId = 'B2';
  emergencyWater(s1, 'B2');
  // 24 * 1.35 = 32.4 -> round 32 -> 30 + 32 = 62
  assert.equal(b2.moisture, 62, 'water specialist boosts emergencyWater moisture gain');

  // 3. Preview construction (犁田好手)
  const sBuildBase = createInitialState();
  const sBuildSpec = createInitialState();
  [sBuildBase, sBuildSpec].forEach((st) => st.villagers.forEach((v) => { v.assignedTileId = null; }));
  const vBase = sBuildBase.villagers[1];
  const vSpec = sBuildSpec.villagers[1];
  vBase.efficiency = 1.0;
  vSpec.efficiency = 1.0;
  vBase.specialty = { id: 'rice', stars: 1, exp: 0 }; // mismatched for preview
  vSpec.specialty = { id: 'plow', stars: 1, exp: 0 }; // +15% build
  assignVillager(sBuildBase, vBase.id, 'C2');
  assignVillager(sBuildSpec, vSpec.id, 'C2');
  tickDay(sBuildBase, fixedRng);
  tickDay(sBuildSpec, fixedRng);
  const pBase = sBuildBase.tiles.find((t) => t.id === 'C2').projectProgress;
  const pSpec = sBuildSpec.tiles.find((t) => t.id === 'C2').projectProgress;
  assert.ok(Math.abs(pSpec / pBase - 1.15) < 1e-3, `plow specialist speeds construction by 15% (${pSpec} / ${pBase})`);

  // 4. Livestock manure rate (饲养员)
  const sLiveBase = createInitialState();
  const sLiveSpec = createInitialState();
  for (const st of [sLiveBase, sLiveSpec]) {
    st.grain = 800;
    st.workpoints = 300;
    st.villagers.forEach((v) => { v.assignedTileId = null; });
    assert.equal(placeBuilding(st, 'livestock', -16, 2, 0).ok, true);
  }
  const lBaseTile = sLiveBase.tiles.find((t) => t.kind === 'livestock');
  const lSpecTile = sLiveSpec.tiles.find((t) => t.kind === 'livestock');
  lBaseTile.manureProgress = 0;
  lSpecTile.manureProgress = 0;
  sLiveBase.villagers[0].efficiency = 1.0;
  sLiveSpec.villagers[0].efficiency = 1.0;
  sLiveBase.villagers[0].specialty = { id: 'wheat', stars: 1, exp: 0 };
  sLiveSpec.villagers[0].specialty = { id: 'livestock', stars: 1, exp: 0 };
  assignVillager(sLiveBase, sLiveBase.villagers[0].id, lBaseTile.id);
  assignVillager(sLiveSpec, sLiveSpec.villagers[0].id, lSpecTile.id);
  tickDay(sLiveBase, fixedRng);
  tickDay(sLiveSpec, fixedRng);
  assert.ok(Math.abs(lSpecTile.manureProgress / lBaseTile.manureProgress - 1.30) < 1e-3, 'livestock specialist boosts manureProgress by 30%');

  // 5. Research workpoints (农技员)
  const sResBase = createInitialState();
  const sResSpec = createInitialState();
  for (const st of [sResBase, sResSpec]) {
    st.grain = 800;
    st.workpoints = 500;
    st.villagers.forEach((v) => { v.assignedTileId = null; });
    const f3 = placeBuilding(st, 'field', -21, -4, 0);
    f3.tile.fog = 'unlocked';
    const r = placeBuilding(st, 'research', -15, 2, 0);
    r.tile.fog = 'unlocked';
  }
  const rBase = sResBase.tiles.find((t) => t.kind === 'research');
  const rSpec = sResSpec.tiles.find((t) => t.kind === 'research');
  const wBase = sResBase.villagers[0];
  const wSpec = sResSpec.villagers[0];
  wBase.tier = 'strong';
  wSpec.tier = 'strong';
  wBase.efficiency = 1.0;
  wSpec.efficiency = 1.0;
  wBase.specialty = { id: 'rice', stars: 1, exp: 0 };
  wSpec.specialty = { id: 'tech', stars: 1, exp: 0 };
  assignVillager(sResBase, wBase.id, rBase.id);
  assignVillager(sResSpec, wSpec.id, rSpec.id);
  const wp0Base = sResBase.workpoints;
  const wp0Spec = sResSpec.workpoints;
  tickDay(sResBase, fixedRng);
  tickDay(sResSpec, fixedRng);
  assert.ok(sResSpec.workpoints - wp0Spec > sResBase.workpoints - wp0Base, 'tech specialist increases research workpoints');

  // 6. Scorer harvest workpoints (记分员) & Keeper summer spoil guard (保管员)
  const sTeam = createInitialState();
  sTeam.villagers.forEach((v) => {
    v.assignedTileId = null;
    v.specialty = { id: 'rice', stars: 1, exp: 0 };
  });
  const b1t = sTeam.tiles.find((t) => t.id === 'B1');
  b1t.cropId = 'wheat';
  b1t.fertility = 80;
  b1t.moisture = 70;
  b1t.sownIdeal = false;
  const wpNoScorer0 = sTeam.workpoints;
  harvestField(sTeam, b1t);
  const wpNoScorer = sTeam.workpoints - wpNoScorer0;

  sTeam.villagers[0].specialty = { id: 'scorer', stars: 1, exp: 0 };
  b1t.cropId = 'wheat';
  b1t.fertility = 80;
  b1t.moisture = 70;
  b1t.sownIdeal = false;
  const wpWithScorer0 = sTeam.workpoints;
  harvestField(sTeam, b1t);
  const wpWithScorer = sTeam.workpoints - wpWithScorer0;
  assert.ok(wpWithScorer > wpNoScorer, `scorer boosts harvest workpoints (${wpWithScorer} > ${wpNoScorer})`);
  assert.equal(getTeamSpecialtyBonus(sTeam, 'spoilGuard').value, 0);
  sTeam.villagers[1].specialty = { id: 'keeper', stars: 1, exp: 0 };
  assert.equal(getTeamSpecialtyBonus(sTeam, 'spoilGuard').value, 0.40);
});

test('proficiency levels up 1 -> 5 stars with increasing thresholds and accrues on term advance (including offlineQuiet)', () => {
  const s = createInitialState();
  const v = s.villagers[0];
  v.specialty = { id: 'wheat', stars: 1, exp: 0 };

  // Thresholds: 1->2 needs 3, 2->3 needs 5, 3->4 needs 8, 4->5 needs 12
  assert.deepEqual(STAR_THRESHOLDS.slice(1), [3, 5, 8, 12]);
  assert.equal(gainProficiency(s, v, 2).leveledUp, false);
  assert.equal(v.specialty.stars, 1);
  assert.equal(v.specialty.exp, 2);

  const up2 = gainProficiency(s, v, 1);
  assert.equal(up2.leveledUp, true);
  assert.equal(v.specialty.stars, 2);
  assert.equal(v.specialty.exp, 0);

  // Jump across multiple stars and cap at MAX_STARS = 5
  gainProficiency(s, v, 5 + 8 + 12 + 10);
  assert.equal(v.specialty.stars, MAX_STARS);
  assert.equal(v.specialty.exp, 0);

  // Term advance accrual & offlineQuiet compatibility
  const sTerm = createInitialState();
  sTerm.grain = 1200;
  sTerm.offlineQuiet = true;
  sTerm.villagers.forEach((x) => { x.assignedTileId = null; });
  const b1 = sTerm.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'wheat';
  const wheatV = sTerm.villagers.find((x) => x.specialty.id === 'wheat');
  wheatV.specialty = { id: 'wheat', stars: 2, exp: 4 }; // 1 more term -> 3 stars (writes feedback + chronicle)
  wheatV.assignedTileId = 'B1';
  const idleV = sTerm.villagers.find((x) => x.specialty.id === 'rice');
  idleV.specialty = { id: 'rice', stars: 1, exp: 0 };

  const chronBefore = sTerm.chronicle.length;
  for (let d = 0; d < DAYS_PER_TERM; d++) {
    sTerm.activeModal = null;
    tickDay(sTerm, fixedRng);
  }
  assert.equal(wheatV.specialty.stars, 3, 'matching worker leveled up on term advance in offlineQuiet mode');
  assert.equal(wheatV.specialty.exp, 0);
  assert.equal(idleV.specialty.exp, 0, 'idle non-teamWide worker does not gain proficiency');
  assert.ok(
    sTerm.recentFeedback.some((f) => f.type === 'proficiency' && f.text.includes(wheatV.name)),
    'level-up pushes proficiency feedback'
  );
  assert.ok(sTerm.chronicle.length > chronBefore, 'reaching 3 stars records chronicle entry');
});

test('quickAssignToTile and autoAssignIdleVillagers prioritize matching specialists', () => {
  const s = createInitialState();
  s.villagers.forEach((v) => {
    v.assignedTileId = null;
    v.stamina = 90;
    v.efficiency = 1.0;
  });

  // B1 grows wheat -> quickAssignToTile must pick the wheat specialist first
  const b1 = s.tiles.find((t) => t.id === 'B1');
  b1.cropId = 'wheat';
  const wheatV = s.villagers.find((v) => v.specialty.id === 'wheat');
  assert.ok(wheatV);
  const q1 = quickAssignToTile(s, 'B1');
  assert.equal(q1.ok, true);
  assert.equal(getTileWorkers(s, 'B1')[0].id, wheatV.id, 'quickAssignToTile picks wheat specialist for wheat field');

  // C2 is preview canal -> quickAssignToTile picks plow or water specialist
  const q2 = quickAssignToTile(s, 'C2');
  assert.equal(q2.ok, true);
  const c2Worker = getTileWorkers(s, 'C2')[0];
  assert.ok(['plow', 'water'].includes(c2Worker.specialty.id), `C2 picked ${c2Worker.specialty.id}`);

  // autoAssignIdleVillagers routes livestock specialist to livestock, rice specialist to rice field, tech to research
  const sAuto = createInitialState();
  sAuto.grain = 1200;
  sAuto.workpoints = 500;
  sAuto.villagers.forEach((v) => {
    v.assignedTileId = null;
    v.stamina = 90;
    v.efficiency = 1.0;
  });
  const b1a = sAuto.tiles.find((t) => t.id === 'B1');
  const b2a = sAuto.tiles.find((t) => t.id === 'B2');
  b1a.cropId = 'wheat';
  b2a.cropId = 'rice';
  const liveRes = placeBuilding(sAuto, 'livestock', -16, 2, 0);
  assert.equal(liveRes.ok, true);

  const autoRes = autoAssignIdleVillagers(sAuto);
  assert.equal(autoRes.ok, true);
  const liveWorkers = getTileWorkers(sAuto, liveRes.tile.id);
  assert.ok(
    liveWorkers.some((w) => w.specialty.id === 'livestock'),
    'autoAssignIdleVillagers places livestock specialist in livestock pen'
  );
  const b2Workers = getTileWorkers(sAuto, 'B2');
  assert.ok(
    b2Workers.some((w) => w.specialty.id === 'rice'),
    'autoAssignIdleVillagers places rice specialist in rice field'
  );
});

test('ensureSpecialtyState migrates legacy saves cleanly and recruitVillager assigns valid specialty', () => {
  const s = createInitialState();
  // Simulate legacy save missing specialty fields + corrupted entry + valid entry
  delete s.specialtyVersion;
  s.villagers.forEach((v) => { delete v.specialty; });
  s.villagers[0].specialty = { id: 'wheat', stars: 4, exp: 3 }; // valid existing progress
  s.villagers[1].specialty = { id: 'nonexistent', stars: 99, exp: -5 }; // corrupted

  ensureSpecialtyState(s);
  assert.equal(s.specialtyVersion, 1);
  assert.deepEqual(s.villagers[0].specialty, { id: 'wheat', stars: 4, exp: 3 }, 'preserves valid progress');
  assert.ok(SPECIALTIES[s.villagers[1].specialty.id], 'repairs invalid specialty id');
  assert.equal(s.villagers[1].specialty.stars, MAX_STARS, 'clamps excessive stars to MAX_STARS');
  assert.equal(s.villagers[1].specialty.exp, 0, 'resets exp at max stars');
  for (const v of s.villagers) {
    const sp = getVillagerSpecialty(v);
    assert.ok(sp && SPECIALTIES[sp.id]);
    assert.ok(sp.stars >= 1 && sp.stars <= MAX_STARS);
  }

  // Recruit a new villager -> gets a valid specialty at 1 star
  s.grain = 600;
  s.workpoints = 300;
  assert.equal(placeBuilding(s, 'dorm', -18, -6, 0).ok, true);
  const rec = recruitVillager(s, null, fixedRng);
  assert.equal(rec.ok, true);
  assert.ok(rec.villager.specialty && SPECIALTIES[rec.villager.specialty.id]);
  assert.equal(rec.villager.specialty.stars, 1);
  assert.equal(rec.villager.specialty.exp, 0);
});

test('UI templates render specialty badges, stars, exp bars, roster specialty filter, and quick-bar matching hint', () => {
  const s = createInitialState();
  // Roster specialty filter
  const riceOnly = renderRosterGalleryItemsHtml(s, { rosterFilter: 'all', rosterSpecFilter: 'rice', rosterSearch: '' });
  assert.equal(riceOnly.matchCount, getSpecialtyDistribution().rice);
  assert.match(riceOnly.html, /种稻能手/);
  assert.match(riceOnly.html, /v-spec-stars/);
  assert.match(riceOnly.html, /v-spec-exp-track/);

  // Team ledger cards
  const teamHtml = renderDrawerHtml({
    state: s,
    openDrawer: 'ledger',
    ledgerTab: 'team',
    getTileWorkers,
    getIdleVillagers: () => s.villagers.filter((v) => !v.assignedTileId),
    getTiredVillagers: () => []
  });
  assert.match(teamHtml, /v-spec-tag/);
  assert.match(teamHtml, /v-spec-exp-fill/);

  // Roster drawer toolbar has specialty filter buttons
  const rosterHtml = renderDrawerHtml({
    state: s,
    openDrawer: 'ledger',
    ledgerTab: 'roster',
    rosterSpecFilter: 'wheat',
    getTileWorkers,
    getIdleVillagers: () => [],
    getTiredVillagers: () => []
  });
  assert.match(rosterHtml, /data-action="roster-spec-filter"/);
  assert.match(rosterHtml, /麦田把式/);

  // Quick bar worker plus hint
  const b1 = s.tiles.find((t) => t.id === 'B1');
  const matchSpecs = getMatchingSpecialtiesForTile(b1);
  assert.equal(matchSpecs[0].id, 'wheat');
  const qbHtml = renderQuickBarHtml({
    state: s,
    tile: b1,
    workers: getTileWorkers(s, 'B1'),
    idleCount: 5,
    unlockedCrops: [CROPS.wheat, CROPS.rice],
    computeCropYieldBreakdown
  });
  assert.match(qbHtml, /对口：麦田把式/);
});
