# Workflow comparison

English · [中文](zh/legacy.md) · [Back to README](../README.md)

[Batch testing](../src/app/benchmark/page.tsx) compares a **single agent** with **draft and verify**, where a second model reviews selected drafts. Each workflow gets the same sequence of user messages. The unit of comparison is an application workflow. Token-level speculative decoding is outside the scope of this experiment.

## Run a batch

Open `/benchmark` to start with the three-task Core preset. A category link preselects all 12 tasks in that category. A task link preselects just one. For example, try `/benchmark?category=travel-planning` or `/benchmark?task=travel-japan-family-rail`.

Use `/benchmark?tasks=travel-japan-family-rail,prd-self-service-returns` to retest a selection across categories. Use just one selection parameter. Before starting, review model roles, language, turns and planned calls. The live estimate counts one generation per turn, one initial review per draft conversation and one judgment per run when enabled. Extra reviews, rewrites, tool round trips and retries can add calls. Select failed tasks to retry them in a separate batch.

Changing filters clears hidden selections. Check the task list, workflows and provider, then choose **Run batch**. Remote providers receive the conversation and may charge for each model call. The page and `POST /api/benchmark/run` accept 1–12 distinct tasks per batch.

### Choose the language

English is the default. Use the language switch in the top bar to change the task list, all ten prompts and the scoring rubric together. Selected tasks and tags stay selected. Changing languages leaves completed transcripts and scores in their original form.

API clients can send `"locale": "en"` or `"locale": "zh"`. The response and each run include `locale`. The two versions share task IDs, difficulty levels and tool lists. Compare workflows within one language because translation changes keyword overlap, token counts and model behavior.

This request runs both workflows locally in Chinese and skips storage.

```json
{
  "locale": "zh",
  "taskIds": ["travel-japan-family-rail"],
  "modes": ["baseline", "draft_verifier"],
  "providerConfig": { "provider": "lab_sim", "apiKey": "" },
  "persistRuns": false
}
```

### Reproduce the full comparison locally

After installing dependencies and generating the Prisma client, run these commands from the repository root.

```sh
node --import tsx --test tests/legacy.test.ts
node --import tsx scripts/verify-spec-workflow.ts --all
node --import tsx scripts/verify-spec-workflow.ts --all --locale zh
```

The CLI defaults to Lab Sim, both workflows, the three Core tasks and no persistence. Use `--tasks travel-japan-family-rail,prd-self-service-returns` to choose cases or `--persist` to save them. The CLI calls the runner directly, so `--all` covers the full library in one batch.

The [task library](../src/lib/benchmark/tasks.ts) covers travel planning, customer support, product requirements, data analysis and product advice. Each of the 60 tasks has an opening request and nine follow-ups. Each language produces **120 runs and 1,200 turns** across both workflows. The script checks run status, turn order and completeness, provider, scores and storage. Exit code 0 means the execution checks passed. Read the separate verification status for the speed comparison.

## Read the scores

- **Rules** use response structure, rubric coverage, per-turn keyword overlap and tool errors. The scorer strips exact copies of the current prompt before measuring overlap. Failed runs receive a task score of zero. Keyword overlap can reward superficial matches, so inspect the transcript before interpreting a score as evidence of task completion.
- **LLM judge** receives the conversation, turn statuses, rubric, expected outcome and tool evidence with turn numbers, inputs, outputs and errors. The judge does not see workflow names, model IDs, private drafts or verifier signals. Answers can still reveal their source. A valid judgment has four finite scores from 0 to 1 and a nonempty explanation.
- **Fallbacks** appear in `evaluationFallback` when a requested judge is unavailable, credentials are missing, the request fails or the response is invalid. `evaluationMethod` records how the run was actually scored. `workflowFallbacks` records alternate paths taken during drafting or verification.

