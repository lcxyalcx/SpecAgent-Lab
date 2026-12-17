<p align="center"><img src="docs/cover.svg" width="100%" alt="SpecAgent Lab compares a large model answering every turn with a small model drafting and a large model reviewing selected turns."></p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp; / &nbsp;
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/legacy.md">Evaluation protocol</a> ·
  <a href="src/lib/agents/draft-verifier-agent.ts">Routing code</a>
</p>

## 🧠 When should a small model hand off to a large one?

SpecAgent Lab has **102 tasks, each with ten turns in English and Chinese**. Both workflows receive the same sequence of user requests. In the **baseline**, a large model handles every turn with the full history. In **draft and verify**, a smaller model drafts from working memory and recent context. The large model reviews selected drafts against the full conversation and can keep, revise or replace them.

Can that division of work **cut latency and cost while keeping answer quality close to baseline**? The benchmark pairs both workflows on 60 tasks across travel, customer support, product requirements, data analysis and product advice.

## 🚄 What does the assistant remember by turn ten?

A family is planning eight days in Japan. The final itinerary has to honor the late arrival, the child’s routine and a budget set six turns earlier.

| Turn | What the family asks for | Draft and verify |
| --- | --- | --- |
| 1 | Plan a rail trip for three, starting in Shanghai. | Review and revise |
| 2 | We land at 9 pm. Can we start later the next day? | Use the draft directly |
| 3 | Our child loves zoos. Can we change hotels less often? | Use the draft directly |
| 4 | Cap the trip at CNY 25,000 and spend one less day in Kyoto. | Review and revise, with search and a calculator |
| 5–7 | Fly home from Osaka at 2 pm on day eight. Fit the train ride around nap time and collecting bags. | Review and revise each turn |
| 8–9 | Visit Kyoto from Osaka. After flights take a third of the budget, what can we spend on hotels and trains? | Review and revise each turn |
| 10 | Use two hotels, mark the zoo and train ride, and say what to cut if prices rise. | Review and revise |

