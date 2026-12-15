<p align="center"><img src="docs/cover.svg" width="100%" alt="SpecAgent Lab · 多轮智能体评测"></p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp;
  <a href="docs/zh/experiment-report.md">实验报告</a> ·
  <a href="docs/zh/dataset.md">题集设计</a> ·
  <a href="docs/zh/metric-design.md">判分方法</a>
</p>

## 用户改了主意，助手知道该忘掉什么吗？

SpecAgent Lab 把一段对话拆成四份可以核对的证据。用户提出了什么要求，助手提交了哪些检索条件，工具返回了什么，最后又推荐了哪件商品？

**总分只多了 1 题，结果却变了 7 题。** 在 30 道留出题上，严格检索修好了 4 题，也让 3 题退化。三道退化题里，用户都已经换了要求，助手却还拿着旧条件找商品。

[![每格代表一道题，可以逐题查看修复和退化原因](docs/zh-paired.png)](docs/zh/experiment-report.md)

## 本地运行

推荐 Node.js 24 和 pnpm 10.33.0。安装依赖后，不需要密钥或数据库即可运行两套任务。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开[任务库](http://localhost:3000)，点击右上角的 **中文**。首次打开默认为英文，浏览器会记住你的选择。两种语言各自运行对应的题目，购物实验和盲评记录按语言分别保存。

- **看一道退化题。** 打开「示例报告」，再点橙色小机器人「小谱」。第 3 轮会标出查询里多出来的条件。
- **比较两种检索方式。** 打开「替换条件」，预览一道题，点击「运行」。保持模型相同，选择原始检索和严格检索。
- **独立给回答打分。** 在「盲评」中，对照助手实际看到的商品，判断推荐理由是否可信。退出后再看评审分歧和严重误放。

[![按能力和领域浏览任务库](docs/zh-task-library.png)](docs/zh-task-library.png)

## 两套任务，分别回答两个问题

| 任务 | 关注的问题 | 判分方法 |
| --- | --- | --- |
| [购物助手](docs/zh/dataset.md) · 42 题 | 用户反复改要求，助手能否选对商品？ | 独立标注每轮有效条件，从完整目录计算合格商品。四轮都正确才算通过。 |
| [应用场景](docs/zh/legacy.md) · 60 题 | 引入校验环节，能在哪些任务上改善回答？ | 覆盖旅行、客服、产品需求、数据分析和商品推荐。分别看评分标准覆盖情况、工具错误和校验决策。 |

两种语言共用 **102 个任务编号**。购物题中有 12 道开发题和 30 道内部留出题。留出题已公开，根据报告调整方案后，需使用新题验证。

### 严格检索为什么漏掉了一副合适的耳机？

> 头戴式不限定了，换成支持会议。
>
> *客服改为远程值班 · `holdout-08` · 第 3 轮*

```diff
- 提交的查询    ≤ 330 元   舒适   会议   头戴式
+ 仍然有效的要求  ≤ 330 元   舒适   会议
```

原始检索允许部分匹配，仍能找到 199 元的 OfficeTone NC。严格检索要求命中每个标签，多出来的「头戴式」就把它挡在了结果之外。换到[手表案例](docs/zh/experiment-report.md)，同一条规则又拦住了一次错误推荐。

| 快速版 · 留出集 | 原始检索 | 严格检索 |
| --- | ---: | ---: |
| 整题通过 | 23/30 | 24/30 |
| 无解时判断正确 | 2/8 | 8/8 |
| 有解时选择正确 | 108/112 | 100/112 |

通过率提高了 **3.3 个百分点**，配对抽样得到的 95% 置信区间为 −13.3 至 +20.0 个百分点。**建议暂时保留两种检索方式**，先验证及时移除旧要求能否解决这三道退化题，同时保住已有的修复。

本次对照采用 Lab Sim 的两种确定性策略。快速版直接选第一项，均衡版逐项核对检索标签。本地耗时和用量均为估算值。[实验报告](docs/zh/experiment-report.md) · [评测概览](docs/zh-workspace.png)

## 复现实验

先跑耳机和手表这两题。两种检索方式都通过了 1 题，但通过的恰好是不同的题。

```sh
corepack pnpm run eval --locale zh --split holdout --cases holdout-08,holdout-22 --models specagent/lab-sim-fast
corepack pnpm run eval --locale zh --split dev
corepack pnpm run eval --locale zh --split holdout --save
corepack pnpm run eval --split holdout
corepack pnpm run verify:spec-workflow --all
```

使用 `--save` 保存购物实验，可在「实验记录」中打开。CSV 导出各组统计，JSON 保留逐轮证据。场景工作流在本地检查时返回 `PARTIAL`，加速效果需要在线测量。

<details>
<summary><strong>接入在线模型</strong></summary>

在「API 设置」中选择 OpenAI 或 SiliconFlow，然后打开「新建实验 → 调用模型」。每组每题最多调用模型 8 次，启用评审再增加 1 次。远程调用可能产生费用，建议先跑一道开发题。

工作台会把密钥存入浏览器的 `localStorage`，请在可信设备使用。命令行读取 `OPENAI_API_KEY` 或 `SILICONFLOW_API_KEY`。

```sh
corepack pnpm run eval --locale zh --provider openai --models gpt-4.1-mini --strategies original --cases dev-01 --save
```

通过 `--judge` 指定评审模型。用 `--prices` 传入 JSON，键为模型 ID，`input` 和 `output` 为每百万 token 的美元单价。缺少单价时不估算成本，评审费用另计。

购物实验默认存放在 `.specagent-lab/assessments`，可以用 `SPECAGENT_DATA_DIR` 指定目录。完整导出包含对话原文和评审备注，分享前请先检查。

</details>

[产品设计](docs/zh/product-requirement.md) · [下一轮实验](docs/zh/roadmap.md) · [评测引擎](src/lib/assessment) · [自动检查](.github/workflows/quality.yml)
