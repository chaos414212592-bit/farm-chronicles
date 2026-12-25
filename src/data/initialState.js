// 第一阶段 MVP 12格活态沙盘 + 10名社员初始状态（1965年 · 惊蛰）

export function createInitialVillagers() {
  return [
    { id: 'v1', name: '陈大柱', role: '生产队长', tier: 'strong', efficiency: 1.15, stamina: 95, assignedTileId: 'B1', workpoints: 0, sickTerms: 0 },
    { id: 'v2', name: '李建军', role: '青壮劳力', tier: 'strong', efficiency: 1.05, stamina: 92, assignedTileId: 'B1', workpoints: 0, sickTerms: 0 },
    { id: 'v3', name: '张卫东', role: '青壮劳力', tier: 'strong', efficiency: 1.05, stamina: 90, assignedTileId: null, workpoints: 0, sickTerms: 0 },
    { id: 'v4', name: '王解放', role: '青壮劳力', tier: 'strong', efficiency: 1.0,  stamina: 88, assignedTileId: null, workpoints: 0, sickTerms: 0 },
    { id: 'v5', name: '赵红梅', role: '铁姑娘队', tier: 'strong', efficiency: 1.05, stamina: 92, assignedTileId: 'B2', workpoints: 0, sickTerms: 0 },
    { id: 'v6', name: '孙桂兰', role: '青壮劳力', tier: 'strong', efficiency: 1.0,  stamina: 90, assignedTileId: null, workpoints: 0, sickTerms: 0 },
    { id: 'v7', name: '刘小栓', role: '半劳力',   tier: 'half',   efficiency: 0.75, stamina: 86, assignedTileId: 'B3', workpoints: 0, sickTerms: 0 },
    { id: 'v8', name: '钱秀芬', role: '半劳力',   tier: 'half',   efficiency: 0.75, stamina: 86, assignedTileId: null, workpoints: 0, sickTerms: 0 },
    { id: 'v9', name: '林秀兰', role: '赤脚农技员', tier: 'tech',  efficiency: 1.1,  stamina: 94, assignedTileId: null, workpoints: 0, sickTerms: 0 },
    { id: 'v10', name: '周老栓', role: '老把式饲养员', tier: 'elder', efficiency: 0.9, stamina: 88, assignedTileId: 'A3', workpoints: 0, sickTerms: 0 }
  ];
}

export function createInitialTiles() {
  return [
    // Row 1: 核心村落建筑
    {
      id: 'A1', row: 0, col: 0, name: '村口大队部', kind: 'hq', fog: 'unlocked',
      maxWorkers: 0,
      diaryNote: '红星生产大队第三小队队部。黑板报上写着“鼓足干劲，保住全队口粮底线”，墙角挂着生产大队工分账本。'
    },
    {
      id: 'A2', row: 0, col: 1, name: '集体粮仓', kind: 'granary', fog: 'unlocked',
      maxWorkers: 0,
      diaryNote: '土坯瓦顶集体粮仓，当前存粮 460 斤。低于 300 斤警戒线会引发社员慌乱与饥饿减产，务必精打细算！'
    },
    {
      id: 'A3', row: 0, col: 2, name: '集体畜圈', kind: 'livestock', fog: 'unlocked',
      maxWorkers: 2, oxHealth: 90, pigCount: 2, manureProgress: 45,
      diaryNote: '一头老黄牛、两头大肥猪。周老栓每天准时添草沤肥，有人照看时每个节气稳定产出农家肥，还可助耕提效。'
    },

    // Row 2: 现有耕地与自留地
    {
      id: 'B1', row: 1, col: 0, name: '熟田一号（黑土）', kind: 'field', fog: 'unlocked',
      maxWorkers: 3, soilType: 'loam', fertility: 76, moisture: 62, irrigated: false,
      cropId: 'wheat', cropProgress: 38, sownIdeal: true,
      diaryNote: '去年秋分播下的越冬小麦已返青抽节，芒种前后即可抢收，是全队度过春荒的头号口粮！'
    },
    {
      id: 'B2', row: 1, col: 1, name: '熟田二号（临村地）', kind: 'field', fog: 'unlocked',
      maxWorkers: 3, soilType: 'loam', fertility: 52, moisture: 58, irrigated: false,
      cropId: null, cropProgress: 0, sownIdeal: false,
      diaryNote: '连年种粮地力已跌到 52。林秀兰提醒：今春不妨先播一茬「大豆绿肥」或施点农家肥，把地养肥再打高产粮！'
    },
    {
      id: 'B3', row: 1, col: 2, name: '微型自留地', kind: 'self_plot', fog: 'unlocked',
      maxWorkers: 2, fertility: 80, moisture: 65, harvestProgress: 30,
      diaryNote: '屋前巴掌大的自留地，最多派 2 人照料。不记集体工分，但能定期直补家庭口粮与青菜，稳住社员士气。'
    },

    // Row 3: 荒地与古渠（开局探索重心）
    {
      id: 'C1', row: 2, col: 0, name: '西坡灌木荒地', kind: 'field', fog: 'preview',
      maxWorkers: 3, soilType: 'black', fertility: 86, moisture: 55, irrigated: false,
      cropId: null, cropProgress: 0, sownIdeal: false,
      projectName: '人力开荒除灌木', projectRequired: 100, projectProgress: 0, projectGrainCost: 60,
      unlockTargetName: '熟田三号（沃土黑田）',
      diaryNote: '半透明晨雾下长满荆棘灌木，底下却藏着肥沃的黑土地！派 2–3 名青壮开荒即可化为高肥力熟田。'
    },
    {
      id: 'C2', row: 2, col: 1, name: '淤塞古渠遗迹', kind: 'canal', fog: 'preview',
      maxWorkers: 3,
      projectName: '疏通古渠引溪水', projectRequired: 110, projectProgress: 0, projectGrainCost: 40,
      unlockTargetName: '通水古渠（全村灌溉）',
      diaryNote: '早年淤塞的老引水渠。一旦疏通，清澈溪水可灌溉周边农田（抗旱能力 +60%），并显露东侧低洼苇滩！'
    },
    {
      id: 'C3', row: 2, col: 2, name: '东洼苇滩荒地', kind: 'field', fog: 'shrouded',
      requiresTile: 'C2',
      maxWorkers: 3, soilType: 'paddy', fertility: 84, moisture: 78, irrigated: true,
      cropId: null, cropProgress: 0, sownIdeal: false,
      projectName: '排涝开垦优质水田', projectRequired: 130, projectProgress: 0, projectGrainCost: 70,
      unlockTargetName: '苇滩水田（稻作+15%）',
      diaryNote: '被浓雾与芦苇覆盖的低洼湿地，需先疏通 C2 古渠排水。开垦后是种植「三系杂交水稻」的绝佳水田！'
    },

    // Row 4: 梯田、农技站与公社驿口
    {
      id: 'D1', row: 3, col: 0, name: '北岭山地陡坡', kind: 'field', fog: 'shrouded',
      requiresEvent: 'terrace_campaign',
      maxWorkers: 4, soilType: 'terrace', fertility: 82, moisture: 68, irrigated: true,
      cropId: null, cropProgress: 0, sownIdeal: false,
      projectName: '大兵团修筑层叠梯田', projectRequired: 220, projectProgress: 0, projectGrainCost: 100,
      unlockTargetName: '高产层叠梯田（抗旱保水）',
      diaryNote: '连绵荒坡，响应“修梯田运动”后显露轮廓。配合【劳动竞赛】集中劳力修成梯田，永久提升抗旱保水能力！'
    },
    {
      id: 'D2', row: 3, col: 1, name: '赤脚农技试验田', kind: 'research', fog: 'preview',
      maxWorkers: 2,
      projectName: '修缮育种棚与试验田', projectRequired: 95, projectProgress: 0, projectGrainCost: 50,
      unlockTargetName: '赤脚农技站（良种研发）',
      diaryNote: '林秀兰梦寐以求的良种试验基地。修缮完成后，即可在「土法农技」中研发矮秆小麦与三系杂交水稻！'
    },
    {
      id: 'D3', row: 3, col: 2, name: '公社土路驿口', kind: 'outpost', fog: 'shrouded',
      requiresUnlockedFields: 3,
      maxWorkers: 3,
      projectName: '修筑土路连通公社', projectRequired: 130, projectProgress: 0, projectGrainCost: 80,
      unlockTargetName: '公社驿口（机井/农机站）',
      diaryNote: '开垦出至少 3 块熟田后显露轮廓。修通后可对接公社打机井、申请手扶拖拉机，也是未来通往自由市的起点。'
    }
  ];
}

