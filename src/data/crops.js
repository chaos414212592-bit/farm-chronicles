// 第一阶段江淮过渡带作物体系

export const CROPS = {
  wheat: {
    id: 'wheat',
    name: '传统冬小麦',
    shortName: '冬小麦',
    unlockedByDefault: true,
    isWinterHardy: true,
    sowTerms: [14, 15, 16, 17, 2, 3, 4, 5], // 秋播越冬最优，春季也可抢播春麦
    idealSowTerms: [14, 15, 16], // 白露-寒露适期秋播
    growthTerms: 8, // 原型节奏折中：8个节气成熟（跨冬春）
    baseYield: 340, // 斤/块
    fertilityDelta: -8,
    waterNeed: 0.9,
    color: '#c99332',
    desc: '江淮越冬保底主粮，抗寒稳产，芒种前后集中抢收。'
  },
  dwarf_wheat: {
    id: 'dwarf_wheat',
    name: '矮秆抗倒伏小麦',
    shortName: '矮秆麦',
    unlockedByDefault: false,
    requiresTech: 'dwarf_wheat',
    isWinterHardy: true,
    sowTerms: [14, 15, 16, 17, 2, 3, 4, 5],
    idealSowTerms: [14, 15, 16],
    growthTerms: 8,
    baseYield: 410,
    fertilityDelta: -9,
    waterNeed: 0.9,
    droughtResist: 0.25,
    color: '#d9a438',
    desc: '60年代末良种选育成果：单产 +20%，抗风防倒伏，大幅减轻灾损。'
  },
  rice: {
    id: 'rice',
    name: '常规水稻',
    shortName: '常规稻',
    unlockedByDefault: true,
    isWinterHardy: false,
    sowTerms: [4, 5, 6, 7, 8, 9], // 清明至夏至
    idealSowTerms: [5, 8], // 谷雨、芒种
    growthTerms: 6,
    baseYield: 400,
    fertilityDelta: -10,
    waterNeed: 1.35,
    color: '#5b8a42',
    desc: '高产主粮但喜水怕旱，配合疏通后的古渠灌溉方能稳产。'
  },
  hybrid_rice: {
    id: 'hybrid_rice',
    name: '三系杂交水稻',
    shortName: '杂交稻',
    unlockedByDefault: false,
    requiresTech: 'hybrid_rice',
    isWinterHardy: false,
    sowTerms: [4, 5, 6, 7, 8, 9],
    idealSowTerms: [5, 8],
    growthTerms: 6,
    baseYield: 560,
    fertilityDelta: -12,
    waterNeed: 1.25,
    paddyBonus: 1.15,
    color: '#3f7a38',
    desc: '1973-1976 良种革命里程碑：单产暴涨 +40%，在苇滩水田更有额外丰产加成！'
  },
  soybean: {
    id: 'soybean',
    name: '大豆（绿肥轮作）',
    shortName: '大豆绿肥',
    unlockedByDefault: true,
    isWinterHardy: false,
    sowTerms: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    idealSowTerms: [5, 8],
    growthTerms: 4,
    baseYield: 170,
    fertilityDelta: +18,
    waterNeed: 0.75,
    color: '#6b9454',
    desc: '固氮养地法宝！虽产粮不高，但收获后大幅恢复土壤地力 +18，防止土地瘦瘠。'
  },
  rapeseed: {
    id: 'rapeseed',
    name: '江淮油菜（油料经济作）',
    shortName: '江淮油菜',
    unlockedByDefault: false,
    requiresTech: 'rapeseed_oil_breed',
    isWinterHardy: true,
    sowTerms: [14, 15, 16, 17, 2, 3], // 白露-霜降秋播越冬，惊蛰-春分可补播春油菜
    idealSowTerms: [14, 15, 16], // 白露-寒露适期秋播
    growthTerms: 7, // 比冬小麦早熟 1 节气，立夏前后抢收腾茬种稻
    baseYield: 310,
    fertilityDelta: -5,
    waterNeed: 0.85,
    cashCrop: true,
    oilYieldBonus: 0.25,
    eraBridge: 'S1_TO_S2',
    color: '#d9b526',
    desc: '1976–1979 过渡期越冬油料经济作物：花期金黄、生育期短且耗地轻，丰收可供榨油坊提效，衔接 S2 自由市集。'
  },
  sweet_potato: {
    id: 'sweet_potato',
    name: '抗旱红薯（保底耐瘠作）',
    shortName: '抗旱红薯',
    unlockedByDefault: true,
    isWinterHardy: false,
    sowTerms: [4, 5, 6, 7, 8, 9, 10], // 清明至小暑适期栽插
    idealSowTerms: [5, 6, 8], // 谷雨、立夏、芒种
    growthTerms: 5, // 5 个节气快熟保底
    baseYield: 360,
    fertilityDelta: -6,
    waterNeed: 0.65,
    droughtResist: 0.35,
    eraBridge: 'S1_TO_S2',
    color: '#b85c38',
    desc: '江淮丘陵旱地救荒保底良作：耐旱省水、5 节气快熟稳产，伏旱缺水时守住口粮底线，S2 亦可加工红薯粉丝入集市。'
  },
  tea: {
    id: 'tea',
    name: '江南绿茶（丘陵经济作）',
    shortName: '江南绿茶',
    unlockedByDefault: true,
    isWinterHardy: false,
    sowTerms: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15], // 春/夏/秋适种（明前雨前与白露秋茶最佳）
    idealSowTerms: [4, 5, 14], // 清明、谷雨、白露
    growthTerms: 5, // 5 个节气采青成茶
    baseYield: 290, // 优质茶粮折算（斤/块）
    fertilityDelta: -5,
    waterNeed: 0.8,
    droughtResist: 0.28,
    terraceBonus: 1.2, // 北岭梯田喜湿坡单产/品质 +20% 增益
    workpointsBonus: 1.45, // 采茶炒青高工分加成（+45%）
    cashCrop: true,
    specialtyKey: 'tea',
    specialtyGoodId: 'tea',
    specialtyRatio: 0.055, // 茶粮折算炒青绿茶入集市特产库存比例
    eraBridge: 'S1_TO_S2',
    color: '#2e7d52',
    desc: '江淮丘陵名优经济作物：春/夏/秋适种、适旱喜湿坡，北岭梯田单产 +20%；采茶炒青高工分，收获直入自由集市特产库存。'
  }
};

export function getUnlockedCrops(techs) {
  return Object.values(CROPS).filter(
    (c) => c.unlockedByDefault || (c.requiresTech && techs.includes(c.requiresTech))
  );
}
