# SpecAgent Lab 数据集说明与评测协议

[English](README.md) · [项目首页](../../README.zh-CN.md) · [实验报告](../../docs/zh/core-30.md)

## OpenAI 官方接口补测

[分配置 CSV](openai-120.csv) · [对照结果](../../docs/zh/leaderboard.md) · [路由与计价代码](../../scripts/hybrid/openai-plan.ts)

三套题均已公开。每套 120 题，L1、L2、L3 各 40 题，中英文各半。每种配置每题独立作答三次，按末轮答案精确匹配评分。GPT-6 Luna、GPT-6.1 Terra、GPT-6.2 Sol 和 GPT-6.3 Astra 使用官方 Chat Completions 接口，低推理强度，输出上限 1,536 token，最多并发 24 个任务。各配置独立请求首答，模型只收到由订单生成的输入。

| 题集 | OpenAI 逐次调用 | 合并榜单 | 逐题命中 |
| --- | --- | --- | --- |
| Graded 120 | [实录](graded-openai-observations.json) | [汇总](graded-expanded.json) | [次数](graded-expanded-items.json) |
| Route 120 | [实录](adaptive-openai-observations.json) | [汇总](adaptive-expanded.json) | [次数](adaptive-expanded-items.json) |
| Hybrid 120 | [实录](hybrid-openai-observations.json) | [汇总](hybrid-expanded.json) | [次数](hybrid-expanded-items.json) |

原始文件保留。每个 `*-expanded-observations.json` 包含首轮与补测记录。题集沿用首轮哈希，补测另用 `protocolHash` 核对模型名单、参数和单价。合并后的 `recordHash` 覆盖全部记录。无效选项清洗为 null，原始接口响应和请求 ID 不公开。

