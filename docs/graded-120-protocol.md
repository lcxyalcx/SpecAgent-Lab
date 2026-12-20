# Graded 120 · graded-120-v1

Frozen on 2026-12-20 before the first scored request. The SHA-256 fingerprint covers the version, pilot flag, generated orders with both answers, exact requests, model roster, request settings and acceptance rule, in that order.

`394f8ea41a40f14af104a5fc86f3b9405d3df1a603d6080c54a7527dfc618be2`

## What changes across levels

Each level contains 20 Chinese and 20 English orders with distinct catalogs. Each language has two infeasible orders per level. Every final change must alter the correct answer. An independent solver reads the prompts and verifies both the previous and final answers. The task generator uses seed 1201220. These are public synthetic shopping tasks. Frontier 100 retains its own private tasks, routing rule, measurements and rankings.

| Level | Choices | Requests | Decision |
| --- | ---: | ---: | --- |
| L1 | 5 | 3 | Filter one item by capacity, then rank. Shipping is free. The final request restates the current criteria. |
| L2 | 8 | 6 | Update one condition while retaining budget, minimum capacity, delivery time, excluded store and ranking preference. Include shipping. |
| L3 | 9 | 8 | Combine one item from each of two groups of three. Sum capacities and prices, charge shipping once per store and use the later delivery. At least two pairs qualify on solvable orders. |

L1 changes capacity or priority ten times each per language. L2 and L3 change each of five conditions four times per language. Rank by cost then days or days then cost, breaking remaining ties by ID. Explicit exclusions replace earlier exclusions. Each call receives the chronological transcript in one request. The sole scored decision is the last one. A normal stop and exact ID or `NONE` after trimming whitespace earn one point. Every other outcome, including truncation, earns zero.

## Calibration and inclusion

Three disjoint pilot batches used separate seeds (719, 810, 901), only feasible pilot orders and three calls per model per order. The first used 27 bundles with no correct decision in 48 bundle attempts. The second reduced the set to nine and added a format reminder. The third used a single ordered transcript and explicit L1 conditions. These pilots guided task design and stay outside the scores. All 120 scored tasks are fixed. No filtering by model performance, early stopping on scores or reweighting after collection.

## Models and teams

Run GLM-4.5-AirX, Qwen3.8-Flash, GLM-5.2 and Qwen3.8-Max alone and the first two paired with each of the last two. Each pairing makes fresh calls. Accept a completed first answer only when the ID exists and satisfies all hard constraints. The router never reads gold or checks optimality. Abstentions, malformed or incomplete answers and infeasible selections trigger one independent call to the second model. Score the final answer. Compare each team to that second model run alone on the same tasks.

Paratera Chat Completions, direct answers requested, maximum 1,536 output tokens per call, concurrency 40. Three complete waves, rotating dispatch order. Sum measured call time and input plus output tokens per decision, including rejected drafts. No price inference. Track interruptions separately. Never publish raw free text or request identifiers.

## Reporting

Score each board separately. Equal weight per task and repetition gives each level one third overall. Ties share rank. Also report accuracy on feasible tasks, correct abstentions, final truncations, mean and P95 time, tokens and escalation. For each level, count how many orders split the four singles after majority vote within each model. Compare with always abstaining (10%) and the best single constant answer in hindsight (20% per level). The latter is a diagnostic with access to the answer distribution.

Use 20,000 paired bootstrap draws of whole tasks within each language and level. Keep all repetitions and configurations together. Report pointwise 95% intervals for scores and for team minus solo accuracy. These intervals describe task sampling conditional on the recordings. They do not adjust for multiple comparisons. A difference interval crossing zero does not establish equivalent quality. Treat team differences and same-vendor comparisons as exploratory.
