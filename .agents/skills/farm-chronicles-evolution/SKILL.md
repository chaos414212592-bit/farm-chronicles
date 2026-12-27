---
name: farm-chronicles-evolution
description: 青禾村编年史（Farm Chronicles）双环自进化任务规划与执行 SOP。当用户说「跑一轮自进化」「持续进化 N 轮」「启动自进化规划」「自进化」「进化一轮」，或配合 `/goal`、`/teamwork` 要求自动体检、多视角提案竞标、UCB 调度并发开发、硬门禁验收与权重自学习时激活。Dual-loop self-evolving task planning and execution SOP for Farm Chronicles (run an evolution round, multi-round autonomous game evolution, 4-perspective bidding, UCB scheduling, fitness gating, and reflection).
---

# 青禾村编年史 · 双环自进化任务规划系统（方案二 SOP）

本技能定义了 **Farm Chronicles（青禾村编年史）** 的**双环自进化任务规划与执行标准操作流程（SOP）**：

- **内环（执行闭环）**：基线体检 → 4 视角只读评审提案竞标 → UCB1 探索/利用调度与文件隔离拆分 → 并发开发与统一接线 → 单测 / 构建 / 四维适应度硬门禁验收。
- **外环（元进化闭环）**：根据验收结果（`ACCEPT` / `REGRESS`）与分项得分变化，通过 **UCB1 + 指数遗忘** 动态调整 4 个评审视角的调度权重（`evolution/policy.json`），将成败经验沉淀为可执行的防呆护栏（`evolution/lessons.md`），并刷新交互式演进看板（`evolution/dashboard.html`）。

> **适用触发场景**：用户请求「跑一轮自进化」「持续进化 N 轮」「启动自进化规划」「跑一个进化循环」，或与 `/goal`、`/teamwork` 组合进行自主持续迭代。

---

## 核心铁律（全程不可违反）

1. **严禁伪造评测与跳过门禁**：四维适应度分数必须由真实引擎无头跑局与真实构建/测试结果产出，严禁手工篡改 `metrics-history.jsonl` 或跳过 `npm test && npm run build`。
2. **严格文件隔离**：任何并行工位绝不同时编辑同一文件；`src/ui/app.js`、`src/engine/simulation.js`、`src/data/initialState.js`、`src/styles/main.css`、`package.json` 等高频共享接线文件统一由 coordinator 收口修改。
3. **先立回滚点再动代码**：每轮进入开发前必须记录 `BASE_SHA=$(git rev-parse HEAD)`；一旦硬门禁不通过且不可在当轮干净修复，立即回滚业务代码并保留反思记忆。
4. **只读评审与执行分离**：Step 2 的 4 位视角评审员为严格只读角色，不得修改代码；Step 4 的执行工位不得擅自 `git commit` 或 `git push`。
5. **连续失败熔断**：在「持续进化 N 轮」模式下，若**连续 2 轮**触发 `REGRESS`，必须自动熔断停止，向用户汇报根因与建议，避免无效消耗。

---

## 标准执行流程（Step 0 → Step 7）

按以下 8 个步骤严格顺序执行。若用户要求「持续进化 N 轮」，将 Step 0 → Step 7 作为一轮循环，最多执行 N 轮，并在每轮结束后检查熔断条件与人工验收节点。

### Step 0 · 读记忆（Load Memory & Guardrails）

在提出任何改动之前，先读取以下 3 份持久化记忆文件：

1. `evolution/policy.json`：读取当前轮次 `round`、人工验收间隔 `humanCheckpointEvery`（默认 `3`）、探索比例 `exploreRatio`（默认 `0.25`）、防回归护栏 `guardrails`（`maxDimensionDrop` 默认 `3.0`、`minTotalDelta` 默认 `0`、`requireAllTestsPass: true`）以及 4 视角权重快照。
2. `evolution/lessons.md`：通读**全部历史防呆护栏**，并将其注入后续评审与执行工位的 brief 中（例如：Three.js WebGL 严禁使用 `MeshPhysicalMaterial.transmission`、保持 `shadowMap.autoUpdate = false`、共享人物资源 `sharedVillagerGeo`/`sharedVillagerMat` 防误释放、旧档 `ensure*State` 须位于 `settleOffline` 之前、浏览器实拍用 `goto` 而非 `reload` 等）。
3. `evolution/backlog.json`：掌握现存候选任务池、状态分布与历史失败重试标记。

同时检查 `git status -s`：确保当前工作区没有未处理的残留业务脏改动，必要时先向用户确认或安全清理。

---

### Step 1 · 基线体检（Baseline Fitness Evaluation & Visual Audit）

