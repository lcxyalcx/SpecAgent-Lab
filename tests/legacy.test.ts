import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { POST } from "../src/app/api/benchmark/run/route";
import { runLabSimBaselineAgent } from "../src/lib/agents/lab-sim";
import { toolOutcome } from "../src/lib/agents/tool-outcome";
import { getAiProvider, hasAiProviderCredentials } from "../src/lib/ai/provider";
import {
  buildJudgePrompt,
  evaluateBenchmarkHeuristic,
  evaluateBenchmarkRun,
  parseJudgeJson,
  type BenchmarkEvaluationInput,
} from "../src/lib/benchmark/evaluator";
import { runBenchmark, type BenchmarkRunnerResult } from "../src/lib/benchmark/runner";
import { benchmarkCategories } from "../src/lib/benchmark/task-categories";
import { benchmarkTaskLibrary, getBenchmarkTasks } from "../src/lib/benchmark/tasks";
import { summarizeBenchmarkVerification } from "../src/lib/benchmark/verification";
import { buildDashboardPayload, normalizeDbRun } from "../src/lib/dashboard/build-payload";
import { listFileRuns, persistRunRecordToFile } from "../src/lib/persistence/file-store";

const providerConfig = { provider: "lab_sim" } as const;
const first = benchmarkTaskLibrary[0];
const evaluation: BenchmarkEvaluationInput = {
  rubric: {
    successCriteria: ["reserve hotel"],
    failureModes: [],
    scoringNotes: "Check reservations.",
  },
  agentOutput: "Update hotel booking",
  runStatus: "succeeded",
  expectedTurns: ["reserve", "update"],
  turnOutputs: ["Reserve hotel booking", "Update hotel booking"],
  toolCalls: [
    {
      success: false,
      turnNumber: 2,
      toolName: "lookup",
      input: "room",
      output: { ok: false },
      error: "closed",
    },
  ],
};

test("heuristic scores aligned turns equally regardless of verifier or draft metadata", () => {
  const aligned = evaluateBenchmarkHeuristic(evaluation);
  for (const draftAccepted of [true, false]) {
    assert.deepEqual(
      evaluateBenchmarkHeuristic({
        ...evaluation,
        verifier: { confidenceScore: 1, reason: "private", draftAccepted },
      }),
      aligned,
    );
  }
  const shifted = evaluateBenchmarkHeuristic({
    ...evaluation,
    turnOutputs: [...evaluation.turnOutputs!].reverse(),
  });
  assert.ok(shifted.constraintSatisfactionScore < aligned.constraintSatisfactionScore);
  assert.equal(
    evaluateBenchmarkHeuristic({ ...evaluation, turnOutputs: ["Reserve hotel"] }).taskSuccessScore,
    0,
  );
  assert.equal(
    evaluateBenchmarkHeuristic({ ...evaluation, runStatus: "failed" }).taskSuccessScore,
    0,
  );
});

test("judge sees paired messages, evidence and rubric, without private verifier signals", async () => {
  const prompt = buildJudgePrompt({
    ...evaluation,
    verifier: { reason: "private", confidenceScore: 0.99 },
  });
  const record = JSON.parse(prompt);
  assert.equal(record.turns[0].user, "reserve");
  assert.equal(record.turns[1].assistant, evaluation.agentOutput);
  assert.deepEqual(record.tools, evaluation.toolCalls);
  assert.doesNotMatch(prompt, /private|confidenceScore|verifier|draftAccepted/);
  const scores = evaluateBenchmarkHeuristic(evaluation);
  assert.deepEqual(parseJudgeJson(JSON.stringify(scores)), scores);
  for (const bad of [false, null, "0.8", 1.1, -1]) {
    assert.equal(parseJudgeJson(JSON.stringify({ ...scores, toolUseScore: bad })), null);
  }
  const fallback = await evaluateBenchmarkRun(evaluation, { providerConfig, useLlmJudge: true });
  assert.equal(fallback.method, "heuristic");
  assert.equal(fallback.fallbackReason, "local_provider");
});

test("business failures count even when the SDK completed without throwing", () => {
  assert.deepEqual(toolOutcome({ ok: false, error: "invalid" }), {
    success: false,
    error: "invalid",
  });
  assert.equal(toolOutcome({ ok: true, results: [] }).success, true);
});

