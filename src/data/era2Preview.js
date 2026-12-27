// 第二时代（S2 · 1979–1992 联产承包与自由市集）玩法原型与跨时代数据结构预研
// 纯数据 + 纯函数计算层（零引擎循环依赖，严格归属 game-data 分包）

import { CROPS } from './crops.js';
import { STAGE1_TECHS } from './tech.js';
import { getSolarTerm } from './solarTerms.js';

export const ERA2_META = Object.freeze({
  id: 'era2_household_contract',
  code: 'S2',
  title: '联产承包与自由市集',
  shortTitle: '联产承包 · 自由市集',
  years: '1979–1992',
  startYear: 1979,
  endYear: 1992,
  tagline: '交够国家的，留足集体的，剩下都是自己的',
  protagonist: Object.freeze({
    name: '陈建国',
    relation: '老队长陈大柱之子',
    role: '首批大包干农户 → 村里首位万元户'
  }),
  keyNpc: Object.freeze([
    { name: '赵满仓', role: '镇粮站验收员 · 集市行情掌柜' },
    { name: '林秀兰', role: '农技站长 · 地膜与大棚推广人' }
  ]),
  currencies: Object.freeze(['cash', 'coupons', 'grain']),
  milestoneTargetCash: 10000
});

/** S2 四大核心玩法支柱 */
export const ERA2_PILLARS = Object.freeze([
  {
    id: 'household_contract',
    title: '家庭联产承包责任制',
    shortTag: '大包干分田',
    icon: 'red-handprint',
    summary: '熟田按土质核定公粮与集体提留包干基数；超产部分 100% 归农户自由支配，足额交公粮即发平价化肥/地膜票。'
  },
  {
    id: 'free_market',
    title: '镇上自由市集与双轨行情',
    shortTag: '逢集议价',
    icon: 'abacus',
    summary: '供销社计划价保底兜收，每逢单数节气开启镇上大集；按节气供需波动择时抛售油料、鲜菜与副业成品。'
  },
  {
    id: 'cash_crops_sideline',
    title: '经济作物与庭院副业',
    shortTag: '油菜·红薯·大棚',
    icon: 'season-spring',
    summary: '衔接江淮油菜与抗旱红薯，进阶紧凑型玉米、寿光式冬暖大棚反季蔬菜及庭院猪鸡沼气池，冬闲照样生钱。'
  },
  {
    id: 'wan_yuan_hu',
    title: '万元户跃迁与信用社兜底',
    shortTag: '资金·农机·信用',
    icon: 'milestone',
    summary: '现金流成为第一生命线，购置农用三轮车与小型脱粒机；遇灾或断流可申请农村信用社 12% 低息周转贷兜底翻盘。'
  }
]);

/** 家庭承包地规则原型（按地块等级划分定额，对应「交够国家的、留足集体的、剩下都是自己的」） */
export const ERA2_CONTRACT_RULES = Object.freeze({
  stateQuotaRatio: 0.28,
  collectiveRetentionRatio: 0.12,
  householdKeepRatio: 0.60,
  overQuotaKeepRatio: 1.0,
  couponGrantPer100Grain: 1.5,
  plotTiers: Object.freeze([
    {
      id: 'paddy_prime',
      label: '上等苇滩水田',
      soilTypes: ['paddy'],
      baseQuotaGrain: 150,
      collectiveRetentionGrain: 60,
      recommendedCrops: ['hybrid_rice', 'rapeseed']
    },
    {
      id: 'loam_standard',
      label: '中等黑壤熟田',
      soilTypes: ['loam', 'alluvial'],
      baseQuotaGrain: 110,
      collectiveRetentionGrain: 45,
      recommendedCrops: ['dwarf_wheat', 'rapeseed', 'hybrid_corn']
    },
    {
      id: 'terrace_upland',
      label: '丘陵梯田旱地',
      soilTypes: ['terrace', 'upland'],
      baseQuotaGrain: 85,
      collectiveRetentionGrain: 35,
      recommendedCrops: ['sweet_potato', 'hybrid_corn', 'soybean']
    }
  ]),
  defaultPenalty: Object.freeze({
    reputationLoss: 20,
    marketSuspendTerms: 2,
    nextYearCouponMultiplier: 0.5,
    creditReliefApr: 0.12,
    creditReliefBaseYuan: 400
  })
});

