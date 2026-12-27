// 四维适应度评测器（玩法平衡 30 + 工程性能 25 + 视觉交互 25 + 内容深度 20 = 100）
// 搭配 compareEvaluations 防刷分硬门禁，用于驱动青禾村自主进化闭环。

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runAllBotSimulations } from './simBots.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

export const DIMENSION_MAX = Object.freeze({
  gameplay_balance: 30,
  engineering_perf: 25,
  visual_ux: 25,
  content_depth: 20
});

export const DEFAULT_GUARDRAILS = Object.freeze({
  maxDimensionDrop: 3.0,
  minTotalDelta: 0,
  requireAllTestsPass: true
});

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Number(n) || 0));
}

function readTextSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function stripJsComments(code) {
  if (!code) return '';
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function getGitShortSha(repoRoot) {
  try {
    const out = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000
    });
    return out.trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}

function listFilesRecursive(dirPath, predicate) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (!predicate || predicate(full, ent.name)) {
        results.push(full);
      }
    }
  }
  return results;
}

// ============================================================================
// 维度 1：gameplay_balance（满分 30）
// ============================================================================

export function evaluateGameplayBalance(botSimResult) {
  const runs = (botSimResult && botSimResult.runs) || [];
  const byStrategy = (botSimResult && botSimResult.byStrategy) || {};
  const findings = [];

  if (runs.length === 0) {
    return {
      score: 0,
      max: DIMENSION_MAX.gameplay_balance,
      breakdown: {},
      metrics: { runCount: 0 },
      findings: [
        {
          id: 'balance_no_sim_runs',
          perspective: 'balance',
          title: '缺少无头 AI 跑局样本',
          reason: '未运行任何模拟对局，无法评估数值平衡与通关曲线。',
          severity: 'high',
          estimatedGain: 10,
          suggestedFiles: ['scripts/evolution/simBots.mjs']
        }
      ]
    };
  }

  const steady = byStrategy.steady || {};
  const expander = byStrategy.expander || {};
  const casual = byStrategy.casual || {};

  // 1) 通关率与通关年份节奏（满分 10）
  const activeWinRate = ((steady.victoryRate || 0) + (expander.victoryRate || 0)) / 2;
  const casualWinRate = casual.victoryRate || 0;
  const winRatePts = round2(activeWinRate * 5.0 + Math.min(1, casualWinRate + 0.35) * 1.5); // 最高 6.5

  const victoryYears = runs.filter((r) => r.victory && r.victoryYear != null).map((r) => r.victoryYear);
  const avgVictoryYear = victoryYears.length
    ? round2(victoryYears.reduce((a, b) => a + b, 0) / victoryYears.length)
    : null;

  // 理想通关年份区间：1968–1977（距此区间越远扣分越多，防止 1–2 年速通或 14 年卡死）
  let pacingPts = 0;
  if (avgVictoryYear != null) {
    if (avgVictoryYear >= 1968 && avgVictoryYear <= 1977) {
      pacingPts = 3.5;
    } else if (avgVictoryYear < 1968) {
      const yearsTooEarly = 1968 - avgVictoryYear;
      pacingPts = round2(Math.max(0.6, 3.5 - yearsTooEarly * 1.0));
      findings.push({
        id: 'balance_victory_too_early',
        perspective: 'balance',
        title: `S1 通关节奏偏快（平均 ${avgVictoryYear} 年即达成全部里程碑）`,
        reason: `当前 3 策略平均在 ${avgVictoryYear} 年即通关，早于理想区间 1968–1977 年（主因：三系杂交水稻等后期良种与公社订单工分推进偏快，压缩了 1965–1978 十四年时代跨度体验）。`,
        severity: 'high',
        estimatedGain: round2(3.5 - pacingPts),
        suggestedFiles: ['src/data/tech.js', 'src/engine/simulation.js', 'src/engine/orders.js']
      });
    } else {
      const yearsTooLate = avgVictoryYear - 1977;
      pacingPts = round2(Math.max(0.8, 3.5 - yearsTooLate * 1.0));
      findings.push({
        id: 'balance_victory_too_late',
        perspective: 'balance',
        title: `S1 通关节奏偏慢（平均 ${avgVictoryYear} 年）`,
        reason: `平均通关年份晚于 1977 年，部分玩家可能难以在 14 年周期内完成跃迁。`,
        severity: 'medium',
        estimatedGain: round2(3.5 - pacingPts),
        suggestedFiles: ['src/data/tech.js', 'src/engine/simulation.js']
      });
    }
  } else {
    pacingPts = 0;
    findings.push({
      id: 'balance_zero_victory',
      perspective: 'balance',
      title: '无头 AI 全策略均未在 14 年内通关',
      reason: '稳健/扩建/轻度策略均未达成 4 项跃迁里程碑，可能存在数值死锁或里程碑门槛过高。',
      severity: 'high',
      estimatedGain: 8,
      suggestedFiles: ['src/engine/simulation.js', 'src/data/tech.js']
    });
  }

  // 2) 生存与经济健康度（满分 6）：返销粮频次不过高 + 无数值死锁/零增长
  const avgRescue = round2(runs.reduce((s, r) => s + r.rescueCount, 0) / runs.length);
  const avgStarveTicks = round2(runs.reduce((s, r) => s + r.starveTicks, 0) / runs.length);
  const rescuePts = avgRescue <= 0.5
    ? 3.0
    : avgRescue <= 2.0
      ? round2(3.0 - (avgRescue - 0.5) * 0.8)
      : round2(Math.max(0, 1.8 - (avgRescue - 2.0) * 0.45));

  if (avgRescue > 0.8 || (expander.avgRescueCount || 0) >= 2) {
    findings.push({
      id: 'balance_rescue_rate',
      perspective: 'balance',
      title: `激进扩建期存在断粮返销粮风险（全策略均 ${avgRescue} 次 / 扩建流 ${expander.avgRescueCount ?? 0} 次）`,
      reason: '扩建前期同时扣粮建工坊/民房易触及断粮底线，建议微调早期口粮缓冲或加工耗粮安全线。',
      severity: avgRescue > 2 ? 'high' : 'low',
      estimatedGain: round2(3.0 - rescuePts),
      suggestedFiles: ['src/engine/simulation.js', 'src/engine/processing.js']
    });
  }

  const growingRuns = runs.filter(
    (r) => r.peakGrain >= 700 && r.finalWorkpoints >= 200 && r.finalReputation >= 60
  ).length;
  const growthRatio = growingRuns / runs.length;
  const growthPts = round2(growthRatio * 2.2 + (avgStarveTicks <= 10 ? 0.8 : Math.max(0, 0.8 - (avgStarveTicks - 10) * 0.02)));

  // 3) 七大核心系统真实激活率（满分 14，每系统 2.0 分）
  const avgGoods = round2(runs.reduce((s, r) => s + r.goodsProduced, 0) / runs.length);
  const expanderGoods = expander.avgGoodsProduced || 0;
  const casualGoods = casual.avgGoodsProduced || 0;
  const procPts = round2(
    (avgGoods > 0 ? 0.8 : 0) +
    clamp(expanderGoods / 300, 0, 1) * 0.8 +
    (casualGoods > 0 ? 0.4 : 0)
  );
  if (procPts < 1.8) {
    findings.push({
      id: 'balance_processing_adoption',
      perspective: 'balance',
      title: '轻度玩家加工链参与度偏低',
      reason: `扩建流加工品总产 ${expanderGoods}，但轻度挂机流仅 ${casualGoods}；建议通过公社高奖订单或新手引导自然牵引磨坊/竹编社投产。`,
      severity: 'medium',
      estimatedGain: round2(2.0 - procPts),
      suggestedFiles: ['src/data/orders.js', 'src/engine/processing.js']
    });
  }

  const avgOrders = round2(runs.reduce((s, r) => s + r.ordersCompleted, 0) / runs.length);
  const orderPts = round2(clamp(avgOrders / 6, 0, 1) * 2.0);
  if (avgOrders > 40 && avgVictoryYear != null && avgVictoryYear <= 1966) {
    findings.push({
      id: 'balance_order_inflation',
      perspective: 'balance',
      title: `公社订单前期刷新与完工频次偏高（单局均 ${avgOrders} 单）`,
      reason: '短时间内连续交付数十单使工分与声望快速封顶（100），削弱了中后期加工品高奖订单的稀缺价值。',
      severity: 'medium',
      estimatedGain: 1.2,
      suggestedFiles: ['src/data/orders.js', 'src/engine/orders.js']
    });
  }

  const avgAuto = round2(runs.reduce((s, r) => s + r.automationUnlocked, 0) / runs.length);
  const autoPts = round2(clamp(avgAuto / 2.2, 0, 1) * 2.0);

  const avgVillageScore = round2(runs.reduce((s, r) => s + r.villageScore, 0) / runs.length);
  const expanderVillageScore = expander.avgVillageScore || 0;
  const villagePts = round2(clamp(avgVillageScore / 65, 0, 1) * 1.1 + clamp(expanderVillageScore / 80, 0, 1) * 0.9);
  if (avgVillageScore < 60) {
    findings.push({
      id: 'player_village_score_spread',
      perspective: 'player',
      title: `稳健/轻度流村容评分偏低（全策略均 ${avgVillageScore} 分，扩建流 ${expanderVillageScore} 分）`,
      reason: '非专攻铺路的普通玩家较难触及高档村容奖励，可在建筑摆放提示中更清晰地引导道路连通与食堂民房邻接。',
      severity: 'low',
      estimatedGain: round2(2.0 - villagePts),
      suggestedFiles: ['src/engine/villageScore.js', 'src/ui/p1Views.js']
    });
  }

  const avgStories = round2(runs.reduce((s, r) => s + r.storiesResolved, 0) / runs.length);
  const storiesPts = round2(clamp(avgStories / 4, 0, 1) * 2.0);

  const avgAlmanac = round2(runs.reduce((s, r) => s + r.almanacCollected, 0) / runs.length);
  const almanacPts = round2(clamp(avgAlmanac / 18, 0, 1) * 2.0);
  if (avgAlmanac < 18) {
    findings.push({
      id: 'player_almanac_coverage',
      perspective: 'player',
      title: `通关前节气农谚平均收集率偏低（${avgAlmanac}/24）`,
      reason: '稳健流过早通关导致未能完整经历四季 24 节气盛事与农谚收集闭环。',
      severity: 'low',
      estimatedGain: round2(2.0 - almanacPts),
      suggestedFiles: ['src/engine/solarFestivals.js', 'src/data/solarAlmanac.js']
    });
  }

  const avgStars = round2(runs.reduce((s, r) => s + r.maxSpecialtyStars, 0) / runs.length);
  const starsPts = round2(clamp((avgStars - 1) / 2.5, 0, 1) * 2.0);

  const systemActivationPts = round2(procPts + orderPts + autoPts + villagePts + storiesPts + almanacPts + starsPts);
  const total = round2(clamp(winRatePts + pacingPts + rescuePts + growthPts + systemActivationPts, 0, DIMENSION_MAX.gameplay_balance));

  return {
    score: total,
    max: DIMENSION_MAX.gameplay_balance,
    breakdown: {
      victoryRate: winRatePts,
      victoryPacing: pacingPts,
      rescueHealth: rescuePts,
      economyGrowth: growthPts,
      systemActivation: systemActivationPts,
      systems: {
        processing: procPts,
        orders: orderPts,
        automation: autoPts,
        villageScore: villagePts,
        stories: storiesPts,
        almanac: almanacPts,
        specialtyStars: starsPts
      }
    },
    metrics: {
      runCount: runs.length,
      avgVictoryYear,
      activeWinRate: round2(activeWinRate),
      casualWinRate: round2(casualWinRate),
      avgRescue,
      avgStarveTicks,
      avgGoodsProduced: avgGoods,
      avgOrdersCompleted: avgOrders,
      avgAutomationUnlocked: avgAuto,
      avgVillageScore,
      avgStoriesResolved: avgStories,
      avgAlmanacCollected: avgAlmanac,
      avgMaxSpecialtyStars: avgStars
    },
    findings
  };
}

