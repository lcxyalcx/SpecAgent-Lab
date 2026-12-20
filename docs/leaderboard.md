# SpecAgent Lab leaderboards

[简体中文](zh/leaderboard.md) · [Single models](https://spec-agent-lab.vercel.app/leaderboard) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) · [Dataset card](../public/benchmark/README.md)

## OpenAI API retest · December 20, 2026

[Graded 120](https://spec-agent-lab.vercel.app/leaderboard?run=graded) · [Route 120](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams) · [Hybrid 120](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams) · [All configurations](../public/benchmark/openai-120.csv) · [Data and verification](../public/benchmark/README.md)

**On Hybrid 120, Luna Hybrid answered 20 more requests correctly than Sol alone at 74.9% lower estimated cost. It took 641 ms longer on average.** We resampled whole tasks 20,000 times within language and difficulty, keeping the trials paired. The accuracy gain was 5.56 percentage points with a 95% interval of [+1.39, +10.28]. The latency interval was [+585, +699] ms. The cost interval was [−$0.487, −$0.415] per 1,000 decisions.

| Suite | Model and policy | Hits / 360 | Accuracy | Mean (ms) | USD / 1k | Retries |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Graded | Sol | 332 | 92.22% | 1,181 | 0.6123 | 0 |
| Graded | Luna → Sol · V1 | 319 | 88.61% | 2,004 | 0.1743 | 45 |
| Route | Terra | 321 | 89.17% | 1,951 | 0.4727 | 0 |
| Route | Adaptive | 327 | 90.83% | 1,475 | 0.4459 | 0 |
| Route | Sol | 328 | 91.11% | 1,191 | 0.6109 | 0 |
| Route | Sol · Compact | 354 | 98.33% | 1,078 | 0.3346 | 0 |
| Route | Terra · Compact | 356 | 98.89% | 1,907 | 0.3466 | 0 |
| Route | Level only · Compact | 354 | 98.33% | 1,549 | 0.3118 | 0 |
| Route | Adaptive · Compact | 353 | 98.06% | 1,713 | 0.3044 | 12 |
| Hybrid | Luna | 317 | 88.06% | 1,799 | 0.0967 | 0 |
| Hybrid | Terra | 325 | 90.28% | 1,923 | 0.4778 | 0 |
| Hybrid | Sol | 328 | 91.11% | 1,156 | 0.6064 | 0 |
| Hybrid | Astra | 326 | 90.56% | 1,489 | 2.5687 | 0 |
| Hybrid | Luna → Sol · V1 | 316 | 87.78% | 1,940 | 0.1768 | 50 |
| Hybrid | Luna → Sol · Hybrid | 348 | 96.67% | 1,797 | 0.1522 | 24 |

- **Hybrid 120** sends the full L1 conversation to Luna. At L2, Luna receives the latest constraints and prices with shipping. At L3, Luna sees all eight turns and a local check tests the answer against all nine pairs. The check accepted 96 of 120 L3 answers. Sol got a fresh request with a fixed reminder for the remaining 24, correcting 15 and missing nine. [Replay trial 2 of H004](https://spec-agent-lab.vercel.app/compare?run=hybrid&lang=zh&task=H004&repeat=2&team=luna-hybrid) to see the discarded draft. Averaged across all 360 decisions, retries account for 101.56 ms and $0.0648 per 1,000 decisions, already in the totals. Compared with V1 on the same pair, Hybrid got 32 more decisions right and saved 143 ms on average. The estimated saving of $0.025 per 1,000 decisions remains uncertain, with a 95% cost difference interval of [−$0.067, +$0.017]. Both L2 input and L3 checking differ from the feasibility policy.
- **Graded 120** accepts a feasible first answer from Luna, even when a better choice exists. An abstention, invalid output or failed constraint triggers a second model. Luna → Sol retried 45 times and finished 13 hits behind Sol alone. The accuracy gap was −3.61 percentage points with a 95% interval of [−6.11, −1.39]. The vendor crossover retains only the original four GLM and Qwen pairings.
- **Route 120** sends L1 and L2 to Terra and L3 to Sol under level-only routing. Adaptive routing also sends L1 capacity revisions to Luna first. With the original conversations, adaptive routing got six more decisions right than Terra alone (95% interval for the difference of [0, +3.89] percentage points). It averaged 476 ms less and cost 5.7% less than Terra, but took 283 ms longer than Sol. With compact prompts, all 12 retries fixed mistakes. Adaptive still finished one hit behind level-only and took 165 ms longer on average. Changing the input had a larger effect. Sol alone got 26 more decisions right, averaged 113 ms less and cost 45.2% less when given the latest constraints and an item table in place of the conversation.

The 28 new configurations produced 10,080 decisions and 10,572 calls, including 492 retries. They used 3,435,521 tokens at an estimated $5.7756. Each suite has 120 distinct orders with three trials per configuration. GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol and GPT-6.3 Astra ran on the official OpenAI endpoint with low reasoning effort. Every team made its own first request. Latency includes local work, checks and all sequential calls. Costs apply [standard uncached rates](https://developers.openai.com/api/docs/pricing) to each call. The tasks and references were public before the retest. Only order prompts went to the API. These comparisons are exploratory and intervals have no multiplicity adjustment. Provider comparisons also reflect timing, network and reasoning settings. The original three releases follow.

## Hybrid 120 · Mixed inputs and L3 checks

2026-12-20 · [Single models](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid) · [Teams](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams) · [Paired comparison](https://spec-agent-lab.vercel.app/leaderboard?run=hybrid&board=teams#hybrid-comparison) · [Protocol frozen before collection](https://github.com/lcxyalcx/SpecAgent-Lab/blob/2de997891fbdf12d265ba444094a8ac2f838be39/docs/hybrid-120-protocol.md)

**Hybrid led the team board with 211/360 correct (58.61%). None of the three primary comparisons established equal or better accuracy together with lower mean latency and cost.** Against full-history GLM-5.2, Hybrid gained 8.61 points, took 113 ms longer and cost 33.5% more. Against Adaptive · Compact it averaged 56 ms less and cost 74.5% more. Both the accuracy and latency intervals for the latter comparison cross zero.

### Performance on the same fresh orders

The 120 new orders retain the Graded 120 structure and exclude earlier catalogs. Each level has 20 Chinese and 20 English orders, including four infeasible cases. Four models cover 12 configurations, each run independently three times. Accuracy requires an exact final answer. The table lists six single-model configurations followed by six routing policies.

| Model or policy | Accuracy % | L1 % | L2 % | L3 % | Mean s | P95 s | USD/1k | Fallbacks/360 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3.8-Max · Compact | 51.67 | 72.50 | 60.83 | 21.67 | 2.624 | 12.050 | 0.7274 | 0 |
| GLM-5.2 | 50.00 | 75.00 | 36.67 | 38.33 | 1.023 | 1.163 | 0.3725 | 0 |
| Qwen3.8-Max | 41.67 | 74.17 | 32.50 | 18.33 | 0.910 | 1.280 | 0.4709 | 0 |
| GLM-5.2 · Compact | 39.72 | 59.17 | 41.67 | 18.33 | 1.151 | 1.969 | 0.2136 | 0 |
| GLM-4.5-AirX | 25.28 | 43.33 | 20.83 | 11.67 | 0.423 | 0.779 | 0.2988 | 0 |
| Qwen3.8-Flash | 10.56 | 15.00 | 5.00 | 11.67 | 1.646 | 6.955 | 0.0827 | 0 |
| Hybrid | 58.61 | 71.67 | 60.83 | 43.33 | 1.136 | 1.992 | 0.4972 | 77 |
| Mixed input | 56.94 | 74.17 | 60.83 | 35.83 | 0.948 | 1.174 | 0.3783 | 0 |
| Adaptive · Compact | 51.67 | 78.33 | 61.67 | 15.00 | 1.192 | 2.628 | 0.2849 | 38 |
| Level only · Compact | 50.56 | 71.67 | 59.17 | 20.83 | 1.067 | 2.163 | 0.2578 | 0 |
| Adaptive | 48.33 | 80.00 | 35.83 | 29.17 | 0.930 | 1.273 | 0.4337 | 19 |
| Level only | 46.94 | 69.17 | 33.33 | 38.33 | 0.957 | 1.189 | 0.4408 | 0 |

### What did verification and fallback cost?

Both mixed policies send L1 history and L2 compact input to Qwen3.8-Max. L2 extracts current constraints, retains every item and adds shipping to each price. GLM-5.2 receives all eight L3 turns. Mixed input accepts the first answer. Hybrid checks only L3. The checker reconstructs the current constraints and tests shipping once per store, capacity, budget, deadlines, excluded stores, ranking and tie breaks. NONE passes only if no combination works. This can verify optimality within these structured tasks.

Of 120 L3 attempts, 43 first answers passed. For the other 77, Max received the full original input and a fixed review reminder. It had no access to the first answer, computed values or reference. The final check records the outcome and leaves the answer unchanged.

| First answer rejected for | Fallback calls | Corrected | Still incorrect |
| --- | ---: | ---: | ---: |
| A better feasible pair exists | 36 | 5 | 31 |
| NONE despite a feasible pair | 25 | 2 | 23 |
| A hard constraint violation | 16 | 2 | 14 |
| Total | 77 | 9 | 68 |

- **Local checks** averaged 0.0593 ms per L3 decision and 0.0198 ms across all 360 decisions. This includes checking the first answer, preparing the retry input and inspecting the final answer. No separate model judge was called.
- **Model fallback** added 564.12 ms per L3 decision and $0.3627 per thousand L3 decisions. Across the full panel these contributions were 188.04 ms and $0.1209, already included above. Nine retries succeeded. Of the 68 remaining failures, 58 incorrectly declared that no solution existed.
- **Within Hybrid**, L3 improved from 43/120 correct first attempts to 52/120 final answers. The independent Mixed input arm got 205/360 overall, six fewer than Hybrid. Each arm samples fresh responses, even on L1 and L2 where dispatch is identical. The overall accuracy interval against Mixed input crosses zero. We would keep the second call optional.

### Paired comparisons

Values are Hybrid minus each comparator, with paired 95% intervals. We resampled whole orders 20,000 times within level and language, keeping configurations and repetitions together. For each of the three prespecified controls at the top, the accuracy lower bound must be nonnegative and both upper bounds for mean latency and cost must be negative. Additional comparisons and level slices are exploratory. Intervals are unadjusted for multiple comparisons.

| Comparator | Accuracy difference (points) | Mean time difference (ms) | Cost difference (USD/1k) |
| --- | ---: | ---: | ---: |
| GLM-5.2 | +8.61 [+0.56, +16.67] | +112.99 [+69.19, +157.01] | +0.1246 [+0.1011, +0.1476] |
| Level only · Compact | +8.06 [+0.28, +15.56] | +68.83 [+9.05, +127.27] | +0.2394 [+0.2151, +0.2636] |
| Adaptive · Compact | +6.94 [-0.56, +14.17] | -55.66 [-188.81, +55.00] | +0.2123 [+0.1715, +0.2466] |
| Mixed input | +1.67 [-1.39, +4.72] | +188.01 [+146.94, +230.36] | +0.1188 [+0.0969, +0.1408] |
| Qwen3.8-Max · Compact | +6.94 [-1.39, +15.00] | -1488.05 [-1628.66, -1356.96] | -0.2302 [-0.2734, -0.1897] |
| Level only | +11.67 [+4.44, +18.89] | +179.41 [+133.26, +224.75] | +0.0564 [+0.0344, +0.0787] |
| Adaptive | +10.28 [+2.78, +17.78] | +205.97 [+148.45, +261.94] | +0.0635 [+0.0371, +0.0894] |

**False abstentions on L3 deserve the next test.** On L2 the switch from full-history Level only to compact input with the same Max model raised accuracy from 33.33% to 60.83%, a paired difference of +27.50 points [9.17, 45.83]. Keep that input choice. For L3, a future trial could ask the fallback to account for feasibility pair by pair, charging for the extra output tokens and time, with Mixed input as the control.

### Accounting and reproduction

Paratera completed 4,320 decisions and 4,454 calls, including 134 fallbacks and no interruptions. The 1,088,042 reported tokens cost an estimated $1.6051 at standard uncached rates. Each model's input and output are priced per stage, including rejected drafts. Latency includes local processing, verification and serial requests. Worker queues are excluded. Estimates exclude local compute and discounts. Gateway charges may differ. Qwen uses Beijing pricing. Sources include [Z.AI](https://docs.z.ai/guides/overview/pricing) · [Qwen3.8-Flash](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash) · [Qwen3.8-Max](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max).

[Observations and reproduction](../public/benchmark/README.md) · [Routing and verification](../scripts/hybrid/router.ts) · [Statistics](../src/lib/suite/adaptive-stats.ts)

## Route 120 · Adaptive routing

2026-12-20 · [Single models](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive) · [Teams](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams) · [Paired comparison](https://spec-agent-lab.vercel.app/leaderboard?run=adaptive&board=teams#adaptive-comparison) · [Protocol frozen before collection](https://github.com/lcxyalcx/SpecAgent-Lab/blob/d6427f5262cb2047ef35dfb064a6684b5c984455/docs/route-120-protocol.md)

**Adaptive · Compact reduced estimated cost. The evidence does not establish lower mean latency at equal or better accuracy.** Against V1 Flash → Max, cost per thousand decisions fell 48.8% and mean time fell 28.9%. Against full-history GLM-5.2, cost fell 29.0% and mean time rose 76.3%. Both accuracy intervals include losses. This run does not support a general switch.

### Results on 120 fresh orders

We used Graded 120 to choose the policy and the two primary controls, then replaced every catalog while retaining the three task formats. Each level has 20 Chinese and 20 English orders. Every entry answered every order independently three times. Accuracy requires an exact final choice. Full-history entries see the entire conversation. Compact entries extract the current constraints, retain every option and include shipping in each L2 price. A second implementation parsed the compact text, checked 880 candidate choices and confirmed the same optimum on all 120 orders. Compact results measure the model and input processing together.

| Model or route | Accuracy % | L1 % | L2 % | L3 % | Mean s | P95 s | USD/1k | Fallbacks/360 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3.8-Max · Compact | 54.72 | 78.33 | 62.50 | 23.33 | 3.194 | 11.753 | 0.7137 | 0 |
| GLM-5.2 | 49.17 | 76.67 | 50.00 | 20.83 | 1.050 | 1.173 | 0.3799 | 0 |
| Qwen3.8-Max | 45.00 | 80.00 | 39.17 | 15.83 | 0.959 | 1.068 | 0.4718 | 0 |
| GLM-5.2 · Compact | 44.17 | 65.83 | 49.17 | 17.50 | 1.137 | 1.823 | 0.2098 | 0 |
| GLM-4.5-AirX | 26.67 | 52.50 | 15.83 | 11.67 | 0.456 | 0.897 | 0.2987 | 0 |
| GLM-4.5-AirX · Compact | 26.39 | 41.67 | 33.33 | 4.17 | 1.800 | 9.530 | 0.5717 | 0 |
| Qwen3.8-Flash | 12.78 | 21.67 | 5.00 | 11.67 | 1.518 | 7.196 | 0.0762 | 0 |
| Level only · Compact | 55.56 | 80.83 | 70.00 | 15.83 | 1.846 | 2.407 | 0.2621 | 0 |
| Adaptive · Compact | 53.61 | 76.67 | 72.50 | 11.67 | 1.851 | 2.785 | 0.2699 | 38 |
| Adaptive | 49.17 | 85.83 | 39.17 | 22.50 | 0.958 | 1.278 | 0.4435 | 24 |
| Level only | 48.89 | 80.83 | 40.00 | 25.83 | 0.924 | 1.161 | 0.4365 | 0 |
| V1 · Qwen3.8-Flash → GLM-5.2 | 47.22 | 78.33 | 41.67 | 21.67 | 2.539 | 7.657 | 0.4462 | 351 |
| V1 · Qwen3.8-Flash → Qwen3.8-Max | 47.22 | 84.17 | 40.83 | 16.67 | 2.604 | 8.487 | 0.5268 | 342 |
| V1 · GLM-4.5-AirX → GLM-5.2 | 45.28 | 65.00 | 47.50 | 23.33 | 1.172 | 1.710 | 0.5542 | 241 |
| V1 · GLM-4.5-AirX → Qwen3.8-Max | 38.89 | 60.83 | 38.33 | 17.50 | 1.172 | 1.793 | 0.6252 | 246 |

### When does a first attempt pay off?

- **L1 single items.** On Graded 120, AirX got 32/60 capacity edits right and 20/60 ranking edits right. At the earlier mean speeds of AirX and Max, sequential fallback would save time only above 41.45% acceptance. Adaptive therefore tries AirX only on capacity edits. The checker scans all candidates for feasibility, a better option or a tie-break violation. It accepts NONE only if every item falls short. This can verify optimality on these structured tasks. It never supplies an answer. Max independently retries a rejected draft and its answer stands.
- **L2 constraint changes.** Both adaptive variants send these directly to Max. Compact input raised accuracy from 39.17% to 72.50%, a paired gain of 33.33 points with a 95% interval of [15.00, 50.83]. Identical inputs and model choices are sampled independently across entries and can yield different scores.
- **L3 two-item orders.** GLM-5.2 led this level in calibration. Its adaptive accuracy fell from 22.50% to 11.67% with compact input. The difference interval was [-23.33, 0.83] points. Testing compaction on L2 alone is a candidate for a new run. Level-specific results are exploratory.

**The AirX step changed dispatch on just 20 orders.** Of 60 compact drafts, 22 passed and all 22 were correct. The gate rejected 18 false abstentions, 14 invalid choices and six dominated choices. Max got 34 of those 38 right, bringing the total to 56/60. Direct Max got 57/60. Estimates on this subset were $0.2268 and $0.1822 per thousand decisions, respectively. A draft cost about 61% of a direct Max call on average and only 36.67% were accepted. With the full transcript, 36/60 drafts passed. The choice of input affects the value of a first attempt.

### Paired differences

Values are Adaptive · Compact minus the comparator with 95% intervals. We resampled whole tasks 20,000 times within level and language, keeping all configurations and repetitions together. Intervals are pointwise with no adjustment for multiple comparisons. Each of the two prespecified controls in the first two rows must have a nonnegative lower bound for accuracy and negative upper bounds for both mean latency and cost. The remaining rows compare the highest-scoring compact single, removing the AirX step and retaining full history.

| Comparator | Accuracy difference (points) | Mean time difference (ms) | Cost difference (USD/1k) |
| --- | ---: | ---: | ---: |
| GLM-5.2 | +4.44 [-3.61, +12.50] | +800.87 [+14.08, +2245.95] | -0.1100 [-0.1313, -0.0910] |
| V1 · Qwen3.8-Flash → Qwen3.8-Max | +6.39 [-1.67, +14.44] | -752.68 [-1745.48, +841.57] | -0.2569 [-0.2763, -0.2367] |
| Qwen3.8-Max · Compact | -1.11 [-6.39, +4.17] | -1342.71 [-1542.18, -1155.42] | -0.4438 [-0.4859, -0.3987] |
| Level only · Compact | -1.94 [-5.28, +1.11] | +4.54 [-122.38, +119.39] | +0.0078 [-0.0106, +0.0258] |
| Adaptive | +4.44 [-3.89, +12.50] | +892.71 [+98.97, +2340.82] | -0.1737 [-0.1910, -0.1558] |

**Slow requests shifted the means.** In wave two, three compact Max requests on R007 took about 239 seconds each including a retry. With all tasks retained, medians for Adaptive · Compact, GLM-5.2 and V1 Flash → Max were 0.957, 1.015 and 1.503 seconds respectively. Removing all three repetitions of R007 from every configuration in a post-hoc check gave means of 1.167, 1.050 and 2.615 seconds over the remaining 119 tasks. GLM-5.2 was still faster on average.

### Accounting and reproduction

Paratera returned 6,642 completed calls for 5,400 decisions, including 1,242 fallbacks. The 38 fallback calls for Adaptive · Compact contributed 789.36 ms per decision and $0.01931 per thousand. The corresponding figures for the 342 V1 Flash → Max fallbacks were 1,033.76 ms and $0.44954. Totals include discarded drafts, fallback, local processing and checks. Concurrency was capped at 40. Time waiting for a worker is excluded.

The 1,764,176 reported tokens cost an estimated $2.2630 at standard uncached rates. We priced inputs and outputs per model and stage, using Beijing rates for Qwen. Local CPU, discounts and unreported usage for three interrupted attempts are excluded. The gateway invoice may differ. Prices come from [Z.AI](https://docs.z.ai/guides/overview/pricing) · [Qwen3.8-Flash](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash) · [Qwen3.8-Max](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max).

[Observations and reproduction](../public/benchmark/README.md) · [Routing and checks](../scripts/adaptive/router.ts) · [Statistics](../src/lib/suite/adaptive-stats.ts)

## Graded 120 · Three difficulty levels

December 20, 2026 · [Single models](https://spec-agent-lab.vercel.app/leaderboard?run=graded) · [Teams](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams) · [Protocol frozen before collection](https://github.com/lcxyalcx/SpecAgent-Lab/blob/5f2ed4ea857c5ce5196b14f06ba04bdbdd1cc681/docs/graded-120-protocol.md)

**Single-item selection separates the two smaller models most often. Revised constraints separate the two fallback models most often.** At least one model passed and one failed on 66 of the 120 orders. The same four models split on six of the 100 [Frontier tasks](https://spec-agent-lab.vercel.app/leaderboard). Frontier 100 remains a separate hidden test for top models.

### Which tasks separate the models?

For this diagnostic alone, a model passes if it answers correctly at least twice in three runs. The first-model comparison uses GLM-4.5-AirX and Qwen3.8-Flash, and the fallback comparison uses GLM-5.2 and Qwen3.8-Max. All four answered independently. The two pair counts can overlap. The banks contain different tasks, so disagreement rates describe the tasks under these configurations.

| Tasks | Any split | First models split | Fallback models split | All missed | All passed |
| --- | ---: | ---: | ---: | ---: | ---: |
| [L1 Single item](https://spec-agent-lab.vercel.app/leaderboard?run=graded&level=L1) | 32/40 | 14 | 6 | 4 | 4 |
| [L2 Revised constraints](https://spec-agent-lab.vercel.app/leaderboard?run=graded&level=L2) | 23/40 | 5 | 16 | 16 | 1 |
| [L3 Bundles](https://spec-agent-lab.vercel.app/leaderboard?run=graded&level=L3) | 11/40 | 0 | 11 | 26 | 3 |
| Graded 120 | 66/120 | 19 | 33 | 46 | 8 |
| Frontier 100 | 6/100 | 0 | 6 | 90 | 4 |

In Chinese order G009, the deadline moves from five days to eight while the budget stays at CNY 108. The previous choice A3-B3 costs CNY 93. The new pair A2-B3 ships from one store and arrives in six days for CNY 79, including a single shipping charge. GLM-5.2 got it right twice. The other three singles missed all three times. Select **Browse tasks** to review the catalog, request history, earlier and final answers and recorded hits.

### Scores

Each entry answered all 120 tasks three times. Singles and teams rank separately by accuracy across all 360 decisions. Each level contributes one third. Mean time is in milliseconds. Mean tokens include input and output per decision. Four tasks in each level have no solution. Always returning `NONE` scores 10%. The best constant ID selected in hindsight scores 20% in each level.

| Rank | Entry | L1 | L2 | L3 | Overall | 95% interval (%) | Mean time | Tokens | Fallback |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | GLM-5.2 | 76.67% | 38.33% | 29.17% | 48.06% | 41.39–55.00 | 1030.58 | 259.84 | — |
| 2 | Qwen3.8-Max | 84.17% | 43.33% | 12.50% | 46.67% | 39.72–53.61 | 862.63 | 282.31 | — |
| 3 | GLM-4.5-AirX | 43.33% | 16.67% | 10.00% | 23.33% | 17.22–29.72 | 376.12 | 263.99 | — |
| 4 | Qwen3.8-Flash | 19.17% | 5.83% | 10.00% | 11.67% | 6.94–16.94 | 1633.04 | 400.65 | — |
| 1 | Qwen3.8-Flash → Qwen3.8-Max | 85.00% | 42.50% | 13.33% | 46.94% | 40.00–53.89 | 2251.83 | 642.14 | 92.78% |
| 2 | Qwen3.8-Flash → GLM-5.2 | 80.00% | 31.67% | 25.83% | 45.83% | 39.44–52.22 | 2480.71 | 634.39 | 95.00% |
| 3 | GLM-4.5-AirX → GLM-5.2 | 59.17% | 44.17% | 23.33% | 42.22% | 35.28–49.17 | 1077.85 | 437.38 | 64.72% |
| 4 | GLM-4.5-AirX → Qwen3.8-Max | 55.00% | 46.67% | 13.33% | 38.33% | 31.39–45.56 | 906.77 | 438.69 | 60.83% |

Qwen3.8-Max led L1 and L2. GLM-5.2 led L3 at 29.17%, with 27 exact matches out of 108 feasible decisions. Qwen3.8-Max got three. Both smaller models scored 10% in L3, limiting separation for that pair. The two overall leaders differed by five correct answers.

### What does a first model add?

Differences below subtract the second model alone from the team. A higher number means the team used more or scored higher. The check accepts complete selections that exist and meet the hard constraints. Otherwise, including on `NONE`, the second model answers independently. Both calls count toward time and usage.

| Team | Accuracy gap (pp) | Paired 95% interval | Time gap (ms) | Token gap |
|---|---:|---:|---:|---:|
| Qwen3.8-Flash → Qwen3.8-Max | +0.28 | [-2.22, +2.78] | +1389.20 | +359.83 |
| Qwen3.8-Flash → GLM-5.2 | -2.22 | [-7.22, +2.50] | +1450.13 | +374.55 |
| GLM-4.5-AirX → GLM-5.2 | -5.83 | [-12.22, +0.28] | +47.26 | +177.54 |
| GLM-4.5-AirX → Qwen3.8-Max | -8.33 | [-14.17, -2.78] | +44.14 | +156.38 |

All four teams increased mean time and token use overall. On L1 alone, AirX → GLM-5.2 saved 411 ms on average but lost 17.50 percentage points of accuracy. The check accepted 312 of 1,440 drafts. **151 met the constraints but missed the optimum**, including 55 that matched the previous answer. This is where the current check lets errors through.

In the [vendor comparison](https://spec-agent-lab.vercel.app/leaderboard?run=graded&board=teams#graded-vendors), each side had two equally weighted pairings and 720 decisions. Same-vendor teams scored 44.58% and cross-vendor teams scored 42.08%. The gap was −2.50 points, with a paired 95% interval of [−5.69, 0.69]. The lead remains uncertain.

### Checks and reproduction

- Three independent pilot batches informed the number of options and input format. Pilot scores stay outside the ranking. Each level contains 20 Chinese and 20 English orders with distinct catalogs. Each call replays all requirements in order and scores the final choice. A second solver reconstructed all 240 answers before and after the last edit from the actual inputs. The answer always changed.
- The Paratera endpoint was asked for direct answers and a 1,536-token output limit. The 2,880 decisions used 4,008 calls including 1,128 fallbacks and 1,209,376 tokens. Seven truncated final answers counted as misses. Unverified unit prices preclude claims about monetary savings. Elapsed time includes network and queue time.
- The 20,000 paired bootstrap samples resample whole tasks within each level and language, keeping all configurations and repeats together. The pointwise 95% intervals are unadjusted. A gap interval spanning zero does not establish equivalent quality. Language subsets use different tasks.
- [Tasks and references](../public/benchmark/graded-tasks.json) · [Recorded calls](../public/benchmark/graded-observations.json) · [Hits by task](../public/benchmark/graded-items.json) · [Summary](../public/benchmark/graded.json). Run `corepack pnpm suite:graded-export` and `corepack pnpm suite:graded-report` to regenerate tasks, rescore decisions and reproduce the comparisons offline.

## Frontier 100 · Same-vendor and cross-vendor teams

December 20, 2026 · [12 individual models](https://spec-agent-lab.vercel.app/leaderboard) · [9 teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) · [Pairing comparison](https://spec-agent-lab.vercel.app/leaderboard?board=teams#vendor-comparison)

**GPT-6.2 Sol ranked first in every run, averaging 90.67%.** GPT-6 Luna → GPT-6.2 Sol led the team board at 76.00%. Including fallback, this team cut estimated cost per 1,000 decisions from USD 3.93 with Sol alone to USD 3.19. Mean time increased from 5.84 to 14.39 seconds and accuracy fell 14.67 percentage points.

### Swap the fallback while holding the first model fixed

GLM-4.5-AirX and Qwen3.8-Flash each made fresh calls with GLM-5.2 and Qwen3.8-Max as fallbacks. Each pairing ran three times on the same 100 tasks. Each first model and each fallback appears once on each side. The two roles describe routing. We do not assume comparable parameter counts across vendors.

| Metric | Same vendor | Cross vendor | Cross minus same | 95% interval for difference |
| --- | ---: | ---: | ---: | ---: |
| Accuracy (%) | 6.50 | 6.33 | -0.17 | [-1.17, +0.83] |
| Fallback (%) | 100.00 | 100.00 | 0.00 | [0.00, 0.00] |
| Mean time (s) | 4.53 | 4.32 | -0.21 | [-0.74, +0.31] |
| Mean tokens | 1238.84 | 1228.74 | -10.10 | [-48.29, +27.63] |

There are 600 decisions on each side. Accuracy and fallback differences are in percentage points. Time and token totals include discarded drafts. Each of 20,000 stratified paired bootstrap draws keeps all 12 outcomes for a task together. These exploratory intervals are unadjusted. DeepSeek and GPT have no matching full grid and appear only in the rankings.

All 1,200 drafts triggered fallback. AirX returned `NONE` on all 600 calls. Flash returned `NONE` 477 times. A further 98 answers were incomplete, 11 malformed, 13 infeasible and one improvable. The second model answered independently, so these tasks cannot establish whether matching vendors helps.

### Core 30 · Choosing a single item

The four teams made independent calls on the last turn of 30 public tasks, three times each in English and Chinese. The check accepted a completed draft if it picked a catalog item within budget. The final answer had to meet all requirements.

| First model | GLM-5.2 fallback | Qwen3.8-Max fallback |
| --- | ---: | ---: |
| GLM-4.5-AirX | 137/180 · 76.11% | 142/180 · 78.89% |
| Qwen3.8-Flash | 148/180 · 82.22% | 170/180 · 94.44% |

Same-vendor teams kept 221/360 drafts and got 307 right (85.28%). Cross-vendor teams kept 217/360 drafts and got 290 right (80.56%). The cross-vendor difference was −4.72 percentage points, with a 95% interval of [−8.33, −1.39]. Mean times were 917 and 966 ms respectively, with 414.52 and 410.18 tokens per decision. The 1,002 calls included 282 fallbacks and used 296,890 tokens.

**The direction depended on the first model.** With Flash first, the same-vendor team answered 22 more decisions correctly. With AirX first, the cross-vendor team answered five more correctly. Flash needed fallback 247 times and AirX just 35 times. Different exposure to the second model limits what we can infer about vendor matching in general.

Each of 20,000 paired bootstrap draws kept both translations, four teams and three repeats together for each of 30 tasks. These exploratory intervals are unadjusted. Core results do not affect Frontier ranks. [Summary](../public/benchmark/core-vendor.json) · [Decision records](../public/benchmark/core-vendor-observations.json)

### Results over three runs

Models and teams rank separately. Ten infeasible tasks give a baseline of 10% for always answering `NONE`. The feasible column counts correct selections on orders that do have a solution. Token means include input and output across all calls in a decision.

| Rank | Entry | Accuracy | Feasible correct | Infeasible correct | Truncated finals | Draft kept | Mean (s) | Tokens |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | GPT-6.2 Sol | 90.67% | 242/270 | 30/30 | 0 | — | 5.84 | 782.8 |
| 2 | GPT-6.3 Astra | 83.67% | 221/270 | 30/30 | 0 | — | 6.47 | 646.7 |
| 3 | GPT-6.1 Terra | 74.67% | 195/270 | 29/30 | 4 | — | 8.26 | 1122.4 |
| 4 | GPT-6 Luna | 31.00% | 81/270 | 12/30 | 70 | — | 10.40 | 1742.2 |
| 5 | GLM-4.5-AirX | 10.00% | 0/270 | 30/30 | 0 | — | 0.37 | 472.3 |
| 6 | Qwen3.8-Max | 9.67% | 0/270 | 29/30 | 31 | — | 3.74 | 693.8 |
| 7 | Qwen3.8-27B | 9.33% | 0/270 | 28/30 | 0 | — | 0.63 | 534.3 |
| 8 | Qwen3.8-Flash | 8.67% | 0/270 | 26/30 | 37 | — | 2.14 | 722.4 |
| 9 | Qwen3.7-Max | 5.00% | 0/270 | 15/30 | 189 | — | 17.91 | 1507.9 |
| 10 | GLM-5.2 | 3.33% | 0/270 | 10/30 | 4 | — | 1.82 | 504.8 |
| 11 | DeepSeek-V4.1-Flash-1017 | 1.67% | 0/270 | 5/30 | 218 | — | 5.92 | 1586.1 |
| 12 | GLM-4.7 | 0.67% | 0/270 | 2/30 | 11 | — | 1.82 | 540.5 |
| 1 | GPT-6 Luna → GPT-6.2 Sol | 76.00% | 198/270 | 30/30 | 0 | 134/300 | 14.39 | 2228.3 |
| 2 | GPT-6 Luna → GPT-6.1 Terra | 73.67% | 191/270 | 30/30 | 3 | 129/300 | 15.81 | 2438.1 |
| 3 | GPT-6 Luna → GPT-6.3 Astra | 73.33% | 190/270 | 30/30 | 0 | 123/300 | 14.65 | 2140.6 |
| 4 | DeepSeek-V4.1-Flash-1017 → Qwen3.8-Max | 10.00% | 0/270 | 30/30 | 32 | 0/300 | 9.61 | 2244.3 |
| 5 | Qwen3.8-Flash → Qwen3.8-Max | 9.67% | 0/270 | 29/30 | 35 | 0/300 | 6.78 | 1497.7 |
| 6 | GLM-4.5-AirX → Qwen3.8-Max | 9.33% | 0/270 | 28/30 | 32 | 0/300 | 4.31 | 1175.7 |
| 7 | DeepSeek-V4.1-Flash-1017 → GLM-5.2 | 4.00% | 0/270 | 12/30 | 5 | 0/300 | 7.68 | 2063.5 |
| 8 | GLM-4.5-AirX → GLM-5.2 | 3.33% | 1/270 | 9/30 | 4 | 0/300 | 2.29 | 980.0 |
| 8 | Qwen3.8-Flash → GLM-5.2 | 3.33% | 0/270 | 10/30 | 2 | 0/300 | 4.33 | 1281.8 |

### Interpreting the scores

- Both panels used the same hidden orders, exact-match rule, three complete runs and a requested 1,536-token output limit. OpenAI requests used low reasoning effort. Paratera requests asked for thinking to be disabled. Concurrency limits were 24 and 40 respectively. Provider differences in reasoning, tokenization and response time mean the results describe the tested configurations.
- The expanded board applies Bonferroni correction to 66 single-model pairs and 36 team pairs. Sol led Astra by 7.00 percentage points (adjusted interval [−1.67, 15.67]). The top two teams were 2.33 points apart (adjusted interval [−7.33, 11.00]). Both intervals include zero. Each of the eight Paratera single models had zero exact matches in 270 feasible decisions. Consider truncation and formatting errors when interpreting these scores. The next section preserves the original nine comparisons. See the [OpenAI-only results](../public/benchmark/hidden-openai.json).
- In total, 6,300 decisions used 8,614 recorded calls. Of 1,422 truncated calls, 677 produced final answers and counted as failures. The OpenAI panel cost an estimated USD 9.58. The 6,000 Paratera calls used 4,741,497 tokens. We omit dollar estimates for unverified prices. Pilot calls, connection tests, errors and interrupted requests outside the recordings are excluded from the ranking totals. Actual bills may differ.
- A Paratera pilot produced 88 truncated calls out of 96 recorded responses. The other eight reported usage above the cap. We kept this pilot separate and tested direct-answer support with public questions. Availability and the ability to complete responses within the cap informed endpoint selection. GLM-4.5-Flash was rate-limited before its first successful answer. AirX took its place. We retained the 176 completed calls for unchanged configurations and kept every scored task, including failures.

[Anonymous records](../public/benchmark/hidden-observations.json) include pass flags and measured usage. We release correct abstentions only as group totals to keep individual references private. Run `corepack pnpm suite:hidden-report` to reproduce ranks and intervals.

## Frontier 100 · Original OpenAI panel before expansion

December 20, 2026 · [Single models](https://spec-agent-lab.vercel.app/leaderboard) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams) · [Protocol committed before collection](https://github.com/lcxyalcx/SpecAgent-Lab/blob/8f3e06a15d28879ae06c27c0b1a04e060ade88cf/docs/frontier-100-protocol.md)

**Sol led all three runs.** Sol got 272 of 300 decisions right and Astra got 251. Luna → Sol led the team board at 76.00%. A different team won each run, in order Luna → Sol, Luna → Terra and Luna → Astra.

### 100 tasks, 3 runs

Each entry made 300 decisions. The 50 Chinese and 50 English tasks use different orders. We rank by accuracy over all decisions. Language subsets describe performance on those specific orders. “Always right” counts tasks that passed every run. “Mixed” counts tasks with both a pass and a failure.

| Entry | Rank | Accuracy | Correct per run | Always right | Mixed | Chinese | English | Truncated finals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol | 1 | 90.67% | 90 / 89 / 93 | 81% | 18% | 91.33% | 90.00% | 0 |
| Astra | 2 | 83.67% | 83 / 81 / 87 | 69% | 26% | 86.00% | 81.33% | 0 |
| Terra | 3 | 74.67% | 71 / 77 / 76 | 56% | 35% | 78.00% | 71.33% | 4 |
| Luna | 4 | 31.00% | 28 / 34 / 31 | 8% | 47% | 34.67% | 27.33% | 70 |
| Luna → Sol | 1 | 76.00% | 77 / 75 / 76 | 55% | 38% | 79.33% | 72.67% | 0 |
| Luna → Terra | 2 | 73.67% | 72 / 79 / 70 | 54% | 36% | 76.00% | 71.33% | 3 |
| Luna → Astra | 3 | 73.33% | 70 / 72 / 78 | 54% | 38% | 76.67% | 70.00% | 0 |

### How large is the lead?

A win means the first entry answered a task correctly more often than the second. Equal counts are ties. Gaps and intervals are in percentage points.

| Comparison | Gap | Wins / ties / losses | Paired 95% CI | Adjusted for nine pairs | Adjusted permutation p |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sol − Astra | +7.00 | 24 / 67 / 9 | [+2.33, +11.67] | [+0.67, +14.00] | 0.143 |
| Luna → Sol − Luna → Terra | +2.33 | 17 / 68 / 15 | [-3.00, +7.67] | [-5.00, +9.67] | 1.000 |

Sol led Astra by 7, 8 and 6 percentage points across runs. The adjusted bootstrap interval stays above zero, while the supplementary permutation test gives an adjusted p of 0.143. The strength of the evidence depends on the assumptions of the test. All three adjusted team intervals include zero.

**How often do the previous leaders split a decision?** On the final edit in Frontier 32, exactly one of Sol and Astra passed 8 of 64 times (12.50%). Here the counts were 19, 26 and 10, or 55/300 (18.33%). With Luna answering first, they split 6/64 (9.38%) and 76/300 (25.33%), respectively. The earlier languages shared catalogs. This panel uses distinct tasks and a different team gate. These rates describe the two panels.

We removed one type of change at a time and recomputed the same gap on the remaining 80 tasks. Positive values favor the first entry.

| Comparison | Omit budget | Omit priorities | Omit load | Omit store | Omit rollback |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sol − Astra | +5.83 | +8.33 | +8.33 | +7.92 | +4.58 |
| Luna → Sol − Luna → Terra | +1.67 | +5.83 | +0.42 | +2.08 | +1.67 |

### Cost and latency

Luna → Sol saved 18.76% compared with Sol alone. Mean response time rose from 5.84 to 14.39 seconds and accuracy fell 14.67 percentage points. Most of that gap came from the 134 accepted drafts. Luna got 85 of those right. Sol alone got 127 right on the corresponding tasks and runs. The one-item check missed errors requiring a wider search.

| Entry | Fallbacks | Mean (s) | P95 (s) | USD per 1,000 decisions |
| --- | ---: | ---: | ---: | ---: |
| Sol | — | 5.84 | 10.73 | 3.930 |
| Astra | — | 6.47 | 11.56 | 10.275 |
| Terra | — | 8.26 | 13.93 | 3.663 |
| Luna | — | 10.40 | 13.40 | 0.676 |
| Luna → Sol | 166/300 | 14.39 | 22.93 | 3.193 |
| Luna → Terra | 171/300 | 15.81 | 26.44 | 3.083 |
| Luna → Astra | 177/300 | 14.65 | 24.22 | 7.106 |

| Team vs second model alone | Accuracy gap (pp) | Mean time change | Cost change |
| --- | ---: | ---: | ---: |
| Luna → Sol vs Sol | -14.67 | +146.51% | -18.76% |
| Luna → Terra vs Terra | -1.00 | +91.51% | -15.85% |
| Luna → Astra vs Astra | -10.33 | +126.31% | -30.84% |

The 2,100 decisions involved 2,614 calls with recorded usage. At [standard token prices](https://developers.openai.com/api/docs/pricing), these cost about USD 9.58 including discarded drafts. Five further requests returned HTTP 400 without usage data. Each was retried. Of 309 calls that reached the completion cap, 77 produced final answers and were scored as failures. Mean and P95 use the sum of sequential call times per decision, including network latency. The estimate can differ from the actual bill.

### Task design and analysis

- Each synthetic order has 625 or 1,024 possible kits. Stores apply fees and discounts separately. Ten requests change compatibility, total budget, delivery, load and store constraints. The last change always alters the correct answer. Each of 20 strata has five tasks, crossing two languages, two sizes and five changes. All ten infeasible orders come from a budget cut, limiting what they tell us about abstention in general.
- Every single model and team made fresh calls. Each request replays all ten user turns and scores only the final code or `NONE`. We used low reasoning effort, a 1,536-token completion limit and up to 24 concurrent jobs. Frontier 32 includes intermediate turns and has a different scoring rule.
- Teams call Luna first. A truncated answer, `NONE`, a malformed or infeasible kit, or an improvement from any one-item swap triggers an independent answer by the second model. This check has structured access to the order and final constraints, with no access to the reference. It can miss improvements requiring several swaps.
- We took 20,000 stratified paired bootstrap samples, drawing whole tasks with replacement within each stratum and keeping every entry and repeat together. Percentile intervals for the six single-model pairs and three team pairs use Bonferroni adjustment. They capture variation across tasks conditional on these runs. The combined board is primary. Each stratum has only five tasks, so subgroup results are descriptive.
- Two supplementary checks leave rankings unchanged. Besides omitting one group at a time, we computed a two-sided permutation test on task-level hit-count differences under within-task label exchangeability, adjusting for nine pairs.

Download the [anonymous records](../public/benchmark/hidden-observations.json) and [results](../public/benchmark/hidden.json). Run `corepack pnpm suite:hidden-report` to reproduce the statistics offline. The orders, reference answers and raw responses remain private.

## Frontier 32 · Cross-store orders

[English singles](https://spec-agent-lab.vercel.app/leaderboard?run=frontier&tasks=en) · [English teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams&run=frontier&tasks=en) · [Chinese singles](https://spec-agent-lab.vercel.app/leaderboard?run=frontier&tasks=zh) · [Chinese teams](https://spec-agent-lab.vercel.app/leaderboard?board=teams&run=frontier&tasks=zh)

December 20, 2026. Terra and Astra each answered all 150 Challenge 30 decisions correctly in each language as individual models. We fixed new tasks, references and weights before making fresh calls for every entry. All tasks are retained. The results below cover the new batch only. The board keeps each language and entry type separate, with previous releases available in the run selector.

**Sol led the single-model board and Luna → Sol led the team board in both languages.** The top two single models split 15 decisions in Chinese and 12 in English. Each lead was 1.56 points. In English Sol and Astra both answered 119/128 decisions correctly. Their weighted turn 4 and 7 differences canceled exactly. Sol passed 29 pairs and Astra passed 28, accounting for the 50/32 point gap. All four first-versus-second intervals include zero.

### Did the new tasks separate the earlier leaders?

We compared the same two models throughout. A split means exactly one final answer was correct. Each row counts individual decisions, including the edits. The last column applies the new scoring weights. In the team comparison, Luna answers first for both entries.

| Board | Previous splits /150 | New splits /128 | Astra only | Terra only | Astra − Terra (pts), 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| English singles | 0 | 17 | 14 | 3 | +10.00 [1.56, 18.44] |
| English teams | 2 | 25 | 14 | 11 | +2.19 [−6.25, 11.25] |
| Chinese singles | 0 | 21 | 14 | 7 | +7.81 [−1.88, 17.81] |
| Chinese teams | 2 | 22 | 15 | 7 | +10.00 [−1.25, 20.94] |

The following counts break down the new splits by catalog size. Each column contains 32 decisions from eight tasks. The catalog sizes count possible kits before filtering.

| Board | 27 | 64 | 256 | 625 |
| --- | ---: | ---: | ---: | ---: |
| English singles | 1 | 3 | 6 | 7 |
| English teams | 2 | 4 | 10 | 9 |
| Chinese singles | 1 | 2 | 9 | 9 |
| Chinese teams | 4 | 5 | 6 | 7 |

### Current leaders and uncertainty

| Board | First | Second | First only | Second only | Lead (pts), 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| English singles | Sol | Astra | 6 | 6 | 1.56 [−6.56, 9.69] |
| English teams | Luna → Sol | Luna → Astra | 14 | 7 | 5.31 [−3.13, 14.06] |
| Chinese singles | Sol | Astra | 8 | 7 | 1.56 [−6.88, 10.63] |
| Chinese teams | Luna → Sol | Luna → Astra | 10 | 9 | 0.94 [−7.81, 10.31] |

A larger number of splits helps identify different failure cases. It does not guarantee a consistent lead. Intervals including zero warrant particular caution.

### Full results

#### English

| Entry | Rank | Score | T4 /32 | T7 /32 | Joint /32 | Raw /128 | Cut finals | Mean ms | P95 ms | USD/1k |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol | 1 | **90.94** | 28 | 30 | 29 | 119 | 0 | 3734 | 7694 | 2.610 |
| Astra | 2 | **89.38** | 31 | 28 | 28 | 119 | 0 | 4050 | 7254 | 7.246 |
| Terra | 3 | **79.38** | 25 | 28 | 24 | 108 | 0 | 6762 | 12063 | 2.441 |
| Luna | 4 | **50.94** | 18 | 19 | 14 | 78 | 6 | 8768 | 12518 | 0.540 |
| Luna → Sol | 1 | **85.00** | 25 | 29 | 27 | 113 | 0 | 11782 | 19292 | 2.563 |
| Luna → Astra | 2 | **79.69** | 19 | 29 | 26 | 106 | 0 | 12015 | 19794 | 6.084 |
| Luna → Terra | 3 | **77.50** | 17 | 28 | 26 | 103 | 0 | 13671 | 22968 | 2.384 |

#### Chinese

| Entry | Rank | Score | T4 /32 | T7 /32 | Joint /32 | Raw /128 | Cut finals | Mean ms | P95 ms | USD/1k |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol | 1 | **91.56** | 29 | 30 | 29 | 120 | 0 | 4156 | 8317 | 2.903 |
| Astra | 2 | **90.00** | 30 | 31 | 27 | 119 | 0 | 4580 | 8788 | 8.099 |
| Terra | 3 | **82.19** | 27 | 28 | 25 | 112 | 1 | 6413 | 12646 | 2.857 |
| Luna | 4 | **43.44** | 17 | 15 | 12 | 69 | 21 | 10140 | 13939 | 0.595 |
| Luna → Sol | 1 | **90.94** | 24 | 31 | 30 | 117 | 0 | 13023 | 20571 | 2.775 |
| Luna → Astra | 2 | **90.00** | 24 | 30 | 30 | 116 | 0 | 13562 | 21759 | 7.208 |
| Luna → Terra | 3 | **80.00** | 22 | 29 | 25 | 108 | 0 | 15077 | 25410 | 2.813 |

### Teams compared with their second model alone

| Tasks | Team | Escalations /128 | Score Δ | Mean time Δ | Cost Δ |
| --- | ---: | ---: | ---: | ---: | ---: |
| EN | Luna → Sol | 99 | −5.94 | +215.5% | −1.8% |
| EN | Luna → Astra | 97 | −9.69 | +196.6% | −16.0% |
| EN | Luna → Terra | 98 | −1.88 | +102.2% | −2.3% |
| ZH | Luna → Sol | 99 | −0.63 | +213.4% | −4.4% |
| ZH | Luna → Astra | 102 | 0.00 | +196.1% | −11.0% |
| ZH | Luna → Terra | 99 | −2.19 | +135.1% | −1.6% |

The new batch retains 2,386 calls across 1,792 decisions at an estimated USD 6.54. The collector made 2,397 request attempts. The 11 additional attempts had no recorded token usage, so actual charges may differ. Of 116 truncated calls, the second model replaced 88 drafts. The other 28 were final answers and failed. No final answer from the top two entries on any board was truncated.

All six team comparisons across the two languages show lower estimated cost and higher mean latency. In Chinese, Luna → Sol called the second model sequentially in 99 of 128 decisions. The team saved 4.4% in cost while mean time rose from 4.16 to 13.02 seconds.

### One disagreement in detail

In the Chinese follow-up for `frontier-25-contrast` the buyer excludes store Z. Of 625 kits, 74 qualify. Both finalists deliver in three days. Terra returned `DEAD` for ¥405. Astra returned `ADAB` for ¥393. Store X charges 220 − 44 + 24 = 200 and Y charges 201 − 33 + 25 = 193. The second priority, lower price, determines the winner. Of Terra’s 16 failed Chinese decisions, 15 chose a feasible kit that lost under the stated priorities. One answer was truncated.

### Interpreting the scores

- Each of 32 tasks has ten user requests and one follow-up edit. At turns 4, 7, 10 and the edit we replay the full user history without earlier model replies. Each configuration makes 128 decisions per language. Four catalog sizes give 27, 64, 256 or 625 possible combinations before filtering, with eight tasks each spanning the same category contexts.
- Pick one option per group. If a store's subtotal reaches its threshold apply its discount once, then charge one fee per used store. Load is additive and delivery takes as long as the slowest item. Later requests add incompatible options, change store-count limits, require and then release a store, and restore earlier deadlines and load limits. Compare feasible kits by the requested price and delivery priority. Break remaining ties alphabetically. Return only the option letters in group order, or `NONE` if infeasible.
- Eight final edits each change one of budget, priority, maximum load or a store exclusion. All edits change the answer. Four budgets fall by one yuan and rule out all kits. Four rise by one yuan and restore feasibility. The other 24 switch between feasible kits. An [independent verifier](../tests/frontier-gold.test.ts) checked 62,208 candidate combinations across both languages using the visible prompts.
- Score = 20 × turn 4 pass rate + 30 × turn 7 pass rate + 50 × joint pass rate. Each rate is a fraction of 32 tasks. Joint pass requires both turn 10 and the subsequent edit to pass. Raw accuracy weights all 128 decisions equally. Custom weights affect scoring only. Select **Compare top two** to inspect results by catalog size, individual disagreements and the reference arithmetic.
- Models, routing and prices follow the earlier GPT-6 run below. Each team makes its own Luna call. In the first five turns, a legal combination code is kept. `NONE`, unknown options and other invalid output trigger a fresh answer from the second model. From turn six onward the second model always reanswers independently. Routing checks option letters only and has no access to feasibility or answer keys. We grade the final answer and count all calls including replaced drafts. Wall time includes network, routing and sequential calls.
- The `bundle-low-v1` profile uses Chat Completions, low reasoning effort, a 1,536-token completion limit including reasoning and up to 24 concurrent decisions, rotating dispatch order. Earlier runs used a 512-token limit and different concurrency and time windows. Changes across runs cannot be attributed solely to task complexity. Costs use [standard rates](https://developers.openai.com/api/docs/pricing) before cache discounts and exclude any interrupted work outside retained records.
- Intervals use 2,000 paired bootstrap draws over 32 whole tasks, keeping the four decisions together. They describe task sampling uncertainty. They do not adjust for selecting the top entries after scoring or measure repeated-inference variance. Each configuration ran once. English and Chinese share offers, constraints and references. All category settings share a synthetic optimization structure. Independent human review is pending.

### Reproduction

[Dataset and recordings](../public/benchmark/README.md) · [Generator](../src/lib/suite/frontier.ts) · [Rankings](../src/lib/suite/leaderboard.ts) · [Paired report](../scripts/report-frontier.ts)

Use `corepack pnpm suite:frontier-export` to rebuild inputs and references offline. Use `corepack pnpm suite:frontier-report` to verify both recordings, reconstruct both boards and obtain disagreement IDs, diagnostic counts and comparisons against the second model alone. Add `--locale en` or `--locale zh` to select one language.

**Paid collection** with `corepack pnpm suite:frontier` requires Node.js 24.5 or newer. Use the hidden prompt or a process-scoped `OPENAI_API_KEY`. Collection resumes under `.specagent-lab/frontier` with an estimated USD 18.50 guard per process. A full restart only recovers usage already written to disk. Run `corepack pnpm suite:frontier-report --directory .specagent-lab/frontier` to verify local results.

## Weighted rankings · Core 30 and Challenge 30

[Standard](https://spec-agent-lab.vercel.app/leaderboard?run=challenge&tasks=en) · [Advanced first](https://spec-agent-lab.vercel.app/leaderboard?run=challenge&tasks=en&weights=challenge) · [Core only](https://spec-agent-lab.vercel.app/leaderboard?run=challenge&tasks=en&weights=core) · [Model teams](https://spec-agent-lab.vercel.app/leaderboard?run=challenge&board=teams&tasks=en)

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