export function createInitialState() {
  return {
    year: 1965,
    termIndex: 2, // 惊蛰开局
    dayInTerm: 1,
    totalTermsElapsed: 0,
    speed: 1, // 0 = 暂停, 1 = 1x, 2 = 2x
    autoPause: true,

    // 核心资源
    grain: 460,
    grainCap: 2000,
    grainWarningLine: 300,
    workpoints: 0,
    seasonWorkpoints: 0,
    seasonGrainHarvested: 0,
    morale: 76,
    reputation: 55,
    manure: 3,

    // 软失败与统计
    starveTerms: 0,
    rescueCount: 0,
    safeHarvestStreak: 0,
    quotaMultiplier: 1.0,
    selfPlotPausedTerms: 0,
    redFlags: 0,
    hybridRiceHarvested: 0,
    terraceEventDone: false,
    hadSickThisSeason: false,
    weather: '晴暖',
    droughtActive: false,

    // 方案 C：劳动竞赛状态
    contest: {
      active: false,
      targetTileId: null,
      remainingTerms: 0,
      cooldownTerms: 0,
      usedCount: 0
    },

    // 已解锁科技与核心建筑等级（支持 Lv.1 -> Lv.2 -> Lv.3 3D形态蜕变）
    techs: [],
    buildingLevels: { A1: 1, A2: 1, A3: 1, D2: 1 },
    indoorCooldowns: {},

    // 12格地图与10名社员
    tiles: createInitialTiles(),
    villagers: createInitialVillagers(),
    selectedTileId: 'C1',

    // 引导与事件
    triggeredEvents: [],
    activeModal: null, // { kind: 'event' | 'settlement' | 'rescue' | 'victory', payload }
    victoryAchieved: false,
    freePlayAfterVictory: false,

    // 3D/UI 飘字反馈队列
    recentFeedback: [],
    feedbackSeq: 0,

    // 村志记录
    chronicle: [
      {
        stamp: '1965年 · 惊蛰',
        title: '红星生产大队第三小队开账',
        text: '老队长陈大柱翻开新账本：眼下粮仓仅余 460 斤（警戒线 300 斤），先派闲置青壮去开垦西坡灌木荒地（C1），再给熟田二号（B2）养养地力！'
      }
    ],
    lastToast: '1965年惊蛰开局：点击 C1 灌木荒地派人开荒，或点击顶部暂停从容布阵。'
  };
}
