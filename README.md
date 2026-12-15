<p align="center"><img src="docs/cover.svg" width="100%" alt="SpecAgent Lab compares a large model answering every turn with a small model drafting and a large model reviewing selected turns."></p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp; / &nbsp;
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/legacy.md">Evaluation protocol</a> ·
  <a href="src/lib/agents/draft-verifier-agent.ts">Routing code</a>
</p>

## 🧠 When should a small model hand off to a large one?

SpecAgent Lab compares two ways to answer the same four-turn conversations. In the **baseline**, a large model handles every turn with the full history. In **draft and verify**, a smaller model drafts from working memory and recent context. The large model reviews selected drafts against the full conversation and can keep, revise or replace them.

Can that division of work **cut latency and cost while keeping answer quality close to baseline**? The benchmark pairs both workflows on 60 tasks across travel, customer support, product requirements, data analysis and product advice.

## 🚄 Four turns, two reviews

A family is planning eight days in Japan. Watch what happens when a simple itinerary turns into a budget calculation.

| Turn | What the family asks for | Draft and verify |
| --- | --- | --- |
| 1 | Plan a rail trip for three, starting in Shanghai. | Review and revise |
| 2 | We land at 9 pm. Can we start later the next day? | Use the draft directly |
| 3 | Our child loves zoos. Can we change hotels less often? | Use the draft directly |
| 4 | Cap the trip at CNY 25,000 and spend one less day in Kyoto. | Review and revise, with search and a calculator |

**Skipping half the reviews doesn’t mean halving large-model calls.** In the [Japan trip example](http://localhost:3000/benchmark?task=travel-japan-family-rail), both reviewed drafts needed changes. On the [live path](src/lib/agents/draft-verifier-agent.ts), review and rewriting are separate steps. The same decisions would require two large-model reviews and two rewrites, before any additional tool rounds.

### 📊 Measured results from the local replay

**146 of 480 drafts bypassed review (30.4%).** We replayed 60 four-turn tasks in English and Chinese through both workflows, for **240 conversations and 960 turns**. Only the draft-and-verify workflow produces drafts, so it accounts for half the turns.

| Lab Sim routing | Turns | Used directly | Sent for review |
| --- | ---: | ---: | ---: |
| English | 240 | 74 (30.8%) | 166 (69.2%) |
| Chinese | 240 | 72 (30.0%) | 168 (70.0%) |
| **Combined** | **480** | **146 (30.4%)** | **334 (69.6%)** |

**Where would we tune the handoff first?** On the English tasks, the verifier stepped in on 40 of 48 data analysis turns (83.3%) and 24 of 48 product requirements turns (50.0%). That 33.3 percentage point gap makes data analysis a good place to check which rewrites actually corrected an error.

[Lab Sim](src/lib/agents/lab-sim.ts) uses deterministic rules. The [workflow check](docs/legacy.md) returned `PARTIAL`. The counts describe routing decisions. Live latency, token use and cost still need measurement.

### 📋 Acceptance criteria for the live comparison

Product acceptance requires evidence for all six criteria. An automated [`PASS`](src/lib/benchmark/verification.ts) covers only part of this review. The first three metrics compare both workflows on the same tasks, using the single agent as the baseline.

| Metric | Acceptance threshold | How to verify it |
| --- | ---: | --- |
| Mean end-to-end latency | At least 25% lower | Compare elapsed agent time per four-turn conversation. |
| Mean inference cost per task | At least 35% lower | Use billed usage across all answering stages, excluding the judge. |
| Context tokens per task | At least 40% fewer | Sum history and memory tokens across all model calls, including rewrites. |
| Verifier intervention rate | ≤ 50% | Divide reviewed turns by all turns in the draft-and-verify group. |
| Mean task score | Drop ≤ 0.03 | Compare paired scores on the same 0–1 scale. |
| Human–judge agreement | ≥ 85% | Count exact matches on independently scored examples using the same rating scale. |

At 480 turns, the 50% threshold allows up to 240 reviews. That’s **94 fewer** than the local replay recorded. Check whether the additional drafts that bypass review still meet the quality criterion.

<a name="quick-start"></a>

## 🧪 Run the comparison

Use Node.js 24 and pnpm 10.33.0. The local check needs no key or database.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run verify:spec-workflow --tasks travel-japan-family-rail
corepack pnpm run verify:spec-workflow --all
corepack pnpm dev
```

Open the [Japan trip](http://localhost:3000/benchmark?task=travel-japan-family-rail), keep **Single agent** and **Draft and verify** selected, and choose **Run batch**. Open the saved run to see why turn four used the calculator for `25,000 ÷ 8`. The CLI uses English. Switch to **中文** in the app for the Chinese tasks and reports.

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

Stricter retrieval took the Fast policy from **23/30 to 24/30** on the holdout. Four tasks improved and three regressed. All three regressions retained a requirement the shopper had replaced. [Read the retrieval study](docs/experiment-report.md) · [Scoring rules](docs/metric-design.md)

[![Paired outcomes for the separate shopping retrieval study](docs/paired.png)](docs/experiment-report.md)

</details>

[Task library](docs/task-library.png) · [Workflow runner](src/lib/benchmark/runner.ts) · [Scoring](src/lib/benchmark/evaluator.ts) · [Tests](tests) · [CI](.github/workflows/quality.yml)
