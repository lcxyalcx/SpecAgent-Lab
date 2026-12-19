# Frontier 100 · hidden-100-v1

Frozen on 2026-12-19 at 17:05:48 UTC. The SHA-256 commitment covers the creation time, settings, private cases with reference answers, and rendered messages in that order.

`7d3bd631eba7525b78b4be9cca4f32c7cdbdcb46cf805759e465b26d9ccd8539`

## Task selection

We draw fresh catalogs using system randomness. Each of the 20 strata contains five independent tasks. The factors are language (Chinese or English), number of possible kits (625 or 1,024) and the last change (budget, priority, capacity, store exclusion or restoring earlier limits). Each catalog appears in one language. The last change must alter the correct answer. Ten tasks have no feasible kit. A second solver checks both the ninth and tenth turns against the displayed text before collection. Keep every task, including refusals and incomplete answers.

## Collection and scoring

Each request replays ten chronological requirements and asks for one final answer. A pass requires normal completion and the exact optimal code after trimming outer whitespace, or NONE when appropriate. Every task and repetition has equal weight. The first nine turns supply context. Frontier 32 scores a different set of decisions.

The four single models are GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol and GPT-6.3 Astra. Each of the three teams makes a fresh Luna call. Keep the draft only if it completes, satisfies all constraints and no one-item substitution improves it under the user's ordering. Otherwise the second model answers independently. The gate receives the structured catalog and final constraints. It sees no reference answer. Sum all call times and uncached standard token costs, including discarded drafts. Report estimated charges separately from reservations for interrupted requests.

Use Chat Completions with low reasoning, a 1,536-token completion cap and 24 concurrent jobs. Rotate dispatch order across waves. Target three full waves. Stop after two if settled spend multiplied by 1.53 plus outstanding reservations exceeds USD 13.50. Reserve a conservative upper bound before every request. In the event of interruption score only whole waves common to every configuration. Do not use model scores to decide when to stop.

## Inference

Rank each board by mean pass percentage. Compare all six single-model pairs and all three team pairs. With 20,000 paired bootstrap draws, resample whole tasks within strata, keeping all models and repetitions together. Report pointwise 95% percentile intervals and Bonferroni intervals across nine pairwise comparisons. The mixed-language board is primary. Language subsets and breakdowns are descriptive. Treat a lead as unresolved when the adjusted interval includes zero. Repetition spread and the share of tasks switching between pass and fail describe repeatability. These intervals cover task sampling under this design, conditional on the recorded repetitions.

Keep the generated tasks, answers, raw responses and request identifiers private. Release anonymized pass flags, timing, token counts and escalation indicators for independent recalculation.
