# Core 30 leaderboards

[简体中文](zh/leaderboard.md) · [Single models](https://spec-agent-lab.vercel.app/leaderboard) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) · [Dataset card](../public/benchmark/README.md)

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