1. **运行基线评测并记档**：
   ```bash
   npm run evo:eval -- --record
   ```
   获取最新四维适应度得分与自动诊断 `findings`（同时写入 `evolution/latest-eval.json` 并追加至 `evolution/metrics-history.jsonl`）：
   - `gameplay_balance`（满分 30）：3 策略无头 AI（`steady` / `expander` / `casual`）多粒种子 14 年真实跑局统计（通关率、理想通关年份区间、返销粮率、加工/订单/自动化/村容/故事/农谚/特长系统激活率）。
   - `engineering_perf`（满分 25）：单测状态、生产包体积与单 chunk 500 KB 红线、gzip 估算与模块健康度。
   - `visual_ux`（满分 25）：3D/CSS 静态健检 + 实拍审计分（若存在 `evolution/visual-audit.json`）。
   - `content_depth`（满分 20）：建筑蓝图、作物、订单、特长、社员、故事、农谚盛事、科技与传承天赋丰度。

2. **实拍审计判定（Visual Audit Check）**：
   检查 `evolution/visual-audit.json`：若该文件**缺失**、或**距上次实拍已超过 2 轮**、或**上一轮改动涉及 UI / CSS / 3D 渲染与动画**，则执行一次实拍审计：
   - 先运行 `npm run build`，再以守护进程启动本地预览 `npm run preview`（监听 `http://localhost:4173`）。
   - 派发 `browser` 子代理打开预览页（刷新页面务必使用 `goto` 而非 `reload`），检查：
     - 桌面端与移动端视口布局、顶部栏/抽屉弹窗是否与 3D 悬浮标签穿帮重叠；
     - 3D 地形、水系、建筑台基、树冠、社员蒙皮与阴影是否正常、有无明显掉帧或白块；
     - 控制台是否存在 `console.error` 或未捕获异常。
   - 将实拍客观评分、问题清单与截图路径写入 `evolution/visual-audit.json`（建议字段：`{ updatedAt, round, score, maxScore, checks, issues, screenshots }`）。
   - 关闭临时预览进程，重新运行 `npm run evo:eval -- --record` 使基线体检纳入最新实拍分。

---

### Step 2 · 多视角提案竞标（4 视角只读评审团）

并发派发 **4 个只读评审工位**（使用 subagent 或 `/teamwork` swarm 工位，**严格禁止修改仓库任何文件**），分别基于 `evolution/latest-eval.json`、`evolution/visual-audit.json`、`evolution/lessons.md`、对应策划文档与源码提出改进提案：

| 评审工位名 | 对应视角 (`perspective`) | 必读范围与审阅重点 |
| :--- | :--- | :--- |
| `balance-reviewer` | `balance`（数值与系统策划） | `latest-eval.json` 的 `botSummary`/`findings`、`src/engine/`、`src/data/`、`docs/03-经济循环与数值框架.md`；关注通关曲线、资源闭环、冷门系统利用率与数值死锁。 |
| `player-reviewer` | `player`（休闲玩家体验与留存） | `src/ui/`、`docs/04-UI架构与三代传承叙事.md`、`docs/05-第一阶段MVP开发细案.md`；关注前 5 分钟爽感、目标引导、情绪反馈、离线托管与中长线留存。 |
| `visual-reviewer` | `visual`（3D 美术、动画与 UI 手感） | `src/world3d/`、`src/styles/`、`evolution/visual-audit.json`、`docs/06-3D建模与大世界美术规范.md`；关注实拍瑕疵、微缩沙盘生活感、弹窗遮挡与触控流畅度。 |
| `perf-reviewer` | `perf`（工程性能与首屏加载） | `dist/` 产物体积、`vite.config.js`、`src/world3d/Engine3D.js`、`tests/`；关注主包拆包、Draw Call / LOD、纹理内存释放与单测覆盖率。 |

**提案输出规范**：每位评审员输出 **2–3 条**结构化 JSON 提案（建议包含至少 1 条稳健改进 `exploit` 和视情况 1 条创新探索 `explore`）：

```json
[
  {
    "id": "perf-split-interior-chunks",
    "title": "按需动态拆分 InteriorScenes 与社员名录独立 chunk",
    "perspective": "perf",
    "kind": "exploit",
    "severity": "high",
    "expectedGain": 4.5,
    "riskCost": 1.4,
    "filesHint": ["vite.config.js", "src/world3d/Engine3D.js"],
    "rationale": "当前 dist 主包超 500 KB 红线，动态 import 室内场景可显著降低首屏负载",
    "acceptanceCriteria": "vite build 单 chunk 体积明显下降，室内切换功能与全部单测通过"
  }
]
```

