# Hybrid 120 · hybrid-120-v1

Frozen on 2026-12-20 before model calls. SHA-256 of the request manifest, including answer keys, model settings, transcripts, compact inputs and L3 retry prompts, is `d1c969d9dba690fe5954526631d42c5504db839319493541d854355143a67841`.

## Question

Can a level-specific choice of input and a checked second attempt for two-item orders preserve final accuracy while reducing both mean time and estimated cost? [Route 120](route-120-protocol.md) informed the policy. Its compact L2 results improved, L1 and L3 declined, and adding a lightweight draft to L1 did not demonstrate extra savings. Hold those data out of the new scoring.

Generate 120 orders with seed 28122026 and exclude previous catalogs from Graded 120, Route 120 and pilot runs. Keep the existing generator and distribution, with 20 Chinese and 20 English orders per level, two infeasible per language per level. Verify references independently. This evaluates new instances of a familiar structure. Frontier 100 remains independent.

## Interventions

- Four full-history singles use GLM-4.5-AirX, Qwen3.8-Flash, GLM-5.2 and Qwen3.8-Max. The last two also run independently on compact input.
- **Level only** reruns both original and compact versions. L1 and L2 go to Qwen3.8-Max and L3 to GLM-5.2.
- **Adaptive** reruns both Route 120 variants, including AirX drafts and Max fallback on eligible L1 orders. Preserve the prior policy exactly.
- **Mixed input** sends L1 history and L2 compact input to Qwen3.8-Max, and L3 history to GLM-5.2. No extra check or fallback. L2 extracts the latest constraints and incorporates shipping in each price.
- **Hybrid** repeats the mixed-input policy with an L3 gate. Check completion and format, both groups, unique-store shipping, budgets, deadlines, banned stores, capacity, both ranking keys and ID tie-break. Reject an abstention if any feasible pair exists. Reject a feasible choice if a better one exists. The deterministic checker can certify optimality within this structured domain. It never emits a replacement. A rejected answer triggers one independent Qwen3.8-Max call with the complete original transcript and a fixed review reminder in its language. No answer, computed values, draft, error specifics or reference enter that call. Inspect the fallback once and score it unchanged even if it fails. No additional model judge.

## Measurement and decision rule

Run all 12 entries independently in three waves via Paratera, 40 concurrent workers, rotating order, 1,536 completion tokens and the same request settings as Route 120. Do not reuse answers or tune on this batch. Score one only for a normal stop and exact trimmed final choice or correct NONE. No exclusions. Keep 120 orders as the unit of inference. Draw 20,000 paired whole-order bootstrap samples stratified by level and language, retaining all entries and repetitions together. Report unadjusted two-sided 95% intervals.

Prespecified primary contrasts subtract **GLM-5.2 full history**, **Level only · Compact** and **Adaptive · Compact** from Hybrid on the complete new panel. Their selection follows the prior full-history single leader, top level-only policy and previous primary adaptive system. A joint pass requires the accuracy difference lower bound to be nonnegative and upper bounds for mean latency and estimated cost to be negative against each control. Also show all other entries, including Mixed input to isolate verification and fallback. Treat these comparisons and level slices as exploratory.

Include measured local parsing, formatting, checks, retry preparation, final inspection and serial service calls including discarded answers, network time and retry waits. Record local check time as a subset of local processing. No double counting. Exclude worker queueing, logging, offline scoring and dataset generation. Report interruptions without usage separately. Estimate USD per 1,000 decisions using each call's reported tokens, including fallback, at the [Route 120 rates](route-120-protocol.md) verified on 2026-12-20. Use standard uncached prices from [Z.AI](https://docs.z.ai/guides/overview/pricing) and Alibaba Cloud Beijing for [Flash](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash) and [Max](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max), excluding discounts, unmetered attempts and local CPU charges. The gateway invoice may differ.
