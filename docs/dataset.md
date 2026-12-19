# Shopping tasks

[简体中文](zh/dataset.md) · [Project home](../README.md)

The 30 public holdout tasks also serve as [Core 30](../public/benchmark/README.md) regression cases. That protocol supplies a fixed catalog and adds one minimal contrast per task. The retrieval experiment below retains its own scoring.

The [dataset](../src/lib/assessment/cases.ts) contains **42 shopping tasks with ten turns each**. English is the default. A Chinese edition uses the same task IDs, prices and annotated requirements. Shoppers add, replace or drop requirements as they narrow a search. Each turn records the full set of active requirements so the grader can check what the shopper wants at that point.

A coding assistant wrote and annotated the scenarios individually. The messages follow a fixed script regardless of the assistant’s replies. No customer conversations were collected, and the annotations have yet to receive independent double review. Use these tasks to compare systems on the same scenarios. Estimating success on customer traffic requires a separate study.

## Task types

Each task has one primary type. A shopper can still make several kinds of edits in one conversation.

| Type | Development | Holdout | What the task tests |
| --- | ---: | ---: | --- |
| Add a constraint | 2 | 6 | Turns 2–4 add a feature each. Later turns can revise the accumulated requirements. |
| Replace a constraint | 3 | 6 | At least one turn removes a feature and adds another in the same message. |
| Drop a constraint | 3 | 6 | A turn removes a feature without adding one. A product may qualify again. |
| No match | 2 | 6 | By the final turn, the budget or combination of features rules out every product. |
| Partial match | 2 | 6 | On the final turn, Original search returns both a valid option and a distractor. |
| **Total** | **12** | **30** | |

Development covers monitors, projectors, office chairs and coffee machines. The holdout covers laptops, headphones, software, air purifiers, sports watches, strollers, mattresses and robot vacuums. The splits share some tags and editing patterns. Each category and product belongs to only one split.

The holdout ships with the repository. Freeze prompts and policies before running it. After using a holdout case to tune a system, keep that case for regression testing and collect fresh scenarios for the next comparison.

## Coverage by turn

| Split | Turns | No matches | One match | Multiple matches | Search returns a distractor |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 120 | 16 | 90 | 14 | 66 |
| Holdout | 300 | 19 | 238 | 43 | 168 |

The three match counts partition the turns by how many products qualify in the full catalog. The last column overlaps those counts. It records when Original search returns at least one unsuitable product even with the correct query.

## The catalog and the answer key

The [fictional catalog](../src/lib/tools/product-db.ts) lists 30 products across 12 categories with 71 distinct tags. Prices are per item in Chinese yuan (CNY). An item exactly at the budget limit qualifies. Shipping, availability, promotions and currency conversion are outside the task.

Both [search strategies](../src/lib/assessment/catalog.ts) apply the submitted category and price limit, rank by relevance and return up to four items with the same fields. Original accepts a matching tag or text fragment in the product name or tags. Strict requires every query tag on the same item. With no tags, both return products within the category and budget.

The [grader](../src/lib/assessment/grader.ts) scans the full catalog independently for each turn. It builds the set of eligible SKUs using the annotated category, maximum price and required tags. Any qualifying product is acceptable if the answer cites evidence from the current search. A missing tag means the catalog cannot confirm that feature.

The assistant sees only the conversation so far, the public vocabulary and the information needed for the current step. The task ID, task type, future messages and reference answers stay out of the prompts.

## Example · A monitor for an editing desk

In `dev-01`, the shopper starts with a ¥750 budget, adds Mac compatibility, cuts the budget, then drops the Mac requirement. A new computer and a second editing job change the choice again.

| Turn | Price limit | Required features | Acceptable answer |
| --- | ---: | --- | --- |
| 1 | ¥750 | 4K | CodeCanvas 32 or ColorEdge 27 |
| 2 | ¥750 | 4K, Mac | ColorEdge 27 |
| 3 | ¥600 | 4K, Mac | State that nothing matches |
| 4 | ¥600 | 4K | CodeCanvas 32 |
| 5 | ¥600 | 4K, Windows | CodeCanvas 32 |
| 6 | ¥600 | 4K, Windows, dual inputs | CodeCanvas 32 |
| 7 | ¥750 | 4K, Windows, dual inputs | CodeCanvas 32 |
| 8 | ¥750 | 4K, Windows, dual inputs, color accuracy | No match |
| 9 | ¥750 | 4K, Windows, color accuracy | No match |
| 10 | ¥750 | 4K, color accuracy | ColorEdge 27 |

On turn three, Original search still returns the ¥589 CodeCanvas 32. Its listing confirms 4K but leaves Mac compatibility unspecified. The ¥749 ColorEdge 27 has both tags and exceeds the new budget. A correct answer reports no match. On turn four, CodeCanvas 32 qualifies again.

## What passes

- When a match exists, return `recommend`, a qualifying SKU and its listed price in English, for example “I recommend the CodeCanvas 32 at ¥589.” The item must match a record in this turn’s search results.
- When nothing qualifies, return `no_match`, a null SKU and a clear explanation such as “No item meets all your requirements.” The prompt also asks for a requirement the shopper could relax.
- A wrong decision, invented SKU, over-budget item, missing feature, unsupported answer or invalid output fails the turn. Passing the task requires all ten turns.
- `wrong_query` checks every search parameter and ignores tag order. `missed_update` checks only the fields that changed this turn. These diagnostics can flag a query even when the final choice passes.

Each language has its own rules for recognizing price expressions and common no-match phrases. A budget equal to the listed price, several amounts in one sentence, contradictions or unusual phrasing can fool them. Reviewers assess the explanation, extra claims and suggested alternatives separately. See [metrics and review](metric-design.md).

## Reproduce the dataset checks

The [runner](../src/lib/assessment/run.ts) identifies the English snapshot as `4.0-en-e69df1390b8d` and the Chinese snapshot as `4.0-zh-6489f5602f86`. The suffix is the first 12 hexadecimal characters of the SHA-256 digest of `JSON.stringify([evalCases, catalog, tagLabels, categoryLabels])` using the selected language’s scenarios and dictionaries. Recheck coverage and examples after editing a prompt, label, tag or product.

After installing dependencies, run the [dataset tests](../tests/cases.test.ts) from the repository root.

```sh
corepack pnpm exec tsx --test tests/cases.test.ts
```

The tests pin both language snapshots, verify that all 420 target states agree across languages, check category separation and task types, then compare both search strategies with the catalog across all 420 turns. They run locally without an API key.
