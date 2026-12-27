#!/usr/bin/env node
// 四维适应度评测 CLI
// 用法：
//   node scripts/evolution/run-eval.mjs [--skip-tests] [--with-tests] [--with-build] [--record] [--compare] [--json] [--seeds 101,202]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_REPO_ROOT,
  evaluateGame,
  compareEvaluations
} from './evaluator.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseArgs(argv) {
  const opts = {
    record: false,
    compare: false,
    json: false,
    runTests: false,
    runBuild: false,
    seeds: [101, 202],
    repoRoot: DEFAULT_REPO_ROOT,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--record') opts.record = true;
    else if (arg === '--compare') opts.compare = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--skip-tests') opts.runTests = false;
    else if (arg === '--with-tests') opts.runTests = true;
    else if (arg === '--with-build' || arg === '--build') opts.runBuild = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--seeds' && argv[i + 1]) {
      const parsed = argv[++i]
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
      if (parsed.length > 0) opts.seeds = parsed;
    } else if (arg === '--repo' && argv[i + 1]) {
      opts.repoRoot = path.resolve(argv[++i]);
    }
  }
  return opts;
}

function readLastHistoryEntry(historyPath) {
  if (!fs.existsSync(historyPath)) return null;
  const raw = fs.readFileSync(historyPath, 'utf8').trim();
  if (!raw) return null;
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i]);
    } catch {
      // ignore malformed trailing line
    }
  }
  return null;
}

