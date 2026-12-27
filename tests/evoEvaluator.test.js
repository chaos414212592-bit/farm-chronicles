import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  BOT_STRATEGIES,
  createSeededRng,
  runBotSimulation,
  runAllBotSimulations
} from '../scripts/evolution/simBots.mjs';
import {
  DIMENSION_MAX,
  evaluateGame,
  compareEvaluations
} from '../scripts/evolution/evaluator.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('createSeededRng is deterministic and bounded in [0, 1)', () => {
  const a = createSeededRng(101);
  const b = createSeededRng(101);
  const c = createSeededRng(202);

  const seqA = Array.from({ length: 20 }, () => a());
  const seqB = Array.from({ length: 20 }, () => b());
  const seqC = Array.from({ length: 20 }, () => c());

  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  for (const val of seqA) {
    assert.ok(val >= 0 && val < 1, `expected [0, 1), got ${val}`);
  }
});

test('all 3 bot strategies run cleanly, are deterministic per seed, and finish 6 games under 2.5s', () => {
  assert.deepEqual([...BOT_STRATEGIES], ['steady', 'expander', 'casual']);

  const batch = runAllBotSimulations({ seeds: [101, 202] });
  assert.equal(batch.runs.length, 6);
  assert.ok(
    batch.totalElapsedMs < 2500,
    `6-game simulation took ${batch.totalElapsedMs}ms, exceeding 2500ms budget`
  );

  for (const run of batch.runs) {
    assert.ok(BOT_STRATEGIES.includes(run.strategy));
    assert.equal(typeof run.victory, 'boolean');
    assert.ok(run.finalYear >= 1965 && run.finalYear <= 1980);
    assert.ok(Number.isFinite(run.finalGrain) && run.finalGrain >= 0);
    assert.ok(Number.isFinite(run.finalWorkpoints) && run.finalWorkpoints >= 0);
    assert.ok(run.finalPop >= 1);
    assert.ok(run.finalReputation >= 0 && run.finalReputation <= 100);
    assert.ok(run.rescueCount >= 0);
    assert.ok(run.ordersCompleted >= 0);
    assert.ok(run.goodsProduced >= 0);
    assert.ok(run.automationUnlocked >= 0 && run.automationUnlocked <= 3);
    assert.ok(run.villageScore >= 0 && run.villageScore <= 100);
    assert.ok(run.storiesResolved >= 0);
    assert.ok(run.almanacCollected >= 1 && run.almanacCollected <= 24);
    assert.ok(run.maxSpecialtyStars >= 1 && run.maxSpecialtyStars <= 5);
    assert.ok(run.peakGrain >= 460);
    assert.ok(run.starveTicks >= 0);
    assert.ok(run.elapsedMs >= 0);
  }

  // 确定性验证：同策略同种子复跑结果（排除耗时）应完全一致
  for (const strategy of BOT_STRATEGIES) {
    const first = batch.runs.find((r) => r.strategy === strategy && r.seed === 101);
    const replay = runBotSimulation({ strategy, seed: 101 });
    const { elapsedMs: _e1, ...m1 } = first;
    const { elapsedMs: _e2, ...m2 } = replay;
    assert.deepEqual(m1, m2, `strategy ${strategy} should be deterministic for identical seed`);
  }

  // 策略差异验证：expander 应积极加工并达成更高村容评分
  assert.ok(batch.byStrategy.expander.avgGoodsProduced > 0, 'expander should produce processed goods');
  assert.ok(
    batch.byStrategy.expander.avgVillageScore > batch.byStrategy.casual.avgVillageScore,
    'expander should achieve higher village score than casual'
  );
});