CSV 按全部调用计算耗时与[官方未缓存标准价](https://developers.openai.com/api/docs/pricing)。质检、兜底均已计入总量，平均开销以每组 360 次决策为分母。首答错误且重答正确计入 corrected，首答正确但重答错误计入 overturned。两家接口分批采集，延迟优先做同批次对照。

使用 Node 24 和锁定的依赖，在仓库根目录离线核验。

```sh
corepack pnpm suite:graded-expand
corepack pnpm suite:route-expand
corepack pnpm suite:hybrid-expand
corepack pnpm suite:openai-120-report
```

**重新请求会产生费用。** 在独立工作副本运行 `corepack pnpm suite:openai-120`，按隐藏提示输入密钥或设置进程级 `OPENAI_API_KEY`。采集器从本机 `.specagent-lab` 中的日志续跑，按最大输出和保守输入量逐次预留费用。Hybrid、Graded、Route 的本地上限分别为 4.50、6、9 美元。费用未知的中断请求保留预留额。Hybrid 先完成六组基础配置，再按预算加入两组 Astra 配置。完成后运行 `corepack pnpm suite:openai-120-export`，给上面四条校验命令分别追加 `--write`，即可更新副本中的结果。

## Hybrid 120 · 混合路由与 L3 质检

[评测协议](../../docs/hybrid-120-protocol.md) · [实测报告](../../docs/zh/leaderboard.md) · [质检与兜底明细](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams#hybrid-routes)

`hybrid-120-v1` 沿用 Graded 120 的结构，120 张新商品表均与 Graded 120、Route 120 和试跑样本去重。每档中英文各 20 题，含 4 道无解题。每种配置独立作答三轮，最终答案与正确编号或 NONE 完全一致且正常结束才得分。原始对话、精简和分档混合输入分别标注。L3 的确定性检查能验证本题型的最优解，仅用来决定是否重答。重答保留原文，另附一条固定复核提示。终答未经修正。

- [题目](hybrid-tasks.json)含原始、精简及 L3 重答输入、参考答案和采集参数。在线路由仅接收原始消息。
- [逐次记录](hybrid-observations.json)保存清洗后的选项、各阶段模型、用量、响应时间、总本地用时和其中的检查用时。无效输出为 null。
- [逐题命中数](hybrid-items.json)和[双榜与配对区间](hybrid.json)由下列命令离线重建。报告中的每次平均开销按决策总数分摊，兜底开销已包含在总耗时和总费用中。

```sh
corepack pnpm suite:hybrid-export
corepack pnpm suite:hybrid-report
git diff --exit-code -- public/benchmark
```

使用单独工作副本付费复测时，运行 `corepack pnpm suite:hybrid`，按提示输入并行科技密钥或设置 `PARATERA_API_KEY`。运行 `corepack pnpm suite:hybrid-report --from-journal` 会以新记录替换副本中的公开结果。

## Route 120 · 自适应路由对照

[分档结果](../../docs/zh/leaderboard.md) · [冻结协议](../../docs/route-120-protocol.md) · [单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive) · [组合榜](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams)

`route-120-v1` 沿用 Graded 120 的题型，使用新商品表。三个难度各 40 题，中英文各半，每档有 4 道无解题。四款模型、15 个配置各自独立作答三轮。按最终编号或正确的 NONE 精确计分。精简输入由程序根据对话计算当前条件，属于系统能力测试。四个保留原始对话的单模型条目可用于比较多轮理解能力。

- [题目与协议参数](adaptive-tasks.json)含原始对话、精简输入、参考答案、模型、采样设置和官方单价。采集时只向路由传入原始消息。
- [逐次记录](adaptive-observations.json)含两阶段调用、首答与兜底用量、时间、清洗后的选项和中断索引。无效输出存为 null。状态 0 表示未获得可用的 HTTP 响应。
- [逐题命中数](adaptive-items.json)和[分档统计](adaptive.json)可离线重建。每千次费用按各次调用的输入和输出分别计价，保留重试等待时间。中断未返回用量，无法计算该部分费用。

在仓库根目录执行以下命令即可离线复核。报告同时输出按题排除所有受中断影响样本的敏感性分析，正式排名保留全部 120 题。

```sh
corepack pnpm suite:route-export
corepack pnpm suite:route-report
git diff --exit-code -- public/benchmark
```

如需付费重跑，请在单独的工作副本中运行 `corepack pnpm suite:route`，按提示输入并行科技密钥或设置 `PARATERA_API_KEY`。完成后运行 `corepack pnpm suite:route-report --from-journal`，用本地采集记录替换该副本中的公开结果。

## Graded 120 · 公开分级题集

[单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=graded) · [组合榜](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams) · [冻结协议](../../docs/graded-120-protocol.md) · [实测结果](../../docs/zh/leaderboard.md)

每档 40 道采购题，中英文各 20 题，目录互不重复，每档 4 题无解。L1 从五件商品中选一件，第三轮重述生效条件。L2 从八件商品中选一件，跟踪六轮需求和店铺运费。L3 经过八轮修改，从两组各选一件，同店只收一次运费。每题最后一次修改都会改变正确答案。题面和答案公开，后续评测需注明模型可能接触过这些题目。

- [题面](graded-tasks.json)包含商品、改动前后的条件与答案、展示用的逐轮需求（`messages`）和实际调用输入（`input`）。只向模型发送 `input`。
- [记录](graded-observations.json)每次决策含一到两次调用。回答只保留去除首尾空白后形如商品编号的文本或 `NONE`，其余记为 null，计错。时间以毫秒计，兜底时累加两次调用。未核实单价时只报告用量。
- [逐题命中](graded-items.json)记录每个配置三次答对几次。单模型中至少一个答对两次及以上，同时有其他模型至多答对一次，即为分歧题。[汇总](graded.json)按全部决策计分，包含组合与单模型的配对差值。

离线复算依次运行 `corepack pnpm suite:graded-export`、`corepack pnpm suite:graded-report`。如需付费重新采集，请在不含本地采集记录的独立检出目录中使用并行科技密钥，运行 `corepack pnpm suite:graded`，再运行 `corepack pnpm suite:graded-report --from-journal`。后者将更新该目录的公开记录和成绩。参数不同的批次应分别保留。

## Frontier 100 · 隐藏测试集

[单模型榜](https://spec-agent-lab.vercel.app/leaderboard)和[模型组合榜](https://spec-agent-lab.vercel.app/leaderboard?board=teams)默认显示中英合计成绩。两种语言各有 50 道独立的跨店采购题。每题的最后一次变更都会改变最优选择。模型一次读完十轮用户要求，只提交最后的组合码，无解时回答 `NONE`。

| 设计 | 说明 |
| --- | --- |
| 任务规模 | 每题 4 组各 5 个选项，或 5 组各 4 个选项。满足约束前分别有 625、1,024 种组合。 |
| 最后一次变更 | 调整预算、交换价格与送达时间的优先级、收紧载荷、禁用一家店、恢复原条件，各 20 题。 |
| 校验 | [生成器](../../scripts/hidden/tasks.ts)随机生成新目录。[第二套程序](../../scripts/hidden/verify.ts)从可见题面重新求解第 9、10 轮，合计枚举 164,900 个组合。10 题最终无解。 |
| 计分 | 每题每次等权，正常结束且答案精确匹配得 1 分。截断计错。模型组合只评最终答案，计入首答与重答的时间和费用。 |

本批题面、金标与原始回答保存在本地。首次请求前已提交[协议与题集指纹](../../docs/frontier-100-protocol.md)。[匿名逐次记录](hidden-observations.json)保留分层标签、答题对错、每次调用的模型、耗时、token 数和结束状态。运行 `corepack pnpm suite:hidden-report` 可离线重算[双榜与统计区间](hidden.json)。公开数据支持复核排名，逐题复判须使用私有题集。详见[实测报告](../../docs/zh/leaderboard.md)。

### 同厂商与跨厂商对照

总榜有 12 个单模型和 9 个组合，每个配置完整作答三次。OpenAI 采用低推理强度。并行科技接口请求关闭思考，实际行为取决于模型实现。两批均请求最多 1,536 个输出 token。用量包含被替换的首答，未核实的价格记为缺失。首答触发重答的原因和回答无解的次数只发布汇总。

GLM-4.5-AirX 和 Qwen3.8-Flash 分别搭配 GLM-5.2 与 Qwen3.8-Max。比较对角线的同厂组合与另外两组跨厂组合，每侧 600 次决策。按整题保留四个配置和三次复测，得到正确率、兜底率、耗时和 token 用量差值的探索性区间。[组合对照](https://spec-agent-lab.vercel.app/leaderboard?board=teams#vendor-comparison) · [原 OpenAI 批次](hidden-openai.json)

同样四组搭配另测 30 道公开单件选购题的最后一轮，每题中英文各答三次。首答须正常结束并选中预算内的在售商品，否则触发兜底。最终按全部要求判分。用 [720 次决策记录](core-vendor-observations.json)重算 [Core 30 对照结果](core-vendor.json)时，每题的两种语言一起抽样。这部分成绩不计入 Frontier 100。

## Frontier 32 · 跨店组合采购

[单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=frontier&tasks=zh)和[模型组合榜](https://spec-agent-lab.vercel.app/leaderboard?board=teams&run=frontier&tasks=zh)保留 `frontier-32-v1` 独立实测。协议为 `bundle-low-v1`，推理强度 low，输出上限 1,536 token（含推理）。

32 道模拟订单各有十轮用户需求和一次单条件追加修改。三家店提供多组商品，每组恰选一项。每家店商品小计达门槛减免一次，再加该店费用一次。整套需同时满足总载荷、最慢到货时间、店铺与不兼容条件。按指定顺序比较价格与速度，仍并列时取组合码字典序最小者。按组号顺序只输出选项字母，无解返回 `NONE`。

| 语言 | 模型可见输入 | 金标 | 调用记录 |
| --- | --- | --- | --- |
| 中文 | [题面](frontier-inputs-zh.jsonl) | [答案](frontier-gold-zh.jsonl) | [实测](frontier-zh.json) |
| 英文 | [题面](frontier-inputs-en.jsonl) | [答案](frontier-gold-en.jsonl) | [实测](frontier-en.json) |

- 四档规模在过滤前分别有 27、64、256、625 个候选组合，每档 8 题。八个品类提供情境，计算结构相同，不能据此判断专业品类知识。中英文共享商品与约束。
- 默认权重为第 4 轮 20%、第 7 轮 30%、第 10 轮与改题双过 50%。原始通过率按 128 轮等权统计。时间和费用包含被替换的首答与兜底调用。详见[排名方法与配对结果](../../docs/zh/leaderboard.md)。
- [固定生成器](../../src/lib/suite/frontier.ts)仅按目录与可行集筛选题目，确保改题改变最优答案。[独立校验程序](../../tests/frontier-gold.test.ts)从模型可见文本出发核对全部组合。尚未经过独立人工审题。公开后适用于回归评测。
- 执行 `corepack pnpm suite:frontier-export` 重新生成题面与金标。执行 `corepack pnpm suite:frontier-report` 离线复核数据指纹并重算两种语言的成绩。

## Core 30 · 单件购物

这套公开回归题的版本为 `core-30-v1`。用户连续调整选购要求时，模型能否利用完整历史，从给定目录选出任一满足条件的商品，或在无解时明确拒绝推荐？

[Core 30 的 GPT-6 批次](../../docs/zh/leaderboard.md)采用 `sku-low-v2` 推理配置。[中文](current-zh.json)与[英文](current-en.json)记录保留完整决策中的每次调用，包括被替换的首答。运行 `corepack pnpm suite:rankings` 可离线校验并复算两份记录。下文介绍的原始协议 `sku-replay-v1` 与新配置共用题面与金标，两个批次分别排名。

## Challenge 30 与加权排名

[上一版榜单](https://spec-agent-lab.vercel.app/leaderboard?run=challenge&tasks=zh)给原主测 300 轮分配 20% 权重，进阶题第 3、5、8 轮共 90 项占 50%，进阶第 10 轮与改题组成的 30 组双过占 30%。每组两题都答对才得分。原主测的对照题仍可单独查看。支持网页自定义权重或切回[仅原主测](https://spec-agent-lab.vercel.app/leaderboard?tasks=zh&weights=core)。详见[计分方法与对照报告](../../docs/zh/leaderboard.md)。

独立发布的进阶题版本为 `challenge-30-v1`，协议为 `checkout-low-v1`。每题包含十轮用户需求和一次追加的单条件修改。[生成器](../../src/lib/suite/challenge.ts)固定 8 至 10 个报价、库存、到货时间、费用、满减与功能要求。按最新优先级选出唯一最优商品，无解时返回 `NONE`。两种语言共享合成数据，采用同一套采购流程。金标已通过独立程序复核，未经过独立人工审题。

| 语言 | 模型输入 | 金标 | 调用记录 |
| --- | --- | --- | --- |
| 中文 | [题面](challenge-inputs-zh.jsonl) | [答案](challenge-gold-zh.jsonl) | [实测](challenge-zh.json) |
| 英文 | [题面](challenge-inputs-en.jsonl) | [答案](challenge-gold-en.jsonl) | [实测](challenge-en.json) |

使用 `corepack pnpm suite:challenge-export` 重新生成输入和金标，使用 `corepack pnpm suite:weighted` 离线复算两套数据。[数据指纹](../../src/lib/suite/protocol.ts)沿用共用的输入和金标序列化方式，实际推理配置由输入文件与记录头指定，推理强度为 low，输出上限 512 token。下文介绍原始 Core 题集。

## 数据边界

- [能力索引](tasks-zh.jsonl)覆盖 102 道双语十轮题。60 道开放场景和 12 道目录开发题的标签描述设计意图。其余 30 道来自[商品题库](../../src/lib/assessment/cases.ts)的公开 `holdout` 分组，构成核心集。原始 ID 保留用于追溯。若要判断未见任务上的泛化，应另收新题并在推理前冻结规则。
- 题目、目录与条件标注均来自项目内的合成场景。新增对照由 AI 辅助编写，已做规则交叉核验，未开展独立人工金标审定。八个品类为笔记本电脑、耳机、软件、空气净化器、运动手表、婴儿车、床垫和扫地机。没有用户生产日志。中英文共享目标和商品，两个版本的观测有关联。
- [能力树](../../src/lib/suite/coverage.ts)按对话状态、任务执行、信息利用、决策能力分组。能力覆盖矩阵按不同题目计数，包含对照。画像按主序列回合计数。记忆和约束更新覆盖有历史的回合，指令遵循和证据约束覆盖整套主序列，数值推理要求存在标签匹配且价格达到或超过上限的商品，无解回合标注不确定性处理。多个切片重叠，同一成功率无法拆出独立原因。工具调用和规划在核心集里没有分数。
- 300 轮主测包括 19 轮无解。另有 30 个[单条件干预](../../src/lib/suite/dataset.ts)，分别在第十轮后追加一条更新，只调整预算、新增、撤销或替换一个要求。17 对由有解变无解，6 对反向变化，7 对改为其他商品。前后答案集合互斥。追加消息也增加了上下文长度，适合诊断条件变化，无法单独识别长度影响。

## 文件与评分

| 文件 | 内容 |
| --- | --- |
| [模型输入](inputs-zh.jsonl) | 每行一个 `id`、两条 `messages` 和解码参数。调用时移除 ID，加上模型名。 |
| [金标](gold-zh.jsonl) | 同一 ID 的生效条件、可接受 SKU 全集、验收点和能力。`variant=contrast` 的 `turn=10` 指锚点，输入多一条编辑指令。 |
| [清单](manifest-zh.jsonl) | 版本、语言、数量和 SHA-256。按固定顺序对每个输入与对应金标组成的二元组数组做紧凑 JSON 序列化后计算。 |
| [实测记录](qwen-zh.json) | 模型名、UTC 时间、全量数据指纹、两侧原始文本、耗时和 token。浏览器和 CLI 只接受已知 ID 并重新判分，拒绝重复样本及外部传入的分数。指纹用于检查数据一致性，模型和耗时仍依赖记录方。 |

每个回合重放截至当前的用户消息，提供该品类的全部 SKU、价格和本地化标签。两模型输入相同，不含前次回答、未来消息、能力标签或金标。只生成一次，无检索、重试、路由或自动补救。[判分器](../../src/lib/suite/protocol.ts)枚举价格不高于上限且覆盖全部标签的商品。去掉首尾空白后，必须精确返回集合内的一个 SKU。仅在集合为空时接受大写 `NONE`。超时或请求错误标为运行失败，计入失败且阻断准入。身份或计量响应结构异常会中止采集。

主指标是 300 轮通过率。对照单列第十轮和改题都答对的比例。逐项验收排除运行失败。误拒以有解回合为分母，误荐以无解回合为分母且只统计选中目录商品的情形。格式错误和目录外 SKU 单列。预算、标签合规以目录内选择为分母。当前答错但符合上一轮金标仅提示旧条件残留。系统按首要错误与条件变化分组，保留所有次要问题和证据。

## 复现

在仓库根目录使用 Node.js 24 和 pnpm 10.33.0。首次执行 `corepack pnpm install --frozen-lockfile`。以下命令无需模型和密钥。英文版改用 `en` 和 `qwen-en.json`。

```sh
corepack pnpm suite --locale zh --export .specagent-lab/core
corepack pnpm suite --score public/benchmark/qwen-zh.json --report .specagent-lab/report.json
corepack pnpm dev
```

[评测中心](http://localhost:3000/suite)按界面语言选择实测。浏览器校验使用 localhost 或 HTTPS。导入文件上限 5 MB。可复制[实测格式](qwen-zh.json)接入其他配对记录，每个 ID 必须包含 `small` 和 `large`。正数 `ms` 从本机 HTTP 请求前计至解析 JSON 完成，计量未知填 `null`。请求失败用 `runtime: true`、空答案、两项 token 均为 `null`。修改解码、提示、评分或题目后应更新协议或数据版本并重建清单。

**重新推理。** Windows Vulkan 环境将 [Qwen3 0.6B](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) 的 `Qwen3-0.6B-Q8_0.gguf` 和 [Qwen3 4B Instruct 2507](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) 的 `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` 放在模型目录，解压 [llama.cpp b13494](https://github.com/ggml-org/llama.cpp/releases/tag/b13494) Windows Vulkan x64 到其 `engine` 子目录。[启动器](../../scripts/run-local-p0.ps1)校验哈希、预热、关闭思考与提示缓存，最后关闭本次进程。按回合交替先后，温度 0、种子 42、最多 32 个输出 token。模型量化、硬件和推理实现会影响输出与延迟。

```powershell
powershell -File scripts/run-local-p0.ps1 -CoreSuite -ModelDir D:\models -SuiteLocale zh -SuiteOutput .specagent-lab/new.json
powershell -File scripts/run-local-p0.ps1 -CoreSuite -ModelDir D:\models -ProbeIds failed.json -SuiteOutput .specagent-lab/retry.json
```

也可使用本机已有的两个兼容聊天补全接口。别名须与服务实际返回的模型一致。`--ids failed.json` 可指定从失败归因页导出的非空 ID 字符串数组。子集只用于诊断。导入新旧版本时，同一模型角色在两次实验中应使用同一计价口径和硬件环境。

```sh
corepack pnpm suite --locale zh --small-port 18081 --large-port 18082 --small-model Qwen3-0.6B-Q8_0 --large-model Qwen3-4B-Instruct-2507-Q4_K_M --output .specagent-lab/new.json
corepack pnpm suite --score .specagent-lab/new.json --baseline public/benchmark/qwen-zh.json --candidate small --reference small --report .specagent-lab/diff.json
```

## 人工审查与准入

[历史单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=legacy&tasks=zh)另附[实测记录、推理配置和排名方法](../../docs/zh/leaderboard.md)。

[Judge Lab](http://localhost:3000/suite?view=judge) 默认无标注。两位评审使用独立浏览器配置和不同代号，选择相同评测。逐条核对匿名 A/B，提交后才能揭示该题模型与金标。相同回答沿用同一判定，严重错误需写证据。记录锁定在本地浏览器，导出 JSON 后在一处汇总。文件含代号、回答和备注，分享前检查隐私。界面盲化无法提供身份认证或防篡改保证。

一致性仅计算双方已评的共同样本。每对按两份模型回答统计，含重复文本，跳过运行失败对。对比对象可为另一评审或确定性判分器。展示混淆矩阵、直接一致率、Cohen’s κ 和严重错误检出。没有共同样本或期望一致率等于 1 时 κ 无定义。人工结论独立保留。

[分析方法](../../src/lib/suite/analysis.ts)按完整任务配对抽样 2,000 次，固定种子，取 2.5% 与 97.5% 分位数。主序列差值为候选减基线。相对成本为 `(输入 token + 4 × 输出 token) × 权重`，小模型 0.2、大模型 1，仅供情景分析。Pareto 前沿同时最大化通过率、最小化平均耗时与相对成本。第 3、5、7 轮后切大模型的策略复用已有观测，未测切换和兜底开销。

默认同批对比小模型和大模型。指定另一批基线后默认对比两批小模型。要求语言、数据指纹与协议一致，双方 330 个样本齐全且计量完整。建议试点还需通过率差的 95% 区间下界至少为零、对照双过数不降、所有样本无新增无解误荐，平均时延和相对成本同时降低。门槛为本项目的离线建议，不会触发部署。