**合入提案池**：将 4 位评审员的 JSON 数组合并保存到临时文件（如 `/tmp/evo-bids.json`），运行竞标合入命令：

```bash
npm run evo:bid -- --file /tmp/evo-bids.json
```

该命令会自动按 `id` 或归一化标题去重；被多个视角共同提名的提案会自动累加 `consensusCount` 并提高优先级。

---

### Step 3 · UCB 调度与并发拆分（UCB Scheduling & Parallel Partitioning）

1. **运行 UCB1 调度器生成本轮任务包**：
   ```bash
   npm run evo:plan
   ```
   （可按需传入 `--batch 3` 或 `--json`）。调度器将自动吸收 `latest-eval.json` 的新 `findings`，依据 `policy.json` 中的 4 视角 UCB1 权重执行 **约 80% Exploit + 20% Explore** 选包（默认每轮 3 条任务，含探索保底），并优先挑选 `filesHint` 互不冲突的并发组合，结果写入 `evolution/current-round.json`。

2. **审核并发文件隔离方案**：
   - 检查 `evolution/current-round.json` 中每条 `selected` 任务的 `filesHint` 与 `sequential` 标记。
   - 为每条任务划定清晰的**独占写入文件清单**；凡涉及多个任务共用入口（如 `src/ui/app.js`、`src/engine/simulation.js`、`src/styles/main.css`），一律拆分为「独立纯模块由工位编写 + 入口接线由 coordinator 统一收口」，避免并行覆盖。

3. **人工验收节点确认（`requiresHumanReview`）**：
   - 当 `plan` 输出 `requiresHumanReview === true`（默认每 3 轮触发一次）：
     - **交互式对话**：在执行本轮前（或本轮验收完成后）向用户展示最新实拍图、四维得分演进曲线、`evolution/dashboard.html` 与下一周期规划方向，等待用户确认或微调优先级后再继续下一周期。
     - **非交互 / `/goal` 无人值守模式**：仍完整生成实拍图与阶段里程碑报告，明确标记 `PENDING_HUMAN_REVIEW`；除非用户明确授权连续跨越检查点，否则在完成本轮验收汇报后停泊等待人工拍板。

---

### Step 4 · 安全执行（Guarded Parallel Execution）

1. **锁定回滚基线**：
   ```bash
   BASE_SHA=$(git rev-parse HEAD)
   echo "BASE_SHA=$BASE_SHA"
   ```
   妥善记录 `$BASE_SHA`，作为本轮任何不可恢复故障或指标回归时的唯一回滚锚点。

2. **并发派发执行工位（最多 4 并发）**：
   - 为 `evolution/current-round.json` 中互不冲突的任务各派 1 个执行工位（总数不超过 4 并发）。
   - 每个执行工位的任务书（brief）必须包含：
     - 任务目标、验收标准与关联的 `findings` / 策划上下文；
     - **独占可写文件清单**与**严禁触碰的共享文件清单**；
     - 从 `evolution/lessons.md` 提取的相关工程防呆护栏；
     - 要求补齐或更新对应单元测试，且**禁止自行 `git commit` / `git push`**。

3. **Coordinator 统一接线**：
   - 待所有执行工位汇报完成后，由 coordinator 统一完成 `src/ui/app.js`、`src/engine/simulation.js`、`src/data/initialState.js`、`src/styles/main.css` 等共享文件的接线与集成，检查导入路径、状态迁移顺序（`ensure*State` 必须在 `settleOffline` 之前）及清理无用临时文件。

---

### Step 5 · 硬门禁验收（Hard Quality Gate）

依次执行三道硬门禁检查：

```bash
npm test && npm run build && npm run evo:eval -- --compare
```

**判定 `verdict === 'ACCEPT'` 的全部充要条件**：
1. `npm test` 全部单元测试 100% 通过（`exit code 0`）；
2. `npm run build` 生产构建零错误完成；
3. `npm run evo:eval -- --compare` 输出 `verdict === 'ACCEPT'`，即：
   - `hardFail !== true`；
   - 四维中**没有任何一项**下跌超过 `guardrails.maxDimensionDrop`（默认 `3.0` 分）；
   - 总分变化 ≥ `guardrails.minTotalDelta`（默认 `0`）。

> 若首次运行发现轻微单测失败或构建报错，允许当轮定位修复（最多 2 次小修循环）后重跑完整门禁；若修改造成不可接受的回归或无法在当轮稳妥修复，果断判定 `REGRESS` 进入 Step 6 回滚分支。
> 若本轮改动涉及 UI / 3D，建议在门禁通过前后补充一次无头浏览器实拍复检，确保视觉与控制台零异常。

