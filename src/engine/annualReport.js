// 年度丰收志纪念战报引擎：纯只读、确定性汇总年度经营战绩、综合评级与微信可转发纯文本战报
import { getSolarTerm } from '../data/solarTerms.js';
import { SOLAR_ALMANAC_CARDS } from '../data/solarAlmanac.js';
import { VILLAGER_STORY_TEMPLATES } from '../data/villagerStories.js';
import { STAGE1_TECHS } from '../data/tech.js';
import { evaluateVillageScore } from './villageScore.js';
import { getContractSummary } from './contractPlots.js';
import { getVillagerSpecialty } from './specialties.js';

export const ANNUAL_GRADE_THRESHOLDS = Object.freeze({ S: 85, A: 65, B: 40, C: 0 });

const GRADE_META = Object.freeze({
  S: Object.freeze({ grade: 'S', title: '江淮红旗丰收样板村', headline: '仓廪满溢、红旗飘扬，青禾村堪称江淮新村典范！', closing: '麦浪千重传捷报，青禾新村再谱丰年歌！' }),
  A: Object.freeze({ grade: 'A', title: '五谷丰登模范大队', headline: '粮丰仓实、乡风整洁，全队齐心交出亮眼答卷！', closing: '风调雨顺人勤早，来年更上一层楼！' }),
  B: Object.freeze({ grade: 'B', title: '稳产增收实干小队', headline: '田畴渐兴、根基日稳，汗水浇灌出扎实收成！', closing: '春播一粒粟，秋收万颗子，脚踏实地奔丰年！' }),
  C: Object.freeze({ grade: 'C', title: '开荒拓土创业新队', headline: '万事开头难，稳住口粮精耕细作必迎大丰收！', closing: '好日子是干出来的，扛起锄头来年争红旗！' })
});

const safeNonNegInt = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fb; };
const safeClampInt = (v, lo, hi, fb = lo) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.floor(n))) : fb; };
const safeStr = (v, fb = '') => (typeof v === 'string' && v.trim() ? v.trim() : fb);

function collectUniqueIds(...lists) {
  const out = new Set();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) if (typeof item === 'string' && item.trim()) out.add(item.trim());
  }
  return out;
}

function pickStarVillager(villagers) {
  if (!Array.isArray(villagers) || villagers.length === 0) return null;
  let best = null;
  for (let i = 0; i < villagers.length; i++) {
    const v = villagers[i];
    if (!v || typeof v !== 'object') continue;
    const spec = getVillagerSpecialty(v);
    const stars = safeClampInt(spec?.stars ?? v.specialty?.stars, 1, 5, 1);
    const workpoints = safeNonNegInt(v.workpoints, 0);
    const effNum = Number(v.efficiency);
    const efficiency = Number.isFinite(effNum) && effNum > 0 ? effNum : 1;
    const cand = {
      id: safeStr(v.id, `v${i + 1}`),
      name: safeStr(v.name, '无名社员'),
      role: safeStr(v.role, '社员'),
      specialtyName: safeStr(spec?.name, '实干社员'),
      stars,
      workpoints,
      efficiency
    };
    if (
      !best ||
      cand.stars > best.stars ||
      (cand.stars === best.stars && cand.workpoints > best.workpoints) ||
      (cand.stars === best.stars && cand.workpoints === best.workpoints && cand.efficiency > best.efficiency)
    ) {
      best = cand;
    }
  }
  if (!best) return null;
  return { id: best.id, name: best.name, role: best.role, specialtyName: best.specialtyName, stars: best.stars, workpoints: best.workpoints };
}

function resolveGrade(score) {
  if (score >= ANNUAL_GRADE_THRESHOLDS.S) return GRADE_META.S;
  if (score >= ANNUAL_GRADE_THRESHOLDS.A) return GRADE_META.A;
  if (score >= ANNUAL_GRADE_THRESHOLDS.B) return GRADE_META.B;
  return GRADE_META.C;
}

