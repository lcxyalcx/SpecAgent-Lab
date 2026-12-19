# Core 30 榜单

[English](../leaderboard.md) · [单模型榜](https://spec-agent-lab.vercel.app/leaderboard?tasks=zh) · [模型组合榜](https://spec-agent-lab.vercel.app/leaderboard?board=teams&tasks=zh) · [数据集与协议](../../public/benchmark/README.zh-CN.md)

## GPT-6 系列 · sku-low-v2

2026-12-20 发布。本次实测覆盖 [OpenAI 的四款模型](https://developers.openai.com/api/docs/models)及三种双模型组合。[中文记录](../../public/benchmark/current-zh.json)与[英文记录](../../public/benchmark/current-en.json)均包含七种配置各自独立发起的请求。单模型与组合分榜，中文与英文分别排名。点击名称可查看各品类得分、逐轮题面、原始回答、耗时与用量。

计入兜底后，所有组合相对各自的第二款模型单独作答都节省了费用，平均耗时都变长了。中文 Luna → Astra 多答对 3 轮，英文 Luna → Sol 多答对 1 轮，两组的通过率差区间都包含零。英文 Luna → Terra 少答对 1 轮。两份记录共含 5,794 次调用，按标准单价估算约 3.57 美元。

### 中文单模型榜

| 名次 | 模型 | 主测 /300 | 双过 /30 | 平均耗时 ms | 美元/千轮 |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | GPT-6.3 Astra | 295 | 30 | 1522 | 2.2983 |
| 2 | GPT-6.1 Terra | 292 | 30 | 2006 | 0.4011 |
| 3 | GPT-6.2 Sol | 288 | 30 | 1267 | 0.5445 |
| 4 | GPT-6 Luna | 283 | 28 | 1456 | 0.0685 |

### 中文模型组合榜

| 名次 | 组合 | 主测 /300 | 双过 /30 | 兜底 /300 | 平均耗时 ms | 美元/千轮 | 通过率差及 95% 区间（百分点） | 耗时变化 | 费用变化 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Luna → Astra | 298 | 30 | 170 | 2315 | 1.5182 | +1.00 [0.00, +2.67] | +52.1% | -33.9% |
| 2 | Luna → Terra | 293 | 30 | 171 | 2379 | 0.3104 | +0.33 [-0.67, +1.33] | +18.6% | -22.6% |
| 3 | Luna → Sol | 290 | 29 | 169 | 2180 | 0.4051 | +0.67 [-0.67, +2.00] | +72.0% | -25.6% |

### 英文单模型榜

| 名次 | 模型 | 主测 /300 | 双过 /30 | 平均耗时 ms | 美元/千轮 |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | GPT-6.2 Sol | 296 | 30 | 1346 | 0.4841 |
| 2 | GPT-6.1 Terra | 294 | 29 | 1626 | 0.3383 |
| 3 | GPT-6.3 Astra | 293 | 29 | 1652 | 1.9942 |
| 4 | GPT-6 Luna | 289 | 28 | 1525 | 0.0625 |

### 英文模型组合榜

| 名次 | 组合 | 主测 /300 | 双过 /30 | 兜底 /300 | 平均耗时 ms | 美元/千轮 | 通过率差及 95% 区间（百分点） | 耗时变化 | 费用变化 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Luna → Sol | 297 | 30 | 161 | 2261 | 0.3539 | +0.33 [0.00, +1.00] | +68.0% | -26.9% |
| 2 | Luna → Terra | 293 | 29 | 161 | 2344 | 0.2616 | -0.33 [-1.00, 0.00] | +44.2% | -22.7% |
| 2 | Luna → Astra | 293 | 29 | 162 | 2438 | 1.2640 | 0.00 [0.00, 0.00] | +47.6% | -36.6% |

### 评测口径

- 每个配置完成相同的 30 道十轮购物题，另有 30 道只改变一个条件的对照题。回答仅允许一个满足全部要求的商品编号，无解时须返回 `NONE`。最终回答截断记为失败。对照双过要求第十轮和改题都答对。
- 每组单独调用 Luna 首答。前五轮返回目录内编号时直接采用。第六轮起，或更早遇到 `NONE`、格式错误或未知编号时，第二款模型根据相同题面与目录独立重答。只给最终回答计分。路由不读取金标，目录内编号仍有可能不符合用户需求。
- 通过 Chat Completions 调用，推理强度设为 low，输出上限为 512 token，包含推理用量，未指定种子与温度。与历史批次共用 `core-30-v1` 输入指纹，另行校验[推理配置与路由版本](../../src/lib/suite/current.ts)。记录模型标识以接口返回为准，后续复测可能有差异。
- 平均耗时、P95、升级率和千轮费用按 300 轮主测计算。端到端耗时包含网络、路由与串行调用。每道题轮换各配置发起顺序，最多并发 16 个独立决策。按全部调用的实际 token 数和[标准单价](https://developers.openai.com/api/docs/pricing)估算费用，包含被替换的首答，未计缓存优惠。逐轮记录和采集总费用另含 30 道对照题。中断后未能保留的请求可能产生额外费用。
- 每个组合都与第二款模型单独作答的结果配对。将 30 道完整任务成对重采样 2,000 次，计算主测通过率差的 95% 区间。中英文共用场景，每种配置只跑一遍。名次仅反映这套公开回归题的观测值。

### 复算与补测

运行 `corepack pnpm suite:rankings` 离线复算。可加 `--locale zh` 或 `--locale en` 选择语言。[校验器](../../src/lib/suite/current-record.ts)先核验题目指纹、模型标识、调用次序、路由决定与样本完整性，再用金标重新判分。

重新采集会**产生费用**。使用 Node.js 24.5 以上版本，运行 `corepack pnpm suite:current`，在隐藏提示中输入密钥或使用当前进程的 `OPENAI_API_KEY`。[采集脚本](../../scripts/measure-current.ts)向官方接口发送公开题面，默认从 `.specagent-lab/current` 断点续跑。独立复测请使用新工作目录。运行 `corepack pnpm suite:rankings --directory .specagent-lab/current` 校验新记录，操作不会覆盖公开文件。

## [历史单模型榜](https://spec-agent-lab.vercel.app/leaderboard?run=legacy&tasks=zh) · sku-replay-v1

2026-12-19。榜单参考 [RoboDojo 的榜单预览](https://robotwin-platform.github.io/leaderboard.html)按维度切换排名的方式，使用 SpecAgent Lab 的公开多轮购物回归题。点击表头可按该指标重新排名，点击模型名称可检查八个品类的得分和原始答案。CSV 导出保留当前筛选与排名，比例以 0 到 1 表示。

| 模型 | 中文主测 | 中文双过 | 英文主测 | 英文双过 | 原始记录 |
| --- | ---: | ---: | ---: | ---: | --- |
| GPT-5.4 mini | 199/300 | 9/30 | 242/300 | 15/30 | [中](../../public/benchmark/openai-zh.json) · [英](../../public/benchmark/openai-en.json) |
| GPT-5.4 nano | 130/300 | 1/30 | 202/300 | 4/30 | [中](../../public/benchmark/openai-zh.json) · [英](../../public/benchmark/openai-en.json) |
| Qwen3 4B Instruct 2507 | 179/300 | 3/30 | 222/300 | 1/30 | [中](../../public/benchmark/qwen-zh.json) · [英](../../public/benchmark/qwen-en.json) |
| Qwen3 1.7B | 183/300 | 1/30 | 207/300 | 2/30 | [中](../../public/benchmark/qwen-17-zh.json) · [英](../../public/benchmark/qwen-17-en.json) |
| Qwen3 0.6B | 77/300 | 0/30 | 55/300 | 2/30 | [中](../../public/benchmark/qwen-zh.json) · [英](../../public/benchmark/qwen-en.json) |

### 排名口径

- 语言分榜。主测为 30 题各 10 轮，全量用户前缀和品类目录相同。前后五轮各 150 次选择，逐轮曲线每个点有 30 次选择。有解 281 轮，无解 19 轮。双过要求第十轮和紧随其后的单条件对照都正确。
- 只纳入指纹、模型标识、样本和计量校验通过的完整记录。质量降序，平均耗时与 P95 升序。按未舍入值排序，并列采用 1、1、3。名次反映本次观测。中文 1.7B 比 4B 多答对 4 轮，按题重采样的通过率差 95% 区间为 −9.7 到 +12.7 个百分点，尚不足以证明稳定领先。
- 本地模型在 RTX 5060 上顺序运行。1.7B 采集时重复调用 4B 对照，两种语言共 660 个回答与原始 4B 回答逐字一致。榜单只取首次 4B 记录。匹配记录中的 `small` 和 `large` 指配对位置。OpenAI 的两列依次为 nano 和 mini。
- 云端通过官方 Chat Completions 接口调用 2026-03-17 快照，使用温度 0、种子 42、关闭推理、最多 32 个输出 token，最多四个请求并发。中文 mini 有一条回答用满输出上限且格式不合格，已计入失败。云端耗时含网络和服务端等待，比较速度时应选择同一环境。
- 这批 1,320 次成功的云端推理按 [nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) 和 [mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) 标准单价估算约 0.179 美元，未考虑缓存优惠或其他账单调整。榜单不把本地相对权重折算成美元。

### 复算与补测

```sh
corepack pnpm exec tsx --test tests/suite-leaderboard.test.ts
corepack pnpm suite --score public/benchmark/openai-zh.json
```

[榜单计算](../../src/lib/suite/leaderboard.ts)在服务端用逐轮金标重新判分。上述测试离线运行。补测本地组时用原有 Windows 启动器，添加 `-CoreSuite -Medium -SuiteLocale zh` 或 `-CoreSuite -Medium -SuiteLocale en`，模型目录还需含 `Qwen3-1.7B-Q8_0.gguf`。

[重新采集云端组](../../scripts/run-openai-suite.ts)会产生费用。安装 Node.js 24.5 以上版本，执行 `corepack pnpm run suite:openai --locale zh --resume`，按隐藏提示输入密钥或使用当前进程的 `OPENAI_API_KEY`。可将 `zh` 换成 `en`，省略语言则跑两组。结果默认保存在本地忽略目录 `.specagent-lab/openai`。只向官方接口发送公开任务，最多尝试 1,500 次请求，按保守估算在单次运行达到 3 美元前停止。限流与网络错误可能重试，计时只取成功请求。本次入榜的 GPT-5.4 请求没有重试。