test('evaluateGame returns valid 4D fitness scores within bounds and actionable findings', async () => {
  const result = await evaluateGame({
    repoRoot: REPO_ROOT,
    runBuild: false,
    runTests: false,
    seeds: [101, 202]
  });

  assert.equal(typeof result.timestamp, 'string');
  assert.equal(typeof result.gitCommit, 'string');
  assert.ok(result.totalScore >= 0 && result.totalScore <= 100);
  assert.equal(result.hardFail, false);

  let sum = 0;
  for (const [key, max] of Object.entries(DIMENSION_MAX)) {
    const dim = result.dimensions[key];
    assert.ok(dim, `missing dimension ${key}`);
    assert.equal(dim.max, max);
    assert.ok(dim.score >= 0 && dim.score <= max, `${key} score ${dim.score} out of [0, ${max}]`);
    sum += dim.score;
  }
  assert.ok(Math.abs(sum - result.totalScore) < 0.05, `totalScore ${result.totalScore} should equal dimension sum ${sum}`);

  // 校验 botSummary 含三策略汇总
  for (const strategy of BOT_STRATEGIES) {
    assert.ok(result.botSummary.byStrategy[strategy], `missing botSummary for ${strategy}`);
  }

  // 校验内容深度统计为真实非零数据
  const cm = result.dimensions.content_depth.metrics;
  assert.ok(cm.buildableBlueprints >= 15);
  assert.ok(cm.crops >= 5);
  assert.ok(cm.orderTemplates >= 10);
  assert.ok(cm.specialties >= 8);
  assert.ok(cm.villagerRoster >= 100);
  assert.ok(cm.storyTemplates >= 20);
  assert.equal(cm.almanacCards, 24);
  assert.ok(cm.festivals >= 6);
  assert.ok(cm.techs >= 6);
  assert.ok(cm.legacyPerks >= 7);

  // 校验自动诊断 findings 结构完整
  assert.ok(Array.isArray(result.findings) && result.findings.length > 0);
  const validPerspectives = new Set(['balance', 'player', 'visual', 'perf']);
  const validSeverities = new Set(['high', 'medium', 'low']);
  for (const f of result.findings) {
    assert.equal(typeof f.id, 'string');
    assert.ok(validPerspectives.has(f.perspective), `invalid perspective ${f.perspective}`);
    assert.equal(typeof f.title, 'string');
    assert.equal(typeof f.reason, 'string');
    assert.ok(validSeverities.has(f.severity), `invalid severity ${f.severity}`);
    assert.equal(typeof f.estimatedGain, 'number');
    assert.ok(Array.isArray(f.suggestedFiles));
  }
});

test('compareEvaluations enforces ACCEPT, totalDelta, maxDimensionDrop, and hardFail guardrails', () => {
  const makeEval = (scores, hardFail = false) => ({
    totalScore: +(
      scores.gameplay_balance +
      scores.engineering_perf +
      scores.visual_ux +
      scores.content_depth
    ).toFixed(2),
    hardFail,
    hardFailReasons: hardFail ? ['unit test failure'] : [],
    dimensions: {
      gameplay_balance: { score: scores.gameplay_balance, max: 30 },
      engineering_perf: { score: scores.engineering_perf, max: 25, hardFail },
      visual_ux: { score: scores.visual_ux, max: 25 },
      content_depth: { score: scores.content_depth, max: 20 }
    }
  });

  const before = makeEval({
    gameplay_balance: 25,
    engineering_perf: 18,
    visual_ux: 20,
    content_depth: 16
  });

  // 1) 正常提分且无分项暴跌 -> ACCEPT
  const improved = makeEval({
    gameplay_balance: 26.5,
    engineering_perf: 20,
    visual_ux: 19.5,
    content_depth: 16
  });
  const okRes = compareEvaluations(before, improved);
  assert.equal(okRes.verdict, 'ACCEPT');
  assert.equal(okRes.totalDelta, 3);
  assert.equal(okRes.reasons.length, 0);

  // 2) 防刷分拦截：总分提高但单个分项跌幅超过 3.0 -> REGRESS
  const gamed = makeEval({
    gameplay_balance: 21.5, // -3.5 > maxDimensionDrop(3.0)
    engineering_perf: 23,   // +5.0
    visual_ux: 20,
    content_depth: 16
  });
  const dropRes = compareEvaluations(before, gamed);
  assert.equal(dropRes.verdict, 'REGRESS');
  assert.ok(dropRes.totalDelta > 0);
  assert.ok(dropRes.reasons.some((r) => r.includes('gameplay_balance')));

  // 3) 总分下降拦截 -> REGRESS
  const worse = makeEval({
    gameplay_balance: 24.5,
    engineering_perf: 18,
    visual_ux: 20,
    content_depth: 16
  });
  const totalDropRes = compareEvaluations(before, worse);
  assert.equal(totalDropRes.verdict, 'REGRESS');
  assert.equal(totalDropRes.totalDelta, -0.5);

  // 4) hardFail 硬拦截（即便分数更高也必须 REGRESS）
  const failedTests = makeEval(
    {
      gameplay_balance: 27,
      engineering_perf: 20,
      visual_ux: 21,
      content_depth: 17
    },
    true
  );
  const hardFailRes = compareEvaluations(before, failedTests);
  assert.equal(hardFailRes.verdict, 'REGRESS');
  assert.ok(hardFailRes.reasons.some((r) => r.includes('硬门禁拦截')));
});

test('run-eval.mjs CLI supports --skip-tests --json and emits valid evaluation payload', () => {
  const cliPath = path.join(REPO_ROOT, 'scripts', 'evolution', 'run-eval.mjs');
  const raw = execFileSync(process.execPath, [cliPath, '--skip-tests', '--json', '--seeds', '101'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15000
  });
  const parsed = JSON.parse(raw);
  assert.ok(parsed.totalScore >= 0 && parsed.totalScore <= 100);
  assert.ok(parsed.dimensions && parsed.dimensions.gameplay_balance);
  assert.ok(Array.isArray(parsed.findings));
});
