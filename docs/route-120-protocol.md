# Route 120 · route-120-v1

Frozen before inference on 2026-12-20. SHA-256 covers version, seed, request settings, roster, standard token prices, both input formats and tasks with references in that order.

`47422372d63bd1c49a3400c58a0f21132b57a48759e3be1a3574e391e3eef880`

## Calibration

Use only [Graded 120](graded-120-protocol.md) for design. Its best raw single was GLM-5.2, and the best previous team was Qwen3.8-Flash → Qwen3.8-Max. Qwen3.8-Max led L1 and L2, GLM-5.2 led L3. In L1, GLM-4.5-AirX averaged 356.48 ms and Max 860.03 ms. Under sequential fallback and unchanged latency, admission must exceed 41.45% (356.48/860.03) to save time. AirX scored 32/60 on capacity edits and 20/60 on ranking changes. The actual gate rejects NONE, so also check its admission rate separately. The time rule alone does not imply a cost saving.

## New panel

Generate 120 new public orders with seed 24122026. Exclude all earlier Graded and pilot catalogs. Each level has 20 Chinese and 20 English tasks with two infeasible per language. All final edits change the correct answer. A second implementation verifies the original transcript and solves both states. No task exclusions, repeated design changes or stopping by performance. Use the Graded generator with new catalogs, not a new task distribution. Keep Frontier 100 separate.

Run all 15 configurations independently, three times per task on Paratera, 40 jobs, maximum 1,536 completion tokens, direct answers requested. Rotate order each wave. Keep all outcomes including truncations. Report after three complete waves. A normal stop and exact trimmed final ID or correct NONE score one, otherwise zero. Equal task and repeat weights. No live strategy sees references, previous answers or model outputs from another run.

- Singles use the original full history for AirX, GLM-5.2, Qwen3.8-Flash and Max. Also test the three models used by the new policy on compact inputs.
- V1 reruns all four first/second pairings on the original history. Keep a complete item or pair satisfying the hard constraints. Otherwise the second model answers from scratch.
- Level only sends L1 and L2 to Max and L3 to GLM-5.2. Test both formats.
- Adaptive uses Level only except on L1 capacity changes. There AirX tries first. Reject anything incomplete, malformed, infeasible or dominated by another feasible single item in the specified order including tie-breaks. Accept NONE only when every item falls below the capacity floor. This matters because rejecting all abstentions kept only 23/60 of the earlier capacity drafts. The revised check kept 32/60 including nine valid abstentions. On rejection Max gets the same input and answers independently. Never supply a correction or replace a final answer with the checker output. There is no second retry.
- **Adaptive · Compact** is the primary system. Also run Adaptive with the full history. Compaction deterministically parses the chronological transcript, keeps all candidates in order, states the current rules, drops zero shipping on L1 and adds the single-item shipping fee to each L2 price. L3 retains all stores and fees. This tests a structured pipeline rather than a model's unaided history tracking.

## Decision rule

Primary contrasts use Adaptive · Compact minus GLM-5.2 with original input and minus the previous best team on the new panel. Also report every other contrast to show input format and routing effects separately. Use 20,000 paired whole-task bootstrap draws stratified by level and language, with all configurations and repetitions together. Pointwise 95% intervals are unadjusted. Require the accuracy lower endpoint to be at least zero percentage points, and the upper endpoints of both mean time and cost differences to be below zero for a joint pass against a comparator. Check both primary comparators. Do not infer equivalent quality from overlap. Report level subsets as exploratory.

Sum sequential service times including network and in-call retries, plus measured local request parsing, selection, compaction and quality checks. Exclude offline generation, queue time waiting for a worker, logging and scoring. Count both calls including discarded drafts. Separately report interruptions without recorded usage. Estimate USD per 1,000 decisions at standard uncached public rates, with no batch discounts, cache rebates or local CPU charges. This is a comparable list-price estimate, not the gateway invoice.

| Model | Input USD per million | Output USD per million | Published price |
| --- | ---: | ---: | --- |
| GLM-4.5-AirX | 1.10 | 4.50 | [Z.AI](https://docs.z.ai/guides/overview/pricing) |
| GLM-5.2 | 1.40 | 4.40 | [Z.AI](https://docs.z.ai/guides/overview/pricing) |
| Qwen3.8-Flash | 0.113 | 0.382 | [Alibaba Cloud Beijing](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash) |
| Qwen3.8-Max | 1.65 | 4.951 | [Alibaba Cloud Beijing](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max) |
