import assert from "node:assert/strict";
import test from "node:test";

import { POST } from "../src/app/api/benchmark/run/route";
import { buildTraceReport, planWorkload, routeBreakdown, type BatchResponse } from "../src/components/benchmark/batch-plan";
import { getBenchmarkTasks } from "../src/lib/benchmark/tasks";

const id = "travel-pet-friendly-weekend";
const modes = ["baseline", "draft_verifier"] as const;
const profile = { baseline: "large", draft: "small", verifier: "large", judge: "auditor" };
const provider = { provider: "siliconflow", baseURL: "https://fixture.invalid/v1", apiKey: "fixture-only" };

function request(overrides: Record<string, unknown> = {}) {
  return POST(new Request("http://localhost/api/benchmark/run", {
    method: "POST",
    body: JSON.stringify({
      locale: "zh", routingPolicy: "difficulty", taskIds: [id], modes, persistRuns: false,
      modelProfile: profile, providerConfig: provider, useLlmJudge: true, ...overrides,
    }),
  }));
}

test("a routed batch rejects invalid pairs, simulation and conflicts before any model call", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => Response.error());
  for (const overrides of [
    { modes: ["baseline"] }, { modes: ["draft_verifier"] }, { routingPolicy: "unknown" },
    { qualityGate: true, routingPolicy: undefined }, { qualityGate: "true" },
    { capabilityRouting: true }, { capabilityRouting: "true", qualityGate: true },
    { capabilityRouting: true, qualityGate: true, routingPolicy: undefined },
    { qualityGate: true, modes: ["draft_verifier"] }, { qualityGate: true, providerConfig: { provider: "lab_sim" } },
    { providerConfig: { provider: "lab_sim" } },
    { modelProfile: { ...profile, verifier: "other" } },
    { modelProfile: { ...profile, draft: "large" } },
    { modelProfile: { ...profile, judge: "small" } },
    { taskIds: ["missing-task"] },
  ]) {
    assert.equal((await request(overrides)).status, 400, JSON.stringify(overrides));
  }
  assert.equal(network.mock.callCount(), 0);
});

test("the routing preview counts actual review paths and two control judgments", () => {
  const tasks = [{ initialPrompt: "I like green.", followUpTurns: ["What if it rains?", "My budget is $10."] }];
  assert.deepEqual(planWorkload(tasks, [...modes], "local", true, "difficulty"), {
    runs: 2, turns: 6, judgments: 4, useJudge: true, baseCalls: 11,
    routes: { small: 1, review: 1, large: 1 },
  });
  assert.equal(planWorkload(tasks, [...modes], "local", false, "difficulty").baseCalls, 7);
  assert.equal(planWorkload([], [...modes], "local", true, "difficulty").baseCalls, 0);
  assert.equal(routeBreakdown([{ routing: { route: "large", reason: "test" }, status: "failed" }]).largeRate, null);
  assert.deepEqual(planWorkload(tasks, [...modes], "local", true, "difficulty", "en", true), {
    runs: 2, turns: 6, judgments: 4, useJudge: true, baseCalls: 10, maxRetries: 3,
  });
});

test("the API runs routed controls on the selected provider and keeps the policy in the export", async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://fixture.invalid/v1/chat/completions");
    const { model, response_format: format } = JSON.parse(String(init.body));
    calls.push(model);
    let content = "A direct answer.";
    if (model === profile.judge) {
      // An uncalibrated judge that gives both controls the same grade.
      content = JSON.stringify({
        taskSuccessScore: 1, reasoningQualityScore: 1, constraintSatisfactionScore: 1,
        toolUseScore: 1, explanation: "The judge approved the answer.",
      });
    } else if (format) {
      content = JSON.stringify(model === profile.draft
        ? { draftAnswer: "Draft.", draftPlan: ["Plan"], expectedToolCalls: [], confidenceScore: 0.92 }
        : { decision: "accept", reason: "Complete.", confidenceScore: 0.9 });
    }
    return Response.json({
      id: "fixture", object: "chat.completion", created: 1, model,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
    });
  });
  const plan = planWorkload(getBenchmarkTasks("zh").filter(task => task.id === id),
    [...modes], "siliconflow", true, "difficulty", "zh");
  const res = await request();
  assert.equal(res.status, 200);
  const result: BatchResponse = await res.json();
  assert.equal(result.controls?.passed, false);
  assert.deepEqual(calls.slice(0, 2), ["auditor", "auditor"]);
  assert.equal(calls.length, plan.baseCalls);
  assert.ok(result.results.every(row => row.status === "succeeded" && row.metrics.judgeControlsPassed === false));
  const turns = result.results.find(row => row.mode === "draft_verifier")!.turnTraces;
  const routes = routeBreakdown(turns);
  assert.deepEqual(routes, { ...plan.routes, largeRate: (routes.large + routes.review) / turns.length });
  const report = buildTraceReport(result);
  assert.equal(report.routingPolicy, "difficulty");
  assert.ok(report.routerVersion);
  assert.equal(report.controls?.passed, false);
  assert.equal(report.verification?.status, "PARTIAL");
  assert.doesNotMatch(JSON.stringify(report), /fixture-only/);

  const gated: BatchResponse = await (await request({ qualityGate: true })).json();
  assert.equal(gated.qualityGate, true);
  const experiment = gated.results.find(row => row.mode === "draft_verifier")!;
  const rescues = experiment.turnTraces.filter(turn => turn.qualityCheck?.escalated);
  assert.ok(rescues.some(turn => turn.routing?.route === "small"));
  assert.equal(calls.length, plan.baseCalls * 2 + rescues.length);
  const largeTurns = experiment.turnTraces.filter(turn =>
    turn.routing?.route !== "small" || turn.qualityCheck?.escalated);
  assert.equal(routeBreakdown(experiment.turnTraces).largeRate, largeTurns.length / experiment.turnTraces.length);
  const trace = buildTraceReport(gated);
  assert.equal(trace.qualityGate, true);
  assert.equal(trace.results.flatMap(row => row.turnTraces).filter(turn => turn.qualityCheck?.escalated).length, rescues.length);
  assert.doesNotMatch(JSON.stringify(trace), /fixture-only/);

  const response = await request({ qualityGate: true, capabilityRouting: true });
  assert.equal(response.status, 200);
  const capability: BatchResponse = await response.json();
  const next = buildTraceReport(capability);
  assert.equal(next.capabilityRouting, true);
  assert.equal(next.qualityGate, true);
  const checked = next.results.find(r => r.mode === "draft_verifier")!.turnTraces;
  assert.ok(checked.every(turn => turn.routing?.route !== "review" && Array.isArray(turn.qualityCheck?.finalReasons)));
  assert.ok(checked.some(turn => turn.routing?.route === "large" && turn.qualityCheck?.escalated));
  assert.ok(next.results.find(r => r.mode === "baseline")!.turnTraces.every(turn => !turn.qualityCheck));
  assert.equal(routeBreakdown(checked).largeRate, checked.filter(turn =>
    turn.routing?.route === "large" || turn.qualityCheck?.escalated).length / checked.length);
  assert.doesNotMatch(JSON.stringify(next), /fixture-only/);
});
