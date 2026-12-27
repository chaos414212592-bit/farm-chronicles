// 时代传承 / 转生系统配置（1965–1978 江淮乡村编年史 · 村志传承永久天赋）

export const LEGACY_STORAGE_KEY = 'farm_chronicles_legacy_v1';
export const LEGACY_VERSION = 1;
export const LEGACY_MIN_YEAR = 1968;

/**
 * 8 项「村志传承」永久天赋（消费村志点升级，每项 1–3 级）
 * 数值设计温和稳健：前期有明显爽感，满级不破坏口粮与节气经营策略深度。
 */
export const LEGACY_PERKS = [
  {
    id: 'veteran_mentorship',
    name: '老把式传帮带',
    shortTag: '熟练度加速',
    icon: 'tier-elder',
    maxLevel: 3,
    costs: [12, 26, 48],
    desc: '老一辈把种地手艺写进村志，新周目社员自带底子，对口历练升星更快。',
    levelSummary: [
      '开局全队熟练经验 +2，熟练度获取 +25%',
      '开局全队熟练经验 +4，熟练度获取 +50%',
      '开局全队熟练经验 +6，获取 +75%，2 名骨干开局即 2 星'
    ],
    effects: {
      starterExp: [0, 2, 4, 6],
      proficiencyMult: [1, 1.25, 1.5, 1.75],
      starterStarBoostCount: [0, 0, 0, 2]
    }
  },
  {
    id: 'jianghuai_seeds',
    name: '江淮良种底子',
    shortTag: '单产 +5%/级',
    icon: 'grain',
    maxLevel: 3,
    costs: [15, 32, 58],
    desc: '精选穗大粒饱的江淮老良种封存传世，全部作物基础单产永久提升。',
    levelSummary: [
      '全部作物基础单产 +5%',
      '全部作物基础单产 +10%',
      '全部作物基础单产 +15%'
    ],
    effects: {
      yieldBonus: [0, 0.05, 0.10, 0.15]
    }
  },
  {
    id: 'collective_foundation',
    name: '集体基建积累',
    shortTag: '开局粮/工分',
    icon: 'granary',
    maxLevel: 3,
    costs: [12, 24, 44],
    desc: '前代积攒下的家底与农具留作开荒启动资财，开局仓廪更实、干劲更足。',
    levelSummary: [
      '开局余粮 +120 斤、工分 +40、农家肥 +2',
      '开局余粮 +240 斤、工分 +80、农家肥 +4',
      '开局余粮 +360 斤、工分 +120、农家肥 +6'
    ],
    effects: {
      startGrain: [0, 120, 240, 360],
      startWorkpoints: [0, 40, 80, 120],
      startManure: [0, 2, 4, 6]
    }
  },
  {
    id: 'bluestone_canal',
    name: '青石渠脉',
    shortTag: '节水防旱',
    icon: 'canal',
    maxLevel: 3,
    costs: [14, 28, 52],
    desc: '历代修渠保墒的经验铭刻石碑，农田水分蒸发更慢，伏旱减产显著减轻。',
    levelSummary: [
      '水分蒸发 -10%、伏旱减产缓解 12%、浇水 +10%',
      '水分蒸发 -20%、伏旱减产缓解 24%、浇水 +20%',
      '水分蒸发 -30%、伏旱减产缓解 36%、浇水 +30%'
    ],
    effects: {
      evapReduction: [0, 0.10, 0.20, 0.30],
      droughtMitigation: [0, 0.12, 0.24, 0.36],
      waterBonus: [0, 0.10, 0.20, 0.30]
    }
  },
  {
    id: 'red_flag_prestige',
    name: '红旗声望',
    shortTag: '声望与订单',
    icon: 'red-flag',
    maxLevel: 3,
    costs: [14, 30, 54],
    desc: '青禾村的先进名声传遍公社，新周目起步声望更高，交付公社任务单奖励更厚。',
    levelSummary: [
      '开局声望 +8，任务单工分与声望奖励 +10%',
      '开局声望 +16，任务单工分与声望奖励 +20%',
      '开局声望 +24，任务单工分与声望奖励 +30%'
    ],
    effects: {
      startReputation: [0, 8, 16, 24],
      orderRewardBonus: [0, 0.10, 0.20, 0.30]
    }
  },
  {
    id: 'artisan_housing',
    name: '民房巧匠',
    shortTag: '营造省料',
    icon: 'dorm',
    maxLevel: 3,
    costs: [13, 28, 50],
    desc: '砖瓦匠与木工手艺代代相传，建房升级更省粮省工，民房休整恢复更充沛。',
    levelSummary: [
      '建造与升级成本 -8%，民房休整恢复 +8%',
      '建造与升级成本 -16%，民房休整恢复 +16%',
      '建造与升级成本 -24%，民房休整恢复 +24%'
    ],
    effects: {
      buildCostDiscount: [0, 0.08, 0.16, 0.24],
      dormRestBonus: [0, 0.08, 0.16, 0.24]
    }
  },
  {
    id: 'solar_craft',
    name: '农时顺应',
    shortTag: '施工与盛事',
    icon: 'milestone',
    maxLevel: 3,
    costs: [16, 34, 62],
    desc: '把二十四节气农谚编入队规，工程施工更麻利，节气盛事嘉奖更为丰厚。',
    levelSummary: [
      '施工进度 +8%、士气稳固 +3、节气盛事奖励 +15%',
      '施工进度 +16%、士气稳固 +6、节气盛事奖励 +30%',
      '施工进度 +24%、士气稳固 +9、节气盛事奖励 +45%'
    ],
    effects: {
      buildSpeedBonus: [0, 0.08, 0.16, 0.24],
      moraleFloorBonus: [0, 3, 6, 9],
      festivalRewardBonus: [0, 0.15, 0.30, 0.45]
    }
  },
  {
    id: 'reform_pioneer',
    name: '改革春风先声',
    shortTag: '加工与集市',
    icon: 'abacus',
    maxLevel: 3,
    costs: [16, 34, 60],
    desc: '把联产活村与副业增收的先声写入村志，加工工坊产出更丰，集市与公社任务单工分更厚。',
    levelSummary: [
      '加工产出 +6%，集市与订单工分额外 +5%',
      '加工产出 +12%，集市与订单工分额外 +10%',
      '加工产出 +18%，集市与订单工分额外 +15%'
    ],
    effects: {
      processingOutputBonus: [0, 0.06, 0.12, 0.18],
      marketOrderWpBonus: [0, 0.05, 0.10, 0.15]
    }
  }
];

export const LEGACY_PERKS_BY_ID = Object.fromEntries(
  LEGACY_PERKS.map((perk) => [perk.id, perk])
);

export function getLegacyPerkDef(perkId) {
  return LEGACY_PERKS_BY_ID[perkId] || null;
}
