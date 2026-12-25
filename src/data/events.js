// 第一阶段时代事件、随机突发事件与软失败兜底事件库

export const STAGE1_EVENTS = {
  scripted_drought: {
    id: 'scripted_drought',
    type: '突发警报',
    title: '旱情吃紧 · 古渠告急',
    speaker: '周老栓（老把式）',
    desc: '小暑毒日头连晒半月，田埂都裂了口子！老把式蹲在地头抓起一把干土直叹气：“大柱队长，若不赶紧抽人疏通村东头的淤塞古渠、挑水抗旱，这一季主粮怕是要减产三成！”',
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
          return '全队顶着烈日担水浇地，田间旱情大为缓解！记得尽快派人疏通 C2 古渠治本。';
        }
      },
      {
        id: 'B',
        label: '分支 B：重点保主粮、放弃边缘地块',
        hint: '前两块熟田墒情 +25，社员体力 -6；边缘地块墒情 -12，劳力压力可控。',
        apply(state) {
          state.tiles.forEach((t) => {
            if (t.id === 'B1' || t.id === 'B2') {
              t.moisture = Math.min(100, t.moisture + 25);
            } else if (t.kind === 'field' && t.fog === 'unlocked') {
              t.moisture = Math.max(10, t.moisture - 12);
            }
          });
          state.villagers.forEach((v) => {
            v.stamina = Math.max(20, v.stamina - 6);
          });
          return '集中水源保住了核心主粮田，社员也保留了精力去抢修 C2 古渠。';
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
    desc: '公社大喇叭传来号召：“学大寨、修梯田，向荒山要粮！” 村西山地陡坡（D1）的轮廓已在晨雾中显现。全队该如何响应这场轰轰烈烈的修梯田大会战？',
    choices: [
      {
        id: 'A',
        label: '分支 A：全力响应、全队突击修筑',
        hint: '立即显露 D1 梯田带并直接推进 45% 工程进度，工分 +140、声望 +10；但口粮消耗 80 斤、全体体力 -14。',
        apply(state) {
          const d1 = state.tiles.find((t) => t.id === 'D1');
          if (d1 && d1.fog === 'shrouded') d1.fog = 'preview';
          if (d1 && d1.fog === 'preview') {
            d1.projectProgress = Math.min(d1.projectRequired - 10, d1.projectProgress + d1.projectRequired * 0.45);
          }
          state.grain = Math.max(0, state.grain - 80);
          state.villagers.forEach((v) => { v.stamina = Math.max(15, v.stamina - 14); });
          state.workpoints += 140;
          state.reputation = Math.min(100, state.reputation + 10);
          state.terraceEventDone = true;
          return '全队干劲冲天！D1 山地梯田已显露轮廓并突击推进近半工程，记得补派人手一举完工！';
        }
      },
      {
        id: 'B',
        label: '分支 B：兼顾生产、分批轮换修筑',
        hint: '显露 D1 梯田带并推进 20% 进度，工分 +70、声望 +4；口粮与体力保持平稳。',
        apply(state) {
          const d1 = state.tiles.find((t) => t.id === 'D1');
          if (d1 && d1.fog === 'shrouded') d1.fog = 'preview';
          if (d1 && d1.fog === 'preview') {
            d1.projectProgress = Math.min(d1.projectRequired - 10, d1.projectProgress + d1.projectRequired * 0.20);
          }
          state.workpoints += 70;
          state.reputation = Math.min(100, state.reputation + 4);
          state.terraceEventDone = true;
          return '稳扎稳打！既保住了口粮生产，也正式拉开了 D1 梯田改造的序幕。';
        }
      },
      {
        id: 'C',
        label: '分支 C：以保口粮为由暂缓申报',
        hint: '显露 D1 梯田带，不消耗口粮和体力，全队获得应急补贴 50 斤；但声望 -6。',
        apply(state) {
          const d1 = state.tiles.find((t) => t.id === 'D1');
          if (d1 && d1.fog === 'shrouded') d1.fog = 'preview';
          state.grain = Math.min(state.grainCap, state.grain + 50);
          state.reputation = Math.max(0, state.reputation - 6);
          state.terraceEventDone = true;
          return '暂缓了突击指标，口粮无虞，但公社评优声望略有受损；日后仍可随时派人改造 D1 梯田。';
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
        hint: '若 D2 试验田未修复则推进 40% 进度；若已修复则获得 120 工分与声望 +8。',
        apply(state) {
          const d2 = state.tiles.find((t) => t.id === 'D2');
          if (d2 && d2.fog !== 'unlocked') {
            d2.fog = 'preview';
            d2.projectProgress = Math.min(d2.projectRequired - 5, d2.projectProgress + d2.projectRequired * 0.4);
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
        hint: '若 A2 粮仓 ≥ Lv.2 或已研发「粮仓扩容防潮」，零粮损且士气 +8、工分 +20；否则损失口粮 45 斤、全员体力 -8。',
        apply(state) {
          const protectedGranary =
            (state.buildingLevels && state.buildingLevels.A2 >= 2) ||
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
          return `土坯老粮仓抵不住暴雨渗水，连夜盖油布抢救仍损失口粮 ${lost} 斤，社员体力 -8。尽快升级 A2 粮仓或研发防潮扩容！`;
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
  }
};