/** S1→S2 过渡及 S2 新增经济作物蓝图 */
export const ERA2_CASH_CROPS = Object.freeze([
  {
    id: 'rapeseed',
    name: '江淮油菜',
    stage: 'S1→S2 过渡（已实装）',
    status: 'playable_bridge',
    requiresTech: 'rapeseed_oil_breed',
    basePriceYuanPerJin: 0.42,
    peakSeasonTerms: [6, 7, 18, 19, 20],
    peakMultiplier: 1.38,
    valleySeasonTerms: [8, 9],
    valleyMultiplier: 0.86,
    processingLink: '土法榨油坊 → 浓香菜籽油（集市溢价 1.9x）',
    highlight: '越冬耐寒、耗地轻，立夏抢收腾茬种稻，油料创收两不误'
  },
  {
    id: 'sweet_potato',
    name: '抗旱红薯',
    stage: 'S1→S2 过渡（已实装）',
    status: 'playable_bridge',
    requiresTech: null,
    basePriceYuanPerJin: 0.24,
    peakSeasonTerms: [21, 22, 23, 0, 1],
    peakMultiplier: 1.45,
    valleySeasonTerms: [14, 15, 16],
    valleyMultiplier: 0.82,
    processingLink: '冬闲粉坊 → 红薯粉条/粉丝（附加值 2.1x）',
    highlight: '丘陵旱地救荒保底良作，5 节气快熟省水，冬闲加工粉丝热销'
  },
  {
    id: 'hybrid_corn',
    name: '紧凑型杂交玉米',
    stage: 'S2 初期（1982）',
    status: 's2_planned',
    requiresTech: 'compact_hybrid_corn',
    basePriceYuanPerJin: 0.31,
    peakSeasonTerms: [2, 3, 4, 5],
    peakMultiplier: 1.32,
    valleySeasonTerms: [13, 14, 15],
    valleyMultiplier: 0.84,
    processingLink: '庭院养猪/鸡舍精饲料 → 生猪禽蛋（现金周转快）',
    highlight: '耐旱高产 460 斤/块，既可抵交公粮又撑起庭院养殖饲料链'
  },
  {
    id: 'greenhouse_veg',
    name: '冬暖大棚反季鲜菜',
    stage: 'S2 后期（1989）',
    status: 's2_planned',
    requiresTech: 'winter_solar_greenhouse',
    basePriceYuanPerJin: 0.88,
    peakSeasonTerms: [18, 19, 20, 21, 22, 23, 0, 1],
    peakMultiplier: 2.45,
    valleySeasonTerms: [8, 9, 10, 11],
    valleyMultiplier: 0.78,
    processingLink: '冬暖日光大棚直供镇级大集（春节旺季溢价破 2.4x）',
    highlight: 'S2 印钞机：打破北方江淮冬季无鲜菜历史，冲刺「万元户」核心引擎'
  }
]);

/** 跨时代科技蓝图（S1→S2 过渡 2 项 + S2 四大主干 5 项） */
export const ERA2_TECH_BLUEPRINTS = Object.freeze([
  {
    id: 'rapeseed_oil_breed',
    name: '江淮双低油菜选育',
    trunk: '良种革命',
    era: '1976–1979',
    status: 'playable_bridge',
    requiresTech: 'dwarf_wheat',
    summary: '已纳入当前农技树：解锁江淮油菜，衔接 S2 油料与榨油坊高溢价链。'
  },
  {
    id: 'plastic_greenhouse',
    name: '塑料薄膜育秧大棚',
    trunk: '水利与设施',
    era: '1978–1982',
    status: 'playable_bridge',
    requiresTech: 'diesel_well',
    summary: '已纳入当前农技树：奠定农用薄膜保温育秧基础，直通地膜与冬暖大棚。'
  },
  {
    id: 'plastic_mulch_film',
    name: '地膜覆盖「白色革命」',
    trunk: '水利与设施',
    era: '1979–1983',
    status: 's2_planned',
    requiresTech: 'plastic_greenhouse',
    summary: '增温保墒使春播提前 1 节气、单产 +20%；连用 3 年需揭膜清理防残膜扣地力。'
  },
  {
    id: 'compact_hybrid_corn',
    name: '紧凑型杂交玉米与果蔬良种',
    trunk: '良种革命',
    era: '1982–1986',
    status: 's2_planned',
    requiresTech: 'rapeseed_oil_breed',
    summary: '解锁高密植杂交玉米与商品菜种，为庭院养殖与镇上自由市集提供核心货源。'
  },
  {
    id: 'courtyard_biogas_loop',
    name: '庭院种养与户用沼气池',
    trunk: '生态循环',
    era: '1984–1988',
    status: 's2_planned',
    requiresTech: 'granary_expand',
    summary: '猪粪入沼气池产气省柴、沼液回田养地，对冲化肥板结与粮价低谷。'
  },
  {
    id: 'rural_tricycle_thresher',
    name: '农用三轮车与小型脱粒机',
    trunk: '动力与农机',
    era: '1985–1990',
    status: 's2_planned',
    requiresTech: 'tractor',
    summary: '赶集运力翻倍、运输耗时减半，减少双抢脱粒损耗并释放冬闲副业人手。'
  },
  {
    id: 'winter_solar_greenhouse',
    name: '寿光式冬暖日光蔬菜大棚',
    trunk: '水利与设施',
    era: '1989–1992',
    status: 's2_planned',
    requiresTech: 'plastic_mulch_film',
    summary: '严冬封冻期照常产出鲜黄瓜番茄，享 2.0x–2.6x 反季高溢价，冲刺万元户。'
  }
]);

