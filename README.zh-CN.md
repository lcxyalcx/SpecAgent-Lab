# SpecAgent Lab · 多轮能力评测

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp;
  <a href="https://spec-agent-lab.vercel.app/#index">模型表现</a> ·
  <a href="https://spec-agent-lab.vercel.app/#dataset">任务库</a> ·
  <a href="https://spec-agent-lab.vercel.app/#method">评测方法</a> ·
  <a href="#quick-start">快速上手</a>
</p>

[![SpecAgent Lab 首页，比较模型的正确率、响应时间和费用](docs/zh-home.png)](https://spec-agent-lab.vercel.app/#index)

## News

**2026-12-20** · [4 款 OpenAI 模型及其组合](public/benchmark/openai-120.csv)已完成三套各 120 题的公开评测，[Luna → Sol 混合路由](https://spec-agent-lab.vercel.app/compare?run=hybrid&lang=zh&task=H004&repeat=2&team=luna-hybrid)在 [Hybrid 120](docs/zh/leaderboard.md) 的 360 次作答中答对 348 次（96.67%）。

**2026-12-20** · [并排回放同一道题](https://spec-agent-lab.vercel.app/compare?run=core)，逐轮查看兜底是否纠正了首答，以及重答增加的耗时和费用。

**2026-12-20** · [回放 Qwen 的 10 轮对话](https://spec-agent-lab.vercel.app/runs/routing-example)，查看[第 8 轮](https://spec-agent-lab.vercel.app/runs/routing-example#turn-8)的草稿通过复核后为什么仍因重复被拦下，以及大模型重答的耗时和成本。

**2026-12-20** · 在[评测中心](https://spec-agent-lab.vercel.app/suite)查看各题集的能力覆盖率，在[试用台](https://spec-agent-lab.vercel.app/playground)试答，再用[批量测试](https://spec-agent-lab.vercel.app/benchmark)和[评测结果](https://spec-agent-lab.vercel.app/dashboard)逐题对比得分、耗时和费用。

<details>
<summary>查看同题回放、运行详情、试用台和评测结果示例</summary>

[![Core 30 单模型和模型组合的同题回放](docs/zh-paired-replay.png)](https://spec-agent-lab.vercel.app/compare?run=core&lang=zh&task=holdout-03#turn-10)

从榜单、评测结果或运行详情进入同题回放。[Core 30](https://spec-agent-lab.vercel.app/compare?run=core) 可以逐轮查看十次选择。[Hybrid 120](https://spec-agent-lab.vercel.app/compare?run=hybrid&lang=zh&task=H004&repeat=2) 每次只要求模型给出最后的选择，可切换查看三次独立作答。橙色标出了已计入总耗时和总费用的兜底部分。Qwen 盲评为整段对话打分。Frontier 100 不公开题面和回答。

[![逐轮路由、耗时和成本单位，第 8 轮因回复重复触发大模型重答](docs/zh-run-details.png)](https://spec-agent-lab.vercel.app/runs/routing-example)

这次本地实测按[原报告](docs/zh/quality-routing.md)的权重折算成本。第 8 轮合计 1,729 毫秒、2,564 个成本单位，其中重答占 848 毫秒、1,285 个单位。本次记录未单独统计质检耗时。

[![试用台，可切换直接回答和起草与复核](docs/zh-playground.png)](https://spec-agent-lab.vercel.app/playground)

[![Lab Sim 示例，逐题比较两组得分并查看草稿处理分布](docs/zh-results.png)](https://spec-agent-lab.vercel.app/dashboard)

</details>

**2026-12-20** · [单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid)和[模型组合榜](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams)分别展示正确率、耗时与费用，展开[全部指标](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams&columns=all)可查看各档正确率和 95% 置信区间。

<details>
<summary>预览榜单和工作台</summary>

[![Hybrid 120 单模型榜](docs/zh-single-board.png)](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid)

[![Hybrid 120 模型组合榜，含兜底率](docs/zh-team-board.png)](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams)

[![示例报告，可切换逐轮与累计通过率](docs/zh-workspace.png)](https://spec-agent-lab.vercel.app/#overview)

</details>

<details>
<summary>往期更新</summary>

**2026-12-20** · [Hybrid 120](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid) 用 120 道新题对比单模型和[按难度分配、混合路由和自适应路由](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams#hybrid-comparison)，[报告](docs/zh/leaderboard.md)单列 L3 复核耗时和兜底开销。

**2026-12-20** · [Route 120](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive) 用 120 道新题对比单模型和[新旧路由](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams#adaptive-comparison)，[耗时与费用](docs/zh/leaderboard.md)均包含未采纳的首答和兜底调用。

**2026-12-20** · Graded 120 上线，按三档难度对比[单模型](https://spec-agent-lab.vercel.app/leaderboard?run=graded)和[模型组合](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams)，[Frontier 100](https://spec-agent-lab.vercel.app/leaderboard) 保留为头部模型的独立隐藏测试。

**2026-12-20** · Frontier 100 已复测 [12 个单模型](https://spec-agent-lab.vercel.app/leaderboard)和 [9 个模型组合](https://spec-agent-lab.vercel.app/leaderboard?board=teams)，新增[同厂商与跨厂商对照](https://spec-agent-lab.vercel.app/leaderboard?board=teams#vendor-comparison)。

</details>

<details>
<summary>数据、报告与复现</summary>

<p>
  <a href="public/benchmark/README.zh-CN.md">核心集与评测协议</a> ·
  <a href="docs/zh/core-30.md">真实模型对照报告</a> ·
  <a href="docs/zh/product-requirement.md">评测与决策</a> ·
  <a href="docs/zh/legacy.md">评测方法</a> ·
  <a href="docs/zh/p0-live-workflow.md">真实模型对照与复现</a> ·
  <a href="docs/zh/difficulty-routing.md">难度路由实验</a> ·
  <a href="docs/zh/quality-routing.md">质检路由三组对照</a> ·
  <a href="docs/zh/capability-routing.md">生成前判断与新题评测</a> ·
  <a href="src/lib/agents/draft-verifier-agent.ts">模型调用逻辑</a>
</p>

</details>

## 用户只改了一个条件，模型能选对另一款商品吗？

一位外派工程师需要轻便、长续航的笔记本。因为能远程连接工作站，他撤销了编程需求。第十轮，他说现场没网，要求恢复之前取消的条件。模型能记起这项要求，同时守住预算吗？再把「编程」换成「通勤」，正确的商品也会随之改变。

SpecAgent Lab 用八项能力标记 **102 道双语任务**。其中 **30 道核心题**来自已公开的购物留出集，每题有十轮参考答案和一道只改一个条件的对照题。大小模型看到相同的用户历史和商品目录，每个选择都能逐条核验。

[![点击能力覆盖矩阵中的单元格，查看对应题目与验收点](docs/zh-coverage.png)](https://spec-agent-lab.vercel.app/suite)

| 评测中心 | 可以验证什么 |
| --- | --- |
| [Graded 120 分级评测](https://spec-agent-lab.vercel.app/leaderboard?run=graded) | 120 道公开题中，有 103 道题出现单模型分歧，即八款模型中有的通过、有的未通过。可查看各模型每题答对几次，并按难度比较组合与兜底模型单独作答的正确率、耗时和用量。[实测报告与复算](docs/zh/leaderboard.md) |
| [单模型榜](https://spec-agent-lab.vercel.app/leaderboard) | 比较 GPT、GLM、Qwen 和 DeepSeek 的正确率。按题型或复测轮次查看分差，也可回到 [Frontier 32](https://spec-agent-lab.vercel.app/leaderboard?run=frontier) 核对公开题和答案。 |
| [模型组合榜](https://spec-agent-lab.vercel.app/leaderboard?board=teams) | 首答通过检查后能省多少次调用？点击组合名与兜底模型单独作答的结果对比，或查看 GLM 和 Qwen 交叉搭配的[实测报告](docs/zh/leaderboard.md)。 |
| [能力覆盖](https://spec-agent-lab.vercel.app/suite) | 按能力查找题目，核对当前条件、可接受的答案和对照题。搜索 `holdout-01` 即可查看上面的笔记本案例。 |
| [模型对比](https://spec-agent-lab.vercel.app/suite?view=profiles) | 查看 Qwen3 0.6B 和 4B 的实际回答和各项要求的通过率，结合配对置信区间比较质量、延迟和成本。 |
| [错误分析](https://spec-agent-lab.vercel.app/suite?view=failures) | 按错误类型与条件变化聚类，核对前后两轮证据，导出失败编号重跑。 |
| [人工盲评](https://spec-agent-lab.vercel.app/suite?view=judge) | 独立完成人工盲评，交换标注，查看分歧样本、混淆矩阵和 Cohen’s κ。 |
| [上线检查](https://spec-agent-lab.vercel.app/suite?view=release) | 对比两个模型或导入其他版本，查看修复、退化和试点条件。 |

**榜单中的两种输入方式有什么区别？** 在 Graded 120、Route 120 和 Hybrid 120 中，模型每次只需做出最后的选择。「逐轮要求」把商品表和历次要求一起发给模型，保留每次修改。「最终条件」由程序先合并修改、整理商品表，L2 题还会提前算好含运费的总价。混合路由只在 L2 使用最终条件，L1 和 L3 保留逐轮要求。

能力覆盖矩阵还包含规划和工具调用。核心集根据固定的用户历史为选品结果打分。下方的工作流评测另行记录开放式回答、工具调用、草稿校验和兜底开销。复现方法见[数据集说明与评测协议](public/benchmark/README.zh-CN.md)。

## 🧠 小模型先写，什么时候需要大模型校验？

一家三口计划去日本旅行。家长在第 4 轮定下总预算，第 6 轮又提出想让孩子在新干线上睡午觉。到了第 10 轮，家长问涨价时先砍掉哪一项。只看最近的消息，助手还能兼顾预算和孩子的作息吗？

题库中有 60 道工作流任务，覆盖旅行规划、客户服务、产品需求、数据分析和商品推荐。另有 42 道购物题用于检查检索和选品，核心 30 题包含在这 42 题中。

![任务库界面，按购物能力和应用场景选择任务](docs/zh-task-library.png)

## 🔀 一轮对话如何从草稿变成答复？

[执行器](src/lib/benchmark/runner.ts)逐轮向两组发送相同的用户消息。两组各自保留对话历史，都看不到后续问题。

- **单代理**每轮由大模型阅读截至当前的完整对话，直接作答。
- **草稿加校验**先让小模型读取本轮请求、上一条消息和[工作记忆](src/lib/agents/conversation.ts)，给出草稿、计划、自评置信度和预计要用的工具。

![在线协同流程。草稿可跳过校验、经大模型校验后采纳或由大模型改写。最终答复用于更新下一轮的工作记忆。](docs/zh/routing.svg)

**何时跳过校验？** [在线流程](src/lib/agents/draft-verifier-agent.ts)首轮一定送审。从第 2 轮起，如果小模型自评置信度至少为 0.88、预计无需工具，且草稿去掉首尾空白后至少有 120 个字符，系统就直接返回草稿。

**送审后会怎样？** 草稿预计要调用工具且已启用工具时，大模型直接进入可使用工具的改写步骤。其余草稿由大模型对照完整对话检查，采纳则原样返回，需要修改或拒绝时再生成最终答复。跳过校验和校验后采纳都会标记为「草稿已采纳」，可通过 `verifierEscalated` 区分。

**下一轮能记住什么？** 系统从本轮请求和最终答复中摘录片段，连同用过的工具名一起写入工作记忆。记忆最多保留 320 个字符，较早的预算约束可能被挤掉。回看[日本行程题](src/lib/benchmark/tasks.zh.ts)时，可以检查最后的取舍是否仍符合最初的预算。

<a name="quick-start"></a>

## 🧪 在本地试一题

推荐使用 Node.js 24 和 pnpm 10.33.0。[Lab Sim](src/lib/agents/lab-sim.ts) 用本地规则模拟回答和校验，无需密钥或数据库。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开[评测中心](http://localhost:3000/suite)，切换到中文即可查看内置的中文实测。另开一个终端运行以下命令，可以离线复算并导出版本化题集。

```sh
corepack pnpm suite --score public/benchmark/qwen-zh.json --report .specagent-lab/report-zh.json
corepack pnpm suite --locale zh --export .specagent-lab/core
```

### 体验智能体工作流

打开[日本亲子行程](http://localhost:3000/benchmark?task=travel-japan-family-rail)，在右上角切换到「中文」。选中「单代理」和「草稿加校验」，点击「开始批量测试」。

[![默认任务包的难度分布和预计运行轮次](docs/zh-batch-setup.png)](https://spec-agent-lab.vercel.app/benchmark)

勾选「保存运行记录」，完成后选择「查看批次报告」。在[评测结果](http://localhost:3000/dashboard)点击柱形固定一道题，切换得分、耗时、预估费用和 Tokens。点选环图中的某一类，查看对应轮次。筛出得分下降或耗时增加的题目后，可直接复测。

<details>
<summary>在命令行运行单题或全部工作流任务</summary>

```sh
corepack pnpm run verify:spec-workflow --tasks travel-japan-family-rail --locale zh
corepack pnpm run verify:spec-workflow --all --locale zh
corepack pnpm run verify:spec-workflow --all
```

命令行默认使用英文。`--all` 只运行工作流对照题。单独试跑下文的购物示例可用 `corepack pnpm run eval --cases dev-01 --locale zh`。

</details>

### 如何配置在线模型和裁判？

在 [API 设置](http://localhost:3000/#settings)选择服务商，再到[批量测试](http://localhost:3000/benchmark)展开「模型与评分」。两组共用同一款大模型，分别负责直接作答和校验。另选小模型起草，勾选「使用模型裁判」，用同一位裁判给两组评分。[模型预设](src/lib/ai/catalog.ts)列出了各角色的默认配置。

[裁判](src/lib/benchmark/evaluator.ts)会分别阅读两组的逐轮问答、评分标准和工具记录，只按当轮已知的要求评价回答。系统会隐藏模型名称、工作流标签、草稿和校验决定。若裁判调用失败，系统会记录原因并改用规则评分。

在线调用可能产生费用，请以服务商账单为准。密钥保存在浏览器的 `localStorage` 中，请在可信设备上使用。

## 🛒 助手说「没有合适的商品」，怎么核实？

在[显示器选购题](src/lib/assessment/cases.ts)里，用户先要求兼容 Mac，随后下调预算，又在第 4 轮撤回 Mac 要求。此时助手应删掉兼容性限制，保留 4K 和新的预算上限。

![购物判分流程。助手按对话检索并作答，判分器根据独立标注检查完整目录，再核对回答和检索证据。](docs/zh/shopping.svg)

检索结果为空，可能是助手多加了条件。[判分器](src/lib/assessment/grader.ts)会根据本轮标注独立查遍商品目录。推荐的商品须符合全部要求，出现在本轮候选中，且报价正确。只有整个目录都无解时，助手才能把商品编号留空，明确回答没有匹配项。

系统会单独标记检索条件有误或漏掉变更的轮次。这些标记用于排查原因，单凭标记不会判错。整道题要求每一轮都通过。

[工作流评测方法](docs/zh/legacy.md) · [购物题集设计](docs/zh/dataset.md) · [判分规则](docs/zh/metric-design.md) · [测试](tests) · [持续集成](.github/workflows/quality.yml)
