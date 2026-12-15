# What the evaluation workspace needs to answer

[简体中文](zh/product-requirement.md) · [Project home](../README.md)

A shopper replaces a requirement halfway through a conversation. Did the assistant misunderstand the request, did search omit a good option, or did the assistant pick a poor result? Each cause suggests a different product change. The workspace keeps the evidence for all three.

## Decisions and acceptance criteria

| Decision | What the reviewer can verify |
| --- | --- |
| Which capability should we test? | Browse by behavior or domain. Preview the four turns, check the split and run the selected IDs. |
| Did a change help? | Compare two retrieval strategies with the model fixed, or two models with retrieval fixed. The run form shows the scope and maximum call count before submission. |
| Is the improvement worth shipping? | Inspect paired outcomes, new false recommendations, uncertainty and the denominator behind each rate. |
| What broke first? | Open a failed turn and compare the annotated requirements, submitted query, returned items, eligible products and answer. |
| Can we trust explanation scores? | Hide the group and score during review. Compare independent ratings, inspect disagreements and count false accepts. |

## Boundaries

The shopping suite fixes the four user messages and the catalog snapshot. Every agent follows the same plan, search and answer sequence. This measures query construction and evidence use. Autonomous tool selection, purchases and customer satisfaction require separate studies.

English and Chinese use matching task IDs with distinct prompts, run versions and reviews. Switching languages while reading a saved experiment preserves the recorded conversation. The [scenario suite](legacy.md) has its own workflows and scoring.

[Dataset](dataset.md) · [Scoring](metric-design.md) · [Results](experiment-report.md) · [Next experiments](roadmap.md)