---

### Step 6 · 反思与自进化（Reflection, Weight Update & Ship / Rollback）

#### 分支 A：验收通过（`verdict === 'ACCEPT'`）

1. **持久化后测分数**：
   ```bash
   npm run evo:eval -- --record
   ```
   将本轮验收后的四维得分追加写入 `evolution/metrics-history.jsonl` 并更新 `evolution/latest-eval.json`。

2. **奖励对应视角权重并结算任务池**：
   ```bash
   npm run evo:commit -- --verdict ACCEPT --delta <totalDelta> --notes "<本轮核心改动摘要>" --lesson "<新沉淀的成功经验，可选>"
   ```
   自动更新 `evolution/policy.json`（提高贡献视角的 EWMA 收益与 `acceptedCount`）、将已完成任务标记为 `done`、追加 `evolution/rounds-log.jsonl`。

3. **刷新交互式演进看板**：
   ```bash
   npm run evo:report
   ```
   重新生成自包含宣纸朱红国风看板 `evolution/dashboard.html`。

4. **提交推送与同步试玩版**（仅在非禁推约束的正常自进化会话中执行）：
   - 将本轮业务改动与 `evolution/` 演进记录一并 `git commit` 并推送至 `main`；
   - 若仓库配置了 `gh-pages` 试玩版分支，将最新 `dist/` 构建产物同步更新至 `gh-pages`（切勿覆盖主分支历史，推送前先确认远程状态）。

#### 分支 B：门禁未通过（`verdict === 'REGRESS'` 或不可修复失败）

1. **先记下失败诊断与教训文本**（总分 delta、下跌维度、根因定位与未来避坑规则）。
2. **立即回滚业务代码至基线**：
   ```bash
   git reset --hard "$BASE_SHA"
   git clean -fd src tests docs
   ```
   （注意：**不要**清掉 `evolution/current-round.json` 或尚未提交的 `evolution/` 记忆文件。）
3. **扣减对应视角权重并写入反思记忆**：
   ```bash
   npm run evo:commit -- --verdict REGRESS --delta <totalDelta> --notes "<失败/回归原因摘要>" --lesson "<结构化防呆护栏，将持久化到 evolution/lessons.md>"
   ```
   自动惩罚对应视角的 `ewmaReward` 与 `reworkCount`、将失败任务标为 `blocked`/`retry` 并记录反思。
4. **刷新演进看板**：
   ```bash
   npm run evo:report
   ```
   按需仅提交 `evolution/` 目录的反思演进记录，让下一轮调度自动规避同类雷区。

---

### Step 7 · 汇报（Round Report & Next Preview）

向用户输出简明、结构化的本轮演进战报，必须包含：

1. **得分与门禁结论**：本轮 `Round N` 判定（`ACCEPT` / `REGRESS`）、总分 Before → After（`Δ`）及四维分项变化表。
2. **策略权重演进**：4 视角（`balance` / `player` / `visual` / `perf`）的最新 UCB 分数、EWMA 收益与累计胜率变化。
3. **交付物与文件链接**：本轮新增/修改的关键文件 clickable 链接、`evolution/dashboard.html` 看板路径、及实拍截图/构建状态。
4. **下一轮预告**：基于最新权重与待办池预估的下一轮焦点方向，以及距离下次人工验收节点（`humanCheckpointEvery`）的剩余轮次。

---

## 附：命令速查表

| 目的 | npm 脚本命令 | 等价 Node 命令 |
| :--- | :--- | :--- |
| 查看自进化总览状态 | `npm run evo:status` | `node scripts/evolution/plannerCli.mjs status` |
| 跑基线体检并记档 | `npm run evo:eval -- --record` | `node scripts/evolution/run-eval.mjs --record` |
| 与最新基线对比门禁 | `npm run evo:eval -- --compare` | `node scripts/evolution/run-eval.mjs --compare` |
| 合并多视角 JSON 提案 | `npm run evo:bid -- --file <path>` | `node scripts/evolution/plannerCli.mjs bid --file <path>` |
| 运行 UCB 调度生成任务包 | `npm run evo:plan` | `node scripts/evolution/plannerCli.mjs plan` |
| 结算本轮权重与反思 | `npm run evo:commit -- --verdict ACCEPT --delta 2.5 --notes "..."` | `node scripts/evolution/plannerCli.mjs commit-round ...` |
| 生成交互式演进看板 | `npm run evo:report` | `node scripts/evolution/reportHtml.mjs` |
