# 青禾村编年史 · 双环自进化系统使用指南

本目录存放 **Farm Chronicles（青禾村编年史）** 的「方案二：双环自进化任务规划系统」持久化状态、演进历史、工程防呆记忆与可视化看板。

- **内环（执行闭环）**：客观四维体检（无头 AI 跑局 + 构建/单测 + 视觉健检 + 内容丰度）→ 4 视角只读评审竞标 → UCB1 调度选包与文件隔离并发开发 → 硬门禁验收（单测全绿 + 构建成功 + 防回归门禁）。
- **外环（元进化闭环）**：根据每轮 `ACCEPT` / `REGRESS` 实际收益，用 **UCB1 + 指数遗忘** 动态调整 4 个评审视角权重，把成败经验沉淀进 `lessons.md`，持续降低返工率并刷新演进看板。

---

## 一、目录结构

```text
farm-chronicles/
├── .agents/skills/farm-chronicles-evolution/
│   └── SKILL.md                   # Antigravity 专属双环自进化可执行 SOP 技能
├── .github/workflows/
│   └── evolution-check.yml        # GitHub Actions 推送 / 手动 / 每周一心跳体检工作流
├── scripts/evolution/
│   ├── simBots.mjs                # 3 策略无头 AI 玩家模拟器（steady / expander / casual）
│   ├── evaluator.mjs              # 四维适应度评测引擎与防回归门禁对比器
│   ├── run-eval.mjs               # 体检 CLI（--record / --compare / --skip-tests / --json）
│   ├── banditPolicy.mjs           # 4 视角 UCB1 权重自学习、提案去重与 80/20 冲突规避选包
│   ├── plannerCli.mjs             # 规划 CLI（status / bid / plan / commit-round）
│   └── reportHtml.mjs             # 宣纸朱红国风单文件 HTML 演进看板生成器
└── evolution/
    ├── README.md                  # 本使用指南
    ├── policy.json                # UCB1 策略参数、4 视角权重、探索比例与防回归护栏
    ├── backlog.json               # 演进候选任务池（支持自动吸收体检发现与人工加需求）
    ├── lessons.md                 # 工程防呆护栏与历史反思记忆库（每轮 Step 0 必读）
    ├── latest-eval.json           # 最近一次四维适应度完整评测快照
    ├── current-round.json         # 本轮 UCB 调度选出的任务包与并发拆分方案
    ├── visual-audit.json          # 浏览器实拍视觉与交互审计记录（可选，定期更新）
    ├── metrics-history.jsonl      # 历次四维适应度历史曲线（JSONL 追加）
    ├── rounds-log.jsonl           # 历轮 ACCEPT / REGRESS 结算时间线（JSONL 追加）
    └── dashboard.html             # 自动生成的交互式单文件演进看板（双击即可本地打开）
```

---

## 二、常用 `npm run evo:*` 命令速查

| 命令 | 说明 | 常见参数示例 |
| :--- | :--- | :--- |
| `npm run evo:status` | 查看当前轮次、最新四维得分、4 视角 UCB 排名与下轮 Top 5 候选 | — |
| `npm run evo:eval` | 运行一次四维适应度体检（3 策略 AI 跑局 + 工程/视觉/内容打分） | `npm run evo:eval -- --record`（记入历史）<br>`npm run evo:eval -- --compare`（与基线门禁对比）<br>`npm run evo:eval -- --skip-tests --json`（CI 快速 JSON） |
| `npm run evo:bid` | 将多视角或人工 JSON 提案去重合入 `backlog.json` | `npm run evo:bid -- --file /tmp/bids.json`<br>`npm run evo:bid -- --from-eval` |
| `npm run evo:plan` | 吸收最新 `findings`，按 80/20 UCB 选出本轮无文件冲突任务包 | `npm run evo:plan -- --batch 3`<br>`npm run evo:plan -- --json` |
| `npm run evo:commit` | 结算本轮门禁结果，更新 4 视角权重、任务状态、`rounds-log.jsonl` 与 `lessons.md` | `npm run evo:commit -- --verdict ACCEPT --delta 2.4 --notes "完成主包拆包"`<br>`npm run evo:commit -- --verdict REGRESS --delta -1.8 --notes "视觉下跌" --lesson "避免修改..."` |
| `npm run evo:report` | 读取 `evolution/` 数据生成自包含交互看板 `evolution/dashboard.html` | `npm run evo:report -- --out /tmp/evo.html` |

> **等价直接调用**：若在 CI 或脚本中不走 npm script，可直接执行对应 Node 模块（如 `node scripts/evolution/run-eval.mjs --skip-tests`、`node scripts/evolution/reportHtml.mjs`）。

---

## 三、如何手动向 `backlog.json` 添加需求

你有两种方式把自己想做的新玩法、Bug 修复或视觉优化塞进自进化任务池：

### 方式 A：通过提案竞标命令导入（推荐，自动去重与规范化）

新建一个临时 JSON 文件（如 `/tmp/my-ideas.json`）：