function readPolicyGuardrails(repoRoot) {
  const policyPath = path.join(repoRoot, 'evolution', 'policy.json');
  if (!fs.existsSync(policyPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    return parsed && typeof parsed.guardrails === 'object' ? parsed.guardrails : {};
  } catch {
    return {};
  }
}

function recordEvaluation(repoRoot, evaluation) {
  const evoDir = path.join(repoRoot, 'evolution');
  fs.mkdirSync(evoDir, { recursive: true });

  const latestPath = path.join(evoDir, 'latest-eval.json');
  const historyPath = path.join(evoDir, 'metrics-history.jsonl');

  fs.writeFileSync(latestPath, `${JSON.stringify(evaluation, null, 2)}\n`, 'utf8');

  // 历史记录保留完整四维与策略摘要，省略每局细节以保持 JSONL 紧凑
  const compactRecord = {
    timestamp: evaluation.timestamp,
    gitCommit: evaluation.gitCommit,
    totalScore: evaluation.totalScore,
    hardFail: evaluation.hardFail,
    dimensions: {
      gameplay_balance: {
        score: evaluation.dimensions.gameplay_balance.score,
        max: evaluation.dimensions.gameplay_balance.max
      },
      engineering_perf: {
        score: evaluation.dimensions.engineering_perf.score,
        max: evaluation.dimensions.engineering_perf.max,
        hardFail: evaluation.dimensions.engineering_perf.hardFail
      },
      visual_ux: {
        score: evaluation.dimensions.visual_ux.score,
        max: evaluation.dimensions.visual_ux.max,
        liveAuditAvailable: evaluation.dimensions.visual_ux.liveAuditAvailable
      },
      content_depth: {
        score: evaluation.dimensions.content_depth.score,
        max: evaluation.dimensions.content_depth.max
      }
    },
    findingCount: evaluation.findings.length
  };
  fs.appendFileSync(historyPath, `${JSON.stringify(compactRecord)}\n`, 'utf8');
  return { latestPath, historyPath };
}

function formatBar(score, max, width = 16) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, score / max)) : 0;
  const filled = Math.round(ratio * width);
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}]`;
}

function printHumanReport(evaluation, comparison, recordedPaths) {
  const d = evaluation.dimensions;
  console.log(`\n=== 青禾村编年史 · 四维适应度评测报告 ===`);
  console.log(`时间: ${evaluation.timestamp} | Commit: ${evaluation.gitCommit} | 6局耗时: ${evaluation.botSummary.totalElapsedMs}ms`);
  console.log(`总分: ${evaluation.totalScore.toFixed(2)} / 100.00 ${evaluation.hardFail ? ' [HARD FAIL]' : ''}\n`);

  const rows = [
    ['1. 玩法平衡 (gameplay_balance)', d.gameplay_balance.score, d.gameplay_balance.max],
    ['2. 工程性能 (engineering_perf)', d.engineering_perf.score, d.engineering_perf.max],
    ['3. 视觉交互 (visual_ux)       ', d.visual_ux.score, d.visual_ux.max],
    ['4. 内容深度 (content_depth)   ', d.content_depth.score, d.content_depth.max]
  ];
  for (const [label, score, max] of rows) {
    console.log(`  ${label} ${formatBar(score, max)} ${score.toFixed(2).padStart(5)} / ${max}`);
  }

  console.log(`\n--- 无头 AI 三策略汇总（seeds: ${evaluation.botSummary.seeds.join(', ')}） ---`);
  for (const [strat, s] of Object.entries(evaluation.botSummary.byStrategy)) {
    const winStr = s.avgVictoryYear != null ? `${Math.round(s.victoryRate * 100)}% (${s.avgVictoryYear}年)` : `${Math.round(s.victoryRate * 100)}%`;
    console.log(
      `  ${strat.padEnd(9)} | 通关: ${winStr.padEnd(14)} | 返销粮: ${String(s.avgRescueCount).padEnd(4)} | 订单: ${String(s.avgOrdersCompleted).padEnd(5)} | 加工: ${String(s.avgGoodsProduced).padEnd(6)} | 自动化: ${s.avgAutomationUnlocked}/3 | 村容: ${s.avgVillageScore} | 故事: ${s.avgStoriesResolved} | 农谚: ${s.avgAlmanacCollected}/24 | 最高星: ${s.avgMaxSpecialtyStars}★`
    );
  }

  const engM = d.engineering_perf.metrics;
  const visM = d.visual_ux.metrics;
  console.log(`\n--- 工程与视觉静态健检 ---`);
  console.log(
    `  单测: ${engM.testsStatus} (files=${engM.testFileCount}) | dist最大JS: ${engM.maxJsChunkKb}KB | 总gzip: ${engM.totalGzipKb}KB | CSS: ${engM.totalCssKb}KB`
  );
  console.log(
    `  shadowAutoUpdate=false: ${visM.hasShadowAutoUpdateFalse} | 无transmission: ${visM.noTransmission} | 骨骼+接地影+LOD: ${visM.hasSkinnedMesh && visM.hasContactShadow && visM.hasLod} | 抽屉收敛标签: ${visM.hasDrawerLabelSuppression} | 实拍审计: ${visM.liveAuditAvailable}`
  );

  if (evaluation.findings.length > 0) {
    console.log(`\n--- 自动诊断改进机会（Top ${Math.min(8, evaluation.findings.length)}） ---`);
    for (const f of evaluation.findings.slice(0, 8)) {
      console.log(`  [${f.severity.toUpperCase()}][${f.perspective}] ${f.title} (+${f.estimatedGain})`);
      console.log(`      原因: ${f.reason}`);
    }
  }

  if (comparison) {
    console.log(`\n--- 门禁对比结论（vs metrics-history.jsonl 最近基线） ---`);
    console.log(`  判定: ${comparison.verdict} | 总分变化: ${comparison.beforeTotal} -> ${comparison.afterTotal} (${comparison.totalDelta >= 0 ? '+' : ''}${comparison.totalDelta})`);
    for (const [k, dd] of Object.entries(comparison.dimensionDeltas)) {
      console.log(`    ${k.padEnd(18)}: ${dd.before} -> ${dd.after} (${dd.delta >= 0 ? '+' : ''}${dd.delta})`);
    }
    if (comparison.reasons.length > 0) {
      for (const r of comparison.reasons) console.log(`  [拦截原因] ${r}`);
    }
  }

  if (recordedPaths) {
    console.log(`\n已写入: ${path.relative(DEFAULT_REPO_ROOT, recordedPaths.latestPath)} & ${path.relative(DEFAULT_REPO_ROOT, recordedPaths.historyPath)}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/evolution/run-eval.mjs [--record] [--compare] [--json] [--skip-tests] [--with-tests] [--with-build] [--seeds 101,202]');
    process.exit(0);
  }

  const historyPath = path.join(opts.repoRoot, 'evolution', 'metrics-history.jsonl');
  const previous = opts.compare ? readLastHistoryEntry(historyPath) : null;

  const evaluation = await evaluateGame({
    repoRoot: opts.repoRoot,
    runBuild: opts.runBuild,
    runTests: opts.runTests,
    seeds: opts.seeds
  });

  let comparison = null;
  if (opts.compare) {
    if (previous) {
      const guardrails = readPolicyGuardrails(opts.repoRoot);
      comparison = compareEvaluations(previous, evaluation, guardrails);
    } else {
      comparison = {
        verdict: 'NO_BASELINE',
        reasons: ['evolution/metrics-history.jsonl 尚无历史基线记录，建议先使用 --record 建立基线。']
      };
    }
  }

  let recordedPaths = null;
  if (opts.record) {
    recordedPaths = recordEvaluation(opts.repoRoot, evaluation);
  }

  if (opts.json) {
    const out = comparison ? { ...evaluation, comparison } : evaluation;
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    printHumanReport(evaluation, comparison, recordedPaths);
  }

  if (comparison && comparison.verdict === 'REGRESS') {
    process.exitCode = 2;
  } else if (evaluation.hardFail) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[run-eval] failed:', err);
  process.exit(1);
});
