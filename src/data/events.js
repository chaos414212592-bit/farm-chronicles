// 第一阶段时代事件、随机突发事件与软失败兜底事件库

export const STAGE1_EVENTS = {
  scripted_drought: {
    id: 'scripted_drought',
    type: '突发警报',
    title: '旱情吃紧 · 古渠告急',
    speaker: '周老栓（老把式）',
    desc: '小暑毒日头连晒半月，田埂都裂了口子！老把式蹲在地头抓起一把干土直叹气：“大柱队长，若不赶紧抽人疏通村东头的淤塞古渠水闸、挑水抗旱，这一季主粮怕是要减产三成！”',
    choices: [
      {
        id: 'A',
        label: '分支 A：响应号召、全员挑水抗旱',
        hint: '所有农田墒情 +28、工分 +80、声望 +6；但全体社员体力 -16，自留地本季暂缓产出。',
        apply(state) {
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked') {
              t.moisture = Math.min(100, t.moisture + 28);
            }
          });
          state.villagers.forEach((v) => {
            v.stamina = Math.max(15, v.stamina - 16);
          });
          state.workpoints += 80;
          state.reputation = Math.min(100, state.reputation + 6);
          state.selfPlotPausedTerms = 2;
          return '全队顶着烈日担水浇地，田间旱情大为缓解！记得尽快派人疏通 C2 古渠水闸治本。';
        }
      },
      {
        id: 'B',
        label: '分支 B：重点保主粮、放弃边缘地块',
        hint: '前两块熟田墒情 +25，社员体力 -6；其余农田墒情 -12，劳力压力可控。',
        apply(state) {
          const unlockedFields = state.tiles.filter((t) => t.kind === 'field' && t.fog === 'unlocked');
          const primaryIds = new Set(unlockedFields.slice(0, 2).map((t) => t.id));
          unlockedFields.forEach((t) => {
            if (t.id === 'B1' || t.id === 'B2' || primaryIds.has(t.id)) {
              t.moisture = Math.min(100, t.moisture + 25);
            } else {
              t.moisture = Math.max(10, t.moisture - 12);
            }
          });
          state.villagers.forEach((v) => {
            v.stamina = Math.max(20, v.stamina - 6);
          });
          return '集中水源保住了核心主粮田，社员也保留了精力去抢修 C2 古渠水闸。';
        }
      },
      {
        id: 'C',
        label: '分支 C：动用口粮换取邻队抽水支援',
        hint: '消耗集体口粮 90 斤，全队农田墒情 +32，不耗社员体力。',
        apply(state) {
          const spent = Math.min(state.grain, 90);
          state.grain -= spent;
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked') {
              t.moisture = Math.min(100, t.moisture + 32);
            }
          });
          return `调拨 ${spent} 斤口粮请来邻队水车支援，田间立解燃眉之急，但粮仓储备有所吃紧。`;
        }
      }
    ]
  },

  terrace_campaign: {
    id: 'terrace_campaign',
    type: '时代事件',
    title: '修梯田运动 · 改天换地',
    speaker: '陈大柱（生产队长）',
    desc: '公社大喇叭传来号召：“学大寨、修梯田，向荒山要粮！” 北岭山坡现已允许勘测放线。全队该如何响应这场轰轰烈烈的修梯田大会战？',
    choices: [
      {
        id: 'A',
        label: '分支 A：大干一场、立即勘测放线',
        hint: '立即解锁「山地层叠梯田」蓝图（可在北岭山坡自由选址建造），并获得工分 +80、声望 +8！',
        apply(state) {
          state.terraceUnlocked = true;
          state.terraceEventDone = true;
          state.workpoints += 80;
          state.seasonWorkpoints += 80;
          state.reputation = Math.min(100, state.reputation + 8);
          return '全队干劲冲天！「山地层叠梯田」蓝图已解锁，可在底栏「营造」中选址北岭山坡自由建造，工分 +80！';
        }
      },
      {
        id: 'B',
        label: '分支 B：兼顾生产、分批规划梯田',
        hint: '解锁「山地层叠梯田」蓝图，获得工分 +40、声望 +4，口粮与体力平稳。',
        apply(state) {
          state.terraceUnlocked = true;
          state.terraceEventDone = true;
          state.workpoints += 40;
          state.seasonWorkpoints += 40;
          state.reputation = Math.min(100, state.reputation + 4);
          return '稳扎稳打！「山地层叠梯田」蓝图已解锁，可随时在北岭山坡选址动工，工分 +40！';
        }
      },
      {
        id: 'C',
        label: '分支 C：先保口粮、领取补贴后择机开工',
        hint: '解锁「山地层叠梯田」蓝图并获得应急口粮 +50 斤；声望 -4。',
        apply(state) {
          state.terraceUnlocked = true;
          state.terraceEventDone = true;
          state.grain = Math.min(state.grainCap, state.grain + 50);
          state.reputation = Math.max(0, state.reputation - 4);
          return '先保口粮 +50 斤！「山地层叠梯田」蓝图同样已解锁，日后随时可在北岭山坡自由建造。';
        }
      }
    ]
  },

  spring_cold: {
    id: 'spring_cold',
    type: '随机突发',
    title: '倒春寒来袭 · 护苗保种',
    speaker: '林秀兰（赤脚农技员）',
    desc: '寒流突袭江淮平原，夜里结了薄霜！刚返青的麦苗与早稻秧田面临冻害风险，林秀兰提着煤油灯赶来商量对策。',
    choices: [
      {
        id: 'A',
        label: '分支 A：全队连夜熏烟覆草护苗',
        hint: '消耗农家肥 2 份、社员体力 -10；免除全部冻害，农技积累工分 +60（若农家肥不足 2 份将燃尽余肥并受半数冻害 -10% 进度）。',
        apply(state) {
          state.villagers.forEach((v) => { v.stamina = Math.max(15, v.stamina - 10); });
          if (state.manure >= 2) {
            state.manure -= 2;
            state.workpoints += 60;
            return '一夜熏烟防霜奏效！全队秧苗安然无恙，还借机给田里添了草木灰。';
          }
          const used = state.manure;
          state.manure = 0;
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked' && t.cropProgress > 0) {
              t.cropProgress = Math.max(0, t.cropProgress - 10);
            }
          });
          const warnMsg = `警告：农家肥不足 2 份（仅燃尽余肥 ${used} 份），熏烟火力不够，熟田受轻度冻害生长进度 -10%！`;
          state.lastToast = warnMsg;
          return warnMsg;
        }
      },
      {
        id: 'B',
        label: '分支 B：集中草帘保重点熟田',
        hint: '不耗农家肥，体力 -4；边缘田块作物生长小幅倒退 12%。',
        apply(state) {
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked' && t.id !== 'B1' && t.cropProgress > 0) {
              t.cropProgress = Math.max(0, t.cropProgress - 12);
            }
          });
          state.villagers.forEach((v) => { v.stamina = Math.max(20, v.stamina - 4); });
          return '保住了核心麦田，其余地块略有缓苗延迟。';
        }
      },
      {
        id: 'C',
        label: '分支 C：用农家肥催苗补救',
        hint: '若拥有 ≥ 3 份农家肥则消耗 3 份，所有地块地力 +6 且免冻害；否则农田产出受损。',
        apply(state) {
          if (state.manure >= 3) {
            state.manure -= 3;
            state.tiles.forEach((t) => {
              if (t.kind === 'field' && t.fog === 'unlocked') {
                t.fertility = Math.min(100, t.fertility + 6);
              }
            });
            return '厚施暖性农家肥，不仅扛住了倒春寒，土壤地力还普涨一截！';
          }
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked' && t.cropProgress > 0) {
              t.cropProgress = Math.max(0, t.cropProgress - 20);
            }
          });
          return '畜圈沤肥存量不足，秧苗受了些冻害，生长进度略有回退。';
        }
      }
    ]
  },

  neighbor_help: {
    id: 'neighbor_help',
    type: '互助事件',
    title: '公社农技交流 · 互助送暖',
    speaker: '林秀兰（赤脚农技员）',
    desc: '县农技站派专家下乡巡回指导，还带来了一批示范绿肥豆种和农家沤肥经验，点名表扬了咱们三小队的干劲！',
    choices: [
      {
        id: 'A',
        label: '分支 A：请专家驻点指导育种',
        hint: '若在建「赤脚农技站」则推进 40% 进度；否则获得 120 工分与声望 +8。',
        apply(state) {
          const researchTile = state.tiles.find((t) => t.kind === 'research' && t.fog === 'preview');
          if (researchTile && researchTile.projectRequired) {
            researchTile.projectProgress = Math.min(
              researchTile.projectRequired - 5,
              researchTile.projectProgress + researchTile.projectRequired * 0.4
            );
          } else {
            state.workpoints += 120;
            state.reputation = Math.min(100, state.reputation + 8);
          }
          return '县农技员倾囊相授，育种棚建设与良种研究迈出一大步！';
        }
      },
      {
        id: 'B',
        label: '分支 B：换取应急豆种与农家肥',
        hint: '获得口粮 +90 斤、农家肥 +4 份，立解后勤压力。',
        apply(state) {
          state.grain = Math.min(state.grainCap, state.grain + 90);
          state.manure += 4;
          return '拉回了一车好豆种和沤肥原料，粮仓与肥堆都充实了不少！';
        }
      },
      {
        id: 'C',
        label: '分支 C：组织社员听课休整',
        hint: '全体社员体力 +25、士气 +10，为接下来的农忙蓄力。',
        apply(state) {
          state.villagers.forEach((v) => {
            v.stamina = Math.min(100, v.stamina + 25);
            v.sickTerms = 0;
          });
          state.morale = Math.min(100, state.morale + 10);
          return '全队社员既学了新农技又歇足了精神，干劲倍增！';
        }
      }
    ]
  },

  mangzhong_rush: {
    id: 'mangzhong_rush',
    type: '时代农事',
    title: '芒种双抢突击',
    speaker: '陈大柱（生产队长）',
    desc: '“芒种忙，麦上场，稻插秧！”金黄的麦浪翻涌，秧田里早稻也催着插播，全队迎来了全年最吃紧的双抢窗口。大柱队长敲响队部铜钟，征询全队打法！',
    choices: [
      {
        id: 'A',
        label: '分支 A：全员抢收抢播',
        hint: '所有已开垦在种农田生长进度 +18%、工分 +35；在岗社员体力 -14。',
        apply(state) {
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked' && t.cropId) {
              t.cropProgress = Math.min(100, t.cropProgress + 18);
            }
          });
          state.workpoints += 35;
          state.seasonWorkpoints += 35;
          state.villagers.forEach((v) => {
            if (v.assignedTileId && v.sickTerms <= 0) {
              v.stamina = Math.max(15, v.stamina - 14);
            }
          });
          return '全队挑灯夜战双抢突击！农田长势猛进 +18%，集体工分 +35，记得赛后安排疲劳社员轮休！';
        }
      },
      {
        id: 'B',
        label: '分支 B：稳扎稳打',
        hint: '全体社员体力 +10、全队士气 +6，从容衔接夏收夏种。',
        apply(state) {
          state.villagers.forEach((v) => {
            v.stamina = Math.min(100, v.stamina + 10);
          });
          state.morale = Math.min(100, state.morale + 6);
          return '全队分班轮作稳扎稳打，社员体力回升 +10、士气 +6，队伍士气稳健。';
        }
      }
    ]
  },

  summer_storm: {
    id: 'summer_storm',
    type: '突发警报',
    title: '大暑暴雨防霉护粮',
    speaker: '周老栓（老把式）',
    desc: '闷热伏天骤降倾盆暴雨！雨水顺着粮仓屋檐倾泻而下，若不及时防潮护粮，囤粮极易发潮霉变；与此同时田间沟渠也急需疏排积水。',
    choices: [
      {
        id: 'A',
        label: '分支 A：启用防潮粮库/油布抢护',
        hint: '若任一粮仓 ≥ Lv.2 或已研发「粮仓扩容防潮」，零粮损且士气 +8、工分 +20；否则损失口粮 45 斤、全员体力 -8。',
        apply(state) {
          const hasUpgradedGranary = state.tiles.some(
            (t) =>
              t.kind === 'granary' &&
              t.fog === 'unlocked' &&
              (((state.buildingLevels && state.buildingLevels[t.id]) || t.level || 1) >= 2)
          );
          const protectedGranary =
            hasUpgradedGranary ||
            (Array.isArray(state.techs) && state.techs.includes('granary_expand'));
          if (protectedGranary) {
            state.morale = Math.min(100, state.morale + 8);
            state.workpoints += 20;
            state.seasonWorkpoints += 20;
            return '防潮粮库经受住了特大暴雨考验！集体囤粮粒米未损，全队士气 +8、工分 +20！';
          }
          const lost = Math.min(state.grain, 45);
          state.grain = Math.max(0, state.grain - lost);
          state.villagers.forEach((v) => {
            v.stamina = Math.max(15, v.stamina - 8);
          });
          return `土坯老粮仓抵不住暴雨渗水，连夜盖油布抢救仍损失口粮 ${lost} 斤，社员体力 -8。尽快升级粮仓或研发防潮扩容！`;
        }
      },
      {
        id: 'B',
        label: '分支 B：开沟排水保田',
        hint: '口粮受损 35 斤，所有已开垦农田借暴雨蓄墒 +25。',
        apply(state) {
          const lost = Math.min(state.grain, 35);
          state.grain = Math.max(0, state.grain - lost);
          state.tiles.forEach((t) => {
            if (t.kind === 'field' && t.fog === 'unlocked') {
              t.moisture = Math.min(100, t.moisture + 25);
            }
          });
          return `全队冒雨开沟排涝并趁势蓄水，所有熟田墒情大涨 +25；粮仓略有渗潮损耗 ${lost} 斤。`;
        }
      }
    ]
  },

  supply_coop_support: {
    id: 'supply_coop_support',
    type: '支农互助',
    title: '供销社支农 · 铁犁下乡',
    speaker: '王铁柱（供销社支农员）',
    desc: '县供销社的支农马车摇着铃铛进了青禾村！车上满载新打的铁铧犁、草编蓑衣与豆饼肥，支农员热情询问咱们三小队当下最急需哪一头支援。',
    choices: [
      {
        id: 'A',
        label: '分支 A：申领新铁犁与修渠铁镐',
        hint: '若有在建工程则推进 25% 进度，并获得工分 +45、声望 +4。',
        apply(state) {
          const proj = Array.isArray(state.tiles)
            ? state.tiles.find((t) => t.fog === 'preview' && Number(t.projectRequired) > 0)
            : null;
          if (proj) {
            const cap = Math.max(proj.projectProgress || 0, proj.projectRequired - 5);
            proj.projectProgress = Math.min(cap, (proj.projectProgress || 0) + proj.projectRequired * 0.25);
          }
          state.workpoints = (Number(state.workpoints) || 0) + 45;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 45;
          state.reputation = Math.min(100, (Number(state.reputation) || 55) + 4);
          return proj
            ? '新铁犁与铁镐立竿见影！在建工程推进 25%，集体工分 +45、声望 +4！'
            : '领回一批锃亮的新铁犁与农具，备耕效率大增，工分 +45、声望 +4！';
        }
      },
      {
        id: 'B',
        label: '分支 B：换购豆饼肥与备荒口粮',
        hint: '获得农家肥 +3 份、集体口粮 +55 斤，充实底肥与粮仓储备。',
        apply(state) {
          const cap = Number(state.grainCap) || 2000;
          state.manure = (Number(state.manure) || 0) + 3;
          state.grain = Math.min(cap, (Number(state.grain) || 0) + 55);
          return '支农马车卸下豆饼肥与备荒口粮，农家肥 +3、余粮 +55 斤！';
        }
      },
      {
        id: 'C',
        label: '分支 C：配发新蓑衣草鞋改善劳保',
        hint: '全体社员体力 +16、全队士气 +7，风雨出工更踏实。',
        apply(state) {
          if (Array.isArray(state.villagers)) {
            state.villagers.forEach((v) => {
              v.stamina = Math.min(100, (Number(v.stamina) || 0) + 16);
            });
          }
          state.morale = Math.min(100, (Number(state.morale) || 76) + 7);
          return '社员们领到新草鞋与蓑衣笑逐颜开，全员体力 +16、全队士气 +7！';
        }
      }
    ]
  },

  neighbor_canal_aid: {
    id: 'neighbor_canal_aid',
    type: '互助事件',
    title: '邻队互助 · 借来龙骨水车',
    speaker: '赵满仓（二小队副队长）',
    desc: '隔壁二小队刚把自家高田灌透，听闻青禾村几块熟田地头偏旱，特意抬来两架龙骨水车前来搭把手，只盼农忙时两队照旧互助。',
    choices: [
      {
        id: 'A',
        label: '分支 A：全队合力踩水车灌透熟田',
        hint: '所有已开垦熟田墒情 +22、工分 +40、声望 +4；全体社员体力 -6。',
        apply(state) {
          if (Array.isArray(state.tiles)) {
            state.tiles.forEach((t) => {
              if (t.kind === 'field' && t.fog === 'unlocked') {
                t.moisture = Math.min(100, (Number(t.moisture) || 0) + 22);
              }
            });
          }
          if (Array.isArray(state.villagers)) {
            state.villagers.forEach((v) => {
              v.stamina = Math.max(15, (Number(v.stamina) || 50) - 6);
            });
          }
          state.workpoints = (Number(state.workpoints) || 0) + 40;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 40;
          state.reputation = Math.min(100, (Number(state.reputation) || 55) + 4);
          return '龙骨水车踩得哗哗响，清流引遍熟田！墒情 +22、工分 +40、声望 +4。';
        }
      },
      {
        id: 'B',
        label: '分支 B：备茶送粮致谢并借用半日',
        hint: '消耗集体口粮 35 斤，所有熟田墒情 +18、声望 +6，不耗社员体力。',
        apply(state) {
          const spent = Math.min(Number(state.grain) || 0, 35);
          state.grain = Math.max(0, (Number(state.grain) || 0) - spent);
          if (Array.isArray(state.tiles)) {
            state.tiles.forEach((t) => {
              if (t.kind === 'field' && t.fog === 'unlocked') {
                t.moisture = Math.min(100, (Number(t.moisture) || 0) + 18);
              }
            });
          }
          state.reputation = Math.min(100, (Number(state.reputation) || 55) + 6);
          return `备上粗茶与 ${spent} 斤口粮谢过二小队，熟田稳稳灌足墒情 +18，两队情谊更深！`;
        }
      },
      {
        id: 'C',
        label: '分支 C：请教修车木工手艺并清毛渠',
        hint: '获得农家肥 +2 份、工分 +30、士气 +5，稳步夯实田间水利。',
        apply(state) {
          state.manure = (Number(state.manure) || 0) + 2;
          state.workpoints = (Number(state.workpoints) || 0) + 30;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 30;
          state.morale = Math.min(100, (Number(state.morale) || 76) + 5);
          return '跟着邻队老师傅学会了修水车榫卯，顺手清出沟泥沤肥 +2、工分 +30、士气 +5！';
        }
      }
    ]
  },

  bamboo_rain_repair: {
    id: 'bamboo_rain_repair',
    type: '随机突发',
    title: '梅雨连阴 · 抢修草垛与排水沟',
    speaker: '周老栓（老把式）',
    desc: '江淮黄梅天连下三夜细雨，低洼田头渐生积水，晒场边的稻草垛与肥堆也快被雨水泡透。老把式披着蓑衣提灯敲响了队部门板！',
    choices: [
      {
        id: 'A',
        label: '分支 A：壮劳力雨夜抢挖田埂明沟',
        hint: '在岗社员体力 -8；全队熟田墒情保底 ≥ 65 且地力 +3，获得工分 +45。',
        apply(state) {
          if (Array.isArray(state.villagers)) {
            state.villagers.forEach((v) => {
              if (v.assignedTileId && (Number(v.sickTerms) || 0) <= 0) {
                v.stamina = Math.max(15, (Number(v.stamina) || 50) - 8);
              }
            });
          }
          if (Array.isArray(state.tiles)) {
            state.tiles.forEach((t) => {
              if (t.kind === 'field' && t.fog === 'unlocked') {
                t.moisture = Math.min(100, Math.max(Number(t.moisture) || 0, 65));
                t.fertility = Math.min(100, (Number(t.fertility) || 50) + 3);
              }
            });
          }
          state.workpoints = (Number(state.workpoints) || 0) + 45;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 45;
          return '明沟一通积水速排！熟田免受涝渍、地力 +3，全队记工分 +45！';
        }
      },
      {
        id: 'B',
        label: '分支 B：竹席草帘抢苫草垛与肥堆',
        hint: '保住 2 份农家肥，并获工分 +25、士气 +4，不耗社员体力。',
        apply(state) {
          state.manure = (Number(state.manure) || 0) + 2;
          state.workpoints = (Number(state.workpoints) || 0) + 25;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 25;
          state.morale = Math.min(100, (Number(state.morale) || 76) + 4);
          return '竹席苫得严严实实，稻草垛与堆肥丝毫未淋坏，农家肥 +2、工分 +25、士气 +4！';
        }
      },
      {
        id: 'C',
        label: '分支 C：烧姜汤干粮稳住伙房并清沟',
        hint: '消耗口粮 25 斤，全体社员体力 +12、士气 +6，熟田地力 +2。',
        apply(state) {
          const spent = Math.min(Number(state.grain) || 0, 25);
          state.grain = Math.max(0, (Number(state.grain) || 0) - spent);
          if (Array.isArray(state.villagers)) {
            state.villagers.forEach((v) => {
              v.stamina = Math.min(100, (Number(v.stamina) || 0) + 12);
            });
          }
          if (Array.isArray(state.tiles)) {
            state.tiles.forEach((t) => {
              if (t.kind === 'field' && t.fog === 'unlocked') {
                t.fertility = Math.min(100, (Number(t.fertility) || 50) + 2);
              }
            });
          }
          state.morale = Math.min(100, (Number(state.morale) || 76) + 6);
          return `一碗热姜汤配 ${spent} 斤干粮驱走梅雨寒气，全员体力 +12、士气 +6，沟渠也顺手清净！`;
        }
      }
    ]
  },

  autumn_tea_fair: {
    id: 'autumn_tea_fair',
    type: '时代农事',
    title: '金秋农副集市 · 公社交流会',
    speaker: '陈大柱（生产队长）',
    desc: '秋高气爽，公社在镇口老槐树下办起了金秋农副物资交流会！各队摆出新稻、豆饼、竹箩筐和江淮粗茶互通有无，青禾村也分到了临街好摊位。',
    choices: [
      {
        id: 'A',
        label: '分支 A：展出新粮与竹编土产打招牌',
        hint: '获得工分 +60、声望 +6、士气 +4，扬名公社金秋交流会。',
        apply(state) {
          state.workpoints = (Number(state.workpoints) || 0) + 60;
          state.seasonWorkpoints = (Number(state.seasonWorkpoints) || 0) + 60;
          state.reputation = Math.min(100, (Number(state.reputation) || 55) + 6);
          state.morale = Math.min(100, (Number(state.morale) || 76) + 4);
          return '青禾村的新稻与竹编摊位围满社员，赢得满堂喝彩！工分 +60、声望 +6、士气 +4。';
        }
      },
      {
        id: 'B',
        label: '分支 B：以工换物补足冬备口粮与底肥',
        hint: '获得集体口粮 +70 斤、农家肥 +2 份，为秋播冬藏充实家底。',
        apply(state) {
          const cap = Number(state.grainCap) || 2000;
          state.grain = Math.min(cap, (Number(state.grain) || 0) + 70);
          state.manure = (Number(state.manure) || 0) + 2;
          return '赶集换回实打实的余粮 +70 斤与农家肥 +2 份，越冬仓底更踏实！';
        }
      },
      {
        id: 'C',
        label: '分支 C：置办红糖粗茶慰劳全队社员',
        hint: '全体社员体力 +20、士气 +9，病休社员提前康复归队。',
        apply(state) {
          if (Array.isArray(state.villagers)) {
            state.villagers.forEach((v) => {
              v.stamina = Math.min(100, (Number(v.stamina) || 0) + 20);
              v.sickTerms = 0;
            });
          }
          state.morale = Math.min(100, (Number(state.morale) || 76) + 9);
          return '大伙喝着热茶吃着红糖糕欢声笑语，全员体力 +20、士气 +9，病号全数康复！';
        }
      }
    ]
  }
};
