#!/usr/bin/env node
/**
 * 青禾村编年史 · 双环自进化交互式演进看板生成器
 * 读取 evolution/ 持久化数据，输出完全自包含的宣纸朱红国风单文件 HTML 看板。
 *
 * 用法：
 *   node scripts/evolution/reportHtml.mjs
 *   node scripts/evolution/reportHtml.mjs --out evolution/dashboard.html
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

const PERSPECTIVE_META = {
  balance: {
    key: 'balance',
    name: '数值与系统策划',
    shortName: '数值系统',
    color: '#b53126',
    softBg: 'rgba(181, 49, 38, 0.11)',
    focus: 'AI 跑局曲线、资源闭环、加工与自动化利用率',
  },
  player: {
    key: 'player',
    name: '玩家体验与留存',
    shortName: '玩家留存',
    color: '#2f6a37',
    softBg: 'rgba(47, 106, 55, 0.12)',
    focus: '前 5 分钟爽感、目标引导、情绪价值与离线循环',
  },
  visual: {
    key: 'visual',
    name: '3D 美术与 UI 手感',
    shortName: '视觉交互',
    color: '#c88c22',
    softBg: 'rgba(200, 140, 34, 0.14)',
    focus: '实拍视觉瑕疵、微缩沙盘生活感、弹窗层叠与触控',
  },
  perf: {
    key: 'perf',
    name: '工程性能与首屏',
    shortName: '工程性能',
    color: '#1f617a',
    softBg: 'rgba(31, 97, 122, 0.12)',
    focus: '主包拆包、Draw Call / LOD、构建速度与测试覆盖',
  },
};

const PERSPECTIVE_ORDER = ['balance', 'player', 'visual', 'perf'];

const DIMENSION_META = [
  { key: 'gameplay_balance', label: '玩法与数值', shortLabel: '玩法数值', max: 30, color: '#b53126' },
  { key: 'engineering_perf', label: '工程与性能', shortLabel: '工程性能', max: 25, color: '#1f617a' },
  { key: 'visual_ux', label: '视觉与交互', shortLabel: '视觉交互', max: 25, color: '#c88c22' },
  { key: 'content_depth', label: '内容与丰度', shortLabel: '内容丰度', max: 20, color: '#2f6a37' },
];

// ---------- Safe File Readers ----------

function safeReadText(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function safeReadJson(filePath) {
  const raw = safeReadText(filePath);
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function safeReadJsonl(filePath) {
  const raw = safeReadText(filePath);
  if (!raw || !raw.trim()) return [];
  const items = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      items.push(JSON.parse(trimmed));
    } catch {
      // Skip malformed line gracefully
    }
  }
  return items;
}

// ---------- Data Normalization ----------

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatNumber(val, digits = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '—';
  return num.toFixed(digits);
}

function formatDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function formatShortDate(ts, fallbackLabel) {
  if (!ts) return fallbackLabel;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return fallbackLabel;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
}

function extractDimension(dimVal, fallbackMax) {
  if (typeof dimVal === 'number' && Number.isFinite(dimVal)) {
    return { score: dimVal, max: fallbackMax };
  }
  if (dimVal && typeof dimVal === 'object') {
    const score = Number(dimVal.score ?? dimVal.value ?? 0);
    const max = Number(dimVal.max ?? dimVal.maxScore ?? fallbackMax);
    return {
      score: Number.isFinite(score) ? score : 0,
      max: Number.isFinite(max) && max > 0 ? max : fallbackMax,
    };
  }
  return { score: 0, max: fallbackMax };
}

function normalizeBacklog(rawBacklog) {
  if (!rawBacklog) return [];
  const list = Array.isArray(rawBacklog)
    ? rawBacklog
    : Array.isArray(rawBacklog.tasks)
      ? rawBacklog.tasks
      : Array.isArray(rawBacklog.items)
        ? rawBacklog.items
        : Array.isArray(rawBacklog.proposals)
          ? rawBacklog.proposals
          : [];

  return list.map((item, idx) => {
    const rawStatus = String(item.status || 'todo').toLowerCase();
    let statusGroup = 'todo';
    if (['done', 'completed', 'accepted', 'merged'].includes(rawStatus)) statusGroup = 'done';
    else if (['blocked', 'retry', 'failed', 'regressed'].includes(rawStatus)) statusGroup = 'blocked';
    else if (['in_progress', 'active', 'running', 'selected'].includes(rawStatus)) statusGroup = 'in_progress';
    else if (['deferred', 'skipped'].includes(rawStatus)) statusGroup = 'todo';

    const perspective = PERSPECTIVE_META[item.perspective] ? item.perspective : 'balance';
    const kind = String(item.kind || 'exploit').toLowerCase() === 'explore' ? 'explore' : 'exploit';
    const severity = ['high', 'medium', 'low'].includes(String(item.severity || '').toLowerCase())
      ? String(item.severity).toLowerCase()
      : 'medium';

    return {
      id: String(item.id || `task-${idx + 1}`),
      title: String(item.title || '未命名任务'),
      perspective,
      kind,
      status: rawStatus,
      statusGroup,
      severity,
      expectedGain: Number.isFinite(Number(item.expectedGain)) ? Number(item.expectedGain) : null,
      riskCost: Number.isFinite(Number(item.riskCost)) ? Number(item.riskCost) : null,
      consensusCount: Number.isFinite(Number(item.consensusCount)) ? Number(item.consensusCount) : 1,
      filesHint: Array.isArray(item.filesHint)
        ? item.filesHint
        : Array.isArray(item.suggestedFiles)
          ? item.suggestedFiles
          : [],
      rationale: String(item.rationale || item.reason || item.description || ''),
      attempts: Number.isFinite(Number(item.attempts ?? item.failCount)) ? Number(item.attempts ?? item.failCount) : 0,
    };
  });
}

function normalizePolicy(rawPolicy) {
  const defaults = {
    version: 1,
    round: 0,
    humanCheckpointEvery: 3,
    exploreRatio: 0.25,
    ucbC: 0.85,
    guardrails: {
      maxDimensionDrop: 3.0,
      minTotalDelta: 0,
      requireAllTestsPass: true,
    },
    perspectives: {},
    recentReflections: [],
  };

  const merged = {
    ...defaults,
    ...(rawPolicy && typeof rawPolicy === 'object' ? rawPolicy : {}),
    guardrails: {
      ...defaults.guardrails,
      ...(rawPolicy?.guardrails || {}),
    },
  };

  const rawPersp = rawPolicy?.perspectives || {};
  const totalPulls = PERSPECTIVE_ORDER.reduce((acc, k) => acc + Math.max(0, Number(rawPersp[k]?.pulls ?? 0)), 0);
  const c = Number.isFinite(Number(merged.ucbC)) ? Number(merged.ucbC) : 0.85;

  const perspectives = PERSPECTIVE_ORDER.map((key) => {
    const meta = PERSPECTIVE_META[key];
    const p = rawPersp[key] || {};
    const pulls = Math.max(0, Number(p.pulls ?? 0));
    const ewmaReward = Number.isFinite(Number(p.ewmaReward)) ? Number(p.ewmaReward) : Number(p.baseWeight ?? 1.0);
    const reworkCount = Math.max(0, Number(p.reworkCount ?? 0));
    const acceptedCount = Math.max(0, Number(p.acceptedCount ?? 0));
    const revertedCount = Math.max(0, Number(p.revertedCount ?? 0));
    const baseWeight = Number.isFinite(Number(p.baseWeight)) ? Number(p.baseWeight) : 1.0;

    const exploreBonus = c * Math.sqrt(Math.log(totalPulls + 2) / (pulls + 1));
    const reworkPenalty = Math.min(0.8, reworkCount * 0.15);
    const computedUcb = Math.max(0.25, baseWeight * (ewmaReward + exploreBonus - reworkPenalty));
    const ucbScore = Number.isFinite(Number(p.ucbScore)) ? Number(p.ucbScore) : computedUcb;

    const decided = acceptedCount + revertedCount;
    const winRate = decided > 0 ? acceptedCount / decided : null;

    return {
      ...meta,
      pulls,
      ewmaReward,
      reworkCount,
      acceptedCount,
      revertedCount,
      baseWeight,
      exploreBonus,
      reworkPenalty,
      ucbScore,
      winRate,
    };
  });

  // Sort copy to assign UCB rank
  const ranked = [...perspectives].sort((a, b) => b.ucbScore - a.ucbScore || a.pulls - b.pulls || a.key.localeCompare(b.key));
  ranked.forEach((p, i) => {
    p.rank = i + 1;
  });

  return {
    ...merged,
    perspectives,
    totalPulls,
    recentReflections: Array.isArray(merged.recentReflections) ? merged.recentReflections : [],
  };
}

export function loadEvolutionData(repoRoot = DEFAULT_REPO_ROOT) {
  const evoDir = path.join(repoRoot, 'evolution');
  const rawPolicy = safeReadJson(path.join(evoDir, 'policy.json'));
  const rawBacklog = safeReadJson(path.join(evoDir, 'backlog.json'));
  const rawLatestEval = safeReadJson(path.join(evoDir, 'latest-eval.json'));
  const rawVisualAudit = safeReadJson(path.join(evoDir, 'visual-audit.json'));
  const metricsHistory = safeReadJsonl(path.join(evoDir, 'metrics-history.jsonl'));
  const roundsLog = safeReadJsonl(path.join(evoDir, 'rounds-log.jsonl'));
  const lessonsMd = safeReadText(path.join(evoDir, 'lessons.md')) || '';

  // Fallback to latest-eval.json if metrics-history.jsonl is empty
  const effectiveMetrics = metricsHistory.length > 0
    ? metricsHistory
    : rawLatestEval
      ? [rawLatestEval]
      : [];

  const policy = normalizePolicy(rawPolicy);
  const backlog = normalizeBacklog(rawBacklog);

  const latestMetric = effectiveMetrics.length > 0 ? effectiveMetrics[effectiveMetrics.length - 1] : null;
  const prevMetric = effectiveMetrics.length > 1 ? effectiveMetrics[effectiveMetrics.length - 2] : null;

  const currentScore = latestMetric && Number.isFinite(Number(latestMetric.totalScore))
    ? Number(latestMetric.totalScore)
    : null;

  const latestDelta = latestMetric && prevMetric
    && Number.isFinite(Number(latestMetric.totalScore))
    && Number.isFinite(Number(prevMetric.totalScore))
    ? Number(latestMetric.totalScore) - Number(prevMetric.totalScore)
    : roundsLog.length > 0 && Number.isFinite(Number(roundsLog[roundsLog.length - 1].totalDelta ?? roundsLog[roundsLog.length - 1].delta))
      ? Number(roundsLog[roundsLog.length - 1].totalDelta ?? roundsLog[roundsLog.length - 1].delta)
      : null;

  const roundCount = Math.max(
    Number(policy.round || 0),
    roundsLog.length,
  );

  const acceptedRounds = roundsLog.filter((r) => String(r.verdict || '').toUpperCase() === 'ACCEPT').length;
  const regressedRounds = roundsLog.filter((r) => String(r.verdict || '').toUpperCase() === 'REGRESS').length;
  const totalLoggedRounds = acceptedRounds + regressedRounds;
  const passRate = totalLoggedRounds > 0 ? (acceptedRounds / totalLoggedRounds) * 100 : null;

  const todoTasks = backlog.filter((t) => t.statusGroup === 'todo' || t.statusGroup === 'in_progress' || t.statusGroup === 'blocked').length;
  const doneTasks = backlog.filter((t) => t.statusGroup === 'done').length;
  const exploreTasks = backlog.filter((t) => t.kind === 'explore').length;
  const exploitTasks = backlog.filter((t) => t.kind === 'exploit').length;

  const checkpointEvery = Math.max(1, Number(policy.humanCheckpointEvery || 3));
  const humanCheckpointDueNow = roundCount > 0 && roundCount % checkpointEvery === 0;
  const roundsUntilHumanReview = humanCheckpointDueNow
    ? 0
    : checkpointEvery - (roundCount % checkpointEvery);
  const nextHumanReviewRound = humanCheckpointDueNow
    ? roundCount
    : roundCount + roundsUntilHumanReview;

  const dimensions = DIMENSION_META.map((spec) => {
    const extracted = latestMetric?.dimensions
      ? extractDimension(latestMetric.dimensions[spec.key], spec.max)
      : { score: 0, max: spec.max };
    const ratio = extracted.max > 0 ? Math.max(0, Math.min(1, extracted.score / extracted.max)) : 0;
    return {
      ...spec,
      score: latestMetric ? extracted.score : null,
      max: extracted.max,
      ratio,
      percent: ratio * 100,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    hasPolicy: Boolean(rawPolicy),
    hasBacklog: Boolean(rawBacklog),
    hasMetrics: effectiveMetrics.length > 0,
    hasRounds: roundsLog.length > 0,
    hasLessons: Boolean(lessonsMd.trim()),
    visualAudit: rawVisualAudit,
    policy,
    backlog,
    metricsHistory: effectiveMetrics,
    latestMetric,
    roundsLog,
    lessonsMd,
    kpis: {
      currentScore,
      latestDelta,
      roundCount,
      acceptedRounds,
      regressedRounds,
      totalLoggedRounds,
      passRate,
      todoTasks,
      doneTasks,
      totalTasks: backlog.length,
      exploreTasks,
      exploitTasks,
      checkpointEvery,
      roundsUntilHumanReview,
      humanCheckpointDueNow,
      nextHumanReviewRound,
    },
    dimensions,
  };
}

// ---------- SVG Chart Builders ----------

function buildRadarSvg(dimensions, hasMetrics) {
  const cx = 160;
  const cy = 148;
  const radius = 102;
  const levels = [0.25, 0.5, 0.75, 1.0];
  // Top, Right, Bottom, Left
  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

  const pointAt = (angle, r) => [
    (cx + Math.cos(angle) * r).toFixed(1),
    (cy + Math.sin(angle) * r).toFixed(1),
  ];

  const gridPolygons = levels.map((lvl) => {
    const pts = angles.map((a) => pointAt(a, radius * lvl).join(',')).join(' ');
    return `<polygon points="${pts}" fill="${lvl === 1 ? 'rgba(239,228,206,0.45)' : 'none'}" stroke="rgba(128,106,74,0.28)" stroke-width="${lvl === 1 ? '1.3' : '1'}" stroke-dasharray="${lvl === 1 ? '' : '3 3'}"/>`;
  }).join('\n');

  const axes = angles.map((a) => {
    const [x, y] = pointAt(a, radius);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(128,106,74,0.34)" stroke-width="1"/>`;
  }).join('\n');

  const levelLabels = [0.5, 1.0].map((lvl) => {
    const y = (cy - radius * lvl + 4).toFixed(1);
    return `<text x="${cx + 5}" y="${y}" font-size="9.5" fill="#6e5c48">${Math.round(lvl * 100)}%</text>`;
  }).join('\n');

  const dataCoords = dimensions.map((d, i) => {
    const r = hasMetrics ? Math.max(0.04, d.ratio) * radius : 0;
    return pointAt(angles[i], r);
  });

  const dataPolygon = hasMetrics
    ? `
      <polygon points="${dataCoords.map((p) => p.join(',')).join(' ')}"
        fill="rgba(181, 49, 38, 0.20)" stroke="#b53126" stroke-width="2.4" stroke-linejoin="round"/>
      ${dataCoords.map(([x, y], i) => `
        <circle cx="${x}" cy="${y}" r="4.6" fill="#fbf6ec" stroke="${dimensions[i].color}" stroke-width="2.4">
          <title>${escapeHtml(dimensions[i].label)}: ${formatNumber(dimensions[i].score)} / ${dimensions[i].max} (${dimensions[i].percent.toFixed(1)}%)</title>
        </circle>
      `).join('')}
    `
    : `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" fill="#6e5c48">暂无基线体检数据</text>`;

  const labelOffsets = [
    { dx: 0, dy: -16, anchor: 'middle' },
    { dx: 14, dy: 4, anchor: 'start' },
    { dx: 0, dy: 20, anchor: 'middle' },
    { dx: -14, dy: 4, anchor: 'end' },
  ];

  const axisLabels = dimensions.map((d, i) => {
    const [lx, ly] = pointAt(angles[i], radius);
    const off = labelOffsets[i];
    const x = (Number(lx) + off.dx).toFixed(1);
    const y = (Number(ly) + off.dy).toFixed(1);
    const valStr = hasMetrics ? `${formatNumber(d.score, 1)}/${d.max}` : `—/${d.max}`;
    return `
      <text x="${x}" y="${y}" text-anchor="${off.anchor}" font-size="11.5" font-weight="600" fill="#231b12">${escapeHtml(d.shortLabel)}</text>
      <text x="${x}" y="${(Number(y) + 13).toFixed(1)}" text-anchor="${off.anchor}" font-size="10.5" fill="#6e5c48">${escapeHtml(valStr)}</text>
    `;
  }).join('\n');

  return `
    <svg viewBox="0 0 320 300" class="radar-svg" role="img" aria-label="四维适应度雷达图">
      ${gridPolygons}
      ${axes}
      ${levelLabels}
      ${dataPolygon}
      ${axisLabels}
    </svg>
  `;
}

function buildTrendSvg(metricsHistory) {
  const width = 540;
  const height = 250;
  const padL = 42;
  const padR = 20;
  const padT = 22;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yTicks = [0, 25, 50, 75, 100];
  const gridLines = yTicks.map((v) => {
    const y = (padT + plotH - (v / 100) * plotH).toFixed(1);
    return `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(128,106,74,0.22)" stroke-dasharray="${v === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#6e5c48">${v}</text>
    `;
  }).join('\n');

  if (!metricsHistory || metricsHistory.length === 0) {
    return `
      <svg viewBox="0 0 ${width} ${height}" class="trend-svg" role="img" aria-label="历轮综合分折线图">
        ${gridLines}
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${height - padB}" stroke="rgba(128,106,74,0.45)"/>
        <rect x="${padL + 60}" y="${padT + plotH / 2 - 24}" width="${plotW - 120}" height="48" rx="8" fill="rgba(239,228,206,0.75)" stroke="rgba(138,114,79,0.35)"/>
        <text x="${padL + plotW / 2}" y="${padT + plotH / 2 - 2}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#4f4030">尚无历史评分记录</text>
        <text x="${padL + plotW / 2}" y="${padT + plotH / 2 + 15}" text-anchor="middle" font-size="11" fill="#6e5c48">运行 npm run evo:eval -- --record 生成首个基线点</text>
      </svg>
    `;
  }

  const count = metricsHistory.length;
  const points = metricsHistory.map((m, idx) => {
    const score = Math.max(0, Math.min(100, Number(m.totalScore ?? 0)));
    const x = count === 1
      ? padL + plotW / 2
      : padL + (idx / (count - 1)) * plotW;
    const y = padT + plotH - (score / 100) * plotH;
    return {
      x,
      y,
      score,
      label: formatShortDate(m.timestamp, `#${idx + 1}`),
      commit: m.gitCommit || 'unknown',
      ts: formatDateTime(m.timestamp),
      idx: idx + 1,
    };
  });

  const polylinePts = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const baseY = (padT + plotH).toFixed(1);
  const areaPath = count > 1
    ? `M ${points[0].x.toFixed(1)} ${baseY} ` +
      points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
      ` L ${points[points.length - 1].x.toFixed(1)} ${baseY} Z`
    : '';

  // Thin out x-axis labels if many points
  const step = Math.max(1, Math.ceil(count / 8));
  const xLabels = points
    .filter((_, i) => i === 0 || i === count - 1 || i % step === 0)
    .map((p) => `<text x="${p.x.toFixed(1)}" y="${height - 12}" text-anchor="middle" font-size="10.5" fill="#6e5c48">${escapeHtml(`#${p.idx} ${p.label}`)}</text>`)
    .join('\n');

  const dots = points.map((p, i) => {
    const isLast = i === points.length - 1;
    return `
      <g>
        ${isLast ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="9" fill="rgba(181,49,38,0.16)"/>` : ''}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isLast ? '5' : '3.8'}" fill="${isLast ? '#b53126' : '#fbf6ec'}" stroke="#b53126" stroke-width="2.2">
          <title>#${p.idx} | 总分 ${p.score.toFixed(2)} | Commit ${escapeHtml(p.commit)} | ${escapeHtml(p.ts)}</title>
        </circle>
        ${isLast || count <= 6 ? `<text x="${p.x.toFixed(1)}" y="${Math.max(14, p.y - 10).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#8e2118">${p.score.toFixed(1)}</text>` : ''}
      </g>
    `;
  }).join('\n');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="trend-svg" role="img" aria-label="历轮综合分折线图">
      <defs>
        <linearGradient id="evoAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#b53126" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="#b53126" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridLines}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${height - padB}" stroke="rgba(128,106,74,0.45)"/>
      ${areaPath ? `<path d="${areaPath}" fill="url(#evoAreaGrad)"/>` : ''}
      ${count > 1 ? `<polyline points="${polylinePts}" fill="none" stroke="#b53126" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${dots}
      ${xLabels}
    </svg>
  `;
}

// ---------- Markdown to Safe HTML (for lessons.md) ----------

function renderInlineMarkdown(text) {
  let out = escapeHtml(text);
  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

function renderLessonsMarkdown(md) {
  if (!md || !md.trim()) {
    return `<div class="empty-box">暂无 <code>evolution/lessons.md</code> 反思记忆。每当完成验收或触发回滚，系统会自动沉淀工程防呆规则。</div>`;
  }
  const lines = md.split(/\r?\n/);
  const html = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    const h3 = line.match(/^###\s+(.*)$/);
    const h2 = line.match(/^##\s+(.*)$/);
    const h1 = line.match(/^#\s+(.*)$/);
    const bullet = line.match(/^[-*+]\s+(.*)$/);
    const numBullet = line.match(/^\d+\.\s+(.*)$/);
    const quote = line.match(/^>\s?(.*)$/);

    if (h1) {
      closeList();
      html.push(`<h4 class="lesson-h1">${renderInlineMarkdown(h1[1])}</h4>`);
    } else if (h2) {
      closeList();
      html.push(`<h5 class="lesson-h2">${renderInlineMarkdown(h2[1])}</h5>`);
    } else if (h3) {
      closeList();
      html.push(`<h6 class="lesson-h3">${renderInlineMarkdown(h3[1])}</h6>`);
    } else if (bullet || numBullet) {
      if (!inList) {
        html.push('<ul class="lesson-list">');
        inList = true;
      }
      html.push(`<li>${renderInlineMarkdown((bullet || numBullet)[1])}</li>`);
    } else if (quote) {
      closeList();
      html.push(`<blockquote class="lesson-quote">${renderInlineMarkdown(quote[1])}</blockquote>`);
    } else {
      closeList();
      html.push(`<p class="lesson-p">${renderInlineMarkdown(line)}</p>`);
    }
  }
  closeList();
  return html.join('\n');
}

// ---------- HTML Document Builder ----------

export function renderDashboardHtml(data) {
  const { kpis, policy, dimensions, metricsHistory, latestMetric, backlog, roundsLog, lessonsMd, visualAudit } = data;

  const deltaClass = kpis.latestDelta == null
    ? 'neutral'
    : kpis.latestDelta > 0
      ? 'pos'
      : kpis.latestDelta < 0
        ? 'neg'
        : 'neutral';
  const deltaText = kpis.latestDelta == null
    ? '—'
    : `${kpis.latestDelta >= 0 ? '+' : ''}${kpis.latestDelta.toFixed(2)}`;

  const passRateText = kpis.passRate == null ? '—' : `${kpis.passRate.toFixed(0)}%`;
  const checkpointText = kpis.humanCheckpointDueNow
    ? '本轮验收'
    : `${kpis.roundsUntilHumanReview} 轮后`;
  const checkpointSub = kpis.humanCheckpointDueNow
    ? `第 ${kpis.roundCount} 轮已达人工检查点`
    : `下次人工验收：第 ${kpis.nextHumanReviewRound} 轮（每 ${kpis.checkpointEvery} 轮）`;

  const maxUcb = Math.max(1.5, ...policy.perspectives.map((p) => p.ucbScore));

  const perspectiveCardsHtml = policy.perspectives.map((p) => {
    const winPct = p.winRate == null ? null : Math.round(p.winRate * 100);
    const ucbPct = Math.min(100, Math.round((p.ucbScore / maxUcb) * 100));
    return `
      <article class="persp-card" style="--accent: ${p.color}; --accent-soft: ${p.softBg};">
        <div class="persp-top">
          <div>
            <span class="persp-tag">${escapeHtml(p.key.toUpperCase())}</span>
            <h3>${escapeHtml(p.name)}</h3>
          </div>
          <div class="ucb-pill" title="UCB1 调度综合权重">
            <span class="rank-badge">#${p.rank}</span>
            <strong>${p.ucbScore.toFixed(2)}</strong>
          </div>
        </div>
        <p class="persp-focus">${escapeHtml(p.focus)}</p>
        <div class="bar-track" aria-label="UCB 相对权重">
          <div class="bar-fill" style="width:${ucbPct}%; background:${p.color};"></div>
        </div>
        <div class="persp-stats">
          <div><span>EWMA 收益</span><strong>${p.ewmaReward.toFixed(2)}</strong></div>
          <div><span>探索加权</span><strong>+${p.exploreBonus.toFixed(2)}</strong></div>
          <div><span>调度次数</span><strong>${p.pulls}</strong></div>
          <div><span>胜率</span><strong>${winPct == null ? '待首轮' : `${winPct}%`}</strong></div>
        </div>
        <div class="persp-foot">
          <span>✅ 通过 ${p.acceptedCount}</span>
          <span>↩ 回滚 ${p.revertedCount}</span>
          <span>⚠ 返工 ${p.reworkCount}</span>
        </div>
      </article>
    `;
  }).join('\n');

  const dimBarsHtml = dimensions.map((d) => {
    const scoreStr = d.score == null ? '—' : d.score.toFixed(2);
    return `
      <div class="dim-row">
        <div class="dim-row-head">
          <span class="dim-dot" style="background:${d.color};"></span>
          <span class="dim-name">${escapeHtml(d.label)}</span>
          <span class="dim-val"><strong>${scoreStr}</strong> / ${d.max} <em>(${d.score == null ? '—' : `${d.percent.toFixed(1)}%`})</em></span>
        </div>
        <div class="dim-track">
          <div class="dim-fill" style="width:${d.score == null ? 0 : d.percent.toFixed(1)}%; background:${d.color};"></div>
        </div>
      </div>
    `;
  }).join('\n');

  const timelineHtml = roundsLog.length === 0
    ? `<div class="empty-box">尚无轮次执行日志（<code>evolution/rounds-log.jsonl</code> 为空）。完成首次 <code>npm run evo:commit</code> 后，每轮演进轨迹将在此按时间线呈现。</div>`
    : [...roundsLog].reverse().map((r, idx) => {
        const roundNo = r.roundNumber ?? r.round ?? (roundsLog.length - idx);
        const verdict = String(r.verdict || 'UNKNOWN').toUpperCase();
        const isAccept = verdict === 'ACCEPT';
        const deltaVal = Number(r.totalDelta ?? r.delta);
        const deltaBadge = Number.isFinite(deltaVal)
          ? `${deltaVal >= 0 ? '+' : ''}${deltaVal.toFixed(2)}`
          : '—';
        const tasks = Array.isArray(r.tasks)
          ? r.tasks
          : Array.isArray(r.selected)
            ? r.selected
            : [];
        const notes = r.notes || r.summary || '';
        const lesson = r.lesson || r.lessonSummary || '';

        return `
          <div class="tl-item ${isAccept ? 'tl-accept' : 'tl-regress'}">
            <div class="tl-dot"></div>
            <div class="tl-body">
              <div class="tl-head">
                <span class="tl-round">第 ${escapeHtml(roundNo)} 轮</span>
                <span class="stamp ${isAccept ? 'stamp-accept' : 'stamp-regress'}">${escapeHtml(verdict)}</span>
                <span class="tl-delta ${Number.isFinite(deltaVal) && deltaVal >= 0 ? 'pos' : 'neg'}">${escapeHtml(deltaBadge)} 分</span>
                <span class="tl-time">${escapeHtml(formatDateTime(r.timestamp))}</span>
              </div>
              ${notes ? `<p class="tl-notes">${escapeHtml(notes)}</p>` : ''}
              ${tasks.length > 0 ? `
                <div class="tl-tasks">
                  ${tasks.map((t) => {
                    const title = typeof t === 'string' ? t : (t.title || t.id || '任务');
                    const persp = typeof t === 'object' && t.perspective ? t.perspective : '';
                    return `<span class="chip">${persp ? `<em>${escapeHtml(persp)}</em> ` : ''}${escapeHtml(title)}</span>`;
                  }).join('')}
                </div>
              ` : ''}
              ${lesson ? `<div class="tl-lesson"><strong>反思沉淀：</strong>${escapeHtml(lesson)}</div>` : ''}
            </div>
          </div>
        `;
      }).join('\n');

  const reflectionsHtml = policy.recentReflections.length > 0
    ? `
      <div class="reflections-block">
        <h4>策略自动反思记录（policy.recentReflections）</h4>
        <ul class="lesson-list">
          ${policy.recentReflections.slice(-8).reverse().map((ref) => {
            const text = typeof ref === 'string'
              ? ref
              : `[R${ref.roundNumber ?? ref.round ?? '?'} · ${ref.perspective || 'all'}] ${ref.summary || ref.lesson || JSON.stringify(ref)}`;
            return `<li>${escapeHtml(text)}</li>`;
          }).join('')}
        </ul>
      </div>
    `
    : '';

  const findingsHtml = Array.isArray(latestMetric?.findings) && latestMetric.findings.length > 0
    ? `
      <div class="findings-strip">
        <span class="strip-label">最近体检自动诊断（${latestMetric.findings.length} 条）</span>
        <div class="findings-list">
          ${latestMetric.findings.slice(0, 6).map((f) => `
            <span class="finding-pill sev-${escapeHtml(f.severity || 'medium')}">
              <b>[${escapeHtml(f.perspective || 'evo')}]</b> ${escapeHtml(f.title || f.id)}
            </span>
          `).join('')}
        </div>
      </div>
    `
    : '';

  const commitLabel = latestMetric?.gitCommit || '未记录';
  const visualAuditLabel = visualAudit
    ? `已实拍（第 ${visualAudit.round ?? '?'} 轮 · ${visualAudit.score ?? '?'}/${visualAudit.maxScore ?? 25}）`
    : '待实拍审计';

  const embeddedBacklogJson = safeJsonForScript(backlog);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>青禾村编年史 · 双环自进化演进看板</title>
  <style>
    :root {
      --paper-base: #fbf6ec;
      --paper-card: #f6efe0;
      --paper-recess: #efe4ce;
      --border-hairline: rgba(128, 106, 74, 0.24);
      --border-warm: rgba(138, 114, 79, 0.42);
      --border-strong: rgba(112, 88, 56, 0.62);
      --ink-1: #231b12;
      --ink-2: #4f4030;
      --ink-3: #6e5c48;
      --seal-red: #b53126;
      --seal-red-deep: #8e2118;
      --seal-red-soft: rgba(181, 49, 38, 0.11);
      --jade-green: #2f6a37;
      --jade-green-soft: rgba(47, 106, 55, 0.12);
      --canal-blue: #1f617a;
      --canal-blue-soft: rgba(31, 97, 122, 0.12);
      --harvest-gold: #c88c22;
      --harvest-gold-soft: rgba(200, 140, 34, 0.15);
      --warn-terracotta: #b84316;
      --shadow-card: 0 4px 16px rgba(35, 24, 12, 0.08), inset 0 1px 0 rgba(255, 253, 247, 0.85);
      --font-serif: "Songti SC", "Noto Serif SC", "STSong", Georgia, serif;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      padding: 0;
      background-color: var(--paper-base);
      background-image:
        radial-gradient(circle at 12% 0%, rgba(181, 49, 38, 0.06), transparent 42%),
        radial-gradient(circle at 92% 10%, rgba(47, 106, 55, 0.06), transparent 40%),
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140' viewBox='0 0 140 140'%3E%3Cfilter id='n' x='0' y='0'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.42 0 0 0 0 0.32 0 0 0 0 0.20 0 0 0 0.032 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      color: var(--ink-1);
      font-family: var(--font-sans);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }

    .container {
      max-width: 1280px;
      margin: 0 auto;
      padding: 24px 20px 56px;
    }

    /* Header */
    .hero {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 22px 26px;
      background: linear-gradient(135deg, rgba(251, 246, 236, 0.96), rgba(243, 233, 214, 0.92));
      border: 1px solid var(--border-warm);
      border-top: 3px solid var(--seal-red);
      border-radius: 14px;
      box-shadow: var(--shadow-card);
      margin-bottom: 20px;
    }

    .hero-brand {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .seal-emblem {
      width: 54px;
      height: 54px;
      flex-shrink: 0;
      border: 2.5px solid var(--seal-red);
      border-radius: 10px;
      background: var(--seal-red);
      color: #fffaf2;
      font-family: var(--font-serif);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 2px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      place-items: center;
      padding: 4px;
      box-shadow: inset 0 0 0 2px rgba(255, 250, 242, 0.35), 0 3px 10px rgba(181, 49, 38, 0.25);
      line-height: 1.05;
    }

    .hero-title h1 {
      margin: 0;
      font-family: var(--font-serif);
      font-size: clamp(20px, 2.6vw, 28px);
      font-weight: 700;
      color: var(--ink-1);
      letter-spacing: 0.5px;
    }

    .hero-subtitle {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--ink-3);
    }

    .hero-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .meta-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 11px;
      border-radius: 999px;
      background: var(--paper-base);
      border: 1px solid var(--border-hairline);
      font-size: 12px;
      color: var(--ink-2);
    }

    .meta-pill code {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--seal-red-deep);
    }

    /* KPI Grid */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }

    @media (max-width: 1100px) {
      .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
    @media (max-width: 600px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    .kpi-card {
      background: var(--paper-card);
      border: 1px solid var(--border-hairline);
      border-radius: 12px;
      padding: 14px 16px;
      box-shadow: var(--shadow-card);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 102px;
    }

    .kpi-card.highlight {
      border-color: rgba(181, 49, 38, 0.45);
      background: linear-gradient(180deg, #fcf4ea, #f6e7d6);
    }

    .kpi-label {
      font-size: 12px;
      color: var(--ink-3);
      font-weight: 600;
      letter-spacing: 0.3px;
    }

    .kpi-value {
      font-family: var(--font-serif);
      font-size: 27px;
      font-weight: 700;
      color: var(--ink-1);
      line-height: 1.2;
      margin: 6px 0 4px;
    }

    .kpi-value.pos { color: var(--jade-green); }
    .kpi-value.neg { color: var(--seal-red); }
    .kpi-value.warn { color: var(--warn-terracotta); }

    .kpi-sub {
      font-size: 11.5px;
      color: var(--ink-3);
    }

    /* Section Cards */
    .section {
      background: var(--paper-card);
      border: 1px solid var(--border-hairline);
      border-radius: 14px;
      padding: 20px 22px;
      box-shadow: var(--shadow-card);
      margin-bottom: 20px;
    }

    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px dashed var(--border-warm);
    }

    .section-head h2 {
      margin: 0;
      font-family: var(--font-serif);
      font-size: 18px;
      font-weight: 700;
      color: var(--ink-1);
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .section-head h2::before {
      content: "";
      display: inline-block;
      width: 4px;
      height: 16px;
      border-radius: 2px;
      background: var(--seal-red);
    }

    .section-desc {
      font-size: 12.5px;
      color: var(--ink-3);
    }

    /* Charts Grid */
    .charts-grid {
      display: grid;
      grid-template-columns: 1fr 1.25fr;
      gap: 18px;
      margin-bottom: 20px;
    }

    @media (max-width: 920px) {
      .charts-grid { grid-template-columns: 1fr; }
    }

    .charts-grid .section {
      margin-bottom: 0;
    }

    .radar-layout {
      display: grid;
      grid-template-columns: minmax(210px, 270px) 1fr;
      gap: 14px;
      align-items: center;
    }

    @media (max-width: 560px) {
      .radar-layout { grid-template-columns: 1fr; }
    }

    .radar-svg, .trend-svg {
      width: 100%;
      height: auto;
      display: block;
    }

    .dim-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .dim-row-head {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      margin-bottom: 4px;
    }

    .dim-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .dim-name {
      font-weight: 600;
      color: var(--ink-2);
    }

    .dim-val {
      margin-left: auto;
      font-size: 12px;
      color: var(--ink-2);
    }

    .dim-val em {
      font-style: normal;
      color: var(--ink-3);
    }

    .dim-track, .bar-track {
      height: 7px;
      border-radius: 999px;
      background: var(--paper-recess);
      overflow: hidden;
      border: 1px solid rgba(128, 106, 74, 0.16);
    }

    .dim-fill, .bar-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.3s ease;
    }

    .findings-strip {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px dashed var(--border-hairline);
    }

    .strip-label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-3);
      margin-bottom: 8px;
    }

    .findings-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .finding-pill {
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 6px;
      background: var(--paper-base);
      border: 1px solid var(--border-hairline);
      color: var(--ink-2);
    }

    .finding-pill.sev-high {
      border-color: rgba(181, 49, 38, 0.42);
      background: var(--seal-red-soft);
      color: var(--seal-red-deep);
    }

    /* Perspectives Grid */
    .persp-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 1024px) {
      .persp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 560px) {
      .persp-grid { grid-template-columns: 1fr; }
    }

    .persp-card {
      background: var(--paper-base);
      border: 1px solid var(--border-hairline);
      border-top: 3px solid var(--accent);
      border-radius: 12px;
      padding: 14px 15px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .persp-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }

    .persp-tag {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.8px;
      padding: 2px 7px;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent);
      margin-bottom: 4px;
    }

    .persp-card h3 {
      margin: 0;
      font-size: 15px;
      font-family: var(--font-serif);
      color: var(--ink-1);
    }

    .ucb-pill {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.1;
    }

    .rank-badge {
      font-size: 10.5px;
      font-weight: 700;
      color: var(--ink-3);
    }

    .ucb-pill strong {
      font-size: 20px;
      font-family: var(--font-serif);
      color: var(--accent);
    }

    .persp-focus {
      margin: 0;
      font-size: 12px;
      color: var(--ink-3);
      min-height: 36px;
    }

    .persp-stats {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      background: var(--paper-card);
      border-radius: 8px;
      padding: 8px 10px;
      border: 1px solid rgba(128, 106, 74, 0.14);
    }

    .persp-stats div {
      display: flex;
      flex-direction: column;
    }

    .persp-stats span {
      font-size: 10.5px;
      color: var(--ink-3);
    }

    .persp-stats strong {
      font-size: 13px;
      color: var(--ink-1);
    }

    .persp-foot {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: var(--ink-2);
      padding-top: 2px;
    }

    /* Interactive Backlog Filters & Table */
    .filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
      padding: 12px 14px;
      background: var(--paper-recess);
      border-radius: 10px;
      border: 1px solid var(--border-hairline);
    }

    .filter-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .filter-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-3);
      margin-right: 4px;
    }

    .fbtn {
      appearance: none;
      border: 1px solid var(--border-warm);
      background: var(--paper-base);
      color: var(--ink-2);
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .fbtn:hover {
      border-color: var(--seal-red);
      color: var(--seal-red);
    }

    .fbtn.active {
      background: var(--seal-red);
      border-color: var(--seal-red-deep);
      color: #fffaf2;
      font-weight: 600;
    }

    .search-input {
      margin-left: auto;
      min-width: 190px;
      padding: 5px 11px;
      border-radius: 8px;
      border: 1px solid var(--border-warm);
      background: var(--paper-base);
      color: var(--ink-1);
      font-size: 12.5px;
    }

    .search-input:focus {
      outline: 2px solid rgba(181, 49, 38, 0.25);
      border-color: var(--seal-red);
    }

    .table-wrap {
      overflow-x: auto;
      border: 1px solid var(--border-hairline);
      border-radius: 10px;
      background: var(--paper-base);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th {
      text-align: left;
      padding: 10px 12px;
      background: var(--paper-recess);
      color: var(--ink-2);
      font-size: 12px;
      font-weight: 700;
      border-bottom: 1px solid var(--border-warm);
      white-space: nowrap;
    }

    td {
      padding: 10px 12px;
      border-bottom: 1px solid rgba(128, 106, 74, 0.15);
      vertical-align: top;
    }

    tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: rgba(239, 228, 206, 0.42); }

    .task-id {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--ink-3);
      white-space: nowrap;
    }

    .task-title {
      font-weight: 600;
      color: var(--ink-1);
      margin-bottom: 3px;
    }

    .task-rationale {
      font-size: 12px;
      color: var(--ink-3);
      margin-bottom: 5px;
    }

    .file-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .file-chip {
      font-family: var(--font-mono);
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--paper-recess);
      color: var(--ink-2);
      border: 1px solid rgba(128, 106, 74, 0.22);
    }

    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }

    .badge-balance { background: rgba(181, 49, 38, 0.12); color: #8e2118; }
    .badge-player { background: rgba(47, 106, 55, 0.13); color: #225129; }
    .badge-visual { background: rgba(200, 140, 34, 0.17); color: #8a5708; }
    .badge-perf { background: rgba(31, 97, 122, 0.13); color: #174b5f; }

    .badge-exploit { background: #efe4ce; color: #4f4030; border: 1px solid rgba(128, 106, 74, 0.35); }
    .badge-explore { background: rgba(181, 49, 38, 0.12); color: #b53126; border: 1px solid rgba(181, 49, 38, 0.32); }

    .badge-todo { background: rgba(31, 97, 122, 0.11); color: #1f617a; }
    .badge-in_progress { background: rgba(200, 140, 34, 0.18); color: #8a5708; }
    .badge-done { background: rgba(47, 106, 55, 0.15); color: #225129; }
    .badge-blocked { background: rgba(181, 49, 38, 0.14); color: #8e2118; }

    .sev-high-text { color: #b53126; font-weight: 700; }
    .sev-medium-text { color: #8a5708; font-weight: 600; }
    .sev-low-text { color: #6e5c48; }

    /* Bottom Two Columns: Timeline & Lessons */
    .bottom-grid {
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 18px;
    }

    @media (max-width: 920px) {
      .bottom-grid { grid-template-columns: 1fr; }
    }

    .bottom-grid .section { margin-bottom: 0; }

    .timeline {
      position: relative;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .timeline::before {
      content: "";
      position: absolute;
      left: 6px;
      top: 6px;
      bottom: 6px;
      width: 2px;
      background: var(--border-warm);
    }

    .tl-item { position: relative; }

    .tl-dot {
      position: absolute;
      left: -19px;
      top: 12px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid var(--paper-card);
      background: var(--jade-green);
    }

    .tl-regress .tl-dot { background: var(--seal-red); }

    .tl-body {
      background: var(--paper-base);
      border: 1px solid var(--border-hairline);
      border-radius: 10px;
      padding: 12px 14px;
    }

    .tl-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }

    .tl-round {
      font-family: var(--font-serif);
      font-weight: 700;
      font-size: 14.5px;
    }

    .stamp {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 4px;
      letter-spacing: 0.5px;
    }

    .stamp-accept {
      background: var(--jade-green-soft);
      color: var(--jade-green);
      border: 1px solid rgba(47, 106, 55, 0.35);
    }

    .stamp-regress {
      background: var(--seal-red-soft);
      color: var(--seal-red);
      border: 1px solid rgba(181, 49, 38, 0.35);
    }

    .tl-delta {
      font-size: 12.5px;
      font-weight: 700;
    }
    .tl-delta.pos { color: var(--jade-green); }
    .tl-delta.neg { color: var(--seal-red); }

    .tl-time {
      margin-left: auto;
      font-size: 11.5px;
      color: var(--ink-3);
    }

    .tl-notes {
      margin: 4px 0 8px;
      font-size: 13px;
      color: var(--ink-2);
    }

    .tl-tasks {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 6px;
    }

    .chip {
      font-size: 11.5px;
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--paper-recess);
      color: var(--ink-2);
    }

    .chip em {
      font-style: normal;
      font-weight: 700;
      color: var(--seal-red-deep);
    }

    .tl-lesson {
      font-size: 12px;
      padding: 6px 9px;
      border-left: 3px solid var(--harvest-gold);
      background: rgba(200, 140, 34, 0.08);
      border-radius: 0 6px 6px 0;
      color: var(--ink-2);
    }

    /* Lessons Memory Box */
    .lessons-content {
      background: var(--paper-base);
      border: 1px solid var(--border-hairline);
      border-radius: 10px;
      padding: 14px 16px;
      max-height: 540px;
      overflow-y: auto;
      font-size: 13px;
      color: var(--ink-2);
    }

    .lesson-h1 {
      margin: 0 0 10px;
      font-family: var(--font-serif);
      font-size: 16px;
      color: var(--ink-1);
    }

    .lesson-h2 {
      margin: 14px 0 6px;
      font-family: var(--font-serif);
      font-size: 14.5px;
      color: var(--seal-red-deep);
      border-bottom: 1px dashed var(--border-hairline);
      padding-bottom: 3px;
    }

    .lesson-h3 {
      margin: 10px 0 4px;
      font-size: 13.5px;
      color: var(--ink-1);
    }

    .lesson-list {
      margin: 4px 0 10px;
      padding-left: 18px;
    }

    .lesson-list li {
      margin-bottom: 5px;
    }

    .lesson-p {
      margin: 4px 0 8px;
    }

    .lesson-quote {
      margin: 8px 0;
      padding: 6px 10px;
      border-left: 3px solid var(--seal-red);
      background: var(--seal-red-soft);
      border-radius: 0 6px 6px 0;
      color: var(--ink-2);
    }

    .lessons-content code, .empty-box code {
      font-family: var(--font-mono);
      font-size: 11.5px;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--paper-recess);
      color: var(--seal-red-deep);
    }

    .reflections-block {
      margin-top: 14px;
      padding-top: 10px;
      border-top: 1px dashed var(--border-warm);
    }

    .reflections-block h4 {
      margin: 0 0 6px;
      font-size: 13.5px;
      color: var(--ink-1);
    }

    .empty-box {
      padding: 18px;
      border-radius: 10px;
      border: 1px dashed var(--border-warm);
      background: rgba(239, 228, 206, 0.45);
      color: var(--ink-3);
      font-size: 13px;
      text-align: center;
    }

    .footer {
      margin-top: 24px;
      text-align: center;
      font-size: 12px;
      color: var(--ink-3);
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="hero">
      <div class="hero-brand">
        <div class="seal-emblem" aria-hidden="true"><span>青</span><span>禾</span><span>演</span><span>进</span></div>
        <div class="hero-title">
          <h1>青禾村编年史 · 双环自进化演进看板</h1>
          <p class="hero-subtitle">Farm Chronicles Dual-Loop Self-Evolution Dashboard — 客观四维评测 × UCB1 探索利用权重自学习</p>
        </div>
      </div>
      <div class="hero-meta">
        <span class="meta-pill">生成时间 <code>${escapeHtml(formatDateTime(data.generatedAt))}</code></span>
        <span class="meta-pill">基线 Commit <code>${escapeHtml(commitLabel)}</code></span>
        <span class="meta-pill">探索比例 <code>${Math.round(Number(policy.exploreRatio || 0.25) * 100)}%</code></span>
        <span class="meta-pill">实拍状态 <code>${escapeHtml(visualAuditLabel)}</code></span>
      </div>
    </header>

    <!-- 顶部 KPI 卡片 -->
    <section class="kpi-grid" aria-label="核心演进指标">
      <div class="kpi-card">
        <div class="kpi-label">当前综合总分</div>
        <div class="kpi-value">${kpis.currentScore == null ? '—' : kpis.currentScore.toFixed(2)}</div>
        <div class="kpi-sub">满分 100 · 四维加权适应度</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">最新一轮变化</div>
        <div class="kpi-value ${deltaClass}">${escapeHtml(deltaText)}</div>
        <div class="kpi-sub">护栏：总分 ≥ ${policy.guardrails.minTotalDelta}，单维跌幅 ≤ ${policy.guardrails.maxDimensionDrop}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">累计演进轮次</div>
        <div class="kpi-value">R${kpis.roundCount}</div>
        <div class="kpi-sub">历史评测快照 ${metricsHistory.length} 次</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">硬门禁通过率</div>
        <div class="kpi-value ${kpis.passRate != null && kpis.passRate >= 70 ? 'pos' : ''}">${escapeHtml(passRateText)}</div>
        <div class="kpi-sub">ACCEPT ${kpis.acceptedRounds} / REGRESS ${kpis.regressedRounds}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">任务池待办数</div>
        <div class="kpi-value">${kpis.todoTasks}</div>
        <div class="kpi-sub">共 ${kpis.totalTasks} 条（已完成 ${kpis.doneTasks} · 探索 ${kpis.exploreTasks}）</div>
      </div>

      <div class="kpi-card ${kpis.humanCheckpointDueNow ? 'highlight' : ''}">
        <div class="kpi-label">下次人工验收倒计时</div>
        <div class="kpi-value ${kpis.humanCheckpointDueNow ? 'warn' : ''}">${escapeHtml(checkpointText)}</div>
        <div class="kpi-sub">${escapeHtml(checkpointSub)}</div>
      </div>
    </section>

    <!-- 四维得分雷达/柱状图 + 历轮折线图 -->
    <section class="charts-grid">
      <div class="section">
        <div class="section-head">
          <h2>四维适应度雷达与分项明细</h2>
          <span class="section-desc">按各维度满分归一化绘制</span>
        </div>
        <div class="radar-layout">
          ${buildRadarSvg(dimensions, data.hasMetrics)}
          <div class="dim-list">
            ${dimBarsHtml}
          </div>
        </div>
        ${findingsHtml}
      </div>

      <div class="section">
        <div class="section-head">
          <h2>历轮综合分演进曲线</h2>
          <span class="section-desc">数据源：<code>evolution/metrics-history.jsonl</code>（悬浮圆点查看明细）</span>
        </div>
        ${buildTrendSvg(metricsHistory)}
      </div>
    </section>

    <!-- 4 视角 UCB 权重演化与胜率对比卡片 -->
    <section class="section">
      <div class="section-head">
        <h2>4 视角 UCB1 权重演化与胜率对比</h2>
        <span class="section-desc">探索系数 c = ${Number(policy.ucbC ?? 0.85).toFixed(2)} · 累计拉动 ${policy.totalPulls} 次 · 胜率越高且久未调度者优先竞标</span>
      </div>
      <div class="persp-grid">
        ${perspectiveCardsHtml}
      </div>
    </section>

    <!-- 交互式任务池筛选表 -->
    <section class="section">
      <div class="section-head">
        <h2>演进任务池（Backlog）</h2>
        <span class="section-desc" id="backlog-count-label">共 ${backlog.length} 条任务</span>
      </div>

      <div class="filter-bar" role="region" aria-label="任务筛选器">
        <div class="filter-group" data-filter-group="perspective">
          <span class="filter-label">视角</span>
          <button type="button" class="fbtn active" data-val="all">全部</button>
          <button type="button" class="fbtn" data-val="balance">数值</button>
          <button type="button" class="fbtn" data-val="player">玩家</button>
          <button type="button" class="fbtn" data-val="visual">美术</button>
          <button type="button" class="fbtn" data-val="perf">性能</button>
        </div>

        <div class="filter-group" data-filter-group="kind">
          <span class="filter-label">模式</span>
          <button type="button" class="fbtn active" data-val="all">全部</button>
          <button type="button" class="fbtn" data-val="exploit">Exploit 稳健</button>
          <button type="button" class="fbtn" data-val="explore">Explore 探索</button>
        </div>

        <div class="filter-group" data-filter-group="statusGroup">
          <span class="filter-label">状态</span>
          <button type="button" class="fbtn active" data-val="all">全部</button>
          <button type="button" class="fbtn" data-val="todo">待办</button>
          <button type="button" class="fbtn" data-val="in_progress">进行中</button>
          <button type="button" class="fbtn" data-val="done">已完成</button>
          <button type="button" class="fbtn" data-val="blocked">阻塞/重试</button>
        </div>

        <input id="backlog-search" class="search-input" type="search" placeholder="搜索标题、ID 或文件路径..." aria-label="搜索任务" />
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>视角</th>
              <th>类型</th>
              <th>任务与说明</th>
              <th>严重度</th>
              <th>收益 / 风险</th>
              <th>共识</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody id="backlog-tbody"></tbody>
        </table>
      </div>
    </section>

    <!-- 历轮时间线 & lessons.md 反思记忆 -->
    <section class="bottom-grid">
      <div class="section">
        <div class="section-head">
          <h2>历轮演进时间线</h2>
          <span class="section-desc">按轮次倒序 · 记录每次 ACCEPT 与回滚反思</span>
        </div>
        <div class="timeline">
          ${timelineHtml}
        </div>
      </div>

      <div class="section">
        <div class="section-head">
          <h2>工程防呆护栏与反思记忆</h2>
          <span class="section-desc">数据源：<code>evolution/lessons.md</code></span>
        </div>
        <div class="lessons-content">
          ${renderLessonsMarkdown(lessonsMd)}
          ${reflectionsHtml}
        </div>
      </div>
    </section>

    <footer class="footer">
      青禾村编年史（Farm Chronicles）双环自进化系统 · 由 <code>scripts/evolution/reportHtml.mjs</code> 自动生成 · 完全自包含单文件 HTML
    </footer>
  </div>

  <script>
    (function () {
      const BACKLOG = ${embeddedBacklogJson};
      const PERSP_LABEL = { balance: '数值', player: '玩家', visual: '美术', perf: '性能' };
      const STATUS_LABEL = { todo: '待办', in_progress: '进行中', done: '已完成', blocked: '阻塞/重试' };
      const SEV_LABEL = { high: '高', medium: '中', low: '低' };

      const state = {
        perspective: 'all',
        kind: 'all',
        statusGroup: 'all',
        query: '',
      };

      const tbody = document.getElementById('backlog-tbody');
      const countLabel = document.getElementById('backlog-count-label');
      const searchInput = document.getElementById('backlog-search');

      function esc(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function renderTable() {
        const q = state.query.trim().toLowerCase();
        const filtered = BACKLOG.filter((item) => {
          if (state.perspective !== 'all' && item.perspective !== state.perspective) return false;
          if (state.kind !== 'all' && item.kind !== state.kind) return false;
          if (state.statusGroup !== 'all' && item.statusGroup !== state.statusGroup) return false;
          if (q) {
            const hay = [item.id, item.title, item.rationale, ...(item.filesHint || [])].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        countLabel.textContent = '显示 ' + filtered.length + ' / 共 ' + BACKLOG.length + ' 条任务';

        if (filtered.length === 0) {
          tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#6e5c48;">' +
            (BACKLOG.length === 0
              ? '任务池为空。运行 <code>npm run evo:bid</code> 或手动编辑 <code>evolution/backlog.json</code> 添加演进任务。'
              : '当前筛选条件下没有匹配的任务。') +
            '</td></tr>';
          return;
        }

        tbody.innerHTML = filtered.map((item) => {
          const filesHtml = (item.filesHint || []).slice(0, 4).map((f) =>
            '<span class="file-chip">' + esc(f) + '</span>'
          ).join('');
          const gainStr = item.expectedGain != null ? '+' + item.expectedGain : '—';
          const riskStr = item.riskCost != null ? String(item.riskCost) : '—';
          const statusText = STATUS_LABEL[item.statusGroup] || item.status;

          return '<tr>' +
            '<td class="task-id">' + esc(item.id) + '</td>' +
            '<td><span class="badge badge-' + esc(item.perspective) + '">' + esc(PERSP_LABEL[item.perspective] || item.perspective) + '</span></td>' +
            '<td><span class="badge badge-' + esc(item.kind) + '">' + (item.kind === 'explore' ? 'Explore' : 'Exploit') + '</span></td>' +
            '<td>' +
              '<div class="task-title">' + esc(item.title) + '</div>' +
              (item.rationale ? '<div class="task-rationale">' + esc(item.rationale) + '</div>' : '') +
              (filesHtml ? '<div class="file-chips">' + filesHtml + '</div>' : '') +
            '</td>' +
            '<td><span class="sev-' + esc(item.severity) + '-text">' + esc(SEV_LABEL[item.severity] || item.severity) + '</span></td>' +
            '<td style="white-space:nowrap;">' + esc(gainStr) + ' / ' + esc(riskStr) + '</td>' +
            '<td style="text-align:center;">' + esc(item.consensusCount) + '</td>' +
            '<td><span class="badge badge-' + esc(item.statusGroup) + '">' + esc(statusText) + '</span></td>' +
          '</tr>';
        }).join('');
      }

      document.querySelectorAll('.filter-group').forEach((group) => {
        const key = group.getAttribute('data-filter-group');
        group.addEventListener('click', (ev) => {
          const btn = ev.target.closest('.fbtn');
          if (!btn) return;
          state[key] = btn.getAttribute('data-val');
          group.querySelectorAll('.fbtn').forEach((b) => b.classList.toggle('active', b === btn));
          renderTable();
        });
      });

      if (searchInput) {
        searchInput.addEventListener('input', (ev) => {
          state.query = ev.target.value || '';
          renderTable();
        });
      }

      renderTable();
    })();
  </script>
</body>
</html>
`;
}

export function generateEvolutionDashboard({ repoRoot = DEFAULT_REPO_ROOT, outPath } = {}) {
  const data = loadEvolutionData(repoRoot);
  const html = renderDashboardHtml(data);
  const targetPath = outPath
    ? path.resolve(process.cwd(), outPath)
    : path.join(repoRoot, 'evolution', 'dashboard.html');

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, html, 'utf8');
  return { outPath: targetPath, data, byteLength: Buffer.byteLength(html, 'utf8') };
}

function parseCliArgs(argv) {
  let outPath = null;
  let repoRoot = DEFAULT_REPO_ROOT;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      outPath = argv[++i];
    } else if (arg.startsWith('--out=')) {
      outPath = arg.slice('--out='.length);
    } else if (arg === '--repo' && argv[i + 1]) {
      repoRoot = path.resolve(process.cwd(), argv[++i]);
    } else if (arg.startsWith('--repo=')) {
      repoRoot = path.resolve(process.cwd(), arg.slice('--repo='.length));
    }
  }
  return { outPath, repoRoot };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const { outPath, repoRoot } = parseCliArgs(process.argv.slice(2));
  const result = generateEvolutionDashboard({ repoRoot, outPath });
  const scoreText = result.data.kpis.currentScore == null ? '暂无基线' : `${result.data.kpis.currentScore.toFixed(2)}/100`;
  console.log(`[evo:report] 演进看板已生成: ${result.outPath} (${(result.byteLength / 1024).toFixed(1)} KB | 轮次 R${result.data.kpis.roundCount} | 当前总分: ${scoreText})`);
}
