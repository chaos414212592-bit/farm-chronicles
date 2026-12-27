#!/usr/bin/env node
/**
 * plannerCli.mjs
 *
 * 青禾村编年史双环自进化调度 CLI：
 * - status       输出当前轮次、最新四维得分、4 视角权重与 UCB 排名、下轮候选 Top 5、人工验收提示
 * - bid          合并来自多视角评审团 (--file) 或评测器 (--from-eval) 的提案到 evolution/backlog.json
 * - plan         自动吸收 latest-eval.json 新 findings，按 UCB + 80/20 + 文件冲突规避生成 evolution/current-round.json
 * - commit-round 按本轮验收结果 (ACCEPT|REGRESS) 更新 policy.json、backlog.json、rounds-log.jsonl 与 lessons.md
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PERSPECTIVES,
  PERSPECTIVE_IDS,
  createDefaultPolicy,
  computePerspectiveUcb,
  scoreProposal,
  selectRoundBatch,
  mergeProposals,
  updatePolicyAfterRound,
  applyRoundResultToBacklog,
} from './banditPolicy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function readJsonlSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function appendJsonl(filePath, entry) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, 'utf8');
}

function extractDimensionScore(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && Number.isFinite(Number(value.score))) {
    return Number(value.score);
  }
  return null;
}

function extractDimensionMax(value, fallbackMax) {
  if (value && typeof value === 'object' && Number.isFinite(Number(value.max))) {
    return Number(value.max);
  }
  return fallbackMax;
}

function computeDimensionDeltas(beforeEval, afterEval) {
  const keys = ['gameplay_balance', 'engineering_perf', 'visual_ux', 'content_depth'];
  const deltas = {};
  if (!beforeEval?.dimensions || !afterEval?.dimensions) return deltas;
  for (const key of keys) {
    const b = extractDimensionScore(beforeEval.dimensions[key]);
    const a = extractDimensionScore(afterEval.dimensions[key]);
    if (b !== null && a !== null) {
      deltas[key] = Math.round((a - b + Number.EPSILON) * 100) / 100;
    }
  }
  return deltas;
}

function parseArgs(argv) {
  const args = [...argv];
  const command = args.shift() || 'status';
  const flags = {};
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        flags[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }

  return { command, flags, positional };
}

function getEvoPaths(repoRoot) {
  const evoDir = path.join(repoRoot, 'evolution');
  return {
    evoDir,
    policyPath: path.join(evoDir, 'policy.json'),
    backlogPath: path.join(evoDir, 'backlog.json'),
    latestEvalPath: path.join(evoDir, 'latest-eval.json'),
    metricsHistoryPath: path.join(evoDir, 'metrics-history.jsonl'),
    roundsLogPath: path.join(evoDir, 'rounds-log.jsonl'),
    currentRoundPath: path.join(evoDir, 'current-round.json'),
    lessonsPath: path.join(evoDir, 'lessons.md'),
  };
}

function formatNum(n, digits = 2) {
  return Number.isFinite(Number(n)) ? Number(n).toFixed(digits) : '-';
}

function formatSigned(n, digits = 2) {
  if (!Number.isFinite(Number(n))) return '-';
  const num = Number(n);
  return `${num >= 0 ? '+' : ''}${num.toFixed(digits)}`;
}

function handleStatus(paths, flags) {
  const policy = readJsonSafe(paths.policyPath) || createDefaultPolicy();
  const backlog = readJsonSafe(paths.backlogPath) || { version: 1, items: [] };
  const metricsHistory = readJsonlSafe(paths.metricsHistoryPath);
  const roundsLog = readJsonlSafe(paths.roundsLogPath);
  const latestEval =
    (metricsHistory.length > 0 ? metricsHistory[metricsHistory.length - 1] : null) ||
    readJsonSafe(paths.latestEvalPath);
  const currentRound = readJsonSafe(paths.currentRoundPath);

  const ucbMap = computePerspectiveUcb(policy);
  const rankedPerspectives = Object.values(ucbMap).sort((a, b) => a.rank - b.rank);
  const nextRound = (Number(policy.round) || 0) + 1;
  const checkpointEvery = Math.max(1, Number(policy.humanCheckpointEvery) || 3);
  const isCurrentCheckpoint = policy.round > 0 && policy.round % checkpointEvery === 0;
  const isNextCheckpoint = nextRound % checkpointEvery === 0;
  const roundsUntilCheckpoint =
    nextRound % checkpointEvery === 0 ? 0 : checkpointEvery - (nextRound % checkpointEvery);

  const items = Array.isArray(backlog.items) ? backlog.items : [];
  const counts = { total: items.length, open: 0, retry: 0, done: 0, blocked: 0, in_progress: 0, exploit: 0, explore: 0 };
  for (const item of items) {
    const st = item.status || 'open';
    if (counts[st] !== undefined) counts[st] += 1;
    if (item.kind === 'explore') counts.explore += 1;
    else counts.exploit += 1;
  }

  const topCandidates = items
    .filter((item) => item && (item.status === 'open' || item.status === 'retry'))
    .map((item) => {
      const scored = scoreProposal(item, policy, { ucbMap, roundNumber: nextRound });
      return {
        id: item.id,
        title: item.title,
        perspective: item.perspective,
        kind: item.kind || 'exploit',
        severity: item.severity || 'medium',
        consensusCount: item.consensusCount || 1,
        score: scored.score,
        scoreBreakdown: scored.scoreBreakdown,
        filesHint: item.filesHint || [],
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const acceptedRounds = roundsLog.filter((r) => String(r.verdict).toUpperCase() === 'ACCEPT').length;
  const passRate = roundsLog.length > 0 ? Math.round((acceptedRounds / roundsLog.length) * 1000) / 10 : null;

  const summary = {
    round: policy.round || 0,
    nextRound,
    humanCheckpointEvery: checkpointEvery,
    isCurrentCheckpoint,
    isNextCheckpoint,
    roundsUntilCheckpoint,
    roundsRecorded: roundsLog.length,
    acceptedRounds,
    passRate,
    latestEval: latestEval
      ? {
          timestamp: latestEval.timestamp || null,
          gitCommit: latestEval.gitCommit || 'unknown',
          totalScore: latestEval.totalScore ?? null,
          dimensions: {
            gameplay_balance: extractDimensionScore(latestEval.dimensions?.gameplay_balance),
            engineering_perf: extractDimensionScore(latestEval.dimensions?.engineering_perf),
            visual_ux: extractDimensionScore(latestEval.dimensions?.visual_ux),
            content_depth: extractDimensionScore(latestEval.dimensions?.content_depth),
          },
        }
      : null,
    perspectives: rankedPerspectives,
    backlogCounts: counts,
    topCandidates,
    activeUncommittedRound: currentRound && !currentRound.committed ? currentRound.roundNumber : null,
    recentReflections: (policy.recentReflections || []).slice(-3),
  };

  if (flags.json) {
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  const lines = [];
  lines.push('══════════════════════════════════════════════════════════════');
  lines.push('  青禾村编年史 · 双环自进化规划系统状态总览');
  lines.push('══════════════════════════════════════════════════════════════');
  lines.push(
    `当前轮次: Round ${summary.round}（下一轮: Round ${nextRound}） | 累计结算: ${roundsLog.length} 轮` +
      (passRate !== null ? `（通过率 ${passRate}%）` : '（尚无结算记录）'),
  );

  if (isNextCheckpoint) {
    lines.push(`人工验收节点: [已到达] 下一轮（Round ${nextRound}）为每 ${checkpointEvery} 轮人工验收检查点，请汇报实拍与方向确认`);
  } else if (isCurrentCheckpoint) {
    lines.push(`人工验收节点: [本轮刚完成检查点] 距下次验收还剩 ${roundsUntilCheckpoint} 轮（每 ${checkpointEvery} 轮）`);
  } else {
    lines.push(`人工验收节点: 正常自主演进中，距下次人工验收还剩 ${roundsUntilCheckpoint} 轮（每 ${checkpointEvery} 轮）`);
  }

  if (summary.activeUncommittedRound) {
    lines.push(`进行中任务包: Round ${summary.activeUncommittedRound} 已规划待结算（evolution/current-round.json）`);
  }

  lines.push('');
  lines.push('【最新四维适应度得分】');
  if (latestEval) {
    const dims = latestEval.dimensions || {};
    const gb = extractDimensionScore(dims.gameplay_balance);
    const ep = extractDimensionScore(dims.engineering_perf);
    const vu = extractDimensionScore(dims.visual_ux);
    const cd = extractDimensionScore(dims.content_depth);
    lines.push(
      `  总分: ${formatNum(latestEval.totalScore)} / 100` +
        `  (commit: ${latestEval.gitCommit || 'unknown'}, time: ${latestEval.timestamp || 'N/A'})`,
    );
    lines.push(
      `  数值平衡 ${formatNum(gb)}/${extractDimensionMax(dims.gameplay_balance, 30)} | ` +
        `工程性能 ${formatNum(ep)}/${extractDimensionMax(dims.engineering_perf, 25)} | ` +
        `视觉手感 ${formatNum(vu)}/${extractDimensionMax(dims.visual_ux, 25)} | ` +
        `内容深度 ${formatNum(cd)}/${extractDimensionMax(dims.content_depth, 20)}`,
    );
  } else {
    lines.push('  尚无评测记录（可运行 `node scripts/evolution/run-eval.mjs --record` 建立基线）。');
  }

  lines.push('');
  lines.push('【4 视角权重与 UCB1 探索/利用排名】');
  for (const p of rankedPerspectives) {
    const rateStr = p.acceptRate === null ? '未测试' : `${Math.round(p.acceptRate * 100)}%`;
    lines.push(
      `  #${p.rank} ${p.id.padEnd(7)} (${p.name})  UCB=${formatNum(p.ucbScore, 3)} | ` +
        `baseW=${formatNum(p.baseWeight, 2)} ewma=${formatNum(p.ewmaReward, 2)} ` +
        `explore=+${formatNum(p.explorationBonus, 2)} pulls=${p.pulls} rework=${p.reworkCount} 胜率=${rateStr}`,
    );
  }

  lines.push('');
  lines.push(
    `【任务池概况】共 ${counts.total} 条（待办 open=${counts.open}, 重试 retry=${counts.retry}, 已完成 done=${counts.done}, 阻塞 blocked=${counts.blocked} | exploit=${counts.exploit}, explore=${counts.explore}）`,
  );
  lines.push('【下轮竞标候选 Top 5】');
  if (topCandidates.length === 0) {
    lines.push('  （当前无可执行任务，请运行 bid 导入评审团提案或评测 findings）');
  } else {
    topCandidates.forEach((item, idx) => {
      const files = item.filesHint.slice(0, 3).join(', ') || '未指定';
      lines.push(
        `  ${idx + 1}. [${item.id}] (${item.perspective}/${item.kind}/${item.severity}) 综合分=${formatNum(item.score, 2)}` +
          (item.consensusCount > 1 ? ` [共识×${item.consensusCount}]` : '') +
          `\n     ${item.title}` +
          `\n     文件提示: ${files}`,
      );
    });
  }

  if (summary.recentReflections.length > 0) {
    lines.push('');
    lines.push('【近期反思记忆】');
    for (const ref of summary.recentReflections) {
      lines.push(`  - Round ${ref.roundNumber} [${ref.verdict}]: ${ref.summary}`);
    }
  }

  console.log(lines.join('\n'));
  return summary;
}

function handleBid(paths, flags, repoRoot) {
  const backlog = readJsonSafe(paths.backlogPath) || { version: 1, items: [] };
  let incomingData = null;
  let source = typeof flags.source === 'string' ? flags.source : null;

  if (flags['from-eval']) {
    const evalFile = typeof flags['eval-file'] === 'string'
      ? path.resolve(repoRoot, flags['eval-file'])
      : paths.latestEvalPath;
    if (!fs.existsSync(evalFile)) {
      throw new Error(`未找到评测文件: ${evalFile}`);
    }
    const evalJson = readJsonSafe(evalFile);
    incomingData = evalJson?.findings || [];
    source = source || 'evaluator';
  } else if (typeof flags.file === 'string') {
    const proposalFile = path.resolve(repoRoot, flags.file);
    if (!fs.existsSync(proposalFile)) {
      throw new Error(`未找到提案文件: ${proposalFile}`);
    }
    incomingData = readJsonSafe(proposalFile);
    if (!incomingData) {
      throw new Error(`提案文件 JSON 解析失败: ${proposalFile}`);
    }
    source = source || 'review-panel';
  } else {
    throw new Error('bid 子命令需要指定 `--file <path>` 或 `--from-eval`。');
  }

  const result = mergeProposals(backlog, incomingData, source);
  writeJson(paths.backlogPath, result.backlog);

  const output = {
    source,
    addedCount: result.added.length,
    mergedCount: result.merged.length,
    skippedCount: result.skipped.length,
    totalBacklog: result.backlog.items.length,
    added: result.added,
    merged: result.merged,
    skipped: result.skipped,
  };

  if (flags.json) {
    console.log(JSON.stringify(output, null, 2));
    return output;
  }

  console.log(
    `[bid] 来源=${source}：新增 ${output.addedCount} 条，共识合并 ${output.mergedCount} 条，跳过 ${output.skippedCount} 条（当前任务池共 ${output.totalBacklog} 条）。`,
  );
  for (const item of output.added) {
    console.log(`  + 新增 [${item.id}] (${item.perspective}/${item.kind}) ${item.title}`);
  }
  for (const item of output.merged) {
    console.log(
      `  ~ 合并 [${item.id}] 共识×${item.consensusCount} (${item.nominatedBy.join('+')})${item.idempotent ? ' [幂等未重复累加]' : ''} ${item.title}`,
    );
  }
  return output;
}

function handlePlan(paths, flags) {
  const policy = readJsonSafe(paths.policyPath) || createDefaultPolicy();
  let backlog = readJsonSafe(paths.backlogPath) || { version: 1, items: [] };

  let autoEvalMerge = { added: [], merged: [] };
  if (!flags['no-eval-merge'] && fs.existsSync(paths.latestEvalPath)) {
    const evalJson = readJsonSafe(paths.latestEvalPath);
    if (evalJson && Array.isArray(evalJson.findings) && evalJson.findings.length > 0) {
      const merged = mergeProposals(backlog, evalJson.findings, 'evaluator');
      const changed = merged.added.length > 0 || merged.merged.some((m) => !m.idempotent);
      if (changed) {
        backlog = merged.backlog;
        writeJson(paths.backlogPath, backlog);
      }
      autoEvalMerge = { added: merged.added, merged: merged.merged };
    }
  }

  const batchSize = flags.batch !== undefined ? Number(flags.batch) : 3;
  const exploreRatio = flags['explore-ratio'] !== undefined ? Number(flags['explore-ratio']) : policy.exploreRatio;

  const plan = selectRoundBatch(backlog, policy, {
    batchSize,
    exploreRatio,
  });

  const currentRoundDoc = {
    roundNumber: plan.roundNumber,
    plannedAt: new Date().toISOString(),
    mode: plan.mode,
    requiresHumanReview: plan.requiresHumanReview,
    humanCheckpointEvery: plan.humanCheckpointEvery,
    budget: plan.budget,
    autoEvalFindingsMerged: {
      addedCount: autoEvalMerge.added.length,
      mergedCount: autoEvalMerge.merged.length,
    },
    selected: plan.selected,
    deferredTop5: plan.deferred.slice(0, 5).map((d) => ({
      id: d.id,
      title: d.title,
      perspective: d.perspective,
      kind: d.kind,
      score: d.score,
      deferReason: d.deferReason,
      conflictWith: d.conflictWith,
      conflictFiles: d.conflictFiles,
    })),
    perspectiveSnapshot: plan.perspectiveSnapshot,
    committed: false,
  };

  writeJson(paths.currentRoundPath, currentRoundDoc);

  if (flags.json) {
    console.log(JSON.stringify(currentRoundDoc, null, 2));
    return currentRoundDoc;
  }

  const lines = [];
  lines.push('══════════════════════════════════════════════════════════════');
  lines.push(`  青禾村编年史 · Round ${plan.roundNumber} 自进化任务包规划`);
  lines.push('══════════════════════════════════════════════════════════════');
  lines.push(
    `模式: ${plan.mode} | 预算: batchSize=${plan.budget.batchSize} (exploit=${plan.budget.exploitQuota}, explore=${plan.budget.exploreQuota}, exploreRatio=${plan.budget.exploreRatio})`,
  );
  if (plan.requiresHumanReview) {
    lines.push(`⚠️  命中人工验收节点（每 ${plan.humanCheckpointEvery} 轮）：建议执行前/后向用户汇报实拍图与方向确认。`);
  }
  if (autoEvalMerge.added.length > 0 || autoEvalMerge.merged.length > 0) {
    lines.push(
      `自动吸收 latest-eval.json findings: 新增 ${autoEvalMerge.added.length} 条, 合并 ${autoEvalMerge.merged.length} 条`,
    );
  }

  lines.push('');
  lines.push(`【本轮入选任务（${plan.selected.length} 项）与并发工位建议】`);
  if (plan.selected.length === 0) {
    lines.push('  （无可调度任务）');
  } else {
    plan.selected.forEach((task, idx) => {
      const modeTag = task.sequential ? '串行/顺序接线 [sequential]' : '可独立并发 [parallel]';
      const files = task.filesHint.length > 0 ? task.filesHint.join(', ') : '（未声明）';
      lines.push(
        `  ${idx + 1}. [${task.id}] 工位=${task.workerSlot} | ${modeTag}\n` +
          `     标题: ${task.title}\n` +
          `     视角=${task.perspective} | 类型=${task.kind} | 严重度=${task.severity} | 共识×${task.scoreBreakdown.consensusCount} | 综合分=${formatNum(task.score, 2)}\n` +
          `     评分拆解: ucb=${task.scoreBreakdown.ucbWeight} × (gain=${task.scoreBreakdown.expectedGain}/risk=${task.scoreBreakdown.riskCost}) × sev=${task.scoreBreakdown.severityMult} × stale=${task.scoreBreakdown.stalenessBoost} × antiRep=${task.scoreBreakdown.antiRepeatFactor} × cons=${task.scoreBreakdown.consensusBoost}\n` +
          `     文件归属: ${files}` +
          (task.sequential ? `\n     冲突提示: 与 [${task.conflictWith.join(', ')}] 共享 ${task.conflictFiles.join(', ')}` : ''),
      );
    });
  }

  if (currentRoundDoc.deferredTop5.length > 0) {
    lines.push('');
    lines.push('【顺延候选 Top 5】');
    for (const d of currentRoundDoc.deferredTop5) {
      const reason =
        d.deferReason === 'file_conflict'
          ? `文件冲突(${d.conflictFiles.join(', ')})，顺延避让 [${d.conflictWith.join(', ')}]`
          : '优先级顺延';
      lines.push(`  - [${d.id}] (${d.perspective}/${d.kind}) 分=${formatNum(d.score, 2)} | ${reason} | ${d.title}`);
    }
  }

  lines.push('');
  lines.push(`已写入本轮计划: ${path.relative(process.cwd(), paths.currentRoundPath)}`);
  console.log(lines.join('\n'));
  return currentRoundDoc;
}

function appendLessonMarkdown(lessonsPath, entry) {
  const dateStr = entry.timestamp.slice(0, 10);
  const verdictLabel = entry.verdict === 'REGRESS' ? 'REGRESS（触发回滚）' : entry.reworkOccurred ? 'ACCEPT（含返工）' : 'ACCEPT（经验沉淀）';
  const tasksStr = (entry.tasks || []).map((t) => `\`${t.id}\`(${t.perspective})`).join('、') || '无';
  const block = [
    '',
    `- **Round ${entry.roundNumber} · ${dateStr} · ${verdictLabel}**（总分变化 \`${formatSigned(entry.totalDelta)}\`，涉及任务：${tasksStr}）`,
    `  - ${entry.lessonSummary}`,
  ].join('\n');

  if (!fs.existsSync(lessonsPath)) {
    fs.mkdirSync(path.dirname(lessonsPath), { recursive: true });
    fs.writeFileSync(
      lessonsPath,
      `# 青禾村编年史 · 自进化工程反思记忆库（Lessons Learned）\n\n## 二、历轮自进化反思记录（Evolution Reflections Log）\n${block}\n`,
      'utf8',
    );
  } else {
    fs.appendFileSync(lessonsPath, `${block}\n`, 'utf8');
  }
}

function handleCommitRound(paths, flags, repoRoot) {
  const rawVerdict = String(flags.verdict || '').toUpperCase();
  if (rawVerdict !== 'ACCEPT' && rawVerdict !== 'REGRESS') {
    throw new Error('commit-round 必须指定 `--verdict ACCEPT` 或 `--verdict REGRESS`。');
  }

  const policy = readJsonSafe(paths.policyPath) || createDefaultPolicy();
  const backlog = readJsonSafe(paths.backlogPath) || { version: 1, items: [] };
  const currentRound = readJsonSafe(paths.currentRoundPath);

  let tasks = [];
  let roundNumber = (Number(policy.round) || 0) + 1;

  if (typeof flags.tasks === 'string' && flags.tasks.trim()) {
    const idList = flags.tasks
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const byId = new Map((backlog.items || []).map((item) => [item.id, item]));
    tasks = idList.map((id) => byId.get(id) || { id, perspective: 'balance', title: id });
  } else if (currentRound && Array.isArray(currentRound.selected) && currentRound.selected.length > 0) {
    tasks = currentRound.selected;
    roundNumber = Number(currentRound.roundNumber) || roundNumber;
  } else {
    throw new Error('未找到有效的 evolution/current-round.json，请先运行 `plan` 或通过 `--tasks id1,id2` 指定任务。');
  }

  const beforeEval = typeof flags.before === 'string' ? readJsonSafe(path.resolve(repoRoot, flags.before)) : null;
  const afterEval = typeof flags.after === 'string' ? readJsonSafe(path.resolve(repoRoot, flags.after)) : null;
  const dimensionDeltas = computeDimensionDeltas(beforeEval, afterEval);

  let totalDelta = 0;
  if (flags.delta !== undefined && flags.delta !== true && Number.isFinite(Number(flags.delta))) {
    totalDelta = Number(flags.delta);
  } else if (beforeEval && afterEval && Number.isFinite(Number(beforeEval.totalScore)) && Number.isFinite(Number(afterEval.totalScore))) {
    totalDelta = Math.round((Number(afterEval.totalScore) - Number(beforeEval.totalScore) + Number.EPSILON) * 100) / 100;
  }

  const reworkOccurred = Boolean(flags.rework);
  const notes = typeof flags.notes === 'string' ? flags.notes.trim() : '';
  const explicitLesson = typeof flags.lesson === 'string' ? flags.lesson.trim() : '';
  const timestamp = new Date().toISOString();

  const defaultLesson =
    explicitLesson ||
    notes ||
    (rawVerdict === 'REGRESS'
      ? `第 ${roundNumber} 轮门禁未通过已回滚，涉及视角权重下调，下一轮需缩小改动范围并前置核验边界条件。`
      : reworkOccurred
        ? `第 ${roundNumber} 轮交付过程发生返工，已记录返工惩罚，建议加强文件隔离与先写单测。`
        : '');

  const roundResult = {
    roundNumber,
    timestamp,
    verdict: rawVerdict,
    totalDelta,
    dimensionDeltas,
    reworkOccurred,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title || t.id,
      perspective: PERSPECTIVES[t.perspective] ? t.perspective : 'balance',
      kind: t.kind || 'exploit',
    })),
    notes,
    lessonSummary: defaultLesson,
    beforeScore: beforeEval?.totalScore ?? null,
    afterScore: afterEval?.totalScore ?? null,
    beforeFile: typeof flags.before === 'string' ? flags.before : null,
    afterFile: typeof flags.after === 'string' ? flags.after : null,
  };

  const nextPolicy = updatePolicyAfterRound(policy, roundResult);
  const backlogUpdate = applyRoundResultToBacklog(backlog, roundResult);

  writeJson(paths.policyPath, nextPolicy);
  writeJson(paths.backlogPath, backlogUpdate.backlog);
  appendJsonl(paths.roundsLogPath, roundResult);

  let lessonAppended = false;
  if (explicitLesson || rawVerdict === 'REGRESS' || reworkOccurred) {
    appendLessonMarkdown(paths.lessonsPath, roundResult);
    lessonAppended = true;
  }

  if (currentRound && Number(currentRound.roundNumber) === roundNumber) {
    currentRound.committed = true;
    currentRound.verdict = rawVerdict;
    currentRound.totalDelta = totalDelta;
    currentRound.committedAt = timestamp;
    writeJson(paths.currentRoundPath, currentRound);
  }

  const ucbAfter = computePerspectiveUcb(nextPolicy);
  const summary = {
    roundNumber,
    verdict: rawVerdict,
    totalDelta,
    dimensionDeltas,
    reworkOccurred,
    updatedTasks: backlogUpdate.updatedTasks,
    lessonAppended,
    perspectives: PERSPECTIVE_IDS.map((id) => ({
      id,
      baseWeight: nextPolicy.perspectives[id].baseWeight,
      ewmaReward: nextPolicy.perspectives[id].ewmaReward,
      pulls: nextPolicy.perspectives[id].pulls,
      reworkCount: nextPolicy.perspectives[id].reworkCount,
      ucbScore: ucbAfter[id].ucbScore,
    })),
  };

  if (flags.json) {
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  console.log(
    `[commit-round] Round ${roundNumber} 结算完成：verdict=${rawVerdict}, Δ=${formatSigned(totalDelta)}` +
      (reworkOccurred ? ' [含返工]' : ''),
  );
  for (const t of backlogUpdate.updatedTasks) {
    console.log(`  - 任务 [${t.id}] -> status=${t.status} (attempts=${t.attempts})`);
  }
  console.log('  - 更新后视角权重:');
  for (const p of summary.perspectives) {
    console.log(
      `    ${p.id.padEnd(7)} baseW=${formatNum(p.baseWeight, 2)} ewma=${formatNum(p.ewmaReward, 2)} pulls=${p.pulls} rework=${p.reworkCount} UCB=${formatNum(p.ucbScore, 3)}`,
    );
  }
  if (lessonAppended) {
    console.log('  - 已自动追加反思条目至 evolution/lessons.md');
  }
  return summary;
}

export function runPlannerCli(argv = process.argv.slice(2)) {
  const { command, flags } = parseArgs(argv);
  const repoRoot =
    typeof flags.root === 'string'
      ? path.resolve(flags.root)
      : process.env.EVO_ROOT
        ? path.resolve(process.env.EVO_ROOT)
        : DEFAULT_REPO_ROOT;
  const paths = getEvoPaths(repoRoot);

  switch (command) {
    case 'status':
      return handleStatus(paths, flags);
    case 'bid':
      return handleBid(paths, flags, repoRoot);
    case 'plan':
      return handlePlan(paths, flags);
    case 'commit-round':
      return handleCommitRound(paths, flags, repoRoot);
    case 'help':
    case '--help':
    case '-h': {
      console.log(
        [
          '用法: node scripts/evolution/plannerCli.mjs <command> [options]',
          '',
          '子命令:',
          '  status [--json]',
          '  bid (--file <path> | --from-eval) [--source <name>] [--json]',
          '  plan [--batch 3] [--explore-ratio 0.25] [--no-eval-merge] [--json]',
          '  commit-round --verdict <ACCEPT|REGRESS> [--delta <num>] [--notes "..."] [--before <file>] [--after <file>] [--lesson "..."] [--rework] [--json]',
        ].join('\n'),
      );
      return null;
    }
    default:
      throw new Error(`未知子命令: ${command}（支持: status | bid | plan | commit-round）`);
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  try {
    runPlannerCli(process.argv.slice(2));
  } catch (err) {
    console.error(`[plannerCli] 错误: ${err.message}`);
    process.exitCode = 1;
  }
}
