# SpecAgent Lab dataset cards and protocols

[简体中文](README.zh-CN.md) · [Project home](../../README.md) · [Recorded comparison](../../docs/core-30.md)

## OpenAI retest on the three public 120-task sets

[Per-configuration CSV](openai-120.csv) · [Findings](../../docs/leaderboard.md) · [Dispatch and pricing](../../scripts/hybrid/openai-plan.ts)

The original files and task IDs stay fixed. The OpenAI runs took place after publication. Each configuration makes three fresh decisions on each order. The last request is scored by exact match. L1, L2 and L3 have 40 orders each, split equally between Chinese and English. GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol and GPT-6.3 Astra use the official Chat Completions endpoint, low reasoning effort, 1,536 completion tokens at most and 24 concurrent jobs. Each new policy starts from an independent call. The model receives only the prompt derived from the order.

| Release | OpenAI calls by decision | Combined boards | Per-task counts |
| --- | --- | --- | --- |
| Graded 120 | [Records](graded-openai-observations.json) | [Summary](graded-expanded.json) | [Counts](graded-expanded-items.json) |
| Route 120 | [Records](adaptive-openai-observations.json) | [Summary](adaptive-expanded.json) | [Counts](adaptive-expanded-items.json) |
| Hybrid 120 | [Records](hybrid-openai-observations.json) | [Summary](hybrid-expanded.json) | [Counts](hybrid-expanded-items.json) |

Each `*-expanded-observations.json` combines the original and the new records. The original task hash identifies the source release. The supplement also binds its roster, model settings and prices through `protocolHash`. The combined `recordHash` covers all observations. A blank or invalid choice is published as null. No raw API response or request ID is published.

