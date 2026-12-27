import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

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
} from '../scripts/evolution/banditPolicy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PLANNER_CLI = path.join(REPO_ROOT, 'scripts/evolution/plannerCli.mjs');

describe('banditPolicy: 4 视角 UCB1 探索与利用计算', () => {
  it('未尝试过的视角应天然获得更高的探索加权，且返工惩罚压低高频返工视角并保底 0.25', () => {
    const policy = createDefaultPolicy({ ucbC: 0.85 });
    policy.perspectives.balance.pulls = 6;
    policy.perspectives.balance.ewmaReward = 0.6;
    policy.perspectives.visual.pulls = 5;
    policy.perspectives.visual.ewmaReward = 0.2;
    policy.perspectives.visual.reworkCount = 8; // 极高返工，触发 0.25 保底
    policy.perspectives.visual.baseWeight = 0.5;
    policy.perspectives.perf.pulls = 0; // 从未尝试
    policy.perspectives.perf.ewmaReward = 0.6;

    const ucb = computePerspectiveUcb(policy);
    assert.equal(Object.keys(ucb).length, 4);
    assert.ok(
      ucb.perf.explorationBonus > ucb.balance.explorationBonus,
      '未尝试视角的探索加权应大于已多次尝试视角',
    );
    assert.ok(
      ucb.perf.ucbScore > ucb.balance.ucbScore,
      '同等 EWMA 下未尝试视角 UCB 总分应更高',
    );
    assert.equal(ucb.visual.ucbScore, 0.25, '严重惩罚时 UCB 分应保底 0.25 避免永久饿死');
    assert.ok(ucb.visual.rank === 4, '严重返工视角应排名垫底');
  });

  it('scoreProposal 应返回清晰的 scoreBreakdown 并正确反映共识、陈旧度与防重复因子', () => {
    const policy = createDefaultPolicy({ round: 4 });
    policy.perspectives.perf.lastPulledRound = 4; // 上一轮刚抽过 perf

    const freshTask = {
      id: 't-fresh',
      title: '测试新任务',
      perspective: 'perf',
      kind: 'exploit',
      severity: 'high',
      expectedGain: 4.0,
      riskCost: 2.0,
      consensusCount: 1,
      createdRound: 4,
      attempts: 0,
    };
    const consensusStaleTask = {
      ...freshTask,
      id: 't-stale-consensus',
      perspective: 'balance',
      consensusCount: 3,
      createdRound: 0,
    };

    const s1 = scoreProposal(freshTask, policy, { roundNumber: 5 });
    const s2 = scoreProposal(consensusStaleTask, policy, { roundNumber: 5 });

    assert.ok(s1.score > 0);
    assert.equal(s1.scoreBreakdown.valueRatio, 2);
    assert.equal(s1.scoreBreakdown.severityMult, 1.3);
    assert.ok(s1.scoreBreakdown.antiRepeatFactor < 1, '上一轮刚拉取过的视角应有 antiRepeat 衰减');
    assert.ok(s2.scoreBreakdown.stalenessBoost > s1.scoreBreakdown.stalenessBoost, '更久未做的任务应有 staleness 加权');
    assert.ok(s2.scoreBreakdown.consensusBoost > 1, '多视角共识提案应获得 consensusBoost');
    assert.ok(s2.score > s1.score);
  });
});

