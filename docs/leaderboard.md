# Core 30 leaderboards

[简体中文](zh/leaderboard.md) · [Single models](https://spec-agent-lab.vercel.app/leaderboard) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) · [Dataset card](../public/benchmark/README.md)

## Weighted rankings · Core 30 and Challenge 30

[Standard](https://spec-agent-lab.vercel.app/leaderboard?tasks=en) · [Advanced first](https://spec-agent-lab.vercel.app/leaderboard?tasks=en&weights=challenge) · [Core only](https://spec-agent-lab.vercel.app/leaderboard?tasks=en&weights=core) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams&tasks=en)

Updated December 20, 2026. Only four of the original 300 English turns separated teams on correctness. Two teams had identical pass and fail patterns. We kept the recordings and added a separate set of volume orders. We fixed the weights before collecting Challenge answers. All entries use the same prompts, answer keys and weights.

| Component | Standard | Advanced first | Core only | Scoring unit |
| --- | ---: | ---: | ---: | --- |
| Core 30 | 20% | 0% | 100% | 300 turns with any valid item or correct abstention |
| Advanced decisions | 50% | 60% | 0% | 90 optimal choices at turns 3, 5 and 8 |
| Advanced joint pass | 30% | 40% | 0% | 30 pairs, with both turn 10 and its follow-up edit correct |

The standard score equals 20 × Core pass rate + 50 × advanced pass rate + 30 × joint pass rate, using fractions. Each Core pass earns about 0.067 points. Each advanced pass earns about 0.556 points. Passing a pair earns 1 point, and neither member is counted elsewhere. Custom weights sum to 100%. Both URLs and CSV exports preserve them. Category scores use the same formula within each category. The board reports latency, cost and escalations separately.

### Spread and uncertainty

Range is the difference between the highest and lowest score. Mean gap averages the absolute differences across all pairs in the same board and language. The 95% intervals cover the standard first-place score minus second place. All differences are in points out of 100.

| Board | Core range | Standard range | Core mean gap | Standard mean gap | First vs. second and 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| English singles | 2.33 | 28.44 | 1.22 | 15.99 | 0.07 [0.00, 0.20] |
| English teams | 1.33 | 12.18 | 0.89 | 8.12 | 1.11 [0.00, 2.78] |
| Chinese singles | 4.00 | 8.80 | 2.22 | 5.28 | 0.20 [−0.13, 0.60] |
| Chinese teams | 2.67 | 9.76 | 1.78 | 6.50 | 0.33 [−1.40, 1.93] |

The spread widened on all four boards. Each first-versus-second interval includes zero. Terra and Astra both passed every advanced decision in both languages as single models. Their standard ranking depends on Core. Separating the strongest single models remains an open problem.

### Standard profile results

| Board | Entry | Core /300 | Advanced /90 | Joint /30 | Score | Mean ms | USD/1k |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| English singles | Terra | 294 | 90 | 30 | **99.60** | 1713 | 0.5050 |
| English singles | Astra | 293 | 90 | 30 | **99.53** | 1731 | 3.0576 |
| English singles | Sol | 296 | 85 | 22 | **88.96** | 1356 | 0.7151 |
| English singles | Luna | 289 | 61 | 18 | **71.16** | 2059 | 0.1077 |
| English teams | Luna → Astra | 293 | 90 | 30 | **99.53** | 3128 | 2.3089 |
| English teams | Luna → Terra | 293 | 88 | 30 | **98.42** | 3058 | 0.4641 |
| English teams | Luna → Sol | 297 | 82 | 22 | **87.36** | 2885 | 0.6160 |
| Chinese singles | Astra | 295 | 90 | 30 | **99.67** | 1595 | 3.4853 |
| Chinese singles | Terra | 292 | 90 | 30 | **99.47** | 1990 | 0.5775 |
| Chinese singles | Luna | 283 | 87 | 27 | **94.20** | 1801 | 0.1029 |
| Chinese singles | Sol | 288 | 84 | 25 | **90.87** | 1268 | 0.8093 |
| Chinese teams | Luna → Astra | 298 | 89 | 30 | **99.31** | 2750 | 2.4624 |
| Chinese teams | Luna → Terra | 293 | 89 | 30 | **98.98** | 2837 | 0.4803 |
| Chinese teams | Luna → Sol | 290 | 85 | 23 | **89.56** | 2587 | 0.6447 |

The 2,761 new calls cost an estimated USD 4.26 at standard rates. All 24 truncated Challenge calls were English Luna responses. Teams replaced 17 of these drafts. The remaining seven were final responses and counted as failures. Even crediting all seven as correct would raise English Luna only to 75.27 points, leaving its rank unchanged.

### Challenge design and reproduction

- Each order has 8 to 10 synthetic offers. Buy the entire quantity from one SKU. Apply a discount once if the subtotal reaches the threshold, then add one order fee. Enforce stock, deadline, total budget and tag constraints. Rank feasible offers by price and delivery in the requested order, then by ascending SKU. Return `NONE` if there is no match.
- Ten requests change quantity, alternatives, exclusions, earlier requirements and priorities. Each task adds one edit after turn ten. Ten edits cut the budget by one yuan and remove the last match. Ten raise it by one yuan to restore a match. Ten swap priorities and change the winning SKU. Of 150 decisions per language, 35 have no solution. Languages share catalogs, constraints and reference choices.
- The [generator](../src/lib/suite/challenge.ts) uses fixed seeds, checking feasibility and answer changes before inference. Tasks share a procurement template across eight categories. Independent human review remains pending. This measures performance on that task family. Each configuration ran once. Difference intervals use 2,000 paired bootstrap draws of whole tasks. Core and Challenge are independently resampled, keeping each task's turns together.
- Both runs share model IDs, inference settings and routing below. Routing uses the full history to determine when turn six begins. Challenge used up to 22 concurrent decisions and Core up to 16. The standard profile pools the 300 Core main turns and all 150 Challenge decisions, including the edits. Selecting only one suite uses its 300 or 150 decisions. Custom weights change quality scores and retain every timed decision in each active suite. P95 uses pooled raw times. Costs include replaced drafts at [standard prices](https://developers.openai.com/api/docs/pricing) before cache discounts.
- Run `corepack pnpm suite:weighted` to recompute rankings, gaps and intervals offline. Use `corepack pnpm suite:challenge-export` to rebuild inputs and references. **Paid collection** via `corepack pnpm suite:challenge` accepts the same hidden prompt or process variable as below. It resumes under `.specagent-lab/challenge` with an estimated USD 17 guard per process. On a full restart only saved usage is recovered. Verify new records with `corepack pnpm suite:weighted --challenge-directory .specagent-lab/challenge`.
- [English inputs](../public/benchmark/challenge-inputs-en.jsonl) · [English references](../public/benchmark/challenge-gold-en.jsonl) · [English recordings](../public/benchmark/challenge-en.json) · [Chinese inputs](../public/benchmark/challenge-inputs-zh.jsonl) · [Chinese references](../public/benchmark/challenge-gold-zh.jsonl) · [Chinese recordings](../public/benchmark/challenge-zh.json)

The two earlier runs are documented separately below for comparison.

## GPT-6 series · sku-low-v2

Published December 20, 2026. We tested [four OpenAI models](https://developers.openai.com/api/docs/models) individually and in three two-model cascades. [English](../public/benchmark/current-en.json) and [Chinese](../public/benchmark/current-zh.json) recordings contain independent calls for all seven configurations. We rank each task language and board separately. Select a name to inspect category scores, requests, raw answers, call durations and token use.

All three cascades reduced estimated cost and increased mean latency in both languages compared with running their second model alone. Luna → Astra gained three Chinese turns and Luna → Sol gained one English turn. Both intervals include zero. Luna → Terra lost one English turn. Across both languages, the 5,794 recorded calls cost an estimated USD 3.57 at standard rates.

### English single models

| Rank | Model | Main /300 | Joint /30 | Mean ms | USD/1k |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | GPT-6.2 Sol | 296 | 30 | 1346 | 0.4841 |
| 2 | GPT-6.1 Terra | 294 | 29 | 1626 | 0.3383 |
| 3 | GPT-6.3 Astra | 293 | 29 | 1652 | 1.9942 |
| 4 | GPT-6 Luna | 289 | 28 | 1525 | 0.0625 |

### English model teams

| Rank | Team | Main /300 | Joint /30 | Escalated /300 | Mean ms | USD/1k | Pass Δ and 95% interval (pp) | Time Δ | Cost Δ |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Luna → Sol | 297 | 30 | 161 | 2261 | 0.3539 | +0.33 [0.00, +1.00] | +68.0% | -26.9% |
| 2 | Luna → Terra | 293 | 29 | 161 | 2344 | 0.2616 | -0.33 [-1.00, 0.00] | +44.2% | -22.7% |
| 2 | Luna → Astra | 293 | 29 | 162 | 2438 | 1.2640 | 0.00 [0.00, 0.00] | +47.6% | -36.6% |

### Chinese single models

| Rank | Model | Main /300 | Joint /30 | Mean ms | USD/1k |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | GPT-6.3 Astra | 295 | 30 | 1522 | 2.2983 |
| 2 | GPT-6.1 Terra | 292 | 30 | 2006 | 0.4011 |
| 3 | GPT-6.2 Sol | 288 | 30 | 1267 | 0.5445 |
| 4 | GPT-6 Luna | 283 | 28 | 1456 | 0.0685 |

### Chinese model teams

| Rank | Team | Main /300 | Joint /30 | Escalated /300 | Mean ms | USD/1k | Pass Δ and 95% interval (pp) | Time Δ | Cost Δ |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Luna → Astra | 298 | 30 | 170 | 2315 | 1.5182 | +1.00 [0.00, +2.67] | +52.1% | -33.9% |
| 2 | Luna → Terra | 293 | 30 | 171 | 2379 | 0.3104 | +0.33 [-0.67, +1.33] | +18.6% | -22.6% |
| 3 | Luna → Sol | 290 | 29 | 169 | 2180 | 0.4051 | +0.67 [-0.67, +2.00] | +72.0% | -25.6% |

### What the rankings measure

- Each configuration answers the same 30 shopping briefs over ten turns, with 30 additional single-edit contrasts. An answer must contain only an eligible catalog SKU, or `NONE` when there is no match. A truncated final answer fails. Joint pass requires turn ten and the contrast to both pass.
- Each cascade makes its own fresh Luna call. It keeps a listed SKU in turns one through five. From turn six onward, or earlier on `NONE`, malformed output or an unknown SKU, a second model independently receives the same original request and catalog. The last answer counts. The router cannot see the answer key. A listed SKU can still violate a requirement.
- We used Chat Completions, low reasoning effort, a 512-token completion limit including reasoning, and no seed or temperature override. The `core-30-v1` input fingerprint is shared with the archive. The [inference profile and policy](../src/lib/suite/current.ts) distinguish this run. Model IDs are those returned by the API. A later rerun may yield different results.
- Mean time, P95, escalation and cost use the 300 main turns. Wall time includes network, routing and sequential calls. We rotated dispatch order with up to 16 independent decisions in flight. Cost uses reported tokens from all calls including replaced drafts, at [standard rates](https://developers.openai.com/api/docs/pricing) without cache discounts. The trace browser and total recording cost also include the 30 contrasts. Interrupted work outside the completed records may incur additional charges.
- Each team's baseline is its second model running alone. Pass-rate differences use 2,000 paired bootstrap samples of the 30 complete tasks. The two languages share scenarios. Rankings are point estimates on a public regression set with one run per configuration.

### Reproduce the rankings

Run `corepack pnpm suite:rankings` offline. Add `--locale en` or `--locale zh` to select a language. The [validator](../src/lib/suite/current-record.ts) checks the input hash, model IDs, call order, router decisions and coverage before regrading.

For a **paid** collection on Node.js 24.5 or newer, run `corepack pnpm suite:current`. Enter the API key at the hidden prompt or provide a process-scoped `OPENAI_API_KEY`. The [collector](../scripts/measure-current.ts) sends public probes to the official API and resumes from `.specagent-lab/current`. Use a fresh working directory for an independent run. Verify the new files with `corepack pnpm suite:rankings --directory .specagent-lab/current`. Public files are never overwritten by this command.

## [Legacy single models](https://spec-agent-lab.vercel.app/leaderboard?run=legacy) · sku-replay-v1

December 19, 2026. The [RoboDojo preview](https://robotwin-platform.github.io/leaderboard.html) inspired the metric controls. All scores come from SpecAgent Lab's public shopping regression set. Select a column to rank, open a model to see eight category scores and download its recording, or export the current rankings as CSV. CSV rates are fractions.

| Model | English passes | English joint | Chinese passes | Chinese joint | Recordings |
| --- | ---: | ---: | ---: | ---: | --- |
| GPT-5.4 mini | 242/300 | 15/30 | 199/300 | 9/30 | [EN](../public/benchmark/openai-en.json) · [ZH](../public/benchmark/openai-zh.json) |
| GPT-5.4 nano | 202/300 | 4/30 | 130/300 | 1/30 | [EN](../public/benchmark/openai-en.json) · [ZH](../public/benchmark/openai-zh.json) |
| Qwen3 4B Instruct 2507 | 222/300 | 1/30 | 179/300 | 3/30 | [EN](../public/benchmark/qwen-en.json) · [ZH](../public/benchmark/qwen-zh.json) |
| Qwen3 1.7B | 207/300 | 2/30 | 183/300 | 1/30 | [EN](../public/benchmark/qwen-17-en.json) · [ZH](../public/benchmark/qwen-17-zh.json) |
| Qwen3 0.6B | 55/300 | 2/30 | 77/300 | 0/30 | [EN](../public/benchmark/qwen-en.json) · [ZH](../public/benchmark/qwen-zh.json) |

### Ranking rules

- Rank languages separately. All models receive the same user prefix and catalog for each of 30 tasks over ten turns. Early and late slices contain 150 turns each. Each chart point covers 30 decisions. There are 281 solvable and 19 unsolvable main turns. Joint pass requires a correct answer on turn ten and its single-edit contrast.
- Only complete, metered runs with verified model IDs and matching fingerprints qualify. Higher rates and lower mean or P95 times win. Ties on unrounded values use competition ranks (1, 1, 3). Ranks reflect point estimates. Qwen3 1.7B passed four more Chinese turns than 4B, with a paired task bootstrap 95% interval of −9.7 to +12.7 percentage points. A consistent lead remains unproven.
- Local calls ran sequentially on an RTX 5060. The repeated 4B control against 1.7B returned identical answers to all 660 original probes across languages. Only the original 4B run counts. The `small` and `large` fields identify roles within a recording. For OpenAI they map to nano and mini respectively.
- The official Chat Completions API used March 17, 2026 snapshots, temperature zero, seed 42, reasoning disabled and a 32-token output cap. Up to four requests were in flight. One Chinese mini response reached the limit with invalid formatting and counted as a failure. API timings include network and service latency. Compare speed within a runtime.
- The 1,320 successful API calls cost an estimated USD 0.179 using [nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) and [mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) standard rates before cache discounts or other billing adjustments. No dollar cost is inferred from local weights.

### Reproduction

```sh
corepack pnpm exec tsx --test tests/suite-leaderboard.test.ts
corepack pnpm suite --score public/benchmark/openai-en.json
```

The [ranking code](../src/lib/suite/leaderboard.ts) regrades raw responses on the server. These checks run offline. To collect the extra local pair, use the Windows launcher with `-CoreSuite -Medium -SuiteLocale en` or `-CoreSuite -Medium -SuiteLocale zh` and add `Qwen3-1.7B-Q8_0.gguf` to the model directory.

[Live API collection](../scripts/run-openai-suite.ts) incurs charges. Use Node.js 24.5 or newer and run `corepack pnpm run suite:openai --locale en --resume`. Enter the key at the hidden prompt or set `OPENAI_API_KEY` for the process. Change `en` to `zh` or omit the language for both. Files default to the ignored `.specagent-lab/openai` directory. Only public task inputs go to the official endpoint. The runner caps each invocation at 1,500 attempts and a conservative estimated USD 3. Transport and rate-limit failures can retry. Timing covers the successful request only. No retries were needed for the published GPT-5.4 calls.
