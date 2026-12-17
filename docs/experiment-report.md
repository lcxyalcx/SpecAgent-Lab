# Does stricter search help a shopping assistant?

[简体中文](zh/experiment-report.md) · [Project home](../README.md)

**Keep both search strategies and check which requirements survive a change of plan.** Across 30 English ten-turn tasks, Fast passed 15 with Original search and 18 with Strict. Strict handled 16 more no-match turns correctly but lost 43 correct answers on turns where a product qualified.

17 December 2026 · Dataset `4.0-en-e69df1390b8d` · Grader `rules-3.0-en` · Protocol `catalog-3.0-en`

![Paired task outcomes with fixes and regressions available for review](paired.png)

## What changed

Each shopper sends ten messages. The opening four retain the earlier scenarios. The next six revisit constraints, change budgets and sometimes reinstate an earlier requirement. Two deterministic [local policies](../src/lib/assessment/sim.ts) update the query from the latest message and the previous query. **Fast** takes the first result. **Balanced** checks that a result has every tag in the query before choosing it.

Each policy ran with both [search strategies](../src/lib/assessment/catalog.ts). **Original** ranks products by relevance and allows partial matches. **Strict** requires every tag in the submitted query. Both enforce category and budget. The catalog, prompts and grader stayed fixed.

The [grader](../src/lib/assessment/grader.ts) checks each answer against every product in the catalog using the shopper’s annotated requirements. A task passes only if all ten turns pass. A separate review of the explanations has no effect on that outcome.

## Results

| Split | Fast / Original | Fast / Strict | Balanced / Original | Balanced / Strict |
| --- | ---: | ---: | ---: | ---: |
| Development | 3/12 | 11/12 | 11/12 | 11/12 |
| Holdout | 15/30 | 18/30 | 18/30 | 18/30 |

All 168 English conversations completed without execution errors, covering 1,680 turns. The [two splits](dataset.md) use separate product categories. These results measure deterministic local policies on the published scripts. The [four-turn report](https://github.com/lcxyalcx/SpecAgent-Lab/blob/498161ece0a1b749bad1d98e90682dc50c281e5e/docs/experiment-report.md) used a shorter pass criterion.

### Fast gained three tasks and lost 27 turns

Both strategies passed 12 holdout tasks and failed nine. Strict fixed six and regressed on three. The task pass rate rose from **50.0% to 60.0%**. The 95% paired bootstrap interval for the difference spans **−10.0 to +30.0 percentage points** over 2,000 resamples of 30 whole conversations.

| Fast on the holdout | Original | Strict |
| --- | ---: | ---: |
| Turn pass rate | 266/300 | 239/300 |
| Tool parameters | 213/300 | 213/300 |
| Constraint updates | 250/270 | 250/270 |
| Evidence | 290/290 | 223/223 |
| Valid choices | 264/281 | 221/281 |
| No-match handling | 2/19 | 18/19 |

A single wrong answer fails a whole task. Further mistakes in that conversation reduce the [turn pass rate](metric-design.md) without changing its task result. Balanced already checks all requested tags before selecting a product. It passed the same 18 holdout tasks with both search strategies.

### A fix on turn ten

In `holdout-19`, increasing the budget from ¥1,398 to ¥1,399 on turn five brought the Studio Air 14 back into contention. By turn nine, the shopper wanted long battery life, design support and dual displays within ¥1,400. The final request added low weight. The catalog does not confirm that feature for the Studio Air 14. Original still ranked it first and Fast recommended it. Strict returned no matches, saving the task on the very last turn.

### An error that took a turn to surface

In `holdout-12`, the shopper replaced marathon mode with running mode on turn four. The query kept both tags. The Marathon One still qualified, so the answer passed. When the shopper added long battery life on turn five, the obsolete marathon tag excluded the ¥299 PacePilot 255. Strict missed valid choices on turns five through seven. Marathon mode became relevant again only on turn nine.

## Next experiment

Compare the first wrong query with the first failed choice. Test explicit removal and reinstatement of requirements, then freeze the planner and repeat on fresh tasks with a remote model. Check both missed products and invalid recommendations alongside latency and cost.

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
