# Core 30 模型榜单

[English](../leaderboard.md) · [在线榜单](https://spec-agent-lab.vercel.app/leaderboard) · [数据集与协议](../../public/benchmark/README.zh-CN.md)

2026-12-19。榜单参考 [RoboDojo 的榜单预览](https://robotwin-platform.github.io/leaderboard.html)按维度切换排名的方式，使用 SpecAgent Lab 的公开多轮购物回归题。点击表头可按该指标重新排名，点击模型名称可检查八个品类的得分和原始答案。CSV 导出保留当前筛选与排名，比例以 0 到 1 表示。

| 模型 | 中文主测 | 中文双过 | 英文主测 | 英文双过 | 原始记录 |
| --- | ---: | ---: | ---: | ---: | --- |
| GPT-5.4 mini | 199/300 | 9/30 | 242/300 | 15/30 | [中](../../public/benchmark/openai-zh.json) · [英](../../public/benchmark/openai-en.json) |
| GPT-5.4 nano | 130/300 | 1/30 | 202/300 | 4/30 | [中](../../public/benchmark/openai-zh.json) · [英](../../public/benchmark/openai-en.json) |
| Qwen3 4B Instruct 2507 | 179/300 | 3/30 | 222/300 | 1/30 | [中](../../public/benchmark/qwen-zh.json) · [英](../../public/benchmark/qwen-en.json) |
| Qwen3 1.7B | 183/300 | 1/30 | 207/300 | 2/30 | [中](../../public/benchmark/qwen-17-zh.json) · [英](../../public/benchmark/qwen-17-en.json) |
| Qwen3 0.6B | 77/300 | 0/30 | 55/300 | 2/30 | [中](../../public/benchmark/qwen-zh.json) · [英](../../public/benchmark/qwen-en.json) |

## 排名口径

- 语言分榜。主测为 30 题各 10 轮，全量用户前缀和品类目录相同。前后五轮各 150 次选择，逐轮曲线每个点有 30 次选择。有解 281 轮，无解 19 轮。双过要求第十轮和紧随其后的单条件对照都正确。
- 只纳入指纹、模型标识、样本和计量校验通过的完整记录。质量降序，平均耗时与 P95 升序。按未舍入值排序，并列采用 1、1、3。名次反映本次观测。中文 1.7B 比 4B 多答对 4 轮，按题重采样的通过率差 95% 区间为 −9.7 到 +12.7 个百分点，尚不足以证明稳定领先。
- 本地模型在 RTX 5060 上顺序运行。1.7B 采集时重复调用 4B 对照，两种语言共 660 个回答与原始 4B 回答逐字一致。榜单只取首次 4B 记录。匹配记录中的 `small` 和 `large` 指配对位置。OpenAI 的两列依次为 nano 和 mini。
- 云端通过官方 Chat Completions 接口调用 2026-03-17 快照，使用温度 0、种子 42、关闭推理、最多 32 个输出 token，最多四个请求并发。中文 mini 有一条回答用满输出上限且格式不合格，已计入失败。云端耗时含网络和服务端等待，比较速度时应选择同一环境。
- 这批 1,320 次成功的云端推理按 [nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) 和 [mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) 标准单价估算约 0.179 美元，未考虑缓存优惠或其他账单调整。榜单不把本地相对权重折算成美元。

## 复算与补测

```sh
corepack pnpm exec tsx --test tests/suite-leaderboard.test.ts
corepack pnpm suite --score public/benchmark/openai-zh.json
```

[榜单计算](../../src/lib/suite/leaderboard.ts)在服务端用逐轮金标重新判分。上述测试离线运行。补测本地组时用原有 Windows 启动器，添加 `-CoreSuite -Medium -SuiteLocale zh` 或 `-CoreSuite -Medium -SuiteLocale en`，模型目录还需含 `Qwen3-1.7B-Q8_0.gguf`。

[重新采集云端组](../../scripts/run-openai-suite.ts)会产生费用。安装 Node.js 24.5 以上版本，执行 `corepack pnpm run suite:openai --locale zh --resume`，按隐藏提示输入密钥或使用当前进程的 `OPENAI_API_KEY`。可将 `zh` 换成 `en`，省略语言则跑两组。结果默认保存在本地忽略目录 `.specagent-lab/openai`。只向官方接口发送公开任务，最多尝试 1,500 次请求，按保守估算在单次运行达到 3 美元前停止。限流与网络错误可能重试，计时只取成功请求。本次入榜的 GPT-5.4 请求没有重试。