test("explicit invalid remote configurations cannot silently select Lab Sim", async () => {
  for (const provider of ["openai", "siliconflow"] as const) {
    assert.throws(() => getAiProvider({ provider }), /configuration/);
    assert.equal(hasAiProviderCredentials({ provider }), false);
    await assert.rejects(
      runBenchmark({
        taskIds: [first.id],
        modes: ["baseline"],
        providerConfig: { provider },
        persistRuns: false,
      }),
      /configuration/,
    );
  }
});

test("Lab Sim follows the latest visible budget while preserving the prior trip length", async () => {
  const agent = async (userPrompt: string) =>
    runLabSimBaselineAgent({
      benchmarkTaskId: first.id,
      systemPrompt: "",
      userPrompt,
      enabledTools: ["calculator"],
      conversation: [{ role: "user", content: "An 8-day trip with a budget of 24,000 CNY" }],
      model: "specagent/lab-sim-balanced",
    });
  const a = await agent("Set the budget to 16,000 CNY");
  const b = await agent("Set the budget to 8,000 CNY");
  assert.match(a.outputText, /2000\.0/);
  assert.match(b.outputText, /1000\.0/);
  assert.deepEqual(b.toolCalls[0].input, { expression: "8000/8" });
});

test("both workflows keep the same budget caps, trip lengths and evidence in English and Chinese", async () => {
  for (const locale of ["en", "zh"] as const) {
    const response = await POST(
      new Request("http://localhost/api/benchmark/run", {
        method: "POST",
        body: JSON.stringify({
          // Omitting locale must still run the English cases.
          locale: locale === "zh" ? locale : undefined,
          taskIds: [
            "travel-japan-family-rail",
            "recommend-laptop-hybrid-work",
            "travel-greater-bay-business",
          ],
          modes: ["baseline", "draft_verifier"],
          persistRuns: false,
          providerConfig,
        }),
      }),
    );
    assert.equal(response.status, 200);
    const data: BenchmarkRunnerResult = await response.json();
    assert.equal(data.locale, locale);
    assert.equal(data.results.length, 6);
    for (const row of data.results) {
      assert.equal(row.status, "succeeded");
      assert.equal(row.locale, locale);
      if (row.taskId === "recommend-laptop-hybrid-work") {
        assert.match(row.outputText, locale === "zh" ? /预算上限为 10000/ : /Budget limit: 10000/);
      } else if (row.taskId === "travel-greater-bay-business") {
        // "The first two days" are one part of the four-day trip.
        assert.match(row.outputText, locale === "zh" ? /行程共 4 天/ : /Allow 4 days/);
      } else {
        const calculator = row.toolCalls.find((call) => call.toolName === "calculator");
        assert.equal(calculator?.turnNumber, 4);
        assert.deepEqual(calculator?.input, { expression: "25000/8" });
        assert.match(row.outputText, /3125\.0/);
        assert.match(
          row.outputText,
          locale === "zh" ? /灵活安排行程/ : /Adaptive itinerary playbook/,
        );
      }
      const searches = row.toolCalls.filter((call) => call.toolName === "mockSearch");
      assert.ok(searches.length > 0);
      for (const call of searches) {
        const { results } = call.output as { results: Array<{ title: string; snippet: string }> };
        assert.ok(results.length > 0);
        for (const doc of results) {
          assert.equal(/\p{Script=Han}/u.test(doc.title), locale === "zh");
          assert.equal(/\p{Script=Han}/u.test(doc.snippet), locale === "zh");
        }
      }
    }
  }
});

test("API accepts a full category, caps batches at 12 and rejects duplicates", async () => {
  const request = (taskIds: string[], modes = ["baseline"]) =>
    POST(
      new Request("http://localhost/api/benchmark/run", {
        method: "POST",
        body: JSON.stringify({ taskIds, modes, persistRuns: false, providerConfig }),
      }),
    );
  assert.equal(
    (await request(benchmarkTaskLibrary.slice(0, 13).map((task) => task.id))).status,
    400,
  );
  assert.equal((await request([first.id, first.id])).status, 400);
  assert.equal((await request([first.id], ["baseline", "baseline"])).status, 400);
  const ids = benchmarkCategories
    .find((group) => group.id === "data-analysis")!
    .tasks.map((task) => task.id);
  assert.equal(ids.length, 12);
  const response = await request(ids, ["baseline", "draft_verifier"]);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.results.length, 24);
  assert.deepEqual(
    new Set(data.results.map((row: { taskId: string }) => row.taskId)),
    new Set(ids),
  );
  assert.equal(data.provider, "lab_sim");
  assert.equal(data.storage.target, "none");
});