Task score, total latency and estimated cost are averages across runs. Per-turn latency, tokens, draft acceptance, verifier use and confidence are averaged across applicable turns. Verifier use includes reviews that accept the original draft. The context ratio compares retained history length with full history length in characters, excludes turns without history and can exceed 100%. The tool error rate divides failed calls by all calls, counting `ok: false` as a failure. With no calls, the rate is zero.

For remote providers, total latency sums agent time across turns. Cost uses model pricing or default rates and may omit failed calls. Both measures exclude scoring and storage.

## Interpret the verdict

| Status | Meaning |
| --- | --- |
| `FAIL` | A run failed, or the batch lacks a complete pair of workflows for every task with matching prompts and the same provider. A single workflow can produce metrics but cannot complete the comparison. |
| `PARTIAL` | Every pair finished, but the evidence or performance thresholds for a pass were unmet. |
| `PASS` | The same live model answered directly and verified drafts. Drafting and judging each used a separate model. One judge scored all runs, with no fallbacks or tool errors. Draft and verify reduced mean latency per run and per turn, and its mean task score fell by at most three percentage points or improved. |

Lab Sim builds responses locally from rules, task metadata and conversation history. Its timing, token counts and costs are estimates. A complete local check therefore reports `PARTIAL`. For a speed claim, repeat the experiment on a remote provider and account for model selection, execution order, caching and network variability. A single batch cannot isolate the effect of workflow design when the models also change.

## Product acceptance targets

These targets guide a release decision. The [automated check](../src/lib/benchmark/verification.ts) covers only part of that decision. Compare the two workflows on the same tasks, using the single agent as the baseline.

| Metric | Target | How to verify it |
| --- | --- | --- |
| Mean end-to-end latency | 25% lower | Sum agent time across each ten-turn conversation. |
| Mean inference cost per task | 35% lower | Use billed usage across all answering stages and account for judging separately. |
| Context tokens per task | 40% fewer | Sum history and memory tokens across all model calls, including rewrites. |
| Verifier intervention rate | At most 50% | Divide reviewed turns by all turns in the draft-and-verify group. |
| Mean task score | Drop of at most 0.03 | Compare paired scores on the same 0–1 scale. |
| Human–judge agreement | At least 85% | Count exact matches on independently scored examples using the same rating scale. |

## Save and review runs

The page and API save runs by default. Clear **Save run history** or send `persistRuns: false` to skip database and file writes. Each run and its tool calls go to the database together. If that fails, the runner tries `.specagent-lab/runs.v1.json`. On Vercel, local files live in temporary instance storage.

The file store keeps the latest 400 runs. Writers sharing one filesystem acquire an exclusive directory lock, write a temporary file and rename it. The store refuses to overwrite corrupt data. If writes time out after a crash, first confirm that no writer is running, then inspect the `runs.v1.json.lock` directory.

Open `/dashboard` to select a batch and provider among the 250 most recent recognized runs. A link such as `/dashboard?batch=ID&provider=PROVIDER` returns to that report. Records missing either identifier appear separately. Expired or ambiguous links ask you to select a batch. An empty workspace previews an unsaved Lab Sim run of the current Core preset. Set `SPECAGENT_RUN_DIR` to override the workflow file directory.

New records preserve the planned task IDs, workflows and run count. Each pair must agree on language, model settings, task version and prompt sequence. Score changes use draft and verify minus single agent, with one complete run per side and consistent scoring. For comparable batches of at least two tasks, the report resamples whole pairs with replacement 2,000 times and shows the 2.5th and 97.5th percentiles of the mean difference. This measures variation across the sampled tasks. Very small or homogeneous samples can produce narrow intervals. Single-workflow reports show that group's own metrics.

Open a score to inspect the full run or select a numbered turn to see the routing decision and tools. Retesting reuses filtered IDs with the current library, language and settings in groups of up to 12. Batch testing exports JSON traces including responses and tool outputs. The report exports the selected batch's settings, metrics and routing decisions as a separate summary.
