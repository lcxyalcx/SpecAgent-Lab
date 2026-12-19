import assert from "node:assert/strict";
import test from "node:test";

import type { ModelCallTrace } from "../src/lib/agents/conversation";
import {
  estimateDraftBreakEven,
  summarizeLiveCalls,
  type LivePrices,
} from "../src/lib/benchmark/live-cost";

const prices: LivePrices = {
  main: { input: 2, output: 8, cachedInput: 0.5 },
  small: { input: 1, output: 2 },
  judge: { input: 1, output: 4 },
};
function call(role: ModelCallTrace["role"], overrides: Partial<ModelCallTrace> = {}): ModelCallTrace {
  const model = role === "judge" ? "judge" : role === "draft" || role === "small_direct" ? "small" : "main";
  return {
    role, requestedModel: model, responseModel: model,
    inputTokens: 100, outputTokens: 10, cachedInputTokens: 20,
    latencyMs: 42, success: true, usageMissing: false, stepCount: 1,
    ...overrides,
  };
}

test("actual token totals include failed attempts, with judge overhead accounted separately", () => {
  const result = summarizeLiveCalls([
    call("baseline"),
    call("draft", { success: false }),
    call("draft"),
    call("verifier"),
    call("rewrite"),
    call("judge"),
  ], prices);
  assert.deepEqual(result.active, {
    calls: 5,
    completedSteps: 5,
    inputTokens: 500,
    outputTokens: 50,
    cachedInputTokens: 100,
    costUsd: 0.00099,
    unpricedCalls: 0,
  });
  assert.equal(result.byRole.baseline.costUsd, 0.00025);
  assert.equal(result.byRole.draft.costUsd, 0.00024);
  assert.equal(result.byRole.verifier.costUsd, 0.00025);
  assert.equal(result.byRole.rewrite.costUsd, 0.00025);
  assert.deepEqual(result.byRole.judge, result.judge);
  assert.equal(result.judge.costUsd, 0.00014);
  assert.equal(result.total.costUsd, 0.00113);
});

test("missing prices, zero rates, and absent traces are distinct", () => {
  const observed = [call("draft"), call("judge")];
  assert.equal(summarizeLiveCalls([]).active.costUsd, null);
  assert.equal(summarizeLiveCalls(observed).active.costUsd, null);
  const free = summarizeLiveCalls(observed, { small: { input: 0, output: 0 } });
  assert.equal(free.active.costUsd, 0);
  assert.equal(free.active.unpricedCalls, 0);
  assert.equal(free.total.costUsd, null);
  assert.equal(free.total.unpricedCalls, 1);
  assert.equal(free.judge.costUsd, null);
  assert.equal(summarizeLiveCalls([call("draft", {
    inputTokens: 0, outputTokens: 0, cachedInputTokens: 0,
  })], prices).active.costUsd, 0);
});

test("one unpriced active call prevents a misleading subtotal", () => {
  for (const overrides of [
    { responseModel: null }, { responseModel: "small" }, { usageMissing: true },
    { inputTokens: null }, { outputTokens: null }, { inputTokens: -1 },
    { inputTokens: NaN }, { cachedInputTokens: 101 }, { cachedInputTokens: null },
  ]) {
    const result = summarizeLiveCalls([call("draft"), call("verifier", overrides)], prices);
    assert.equal(result.active.unpricedCalls, 1);
    assert.equal(result.active.costUsd, null);
    assert.equal(result.byRole.draft.costUsd, 0.00012);
    assert.equal(result.byRole.verifier.costUsd, null);
  }
  for (const input of [NaN, Infinity, -1]) {
    assert.equal(summarizeLiveCalls([call("draft")], { small: { input, output: 0 } }).active.costUsd, null);
  }
});

test("unknown cache counts are acceptable only when cache and regular input have one price", () => {
  const calls = [call("baseline", { cachedInputTokens: null })];
  for (const cachedInput of [undefined, 2]) {
    const { active } = summarizeLiveCalls(calls, { main: { input: 2, output: 8, cachedInput } });
    assert.equal(active.costUsd, 0.00028);
    assert.equal(active.cachedInputTokens, null);
  }
  const discounted = { main: { input: 2, output: 8, cachedInput: 0 } };
  assert.equal(summarizeLiveCalls(calls, discounted).active.costUsd, null);
  assert.equal(summarizeLiveCalls([call("baseline")], discounted).active.costUsd, 0.00024);
});

test("thresholds count rewrites and all drafts while excluding judges and cache discounts", () => {
  const judge = call("judge", { usageMissing: true });
  // At 4x output pricing, baseline = 200, review + rewrite = 100, drafts = 200.
  const baseline = [call("baseline", { inputTokens: 160 }), judge];
  const active = [
    call("draft", { inputTokens: 60 }),
    call("draft", { inputTokens: 60, success: false }),
    call("verifier", { inputTokens: 10, cachedInputTokens: 0 }),
    call("rewrite", { inputTokens: 10, cachedInputTokens: 0 }),
    judge,
  ];
  assert.deepEqual(estimateDraftBreakEven(baseline, active, 4), {
    outputMultiplier: 4, breakEvenRatio: 0.5, save35Ratio: 0.15, reason: null,
  });
  assert.equal(estimateDraftBreakEven(baseline, active, 2).breakEvenRatio, 0.75);
  assert.equal(estimateDraftBreakEven(baseline, [call("draft")], 4).breakEvenRatio, 200 / 140);
});