The CSV reports total time and [standard uncached API cost](https://developers.openai.com/api/docs/pricing) for all calls. The check and fallback columns are components of those totals. Per-decision overhead averages over all 360 decisions. A correction is a failed first answer followed by a correct retry. An overturned answer is the reverse. The two API providers were tested separately. Use within-batch comparisons to assess latency.

Verify the release offline from the repository root using Node 24 and the locked dependencies.

```sh
corepack pnpm suite:graded-expand
corepack pnpm suite:route-expand
corepack pnpm suite:hybrid-expand
corepack pnpm suite:openai-120-report
```

For a **paid replication** in a separate checkout, run `corepack pnpm suite:openai-120` with a process-scoped `OPENAI_API_KEY` or the hidden prompt. It resumes from private journals under `.specagent-lab`. The collector reserves the maximum output and a conservative input allowance per request. The three local limits are $4.50 for Hybrid, $6 for Graded and $9 for Route. Interrupted requests without known charges can consume the reserve. Hybrid collects the six primary configurations before the two Astra configurations. Run `corepack pnpm suite:openai-120-export` and add `--write` to each verification command above to replace the copies in that checkout.

## Hybrid 120 · Mixed inputs and L3 checks

[Protocol](../../docs/hybrid-120-protocol.md) · [Results](../../docs/leaderboard.md) · [Check and fallback costs](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams#hybrid-routes)

`hybrid-120-v1` keeps the Graded 120 structure and excludes all Graded, Route 120 and pilot catalogs. Each level has 20 Chinese and 20 English orders, including four infeasible cases. Each configuration runs independently three times. Only a normal stop and an exact final ID or correct NONE score one. The boards distinguish full, compact and mixed input. The L3 checker can verify optimality for these tasks. It only decides whether to retry. The retry receives the full original order plus a fixed review reminder. The final answer stands unchanged.

- [Tasks](hybrid-tasks.json) include original, compact and L3 retry inputs, references and collection settings. The live router only receives the original messages.
- [Observations](hybrid-observations.json) contain sanitized choices, model, usage and latency per stage. Check time is part of local time. Invalid outputs become null.
- [Per-task hits](hybrid-items.json) and [both rankings with paired intervals](hybrid.json) rebuild offline as shown below. Components are spread over all decisions and already included in total time and cost.

```sh
corepack pnpm suite:hybrid-export
corepack pnpm suite:hybrid-report
git diff --exit-code -- public/benchmark
```

For a paid run in a separate checkout, run `corepack pnpm suite:hybrid` with the hidden prompt or `PARATERA_API_KEY`. Run `corepack pnpm suite:hybrid-report --from-journal` to replace that checkout’s public results with the collected observations.

## Route 120 · Adaptive routing

[Results by level](../../docs/leaderboard.md) · [Frozen protocol](../../docs/route-120-protocol.md) · [Single models](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive) · [Teams](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams)

`route-120-v1` uses the Graded 120 task format with fresh catalogs. Each level has 20 Chinese and 20 English orders, including four infeasible orders. Four models cover 15 configurations, each run independently three times. The exact final ID or a correct NONE earns one point. Compact entries test systems that extract current constraints from the conversation. The four full-history singles measure unassisted multi-turn performance.

- [Tasks and protocol parameters](adaptive-tasks.json) include original and compact requests, references, roster, request settings and official prices. The live router only receives the original messages.
- [Observations](adaptive-observations.json) record usage, time and sanitized IDs at each stage, including discarded drafts and fallback. Invalid outputs become null. The interruption log uses status 0 when no usable HTTP response arrived.
- [Per-task hits](adaptive-items.json) and [stratified results](adaptive.json) rebuild offline. Fees use model-specific input and output rates per call. Times include retry waits. Interrupted requests without usage cannot be priced.

Run from the repository root for offline verification. The report also shows mean times after removing whole tasks affected by interruptions as a sensitivity check. Rankings include all 120 tasks.

```sh
corepack pnpm suite:route-export
corepack pnpm suite:route-report
git diff --exit-code -- public/benchmark
```

For a paid run, use a separate checkout. Run `corepack pnpm suite:route` with `PARATERA_API_KEY` or the hidden prompt. Then run `corepack pnpm suite:route-report --from-journal` to replace the public results in that checkout with the new measurements.

## Graded 120 · Public tasks

[Singles](https://spec-agent-lab.vercel.app/leaderboard?run=graded) · [Teams](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams) · [Protocol](../../docs/graded-120-protocol.md) · [Results](../../docs/leaderboard.md)

Each level has 40 distinct shopping orders, half in Chinese and half in English, including four infeasible orders. L1 restates the final filters for a choice of five. L2 tracks changes to six requests with shipping across eight options. L3 adds two-item bundles with shared shipping across eight requests. The last edit always changes the correct choice. These tasks are public, so future runs need to disclose possible exposure.

- [Tasks](graded-tasks.json) include the catalog, rules before and after the change, both references, display turns (`messages`) and exact submitted messages (`input`). Only `input` goes to the endpoint.
- [Observations](graded-observations.json) contain one or two calls per decision. Only trimmed ID-shaped replies or `NONE` are retained. A null represents a format failure. Time is in milliseconds and includes both calls on fallback. No unverified prices are imputed.
- [Per-task hits](graded-items.json) count correct decisions out of three per entry. A split means at least one single model passed twice or more and another passed once or less. [Summary](graded.json) ranks all recorded decisions and includes paired team comparisons.

Run `corepack pnpm suite:graded-export` then `corepack pnpm suite:graded-report` to regenerate the tasks and rescore the recordings offline. A fresh paid collection requires a clean checkout with no local journal and a Paratera key. Run `corepack pnpm suite:graded` and then `corepack pnpm suite:graded-report --from-journal` in that separate checkout. The latter replaces the exported recordings and scores there. Do not mix runs with different parameters.

## Frontier 100 · Hidden tasks

The [single-model](https://spec-agent-lab.vercel.app/leaderboard) and [team](https://spec-agent-lab.vercel.app/leaderboard?board=teams) boards combine 50 Chinese and 50 English orders. Each order appears in one language. The final change always alters the correct answer. The model reads all ten user turns in one request and returns a single final code or `NONE` if no kit qualifies.

| Design | Details |
| --- | --- |
| Catalog | Four groups of five options or five groups of four give 625 or 1,024 possible kits before filtering. |
| Last change | A new budget, swapped price and speed priorities, lower load limit, excluded store or restored limits. Each appears in 20 tasks. |
| Checks | A [generator](../../scripts/hidden/tasks.ts) draws fresh catalogs. An [independent solver](../../scripts/hidden/verify.ts) reads the displayed orders and checks 164,900 combinations across turns nine and ten. Ten final orders are infeasible. |
| Scoring | Every attempt has equal weight. An exact match on a normally completed response passes. Truncation fails. Teams earn credit on the last answer and pay for every call in the sequence. |

The [protocol and dataset fingerprint](../../docs/frontier-100-protocol.md) were committed before the first request. We keep the questions, reference answers and responses private. [Anonymous records](hidden-observations.json) include task strata, pass flags, models, times, token counts and finish reasons. Run `corepack pnpm suite:hidden-report` to reproduce the [rankings and intervals](hidden.json) offline. Checking the underlying grades requires the private tasks. See the [report](../../docs/leaderboard.md).

### Same-vendor and cross-vendor comparison

Each of the 12 models and nine teams completed three runs. OpenAI used low reasoning effort. Paratera requests asked for thinking to be disabled, subject to model support. Both requested a 1,536-token completion limit. Usage includes discarded drafts. Unknown prices are missing. Reasons for fallback and counts of abstentions appear only in aggregate.

GLM-4.5-AirX and Qwen3.8-Flash each pair with both GLM-5.2 and Qwen3.8-Max. The two diagonal pairs and two cross-vendor pairs each contribute 600 decisions per side. Exploratory intervals for accuracy, fallback, latency and token differences preserve all four configurations and three runs together for each task. [Team comparison](https://spec-agent-lab.vercel.app/leaderboard?board=teams#vendor-comparison) · [Original OpenAI panel](hidden-openai.json)

The same four teams also ran on the last turn of 30 public single-item tasks, three times in each language. A draft must finish and pick an in-budget catalog item to bypass fallback. Scoring checks every requirement. Rebuilding the [Core 30 summary](core-vendor.json) from [720 observations](core-vendor-observations.json) keeps both translations together in every resample. These results are separate from Frontier 100.

## Frontier 32 · Cross-store orders

The [single-model](https://spec-agent-lab.vercel.app/leaderboard?run=frontier) and [model team](https://spec-agent-lab.vercel.app/leaderboard?board=teams&run=frontier) archives retain `frontier-32-v1`. This independent run uses `bundle-low-v1`, low reasoning effort and a completion limit of 1,536 tokens including reasoning.

Each of 32 synthetic orders has ten user turns and a single subsequent edit. The buyer picks one option per group across three stores. A store-level discount applies once when its subtotal reaches the threshold, then its fee applies once. Total load, slowest delivery, store limits and incompatible items interact. Price or speed takes priority as specified, with the other objective second and ascending combination code last. Output the letters in group order, or `NONE` when infeasible.

| Language | Model-visible requests | Gold answers | Recorded calls |
| --- | --- | --- | --- |
| English | [Prompts](frontier-inputs-en.jsonl) | [Gold](frontier-gold-en.jsonl) | [Runs](frontier-en.json) |
| Chinese | [Prompts](frontier-inputs-zh.jsonl) | [Gold](frontier-gold-zh.jsonl) | [Runs](frontier-zh.json) |

- Four catalog sizes contain 27, 64, 256 or 625 possible kits before filtering, with eight tasks each. Categories frame the orders. They share a mathematical structure and do not test specialist knowledge. English and Chinese use the same underlying offers.
- The default score gives 20% to turn four, 30% to turn seven and 50% to passing both turn ten and its follow-up edit. The 128-decision raw rate counts every decision equally. Timing and cost cover every call, including replaced drafts. [Ranking method and paired results](../../docs/leaderboard.md).
- A [fixed generator](../../src/lib/suite/frontier.ts) uses catalog constraints to select instances and force an answer change. Its [independent verifier](../../tests/frontier-gold.test.ts) reads the visible requests and checks every possible kit. Human review is pending. Once published, these are regression tasks.
- Run `corepack pnpm suite:frontier-export` to regenerate prompts and references. Run `corepack pnpm suite:frontier-report` to check dataset fingerprints and regrade both languages offline.

## Core 30 · Single-item orders

Dataset `core-30-v1` tests whether a model can track a changing brief, choose any item that meets every requirement, and abstain when the catalog has no solution.

The [GPT-6 run on Core 30](../../docs/leaderboard.md) uses a separate inference profile, `sku-low-v2`. The [English](current-en.json) and [Chinese](current-zh.json) recordings include every retained call, including replaced answers. Run `corepack pnpm suite:rankings` to verify and score both files offline. The task inputs and answer keys are shared with the original `sku-replay-v1` protocol described below. The two inference profiles are ranked separately.

## Challenge 30 and weighted rankings

The [previous leaderboard](https://spec-agent-lab.vercel.app/leaderboard?run=challenge) gives 20% to the original 300 Core turns, 50% to 90 new volume orders at turns 3, 5 and 8, and 30% to 30 new turn-ten pairs. Both decisions in each pair must pass. Earlier Core contrasts remain diagnostic. Adjust weights in the browser or select [Core only](https://spec-agent-lab.vercel.app/leaderboard?weights=core). See the [method and comparison](../../docs/leaderboard.md) for eligibility, cost, intervals and limitations.

The separate release `challenge-30-v1` uses `checkout-low-v1`. Each task has ten user turns and an additional single change. The [generator](../../src/lib/suite/challenge.ts) fixes 8–10 offers, stock, shipping times, fees, coupons and feature constraints per task. Select the unique best affordable offer under the current priorities or return `NONE`. The two languages share synthetic data and use the same procurement template. References are checked by an independent program. Human review is pending.

| Language | Inputs | Gold | Recorded calls |
| --- | --- | --- | --- |
| English | [Prompts](challenge-inputs-en.jsonl) | [Answers](challenge-gold-en.jsonl) | [Runs](challenge-en.json) |
| Chinese | [Prompts](challenge-inputs-zh.jsonl) | [Answers](challenge-gold-zh.jsonl) | [Runs](challenge-zh.json) |

Run `corepack pnpm suite:challenge-export` to regenerate the files with model inputs and gold answers. Use `corepack pnpm suite:weighted` to regrade both sets offline. The [dataset fingerprint](../../src/lib/suite/protocol.ts) uses the shared input and reference serializer. The actual inference profile in the input files and recording header specifies low reasoning and a 512-token limit. The following sections describe the original Core suite.

## Scope and provenance

The [index](tasks-en.jsonl) tags 102 bilingual ten-turn tasks. For 60 open scenarios and 12 catalog development tasks the tags describe intended coverage. The other 30 tasks come from the public `holdout` split of the [shopping collection](../../src/lib/assessment/cases.ts). This release keeps their IDs for regression testing. Collect fresh scenarios and freeze policies before assessing generalization to unseen tasks.

The project supplies synthetic briefs, catalog data and annotated requirements. The added interventions were written with AI assistance and checked programmatically. Independent human validation of the references is pending. Eight categories cover laptops, headphones, software, air purifiers, sports watches, strollers, mattresses and robot vacuums. The dataset contains no production user logs. English and Chinese share goals and products, so their observations are dependent.

The [skill tree](../../src/lib/suite/coverage.ts) groups eight skills under dialogue, execution, evidence and decisions. Coverage counts unique tasks including contrasts. Profiles count main turns. History and updates both cover turns with prior context. Instruction following and grounding cover every main turn. Quantitative reasoning flags a tag-compatible item at or above the budget. Abstention flags empty sets. These slices overlap and cannot identify independent causes. Tool use and planning have no Core 30 scores.

Of 300 main turns, 19 have no match. Each task has one [authored intervention](../../src/lib/suite/dataset.ts) following turn ten. It changes the budget or adds, removes or replaces one requirement. Seventeen pairs go from a solution to none, six go the other way and seven change the eligible products. No pair shares an acceptable answer. The extra message also changes context length, which limits causal interpretation.

## Files and scoring

| File | Contents |
| --- | --- |
| [Inputs](inputs-en.jsonl) | ID, two messages and decoding parameters per request. Remove `id` and add the model name for inference. |
| [Answer keys](gold-en.jsonl) | Active constraints, all acceptable SKUs, acceptance checks and skills keyed by ID. A contrast has `turn=10` for its anchor and one more user instruction. |
| [Manifest](manifest-en.jsonl) | Versions, language, count and SHA-256 of the compact JSON array of ordered input and gold row pairs. |
| [Measurements](qwen-en.json) | Model names, UTC start, full dataset fingerprint, raw answers, elapsed milliseconds and token counts. The UI and CLI recompute grades from local references, rejecting unknown or duplicate IDs and embedded grades. The fingerprint checks data compatibility. Model and timing provenance still depend on the producer. |

For each turn both models receive the same chronological user prefix and all SKUs, prices and localized tags in the category. Requests exclude assistant outputs, future messages, skill labels and references. There is one generation per model with no retrieval, retry, routing or fallback. The [grader](../../src/lib/suite/protocol.ts) accepts any single exact SKU that costs at most the active budget and satisfies all active tags. After trimming outer whitespace, uppercase `NONE` is the only valid answer for an empty set. Request failures count as failures and block release. A model mismatch or malformed usage response stops collection.

Report main pass rate over 300 turns. Report the fraction passing both turn ten and its contrast separately. Direct checks exclude runtime failures. False refusals use solvable turns as denominator. False recommendations count known catalog selections on unsolvable turns. Unknown IDs and invalid formats are tracked separately. Budget and tag compliance use known selections. A wrong answer valid on the preceding turn suggests stale information. Failure clusters group primary error and type of change while retaining all secondary evidence.

## Reproduction

Use Node.js 24 and pnpm 10.33.0 at the repository root. Run `corepack pnpm install --frozen-lockfile` once. These commands require no models or keys. For Chinese use `zh` and `qwen-zh.json`.

```sh
corepack pnpm suite --locale en --export .specagent-lab/core
corepack pnpm suite --score public/benchmark/qwen-en.json --report .specagent-lab/report.json
corepack pnpm dev
```

[Benchmark](http://localhost:3000/suite) loads the recording for the interface language. Browser verification uses localhost or HTTPS. Imports accept up to 5 MB. Follow the [example run](qwen-en.json) with both `small` and `large` readings for every ID. Record positive `ms` from just before the local HTTP request through JSON parsing. Use `null` for unknown token counts. For request failures supply `runtime: true`, an empty answer and both token counts null. Bump the protocol or dataset version and regenerate the manifest when changing decoding, prompts, scoring or tasks.

**Live inference.** On Windows with Vulkan, place `Qwen3-0.6B-Q8_0.gguf` from [Qwen](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) and `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` from [Unsloth](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) in the model directory. Extract [llama.cpp b13494](https://github.com/ggml-org/llama.cpp/releases/tag/b13494) Windows Vulkan x64 under `engine` there. The [launcher](../../scripts/run-local-p0.ps1) verifies hashes, warms both servers, disables thinking and prompt caching and stops its own processes. The order alternates by probe. Temperature is zero, seed 42, output cap 32 tokens. Quantization, hardware and inference implementation may change outputs and timings.

```powershell
powershell -File scripts/run-local-p0.ps1 -CoreSuite -ModelDir D:\models -SuiteLocale en -SuiteOutput .specagent-lab/new.json
powershell -File scripts/run-local-p0.ps1 -CoreSuite -ModelDir D:\models -SuiteLocale en -ProbeIds failed.json -SuiteOutput .specagent-lab/retry.json
```

Alternatively, supply two local chat completion servers. Aliases must match the model IDs returned. Add `--ids failed.json` to use a nonempty string array of IDs from Failure review. Subsets are diagnostic only. Keep hardware and pricing assumptions consistent across versions.

```sh
corepack pnpm suite --locale en --small-port 18081 --large-port 18082 --small-model Qwen3-0.6B-Q8_0 --large-model Qwen3-4B-Instruct-2507-Q4_K_M --output .specagent-lab/new.json
corepack pnpm suite --score .specagent-lab/new.json --baseline public/benchmark/qwen-en.json --candidate small --reference small --report .specagent-lab/diff.json
```

## Review and release

For the [five legacy models](https://spec-agent-lab.vercel.app/leaderboard?run=legacy), see the [recordings, inference settings and ranking rules](../../docs/leaderboard.md).

[Judge Lab](http://localhost:3000/suite?view=judge) starts empty. Use separate browser profiles and distinct aliases for two reviewers on the same run. Review shuffled A/B responses, lock each vote and optionally reveal identities and references afterward. Identical answers receive the same verdict. Critical failures require evidence. Votes stay in the browser. Export JSON and import both sets together. Check aliases, answers and notes for privacy before sharing. UI masking provides no identity verification or tamper protection.

Agreement covers overlapping submitted pairs, counting both model answers even when identical. Pairs with runtime failures are skipped. Compare against a peer or deterministic grades using a confusion matrix, raw agreement, Cohen’s κ and detection of critical failures. κ is undefined without overlap or when expected agreement equals one. Human judgments remain separate.

[Analysis](../../src/lib/suite/analysis.ts) uses 2,000 fixed-seed bootstrap draws of whole paired tasks, reporting the 2.5th and 97.5th percentiles of candidate minus baseline on main turns. Relative cost is `(input tokens + 4 × output tokens) × weight` with 0.2 for small and 1 for large. These are scenario weights. The Pareto frontier maximizes pass rate and minimizes mean latency and relative cost. Switching to large after turns 3, 5 or 7 reuses measurements. Switching and rescue overhead are unmeasured.

Default comparison is small vs large in one run, or small vs small with a separate baseline. Require matching language, dataset fingerprint and versions, all 330 pairs and complete metering. A pilot also requires the lower 95% pass-rate difference bound at least zero, no loss in jointly correct contrasts, no new false recommendations across all probes and lower mean latency and relative cost. These project criteria generate an offline recommendation only.