/** 确定性汇总「年度丰收志」全维度战报与综合评级（纯只读，兼容空态与旧存档） */
export function computeAnnualReport(state) {
  const s = state && typeof state === 'object' ? state : {};
  const year = Math.max(1965, safeNonNegInt(s.year, 1965));
  const yearsElapsed = Math.max(1, year - 1965 + 1);
  const rawTerm = Number(s.termIndex);
  const termIndex = Number.isFinite(rawTerm) ? ((Math.floor(rawTerm) % 24) + 24) % 24 : 0;
  const termName = safeStr(getSolarTerm(termIndex)?.name, '立春');
  const generation = Math.max(1, safeNonNegInt(s.legacy?.generation, 1));

  const contractSummary = getContractSummary(s);
  const isEra2 = Boolean(s.victoryAchieved) || year >= 1979 || contractSummary.unlocked;
  const eraId = isEra2 ? 'era2' : 'era1';
  const eraLabel = isEra2 ? '联产承包新时代 (1978–1992)' : '公社大生产时期 (1965–1978)';

  const currentGrain = safeNonNegInt(s.grain, 0);
  const totalGrainHarvested = Math.max(
    safeNonNegInt(s.legacy?.runStats?.totalGrainHarvested, 0),
    safeNonNegInt(s.seasonGrainHarvested, 0)
  );
  const redFlags = safeNonNegInt(s.redFlags, 0);
  const ordersCompleted = Math.max(
    safeNonNegInt(s.orderBoard?.completedCount, 0),
    safeNonNegInt(s.legacy?.runStats?.ordersCompleted, 0)
  );
  const techCount = collectUniqueIds(s.techs).size;
  const techTotal = STAGE1_TECHS.length;

  const villagers = Array.isArray(s.villagers) ? s.villagers.filter((v) => v && typeof v === 'object') : [];
  const vEval = evaluateVillageScore(Array.isArray(s.villagers) && villagers.length === s.villagers.length ? s : { ...s, villagers });
  const villageScore = Math.max(safeClampInt(vEval?.score, 0, 100, 0), safeClampInt(s.villageReview?.bestScore, 0, 100, 0));
  const villageTierLabel = safeStr(vEval?.tierLabel, '待整治');

  const market = s.market && typeof s.market === 'object' ? s.market : null;
  const marketTrades = safeNonNegInt(market?.totalTrades, 0);
  const marketWorkpointsEarned = safeNonNegInt(market?.totalWorkpointsEarned, 0);
  const marketSoldUnits = market && market.soldLifetime && typeof market.soldLifetime === 'object'
    ? Object.values(market.soldLifetime).reduce((sum, q) => sum + safeNonNegInt(q, 0), 0)
    : 0;

  const contractPlotsCount = safeNonNegInt(contractSummary.contractedCount, 0);
  const contractSurplusGrain = safeNonNegInt(contractSummary.totalSurplusGrain, 0);
  const contractBonusWp = safeNonNegInt(contractSummary.totalBonusWp, 0);
  const starVillager = pickStarVillager(villagers);

  const proverbsTotal = SOLAR_ALMANAC_CARDS.length;
  const storiesTotal = VILLAGER_STORY_TEMPLATES.length;
  const proverbsUnlocked = Math.min(proverbsTotal, collectUniqueIds(s.almanac?.collectedIds, s.legacy?.archive?.almanacIds).size);
  const storiesUnlocked = Math.min(storiesTotal, collectUniqueIds(s.stories?.unlockedIds, s.legacy?.archive?.storyIds).size);

  // 五维度百分制确定性评分（满分 100）
  const grainPts = Math.min(16, Math.round((totalGrainHarvested / 3200) * 16)) + Math.min(9, Math.round((currentGrain / 1200) * 9));
  const honorPts = Math.min(15, redFlags * 5) + Math.min(10, ordersCompleted * 2);
  const villagePts = Math.min(20, Math.round((villageScore / 100) * 20));
  const reformPts = Math.min(6, Math.round((Math.min(marketTrades, 8) / 8) * 6))
    + Math.min(6, Math.round((Math.min(contractSurplusGrain, 200) / 200) * 6))
    + Math.min(3, Math.round((Math.min(techCount, techTotal) / Math.max(1, techTotal)) * 3));
  const starPts = starVillager ? Math.min(7, Math.round((starVillager.stars - 1) * 1.5 + Math.min(1, starVillager.workpoints / 100))) : 0;
  const codexPts = Math.min(8, Math.round(((proverbsUnlocked + storiesUnlocked) / Math.max(1, proverbsTotal + storiesTotal)) * 8));
  const peopleCodexPts = starPts + codexPts;

  const totalScore = safeClampInt(grainPts + honorPts + villagePts + reformPts + peopleCodexPts, 0, 100, 0);
  const meta = resolveGrade(totalScore);

  return {
    year, yearsElapsed, termIndex, termName, generation, eraId, eraLabel,
    totalGrainHarvested, currentGrain, redFlags, ordersCompleted, techCount, techTotal,
    villageScore, villageTierLabel,
    marketTrades, marketWorkpointsEarned, marketSoldUnits,
    contractUnlocked: Boolean(contractSummary.unlocked),
    contractPlotsCount, contractSurplusGrain, contractBonusWp,
    population: villagers.length, starVillager,
    proverbsUnlocked, proverbsTotal, storiesUnlocked, storiesTotal,
    scoreBreakdown: { grain: grainPts, honor: honorPts, village: villagePts, reform: reformPts, peopleCodex: peopleCodexPts },
    totalScore, grade: meta.grade, gradeTitle: meta.title, headline: meta.headline, closing: meta.closing
  };
}