// ============================================================================
// 维度 2：engineering_perf（满分 25）
// ============================================================================

function parseNodeTestSummary(output) {
  const passMatch = output.match(/# pass\s+(\d+)/);
  const failMatch = output.match(/# fail\s+(\d+)/);
  const totalMatch = output.match(/# tests\s+(\d+)/);
  return {
    total: totalMatch ? Number(totalMatch[1]) : 0,
    passed: passMatch ? Number(passMatch[1]) : 0,
    failed: failMatch ? Number(failMatch[1]) : 0
  };
}

export function evaluateEngineeringPerf({ repoRoot, runBuild = false, runTests = false }) {
  const findings = [];
  let hardFail = false;
  const hardFailReasons = [];

  // 1) 单测健康度（满分 10）
  const testDir = path.join(repoRoot, 'tests');
  const testFiles = listFilesRecursive(testDir, (_, name) => name.endsWith('.test.js'));
  let testsStatus = 'skipped';
  let testsPassed = 0;
  let testsFailed = 0;
  let testsTotal = 0;
  let testPts = 10;

  if (runTests) {
    try {
      const out = execFileSync('npm', ['test'], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 60000
      });
      const parsed = parseNodeTestSummary(out);
      testsTotal = parsed.total;
      testsPassed = parsed.passed;
      testsFailed = parsed.failed;
      if (testsFailed > 0 || (testsTotal > 0 && testsPassed < testsTotal)) {
        testsStatus = 'failed';
        testPts = 0;
        hardFail = true;
        hardFailReasons.push(`单元测试失败：${testsFailed}/${testsTotal} 未通过`);
      } else {
        testsStatus = 'passed';
        testPts = 10;
      }
    } catch (err) {
      const combined = `${err.stdout || ''}\n${err.stderr || ''}`;
      const parsed = parseNodeTestSummary(combined);
      testsTotal = parsed.total;
      testsPassed = parsed.passed;
      testsFailed = parsed.failed || 1;
      testsStatus = 'failed';
      testPts = 0;
      hardFail = true;
      hardFailReasons.push(`npm test 执行失败（failed=${testsFailed}）`);
      findings.push({
        id: 'perf_unit_tests_failed',
        perspective: 'perf',
        title: '单元测试存在失败用例（硬门禁阻断）',
        reason: `执行 npm test 返回非零退出码（passed=${testsPassed}, failed=${testsFailed}），必须先修复所有失败测试。`,
        severity: 'high',
        estimatedGain: 10,
        suggestedFiles: ['tests/']
      });
    }
  } else {
    testsStatus = 'skipped';
    testPts = testFiles.length >= 5 ? 10 : round2((testFiles.length / 5) * 10);
  }

  // 2) 构建产物与包体积（满分 9）
  let buildStatus = 'existing';
  if (runBuild) {
    try {
      execFileSync('npm', ['run', 'build'], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 60000
      });
      buildStatus = 'built';
    } catch (err) {
      buildStatus = 'failed';
      hardFail = true;
      hardFailReasons.push('vite build 失败');
      findings.push({
        id: 'perf_build_failed',
        perspective: 'perf',
        title: '生产构建 vite build 失败',
        reason: String(err.message || 'vite build 退出异常').slice(0, 200),
        severity: 'high',
        estimatedGain: 9,
        suggestedFiles: ['vite.config.js', 'src/']
      });
    }
  }

  const distAssetsDir = path.join(repoRoot, 'dist', 'assets');
  const distExists = fs.existsSync(distAssetsDir);
  let jsFiles = [];
  let cssFiles = [];
  let maxJsChunkKb = 0;
  let totalJsKb = 0;
  let totalCssKb = 0;
  let totalGzipKb = 0;
  let oversizedChunks = [];
  let bundlePts = 0;

  if (distExists && buildStatus !== 'failed') {
    const assetFiles = listFilesRecursive(distAssetsDir);
    let totalGzipBytes = 0;
    for (const filePath of assetFiles) {
      const buf = fs.readFileSync(filePath);
      const kb = round2(buf.length / 1024);
      const gzBytes = zlib.gzipSync(buf, { level: 6 }).length;
      totalGzipBytes += gzBytes;
      const name = path.basename(filePath);
      if (name.endsWith('.js')) {
        jsFiles.push({ name, kb, gzipKb: round2(gzBytes / 1024) });
        totalJsKb += kb;
        if (kb > maxJsChunkKb) maxJsChunkKb = kb;
        if (kb > 500) oversizedChunks.push({ name, kb });
      } else if (name.endsWith('.css')) {
        cssFiles.push({ name, kb, gzipKb: round2(gzBytes / 1024) });
        totalCssKb += kb;
      }
    }
    totalJsKb = round2(totalJsKb);
    totalCssKb = round2(totalCssKb);
    totalGzipKb = round2(totalGzipBytes / 1024);

    // 单 chunk 体积得分（最高 5.0：<=450KB 满分，<=500KB 4.2，超出 500KB 线性递减）
    const chunkPts = maxJsChunkKb <= 450
      ? 5.0
      : maxJsChunkKb <= 500
        ? 4.2
        : round2(Math.max(1.0, 4.0 - ((maxJsChunkKb - 500) / 300)));

    // 总 gzip 体积得分（最高 2.5：<=260KB 满分）
    const gzipPts = totalGzipKb <= 260
      ? 2.5
      : round2(Math.max(0.6, 2.5 - ((totalGzipKb - 260) / 140)));

    // CSS 体积得分（最高 1.5：<=130KB 满分）
    const cssPts = totalCssKb <= 130
      ? 1.5
      : round2(Math.max(0.5, 1.5 - ((totalCssKb - 130) / 100)));

    bundlePts = round2(chunkPts + gzipPts + cssPts);

    if (oversizedChunks.length > 0) {
      findings.push({
        id: 'perf_oversized_js_chunk',
        perspective: 'perf',
        title: `主 JS 单包体积超 500 KB 阈值（最大 ${maxJsChunkKb} KB，总 gzip ${totalGzipKb} KB）`,
        reason: `检测到 ${oversizedChunks.length} 个超过 500 KB 的 JS chunk（${oversizedChunks.map((c) => `${c.name} ${c.kb}KB`).join(', ')}），建议通过 Vite manualChunks 拆分 three.js 供应商包并动态导入室内场景/立绘/长名录。`,
        severity: 'high',
        estimatedGain: round2(5.0 - chunkPts),
        suggestedFiles: ['vite.config.js', 'src/world3d/InteriorScenes.js', 'src/ui/villagerPortrait.js', 'src/data/villagerRoster.js']
      });
    }
    if (totalCssKb > 150) {
      findings.push({
        id: 'perf_css_size',
        perspective: 'perf',
        title: `样式表产物总计 ${totalCssKb} KB，可精简冗余规则`,
        reason: `dist/assets/*.css 合计 ${totalCssKb} KB（>150 KB），合并重复断点规则可改善移动端首屏样式解析耗时。`,
        severity: 'low',
        estimatedGain: round2(1.5 - cssPts),
        suggestedFiles: ['src/styles/sheets.css', 'src/styles/hud.css']
      });
    }
  } else if (buildStatus !== 'failed') {
    buildStatus = 'missing';
    bundlePts = 2.0;
    findings.push({
      id: 'perf_dist_missing',
      perspective: 'perf',
      title: '未找到 dist/ 生产构建产物',
      reason: 'dist/assets 目录不存在，无法度量真实打包体积与 gzip 大小，请先执行 npm run build。',
      severity: 'medium',
      estimatedGain: 4.0,
      suggestedFiles: ['vite.config.js']
    });
  }

  // 3) 源码模块健康度（满分 6）
  const srcDir = path.join(repoRoot, 'src');
  const srcJsFiles = listFilesRecursive(srcDir, (_, name) => name.endsWith('.js'));
  const requiredDirs = ['data', 'engine', 'world3d', 'ui', 'styles'];
  const presentDirs = requiredDirs.filter((d) => fs.existsSync(path.join(srcDir, d)));
  const largeModules = [];
  let totalSrcLines = 0;

  for (const fp of srcJsFiles) {
    const text = readTextSafe(fp) || '';
    const lines = text.split('\n').length;
    totalSrcLines += lines;
    const kb = round2(Buffer.byteLength(text, 'utf8') / 1024);
    if (lines > 1800 || kb > 85) {
      largeModules.push({ file: path.relative(repoRoot, fp), lines, kb });
    }
  }

  const archPts = round2((presentDirs.length / requiredDirs.length) * 3.0);
  const modularityPts = round2(Math.max(1.0, 3.0 - largeModules.length * 0.45));
  const moduleHealthPts = round2(archPts + modularityPts);

  if (largeModules.length >= 3) {
    findings.push({
      id: 'perf_large_source_modules',
      perspective: 'perf',
      title: `存在 ${largeModules.length} 个超大单文件模块（>85 KB 或 >1800 行）`,
      reason: `大文件列表：${largeModules.map((m) => `${m.file} (${m.kb}KB/${m.lines}行)`).join('、')}；按职责拆分可降低并发协作冲突并提升按需加载空间。`,
      severity: 'low',
      estimatedGain: round2(3.0 - modularityPts),
      suggestedFiles: largeModules.slice(0, 3).map((m) => m.file)
    });
  }

  const total = hardFail
    ? round2(Math.min(12, testPts + bundlePts + moduleHealthPts))
    : round2(clamp(testPts + bundlePts + moduleHealthPts, 0, DIMENSION_MAX.engineering_perf));

  return {
    score: total,
    max: DIMENSION_MAX.engineering_perf,
    hardFail,
    hardFailReasons,
    breakdown: {
      unitTests: testPts,
      bundleSize: bundlePts,
      moduleHealth: moduleHealthPts
    },
    metrics: {
      testsStatus,
      testFileCount: testFiles.length,
      testsTotal,
      testsPassed,
      testsFailed,
      buildStatus,
      distExists,
      jsChunkCount: jsFiles.length,
      maxJsChunkKb,
      totalJsKb,
      totalCssKb,
      totalGzipKb,
      oversizedChunks,
      srcJsCount: srcJsFiles.length,
      totalSrcLines,
      largeModules
    },
    findings
  };
}

// ============================================================================
// 维度 3：visual_ux（满分 25）
// ============================================================================

function extractCssZIndex(cssText, selectorPattern) {
  if (!cssText) return null;
  const re = new RegExp(selectorPattern.source, 'g');
  let found = null;
  let match;
  while ((match = re.exec(cssText)) !== null) {
    const z = match[0].match(/z-index\s*:\s*(\d+)/);
    if (z) found = Number(z[1]);
  }
  return found;
}

export function evaluateVisualUx({ repoRoot }) {
  const findings = [];
  const engine3dPath = path.join(repoRoot, 'src', 'world3d', 'Engine3D.js');
  const villagerModelsPath = path.join(repoRoot, 'src', 'world3d', 'VillagerModels3D.js');
  const villagerAnimPath = path.join(repoRoot, 'src', 'world3d', 'VillagerAnimator.js');
  const tokensCssPath = path.join(repoRoot, 'src', 'styles', 'tokens.css');
  const hudCssPath = path.join(repoRoot, 'src', 'styles', 'hud.css');
  const sheetsCssPath = path.join(repoRoot, 'src', 'styles', 'sheets.css');
  const appJsPath = path.join(repoRoot, 'src', 'ui', 'app.js');

  const engine3dCode = stripJsComments(readTextSafe(engine3dPath));
  const villagerModelsCode = readTextSafe(villagerModelsPath) || '';
  const villagerAnimCode = readTextSafe(villagerAnimPath);
  const tokensCss = readTextSafe(tokensCssPath) || '';
  const hudCss = readTextSafe(hudCssPath) || '';
  const sheetsCss = readTextSafe(sheetsCssPath) || '';
  const appJs = readTextSafe(appJsPath) || '';

  // 1) Engine3D.js 保持 shadowMap.autoUpdate = false（3 分）
  const hasShadowAutoUpdateFalse = /shadowMap\.autoUpdate\s*=\s*false/.test(engine3dCode);
  const shadowPts = hasShadowAutoUpdateFalse ? 3.0 : 0;
  if (!hasShadowAutoUpdateFalse) {
    findings.push({
      id: 'visual_shadow_auto_update',
      perspective: 'visual',
      title: 'Engine3D.js 未锁定 shadowMap.autoUpdate = false',
      reason: '每帧重算阴影贴图会显著拉低移动端 WebGL 帧率，应保持 shadowMap.autoUpdate = false 并仅在建筑/日照变化时按需 needsUpdate。',
      severity: 'high',
      estimatedGain: 3.0,
      suggestedFiles: ['src/world3d/Engine3D.js']
    });
  }

  // 2) 全 world3d 源码禁用 MeshPhysicalMaterial 的 transmission（3 分）
  const world3dFiles = listFilesRecursive(path.join(repoRoot, 'src', 'world3d'), (_, name) => name.endsWith('.js'));
  const transmissionViolations = [];
  for (const fp of world3dFiles) {
    const code = stripJsComments(readTextSafe(fp));
    if (/MeshPhysicalMaterial/.test(code) && /transmission\s*:/.test(code)) {
      transmissionViolations.push(path.relative(repoRoot, fp));
    }
  }
  const noTransmission = transmissionViolations.length === 0;
  const materialPts = noTransmission ? 3.0 : 0;
  if (!noTransmission) {
    findings.push({
      id: 'visual_forbidden_transmission',
      perspective: 'visual',
      title: '检测到高开销 MeshPhysicalMaterial + transmission 材质',
      reason: `文件 ${transmissionViolations.join(', ')} 使用了 transmission 折射通道，在移动端与 headless SwiftShader 上易触发帧率骤降或黑块。`,
      severity: 'high',
      estimatedGain: 3.0,
      suggestedFiles: transmissionViolations
    });
  }

  // 3) VillagerModels3D.js 含 SkinnedMesh + contactShadow + lod（3 分）
  const hasSkinnedMesh = /SkinnedMesh/.test(villagerModelsCode);
  const hasContactShadow = /contactShadow/.test(villagerModelsCode);
  const hasLod = /lodDetail|lod\b/i.test(villagerModelsCode);
  const modelPts = round2((hasSkinnedMesh ? 1 : 0) + (hasContactShadow ? 1 : 0) + (hasLod ? 1 : 0));
  if (modelPts < 3) {
    findings.push({
      id: 'visual_villager_model_features',
      perspective: 'visual',
      title: '社员 3D 骨骼/接地影/LOD 特性不完整',
      reason: `SkinnedMesh=${hasSkinnedMesh}, contactShadow=${hasContactShadow}, lod=${hasLod}。`,
      severity: 'medium',
      estimatedGain: round2(3 - modelPts),
      suggestedFiles: ['src/world3d/VillagerModels3D.js']
    });
  }

  // 4) VillagerAnimator.js 存在且含核心动画导出（3 分）
  const hasAnimatorFile = villagerAnimCode !== null && villagerAnimCode.length > 0;
  const hasAnimatorExports = hasAnimatorFile && /export\s+function\s+/.test(villagerAnimCode);
  const animatorPts = hasAnimatorFile ? (hasAnimatorExports ? 3.0 : 1.5) : 0;
  if (animatorPts < 3) {
    findings.push({
      id: 'visual_villager_animator_missing',
      perspective: 'visual',
      title: '缺少独立 VillagerAnimator.js 骨骼动画控制器',
      reason: '需要独立的动画模块驱动呼吸、挥锄打击曲线、坡面脚部 IK 与 LOD 降频。',
      severity: 'high',
      estimatedGain: round2(3 - animatorPts),
      suggestedFiles: ['src/world3d/VillagerAnimator.js']
    });
  }

  // 5) tokens.css 含 overscroll-behavior: none（2 分）
  const hasOverscrollNone = /overscroll-behavior\s*:\s*none/.test(tokensCss);
  const touchPts = hasOverscrollNone ? 2.0 : 0;
  if (!hasOverscrollNone) {
    findings.push({
      id: 'visual_overscroll_missing',
      perspective: 'visual',
      title: 'tokens.css 缺少 overscroll-behavior: none 防橡皮筋回弹',
      reason: '微信/iOS Safari 拖拽 3D 沙盘时容易触发浏览器页面下拉回弹。',
      severity: 'medium',
      estimatedGain: 2.0,
      suggestedFiles: ['src/styles/tokens.css']
    });
  }

  // 6) 弹窗与 3D 标签层级检查（4 分：基础 z-index 层序 2 分 + 抽屉/弹窗打开时收敛 3D 标签 2 分）
  const zWorldLabels = extractCssZIndex(hudCss, /#world-labels[\s\S]*?\{[^}]*\}/);
  const zHudRoot = extractCssZIndex(hudCss, /\.hud-root\s*\{[^}]*\}/);
  const zDrawer = extractCssZIndex(sheetsCss, /\.hud-drawer\s*\{[^}]*\}/);
  const zModal = extractCssZIndex(sheetsCss, /\.modal-backdrop\s*\{[^}]*\}/)
    ?? extractCssZIndex(sheetsCss, /\.modal-overlay\s*\{[^}]*\}/)
    ?? (sheetsCss.includes('z-index: 100') ? 100 : null);

  const zOrderOk =
    zWorldLabels != null &&
    zHudRoot != null &&
    zDrawer != null &&
    zModal != null &&
    zWorldLabels < zHudRoot &&
    zHudRoot <= zDrawer &&
    zDrawer < zModal;

  const combinedCss = `${hudCss}\n${sheetsCss}`;
  const hasDrawerLabelSuppression =
    /(drawer-open|modal-open|sheet-open|has-drawer|labels-dim|labels-hidden|data-drawer)[^\n{]*#world-labels|#world-labels[^\n{]*(\.drawer-open|\.modal-open|\.sheet-open|\.obscured|\.labels-hidden|\[data-drawer|\[data-obscured)/i.test(combinedCss) ||
    /(drawer-open|modal-open|sheet-open|labels-hidden|labels-dim|obscured)/.test(appJs);

  const layeringPts = round2((zOrderOk ? 2.0 : 0.5) + (hasDrawerLabelSuppression ? 2.0 : 0));
  if (!zOrderOk) {
    findings.push({
      id: 'visual_zindex_order',
      perspective: 'visual',
      title: 'HUD 弹窗与 3D 标签层叠顺序异常',
      reason: `当前 z-index：world-labels=${zWorldLabels}, hud-root=${zHudRoot}, hud-drawer=${zDrawer}, modal=${zModal}。`,
      severity: 'high',
      estimatedGain: 1.5,
      suggestedFiles: ['src/styles/hud.css', 'src/styles/sheets.css']
    });
  }
  if (!hasDrawerLabelSuppression) {
    findings.push({
      id: 'visual_drawer_label_occlusion',
      perspective: 'visual',
      title: '抽屉或弹窗打开时未收敛底层 3D 悬浮标签',
      reason: '未检测到抽屉/弹窗展开状态对 #world-labels 的隐藏或淡化规则，高层建筑的 3D 悬浮标签易从抽屉上缘探出干扰阅读。',
      severity: 'medium',
      estimatedGain: 2.0,
      suggestedFiles: ['src/styles/hud.css', 'src/ui/app.js']
    });
  }

  const staticPts = round2(shadowPts + materialPts + modelPts + animatorPts + touchPts + layeringPts);

  // 7) 实拍视觉审计融合（evolution/visual-audit.json，满分 7 分）
  const auditPath = path.join(repoRoot, 'evolution', 'visual-audit.json');
  let liveAuditAvailable = false;
  let liveAuditScore = null;
  let liveAuditPts = 3.5; // 无实拍审计时的保守基线分
  let liveAuditMeta = null;

  const auditRaw = readTextSafe(auditPath);
  if (auditRaw) {
    try {
      const parsed = JSON.parse(auditRaw);
      const rawScore = Number(parsed.score ?? parsed.overallScore ?? parsed.visualScore);
      if (Number.isFinite(rawScore)) {
        liveAuditAvailable = true;
        // 兼容 0–10 或 0–100 分制
        liveAuditScore = rawScore <= 10 ? round2(rawScore * 10) : round2(clamp(rawScore, 0, 100));
        liveAuditPts = round2((liveAuditScore / 100) * 7.0);
        liveAuditMeta = {
          timestamp: parsed.timestamp || null,
          score100: liveAuditScore,
          issueCount: Array.isArray(parsed.issues) ? parsed.issues.length : 0
        };
        if (Array.isArray(parsed.issues)) {
          for (const iss of parsed.issues.slice(0, 3)) {
            if (!iss || typeof iss !== 'object') continue;
            findings.push({
              id: iss.id || `visual_audit_${findings.length + 1}`,
              perspective: 'visual',
              title: iss.title || '实拍视觉审计发现瑕疵',
              reason: iss.reason || iss.detail || '来自 evolution/visual-audit.json 的实拍问题记录。',
              severity: iss.severity === 'high' || iss.severity === 'low' ? iss.severity : 'medium',
              estimatedGain: Number(iss.estimatedGain) || 1.2,
              suggestedFiles: Array.isArray(iss.suggestedFiles) ? iss.suggestedFiles : ['src/world3d/', 'src/styles/']
            });
          }
        }
      }
    } catch {
      liveAuditAvailable = false;
    }
  }

  if (!liveAuditAvailable) {
    findings.push({
      id: 'visual_live_audit_missing',
      perspective: 'visual',
      title: '尚未执行真实浏览器实拍视觉审计（缺少 evolution/visual-audit.json）',
      reason: '当前视觉交互分仅基于静态代码健检，建议运行一次无头浏览器实拍截图与多角度视觉审查并写入 evolution/visual-audit.json。',
      severity: 'medium',
      estimatedGain: 2.5,
      suggestedFiles: ['evolution/visual-audit.json', 'src/world3d/Engine3D.js', 'src/world3d/TerrainAndFoliage.js']
    });
  }

  const total = round2(clamp(staticPts + liveAuditPts, 0, DIMENSION_MAX.visual_ux));

  return {
    score: total,
    max: DIMENSION_MAX.visual_ux,
    liveAuditAvailable,
    breakdown: {
      shadowMapGuard: shadowPts,
      noTransmissionMaterial: materialPts,
      villagerModels3d: modelPts,
      villagerAnimator: animatorPts,
      mobileOverscroll: touchPts,
      modalLabelLayering: layeringPts,
      liveVisualAudit: liveAuditPts
    },
    metrics: {
      hasShadowAutoUpdateFalse,
      noTransmission,
      transmissionViolations,
      hasSkinnedMesh,
      hasContactShadow,
      hasLod,
      hasAnimatorFile,
      hasOverscrollNone,
      zIndexes: { worldLabels: zWorldLabels, hudRoot: zHudRoot, drawer: zDrawer, modal: zModal },
      zOrderOk,
      hasDrawerLabelSuppression,
      liveAuditAvailable,
      liveAudit: liveAuditMeta
    },
    findings
  };
}