In the [Japan trip replay](http://localhost:3000/benchmark?task=travel-japan-family-rail), only turns two and three bypassed review. All eight reviewed drafts needed changes. The [live workflow](src/lib/agents/draft-verifier-agent.ts) separates review from rewriting. The same decisions would require eight large-model reviews and eight rewrites before any additional tool calls.

### 📊 Measured results from the local replay

We replayed 60 workflow tasks in English and Chinese through both workflows, for **240 conversations and 2,400 turns**. The draft-and-verify workflow produced 1,200 drafts. **170 bypassed review (14.2%).**

| Lab Sim routing | Turns | Used directly | Sent for review |
| --- | ---: | ---: | ---: |
| English | 600 | 86 (14.3%) | 514 (85.7%) |
| Chinese | 600 | 84 (14.0%) | 516 (86.0%) |
| **Combined** | **1,200** | **170 (14.2%)** | **1,030 (85.8%)** |

**When does the verifier step in?** Reviews covered 334 of 480 drafts on turns 1–4 (69.6%) and 696 of 720 on turns 5–10 (96.7%). The simulator lowers draft confidence as follow-ups accumulate. Start by checking how many of those later rewrites actually fix an error.

[Lab Sim](src/lib/agents/lab-sim.ts) uses deterministic rules. The [workflow check](docs/legacy.md) returned `PARTIAL`. The counts describe routing decisions. Live latency, token use and cost still need measurement.

| Metric | Acceptance threshold | How to verify it |
| --- | ---: | --- |
| Mean end-to-end latency |  25% lower | Compare elapsed agent time per ten-turn conversation. |
| Mean inference cost per task |  35% lower | Use billed usage across all answering stages, excluding the judge. |
| Context tokens per task |  40% fewer | Sum history and memory tokens across all model calls, including rewrites. |
| Verifier intervention rate | ≤ 50% | Divide reviewed turns by all turns in the draft-and-verify group. |
| Mean task score | Drop ≤ 0.03 | Compare paired scores on the same 0–1 scale. |
| Human–judge agreement | ≥ 85% | Count exact matches on independently scored examples using the same rating scale. |

At 1,200 turns, the 50% threshold allows up to 600 reviews. That’s **430 fewer** than the local replay recorded. Check whether the additional drafts that bypass review still meet the quality criterion.

<a name="quick-start"></a>

## 🧪 Run the comparison

Use Node.js 24 and pnpm 10.33.0. The local check needs no key or database.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run verify:spec-workflow --tasks travel-japan-family-rail
corepack pnpm run verify:spec-workflow --all
corepack pnpm run verify:spec-workflow --all --locale zh
corepack pnpm dev
```

Open the [Japan trip](http://localhost:3000/benchmark?task=travel-japan-family-rail), keep **Single agent** and **Draft and verify** selected, and choose **Run batch**. Open the saved run to see why turn four used the calculator for `25,000 ÷ 8`. The CLI defaults to English and accepts `--locale zh` for Chinese. Switch to **中文** in the app for the Chinese tasks and reports.

### Pair a small model with a large one

Choose **OpenAI** in [API settings](http://localhost:3000/#settings), then open **Models and scoring** in [Batch testing](http://localhost:3000/benchmark). The [OpenAI preset](src/lib/ai/catalog.ts) uses **Astra** for both the baseline and verification. That keeps the large model fixed while **Luna** takes the first pass and **Sol** scores both workflows.

| Role | [OpenAI model ID](https://developers.openai.com/api/docs/models) | What it does |
| --- | --- | --- |
| Single agent | `gpt-6.3-astra` | Answers every turn in the baseline. |
| Draft model | `gpt-6-luna` | Proposes an answer, estimates confidence and identifies likely tools. |
| Verifier | `gpt-6.3-astra` | Reviews selected drafts and handles any rewrite or tool use. |
| Judge | `gpt-6.2-sol` | Scores final conversations from both groups with workflow and model names hidden. |

Enable **Use an LLM judge** and start with one task to check model access. Live calls may incur charges. The app uses fallback rates for these models, so check your provider’s usage report for actual costs. Use a trusted device because the app stores credentials in browser `localStorage`.

## 🔎 How to read a result

- **Routing.** A live draft can skip review from turn two onward if its self-reported confidence is at least 0.88, it expects no tools and the trimmed draft has at least 120 characters. A verifier can also accept a draft unchanged. Track **review rate** and **draft acceptance** separately.
- **Quality and speed.** For [`PASS`](src/lib/benchmark/verification.ts), a complete live batch needs model judging, no fallbacks or tool errors, lower mean latency per turn and per conversation, and a mean task score no more than 0.03 below baseline on a 0–1 scale.
- **Cost.** Compare estimated cost per conversation separately. A passing batch can still cost more. Repeat on the same tasks and inspect slow turns and disagreements before rollout. To isolate the effect of routing, run a follow-up with context length held fixed.

<details>
<summary><strong>🛒 What else can the 102-task library test?</strong></summary>

The [42 shopping tasks](docs/dataset.md) isolate a different question. Can an agent update its search when a shopper changes their mind? An independent grader checks the query and product choice on every turn.

On the ten-turn holdout, stricter retrieval moved Fast from **15/30 to 18/30** in English and **13/30 to 11/30** in Chinese. In both languages, it correctly declined 18 of 19 impossible requests, up from two, while missing more valid choices. [Read the retrieval study](docs/experiment-report.md) · [Scoring rules](docs/metric-design.md)

[![Paired outcomes for the separate shopping retrieval study](docs/paired.png)](docs/experiment-report.md)

</details>

[Task library](docs/task-library.png) · [Workflow runner](src/lib/benchmark/runner.ts) · [Scoring](src/lib/benchmark/evaluator.ts) · [Tests](tests) · [CI](.github/workflows/quality.yml)
