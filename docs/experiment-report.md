# Does stricter search help a shopping assistant?

[简体中文](zh/experiment-report.md) · [Project home](../README.md)

**Keep both search strategies and test how the assistant handles changed requirements.** On 30 holdout tasks, Fast passed 23 with Original search and 24 with Strict. Strict prevented six recommendations when nothing qualified. It also missed eight valid choices because the query included extra requirements.

15 December 2026 · Dataset `3.0-en-215adc04bc3a` · Grader `rules-3.0-en` · Protocol `catalog-3.0-en`

![Paired task outcomes with fixes and regressions available for review](paired.png)

## What changed

Each shopper sends four messages. Two deterministic [local policies](../src/lib/assessment/sim.ts) update the query from the latest message and the previous query. **Fast** takes the first result. **Balanced** checks that a result has every tag in the query before choosing it.

Each policy ran with both [search strategies](../src/lib/assessment/catalog.ts). **Original** ranks products by relevance and allows partial matches. **Strict** requires every tag in the submitted query. Both enforce category and budget. The catalog, prompts and grader stayed fixed.

The [grader](../src/lib/assessment/grader.ts) checks each answer against every product in the catalog using the shopper’s annotated requirements. A task passes only if all four turns pass. A separate review of the explanations has no effect on that outcome.

## Results

| Split | Fast / Original | Fast / Strict | Balanced / Original | Balanced / Strict |
| --- | ---: | ---: | ---: | ---: |
| Development | 7/12 | 12/12 | 12/12 | 12/12 |
| Holdout | 23/30 | 24/30 | 24/30 | 24/30 |

All 168 English conversations completed without execution errors, covering 672 turns. The [two splits](dataset.md) use different product categories. Compare strategies within each row. The experiment measures how these policies interact with search. Performance on live model requests and customer traffic remains untested.

### Fast gained one task and lost two turns

On the holdout, both strategies passed 20 tasks and failed three. Strict fixed four tasks and regressed on three. The pass rate rose from **76.7% to 80.0%**, a gain of 3.3 percentage points. The 95% paired bootstrap interval spans **−13.3 to +20.0 percentage points**. Resampling the 30 whole tasks 2,000 times shows how sensitive the conclusion is to which scenarios appear in the sample.

| Fast on the holdout | Original | Strict |
| --- | ---: | ---: |
| Turn pass rate | 110/120 | 108/120 |
| Tool parameters | 99/120 | 99/120 |
| Constraint updates | 77/90 | 77/90 |
| Evidence | 116/116 | 100/100 |
| Valid choices | 108/112 | 100/112 |
| No-match handling | 2/8 | 8/8 |

Six corrected turns rescued four tasks. Two others, `holdout-13` and `holdout-24`, still failed elsewhere. Strict also missed valid items twice in each of four tasks. Three became new failures. In `holdout-24`, which already failed under Original, the parser mistook “office floor” for a required product feature. The [task and turn metrics](metric-design.md) count repeated errors differently.

### Where Strict helped

In `holdout-22`, the shopper needed a watch with maps for up to ¥600. The last message added a requirement.

> We can't charge it on the trail. Long battery life is essential too.

Original ranked the ¥299 PacePilot 255 first. The listing confirms long battery life but says nothing about maps. Fast recommended it anyway. Strict returned no candidates, and Fast correctly said that nothing matched. The other fixes were `holdout-17`, `holdout-20` and `holdout-23`.

### Where Strict missed a valid product

On turn three of `holdout-08`, a shopper looking for comfortable headphones changed the brief.

> They don’t have to be over-ear anymore. I need them for meetings instead.

The query added `meetings` and kept `over-ear`. The ¥199 OfficeTone NC met the shopper’s current requirements within the ¥330 budget. Original surfaced it, while Strict excluded it on this turn and the next. The same pattern affected software in `holdout-09` and an air purifier in `holdout-10`. All three regressions involved replacing a requirement.

Balanced passed the same 24 tasks under both strategies. Its own tag check already filtered out partial matches. Both policies rely on the same query parser, so neither can reliably recover a requirement it misunderstood.

## Next experiment

Keep these three regressions as test cases. Improve how the planner removes old requirements, then freeze the planner and compare both search strategies on fresh tasks with a remote model. Review newly missed products alongside recommendations made when nothing qualifies. Check latency and cost before deciding whether to switch.

## Reproduce the comparison

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run eval --split dev
corepack pnpm run eval --split holdout --save
corepack pnpm test
```

For the Chinese edition, run `corepack pnpm run eval --locale zh --split holdout --save`. It uses the same underlying tasks with Chinese prompts, responses and grading rules. Keep the two languages separate when counting independent tasks.

Open the saved holdout run and compare Fast / Original against Fast / Strict. Select a regression and compare the submitted query with the active requirements at the first failed turn. Reverse the comparison to see which invalid recommendations would return.

## Earlier scoring audit

The [original workflow](https://github.com/lcxyalcx/SpecAgent-Lab/tree/2dda275010eef291bfcb272d60f77134d2374628) produced 120 records from 60 tasks and two workflows. Replaying its heuristic grader with the same answers, tool state and tasks isolated the effect of verifier confidence and acceptance metadata. Removing those fields changed the draft-and-verify workflow’s mean advantage over a single agent from +0.93 to −0.46 points on a 100-point scale. All 40 pairs with identical answers and tool activity across four turns then received identical scores.

The [legacy regression tests](../tests/legacy.test.ts) cover turn alignment, equal scores for identical answers, isolation of future prompts and tool failures. The [legacy workflow](legacy.md) uses different answers and scoring rules, so its point scores cannot be compared directly with the task pass rates above.