// ============================================================================
// 维度 4：content_depth（满分 20）
// ============================================================================

async function safeImportData(repoRoot, relPath) {
  const full = path.join(repoRoot, relPath);
  if (!fs.existsSync(full)) return null;
  try {
    return await import(pathToFileURL(full).href);
  } catch {
    return null;
  }
}

export async function evaluateContentDepth({ repoRoot }) {
  const findings = [];
  const [
    buildingMod,
    cropsMod,
    ordersMod,
    specialtiesMod,
    rosterMod,
    storiesMod,
    almanacMod,
    techMod,
    legacyMod,
    eventsMod
  ] = await Promise.all([
    safeImportData(repoRoot, 'src/data/buildingCatalog.js'),
    safeImportData(repoRoot, 'src/data/crops.js'),
    safeImportData(repoRoot, 'src/data/orders.js'),
    safeImportData(repoRoot, 'src/data/specialties.js'),
    safeImportData(repoRoot, 'src/data/villagerRoster.js'),
    safeImportData(repoRoot, 'src/data/villagerStories.js'),
    safeImportData(repoRoot, 'src/data/solarAlmanac.js'),
    safeImportData(repoRoot, 'src/data/tech.js'),
    safeImportData(repoRoot, 'src/data/legacy.js'),
    safeImportData(repoRoot, 'src/data/events.js')
  ]);

  const counts = {
    buildingsTotal: buildingMod && buildingMod.BUILDING_CATALOG ? Object.keys(buildingMod.BUILDING_CATALOG).length : 0,
    buildableBlueprints: buildingMod && Array.isArray(buildingMod.BUILDABLE_IDS) ? buildingMod.BUILDABLE_IDS.length : 0,
    crops: cropsMod && cropsMod.CROPS ? Object.keys(cropsMod.CROPS).length : 0,
    orderTemplates: ordersMod && Array.isArray(ordersMod.ORDER_TEMPLATES) ? ordersMod.ORDER_TEMPLATES.length : 0,
    specialties: specialtiesMod && Array.isArray(specialtiesMod.SPECIALTY_IDS) ? specialtiesMod.SPECIALTY_IDS.length : 0,
    villagerRoster: rosterMod && Array.isArray(rosterMod.VILLAGER_ROSTER) ? rosterMod.VILLAGER_ROSTER.length : 0,
    storyTemplates: storiesMod && Array.isArray(storiesMod.VILLAGER_STORY_TEMPLATES) ? storiesMod.VILLAGER_STORY_TEMPLATES.length : 0,
    almanacCards: almanacMod && Array.isArray(almanacMod.SOLAR_ALMANAC_CARDS) ? almanacMod.SOLAR_ALMANAC_CARDS.length : 0,
    festivals: almanacMod && Array.isArray(almanacMod.SOLAR_FESTIVALS) ? almanacMod.SOLAR_FESTIVALS.length : 0,
    techs: techMod && Array.isArray(techMod.STAGE1_TECHS) ? techMod.STAGE1_TECHS.length : 0,
    legacyPerks: legacyMod && Array.isArray(legacyMod.LEGACY_PERKS) ? legacyMod.LEGACY_PERKS.length : 0,
    events: eventsMod && eventsMod.STAGE1_EVENTS ? Object.keys(eventsMod.STAGE1_EVENTS).length : 0
  };

  // 各内容维度的配分与进阶目标（总计 20 分，为 S2 时代扩张保留合理上升空间）
  const breakdown = {
    buildings: round2(clamp(counts.buildableBlueprints / 20, 0, 1) * 2.5),
    crops: round2(clamp(counts.crops / 8, 0, 1) * 2.0),
    orders: round2(clamp(counts.orderTemplates / 20, 0, 1) * 2.0),
    specialties: round2(clamp(counts.specialties / 10, 0, 1) * 2.0),
    villagerRoster: round2(clamp(counts.villagerRoster / 100, 0, 1) * 2.0),
    stories: round2(clamp(counts.storyTemplates / 24, 0, 1) * 2.5),
    almanacAndFestivals: round2(
      clamp(counts.almanacCards / 24, 0, 1) * 1.5 + clamp(counts.festivals / 8, 0, 1) * 1.0
    ),
    techs: round2(clamp(counts.techs / 9, 0, 1) * 2.0),
    legacyPerks: round2(clamp(counts.legacyPerks / 8, 0, 1) * 1.5),
    events: round2(clamp(counts.events / 10, 0, 1) * 1.0)
  };

  // 检查加工品是否已深度进入公社订单模板
  const processedOrderCount = ordersMod && Array.isArray(ordersMod.ORDER_TEMPLATES)
    ? ordersMod.ORDER_TEMPLATES.filter((t) =>
        t && t.req && (String(t.req.kind || '').includes('good') || ['flour', 'oil', 'baskets'].includes(t.req.goodId))
      ).length
    : 0;
  counts.processedOrderTemplates = processedOrderCount;

  if (processedOrderCount === 0) {
    findings.push({
      id: 'balance_processed_goods_orders',
      perspective: 'balance',
      title: '公社订单模板尚未纳入加工成品（面粉/菜籽油/竹箩筐）',
      reason: `当前 ${counts.orderTemplates} 条订单模板中涉及加工成品的数量为 0，将精面粉/菜籽油/竹箩筐接入高奖任务单可强化加工链与声望系统的闭环。`,
      severity: 'medium',
      estimatedGain: 1.5,
      suggestedFiles: ['src/data/orders.js', 'src/engine/orders.js']
    });
  }

  if (counts.crops < 7 || counts.techs < 8) {
    findings.push({
      id: 'player_content_expansion_s2',
      perspective: 'player',
      title: `作物（${counts.crops} 种）与科技树（${counts.techs} 项）具备向 S2 时代延展空间`,
      reason: '当前内容已覆盖 1965–1978 完整闭环，可预研 1979–1992 联产承包新经济作物、新科技与新突发事件。',
      severity: 'low',
      estimatedGain: round2((2.0 - breakdown.crops) + (2.0 - breakdown.techs)),
      suggestedFiles: ['src/data/crops.js', 'src/data/tech.js', 'src/data/events.js']
    });
  }

  const total = round2(
    clamp(
      Object.values(breakdown).reduce((a, b) => a + b, 0),
      0,
      DIMENSION_MAX.content_depth
    )
  );

  return {
    score: total,
    max: DIMENSION_MAX.content_depth,
    breakdown,
    metrics: counts,
    findings
  };
}

