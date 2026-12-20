# SpecAgent Lab · Multi-turn benchmark

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp; / &nbsp;
  <a href="https://spec-agent-lab.vercel.app/#index">Model index</a> ·
  <a href="https://spec-agent-lab.vercel.app/#dataset">Task library</a> ·
  <a href="https://spec-agent-lab.vercel.app/#method">Methodology</a> ·
  <a href="#quick-start">Quick start</a>
</p>

[![SpecAgent Lab compares accuracy, response time and cost across models](docs/home.png)](https://spec-agent-lab.vercel.app/#index)

## News

**2026-12-20** · [Four OpenAI models and their teams](public/benchmark/openai-120.csv) ran on all three 120-task suites, with [Luna → Sol Hybrid](https://spec-agent-lab.vercel.app/compare?run=hybrid&lang=zh&task=H004&repeat=2&team=luna-hybrid) getting 348 of 360 decisions right (96.67%) on [Hybrid 120](docs/leaderboard.md).

**2026-12-20** · [Replay the same task side by side](https://spec-agent-lab.vercel.app/compare?run=core) to see when a fallback changes the answer and how much time and money it adds.

**2026-12-20** · [Replay ten Qwen turns](https://spec-agent-lab.vercel.app/runs/routing-example) to see why [turn 8](https://spec-agent-lab.vercel.app/runs/routing-example#turn-8) passed review but failed the repetition check, and how much time and cost the retry added.

**2026-12-20** · Explore [skill coverage](https://spec-agent-lab.vercel.app/suite), try a question in the [Playground](https://spec-agent-lab.vercel.app/playground), then [run a batch](https://spec-agent-lab.vercel.app/benchmark) and [compare scores, latency and cost by task](https://spec-agent-lab.vercel.app/dashboard).

<details>
<summary>Preview paired replay, run details, the playground and results</summary>

[![Core 30 single model and team compared at the same turn](docs/paired-replay.png)](https://spec-agent-lab.vercel.app/compare?run=core&lang=en&task=holdout-16#turn-6)

Use the comparison icon on either leaderboard, a matched task in Results, or the current turn in Run details. [Core 30](https://spec-agent-lab.vercel.app/compare?run=core) covers ten turns. [Hybrid 120](https://spec-agent-lab.vercel.app/compare?run=hybrid&lang=zh&task=H004&repeat=2) records the final decision for each trial. Orange segments show the retry already included in the total. Qwen blind scores cover the whole conversation. Frontier 100 keeps prompts and answers private.

[![Per-turn routing, time and cost units with a large-model retry on turn 8](docs/run-details.png)](https://spec-agent-lab.vercel.app/runs/routing-example)

This local run uses the [original report’s token weights](docs/zh/quality-routing.md). Turn 8 took 1,729 ms and 2,564 cost units, including 848 ms and 1,285 units for the retry. The check was not timed separately.

[![Playground with a sample laptop question](docs/playground.png)](https://spec-agent-lab.vercel.app/playground)

[![Lab Sim sample showing paired scores and draft decisions](docs/results.png)](https://spec-agent-lab.vercel.app/dashboard)

</details>

**2026-12-20** · [Single models](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid) and [model teams](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams) now show accuracy, time and cost together. [All metrics](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams&columns=all) adds difficulty splits and 95% intervals.

<details>
<summary>Preview the rankings and workspace</summary>

[![Single models on Hybrid 120](docs/single-board.png)](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid)

[![Model teams on Hybrid 120, including fallback rates](docs/team-board.png)](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams)

[![Switch between per-turn and cumulative pass rates in the sample report](docs/workspace.png)](https://spec-agent-lab.vercel.app/#overview)

</details>

<details>
<summary>Earlier results</summary>

**2026-12-20** · [Hybrid 120](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid) measures [routing with and without an L3 check](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams#hybrid-comparison) on 120 fresh orders, with [timing and costs](docs/leaderboard.md) for every fallback.

**2026-12-20** · [Route 120](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive) compares single models and [routing strategies](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams#adaptive-comparison) on 120 fresh tasks, counting both the discarded draft and the fallback in [time and cost](docs/leaderboard.md).

**2026-12-20** · Graded 120 adds three difficulty levels for [single models](https://spec-agent-lab.vercel.app/leaderboard?run=graded) and [teams](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams), with [Frontier 100](https://spec-agent-lab.vercel.app/leaderboard) remaining a separate hidden test.

**2026-12-20** · Frontier 100 now covers [12 models](https://spec-agent-lab.vercel.app/leaderboard) and [9 teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams), including a [same-vendor and cross-vendor comparison](https://spec-agent-lab.vercel.app/leaderboard?board=teams#vendor-comparison).

</details>

<details>
<summary>Data, reports and reproduction</summary>

<p>
  <a href="public/benchmark/README.md">Core 30 data & protocol</a> ·
  <a href="docs/core-30.md">Recorded model comparison</a> ·
  <a href="docs/product-requirement.md">Evaluation decisions</a> ·
  <a href="docs/legacy.md">Evaluation protocol</a> ·
  <a href="docs/zh/p0-live-workflow.md">Live comparison and reproduction (中文)</a> ·
  <a href="docs/zh/difficulty-routing.md">Difficulty routing (中文)</a> ·
  <a href="docs/zh/quality-routing.md">Quality-gated routing (中文)</a> ·
  <a href="docs/zh/capability-routing.md">Capability routing on held-out tasks (中文)</a> ·
  <a href="src/lib/agents/draft-verifier-agent.ts">Routing code</a>
</p>

</details>

## Can a model revise one decision without losing the rest of the brief?

An engineer needs a lightweight laptop with long battery life. They drop the coding requirement because they can work remotely. On turn ten, the connection fails. Can the assistant restore the requirement and stay under budget? Change just **coding** to **commuting**. The correct laptop changes.

SpecAgent Lab maps **102 bilingual tasks** to eight skills. **Core 30** turns the public shopping holdout into a regression suite with ten annotated turns and one minimal contrast per task. The same user history and catalog go to both models. Every decision can be checked against the eligible products.

[![Browse the skill tree and click a coverage cell to inspect individual tasks.](docs/coverage.png)](https://spec-agent-lab.vercel.app/suite)

| Workspace | What to inspect |
| --- | --- |
| [Graded 120](https://spec-agent-lab.vercel.app/leaderboard?run=graded) | Browse 120 public orders and inspect the 103 where the eight single models disagreed. Compare teams with the second model alone on accuracy, elapsed time and token use. [Results and reproduction](docs/leaderboard.md) |
| [Single models](https://spec-agent-lab.vercel.app/leaderboard) | Compare GPT, GLM, Qwen and DeepSeek by task type and run. Check how often each model answers consistently. [Frontier 32](https://spec-agent-lab.vercel.app/leaderboard?run=frontier) retains the public questions and answers. |
| [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) | How often does a draft need a second opinion? Select a team to compare it with the second model answering alone. See [results for GLM and Qwen pairings](docs/leaderboard.md). |
| [Coverage](https://spec-agent-lab.vercel.app/suite) | Trace a skill to the original task, active conditions, acceptance checks and contrast. Search for `holdout-01` to try the laptop example. |
| [Models](https://spec-agent-lab.vercel.app/suite?view=profiles) | Compare recorded Qwen3 0.6B and 4B responses, direct checks, paired intervals and quality, latency and cost trade-offs. |
| [Errors](https://spec-agent-lab.vercel.app/suite?view=failures) | Inspect clusters, previous requirements and per-turn evidence. Export failed IDs for replay. |
| [Judge Lab](https://spec-agent-lab.vercel.app/suite?view=judge) | Collect independent blind labels, exchange ballots and inspect disagreements and Cohen’s κ. |
| [Release](https://spec-agent-lab.vercel.app/suite?view=release) | Compare two models or import another run. Review fixes, regressions and the criteria for a pilot. |

**Scope.** The coverage map includes planning and tool use. Core 30 measures catalog decisions with a fixed user history. Use the workflow runner below to study tools, open answers, draft review and fallback overhead. The [dataset card](public/benchmark/README.md) explains how to reproduce both language editions.

## 🧠 When does a draft need a larger model’s review?

A family planning a trip to Japan sets a budget on turn four. On turn six, they ask to schedule the bullet train ride during their child's nap. On turn ten, they ask what to cut first if prices rise. Can an assistant that sees only recent messages still account for both the budget and the nap?

The library includes 60 workflow tasks across travel, support, product requirements, data analysis and product advice, plus 42 shopping tasks for search and selection. Core 30 is a subset of those 42.

![The task library groups shopping tasks by capability and real-world scenarios by domain.](docs/task-library.png)

## 🔀 How a draft becomes a reply

The [runner](src/lib/benchmark/runner.ts) reveals the same user messages to both workflows one turn at a time. Each keeps its own conversation history. Neither sees future questions.

- **Single agent** uses a large model to read the conversation so far and answer each turn.
- **Draft and verify** gives a small model the current request, the previous message and [working memory](src/lib/agents/conversation.ts). It returns a draft, a plan, a confidence estimate and a list of tools it expects to need.

![The live workflow can skip review, keep a reviewed draft or ask the large model to rewrite it. The final reply updates memory for the next turn.](docs/routing.svg)

**When can the draft skip review?** The [live workflow](src/lib/agents/draft-verifier-agent.ts) always reviews the first turn. From the second turn on, a draft can skip review if the small model reports confidence of at least 0.88, expects no tool calls and produces at least 120 characters after trimming whitespace.

**What happens during review?** When the draft requests tools and tools are enabled, the large model goes directly to a tool-enabled rewrite. Otherwise, it checks the draft against the full conversation and can accept it as written or generate a revision. Both skipped reviews and approvals count as accepted drafts. The `verifierEscalated` flag tells them apart.

**What carries over?** The runner keeps excerpts from the request and final reply along with the names of any tools used. Working memory holds up to 320 characters, so earlier details can drop out. In the [Japan trip](src/lib/benchmark/tasks.ts), check whether the last suggestion still fits the budget the family set on turn four.

<a name="quick-start"></a>

## 🧪 Try a task locally

Use Node.js 24 and pnpm 10.33.0. [Lab Sim](src/lib/agents/lab-sim.ts) simulates replies and review decisions with local rules. It needs no API key or database.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open [Benchmark](http://localhost:3000/suite) for the bundled model runs. To rescore the English answers offline or export the versioned data, run these commands in a second terminal.

```sh
corepack pnpm suite --score public/benchmark/qwen-en.json --report .specagent-lab/report-en.json
corepack pnpm suite --locale en --export .specagent-lab/core
```

### Try the agent workflow

Open the [Japan trip](http://localhost:3000/benchmark?task=travel-japan-family-rail), select both **Single agent** and **Draft and verify**, then choose **Run batch**.

[![Task difficulty and planned turns for the default batch](docs/batch-setup.png)](https://spec-agent-lab.vercel.app/benchmark)

Keep **Save history** on and choose **View batch report** when the run finishes. In [Results](http://localhost:3000/dashboard), click a bar to pin a task and switch between score, latency, estimated cost and tokens. Select a ring segment to highlight the matching turns. Filter for lower scores or slower replies and choose **Retest**.

<details>
<summary>Run one task or the full workflow set from the command line</summary>

```sh
corepack pnpm run verify:spec-workflow --tasks travel-japan-family-rail
corepack pnpm run verify:spec-workflow --all
corepack pnpm run verify:spec-workflow --all --locale zh
```

The CLI defaults to English. The `--all` flag covers the workflow tasks. Run the shopping example below separately with `corepack pnpm run eval --cases dev-01`.

</details>

### Configure live models and scoring

Choose a provider in [API settings](http://localhost:3000/#settings), then open **Models and scoring** in [Batch testing](http://localhost:3000/benchmark). Use the same large model for the single agent and the verifier. Pick a smaller model to draft, enable **Use an LLM judge** and choose one judge for both workflows. See the [model presets](src/lib/ai/catalog.ts) for the default assignments.

The [judge](src/lib/benchmark/evaluator.ts) reads each conversation separately, along with the rubric and tool records. It checks each reply against the requirements known at that turn. The runner omits model names, workflow labels, private drafts and review decisions. If judging fails, the runner records why and falls back to rule-based scoring.

Live calls may incur charges. Check your provider's bill for actual costs. Use a trusted device because the browser stores credentials in `localStorage`.

## 🛒 How does the grader check a no-match reply?

In the [monitor task](src/lib/assessment/cases.ts), the shopper asks for Mac support, lowers the budget and then drops the Mac requirement on turn four. The next search should keep the 4K requirement and the lower price limit.

![The assistant searches and answers. The grader uses the annotated constraints to check the entire catalog, then verifies the reply and its evidence.](docs/shopping.svg)

An empty search can mean the assistant added an extra filter. The [grader](src/lib/assessment/grader.ts) independently checks the full catalog against the requirements annotated for that turn. A recommendation must meet every requirement, appear in the returned candidates and quote the correct price. A no-match reply must leave the SKU empty and explicitly say that nothing fits. It is valid only when the entire catalog has no match.

The grader flags incorrect queries and missed changes for diagnosis. These flags alone do not fail a turn. Every turn must pass for the task to pass.

[Evaluation protocol](docs/legacy.md) · [Shopping dataset](docs/dataset.md) · [Grading rules](docs/metric-design.md) · [Tests](tests) · [CI](.github/workflows/quality.yml)
