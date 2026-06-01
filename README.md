# SpecAgent Lab

SpecAgent Lab 是一个面向多轮智能体实验的 Next.js 工作台，用来比较不同 agent workflow 在质量、时延、成本和工具稳定性上的差异。

这次优化后的重点不是只让项目“能打开”，而是让它在没有 API Key、没有数据库的情况下也能完整跑通核心链路。

## 新增亮点

- `Lab Sim` 零配置 provider：不依赖外部模型密钥，开箱即用。
- 确定性本地运行：同类输入会给出稳定、可复现的结果，适合做 UI 联调、流程演示和回归验证。
- 更丰富的本地工具语料：扩展了商品库、模拟搜索语料和日历可用性逻辑。
- 预置体验路径：`/playground` 提供 prompt presets，`/benchmark` 提供 experiment packs。
- 无数据库也可持久化：未配置 `DATABASE_URL` 时，运行结果会自动回退保存到本地文件。

## 现在可以怎么用

### 1. 零配置本地体验

```bash
corepack pnpm install
corepack pnpm dev
```

打开 `http://localhost:3000` 后：

1. 首页选择 `Lab Sim（零配置）`
2. 不需要填写 API Key
3. 进入 `/playground` 直接试跑
4. 或进入 `/benchmark` 跑预置实验包

如果没有配置数据库，结果会落到：

```text
.specagent-lab/runs.v1.json
```

这意味着你即使只在本地演示，也可以继续在 `/runs/[id]` 和 `/dashboard` 里回看历史结果。

### 2. 切换到真实模型

项目仍然支持 `OpenAI` 和 `SiliconFlow`。

你可以：

- 在首页的本地 API 配置卡片里保存浏览器侧配置
- 或通过环境变量提供服务端凭证

可选环境变量：

```bash
OPENAI_API_KEY=...
SILICONFLOW_API_KEY=...
DATABASE_URL=...
AI_PROVIDER=openai   # 可选，也可以是 siliconflow / lab_sim
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## Lab Sim 是什么

`Lab Sim` 是一个内置的、确定性的模拟 provider，目标不是替代真实大模型，而是补上项目最缺的那一层：

- 没有密钥时项目依然可用
- 没有数据库时流程依然完整
- 前端联调不再受外部 API 抖动影响
- benchmark / playground / persistence / dashboard 可以做稳定回归

它当前覆盖两种运行模式：

- `baseline`
- `draft_verifier`

并支持这些内置工具：

- `calculator`
- `mockSearch`
- `productDb`
- `calendar`

适合场景：

- Demo
- 本地调试
- 回归测试
- 讲解 agent workflow

不适合场景：

- 评估真实模型上限
- 对外宣称真实生成质量
- 依赖开放域知识的新鲜信息任务

## Playground 与 Benchmark

### `/playground`

- 支持单次试运行
- 支持 `笔记本推荐 / 退款客服 / PRD 澄清 / 数据诊断` 预置 prompt
- 支持切换 `baseline` 和 `draft_verifier`
- 展示工具调用轨迹、时延、成本和结果持久化状态

### `/benchmark`

- 内置 60 组多轮任务
- 支持实验包一键加载
- 支持 `baseline` 与 `draft_verifier` 对比
- `Lab Sim` 模式下会自动关闭 LLM judge，避免伪精度

## 本地文件持久化

如果没有配置 `DATABASE_URL`，项目不会降级成“只能看一眼结果”的 demo，而是自动回退到文件存储。

默认行为：

- 结果写入 `.specagent-lab/runs.v1.json`
- 最多保留 400 条运行记录
- `/runs/[id]` 与 `/dashboard` 仍然可用

如果你配置了 PostgreSQL，再执行 Prisma 迁移后，结果会优先写入数据库。

## 常用命令

```bash
corepack pnpm dev
corepack pnpm build
corepack pnpm run lint
corepack pnpm run typecheck
corepack pnpm run verify:spec-workflow
corepack pnpm run db:push
corepack pnpm run db:migrate
corepack pnpm run db:seed
```

## Spec Workflow 验证

项目现在内置了一个可复现的 spec workflow 验证命令：

```bash
corepack pnpm run verify:spec-workflow
```

默认行为：

- 使用 `lab_sim`
- 跑 `travel-japan-family-rail`
- 跑 `travel-pet-friendly-weekend`
- 跑 `prd-self-service-returns`
- 对比 `baseline` 和 `draft_verifier`
- 输出总时延、每轮时延、每轮 tokens、压缩率、升级率，以及 `PASS / PARTIAL / FAIL`

示例：在远端 provider 上做最小化验证

```bash
corepack pnpm run verify:spec-workflow -- --provider openai --tasks travel-pet-friendly-weekend --baseline-model gpt-4.1-mini --draft-model gpt-4.1-mini --verifier-model gpt-4.1-mini
```

判定口径：

- `lab_sim` 的 `PASS` 代表多轮 benchmark、working memory 压缩和 verifier 升级路径都已生效，属于机制验证通过
- 真实 provider 的 `PASS` 才能算更强的“真实工作流加速”证据
- 如果远端运行失败，命令会直接返回 `FAIL`，不会把错误结果误报成加速成立

注意：

- `draft_verifier` 当前实现是 workflow 级的 draft + verifier + working memory 压缩，不是 token-level speculative decoding
- 因此“推理加速”这里指的是产品工作流层面的时延优化，而不是底层解码器级 speculative decoding
- `lab_sim` 适合证明机制和产品链路是否成立，不适合替代真实 provider 的最终性能结论

## 技术栈

- Next.js 16 + App Router
- React 19
- TypeScript
- Tailwind CSS + shadcn/ui
- Prisma
- Vercel AI SDK
- Zod

## 目录概览

```text
src/
  app/
    api/
      agent/run
      benchmark/run
  components/
    home/
    playground/
    benchmark/
  lib/
    agents/
    benchmark/
    tools/
    persistence/
```

## 这次优化后验证过的路径

- `Lab Sim` 可在首页零配置保存
- `/playground` 会自动选中合法模型并成功提交
- `/benchmark` 可在零配置模式下跑通实验包
- `typecheck`、`lint`、`build` 全部通过

## 后续可继续扩展的方向

- 把 `Lab Sim` 的场景库拆成可编辑数据文件
- 增加可视化 diff，直接对比两种 workflow 的轨迹差异
- 增加批量回归 automation，定时跑固定 experiment pack
- 支持导出 benchmark 结果为 CSV / JSON