test("all 60 workflows have at least ten distinct prompts in each language", () => {
  const chinese = getBenchmarkTasks("zh");
  assert.deepEqual(chinese.map((task) => task.id), benchmarkTaskLibrary.map((task) => task.id));
  for (const [i, task] of benchmarkTaskLibrary.entries()) {
    const zh = chinese[i];
    assert.equal(task.followUpTurns.length, zh.followUpTurns.length, task.id);
    for (const variant of [task, zh]) {
      const prompts = [variant.initialPrompt, ...variant.followUpTurns];
      assert.ok(prompts.length >= 10, task.id);
      assert.equal(new Set(prompts).size, prompts.length, task.id);
      for (const prompt of prompts) {
        assert.ok(prompt.trim(), task.id);
        assert.equal(/\p{Script=Han}/u.test(prompt), variant === zh, task.id);
      }
    }
  }
});

test("all 60 tasks complete in matched pairs with no future leakage or speed PASS", async () => {
  const taskIds = benchmarkTaskLibrary.map((task) => task.id);
  assert.equal(taskIds.length, 60);
  assert.equal(new Set(taskIds).size, 60);
  assert.deepEqual(
    benchmarkCategories.map((c) => c.tasks.length),
    [12, 12, 12, 12, 12],
  );
  assert.doesNotMatch(JSON.stringify(benchmarkTaskLibrary), /\p{Script=Han}/u);
  const result = await runBenchmark({
    taskIds,
    modes: ["baseline", "draft_verifier"],
    providerConfig,
    persistRuns: false,
  });
  assert.equal(result.results.length, 120);
  assert.equal(result.storage.target, "none");
  for (const row of result.results) {
    assert.doesNotMatch(JSON.stringify(row), /\p{Script=Han}/u, row.taskId);
    const task = benchmarkTaskLibrary.find((task) => task.id === row.taskId)!;
    assert.equal(row.status, "succeeded");
    assert.equal(row.persisted, false);
    assert.equal(row.toolCalls.length, row.toolCallCount);
    assert.ok(row.toolCalls.every((call) => call.turnNumber && call.turnNumber <= row.turnCount));
    assert.equal(row.turnCount, 1 + task.followUpTurns.length);
    assert.deepEqual(
      row.turnTraces.map((turn) => turn.userPrompt),
      [task.initialPrompt, ...task.followUpTurns],
    );
    for (const [i, turn] of row.turnTraces.entries()) {
      assert.ok(!turn.assistantResponse.includes(task.expectedOutcome.replace(/\.$/, "")));
      assert.ok(
        task.followUpTurns.slice(i).every((future) => !turn.assistantResponse.includes(future)),
      );
      if (i) assert.notEqual(turn.assistantResponse, row.turnTraces[i - 1].assistantResponse);
    }
    if (row.mode === "draft_verifier") {
      const meanConfidence =
        row.turnTraces.reduce((sum, turn) => sum + turn.confidenceScore!, 0) / row.turnCount;
      assert.ok(Math.abs(row.metrics.averageConfidenceScore! - meanConfidence) <= 0.00051);
      assert.equal(
        row.metrics.verifierEscalationRate,
        row.turnTraces.filter((turn) => turn.verifierEscalated).length / row.turnCount,
      );
    }
  }
  assert.equal(summarizeBenchmarkVerification(result).status, "PARTIAL");
  assert.equal(summarizeBenchmarkVerification({ ...result, provider: "openai" }).status, "FAIL");
  assert.equal(
    summarizeBenchmarkVerification({ ...result, results: result.results.slice(1) }).status,
    "FAIL",
  );
});

test("the Chinese workflow replays all ten turns in order in both modes", async () => {
  const tasks = getBenchmarkTasks("zh");
  const result = await runBenchmark({
    locale: "zh",
    taskIds: tasks.map((t) => t.id),
    modes: ["baseline", "draft_verifier"],
    providerConfig,
    persistRuns: false,
  });
  assert.equal(result.results.length, tasks.length * 2);
  assert.equal(summarizeBenchmarkVerification(result).status, "PARTIAL");
  for (const row of result.results) {
    const task = tasks.find((t) => t.id === row.taskId)!;
    const prompts = [task.initialPrompt, ...task.followUpTurns];
    assert.deepEqual(row.turnTraces.map((t) => t.userPrompt), prompts);
    for (const [index, turn] of row.turnTraces.entries()) {
      assert.equal(turn.turnNumber, index + 1);
      assert.ok(prompts.slice(index + 1).every((future) => !turn.assistantResponse.includes(future)));
    }
  }
});

