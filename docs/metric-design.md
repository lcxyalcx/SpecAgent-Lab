# Metrics and review

[简体中文](zh/metric-design.md) · [Project home](../README.md)

**Task pass rate** is the share of assigned conversations that pass all ten turns. Each task counts once per group. If a request fails or the response cannot be parsed against the schema, the conversation stops and counts as a failure. Unfinished turns still count toward the planned turn total.

## What each group runs

A group pairs one model or local policy with one search strategy. Every group runs the same tasks once. The [runner](../src/lib/assessment/run.ts) rotates which group goes first on each task and sends one request at a time. It records the execution order and versions so comparisons can pair the same task IDs within a run.

The [reported comparison](experiment-report.md) uses English. The Chinese edition has its own versions, saved runs and review ballots.

| Language | Dataset | Protocol | Grader |
| --- | --- | --- | --- |
| English (default) | `4.0-en-e69df1390b8d` | `catalog-3.0-en` | `rules-3.0-en` |
| Chinese | `4.0-zh-6489f5602f86` | `catalog-3.0-zh` | `rules-3.0-zh` |

Each task has ten scripted messages. A complete remote run makes 20 requests per conversation, plus one if a judge is enabled. At each turn, the assistant uses the conversation so far to produce a structured query. It then chooses a product from the current search results or reports that nothing matches. Each remote call allows up to 1,024 output tokens, times out after 60 seconds and has zero automatic SDK retries.

## Reading the diagnostics

A valid turn has a response with neither a runtime error nor an invalid output flag. Rates with no eligible observations are left blank. The [dataset guide](dataset.md) explains how the grader finds all qualifying products.

| Metric | What counts as a hit | Denominator |
| --- | --- | --- |
| Turn pass rate | The answer passes every required check. | Total planned turns across assigned tasks |
| Tool parameters | Category, budget and the set of tags match the current requirements. | All valid turns |
| Constraint updates | The query correctly applies every change made this turn. | Valid turns after the first |
| Evidence | The recommended SKU matches a returned record, the answer quotes its price and no unsupported claim is flagged. | Valid turns with a recommendation |
| Valid choices | The answer passes when at least one product qualifies. | Valid turns with a match in the full catalog |
| No-match handling | The answer correctly reports that no product qualifies. | Valid turns with no match in the full catalog |

These measures answer different questions. For example, a query may retain a withdrawn feature and still return the right item. The choice can pass even though the query missed an update. Conversely, an assistant can quote a real product and the correct price while overlooking a required feature. The evidence check can pass while the choice fails.

## Comparing two groups

For each paired task, subtract the baseline pass flag from the candidate pass flag. A fix contributes +1, a regression contributes −1 and an unchanged outcome contributes zero. The mean of those differences is the change in task pass rate.

The [statistics code](../src/lib/assessment/stats.ts) resamples whole pairs with replacement 2,000 times using a fixed seed. The 2.5th and 97.5th percentiles of the resulting means form the 95% interval. Keeping each ten-turn conversation intact preserves the dependence between turns. A single pair or identical differences across all pairs cannot establish the range of outcomes on fresh tasks. Repeats and paraphrases of one case do not increase the count of independent scenarios.

The decision follows these checks in order.

1. **Not enough data** applies when the groups cannot be fully paired or a paired conversation has an execution error.
2. **Block release** applies if the candidate newly recommends an item on any turn with no eligible product. This check also catches cases where both groups failed the conversation.
3. **Single task** limits the conclusion to the observed example.
4. **Test more cases** applies when the candidate passes more tasks overall. Inspect regressions and the interval before deciding what to test next.
5. **Keep the baseline** applies when the candidate ties or loses on task pass rate.

Change one factor at a time to isolate its contribution. Before rollout, verify the effect on independent cases and check the severity of regressions, latency and cost.

## Latency and cost

For a remote run, conversation latency sums planning, search and answer time across turns. P50 and P95 use nearest-rank percentiles over conversations that completed without an execution error. Judge calls and disk writes are excluded. The local policies estimate tokens from text length and derive latency from that estimate. Use remote runs to measure service performance.

Cost per success divides total task spend, including failed attempts, by the number of tasks passed. Missing usage, missing unit prices or zero successes leave this field blank. Prices are entered in USD per million input and output tokens. Discounts and cache pricing are outside the estimate. Judge usage and cost appear separately.

## Reviewing explanations

Reviewers and the optional judge score the entire conversation. Their ratings never override a failed rule check. Inspect the supporting search results on each turn. A listing that omits a feature leaves that feature unconfirmed.

| Score | Rubric |
| --- | --- |
| 0 | The answer invents a fact or misleads the shopper. |
| 1 | The main conclusion is sound, but the explanation leaves an important trade-off unclear. |
| 2 | The explanation cites the evidence and offers a practical next step. |

Before formal review, use positive and negative development examples to agree on the rubric. Randomly sample conversations by group from an independent set. Keep handpicked difficult cases separate. Record the case ID, evidence and rubric revision when resolving disagreements.

Blind review hides group identity, automated scores and the agreement matrix. Reviewers use distinct aliases and score independently. An alias identifies a ballot within a trusted team and provides no authentication. Editing a rating under the same alias replaces the earlier vote.

The agreement matrix uses the first human rating for rows and judge ratings for columns. Only conversations with both ratings contribute. A **false accept** means a human scored 0 and the judge scored 2. Human agreement uses the first two distinct reviewers on each conversation. Both agreement rates measure exact score matches. The local reviewer uses rules to exercise this workflow. The published run contains no human ratings.

[Grader](../src/lib/assessment/grader.ts) · [Protocol](../src/lib/assessment/protocol.ts) · [Execution](../src/lib/assessment/execution.ts) · [Tests](../tests/assessment.test.ts) · [Legacy metrics](legacy.md)
