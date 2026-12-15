<p align="center">
  <img src="docs/cover.svg" alt="SpecAgent Lab · 中文多轮 Agent 评测与诊断工作台" width="100%">
</p>

<p align="center">
  <a href="#快速开始"><strong>快速开始</strong></a>　·　
  <a href="docs/experiment-report.md">实验报告</a>　·　
  <a href="docs/dataset.md">评测集</a>　·　
  <a href="docs/metric-design.md">判分标准</a>　·　
  <a href="#接入真实模型">接入模型</a>
</p>

**用户改了主意，Agent 还记得该忘掉什么吗？**

用同一组多轮对话比较模型和工具，逐轮核对用户要求、检索参数与回答。一次本地模拟中，严格检索让通过数从 **23/30** 变为 **24/30**。逐题对照，才看到它修复了 4 题，也让 3 题退化。

[![评测总览。切换实验组，查看分轮通过率、失败原因和耗时](docs/workspace.png)](docs/workspace.png)

## 快速开始

推荐 Node.js 24 和 pnpm 10.33.0。在仓库根目录运行以下命令。首次安装需要联网，之后可离线模拟，无需数据库或模型密钥。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 [本地工作台](http://localhost:3000)，首页会自动回放 30 道内部留出题。**点击机器人「小谱」**，它会带你查看这次对照中的一道退化题。想复核下面的耳机案例，可在「配对比较」中选择「客服改为远程值班」。

## 多过了 1 题，为什么要看 7 段对话？

> “头戴式不限定了，换成支持会议。”
>
> ——「客服改为远程值班」· `holdout-08` · 第 3 轮

用户要买一副舒适的耳机，预算 330 元。第三轮，他把头戴式换成了会议支持。

```diff
- 实际查询　≤ 330 元　舒适　会议　头戴式
+ 有效要求　≤ 330 元　舒适　会议
```

两版查询都残留了「头戴式」。模拟策略 Fast 直接采纳首项，原版恰好返回了合格的 OfficeTone NC，售价 199 元。严格版要求每个标签都命中，漏掉了这款耳机，导致 Agent 误判无解。

再看修复题「荒野长跑导航」`holdout-22`。用户要同时有地图和长续航的手表。原版推荐的 PacePilot 255 缺少地图标签，严格版拦住了这次误荐。

[![配对比较。按题查看修复与退化，选择具体案例回放工具证据](docs/paired.png)](docs/paired.png)

**该切换默认工具吗？** 在每组 120 轮对话中，严格版把无解时的正确判断从 2/8 提高到 8/8，有解时的正确选择却从 108/112 降到 100/112。三道退化题都残留了已被替换的条件。建议先修正条件更新逻辑，再用新题和真实模型复测。

以上为 Lab Sim 确定性模拟。按整题配对重采样 2,000 次，通过率差值为 +3.3 个百分点，95% 区间为 −13.3 至 +20.0 个百分点。样本不足以判断线上收益。[阅读完整实验报告 →](docs/experiment-report.md)

<details>
<summary><strong>复现实验与核对判分</strong></summary>

先回放耳机和手表这两题。你会看到两版工具都通过了 **1/2**，通过的却恰好是不同的题。

```sh
corepack pnpm run eval --split holdout --cases holdout-08,holdout-22 --models specagent/lab-sim-fast
```

再运行完整题集。CLI 默认只打印结果，加上 `--save` 可在「实验记录」中重新打开该批次。

```sh
corepack pnpm run eval --split dev
corepack pnpm run eval --split holdout --save
```

| 实验环节 | 可核查的设计 |
| --- | --- |
| [选题](docs/dataset.md) | 42 道中文四轮合成题。开发集 12 题，内部留出集 30 题，按商品品类隔离。新建实验默认使用开发集。 |
| [对照](src/lib/assessment/run.ts) | 最多两个模型 × 两版工具，按题轮换执行顺序。固定模型看工具差异，固定工具看模型差异。 |
| [判分](src/lib/assessment/grader.ts) | 从全目录独立计算合格商品，允许多解，核对报价、工具证据和无解判断。四轮全部通过才算完成一题。 |
| [复核](docs/metric-design.md) | 人工盲评与可选的模型评委单独评价解释质量，用混淆矩阵检查分歧。另看 P50、P95 和每成功任务成本。 |
| [导出](src/components/studio) | JSON 保留逐轮轨迹和评审记录，CSV 汇总各组表现。分享前请检查对话和评审备注。 |

</details>

## 接入真实模型

**远程调用会产生费用。** 每轮生成检索参数和最终决策各一次。每条完整会话共 8 次调用，启用评委再加 1 次。30 题 × 4 组含评委最多调用 1,080 次。建议先跑一道开发题，核对模型权限和实际费用。

- **工作台**　在「API 配置」保存 OpenAI 或 SiliconFlow 凭证，随后选择「新建实验 → 真实模型」。密钥存放在本机浏览器的 `localStorage`，请在可信环境使用。
- **命令行**　在当前终端设置对应的 `OPENAI_API_KEY` 或 `SILICONFLOW_API_KEY`。以下示例使用 OpenAI。

```sh
corepack pnpm run eval --provider openai --models gpt-4.1-mini --strategies original --cases dev-01 --save
```

<details>
<summary><strong>评委、计价与数据存储</strong></summary>

- `--judge <模型名>` 可指定同一供应商的独立评委。远程配置缺失会报错，评委失败单独标记。两家供应商适配器的协议测试使用离线响应。
- `--prices` 接收以模型 ID 为键的 JSON，每个值含 `input` 和 `output` 两项美元单价，单位为每百万 token。缺少价格或用量时成本留空，评委费用单列。
- 新版实验保存在服务端本地目录 `.specagent-lab/assessments/`，可用 `SPECAGENT_DATA_DIR` 指定其他可写目录。历史记录包含对话、候选和评审备注。当前面向可信本机，无账号隔离，公开部署前需补充访问控制和持久存储。

</details>

## 开发与验证

Next.js 16 · TypeScript · Vercel AI SDK

[评测引擎](src/lib/assessment) · [工作台](src/components/studio) · [流式 API](src/app/api/assessment) · [离线测试](tests) · [自动检查](.github/workflows/quality.yml)

```sh
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm test
corepack pnpm run build
```

修改[小谱插画](public/scout.svg)后，运行 `node scripts/brand-art.mjs` 同步生成 README 封面。

<details>
<summary><strong>经典工作流 · 60 题单代理与草稿校验对照</strong></summary>

保留 `/playground`、`/benchmark`、`/dashboard` 和 `/runs/[id]`。经典工作流使用独立的启发式得分，与商品任务通过率分开解读。运行全量离线检查时，`PARTIAL` 表示流程已验证，真实加速效果仍待测量。

```sh
corepack pnpm run verify:spec-workflow --all
```

[经典工作流复现说明](docs/legacy.md)

</details>

---

<p align="center">
  <a href="docs/product-requirement.md">产品设计</a>　·　
  <a href="docs/legacy.md">经典工作流</a>　·　
  <a href="docs/roadmap.md">下一轮实验</a>
</p>