describe('banditPolicy: 多视角提案去重与共识叠加 (mergeProposals)', () => {
  it('按 id 或归一化标题去重，跨视角重复提名自动叠加 consensusCount 并合并 filesHint', () => {
    const initialBacklog = {
      version: 1,
      items: [
        {
          id: 'evo-visual-01',
          title: '修复抽屉打开时底层 3D 悬浮标签探出弹窗上缘',
          perspective: 'visual',
          kind: 'exploit',
          status: 'open',
          severity: 'medium',
          expectedGain: 3.0,
          riskCost: 1.2,
          consensusCount: 1,
          nominatedBy: ['visual'],
          sources: ['seed'],
          nominationKeys: ['seed:visual'],
          filesHint: ['src/styles/hud.css'],
          rationale: '初始视觉发现',
          createdRound: 0,
          attempts: 0,
        },
      ],
    };

    const incoming = [
      {
        // 不同标点与空格，归一化标题应命中 evo-visual-01
        title: '修复抽屉打开时 底层3D悬浮标签探出弹窗上缘！',
        perspective: 'player',
        severity: 'high',
        estimatedGain: 4.5,
        suggestedFiles: ['src/styles/sheets.css', 'src/styles/hud.css'],
        reason: '玩家视角同样认为遮挡严重影响可读性',
      },
      {
        id: 'finding-perf-chunk',
        title: '主包体积超过 500KB 警戒线',
        perspective: 'perf',
        severity: 'high',
        estimatedGain: 5.0,
        suggestedFiles: ['vite.config.js'],
        reason: 'dist 主包 1.32MB',
      },
    ];

    const merged1 = mergeProposals(initialBacklog, incoming, 'review-panel');
    assert.equal(merged1.added.length, 1);
    assert.equal(merged1.merged.length, 1);
    assert.equal(merged1.backlog.items.length, 2);

    const visualTask = merged1.backlog.items.find((i) => i.id === 'evo-visual-01');
    assert.equal(visualTask.consensusCount, 2, '跨视角提名应使 consensusCount 累加到 2');
    assert.deepEqual(visualTask.nominatedBy.sort(), ['player', 'visual']);
    assert.equal(visualTask.severity, 'high', '更高严重度应覆盖旧值');
    assert.equal(visualTask.expectedGain, 4.5);
    assert.ok(visualTask.filesHint.includes('src/styles/sheets.css'));

    // 同一 source + perspective 重复合并应保持幂等，不无限膨胀 consensusCount
    const merged2 = mergeProposals(merged1.backlog, incoming, 'review-panel');
    const visualTaskAfter = merged2.backlog.items.find((i) => i.id === 'evo-visual-01');
    assert.equal(visualTaskAfter.consensusCount, 2, '相同来源与视角重复导入应幂等');
  });
});

describe('banditPolicy: 80/20 探索利用选包、文件冲突规避与人类验收节点', () => {
  it('默认 batchSize=3, exploreRatio=0.25 应纳入至少 1 条 explore 任务，并避开文件冲突优先并发', () => {
    const policy = createDefaultPolicy({ round: 0, exploreRatio: 0.25 });
    const backlog = {
      version: 1,
      items: [
        {
          id: 'exp-1',
          title: '高分利用任务 A',
          perspective: 'perf',
          kind: 'exploit',
          status: 'open',
          severity: 'high',
          expectedGain: 5.0,
          riskCost: 1.0,
          filesHint: ['src/ui/app.js'],
        },
        {
          id: 'exp-2-conflict',
          title: '次高分利用任务 B（与 A 冲突）',
          perspective: 'visual',
          kind: 'exploit',
          status: 'open',
          severity: 'high',
          expectedGain: 4.8,
          riskCost: 1.0,
          filesHint: ['src/ui/app.js', 'src/styles/hud.css'],
        },
        {
          id: 'exp-3-clean',
          title: '无冲突利用任务 C',
          perspective: 'balance',
          kind: 'exploit',
          status: 'open',
          severity: 'high',
          expectedGain: 4.2,
          riskCost: 1.0,
          filesHint: ['src/engine/orders.js'],
        },
        {
          id: 'explore-1-clean',
          title: '无冲突探索任务 D',
          perspective: 'player',
          kind: 'explore',
          status: 'open',
          severity: 'medium',
          expectedGain: 3.5,
          riskCost: 1.8,
          filesHint: ['src/world3d/VillagerModels3D.js'],
        },
      ],
    };

    const plan = selectRoundBatch(backlog, policy, { batchSize: 3, exploreRatio: 0.25 });
    assert.equal(plan.selected.length, 3);
    assert.equal(plan.mode, 'balanced');
    assert.equal(plan.requiresHumanReview, false);

    const selectedIds = plan.selected.map((t) => t.id);
    assert.ok(selectedIds.includes('exp-1'));
    assert.ok(selectedIds.includes('exp-3-clean'), '应跳过冲突项 exp-2-conflict 而选中无冲突项 exp-3-clean');
    assert.ok(selectedIds.includes('explore-1-clean'), '应按探索配额纳入 1 条 explore 任务');
    assert.ok(plan.selected.every((t) => t.sequential === false), '所选 3 条任务无文件冲突，均可并发');

    const deferredConflict = plan.deferred.find((d) => d.id === 'exp-2-conflict');
    assert.equal(deferredConflict.deferReason, 'file_conflict');
    assert.deepEqual(deferredConflict.conflictWith, ['exp-1']);
  });

  it('当剩余候选均存在文件冲突时，应补位并显式标注 sequential: true', () => {
    const policy = createDefaultPolicy({ round: 0 });
    const backlog = {
      items: [
        {
          id: 'c1',
          title: '冲突任务 1',
          perspective: 'visual',
          kind: 'exploit',
          status: 'open',
          severity: 'high',
          expectedGain: 5.0,
          riskCost: 1.0,
          filesHint: ['src/ui/app.js'],
        },
        {
          id: 'c2',
          title: '冲突任务 2',
          perspective: 'player',
          kind: 'explore',
          status: 'open',
          severity: 'medium',
          expectedGain: 4.0,
          riskCost: 1.5,
          filesHint: ['src/ui/app.js'],
        },
      ],
    };

    const plan = selectRoundBatch(backlog, policy, { batchSize: 2, exploreRatio: 0.25 });
    assert.equal(plan.selected.length, 2);
    assert.equal(plan.selected[0].sequential, false);
    assert.equal(plan.selected[1].sequential, true);
    assert.deepEqual(plan.selected[1].conflictFiles, ['src/ui/app.js']);
  });

  it('每 3 轮触发一次人工验收节点 (requiresHumanReview)', () => {
    const backlog = {
      items: [
        { id: 'x1', title: '任务 1', perspective: 'balance', kind: 'exploit', status: 'open', filesHint: ['a.js'] },
      ],
    };

    for (const [prevRound, expectedReview] of [
      [0, false], // Round 1
      [1, false], // Round 2
      [2, true],  // Round 3 -> checkpoint!
      [3, false], // Round 4
      [4, false], // Round 5
      [5, true],  // Round 6 -> checkpoint!
    ]) {
      const policy = createDefaultPolicy({ round: prevRound, humanCheckpointEvery: 3 });
      const plan = selectRoundBatch(backlog, policy, { batchSize: 1 });
      assert.equal(plan.roundNumber, prevRound + 1);
      assert.equal(
        plan.requiresHumanReview,
        expectedReview,
        `Round ${prevRound + 1} requiresHumanReview 应为 ${expectedReview}`,
      );
    }
  });
});

