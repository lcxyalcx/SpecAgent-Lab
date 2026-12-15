# SpecAgent Lab

**中文多轮 Agent 评测与诊断工作台**　·　Next.js 16 / TypeScript / Vercel AI SDK

用户反复调整预算、替换要求或撤回限制时，Agent 能否给出有依据的结果？SpecAgent Lab 让你在同一批多轮任务上切换模型和检索策略，从总体通过率下钻到具体哪一轮、哪个条件出了问题。

[实验报告](docs/experiment-report.md) · [数据集与判分样例](docs/dataset.md) · [指标口径](docs/metric-design.md) · [经典工作流](docs/legacy.md)

![实验总览，30 道内部留出题的四组模拟回放](docs/workspace.png)

## 一次完整的评测

1. **选题**　42 道四轮合成题，开发集 12 题，内部留出集 30 题。按品类隔离。每轮独立标注预算、类别和必须满足的标签。
2. **实验**　选择一至两个模型和一至两套检索策略。原版允许部分匹配，改版要求全部匹配。按题轮换执行顺序。
3. **判分**　与全目录独立计算的合格集合比对，允许多解，核验真实报价、无解判断和工具证据。四轮都通过才记为一次任务成功。
4. **比较**　同题配对，列出修复、新增退化、无解误荐、配对区间、P50/P95 和每成功任务成本。
5. **诊断与盲评**　查看逐轮请求、返回候选、目标约束和失败原因。人工与可选模型评委单独评解释质量，用混淆矩阵检查分歧。导出 JSON 轨迹或 CSV 汇总。

一次本地模拟中，直接采纳首项的策略从 23/30 提升到 24/30。严格检索修复了 4 个任务，同时引入 3 个退化。切到自行核对标签的策略后，两版均为 24/30。[查看逐题证据和结论边界](docs/experiment-report.md)

## 本地启动

推荐 Node.js 24 和仓库固定的 pnpm 10.33.0。初次安装需联网，安装后可离线运行模拟评测。使用 Corepack 时运行以下命令。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 [localhost:3000](http://localhost:3000)。首页自动回放内部留出集。点击「配对比较」查看修复和退化，选择「客服改为远程值班」检查第三轮条件替换。点击「新建实验」默认从开发集开始。无需数据库和模型密钥。

### 命令行复现

```sh
corepack pnpm run eval --split dev
corepack pnpm run eval --split holdout --save
corepack pnpm run eval --cases dev-01 --models specagent/lab-sim-fast
corepack pnpm run verify:spec-workflow --all
```

新版 CLI 默认不写盘。加上 `--save` 后，在工作台「实验记录」可重新打开已保存的批次。旧版 60 题的验证脚本保留独立入口，`PARTIAL` 表示本地只验证流程，无法给出真实加速结论。

### 接入真实模型

工作台「API 配置」支持 OpenAI 和 SiliconFlow。密钥保存在本机浏览器的 localStorage，请使用可信的本地环境。新建实验时单独选择「真实模型」，核对题量、模型、计价和预计调用数。也可以先在 shell 中设置对应的 `OPENAI_API_KEY` 或 `SILICONFLOW_API_KEY`，再运行单题验证。

```sh
corepack pnpm run eval --provider openai --models gpt-4.1-mini --strategies original --cases dev-01 --save
```

- CLI 可设置 `--judge <模型名>`，同一供应商内选独立评委。可通过 `--prices` 传入按模型 ID 索引的 JSON，每个值为包含 `input` 和 `output` 的美元单价对象，单位为每百万 token。未提供价格时成本显示为空。
- 每轮固定两次生成，分别负责检索参数和最终决策。每条完整轨迹共 8 次，启用模型评委再加 1 次。30 题 × 4 组并开启评委最多 1,080 次调用。调用会产生实际费用。测试集、模型名和工具权限请先在小批次确认。
- 远程配置缺失会报错。评委失败单独标记。远程路径使用 SDK 离线替身做协议测试。仓库中的数字均来自本地模拟。
- 新版实验使用服务端本地文件，默认位置为 `.specagent-lab/assessments/`，可通过 `SPECAGENT_DATA_DIR` 指定可写持久目录。历史记录保留对话、候选和评审备注。当前面向可信本机，无账号隔离。公开部署前需补访问控制和持久存储。

## 工程检查

```sh
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm test
corepack pnpm run build
```

[自动检查](.github/workflows/quality.yml) 覆盖逐轮判分、策略对照、未来信息隔离、模拟回归、供应商 SDK 编解码与生产构建。

| 路径 | 作用 |
| --- | --- |
| [src/lib/assessment](src/lib/assessment) | 题集、判分、执行、统计与存储 |
| [src/components/studio](src/components/studio) | 实验台和人工评审 |
| [src/app/api/assessment](src/app/api/assessment) | 批次读取、流式实验、盲评提交 |
| [tests](tests) | 可离线执行的自动化测试 |

原有 `/playground`、`/benchmark`、`/dashboard` 和 `/runs/[id]` 保留，支持单代理与草稿校验流程。其启发式得分与新版任务通过率分开解读。详见[旧版复现说明](docs/legacy.md)。
