<p align="center"><img src="docs/zh/cover.svg" width="100%" alt="SpecAgent Lab 大小模型协同评测。对照大模型逐轮作答与小模型起草、大模型按需校验两种工作流。"></p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp;
  <a href="#quick-start">快速上手</a> ·
  <a href="docs/zh/legacy.md">评测方法</a> ·
  <a href="src/lib/agents/draft-verifier-agent.ts">模型调用逻辑</a>
</p>

## 🧠 小模型先写，什么时候值得请大模型出手？

给两组助手同样的四轮对话。**基线组**每轮都由大模型读完对话、直接作答。**协同组**先让小模型根据工作记忆和最近的消息起草，部分草稿可以直接采用，其余交给大模型通读上下文，再决定采纳、修改或重写。

SpecAgent Lab 用旅行规划、客户服务、产品需求、数据分析和商品推荐五类共 **60 道任务**，评估这种分工能否让用户少等一会儿、降低单次对话成本，同时守住回答质量。

## 🚄 四轮对话，只校验了两轮

一家三口准备去日本玩八天。前面还在聊行程，最后一轮，用户加上了预算上限。

| 轮次 | 用户需求（简述） | 协同组怎么处理 |
| --- | --- | --- |
| 1 | 从上海出发，想坐新干线，帮我们规划八天行程。 | 校验并修改 |
| 2 | 第一天晚上九点才到东京，第二天想晚点出门。 | 直接采用草稿 |
| 3 | 孩子想逛动物园，也不想每天换酒店。 | 直接采用草稿 |
| 4 | 总预算最多 2.5 万元，在京都的行程能不能缩短一天？ | 校验并修改，调用搜索和计算器 |

**跳过一半校验，大模型的调用次数就能减半吗？** 在[这道题的本地记录](http://localhost:3000/benchmark?task=travel-japan-family-rail)里，两次送审都需要修改。按[在线工作流](src/lib/agents/draft-verifier-agent.ts)执行同样的决策，大模型需要先后完成两次校验和两次改写，工具调用还可能增加生成轮次。

### 📊 有多少轮交给了校验模型？

中英文使用相同的 60 个任务编号。下表只统计协同组，每种语言各 240 轮。

| Lab Sim 本地路由 | 直接采用草稿 | 送交校验 | 校验介入率 |
| --- | ---: | ---: | ---: |
| 英文 | 74 | 166 | 69.2% |
| 中文 | 72 | 168 | 70.0% |

两组加起来，每种语言完成 **120 段对话、480 轮交互**。Lab Sim 用固定规则决定是否校验。本次结果为 `PARTIAL`，两组均已完整跑通。实际能提速多少、节省多少费用，还需要接入在线模型测量。

<a name="quick-start"></a>

## 🧪 跑一次对照实验

推荐 Node.js 24 和 pnpm 10.33.0。本地运行无需密钥或数据库。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run verify:spec-workflow --tasks travel-japan-family-rail
corepack pnpm run verify:spec-workflow --all
corepack pnpm dev
```

打开[日本亲子行程](http://localhost:3000/benchmark?task=travel-japan-family-rail)，在右上角切换到「中文」。同时选中「单代理」和「草稿加校验」，点击「开始批量测试」。打开保存的运行记录，可以看到第 4 轮调用计算器，把 25,000 元分摊到 8 天。上面的命令行检查使用英文题目。

### 怎样配出一组大小模型？

在 [API 设置](http://localhost:3000/#settings)中选择 **OpenAI**，再到[批量测试](http://localhost:3000/benchmark)展开「模型与评分」。[默认示例](src/lib/ai/catalog.ts)让 **Astra** 在基线组直接作答，在协同组负责校验。这样两组用的是同一款大模型，协同组由 **Luna** 起草，两组都交给 **Sol** 评分。

| 角色 | [OpenAI 模型 ID](https://developers.openai.com/api/docs/models) | 职责 |
| --- | --- | --- |
| 单代理 | `gpt-6.3-astra` | 在基线组逐轮作答，供对照 |
| 草稿模型 | `gpt-6-luna` | 起草答案，报告置信度，预判是否需要工具 |
| 校验模型 | `gpt-6.3-astra` | 复核送审的草稿，必要时改写并调用工具 |
| 裁判模型 | `gpt-6.2-sol` | 在隐藏工作流和模型名称后，分别评价两组的最终对话 |

勾选「使用模型裁判」，先用一道题确认模型访问权限。在线调用可能产生费用。工作台暂用通用费率估算这三款模型的成本，实际费用请以服务商账单为准。密钥保存在浏览器的 `localStorage`，请在可信设备上使用。

## 🔎 怎样判断协同方案值得上线？

- **先看哪些轮次省去了校验。** 在线工作流从第 2 轮起，才允许小模型直接作答。草稿需同时满足自报置信度 ≥ 0.88、预计无需工具、去掉首尾空白后至少 120 个字符。校验后原样采用也算草稿被采纳，因此要分开看**草稿采纳率**和**校验介入率**。
- **再看等待时间和回答质量。** [自动判定](src/lib/benchmark/verification.ts)要求同批在线对照完整、全部由模型裁判评分，且无回退和工具错误。整段对话和单轮的平均耗时都要下降，平均任务得分在 0 到 1 的量表上最多下降 0.03，才能获得 `PASS`。
- **最后单独算成本。** 即使通过了速度和质量检查，单次对话的费用仍可能上涨。上线前应固定题目重复测试，复查慢请求和得分下降的样本。这组对照同时改变了模型分工和上下文长度，若要判断各自贡献，需分别做对照。

<details>
<summary><strong>🛒 102 道任务里，另外 42 道测什么？</strong></summary>

[42 道购物题](docs/zh/dataset.md)单独评估用户改变要求后，助手能否更新检索条件、选对商品。判分器逐轮对照独立标注和完整商品目录。

快速版改用严格检索后，在留出集上从 **23/30 提升到 24/30**。逐题核对，发现 4 题修复、3 题退化。三道退化题都保留了用户已经替换的条件。[查看检索实验报告](docs/zh/experiment-report.md) · [判分方法](docs/zh/metric-design.md)

[![购物检索实验的逐题对照](docs/zh-paired.png)](docs/zh/experiment-report.md)

</details>

[任务库](docs/zh-task-library.png) · [工作流执行器](src/lib/benchmark/runner.ts) · [评分逻辑](src/lib/benchmark/evaluator.ts) · [测试](tests) · [持续集成](.github/workflows/quality.yml)
