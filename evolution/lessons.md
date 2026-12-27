# 青禾村编年史 · 自进化工程反思记忆库（Lessons Learned）

> 本文件由双环自进化系统持续维护。每轮启动前（Step 0）必须先阅读本文件并严格遵守所有硬约束；每当发生门禁回滚（`REGRESS`）、返工或人工验收纠偏时，由 `plannerCli.mjs commit-round` 自动追加新的教训条目。

---

## 一、已验证的工程硬约束（Immutable Guardrails）

1. **Three.js WebGL 严禁使用 `transmission`**
   - 任何 `MeshPhysicalMaterial` 严禁开启 `transmission > 0`（会触发额外全屏 FBO 透射 pass，在移动端和无头 Chromium 下极易引发帧率暴跌或离屏黑块）。
   - 水面、玻璃等半透效果一律使用 `transparent: true` + `opacity` + `roughness` + 季节环境色替代。

2. **保留 `renderer.shadowMap.autoUpdate = false`**
   - `src/world3d/Engine3D.js` 必须维持按需阴影更新（`shadowMap.autoUpdate = false`），仅在建筑增删、季节/光照切换或地形重绘时置 `shadowMap.needsUpdate = true`。
   - 严禁改回每帧自动重绘阴影贴图，防止 10× 地图（300×228m）Draw Call 与阴影渲染开销翻倍。

3. **共享人物材质 `sharedVillager*` 严禁被单实例清理时释放**
   - `src/world3d/VillagerModels3D.js` 中多社员复用的 `sharedVillager*` 材质与共享几何体属于场景级池化资源。
   - 销毁或重建单个社员 3D Mesh 时，严禁无差别遍历调用 `.dispose()` 释放共享材质/贴图，否则会导致其他存活社员瞬间变黑或 WebGL 报错。

4. **旧档迁移顺序：所有 `ensure*State` 必须在 `settleOffline` 之前**
   - 读档初始化（`src/ui/app.js` / `src/data/initialState.js`）必须先依次调用 `ensureOfflineState`、`ensureOrdersState`、`ensureSpecialtyState`、`ensureProcessingState`、`ensureAutomationState`、`ensureVillageScoreState`、`ensureLegacyState`、`ensureAlmanacState`、`ensureStoriesState`，**再**调用 `settleOffline(state)`。
   - 若顺序颠倒，旧档在离线追赶推进节气时会因缺失 P1/P2 子状态字段抛异常或静默丢失离线收益与故事/农谚结算。

5. **浏览器实拍审计必须用 `page.goto()` 而非 `page.reload()`**
   - 采集新构建或清档重置后的截图时，严禁仅依赖 `page.reload()`（易受 SPA 内存状态或浏览器缓存干扰拍出旧帧）。
   - 必须通过 `page.goto(url, { waitUntil: 'networkidle' })` 完整重新导航，并等待 3D 画布首帧渲染稳定后再截屏。

6. **多工位并发执行严格按文件隔离**
   - 并发派发工位（最多 4 路）时，必须依据任务的 `filesHint` 划分独占文件，严禁两个工位同时编辑同一文件。
   - 涉及高频共享接线文件（如 `src/ui/app.js`、`src/engine/simulation.js`、`src/ui/hudViews.js`、`src/styles/main.css`）的改动，若存在冲突必须标 `sequential: true` 串行执行或由 coordinator 统一收口接线。

7. **纯 ESM 工程与防递归测试约束**
   - 仓库采用纯 ESM（`"type": "module"`），单测命令为 `node --test tests/*.test.js`；提交任何改动前必须保证 `npm test` 100% 全绿且 `npm run build` 成功。
   - 自进化评测脚本在被单测调用或 CI 验跑时必须支持 `--skip-tests`，避免 `npm test` 内部再嵌套触发 `npm test` 导致死循环。

---

## 二、历轮自进化反思记录（Evolution Reflections Log）

> 以下条目由 `scripts/evolution/plannerCli.mjs commit-round` 按轮次自动追加。

- **Round 0（初始化基线）**：双环自进化规划系统初始化完成，载入 4 个评审视角（`balance` / `player` / `visual` / `perf`）、14 条青禾村真实种子任务与 7 条历史工程硬约束。