describe('banditPolicy: 轮次结算反馈 (ACCEPT 加权与 REGRESS 惩罚)', () => {
  it('ACCEPT 应提升对应视角 EWMA 与 baseWeight 并标记任务为 done', () => {
    const policy = createDefaultPolicy({ round: 0, ewmaAlpha: 0.35 });
    const backlog = {
      version: 1,
      items: [
        { id: 't1', title: '拆包', perspective: 'perf', kind: 'exploit', status: 'open', attempts: 0 },
      ],
    };

    const roundResult = {
      roundNumber: 1,
      verdict: 'ACCEPT',
      totalDelta: 4.2,
      dimensionDeltas: { engineering_perf: 3.5 },
      reworkOccurred: false,
      tasks: [{ id: 't1', perspective: 'perf' }],
    };

    const nextPolicy = updatePolicyAfterRound(policy, roundResult);
    assert.equal(nextPolicy.round, 1);
    assert.equal(nextPolicy.perspectives.perf.pulls, 1);
    assert.equal(nextPolicy.perspectives.perf.acceptedCount, 1);
    assert.equal(nextPolicy.perspectives.perf.revertedCount, 0);
    assert.ok(nextPolicy.perspectives.perf.ewmaReward > policy.perspectives.perf.ewmaReward);
    assert.ok(nextPolicy.perspectives.perf.baseWeight > policy.perspectives.perf.baseWeight);
    assert.equal(nextPolicy.recentReflections.length, 0);

    const { backlog: nextBacklog } = applyRoundResultToBacklog(backlog, roundResult);
    assert.equal(nextBacklog.items[0].status, 'done');
    assert.equal(nextBacklog.items[0].attempts, 1);
  });

  it('REGRESS 应压低视角权重、累计返工/回滚次数、生成反思并把任务标记 retry -> blocked', () => {
    const policy = createDefaultPolicy({ round: 1, ewmaAlpha: 0.35 });
    const backlog = {
      version: 1,
      items: [
        { id: 't2', title: '高风险渲染改动', perspective: 'visual', kind: 'explore', status: 'open', attempts: 0 },
      ],
    };

    const failRound1 = {
      roundNumber: 2,
      verdict: 'REGRESS',
      totalDelta: -4.5,
      dimensionDeltas: { visual_ux: -4.5 },
      reworkOccurred: true,
      tasks: [{ id: 't2', perspective: 'visual' }],
      lessonSummary: '误引入高开销透射材质导致性能与视觉双下跌',
    };

    const p2 = updatePolicyAfterRound(policy, failRound1);
    assert.equal(p2.round, 2);
    assert.equal(p2.perspectives.visual.revertedCount, 1);
    assert.equal(p2.perspectives.visual.reworkCount, 1);
    assert.ok(p2.perspectives.visual.ewmaReward < policy.perspectives.visual.ewmaReward);
    assert.ok(p2.perspectives.visual.baseWeight < policy.perspectives.visual.baseWeight);
    assert.equal(p2.recentReflections.length, 1);
    assert.match(p2.recentReflections[0].summary, /透射材质/);

    const b1 = applyRoundResultToBacklog(backlog, failRound1);
    assert.equal(b1.backlog.items[0].status, 'retry', '首次回滚应进入 retry 状态');
    assert.equal(b1.backlog.items[0].attempts, 1);

    const b2 = applyRoundResultToBacklog(b1.backlog, { ...failRound1, roundNumber: 3 });
    assert.equal(b2.backlog.items[0].status, 'blocked', '连续失败 2 次应转为 blocked 防止死循环');
    assert.equal(b2.backlog.items[0].attempts, 2);
  });
});