test("dashboard selects a single batch and provider, weighting errors by calls", () => {
  function row(
    id: string,
    benchmarkId: string,
    provider: string,
    mode: "BASELINE" | "DRAFT_VERIFIER",
  ) {
    return normalizeDbRun({
      id,
      name: id,
      createdAt: new Date(Number(id)),
      startedAt: null,
      finishedAt: null,
      agentConfig: { mode },
      benchmarkTask: null,
      summary: { benchmarkId, provider },
      metrics: {
        latencyMs: 10,
        taskSuccessScore: 0.6,
        toolCallCount: Number(id),
        toolErrorCount: 1,
      },
    })!;
  }
  const data = buildDashboardPayload(
    [
      row("1", "past", "lab_sim", "BASELINE"),
      row("2", "current", "openai", "BASELINE"),
      row("3", "current", "lab_sim", "BASELINE"),
      row("4", "current", "lab_sim", "DRAFT_VERIFIER"),
    ],
    "file",
  );
  assert.equal(data.overview.totalRuns, 2);
  assert.equal(data.overview.toolErrorRate, 2 / 7);
  assert.match(data.batchLabel, /lab_sim/);
  assert.match(data.productInsight, /Lab Sim/);
});

test("isolated file store preserves concurrent process writes and refuses corrupt JSON", async () => {
  const root = process.cwd();
  const temp = await mkdtemp(path.join(tmpdir(), "specagent-legacy-"));
  const vercel = process.env.VERCEL;
  const runDirectory = process.env.SPECAGENT_RUN_DIR;
  try {
    process.env.VERCEL = "0";
    process.env.SPECAGENT_RUN_DIR = path.join(temp, ".specagent-lab");
    process.chdir(temp);
    await runBenchmark({
      taskIds: [first.id],
      modes: ["baseline"],
      providerConfig,
      persistRuns: false,
    });
    assert.deepEqual(await readdir(temp), []);
    const record = {
      id: "sample",
      name: "test",
      status: "SUCCEEDED" as const,
      input: {},
      output: {},
      summary: {},
      metrics: {},
      toolCalls: [],
      agentConfig: {
        name: "test",
        mode: "BASELINE" as const,
        model: "test",
        systemPrompt: "",
        enabledTools: [],
      },
    };
    const child = `
      const {persistRunRecordToFile} = require("./src/lib/persistence/file-store.ts");
      process.chdir(process.argv[1]);
      Promise.all(Array.from({ length: 6 }, (_, i) =>
        persistRunRecordToFile({ ...${JSON.stringify(record)}, id: process.argv[2] + "-" + i })))
        .catch(() => { process.exitCode = 1; });
    `;
    await Promise.all(
      ["a", "b", "c"].map((name) =>
        promisify(execFile)(process.execPath, ["--require", "tsx/cjs", "-e", child, temp, name], {
          cwd: root,
          windowsHide: true,
        }),
      ),
    );
    assert.equal((await listFileRuns()).length, 18);
    const result = await runBenchmark({
      taskIds: [first.id],
      modes: ["baseline"],
      persistRuns: true,
      databaseAvailable: false,
      providerConfig: {
        provider: "lab_sim",
        apiKey: "test-marker",
        baseURL: "https://example.invalid/test-marker",
      },
    });
    assert.equal(result.storage.target, "file");
    const saved = (await listFileRuns()).find((row) => row.id === result.results[0].runId)!;
    assert.ok(saved);
    assert.doesNotMatch(JSON.stringify(saved), /test-marker/);
    assert.equal((saved.summary as { provider: string }).provider, "lab_sim");
    const store = path.join(temp, ".specagent-lab", "runs.v1.json");
    await writeFile(store, "broken");
    await assert.rejects(persistRunRecordToFile(record));
    assert.equal(await readFile(store, "utf8"), "broken");
  } finally {
    process.chdir(root);
    if (vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = vercel;
    if (runDirectory === undefined) delete process.env.SPECAGENT_RUN_DIR;
    else process.env.SPECAGENT_RUN_DIR = runDirectory;
    await rm(temp, { recursive: true, force: true });
  }
});
