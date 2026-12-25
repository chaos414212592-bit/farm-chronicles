// 第一阶段（1965-1978）土法农技与集体升级树

export const STAGE1_TECHS = [
  {
    id: 'iron_tools',
    name: '改良铁农具与双铧犁',
    branch: '动力与农具',
    eraHint: '1965 · 村口铁匠炉',
    costGrain: 180,
    costWorkpoints: 200,
    requiresTile: null,
    requiresTech: null,
    effectText: '全队耕作与开荒效率 +20%，社员农活体力消耗 -15%。',
    icon: 'plow'
  },
  {
    id: 'granary_expand',
    name: '集体粮仓扩容防潮',
    branch: '仓储与后勤',
    eraHint: '1966 · 备战备荒',
    costGrain: 220,
    costWorkpoints: 240,
    requiresTile: null,
    requiresTech: null,
    effectText: '集体粮仓容量从 2,000 斤提升至 4,500 斤，彻底消除夏季霉变损耗。',
    icon: 'granary'
  },
  {
    id: 'dwarf_wheat',
    name: '矮秆抗倒伏小麦选育',
    branch: '良种革命',
    eraHint: '1968 · 农技试验田',
    costGrain: 240,
    costWorkpoints: 300,
    requiresTile: 'D2',
    requiresTech: null,
    effectText: '解锁「矮秆抗倒伏小麦」（单产 410 斤，抗风防灾能力大幅提升）。',
    icon: 'wheat'
  },
  {
    id: 'hybrid_rice',
    name: '三系杂交水稻试种推广',
    branch: '良种革命',
    eraHint: '1973–1976 · 东方魔稻',
    costGrain: 360,
    costWorkpoints: 480,
    requiresTile: 'D2',
    requiresTech: 'dwarf_wheat',
    effectText: '解锁「三系杂交水稻」（单产 560 斤，水田再 +15%），达成跃迁关键里程碑！',
    icon: 'rice'
  },
  {
    id: 'diesel_well',
    name: '机井与柴油抽水站',
    branch: '农田水利',
    eraHint: '1971 · 机电排灌',
    costGrain: 300,
    costWorkpoints: 380,
    requiresTile: 'D3',
    requiresTech: null,
    effectText: '所有已开垦农田额外获得灌溉补水，夏旱蒸发衰减 -40%，大幅减轻抗旱压力。',
    icon: 'well'
  },
  {
    id: 'tractor',
    name: '手扶拖拉机（东方红指标）',
    branch: '动力与农具',
    eraHint: '1974 · 机械化萌芽',
    costGrain: 420,
    costWorkpoints: 560,
    requiresTile: 'D3',
    requiresTech: 'iron_tools',
    effectText: '全队开荒与工程推进速度 +45%，田间耕种效率 +25%，迎接新时代！',
    icon: 'tractor'
  }
];
