# Core 30 model leaderboard

[简体中文](zh/leaderboard.md) · [Live rankings](https://spec-agent-lab.vercel.app/leaderboard) · [Protocol](../public/benchmark/README.md)

December 19, 2026. The [RoboDojo preview](https://robotwin-platform.github.io/leaderboard.html) inspired the metric controls. All scores come from SpecAgent Lab's public shopping regression set. Select a column to rank, open a model to see eight category scores and download its recording, or export the current rankings as CSV. CSV rates are fractions.

| Model | English passes | English joint | Chinese passes | Chinese joint | Recordings |
| --- | ---: | ---: | ---: | ---: | --- |
| GPT-5.4 mini | 242/300 | 15/30 | 199/300 | 9/30 | [EN](../public/benchmark/openai-en.json) · [ZH](../public/benchmark/openai-zh.json) |
| GPT-5.4 nano | 202/300 | 4/30 | 130/300 | 1/30 | [EN](../public/benchmark/openai-en.json) · [ZH](../public/benchmark/openai-zh.json) |
| Qwen3 4B Instruct 2507 | 222/300 | 1/30 | 179/300 | 3/30 | [EN](../public/benchmark/qwen-en.json) · [ZH](../public/benchmark/qwen-zh.json) |
| Qwen3 1.7B | 207/300 | 2/30 | 183/300 | 1/30 | [EN](../public/benchmark/qwen-17-en.json) · [ZH](../public/benchmark/qwen-17-zh.json) |
| Qwen3 0.6B | 55/300 | 2/30 | 77/300 | 0/30 | [EN](../public/benchmark/qwen-en.json) · [ZH](../public/benchmark/qwen-zh.json) |

## Ranking rules

- Rank languages separately. All models receive the same user prefix and catalog for each of 30 tasks over ten turns. Early and late slices contain 150 turns each. Each chart point covers 30 decisions. There are 281 solvable and 19 unsolvable main turns. Joint pass requires a correct answer on turn ten and its single-edit contrast.
- Only complete, metered runs with verified model IDs and matching fingerprints qualify. Higher rates and lower mean or P95 times win. Ties on unrounded values use competition ranks (1, 1, 3). Ranks reflect point estimates. Qwen3 1.7B passed four more Chinese turns than 4B, with a paired task bootstrap 95% interval of −9.7 to +12.7 percentage points. A consistent lead remains unproven.
- Local calls ran sequentially on an RTX 5060. The repeated 4B control against 1.7B returned identical answers to all 660 original probes across languages. Only the original 4B run counts. The `small` and `large` fields identify roles within a recording. For OpenAI they map to nano and mini respectively.
- The official Chat Completions API used March 17, 2026 snapshots, temperature zero, seed 42, reasoning disabled and a 32-token output cap. Up to four requests were in flight. One Chinese mini response reached the limit with invalid formatting and counted as a failure. API timings include network and service latency. Compare speed within a runtime.
- The 1,320 successful API calls cost an estimated USD 0.179 using [nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) and [mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) standard rates before cache discounts or other billing adjustments. No dollar cost is inferred from local weights.

## Reproduction

```sh
corepack pnpm exec tsx --test tests/suite-leaderboard.test.ts
corepack pnpm suite --score public/benchmark/openai-en.json
```

The [ranking code](../src/lib/suite/leaderboard.ts) regrades raw responses on the server. These checks run offline. To collect the extra local pair, use the Windows launcher with `-CoreSuite -Medium -SuiteLocale en` or `-CoreSuite -Medium -SuiteLocale zh` and add `Qwen3-1.7B-Q8_0.gguf` to the model directory.

[Live API collection](../scripts/run-openai-suite.ts) incurs charges. Use Node.js 24.5 or newer and run `corepack pnpm run suite:openai --locale en --resume`. Enter the key at the hidden prompt or set `OPENAI_API_KEY` for the process. Change `en` to `zh` or omit the language for both. Files default to the ignored `.specagent-lab/openai` directory. Only public task inputs go to the official endpoint. The runner caps each invocation at 1,500 attempts and a conservative estimated USD 3. Transport and rate-limit failures can retry. Timing covers the successful request only. No retries were needed for the published GPT-5.4 calls.
