<p align="center"><img src="docs/cover.svg" width="100%" alt="SpecAgent Lab · Multi-turn agent evaluation"></p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp; / &nbsp;
  <a href="docs/experiment-report.md">Experiment report</a> ·
  <a href="docs/dataset.md">Tasks</a> ·
  <a href="docs/metric-design.md">Scoring</a>
</p>

## When a shopper changes their mind, what should an agent forget?

SpecAgent Lab follows a request from the shopper’s words to the search query, the products returned and the final answer. Compare two versions on the same conversations, then open any disagreement to see where it started.

**One more task passed. Seven changed.** In a 30-task comparison, stricter search fixed four conversations and broke three. Every regression involved a requirement the shopper had replaced.

[![Compare two retrieval strategies, with one cell per task and links to the seven changed outcomes](docs/paired.png)](docs/experiment-report.md)

## Try it locally

Use Node.js 24 and pnpm 10.33.0. You can explore every task and run both suites without an API key or database.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open [the task library](http://localhost:3000). English is the default. Select **中文** to use the Chinese edition. The app remembers your choice. Each edition runs its own prompts and keeps its own shopping experiments and reviews.

- **Follow a failure.** Select **Sample report**, then click Scout, the little orange robot. Turn three highlights the extra search term.
- **Test a change.** Open **Replace a constraint**, preview a task and choose **Run**. Compare the same model with both search strategies.
- **Check the explanation.** In **Blind review**, score an answer against the products the agent actually saw. Reveal the scores to check agreement and false accepts.

[![Task library organized by five shopping capabilities and five scenario domains](docs/task-library.png)](docs/task-library.png)

## Two ways to evaluate an agent

| Suite | Question | Scoring |
| --- | --- | --- |
| [Shopping assistant](docs/dataset.md) · 42 tasks | Can it update constraints and recommend only eligible products? | Four turns per task. The grader checks each query and choice against an independently annotated catalog. All four must pass. |
| [Scenario workflows](docs/legacy.md) · 60 tasks | When does a verifier improve a draft? | Run the same tasks in travel, support, product requirements, data analysis and product advice. Compare rubric scores, tool errors and verifier decisions separately. |

The two languages cover the same **102 task IDs**. Shopping has 12 development tasks and 30 internal holdout tasks. The holdout is published here, so use fresh tasks to confirm changes prompted by this report.

### Why stricter search missed a good pair of headphones

> They don’t have to be over-ear anymore. I need them for meetings instead.
>
> *Headphones for remote support · `holdout-08` · Turn 3*

```diff
- Submitted query    ≤ ¥330   comfortable   meetings   over-ear
+ Current request    ≤ ¥330   comfortable   meetings
```

The query kept an obsolete tag. Original search still returned the ¥199 OfficeTone NC. Strict search required every tag and excluded it. In [the watch case](docs/experiment-report.md#where-strict-helped), that same filter stopped an unsupported recommendation.

| Fast policy · Holdout | Original | Strict |
| --- | ---: | ---: |
| Tasks passed | 23/30 | 24/30 |
| Correct turns with no valid option | 2/8 | 8/8 |
| Correct turns with a valid option | 108/112 | 100/112 |

The task pass rate rose **3.3 percentage points**. A paired bootstrap interval spans −13.3 to +20.0 points at 95% confidence. **Keep both search modes for now.** Test whether dropping obsolete constraints prevents the three regressions without losing the fixes.

The reference run uses two deterministic Lab Sim policies. Fast selects the first result. Balanced checks every requested tag. Local timing and token counts are estimates. [See the full report](docs/experiment-report.md) · [Open the overview](docs/workspace.png)

## Reproduce the comparison

Start with two tasks. Both strategies pass one, but each passes a different one.

```sh
corepack pnpm run eval --split holdout --cases holdout-08,holdout-22 --models specagent/lab-sim-fast
corepack pnpm run eval --split dev
corepack pnpm run eval --split holdout --save
corepack pnpm run eval --locale zh --split holdout
corepack pnpm run verify:spec-workflow --all
```

Use `--save` to reopen a shopping experiment in **Experiment history**. Export a group summary as CSV or the complete trace as JSON. The scenario check reports `PARTIAL` locally because a speedup requires live measurements.

<details>
<summary><strong>Run a live model</strong></summary>

Choose OpenAI or SiliconFlow in **API settings**, then **New experiment → Live models**. A four-turn conversation makes up to eight generation calls per group, plus one optional judge call. These calls can incur charges. Start with one development task.

The UI stores credentials in browser `localStorage`. Use a trusted machine. For the CLI, set `OPENAI_API_KEY` or `SILICONFLOW_API_KEY` in your environment.

```sh
corepack pnpm run eval --provider openai --models gpt-4.1-mini --strategies original --cases dev-01 --save
```

Use `--judge` to score explanations. Supply `--prices` as a JSON object keyed by model ID with `input` and `output` rates in USD per million tokens. Unpriced calls have no cost estimate. Review costs are tracked separately.

Shopping records live under `.specagent-lab/assessments` or `SPECAGENT_DATA_DIR`. Exports include prompts, responses and review notes. Check them before sharing.

</details>

<details>
<summary><strong>Development and checks</strong></summary>

```sh
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm test
corepack pnpm run build
```

[Evaluation engine](src/lib/assessment) · [Workspace](src/components/studio) · [API](src/app/api/assessment) · [Tests](tests) · [CI](.github/workflows/quality.yml)

Edit [Scout](public/scout.svg) and run `node scripts/brand-art.mjs` to regenerate the cover.

</details>

[Product decisions](docs/product-requirement.md) · [Next experiments](docs/roadmap.md)