describe('仓库持久化文件结构校验与 CLI 端到端链路', () => {
  it('evolution/policy.json、evolution/backlog.json 与 evolution/lessons.md 符合规格', () => {
    const policy = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'evolution/policy.json'), 'utf8'));
    const backlog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'evolution/backlog.json'), 'utf8'));
    const lessons = fs.readFileSync(path.join(REPO_ROOT, 'evolution/lessons.md'), 'utf8');

    assert.equal(policy.version, 1);
    assert.equal(policy.humanCheckpointEvery, 3);
    assert.equal(policy.exploreRatio, 0.25);
    assert.equal(policy.ucbC, 0.85);
    assert.equal(policy.guardrails.maxDimensionDrop, 3.0);
    assert.equal(policy.guardrails.requireAllTestsPass, true);
    for (const id of PERSPECTIVE_IDS) {
      assert.ok(policy.perspectives[id], `policy.perspectives 缺少视角 ${id}`);
      assert.ok(PERSPECTIVES[id]);
    }

    assert.ok(backlog.items.length >= 14, '任务池应至少包含 14 条任务');
    const seenIds = new Set();
    const seenPerspectives = new Set();
    const seenKinds = new Set();
    for (const item of backlog.items) {
      assert.ok(item.id && !seenIds.has(item.id), `重复或缺失 id: ${item.id}`);
      seenIds.add(item.id);
      assert.ok(PERSPECTIVES[item.perspective], `非法视角: ${item.perspective}`);
      seenPerspectives.add(item.perspective);
      assert.ok(['exploit', 'explore'].includes(item.kind), `非法 kind: ${item.kind}`);
      seenKinds.add(item.kind);
      assert.ok(Array.isArray(item.filesHint) && item.filesHint.length > 0, `任务 ${item.id} 缺少 filesHint`);
      assert.ok(item.expectedGain > 0 && item.riskCost > 0);
    }
    assert.equal(seenPerspectives.size, 4, '种子任务池应覆盖全部 4 个视角');
    assert.equal(seenKinds.size, 2, '种子任务池应同时覆盖 exploit 与 explore');

    assert.match(lessons, /transmission/);
    assert.match(lessons, /shadowMap\.autoUpdate\s*=\s*false/);
    assert.match(lessons, /sharedVillager/);
    assert.match(lessons, /settleOffline/);
    assert.match(lessons, /goto/);
  });

  it('plannerCli.mjs 支持 status -> bid -> plan -> commit-round 完整闭环（隔离临时目录）', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-evo-planner-'));
    try {
      const evoDir = path.join(tmpRoot, 'evolution');
      fs.mkdirSync(evoDir, { recursive: true });
      fs.copyFileSync(path.join(REPO_ROOT, 'evolution/policy.json'), path.join(evoDir, 'policy.json'));
      const tmpBacklog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'evolution/backlog.json'), 'utf8'));
      const openExploit = tmpBacklog.items.filter((i) => i.status === 'open' && i.kind === 'exploit').length;
      const openExplore = tmpBacklog.items.filter((i) => i.status === 'open' && i.kind === 'explore').length;
      let needExploit = Math.max(0, 2 - openExploit);
      let needExplore = Math.max(0, 1 - openExplore);
      if (needExploit > 0 || needExplore > 0) {
        for (const item of tmpBacklog.items) {
          if (item.status !== 'open' && item.kind === 'exploit' && needExploit > 0) {
            item.status = 'open';
            needExploit -= 1;
          } else if (item.status !== 'open' && item.kind === 'explore' && needExplore > 0) {
            item.status = 'open';
            needExplore -= 1;
          }
        }
      }
      fs.writeFileSync(path.join(evoDir, 'backlog.json'), JSON.stringify(tmpBacklog, null, 2));
      fs.copyFileSync(path.join(REPO_ROOT, 'evolution/lessons.md'), path.join(evoDir, 'lessons.md'));
      const baseRound = JSON.parse(fs.readFileSync(path.join(evoDir, 'policy.json'), 'utf8')).round || 0;
      const expectedNextRound = baseRound + 1;

      // 准备一份模拟 latest-eval.json
      const evalPath = path.join(evoDir, 'latest-eval.json');
      fs.writeFileSync(
        evalPath,
        JSON.stringify(
          {
            timestamp: '2026-12-27T01:10:00.000Z',
            gitCommit: '77a4556',
            totalScore: 76.5,
            dimensions: {
              gameplay_balance: { score: 22.5, max: 30 },
              engineering_perf: { score: 18.0, max: 25 },
              visual_ux: { score: 19.5, max: 25 },
              content_depth: { score: 16.5, max: 20 },
            },
            findings: [
              {
                id: 'eval-finding-01',
                perspective: 'balance',
                title: '挂机策略后期工分溢出需校准',
                reason: 'casual 策略 1974 年工分过剩',
                severity: 'medium',
                estimatedGain: 3.2,
                suggestedFiles: ['src/engine/offline.js'],
              },
            ],
          },
          null,
          2,
        ),
      );

      // 1. status
      const statusOut = execFileSync(process.execPath, [PLANNER_CLI, 'status', '--root', tmpRoot], {
        encoding: 'utf8',
      });
      assert.match(statusOut, /76\.50 \/ 100/);
      assert.match(statusOut, /UCB1/);

      // 2. bid --from-eval
      const bidOut = execFileSync(
        process.execPath,
        [PLANNER_CLI, 'bid', '--from-eval', '--root', tmpRoot, '--json'],
        { encoding: 'utf8' },
      );
      const bidJson = JSON.parse(bidOut);
      assert.equal(bidJson.addedCount, 1);

      // 3. plan --batch 3 --json
      const planOut = execFileSync(
        process.execPath,
        [PLANNER_CLI, 'plan', '--batch', '3', '--root', tmpRoot, '--json'],
        { encoding: 'utf8' },
      );
      const planJson = JSON.parse(planOut);
      assert.equal(planJson.roundNumber, expectedNextRound);
      assert.equal(planJson.selected.length, 3);
      assert.ok(planJson.selected.some((t) => t.kind === 'explore'));

      // 4. commit-round ACCEPT
      const commitOut = execFileSync(
        process.execPath,
        [
          PLANNER_CLI,
          'commit-round',
          '--verdict',
          'ACCEPT',
          '--delta',
          '3.4',
          '--notes',
          '首轮拆包与平衡调优通过',
          '--lesson',
          '拆包后需验证内景异步加载提示态',
          '--root',
          tmpRoot,
          '--json',
        ],
        { encoding: 'utf8' },
      );
      const commitJson = JSON.parse(commitOut);
      assert.equal(commitJson.roundNumber, expectedNextRound);
      assert.equal(commitJson.verdict, 'ACCEPT');
      assert.equal(commitJson.lessonAppended, true);
      assert.equal(commitJson.updatedTasks.length, 3);
      assert.ok(commitJson.updatedTasks.every((t) => t.status === 'done'));

      const roundsLog = fs.readFileSync(path.join(evoDir, 'rounds-log.jsonl'), 'utf8').trim().split('\n');
      assert.equal(roundsLog.length, 1);
      const lessonsAfter = fs.readFileSync(path.join(evoDir, 'lessons.md'), 'utf8');
      assert.match(lessonsAfter, /拆包后需验证内景异步加载提示态/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
