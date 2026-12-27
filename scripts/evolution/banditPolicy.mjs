/**
 * banditPolicy.mjs
 *
 * 双环自进化核心策略模块：
 * - 4 个评审视角（balance / player / visual / perf）
 * - UCB1 + 指数遗忘（EWMA）权重自学习
 * - 多视角提案去重与共识加权（consensusCount）
 * - 80/20 探索-利用预算（Exploit / Explore）与 filesHint 并发文件冲突规避
 * - 轮次结算反馈（ACCEPT 奖励 / REGRESS 扣减与结构化反思）
 */

export const PERSPECTIVES = Object.freeze({
  balance: Object.freeze({
    id: 'balance',
    name: '数值与系统策划',
    focus: 'AI 跑局曲线、资源闭环、系统利用率',
    dimensionKey: 'gameplay_balance',
  }),
  player: Object.freeze({
    id: 'player',
    name: '休闲玩家体验与留存',
    focus: '前 5 分钟爽感、目标引导、情绪价值、离线与日常循环',
    dimensionKey: 'content_depth',
  }),
  visual: Object.freeze({
    id: 'visual',
    name: '3D 美术、动画与 UI 手感',
    focus: '实拍视觉瑕疵、场景生活感、弹窗遮挡、触控流畅度',
    dimensionKey: 'visual_ux',
  }),
  perf: Object.freeze({
    id: 'perf',
    name: '工程性能与首屏加载',
    focus: '主包拆包、Draw Call/LOD、构建速度、测试覆盖',
    dimensionKey: 'engineering_perf',
  }),
});

export const PERSPECTIVE_IDS = Object.freeze(Object.keys(PERSPECTIVES));

export const SEVERITY_MULTIPLIERS = Object.freeze({
  critical: 1.45,
  high: 1.3,
  medium: 1.0,
  low: 0.78,
});

const SEVERITY_RANK = Object.freeze({
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
});

const DEFAULT_GAIN_BY_SEVERITY = Object.freeze({
  critical: 5.5,
  high: 4.0,
  medium: 2.5,
  low: 1.5,
});