/** 镇上自由市集双轨商品价格目录（单位：元/斤 或 元/只） */
export const ERA2_MARKET_GOODS = Object.freeze([
  {
    id: 'grain_rice',
    name: '稻谷原粮',
    unit: '斤',
    category: '主粮',
    statePlanPrice: 0.16,
    baseMarketPrice: 0.24,
    minMultiplier: 0.78,
    maxMultiplier: 1.48,
    peakTerms: [4, 5, 6, 7], // 青黄不接（清明-小满）
    valleyTerms: [14, 15, 16], // 秋收新稻上市
    volatility: 0.14
  },
  {
    id: 'grain_wheat',
    name: '冬小麦',
    unit: '斤',
    category: '主粮',
    statePlanPrice: 0.17,
    baseMarketPrice: 0.25,
    minMultiplier: 0.80,
    maxMultiplier: 1.42,
    peakTerms: [1, 2, 3, 4], // 春荒粮紧
    valleyTerms: [8, 9, 10], // 芒种夏收上市
    volatility: 0.12
  },
  {
    id: 'rapeseed_oil',
    name: '浓香菜籽油',
    unit: '斤',
    category: '油料加工',
    statePlanPrice: 0.95,
    baseMarketPrice: 1.55,
    minMultiplier: 0.85,
    maxMultiplier: 1.65,
    peakTerms: [21, 22, 23, 0], // 年关炸货置年货旺季
    valleyTerms: [8, 9], // 新油菜籽集中榨油
    volatility: 0.16
  },
  {
    id: 'sweet_potato_vermicelli',
    name: '手工红薯粉丝',
    unit: '斤',
    category: '冬闲副业',
    statePlanPrice: 0.48,
    baseMarketPrice: 0.82,
    minMultiplier: 0.82,
    maxMultiplier: 1.62,
    peakTerms: [20, 21, 22, 23, 0], // 腊月炖菜年货热销
    valleyTerms: [11, 12, 13], // 伏天淡季
    volatility: 0.15
  },
  {
    id: 'hybrid_corn',
    name: '杂交玉米',
    unit: '斤',
    category: '饲粮两用',
    statePlanPrice: 0.14,
    baseMarketPrice: 0.22,
    minMultiplier: 0.80,
    maxMultiplier: 1.45,
    peakTerms: [2, 3, 4, 5],
    valleyTerms: [13, 14, 15],
    volatility: 0.13
  },
  {
    id: 'winter_veg',
    name: '大棚反季鲜菜',
    unit: '斤',
    category: '设施蔬菜',
    statePlanPrice: 0.35,
    baseMarketPrice: 0.72,
    minMultiplier: 0.72,
    maxMultiplier: 2.65,
    peakTerms: [18, 19, 20, 21, 22, 23, 0, 1], // 冬季鲜菜稀缺暴涨
    valleyTerms: [8, 9, 10, 11], // 露地夏菜丰产回落
    volatility: 0.22
  },
  {
    id: 'pork_eggs',
    name: '庭院生猪禽蛋',
    unit: '斤',
    category: '庭院养殖',
    statePlanPrice: 0.85,
    baseMarketPrice: 1.38,
    minMultiplier: 0.84,
    maxMultiplier: 1.70,
    peakTerms: [15, 21, 22, 23, 0], // 中秋与春节
    valleyTerms: [6, 7, 10],
    volatility: 0.17
  }
]);