- **Round 1 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+3.93`，涉及任务：`evo-visual-01`(visual)、`evo-balance-01`(balance)、`evo-visual-03`(visual)）
  - Round 1 经验：浏览器 1280×720 实拍能第一时间抓到静态规则检不出的顶栏横向挤压问题；新增顶部功能按钮时须同步检查 1180–1400px 断点的 flex-shrink 与内边距；动态任务池单测应断言 >= 初始种子数而非写死等于 14。

- **Round 2 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+3.61`，涉及任务：`evo-player-04`(player)、`evo-perf-01`(perf)、`evo-visual-04`(visual)）
  - Round 2 经验：Vite 8 下通过 rolldownOptions.output.codeSplitting 将 three.core 与 three.module 双核分包即可彻底消除 >500KB 警告；将 initialState.js 归入 game-engine chunk 可避免 data↔engine 循环依赖。

- **Round 3 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+3.86`，涉及任务：`evo-balance-02`(balance)、`balance_order_inflation`(balance)、`evo-visual-06`(visual)）
  - Round 3 经验：无头 AI 数值调优须同步检查既有单测预算（如 simulation.test.js 1965 研发预算与 p1Systems.test.js 500 粮出货测例），并为热路径方法避免每 tick 全量重算以守住 6 局模拟 <2.5s 预算；自动加工与自动交单必须共享动态口粮留底线，否则极易把扩建期余粮抽穿。

- **Round 4 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.94`，涉及任务：`evo-player-01`(player)、`evo-visual-02`(visual)、`evo-player-03`(player)）
  - Round 4 经验：规划器每轮需先核销已从 latest-eval.json 消失的非种子自动体检项，避免重复占用 UCB 槽位；为 InstancedMesh 静态林木与施工灌木接入中性明亮水彩贴图 + setColorAt + matrixAutoUpdate=false 可在零增（甚至缩减）Draw Call 下显著提升画面质感。

- **Round 11 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.06`，涉及任务：`evo-perf-09`(perf)、`evo-player-11`(player)、`evo-player-10`(player)）
  - Vite 构建层 AST 级裁剪 Three.js 未使用子系统与 GLSL 死分支可安全释放 ~20KB gzip；新增 UI 样式应复用既有芯片/行类，在 130KB CSS 门禁边缘实现 +14B 零膨胀交付。

- **Round 12 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.03`，涉及任务：`evo-balance-05`(balance)、`evo-player-09`(player)、`evo-visual-11`(visual)）
  - 实拍审计能精准暴露移动端真机细节(button:hover优先级覆盖.p1-tab-btn.active、390px下.v-card按钮换行); 后续轮次须配合CSS/gzip瘦身把总量压回410KB以下。

- **Round 13 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.00`，涉及任务：`evo-perf-11`(perf)、`evo-perf-10`(perf)、`evo-balance-06`(balance)）
  - 合并跨文件重复CSS与清理死令牌可将样式压回121.5KB安全区；新增大型玩法(联产承包)须与共享几何/CSS/UI瘦身同轮并发才能在稳守总分同时持续扩充玩法深度。

- **Round 14 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.04`，涉及任务：`evo-perf-12`(perf)、`evo-perf-14`(perf)、`evo-player-12`(player)）
  - 将 UI 抽屉与引擎拆为 ui-sheets + game-engine 并配合无环单向依赖，可把入口 chunk 压降 77% 并进一步释放 Three.js 死代码树摇空间。

- **Round 15 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.00`，涉及任务：`evo-balance-08`(balance)、`evo-visual-12`(visual)、`evo-visual-10`(visual)）
  - 在视觉迭代轮次同步复用 buildingHelpers 共享几何池化 fieldMeshes，可在新增多种生态微动与 polygonOffset 的同时实现 world3d 净瘦身。

- **Round 16 · 2026-12-27 · ACCEPT（经验沉淀）**（总分变化 `+0.00`，涉及任务：`evo-player-13`(player)、`evo-perf-13`(perf)、`evo-balance-07`(balance)）
  - 六轮(R11-R16)连续 6/6 ACCEPT 验证了「特性迭代 + 同轮无损瘦身/分包」双轨并行的稳定性：在交付 18 项玩法/视觉/兼容增强并新增 50 条单测的同时，总 gzip 反降 10.65KB、CSS 降 7.61KB、最大 JS chunk 压降 42%。