test("zero budget permits a free draft, while a negative budget rules it out", () => {
  const baseline = [call("baseline")];
  const active = [call("draft"), call("verifier")];
  assert.deepEqual(estimateDraftBreakEven(baseline, active, 4), {
    outputMultiplier: 4, breakEvenRatio: 0, save35Ratio: null, reason: "review_exceeds_savings_target",
  });
  assert.deepEqual(estimateDraftBreakEven(baseline, [...active, call("rewrite")], 4), {
    outputMultiplier: 4, breakEvenRatio: null, save35Ratio: null, reason: "review_exceeds_baseline",
  });
});

test("direct routing prices both sizes and computes thresholds without a draft or verifier", () => {
  const baseline = [call("baseline"), call("baseline")];
  const direct = [call("large_direct"), call("small_direct")];
  const result = summarizeLiveCalls(direct, prices);
  assert.equal(result.byRole.small_direct.costUsd, 0.00012);
  assert.equal(result.byRole.large_direct.costUsd, 0.00025);
  assert.equal(result.active.costUsd, 0.00037);
  assert.equal(summarizeLiveCalls(direct, { main: prices.main }).active.costUsd, null);
  assert.deepEqual(estimateDraftBreakEven(baseline, direct, 4), {
    outputMultiplier: 4, breakEvenRatio: 1, save35Ratio: 0.3, reason: null,
  });
  assert.equal(estimateDraftBreakEven(baseline, [call("small_direct")], 4).save35Ratio, 1.3);
  assert.equal(estimateDraftBreakEven(baseline, [call("large_direct")], 4).reason, "no_small_model_calls");
});

test("mixed routing combines drafts with small answers and counts every large-model attempt", () => {
  const baseline = Array.from({ length: 5 }, () => call("baseline"));
  const active = [call("draft"), call("verifier"), call("rewrite"),
    call("small_direct", { success: false }), call("large_direct")];
  const sensitivity = estimateDraftBreakEven(baseline, active, 4);
  assert.equal(sensitivity.breakEvenRatio, 1);
  assert.equal(sensitivity.save35Ratio, 0.125);
  for (const role of ["small_direct", "large_direct", "large_fallback"] as const) {
    const wrong = call(role, { requestedModel: "unknown", responseModel: "unknown" });
    assert.equal(estimateDraftBreakEven(baseline, [...active, wrong], 4).reason, "inconsistent_model_roles");
  }
});

test("rescuing rejected candidates bills each generation once including multi-step tool responses", () => {
  const baseline = [call("baseline"), call("baseline")];
  const routed = [call("small_direct"), call("draft"), call("verifier")];
  const rescues = [call("large_fallback", { stepCount: 2 }), call("large_fallback")];
  const calls = [...routed, ...rescues];
  const usage = summarizeLiveCalls(calls, prices);
  assert.equal(usage.active.calls, 5);
  assert.equal(usage.active.completedSteps, 6);
  assert.equal(usage.byRole.large_fallback.completedSteps, 3);
  assert.equal(usage.byRole.large_fallback.costUsd, 0.0005);
  assert.equal(usage.active.costUsd, 0.00099);
  assert.equal(estimateDraftBreakEven(baseline, routed, 4).breakEvenRatio, 0.5);
  assert.equal(estimateDraftBreakEven(baseline, calls, 4).reason, "review_exceeds_baseline");
  const incomplete = [...routed, call("large_fallback", { usageMissing: true })];
  assert.equal(summarizeLiveCalls(incomplete, prices).active.costUsd, null);
  assert.equal(estimateDraftBreakEven(baseline, incomplete, 4).reason, "incomplete_usage");
});

test("break-even needs confirmed, comparable model roles and complete active usage", () => {
  const baseline = [call("baseline")];
  const draft = call("draft");
  for (const active of [
    [], [call("verifier")], [draft, call("baseline")],
    [call("draft", { requestedModel: "main", responseModel: "main" })],
    [draft, call("verifier", { requestedModel: "other", responseModel: "other" })],
    [draft, call("rewrite", { responseModel: null })],
    [draft, call("verifier", { usageMissing: true })],
    [call("draft", { outputTokens: null })],
    [call("draft", { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 })],
  ]) {
    const result = estimateDraftBreakEven(baseline, active, 2);
    assert.equal(result.breakEvenRatio, null);
    assert.equal(result.save35Ratio, null);
    assert.ok(result.reason);
  }
  for (const multiple of [-1, NaN, Infinity]) {
    assert.equal(estimateDraftBreakEven(baseline, [draft], multiple).reason, "invalid_output_multiplier");
  }
});