/** 常见自由市集行情冲击事件 */
export const ERA2_MARKET_SHOCKS = Object.freeze({
  spring_festival_rush: {
    id: 'spring_festival_rush',
    label: '年关大集抢购潮',
    multipliers: { rapeseed_oil: 1.24, sweet_potato_vermicelli: 1.26, winter_veg: 1.32, pork_eggs: 1.28 }
  },
  bumper_glut: {
    id: 'bumper_glut',
    label: '周边丰收卖粮难',
    multipliers: { grain_rice: 0.84, grain_wheat: 0.86, hybrid_corn: 0.85 }
  },
  drought_shortage: {
    id: 'drought_shortage',
    label: '邻县旱情粮油趋紧',
    multipliers: { grain_rice: 1.22, grain_wheat: 1.18, rapeseed_oil: 1.20, sweet_potato_vermicelli: 1.16 }
  },
  township_factory_boom: {
    id: 'township_factory_boom',
    label: '乡镇企业兴起消费旺',
    multipliers: { winter_veg: 1.18, pork_eggs: 1.20, rapeseed_oil: 1.12 }
  }
});

/** S1 → S2 跨时代资产传承继承率表 */
export const ERA2_CARRYOVER_RULES = Object.freeze([
  {
    id: 'farmland_infra',
    label: '熟田与水利基建',
    ratePct: 100,
    ruleText: '全部已垦熟田、水田、梯田与古渠/机井 100% 划转承包地基准'
  },
  {
    id: 'chronicle_legacy',
    label: '村志天赋与双图鉴',
    ratePct: 100,
    ruleText: '村志点、永久天赋、24 节气农谚与社员人物志 100% 延续'
  },
  {
    id: 'bridge_tech',
    label: '农技与过渡良种',
    ratePct: 100,
    ruleText: '已研 S1 与过渡农技（含油菜选育、塑料薄膜大棚）全额转为 S2 科技先机'
  },
  {
    id: 'workshop_craft',
    label: '工坊与社员专精',
    ratePct: 80,
    ruleText: '磨坊/榨油坊/竹编社经验与社员星级按 80% 折算庭院副业起步加成'
  },
  {
    id: 'grain_to_cash',
    label: '集体余粮折启动金',
    ratePct: 35,
    ruleText: '35% 余粮按议价折算 S2 启动现金（保底 120 元），65% 留作家庭底粮'
  },
  {
    id: 'wp_to_coupons',
    label: '历史工分兑农资票',
    ratePct: 12,
    ruleText: '累计工分归档并按 12% 折兑平价化肥票/地膜票，声望高额外获信用社授信'
  }
]);

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Number(n) || 0));
}