// ============================================================================
// 主评测入口 + 防刷分硬门禁对比器
// ============================================================================

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

/**
 * 对整个仓库执行四维适应度评测（无头 AI 跑局 + 工程性能 + 视觉交互 + 内容深度）。
 */
export async function evaluateGame({
  repoRoot = DEFAULT_REPO_ROOT,
  runBuild = false,
  runTests = false,
  seeds = [101, 202]
} = {}) {
  const resolvedRoot = path.resolve(repoRoot);
  const timestamp = new Date().toISOString();
  const gitCommit = getGitShortSha(resolvedRoot);

  const botSim = runAllBotSimulations({ seeds });
  const gameplay = evaluateGameplayBalance(botSim);
  const engineering = evaluateEngineeringPerf({ repoRoot: resolvedRoot, runBuild, runTests });
  const visual = evaluateVisualUx({ repoRoot: resolvedRoot });
  const content = await evaluateContentDepth({ repoRoot: resolvedRoot });

  const totalScore = round2(
    clamp(gameplay.score + engineering.score + visual.score + content.score, 0, 100)
  );

  const findings = [
    ...gameplay.findings,
    ...engineering.findings,
    ...visual.findings,
    ...content.findings
  ].sort((a, b) => {
    const sa = SEVERITY_ORDER[a.severity] ?? 9;
    const sb = SEVERITY_ORDER[b.severity] ?? 9;
    if (sa !== sb) return sa - sb;
    return (b.estimatedGain || 0) - (a.estimatedGain || 0);
  });

  const stripFindings = (dim) => {
    const { findings: _f, ...rest } = dim;
    return rest;
  };

  return {
    timestamp,
    gitCommit,
    totalScore,
    hardFail: Boolean(engineering.hardFail),
    hardFailReasons: engineering.hardFailReasons || [],
    dimensions: {
      gameplay_balance: stripFindings(gameplay),
      engineering_perf: stripFindings(engineering),
      visual_ux: stripFindings(visual),
      content_depth: stripFindings(content)
    },
    botSummary: {
      seeds: [...seeds],
      totalElapsedMs: botSim.totalElapsedMs,
      byStrategy: botSim.byStrategy,
      runs: botSim.runs
    },
    findings
  };
}