/** 格式化适合微信直接转发的纯文本年度战报 */
export function formatShareableReportText(report) {
  const r = report && typeof report === 'object' && typeof report.grade === 'string'
    ? report
    : computeAnnualReport(report);
  const year = Math.max(1965, safeNonNegInt(r.year, 1965));
  const yearsElapsed = Math.max(1, safeNonNegInt(r.yearsElapsed, 1));
  const totalScore = safeClampInt(r.totalScore, 0, 100, 0);
  const meta = GRADE_META[r.grade] || resolveGrade(totalScore);
  const sv = r.starVillager && typeof r.starVillager === 'object' ? r.starVillager : null;
  const starLine = sv
    ? `${safeStr(sv.name, '社员')}（${safeClampInt(sv.stars, 1, 5, 1)}★${safeStr(sv.specialtyName, '骨干')} · ${safeNonNegInt(sv.workpoints, 0)} 工分）`
    : '待评定（全队齐心共创丰年）';

  return [
    `【青禾村年度丰收志 · ${year}年（${safeStr(r.termName, '立春')}）】`,
    `★ 年度评级：${meta.grade}级 · ${safeStr(r.gradeTitle, meta.title)}（${totalScore}/100分）`,
    `时代印记：${safeStr(r.eraLabel, '公社大生产时期 (1965–1978)')} · 第 ${yearsElapsed} 载`,
    '━━━━━━━━━━━━━━',
    `🌾 累计收粮：${safeNonNegInt(r.totalGrainHarvested, 0)} 斤（当前余粮 ${safeNonNegInt(r.currentGrain, 0)} 斤）`,
    `🚩 集体荣誉：红旗 ${safeNonNegInt(r.redFlags, 0)} 面 · 公社订单 ${safeNonNegInt(r.ordersCompleted, 0)} 单 · 村容 ${safeClampInt(r.villageScore, 0, 100, 0)} 分`,
    `🧺 集市与包干：集市成交 ${safeNonNegInt(r.marketTrades, 0)} 笔（+${safeNonNegInt(r.marketWorkpointsEarned, 0)}分） · 承包超产留成 ${safeNonNegInt(r.contractSurplusGrain, 0)} 斤`,
    `📖 村志图鉴：农谚 ${safeNonNegInt(r.proverbsUnlocked, 0)}/${safeNonNegInt(r.proverbsTotal, 24)} · 人物志 ${safeNonNegInt(r.storiesUnlocked, 0)}/${safeNonNegInt(r.storiesTotal, 24)}`,
    `🏅 高光社员：${starLine}`,
    '━━━━━━━━━━━━━━',
    `「${safeStr(r.closing, meta.closing)}」`,
    '—— 来自《青禾村编年史》'
  ].join('\n');
}