/** 确定性哈希噪声，返回 [-1, 1] */
function deterministicWave(seedInt) {
  let x = (seedInt ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return (x / 2147483647.5) - 1;
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * 为单块熟田生成家庭联产承包合同原型
 * @param {object} tile 熟田地块（含 id / soilType / fertility / irrigated）
 * @param {object} [opts] { householdName, year }
 */
export function createHouseholdPlotContract(tile, opts = {}) {
  const soil = (tile && tile.soilType) || 'loam';
  const tier =
    ERA2_CONTRACT_RULES.plotTiers.find((t) => t.soilTypes.includes(soil)) ||
    ERA2_CONTRACT_RULES.plotTiers[1];
  const fert = clamp(tile && tile.fertility != null ? tile.fertility : 70, 20, 100);
  const irrBonus = tile && tile.irrigated ? 1.08 : 1.0;
  const fertFactor = round2(0.85 + (fert / 100) * 0.25);

  const stateQuota = Math.round(tier.baseQuotaGrain * fertFactor * irrBonus);
  const collectiveRetention = Math.round(tier.collectiveRetentionGrain * fertFactor);

  return {
    plotId: (tile && tile.id) || 'plot_1',
    tierId: tier.id,
    tierLabel: tier.label,
    householdName: opts.householdName || ERA2_META.protagonist.name,
    signedYear: Math.max(1979, Math.floor(Number(opts.year) || 1979)),
    stateQuota,
    collectiveRetention,
    totalObligation: stateQuota + collectiveRetention,
    recommendedCrops: [...tier.recommendedCrops]
  };
}

/**
 * 按「交够国家的，留足集体的，剩下都是自己的」结算承包地收获
 */
export function settleContractHarvest(contract, actualYield) {
  const yieldJin = Math.max(0, Math.round(Number(actualYield) || 0));
  const quotaNeed = Math.max(0, Math.round(Number(contract && contract.stateQuota) || 0));
  const collectiveNeed = Math.max(0, Math.round(Number(contract && contract.collectiveRetention) || 0));

  const stateDelivered = Math.min(yieldJin, quotaNeed);
  const afterState = Math.max(0, yieldJin - stateDelivered);
  const collectiveDelivered = Math.min(afterState, collectiveNeed);
  const householdSurplus = Math.max(0, afterState - collectiveDelivered);

  const quotaFulfilled = stateDelivered >= quotaNeed && collectiveDelivered >= collectiveNeed;
  const shortfall = Math.max(0, quotaNeed + collectiveNeed - (stateDelivered + collectiveDelivered));
  const expectedStandardYield = Math.round((quotaNeed + collectiveNeed) / (ERA2_CONTRACT_RULES.stateQuotaRatio + ERA2_CONTRACT_RULES.collectiveRetentionRatio));
  const bonusSurplus = Math.max(0, yieldJin - expectedStandardYield);

  const couponsEarned = quotaFulfilled
    ? Math.max(1, Math.round((stateDelivered / 100) * ERA2_CONTRACT_RULES.couponGrantPer100Grain))
    : 0;

  return {
    actualYield: yieldJin,
    stateDelivered,
    collectiveDelivered,
    householdSurplus,
    bonusSurplus,
    quotaFulfilled,
    shortfall,
    couponsEarned,
    penalty: quotaFulfilled ? null : { ...ERA2_CONTRACT_RULES.defaultPenalty }
  };
}

/**
 * 镇上自由市集价格波动模拟器（完全确定性，支持节气曲线 + 声望溢价 + 宏观事件冲击）
 */
export function simulateFreeMarketPrices({
  year = 1979,
  termIndex = 2,
  reputation = 65,
  eventShock = null,
  seed = 1979
} = {}) {
  const normYear = Math.max(1965, Math.floor(Number(year) || 1979));
  const normTerm = ((Math.floor(Number(termIndex) || 0) % 24) + 24) % 24;
  const term = getSolarTerm(normTerm);
  const rep = clamp(reputation, 0, 100);
  // 高声望（信用佳）农户在自由市集议价能力小幅占优（-2% ~ +6%）
  const repFactor = 1 + ((rep - 55) / 45) * 0.05;
  const shockDef =
    typeof eventShock === 'string'
      ? ERA2_MARKET_SHOCKS[eventShock] || null
      : (eventShock && typeof eventShock === 'object' ? eventShock : null);

  // 每逢单数节气（或年关大寒/立春）为镇级大集日，客流更旺
  const isMarketDay = normTerm % 2 === 1 || normTerm === 23 || normTerm === 0;
  const marketDayFactor = isMarketDay ? 1.05 : 0.98;

  const goods = ERA2_MARKET_GOODS.map((item) => {
    let seasonBias = 1.0;
    if (item.peakTerms.includes(normTerm)) {
      seasonBias = item.id === 'winter_veg' ? 1.95 : 1.24;
    } else if (item.valleyTerms.includes(normTerm)) {
      seasonBias = 0.85;
    }

    const wave = deterministicWave(
      hashStr(`${item.id}:${normYear}:${normTerm}:${seed}`)
    );
    const noiseFactor = 1 + wave * item.volatility;
    const shockMult =
      shockDef && shockDef.multipliers && Number.isFinite(shockDef.multipliers[item.id])
        ? shockDef.multipliers[item.id]
        : 1.0;

    const rawMult = seasonBias * noiseFactor * marketDayFactor * repFactor * shockMult;
    const multiplier = round2(clamp(rawMult, item.minMultiplier, item.maxMultiplier));
    const marketPrice = round2(item.baseMarketPrice * multiplier);
    const spreadPct = Math.round(((marketPrice - item.statePlanPrice) / item.statePlanPrice) * 100);

    let trend = 'flat';
    if (multiplier >= 1.35) trend = 'surge';
    else if (multiplier >= 1.08) trend = 'up';
    else if (multiplier <= 0.90) trend = 'down';

    return {
      id: item.id,
      name: item.name,
      unit: item.unit,
      category: item.category,
      planPrice: item.statePlanPrice,
      basePrice: item.baseMarketPrice,
      marketPrice,
      multiplier,
      spreadPct,
      trend
    };
  });

  const avgMult = round2(goods.reduce((s, g) => s + g.multiplier, 0) / Math.max(1, goods.length));
  const topGood = goods.reduce((best, cur) => (cur.multiplier > best.multiplier ? cur : best), goods[0]);
  const marketMood = avgMult >= 1.22 ? '热市抢手' : avgMult <= 0.92 ? '平淡微跌' : '购销两旺';

  return {
    year: normYear,
    termIndex: normTerm,
    termName: term.name,
    season: term.season,
    isMarketDay,
    shockId: shockDef ? shockDef.id : null,
    shockLabel: shockDef ? shockDef.label : null,
    marketMood,
    avgMultiplier: avgMult,
    topGoodId: topGood ? topGood.id : null,
    goods
  };
}

/** 查询单品自由市集实时报价 */
export function getMarketQuote(goodId, opts = {}) {
  const snapshot = simulateFreeMarketPrices(opts);
  const found = snapshot.goods.find((g) => g.id === goodId) || null;
  return found ? { ...found, termName: snapshot.termName, isMarketDay: snapshot.isMarketDay } : null;
}

/**
 * 跨时代传承衔接计算器：根据当前 S1 存档状态计算继承资产预估与 S2 解锁就绪度
 */
export function calculateEra2Carryover(state) {
  const s = state && typeof state === 'object' ? state : {};
  const year = Math.max(1965, Math.floor(Number(s.year) || 1965));
  const grain = Math.max(0, Math.floor(Number(s.grain) || 0));
  const workpoints = Math.max(0, Math.floor(Number(s.workpoints) || 0));
  const reputation = clamp(Number(s.reputation ?? 55), 0, 100);
  const redFlags = Math.max(0, Math.floor(Number(s.redFlags) || 0));
  const techs = Array.isArray(s.techs) ? s.techs : [];
  const tiles = Array.isArray(s.tiles) ? s.tiles : [];
  const legacy = s.legacy && typeof s.legacy === 'object' ? s.legacy : {};
  const generation = Math.max(1, Math.floor(Number(legacy.generation) || 1));
  const legacyLifetimePts = Math.max(0, Math.floor(Number(legacy.lifetimePoints) || 0));

  const unlockedFields = tiles.filter((t) => t && t.kind === 'field' && t.fog === 'unlocked');
  const contractPlotCount = Math.max(2, unlockedFields.length);
  const hasCanal = tiles.some((t) => t && t.kind === 'canal' && t.fog === 'unlocked');
  const workshopsBuilt = tiles.filter(
    (t) => t && t.fog === 'unlocked' && ['mill', 'oil_press', 'bamboo_shop'].includes(t.kind)
  ).length;

  // 1) 资产折算公式
  const convertedGrain = Math.round(grain * 0.35);
  const retainedGrain = Math.max(0, grain - convertedGrain);
  const startingCashYuan = Math.max(120, Math.round(120 + convertedGrain * 0.28 + redFlags * 45));
  const fertilizerCoupons = Math.max(2, Math.round(2 + (workpoints * 0.12) / 18 + redFlags * 2));
  const creditLimitYuan = Math.round(300 + reputation * 6 + redFlags * 120 + workshopsBuilt * 80);
  const bridgeTechIds = ['rapeseed_oil_breed', 'plastic_greenhouse'];
  const unlockedBridgeTechs = bridgeTechIds.filter((id) => techs.includes(id));
  const techJumpstartCount = techs.length;
  const sidelineMasteryPct = Math.min(80, workshopsBuilt * 20 + Math.min(20, unlockedBridgeTechs.length * 10));

  // 2) S2 解锁就绪度检查项（5 项，每项 20%）
  const checks = [
    {
      id: 'era_progress',
      label: '达成第一阶段跃迁或步入 1974 年',
      met: Boolean(s.victoryAchieved) || year >= 1974,
      detail: s.victoryAchieved ? '已达成 S1 历史跃迁' : `当前 ${year} 年`
    },
    {
      id: 'hybrid_rice_done',
      label: '掌握三系杂交水稻稳产口粮',
      met: techs.includes('hybrid_rice'),
      detail: techs.includes('hybrid_rice') ? '已推广' : '待研发'
    },
    {
      id: 'bridge_tech_done',
      label: '研发至少 1 项 S1→S2 过渡农技',
      met: unlockedBridgeTechs.length >= 1,
      detail: `${unlockedBridgeTechs.length}/${bridgeTechIds.length} 项`
    },
    {
      id: 'reputation_flag',
      label: '生产队声望 ≥ 70 或获流动红旗',
      met: reputation >= 70 || redFlags >= 1,
      detail: `声望 ${Math.round(reputation)} · 红旗 ${redFlags}`
    },
    {
      id: 'legacy_depth',
      label: '完成 1 次时代传承或累积村志底蕴 ≥ 30 点',
      met: generation >= 2 || legacyLifetimePts >= 30 || Boolean(s.victoryAchieved),
      detail: `第 ${generation} 世 · 村志 ${legacyLifetimePts} 点`
    }
  ];

  const metCount = checks.filter((c) => c.met).length;
  const readinessPct = Math.round((metCount / checks.length) * 100);
  const tier =
    readinessPct >= 80 ? '全面启航' : readinessPct >= 40 ? '筹备就绪' : '蓄势待发';

  return {
    readinessPct,
    metCount,
    totalChecks: checks.length,
    tier,
    checks,
    carryoverAssets: {
      startingCashYuan,
      retainedGrain,
      convertedGrain,
      fertilizerCoupons,
      contractPlotCount,
      hasCanal,
      workshopsBuilt,
      creditLimitYuan,
      techJumpstartCount,
      unlockedBridgeTechs,
      sidelineMasteryPct
    },
    rates: ERA2_CARRYOVER_RULES.map((r) => ({ ...r }))
  };
}

/** S2 时代过渡特色勋章目录（5 枚有历史温度的改革先声勋章） */
export const ERA2_BADGES = Object.freeze([
  Object.freeze({
    id: 'tea_slope_fragrance',
    title: '茶香满坡',
    eraTag: '茶园兴村',
    icon: 'season-spring',
    target: 1,
    conditionText: '在熟田或梯田种下「江南绿茶」，或已采收/售出绿茶特产',
    flavor: '明前雨前新芽吐绿，江淮山坡飘出第一缕致富茶香。'
  }),
  Object.freeze({
    id: 'market_living_water',
    title: '集市活水',
    eraTag: '集市活水',
    icon: 'abacus',
    target: 1,
    conditionText: '建成至少 1 座「自由集市摊位」或完成至少 1 笔自由集市成交',
    flavor: '蓝白布棚一字排开，粮油竹茶随行就市，青禾村活了筋骨。'
  }),
  Object.freeze({
    id: 'red_brick_new_tile',
    title: '红砖新瓦',
    eraTag: '砖窑兴建',
    icon: 'tab-build',
    target: 1,
    conditionText: '建成并落成至少 1 座「社办砖瓦窑」',
    flavor: '马蹄窑火昼夜不熄，青砖红瓦从土坯泥墙里烧出了新村气象。'
  }),
  Object.freeze({
    id: 'iron_ox_in_field',
    title: '铁牛下田',
    eraTag: '农机先驱',
    icon: 'tractor',
    target: 1,
    conditionText: '建成并落成至少 1 座「拖拉机农机站」',
    flavor: '东方红铁牛轰鸣驶入连片稻田，机耕联作掀开现代农事序幕。'
  }),
  Object.freeze({
    id: 'contract_herald',
    title: '联产先声',
    eraTag: '红手印启航',
    icon: 'red-handprint',
    target: 1,
    conditionText: '研发「联产承包责任制」农政科技',
    flavor: '一纸红手印写下时代拐点：交够国家的，留足集体的，剩下都是自己的。'
  })
]);

/**
 * 实时评估 S2 过渡特色勋章达成情况（纯函数、零副作用、兼容旧存档）
 */
export function evaluateEra2Badges(state) {
  const s = state && typeof state === 'object' ? state : {};
  const tiles = Array.isArray(s.tiles) ? s.tiles : [];
  const techs = Array.isArray(s.techs) ? s.techs : [];
  const market = s.market && typeof s.market === 'object' ? s.market : {};

  let teaFieldCount = 0;
  let marketStallCount = 0;
  let brickKilnUnlocked = 0;
  let brickKilnPreview = 0;
  let tractorStationUnlocked = 0;
  let tractorStationPreview = 0;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!t || typeof t !== 'object') continue;
    if (t.kind === 'field' && t.fog === 'unlocked' && t.cropId === 'tea') {
      teaFieldCount += 1;
    } else if (t.kind === 'market_stall' && t.fog === 'unlocked') {
      marketStallCount += 1;
    } else if (t.kind === 'brick_kiln') {
      if (t.fog === 'unlocked') brickKilnUnlocked += 1;
      else if (t.fog === 'preview') brickKilnPreview += 1;
    } else if (t.kind === 'tractor_station') {
      if (t.fog === 'unlocked') tractorStationUnlocked += 1;
      else if (t.fog === 'preview') tractorStationPreview += 1;
    }
  }

  const teaStock = Math.max(0, Math.floor(Number(market.specialtyStock && market.specialtyStock.tea) || 0));
  const teaSold = Math.max(0, Math.floor(Number(market.soldLifetime && market.soldLifetime.tea) || 0));
  const marketTrades = Math.max(0, Math.floor(Number(market.totalTrades) || 0));
  const hasContractTech = techs.includes('contract_responsibility');

  const evaluations = {
    tea_slope_fragrance: () => {
      const unlocked = teaFieldCount > 0 || teaStock > 0 || teaSold > 0;
      const summary = teaFieldCount > 0
        ? `在种 ${teaFieldCount} 块茶田`
        : teaSold > 0
          ? `已售绿茶 ${teaSold} 斤`
          : teaStock > 0
            ? `库存绿茶 ${teaStock} 斤`
            : '尚未种植江南绿茶';
      return { unlocked, progress: unlocked ? 1 : 0, summary };
    },
    market_living_water: () => {
      const unlocked = marketStallCount > 0 || marketTrades > 0;
      const summary = marketStallCount > 0 && marketTrades > 0
        ? `摊位 ${marketStallCount} 座 · 成交 ${marketTrades} 笔`
        : marketStallCount > 0
          ? `已落成摊位 ${marketStallCount} 座`
          : marketTrades > 0
            ? `集市已成交 ${marketTrades} 笔`
            : '尚未建摊或成交';
      return { unlocked, progress: unlocked ? 1 : 0, summary };
    },
    red_brick_new_tile: () => {
      const unlocked = brickKilnUnlocked > 0;
      const summary = unlocked
        ? `已落成 ${brickKilnUnlocked} 座砖瓦窑`
        : brickKilnPreview > 0
          ? `砖瓦窑施工中（${brickKilnPreview} 座）`
          : '尚未建成社办砖瓦窑';
      return { unlocked, progress: unlocked ? 1 : 0, summary };
    },
    iron_ox_in_field: () => {
      const unlocked = tractorStationUnlocked > 0;
      const summary = unlocked
        ? `已落成 ${tractorStationUnlocked} 座农机站`
        : tractorStationPreview > 0
          ? `农机站施工中（${tractorStationPreview} 座）`
          : '尚未建成拖拉机农机站';
      return { unlocked, progress: unlocked ? 1 : 0, summary };
    },
    contract_herald: () => {
      const unlocked = hasContractTech;
      const summary = unlocked ? '已研联产承包责任制' : '待研发联产承包责任制';
      return { unlocked, progress: unlocked ? 1 : 0, summary };
    }
  };

  const badges = ERA2_BADGES.map((def) => {
    const res = evaluations[def.id] ? evaluations[def.id]() : { unlocked: false, progress: 0, summary: '待达成' };
    return {
      ...def,
      unlocked: Boolean(res.unlocked),
      progress: Math.max(0, Math.min(def.target, Math.floor(Number(res.progress) || 0))),
      target: def.target,
      summary: res.summary
    };
  });

  const unlockedIds = badges.filter((b) => b.unlocked).map((b) => b.id);
  const unlockedCount = unlockedIds.length;
  const total = badges.length;
  const completionPct = total > 0 ? Math.round((unlockedCount / total) * 100) : 0;

  return {
    badges,
    unlockedCount,
    total,
    completionPct,
    unlockedIds
  };
}

