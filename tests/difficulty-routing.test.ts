import assert from "node:assert/strict";
import test from "node:test";
import { routeByDifficulty } from "../src/lib/agents/difficulty-router";
import { runBenchmark } from "../src/lib/benchmark/runner";
import { getBenchmarkTasks } from "../src/lib/benchmark/tasks";
import { summarizeLiveBenchmark } from "../src/lib/benchmark/live-report";

test("route decisions use only the current request and earlier user context", () => {
  assert.equal(routeByDifficulty("我更喜欢蓝色。", [], "zh").route, "small");
  assert.equal(routeByDifficulty("那就这样。", ["这笔退款还未确认"], "zh").route, "large");
  assert.equal(routeByDifficulty("如果下雨怎么办？", [], "zh").route, "review");
  assert.equal(routeByDifficulty("最晚几点到？", [], "zh").route, "large");
  assert.equal(routeByDifficulty("I like the blue one.", [], "en").route, "small");
  assert.equal(routeByDifficulty("Which should we use?", [], "en").route, "review");
  assert.equal(routeByDifficulty("What about this?", ["Dispute an invoice"], "en").route, "large");
  assert.equal(routeByDifficulty("Calculate the remaining budget", [], "en").route, "large");
});

const config = {
  taskIds: ["travel-pet-friendly-weekend"],
  routingPolicy: "difficulty" as const, locale: "zh" as const,
  providerConfig: { provider: "siliconflow" as const, apiKey: "fixture", baseURL: "https://fixture.invalid/v1" },
  modelProfile: { baseline: "big", verifier: "big", draft: "tiny", judge: "judge" },
};

test("difficulty comparisons reject simulation, unpaired plans and overlapping models", async () => {
  await assert.rejects(runBenchmark({ ...config, modes: ["baseline", "draft_verifier"], providerConfig: { provider: "lab_sim" } }));
  await assert.rejects(runBenchmark({ ...config, modes: ["baseline"] }));
  await assert.rejects(runBenchmark({ ...config, modes: ["baseline", "draft_verifier"], modelProfile: { ...config.modelProfile, draft: "big" } }));
});

test("a mixed route preserves trace identity, runs mandatory review and meters every turn", async t => {
  const task = getBenchmarkTasks("zh").find(t => t.id === config.taskIds[0])!;
  const requests: { model: string; system: string; prompt: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://fixture.invalid/v1/chat/completions");
    const req = JSON.parse(String(init.body));
    const system = req.messages[0].content;
    requests.push({ model: req.model, system, prompt: req.messages.at(-1).content });
    const content = !req.response_format ? "明白。" :
      req.model === "tiny"
        ? JSON.stringify({ draftAnswer: "建议".repeat(80), draftPlan: ["plan"], confidenceScore: 1, expectedToolCalls: [] })
        : JSON.stringify({ decision: "accept", reason: "checked", confidenceScore: 1 });
    return Response.json({
      id: "sample", model: req.model, object: "chat.completion", created: 1,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
    });
  });
  const batch = await runBenchmark({ ...config, modes: ["baseline", "draft_verifier"] });
  const [a, b] = batch.results;
  assert.equal(a.status, "succeeded");
  assert.equal(b.status, "succeeded");
  assert.equal(batch.routingPolicy, "difficulty");
  assert.equal(a.turnCount, 10);
  assert.ok(a.turnTraces.every(t => !t.routing && t.modelCalls?.[0]?.role === "baseline"));
  assert.ok(requests.every(r => !r.system.includes(task.difficulty) && !r.prompt.includes(task.expectedOutcome)));
  assert.equal(requests[0].system, requests[10].system);
  assert.equal(requests[0].prompt, requests[10].prompt);
  const routes = new Set(b.turnTraces.map(t => t.routing?.route));
  assert.deepEqual(routes, new Set(["small", "large", "review"]));
  for (const turn of b.turnTraces) {
    const review = turn.routing?.route === "review";
    assert.deepEqual(turn.modelCalls?.map(c => c.role), review ? ["draft", "verifier"] : [turn.routing?.route + "_direct"]);
    assert.equal(turn.draftAccepted, review ? true : null);
    assert.equal(turn.verifierEscalated, turn.routing?.route !== "small");
    assert.equal(turn.estimatedCostUsd, null);
  }
  const summary = summarizeLiveBenchmark(batch);
  assert.equal(summary.draftVerifier.metered, true);
  assert.equal(summary.routing?.byDifficulty.easy.turns, 10);
  assert.equal(summary.routing?.byRoute.small.turns, summary.draftVerifier.smallDirectTurns);
  assert.equal(summary.routing?.flags.filter(f => f.mode === "baseline").length, 9);
  assert.equal(summary.draftVerifier.largeTurns + summary.draftVerifier.smallDirectTurns, 10);
  assert.equal(b.metrics.verifierEscalationRate, summary.draftVerifier.largeTurns / 10);
  assert.equal(b.metrics.draftAcceptanceRate, null);
  assert.equal(summary.qualityDelta, null);
});
