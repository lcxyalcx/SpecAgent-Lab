# From an evaluation question to a release decision

[简体中文](zh/product-requirement.md) · [Project home](../README.md) · [Next experiments](roadmap.md)

Start with [Core 30](../public/benchmark/README.md) for a fixed-history model comparison. Its [decision record](core-30.md) connects task labels and per-turn acceptance checks to failures and pilot criteria. Use the workflow comparison below for multi-agent interactions.

A product owner defines the change. An engineer runs the same tasks on both sides. A reviewer checks the differences against the original evidence. Each evaluation should leave a record of the setup, paired outcomes, counterexamples that matter to the decision and tasks to rerun.

## Choose the question and metric

| Question | Design | Evidence | Decision |
| --- | --- | --- | --- |
| Can a smaller drafter reduce waiting time while preserving quality? | Choose from 60 workflow tasks. Use the same large model to answer directly and verify. Hold tasks, language and judge fixed. | Paired score differences, conversation and turn latency, reviews, rewrites, tool errors and cost. | After the workflow check, inspect the [six release targets](legacy.md#product-acceptance-targets). |
| Does stricter retrieval improve product selection? | Choose from 42 shopping tasks. Change retrieval with the model fixed, or change models with retrieval fixed. | All-turn pass rate, fixes, regressions, new false recommendations, query errors and reviewer disagreements. | Investigate new false recommendations first. Confirm fixes on fresh scenarios. |

Workflow quality uses a continuous score. Shopping requires every turn to pass. Interpret these metrics separately. English and Chinese share task IDs and have independent runs and scores.

## Review one experiment

| Stage | What to check |
| --- | --- |
| Select | Preview the ten prompts. Start with a small development set. Keep tasks used for tuning as regression cases. |
| Run | Confirm IDs, language, model roles, turns and call estimates. Check pricing before live calls. Preserve the original batch and retry failed tasks separately. |
| Check comparability | Reconcile the plan with recorded runs. Look for missing or duplicate results, failed turns, judge fallbacks and tool errors. Inspect single workflows separately and use pairs to measure change. |
| Diagnose | Filter for lower scores or slower responses and open the relevant turn. In shopping, compare the first query error with the first failed answer. Check passing conversations for hidden query errors too. |
| Review | Rate the shopping explanation across the whole conversation before revealing groups or scores. After leaving blind review, inspect the confusion matrix. Start with cases where a human gave 0 and the judge gave 2. |
| Decide and retest | Record the decision, task IDs and turns, largest risk and missing evidence. Move the filtered workflow tasks into a new batch, check the settings and retain links to both reports. |

**Try a case.** Open shopping sample `holdout-12` with Fast and strict retrieval. The user drops the marathon requirement on turn four. The query retains the tag, but the first missed match occurs on turn five. After a change, check that the query updates, retrieval returns eligible products and the answer cites a supported choice. The [experiment report](experiment-report.md) describes this local simulation.

## Evidence and operating limits

- **Local regression** checks task isolation, execution, scoring consistency and known failures. Lab Sim estimates workflow timing and cost. Shopping uses scripted user messages and a fixed catalog to measure retrieval and selection.
- **Live validation** needs paired tasks, a single language, one independent judge and repeated measurements. Release decisions also need billed costs, context token counts and independent human ratings. Shopping explanation ratings use a different scale from workflow scores.
- **History** includes workflow batch links and shopping links such as `/?experiment=ID#overview`. Links depend on the original storage. Retests resolve IDs in the current task library. Check answers, tool outputs and review notes before sharing traces.
- **Shared deployment** still needs identity and data isolation, spending limits, a durable queue and recovery after interruption. The current workspace is designed for offline evaluations in a trusted environment.

[Workflow protocol](legacy.md) · [Shopping dataset](dataset.md) · [Scoring](metric-design.md) · [Regression tests](../tests)