function round4(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function cloneJson(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * 创建默认持久化策略对象
 */
export function createDefaultPolicy(overrides = {}) {
  const perspectives = {};
  for (const id of PERSPECTIVE_IDS) {
    const meta = PERSPECTIVES[id];
    perspectives[id] = {
      id,
      name: meta.name,
      focus: meta.focus,
      baseWeight: 1.0,
      pulls: 0,
      ewmaReward: 0.6,
      reworkCount: 0,
      acceptedCount: 0,
      revertedCount: 0,
      lastPulledRound: null,
    };
  }

  return {
    version: 1,
    round: 0,
    humanCheckpointEvery: 3,
    exploreRatio: 0.25,
    ucbC: 0.85,
    ewmaAlpha: 0.35,
    guardrails: {
      maxDimensionDrop: 3.0,
      minTotalDelta: 0,
      requireAllTestsPass: true,
    },
    perspectives,
    recentReflections: [],
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

/**
 * 归一化文件路径（用于并发冲突检测）
 */
export function normalizeFilePath(filePath) {
  return String(filePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+/g, '/');
}

/**
 * 归一化提案标题（用于跨视角去重）
 */
export function normalizeProposalTitle(title) {
  return String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[\s\-_.,:;!?/\\|()（）【】[\]「」『』《》"'`·—–，。：；！？、]+/g, '');
}

function getPerspectiveEntry(policy, id) {
  const meta = PERSPECTIVES[id];
  const raw = policy?.perspectives?.[id] || {};
  return {
    id,
    name: raw.name || meta.name,
    focus: raw.focus || meta.focus,
    baseWeight: Number.isFinite(Number(raw.baseWeight)) ? Number(raw.baseWeight) : 1.0,
    pulls: Math.max(0, Number(raw.pulls) || 0),
    ewmaReward: Number.isFinite(Number(raw.ewmaReward)) ? Number(raw.ewmaReward) : 0.6,
    reworkCount: Math.max(0, Number(raw.reworkCount) || 0),
    acceptedCount: Math.max(0, Number(raw.acceptedCount) || 0),
    revertedCount: Math.max(0, Number(raw.revertedCount) || 0),
    lastPulledRound: raw.lastPulledRound ?? null,
  };
}

/**
 * 计算 4 个评审视角的 UCB1 + 指数遗忘权重分
 * ucbScore = Math.max(0.25, baseWeight * (ewmaReward + c * sqrt(ln(totalPulls + 2) / (pulls + 1)) - reworkPenalty))
 */
export function computePerspectiveUcb(policy = {}) {
  const c = Number.isFinite(Number(policy?.ucbC)) ? Number(policy.ucbC) : 0.85;
  const entries = PERSPECTIVE_IDS.map((id) => getPerspectiveEntry(policy, id));
  const totalPulls = entries.reduce((sum, p) => sum + p.pulls, 0);

  const scored = entries.map((p) => {
    const explorationBonus = c * Math.sqrt(Math.log(totalPulls + 2) / (p.pulls + 1));
    const reworkPenalty = Math.min(0.8, p.reworkCount * 0.15);
    const rawUcb = p.ewmaReward + explorationBonus - reworkPenalty;
    const ucbScore = round4(Math.max(0.25, p.baseWeight * rawUcb));
    const totalResolved = p.acceptedCount + p.revertedCount;
    const acceptRate = totalResolved > 0 ? round4(p.acceptedCount / totalResolved) : null;

    return {
      ...p,
      explorationBonus: round4(explorationBonus),
      reworkPenalty: round4(reworkPenalty),
      rawUcb: round4(rawUcb),
      ucbScore,
      acceptRate,
      rank: 0,
    };
  });

  const sorted = [...scored].sort((a, b) => b.ucbScore - a.ucbScore || a.pulls - b.pulls || a.id.localeCompare(b.id));
  sorted.forEach((item, index) => {
    item.rank = index + 1;
  });

  const result = {};
  for (const item of sorted) {
    result[item.id] = item;
  }
  return result;
}

/**
 * 计算单条任务提案的综合竞标分与透明拆解
 * score = ucbWeight * (expectedGain / riskCost) * severityMult * stalenessBoost * antiRepeatFactor * consensusBoost
 */
export function scoreProposal(proposal, policy = {}, context = {}) {
  const perspective = PERSPECTIVES[proposal?.perspective] ? proposal.perspective : 'balance';
  const ucbMap = context.ucbMap || computePerspectiveUcb(policy);
  const ucbEntry = ucbMap[perspective];
  const ucbWeight = ucbEntry ? ucbEntry.ucbScore : 1.0;

  const severity = SEVERITY_MULTIPLIERS[proposal?.severity] ? proposal.severity : 'medium';
  const severityMult = SEVERITY_MULTIPLIERS[severity];

  const expectedGain = Math.max(
    0.2,
    Number(proposal?.expectedGain ?? proposal?.estimatedGain ?? DEFAULT_GAIN_BY_SEVERITY[severity] ?? 2.5),
  );
  const riskCost = Math.max(
    0.5,
    Number(proposal?.riskCost ?? (proposal?.kind === 'explore' ? 2.2 : 1.5)),
  );
  const valueRatio = round4(expectedGain / riskCost);

  const currentRound = Number.isFinite(Number(context.roundNumber))
    ? Number(context.roundNumber)
    : (Number(policy?.round) || 0) + 1;
  const createdRound = Math.max(0, Number(proposal?.createdRound) || 0);
  const ageRounds = Math.max(0, currentRound - createdRound);
  const stalenessBoost = round4(1 + Math.min(0.45, ageRounds * 0.06));

  const lastPulledRound = ucbEntry?.lastPulledRound;
  const perspectiveRepeatDamping =
    lastPulledRound !== null && lastPulledRound !== undefined && currentRound - Number(lastPulledRound) === 1
      ? 0.88
      : 1.0;
  const attempts = Math.max(0, Number(proposal?.attempts) || 0);
  const retryDamping = Math.pow(0.75, attempts);
  const recentTaskPenalty =
    Array.isArray(context.recentTaskIds) && context.recentTaskIds.includes(proposal?.id) ? 0.65 : 1.0;
  const antiRepeatFactor = round4(perspectiveRepeatDamping * retryDamping * recentTaskPenalty);

  const consensusCount = Math.max(
    1,
    Number(proposal?.consensusCount) || (Array.isArray(proposal?.nominatedBy) ? proposal.nominatedBy.length : 1),
  );
  const consensusBoost = round4(1 + Math.min(0.6, (consensusCount - 1) * 0.2));

  const score = round4(
    ucbWeight * valueRatio * severityMult * stalenessBoost * antiRepeatFactor * consensusBoost,
  );

  return {
    id: proposal?.id || null,
    score,
    scoreBreakdown: {
      ucbWeight: round4(ucbWeight),
      expectedGain: round4(expectedGain),
      riskCost: round4(riskCost),
      valueRatio,
      severityMult,
      stalenessBoost,
      antiRepeatFactor,
      consensusCount,
      consensusBoost,
    },
  };
}

/**
 * 检测两条任务是否存在 filesHint 交集
 */
export function getConflictingFiles(taskA, taskB) {
  const filesA = new Set((taskA?.filesHint || taskA?.suggestedFiles || []).map(normalizeFilePath).filter(Boolean));
  if (filesA.size === 0) return [];
  const filesB = (taskB?.filesHint || taskB?.suggestedFiles || []).map(normalizeFilePath).filter(Boolean);
  const conflicts = [];
  for (const file of filesB) {
    if (filesA.has(file) && !conflicts.includes(file)) {
      conflicts.push(file);
    }
  }
  return conflicts;
}

function findConflictsAgainstSelected(candidate, selectedList) {
  const conflictWith = [];
  const conflictFiles = new Set();
  for (const picked of selectedList) {
    const overlap = getConflictingFiles(candidate, picked);
    if (overlap.length > 0) {
      conflictWith.push(picked.id);
      for (const f of overlap) conflictFiles.add(f);
    }
  }
  return {
    hasConflict: conflictWith.length > 0,
    conflictWith,
    conflictFiles: [...conflictFiles],
  };
}

function extractBacklogItems(backlog) {
  if (Array.isArray(backlog)) return backlog;
  if (backlog && Array.isArray(backlog.items)) return backlog.items;
  return [];
}

/**
 * 选出本轮任务包：
 * - 80/20 探索-利用预算（默认 batchSize=3, exploreRatio=0.25，确保纳入创新 explore 任务）
 * - 依据 filesHint 优先挑选无文件冲突可并发执行的任务组；若不得不选入冲突项，自动标注 sequential: true
 * - 返回是否命中人工验收节点（每 humanCheckpointEvery 轮）
 */
export function selectRoundBatch(backlog, policy = {}, options = {}) {
  const batchSize = Math.max(1, Number(options.batchSize) || 3);
  const exploreRatio = clamp(
    Number.isFinite(Number(options.exploreRatio))
      ? Number(options.exploreRatio)
      : Number.isFinite(Number(policy?.exploreRatio))
        ? Number(policy.exploreRatio)
        : 0.25,
    0,
    1,
  );
  const roundNumber = Number.isFinite(Number(options.roundNumber))
    ? Number(options.roundNumber)
    : (Number(policy?.round) || 0) + 1;
  const humanCheckpointEvery = Math.max(1, Number(policy?.humanCheckpointEvery) || 3);
  const requiresHumanReview = roundNumber > 0 && roundNumber % humanCheckpointEvery === 0;

  const ucbMap = computePerspectiveUcb(policy);
  const items = extractBacklogItems(backlog);
  const allowedStatuses = options.includeInProgress ? new Set(['open', 'retry', 'in_progress']) : new Set(['open', 'retry']);

  const eligible = items
    .filter((item) => item && allowedStatuses.has(item.status || 'open'))
    .map((item) => {
      const scored = scoreProposal(item, policy, {
        ucbMap,
        roundNumber,
        recentTaskIds: options.recentTaskIds,
      });
      return {
        ...cloneJson(item),
        kind: item.kind === 'explore' ? 'explore' : 'exploit',
        filesHint: (item.filesHint || item.suggestedFiles || []).map(normalizeFilePath).filter(Boolean),
        score: scored.score,
        scoreBreakdown: scored.scoreBreakdown,
      };
    })
    .sort((a, b) => b.score - a.score || (a.createdRound || 0) - (b.createdRound || 0) || String(a.id).localeCompare(String(b.id)));

  const explorePool = eligible.filter((t) => t.kind === 'explore');
  const exploitPool = eligible.filter((t) => t.kind !== 'explore');

  let exploreQuota = 0;
  if (exploreRatio > 0 && explorePool.length > 0) {
    if (batchSize === 1) {
      const period = Math.max(1, Math.round(1 / exploreRatio));
      exploreQuota = roundNumber % period === 0 ? 1 : 0;
    } else if (exploitPool.length === 0) {
      exploreQuota = Math.min(batchSize, explorePool.length);
    } else {
      exploreQuota = Math.min(explorePool.length, Math.max(1, Math.round(batchSize * exploreRatio)));
      if (exploreQuota >= batchSize && exploreRatio < 1) {
        exploreQuota = batchSize - 1;
      }
    }
  }
  const exploitQuota = Math.max(0, batchSize - exploreQuota);

  const selected = [];
  const selectedIds = new Set();
  const conflictDeferredMap = new Map();

  function pickFromPool(pool, targetCount, allowSequentialFallback = false) {
    let picked = 0;
    for (const candidate of pool) {
      if (picked >= targetCount || selected.length >= batchSize) break;
      if (selectedIds.has(candidate.id)) continue;

      const conflict = findConflictsAgainstSelected(candidate, selected);
      if (!conflict.hasConflict) {
        selected.push({
          ...candidate,
          sequential: false,
          conflictWith: [],
          conflictFiles: [],
        });
        selectedIds.add(candidate.id);
        picked += 1;
      } else if (!conflictDeferredMap.has(candidate.id)) {
        conflictDeferredMap.set(candidate.id, {
          deferReason: 'file_conflict',
          conflictWith: conflict.conflictWith,
          conflictFiles: conflict.conflictFiles,
        });
      }
    }

    if (allowSequentialFallback && picked < targetCount && selected.length < batchSize) {
      for (const candidate of pool) {
        if (picked >= targetCount || selected.length >= batchSize) break;
        if (selectedIds.has(candidate.id)) continue;

        const conflict = findConflictsAgainstSelected(candidate, selected);
        selected.push({
          ...candidate,
          sequential: conflict.hasConflict,
          conflictWith: conflict.conflictWith,
          conflictFiles: conflict.conflictFiles,
        });
        selectedIds.add(candidate.id);
        conflictDeferredMap.delete(candidate.id);
        picked += 1;
      }
    }
    return picked;
  }

  // 第一阶段：严格无文件冲突挑选（先满足利用配额，再满足探索配额）
  pickFromPool(exploitPool, exploitQuota, false);
  pickFromPool(explorePool, exploreQuota, false);

  // 第二阶段：若某一方因无冲突候选不足仍有空槽，先尝试用另一池的无冲突任务补足；
  // 但若探索配额尚未拿到且存在探索候选，优先保证探索配额（哪怕需串行）
  const currentExploreCount = selected.filter((t) => t.kind === 'explore').length;
  if (currentExploreCount < exploreQuota && selected.length < batchSize) {
    pickFromPool(explorePool, exploreQuota - currentExploreCount, true);
  }
  if (selected.length < batchSize) {
    pickFromPool(eligible, batchSize - selected.length, false);
  }
  if (selected.length < batchSize) {
    pickFromPool(eligible, batchSize - selected.length, true);
  }

  const enrichedSelected = selected.map((task, idx) => ({
    ...task,
    workerSlot: `slot-${idx + 1}-${task.perspective}`,
    executionMode: task.sequential ? 'sequential' : 'parallel',
  }));

  const deferred = eligible
    .filter((item) => !selectedIds.has(item.id))
    .map((item) => {
      const conflictInfo = conflictDeferredMap.get(item.id);
      return {
        ...item,
        deferReason: conflictInfo ? conflictInfo.deferReason : 'lower_priority',
        conflictWith: conflictInfo ? conflictInfo.conflictWith : [],
        conflictFiles: conflictInfo ? conflictInfo.conflictFiles : [],
      };
    });

  const hasExploit = enrichedSelected.some((t) => t.kind !== 'explore');
  const hasExplore = enrichedSelected.some((t) => t.kind === 'explore');
  const mode =
    enrichedSelected.length === 0
      ? 'idle'
      : hasExploit && hasExplore
        ? 'balanced'
        : hasExplore
          ? 'explore'
          : 'exploit';

  return {
    roundNumber,
    mode,
    requiresHumanReview,
    humanCheckpointEvery,
    budget: {
      batchSize,
      exploreRatio,
      exploreQuota,
      exploitQuota,
    },
    selected: enrichedSelected,
    deferred,
    perspectiveSnapshot: ucbMap,
  };
}

function extractIncomingList(incomingProposals) {
  if (Array.isArray(incomingProposals)) return incomingProposals;
  if (!incomingProposals || typeof incomingProposals !== 'object') return [];
  if (Array.isArray(incomingProposals.proposals)) return incomingProposals.proposals;
  if (Array.isArray(incomingProposals.findings)) return incomingProposals.findings;
  if (Array.isArray(incomingProposals.items)) return incomingProposals.items;
  return [];
}

function upgradeSeverity(a, b) {
  const rankA = SEVERITY_RANK[a] || 2;
  const rankB = SEVERITY_RANK[b] || 2;
  return rankB > rankA ? b : a;
}

function generateProposalId(perspective, title, existingIds) {
  const prefix = `evo-${perspective}-`;
  let hash = 0;
  const norm = normalizeProposalTitle(title) || 'task';
  for (let i = 0; i < norm.length; i += 1) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  let candidate = `${prefix}${hash.toString(36).slice(0, 6)}`;
  let suffix = 1;
  while (existingIds.has(candidate)) {
    candidate = `${prefix}${hash.toString(36).slice(0, 5)}${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/**
 * 合并来自评测器 findings 或 4 视角评审团的新提案：
 * - 按 id 或归一化标题去重
 * - 多视角/多来源重复提名自动累加 consensusCount 并合并 filesHint/rationale
 * - 对同一 source + 同一 perspective 的重复导入保持幂等
 */
export function mergeProposals(backlog, incomingProposals, source = 'review-panel') {
  const isRawArray = Array.isArray(backlog);
  const baseBacklog = isRawArray
    ? { version: 1, updatedAt: new Date().toISOString(), items: cloneJson(backlog) }
    : {
        version: backlog?.version || 1,
        updatedAt: new Date().toISOString(),
        ...cloneJson(backlog || {}),
        items: cloneJson(extractBacklogItems(backlog)),
      };

  const incomingList = extractIncomingList(incomingProposals);
  const byId = new Map();
  const byNormTitle = new Map();
  const existingIds = new Set();

  for (const item of baseBacklog.items) {
    if (!item) continue;
    if (item.id) {
      byId.set(item.id, item);
      existingIds.add(item.id);
    }
    const norm = normalizeProposalTitle(item.title);
    if (norm) byNormTitle.set(norm, item);
  }

  const added = [];
  const merged = [];
  const skipped = [];

  for (const raw of incomingList) {
    if (!raw || typeof raw !== 'object' || !String(raw.title || '').trim()) {
      skipped.push({ reason: 'missing_title', raw });
      continue;
    }

    const perspective = PERSPECTIVES[raw.perspective] ? raw.perspective : 'balance';
    const severity = SEVERITY_MULTIPLIERS[raw.severity] ? raw.severity : 'medium';
    const kind = raw.kind === 'explore' ? 'explore' : 'exploit';
    const title = String(raw.title).trim();
    const normTitle = normalizeProposalTitle(title);
    const incomingFiles = (raw.filesHint || raw.suggestedFiles || []).map(normalizeFilePath).filter(Boolean);
    const incomingGain = Number(raw.expectedGain ?? raw.estimatedGain ?? DEFAULT_GAIN_BY_SEVERITY[severity] ?? 2.5);
    const incomingRisk = Number(raw.riskCost ?? (kind === 'explore' ? 2.2 : 1.5));
    const incomingRationale = String(raw.rationale ?? raw.reason ?? raw.description ?? '').trim();
    const effectiveSource = String(raw.source || source || 'review-panel').trim();
    const nominatorKey = `${effectiveSource}:${perspective}`;

    const existing = (raw.id && byId.get(raw.id)) || (normTitle && byNormTitle.get(normTitle)) || null;

    if (existing) {
      if (existing.status === 'done' && !raw.reopen) {
        skipped.push({ id: existing.id, title: existing.title, reason: 'already_done' });
        continue;
      }

      if (!Array.isArray(existing.nominatedBy)) {
        existing.nominatedBy = existing.perspective ? [existing.perspective] : [];
      }
      if (!Array.isArray(existing.sources)) {
        existing.sources = existing.source ? [existing.source] : [];
      }
      if (!Array.isArray(existing.nominationKeys)) {
        existing.nominationKeys = existing.nominatedBy.map((p) => `${existing.sources[0] || 'seed'}:${p}`);
      }

      const isNewPerspective = !existing.nominatedBy.includes(perspective);
      const isNewNominationKey = !existing.nominationKeys.includes(nominatorKey);
      const isNewSource = !existing.sources.includes(effectiveSource);

      if (isNewPerspective) existing.nominatedBy.push(perspective);
      if (isNewSource) existing.sources.push(effectiveSource);
      if (isNewNominationKey) existing.nominationKeys.push(nominatorKey);

      const previousConsensus = Math.max(1, Number(existing.consensusCount) || 1);
      if (isNewPerspective || isNewNominationKey) {
        existing.consensusCount = Math.max(previousConsensus + 1, existing.nominatedBy.length);
      } else {
        existing.consensusCount = previousConsensus;
      }

      existing.severity = upgradeSeverity(existing.severity || 'medium', severity);
      if (Number.isFinite(incomingGain)) {
        existing.expectedGain = round4(Math.max(Number(existing.expectedGain) || 0, incomingGain));
      }

      const mergedFiles = new Set((existing.filesHint || []).map(normalizeFilePath).filter(Boolean));
      for (const f of incomingFiles) mergedFiles.add(f);
      existing.filesHint = [...mergedFiles];

      if (incomingRationale && !(existing.rationale || '').includes(incomingRationale)) {
        existing.rationale = existing.rationale
          ? `${existing.rationale}；[${perspective}] ${incomingRationale}`
          : incomingRationale;
      }

      if (existing.status === 'done' && raw.reopen) {
        existing.status = 'open';
      }

      merged.push({
        id: existing.id,
        title: existing.title,
        consensusCount: existing.consensusCount,
        nominatedBy: [...existing.nominatedBy],
        idempotent: !isNewPerspective && !isNewNominationKey,
      });
      continue;
    }

    const id = raw.id && !existingIds.has(raw.id)
      ? String(raw.id).trim()
      : generateProposalId(perspective, title, existingIds);

    const created = {
      id,
      title,
      perspective,
      kind,
      status: raw.status && ['open', 'retry', 'blocked', 'done', 'in_progress'].includes(raw.status) ? raw.status : 'open',
      severity,
      expectedGain: round4(Math.max(0.2, incomingGain)),
      riskCost: round4(Math.max(0.5, incomingRisk)),
      consensusCount: Math.max(1, Number(raw.consensusCount) || 1),
      nominatedBy: Array.isArray(raw.nominatedBy) && raw.nominatedBy.length > 0 ? [...new Set(raw.nominatedBy)] : [perspective],
      sources: [effectiveSource],
      nominationKeys: [nominatorKey],
      filesHint: [...new Set(incomingFiles)],
      rationale: incomingRationale,
      acceptanceCriteria: Array.isArray(raw.acceptanceCriteria) ? raw.acceptanceCriteria : [],
      createdRound: Math.max(0, Number(raw.createdRound) || 0),
      attempts: Math.max(0, Number(raw.attempts) || 0),
      lastTouchedRound: raw.lastTouchedRound ?? 0,
      source: effectiveSource,
    };

    baseBacklog.items.push(created);
    existingIds.add(id);
    byId.set(id, created);
    if (normTitle) byNormTitle.set(normTitle, created);
    added.push({ id: created.id, title: created.title, perspective: created.perspective, kind: created.kind });
  }

  baseBacklog.updatedAt = new Date().toISOString();

  return {
    backlog: isRawArray ? baseBacklog.items : baseBacklog,
    added,
    merged,
    skipped,
  };
}

/**
 * 轮次结束后自学习更新 policy 权重与反思记忆
 */
export function updatePolicyAfterRound(policy, roundResult = {}) {
  const nextPolicy = cloneJson(policy || createDefaultPolicy());
  if (!nextPolicy.perspectives) {
    nextPolicy.perspectives = createDefaultPolicy().perspectives;
  }
  if (!Array.isArray(nextPolicy.recentReflections)) {
    nextPolicy.recentReflections = [];
  }

  const alpha = clamp(Number.isFinite(Number(nextPolicy.ewmaAlpha)) ? Number(nextPolicy.ewmaAlpha) : 0.35, 0.05, 0.95);
  const verdict = String(roundResult.verdict || 'ACCEPT').toUpperCase() === 'REGRESS' ? 'REGRESS' : 'ACCEPT';
  const isAccept = verdict === 'ACCEPT';
  const isRegress = verdict === 'REGRESS';
  const reworkOccurred = Boolean(roundResult.reworkOccurred);
  const totalDelta = Number.isFinite(Number(roundResult.totalDelta)) ? Number(roundResult.totalDelta) : 0;
  const dimensionDeltas = roundResult.dimensionDeltas || {};
  const roundNumber = Number.isFinite(Number(roundResult.roundNumber))
    ? Number(roundResult.roundNumber)
    : (Number(nextPolicy.round) || 0) + 1;
  const tasks = Array.isArray(roundResult.tasks) ? roundResult.tasks : [];

  const affectedPerspectives = [];

  for (const task of tasks) {
    const pId = PERSPECTIVES[task?.perspective] ? task.perspective : null;
    if (!pId) continue;

    if (!nextPolicy.perspectives[pId]) {
      nextPolicy.perspectives[pId] = getPerspectiveEntry(nextPolicy, pId);
    }
    const p = nextPolicy.perspectives[pId];
    if (!affectedPerspectives.includes(pId)) affectedPerspectives.push(pId);

    const dimKey = PERSPECTIVES[pId].dimensionKey;
    const dimDelta = Number.isFinite(Number(dimensionDeltas[dimKey])) ? Number(dimensionDeltas[dimKey]) : 0;

    let observedReward;
    if (isAccept) {
      const totalComponent = clamp(totalDelta / 6, -0.1, 1.1);
      const dimComponent = clamp(dimDelta / 8, -0.2, 0.35);
      const reworkDeduct = reworkOccurred ? 0.25 : 0;
      observedReward = clamp(0.7 + totalComponent + dimComponent - reworkDeduct, 0.15, 2.0);
    } else {
      const dropSeverity = clamp(Math.abs(Math.min(0, totalDelta)) / 12, 0, 0.15);
      observedReward = clamp(0.12 - dropSeverity, 0.0, 0.15);
    }

    p.pulls = (Number(p.pulls) || 0) + 1;
    const prevEwma = Number.isFinite(Number(p.ewmaReward)) ? Number(p.ewmaReward) : 0.6;
    p.ewmaReward = round4((1 - alpha) * prevEwma + alpha * observedReward);
    p.lastPulledRound = roundNumber;

    const prevBase = Number.isFinite(Number(p.baseWeight)) ? Number(p.baseWeight) : 1.0;

    if (isAccept) {
      p.acceptedCount = (Number(p.acceptedCount) || 0) + 1;
      if (reworkOccurred) {
        p.reworkCount = (Number(p.reworkCount) || 0) + 1;
        p.baseWeight = round4(Math.max(0.55, prevBase * 0.92));
      } else {
        const boost = totalDelta > 0 ? (prevBase < 1.0 ? 0.06 : 0.03) : 0.01;
        p.baseWeight = round4(Math.min(1.35, prevBase + boost));
      }
    } else {
      p.revertedCount = (Number(p.revertedCount) || 0) + 1;
      p.reworkCount = (Number(p.reworkCount) || 0) + 1;
      p.baseWeight = round4(Math.max(0.45, prevBase * 0.85));
    }
  }

  if (isRegress || reworkOccurred) {
    const taskIds = tasks.map((t) => t?.id).filter(Boolean);
    const defaultSummary = isRegress
      ? `第 ${roundNumber} 轮触发门禁回滚（Δ=${totalDelta}），已下调 [${affectedPerspectives.join(', ') || '无'}] 短期权重并提高返工惩罚。`
      : `第 ${roundNumber} 轮虽通过但发生返工（Δ=${totalDelta}），已记录 [${affectedPerspectives.join(', ') || '无'}] 返工惩罚，建议后续缩小单次改动面。`;

    nextPolicy.recentReflections.push({
      roundNumber,
      timestamp: roundResult.timestamp || new Date().toISOString(),
      verdict,
      reworkOccurred,
      totalDelta,
      affectedPerspectives,
      taskIds,
      summary: String(roundResult.lessonSummary || defaultSummary).trim(),
    });
    if (nextPolicy.recentReflections.length > 20) {
      nextPolicy.recentReflections = nextPolicy.recentReflections.slice(-20);
    }
  }

  nextPolicy.round = Math.max(Number(nextPolicy.round) || 0, roundNumber);
  nextPolicy.updatedAt = new Date().toISOString();
  return nextPolicy;
}

/**
 * 按轮次结算结果更新 backlog.json 状态：
 * - ACCEPT -> done
 * - REGRESS -> 失败次数 +1，失败 >= 2 次标 blocked，否则标 retry
 */
export function applyRoundResultToBacklog(backlog, roundResult = {}) {
  const isRawArray = Array.isArray(backlog);
  const nextBacklog = isRawArray
    ? { version: 1, updatedAt: new Date().toISOString(), items: cloneJson(backlog) }
    : { ...cloneJson(backlog || { version: 1 }), items: cloneJson(extractBacklogItems(backlog)) };

  const verdict = String(roundResult.verdict || 'ACCEPT').toUpperCase() === 'REGRESS' ? 'REGRESS' : 'ACCEPT';
  const roundNumber = Number(roundResult.roundNumber) || 0;
  const taskIds = new Set((roundResult.tasks || []).map((t) => (typeof t === 'string' ? t : t?.id)).filter(Boolean));
  const updatedTasks = [];

  for (const item of nextBacklog.items) {
    if (!item || !taskIds.has(item.id)) continue;
    item.attempts = (Number(item.attempts) || 0) + 1;
    item.lastTouchedRound = roundNumber;

    if (verdict === 'ACCEPT') {
      item.status = 'done';
      item.completedRound = roundNumber;
      item.lastOutcome = 'ACCEPT';
    } else {
      item.lastOutcome = 'REGRESS';
      item.status = item.attempts >= 2 ? 'blocked' : 'retry';
      if (roundResult.lessonSummary) {
        item.lastFailureNote = roundResult.lessonSummary;
      }
    }
    updatedTasks.push({ id: item.id, status: item.status, attempts: item.attempts });
  }

  nextBacklog.updatedAt = new Date().toISOString();
  return {
    backlog: isRawArray ? nextBacklog.items : nextBacklog,
    updatedTasks,
  };
}