/**
 * 对比两份评测结果并执行防刷分硬门禁：
 * - after.hardFail 为 true -> REGRESS
 * - 任意维度跌幅 > maxDimensionDrop（默认 3.0）-> REGRESS
 * - totalDelta < minTotalDelta（默认 0）-> REGRESS
 * 否则 -> ACCEPT
 */
export function compareEvaluations(before, after, guardrails = {}) {
  if (!before || !after) {
    throw new Error('compareEvaluations requires both before and after evaluation objects');
  }

  const rules = {
    maxDimensionDrop: Number.isFinite(guardrails.maxDimensionDrop)
      ? guardrails.maxDimensionDrop
      : DEFAULT_GUARDRAILS.maxDimensionDrop,
    minTotalDelta: Number.isFinite(guardrails.minTotalDelta)
      ? guardrails.minTotalDelta
      : DEFAULT_GUARDRAILS.minTotalDelta,
    requireAllTestsPass: guardrails.requireAllTestsPass !== undefined
      ? Boolean(guardrails.requireAllTestsPass)
      : DEFAULT_GUARDRAILS.requireAllTestsPass
  };

  const beforeTotal = Number(before.totalScore) || 0;
  const afterTotal = Number(after.totalScore) || 0;
  const totalDelta = round2(afterTotal - beforeTotal);

  const dimensionKeys = Object.keys(DIMENSION_MAX);
  const dimensionDeltas = {};
  const reasons = [];

  const afterHardFail = Boolean(
    after.hardFail ||
    (rules.requireAllTestsPass && after.dimensions?.engineering_perf?.hardFail)
  );
  if (afterHardFail) {
    const detail = Array.isArray(after.hardFailReasons) && after.hardFailReasons.length
      ? after.hardFailReasons.join('; ')
      : '测试或构建未通过（hardFail）';
    reasons.push(`硬门禁拦截：${detail}`);
  }

  for (const key of dimensionKeys) {
    const bScore = Number(before.dimensions?.[key]?.score) || 0;
    const aScore = Number(after.dimensions?.[key]?.score) || 0;
    const delta = round2(aScore - bScore);
    dimensionDeltas[key] = { before: bScore, after: aScore, delta };
    if (delta < -rules.maxDimensionDrop) {
      reasons.push(`分项回退超限：${key} 变动 ${delta}（超过允许最大跌幅 -${rules.maxDimensionDrop}）`);
    }
  }

  if (totalDelta < rules.minTotalDelta) {
    reasons.push(`总分未达门槛：totalDelta=${totalDelta} < minTotalDelta=${rules.minTotalDelta}`);
  }

  return {
    verdict: reasons.length === 0 ? 'ACCEPT' : 'REGRESS',
    beforeTotal: round2(beforeTotal),
    afterTotal: round2(afterTotal),
    totalDelta,
    dimensionDeltas,
    guardrails: rules,
    reasons
  };
}