/** 供 UI 抽屉（p2Views）直接消费的 S2 前瞻综合视图数据 */
export function getEra2PreviewSummary(state) {
  const s = state && typeof state === 'object' ? state : {};
  const techs = Array.isArray(s.techs) ? s.techs : [];
  const carryover = calculateEra2Carryover(s);
  const badges = evaluateEra2Badges(s);
  const market = simulateFreeMarketPrices({
    year: Math.max(1979, Number(s.year) || 1979),
    termIndex: Number(s.termIndex) || 0,
    reputation: Number(s.reputation ?? 65),
    seed: 1979
  });

  const crops = ERA2_CASH_CROPS.map((item) => {
    const liveCrop = CROPS[item.id] || null;
    const unlockedNow = liveCrop
      ? Boolean(liveCrop.unlockedByDefault || (liveCrop.requiresTech && techs.includes(liveCrop.requiresTech)))
      : false;
    return {
      ...item,
      unlockedNow,
      baseYield: liveCrop ? liveCrop.baseYield : item.id === 'hybrid_corn' ? 460 : 600
    };
  });

  const bridgeTechs = STAGE1_TECHS.filter((t) => t.eraBridge === 'S1_TO_S2').map((t) => ({
    id: t.id,
    name: t.name,
    eraHint: t.eraHint,
    unlocked: techs.includes(t.id)
  }));

  // 精选 3 项最具代表性的自由市集实时行情条（稻谷、菜籽油、大棚反季鲜菜）
  const spotlightIds = ['grain_rice', 'rapeseed_oil', 'winter_veg'];
  const spotlightMarket = spotlightIds
    .map((id) => market.goods.find((g) => g.id === id))
    .filter(Boolean);

  return {
    meta: ERA2_META,
    pillars: ERA2_PILLARS,
    crops,
    bridgeTechs,
    techBlueprints: ERA2_TECH_BLUEPRINTS,
    carryover,
    badges,
    market,
    spotlightMarket
  };
}
