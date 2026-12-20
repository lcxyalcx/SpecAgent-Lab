import assert from "node:assert/strict";
import test from "node:test";
import answers from "../docs/zh/quality-routing-answers.json";
import measurements from "../docs/zh/quality-routing-measurements.json";
import { routingExample } from "../src/lib/runs/routing-example";
import { weightedUnits } from "../src/lib/runs/weighted-units";

const id = "travel-pet-friendly-weekend";
const record = answers[id];

test("the public routing replay uses the archived Chinese exchange in either interface language", () => {
  const zh = routingExample("zh");
  const en = routingExample("en");
  assert.equal(zh.id, "routing-example");
  assert.equal(en.benchmarkMeta.locale, "zh");
  assert.equal(en.benchmarkMeta.taskId, id);
  assert.equal(en.benchmarkMeta.provider, "local");
  assert.equal(en.rerunHref, "/benchmark?task=" + id);
  assert.equal(en.dashboardHref, "/dashboard");
  assert.notEqual(en.modeLabel, zh.modeLabel);
  assert.equal(en.turnCount, 10);
  assert.deepEqual(en.turnTraces, zh.turnTraces);
  assert.deepEqual(
    zh.turnTraces.map((t) => t.userPrompt),
    record.user,
  );
  assert.deepEqual(
    zh.turnTraces.map((t) => t.assistantResponse),
    record.quality.answers,
  );
  assert.deepEqual(
    zh.turnTraces.map((t) => t.routing),
    record.route,
  );
  assert.equal(zh.judgeControlsFailed, true);
  assert.equal(zh.taskSuccessScore, null);
  assert.equal(zh.toolCalls.length, 1);
  assert.equal(zh.toolCalls[0].turnNumber, 1);
  assert.equal(zh.toolCalls[0].toolName, "mockSearch");
  assert.equal(zh.toolCalls[0].latencyMs, 26);
  assert.equal(zh.toolCalls[0].status, "SUCCEEDED");
});

test("a successful review can still trigger a fallback without fabricated gate times", () => {
  const run = routingExample("zh");
  assert.deepEqual(
    run.turnTraces.flatMap((t) => (t.archivedCheck ? [t.turnNumber] : [])),
    [3, 7, 8],
  );
  assert.equal(run.routingSummary?.counts.rescue, 1);
  assert.equal(run.routingSummary?.counts.review, 1);
  assert.equal(run.routingSummary?.largeTurns, 9);
  const turn = run.turnTraces[7];
  assert.equal(turn.verifierDecision, "accept");
  assert.equal(turn.qualityCheck, undefined);
  assert.deepEqual(turn.archivedCheck?.reasons, ["repeated_answer"]);
  assert.equal(turn.archivedCheck?.escalated, true);
  assert.equal(turn.archivedCheck?.candidate, run.turnTraces[6].assistantResponse);
  assert.notEqual(turn.archivedCheck?.candidate, turn.assistantResponse);
  assert.deepEqual(
    turn.modelCalls?.map((call) => [call.role, call.latencyMs]),
    [
      ["draft", 400],
      ["verifier", 481],
      ["large_fallback", 848],
    ],
  );
  assert.equal(turn.latencyMs, 1729);
});

test("timings and relative units include the retry exactly once and never populate USD", () => {
  const run = routingExample("en");
  const data = measurements.series.find((s) => s.id === id)!.quality;
  assert.equal(run.latencyMs, 7841);
  assert.deepEqual(
    run.turnTraces.map((t) => t.latencyMs),
    data.turns.map((t) => t.ms),
  );
  assert.equal(run.costUsd, null);
  assert.ok(run.turnTraces.every((t) => t.estimatedCostUsd === null));
  const calls = run.turnTraces.flatMap((t) => t.modelCalls ?? []);
  assert.equal(calls.length, 13);
  assert.equal(
    calls.reduce((sum, call) => sum + call.inputTokens!, 0),
    10456,
  );
  assert.equal(
    calls.reduce((sum, call) => sum + call.outputTokens!, 0),
    814,
  );
  assert.equal(
    calls.reduce((sum, call) => sum + weightedUnits(call)!, 0),
    11196.8,
  );
  assert.deepEqual(run.turnTraces[7].modelCalls?.map(weightedUnits), [208, 1071, 1285]);
  assert.equal(weightedUnits({ ...calls[0], role: "judge" }), null);
  assert.equal(weightedUnits({ ...calls[0], usageMissing: true }), null);
  assert.equal(weightedUnits({ ...calls[0], outputTokens: null }), null);
  assert.equal(weightedUnits({ ...calls[0], inputTokens: 0, outputTokens: 0 }), 0);
});
