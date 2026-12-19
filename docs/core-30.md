# Core 30 recorded comparison · 2026-12-19

[简体中文](zh/core-30.md) · [Protocol and reproduction](../public/benchmark/README.md) · [English records](../public/benchmark/qwen-en.json) · [Chinese records](../public/benchmark/qwen-zh.json)

**Hold the proposed switch from 4B to 0.6B.** The smaller model responded faster and used fewer weighted cost units in both languages. Its main-turn pass rate fell substantially. Both models struggled when one final condition changed.

## Same-history comparison

We ran Qwen3 0.6B Q8_0 and Qwen3 4B Instruct 2507 Q4_K_M through llama.cpp b13494 Vulkan on an RTX 5060. Each model answered 300 main turns and 30 contrasts per language, once per input. All 1,320 requests returned. Both saw the same user prefix without previous assistant replies.

| Language | Model | Main passes | Mean time | Mean relative cost | Both turn 10 and contrast correct |
| --- | --- | ---: | ---: | ---: | ---: |
| English | 0.6B | 55/300 | 51.4 ms | 46.6 | 2/30 |
| English | 4B | 222/300 | 166.7 ms | 240.3 | 1/30 |
| Chinese | 0.6B | 77/300 | 50.5 ms | 53.8 | 0/30 |
| Chinese | 4B | 179/300 | 149.8 ms | 272.7 | 3/30 |

Resampling 30 paired tasks gives a main pass-rate difference (small minus large) of −55.7 percentage points [−65.7, −44.7] for English and −34.0 [−47.0, −22.0] for Chinese. Mean time differences were −115.3 ms [−122.9, −107.8] and −99.3 ms [−104.4, −94.4] respectively. These 95% intervals describe task sampling only. Single observations do not establish timing stability across machines or days.

## Why pair the contrast with its anchor?

On Chinese contrast turns alone, 0.6B passed 15 and 4B passed 13. The smaller model missed the original tenth turn in all 15 cases. On the 281 solvable Chinese main turns, 0.6B refused 182 times and 4B refused 74 times. On 19 unsolvable turns, they recommended a catalog product 2 and 12 times respectively. A tendency to answer `NONE` can inflate apparent abstention performance.

In Chinese `holdout-01`, the engineer loses network access and restores the coding requirement withdrawn on turn six. Within ¥1,250 only `prod-ultralite-13` supports travel, long battery life, light weight and coding. Replacing coding with commuting changes the eligible SKU to `prod-roadbook-13`. The larger model got both right. The smaller model answered `NONE` twice. Inspect lines 10 and 11 of the [requests](../public/benchmark/inputs-zh.jsonl) and [keys](../public/benchmark/gold-zh.jsonl).

## Decision and limits

Across all 330 probes per language, switching to 0.6B fixed 29 English cases, regressed on 190 and added no new false recommendations. Chinese saw 41 fixes, 141 regressions and 3 new false recommendations. Both fail the quality criterion. Investigate excessive refusals and restored constraints, then collect fresh tasks for confirmation.

Relative cost uses `(input tokens + 4 × output tokens) × weight` with weights 0.2 and 1 for 0.6B and 4B. It does not measure billing or energy. Mixed policies in the profiles are offline replays. These single-model catalog decisions cannot establish performance on open-ended answers, tool use or routing with fallback costs. See the earlier [quality-gated](zh/quality-routing.md) and [pre-generation](zh/capability-routing.md) experiments for that question. This report uses deterministic checks exclusively. No human ballots were collected.