```json
[
  {
    "id": "player-harvest-sound-fx",
    "title": "丰收收割与建筑落成增加轻柔 WebAudio 农事音效",
    "perspective": "player",
    "kind": "explore",
    "severity": "medium",
    "expectedGain": 3.0,
    "riskCost": 1.2,
    "filesHint": ["src/ui/soundFx.js", "src/ui/app.js"],
    "rationale": "提升开荒、收割、交付公社订单的即时爽感与情绪正反馈",
    "acceptanceCriteria": "默认静音开关可控，无音频权限报错，全部单测与构建通过"
  }
]
```

然后运行：

```bash
npm run evo:bid -- --file /tmp/my-ideas.json
```

### 方式 B：直接编辑 `evolution/backlog.json`

在 `items` 数组中按相同结构追加条目，字段含义如下：

- `id`：全局唯一短横线标识（如 `visual-rain-umbrella`）。
- `perspective`：归属视角，必须是 `balance` | `player` | `visual` | `perf` 之一。
- `kind`：
  - `exploit`（稳健利用）：修 Bug、校准数值、优化包体积、补齐短板；
  - `explore`（创新探索）：新机制、新表现力、新交互或下一阶段原型。
- `severity`：`high` | `medium` | `low`（影响优先级乘数）。
- `expectedGain` / `riskCost`：预估收益（1–10）与实现风险成本（0.5–5），调度器按性价比 `expectedGain / riskCost` 排序。
- `filesHint`：预计涉及的文件路径数组；调度器会据此避开文件冲突，确保多工位安全并发。
- `status`：新需求填 `"open"`（兼容 `"todo"`）；若希望暂时搁置可标 `"deferred"`。

---

## 四、如何调整 `policy.json` 的探索比例与验收节奏

直接编辑 `evolution/policy.json` 即可精细控制自进化的性格与安全边界：

```json
{
  "version": 1,
  "round": 0,
  "humanCheckpointEvery": 3,
  "exploreRatio": 0.25,
  "ucbC": 0.85,
  "guardrails": {
    "maxDimensionDrop": 3.0,
    "minTotalDelta": 0,
    "requireAllTestsPass": true
  }
}
```

| 参数 | 默认值 | 调整建议 |
| :--- | :---: | :--- |
| `exploreRatio` | `0.25` | 探索任务占比（对应约 80% Exploit + 20% Explore）。想加快推出新玩法/新视觉表现时可调至 `0.35–0.50`；冲刺稳定性与修 Bug 时可降为 `0.10–0.15`。 |
| `humanCheckpointEvery` | `3` | 每隔多少轮触发 `requiresHumanReview` 人工验收节点。设为 `1` 表示每轮都让你拍板；设为 `5` 适合夜间长跑连续进化。 |
| `ucbC` | `0.85` | UCB1 探索系数。调大（如 `1.2`）会更积极轮换久未调度的视角；调小（如 `0.4`）会更偏向持续押注历史胜率最高的视角。 |
| `guardrails.maxDimensionDrop` | `3.0` | 防刷分红线：四个维度中任意一维跌幅超过该值即判 `REGRESS` 并回滚。想严守零回退可收紧至 `1.5`。 |
| `guardrails.minTotalDelta` | `0` | 综合总分允许的最低净变化（`0` 表示总分不得倒退）。想要求每轮必须净涨分可设为 `0.5`。 |
| `guardrails.requireAllTestsPass` | `true` | 强烈建议保持 `true`，确保任何一轮都不会破坏已有单测。 |

> **如何重置某个视角的历史权重**：在 `policy.json` 的 `perspectives.<key>` 中将 `pulls`、`reworkCount`、`acceptedCount`、`revertedCount` 归零，并将 `ewmaReward` 恢复为 `1.0` 即可重新开始自学习。

---

## 五、如何用一句话或 `/goal`、`/teamwork` 驱动连续自进化

由于仓库已内置 Antigravity 技能 [`.agents/skills/farm-chronicles-evolution/SKILL.md`](../.agents/skills/farm-chronicles-evolution/SKILL.md)，你在对话中只需一句话即可自动按 Step 0 → Step 7 完整运行：

### 1. 跑单轮自进化（最常用）
> 「帮青禾村跑一轮自进化」
>
> 或：「启动自进化规划，先体检再挑一包最高性价比的任务落地验收」

### 2. 配合 `/goal` 持续进化 N 轮（无人值守长跑）
> 「`/goal` 连续进化 3 轮，重点优先处理性能拆包与视觉实拍问题；每轮严格过单测、构建与四维对比门禁，第 3 轮结束后刷新演进看板并把实拍图汇报给我」

### 3. 配合 `/teamwork` 多智能体并发评审与施工
> 「`/teamwork` 启动一轮青禾村自进化：并发派 4 个只读评审员出提案，UCB 选包后按文件隔离并行开发，验收通过后更新看板」

### 4. 查看演进看板与 CI 心跳
- **本地交互看板**：随时运行 `npm run evo:report`，在浏览器中打开 `evolution/dashboard.html` 即可查看四维雷达图、历轮分数折线、4 视角 UCB 权重与可筛选任务池（完全离线自包含，无需起服务）。
- **GitHub Actions 每周心跳**：每次推送到 `main` 或每周一 UTC 02:00，`.github/workflows/evolution-check.yml` 会自动执行单测、构建与四维体检，并在 Actions 的 Job Summary 中输出最新得分报表。
