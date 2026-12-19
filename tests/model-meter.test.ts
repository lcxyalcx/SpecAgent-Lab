import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { runBaselineAgent } from "../src/lib/agents/baseline-agent";
import { runDraftVerifierAgent } from "../src/lib/agents/draft-verifier-agent";

const input = {
  providerConfig: {
    provider: "siliconflow" as const,
    baseURL: "https://fixture.invalid/v1",
    apiKey: "fixture-key",
  },
  model: "large",
  draftModel: "small",
  verifierModel: "large",
  systemPrompt: "Respond briefly.",
  userPrompt: "Calculate 2+3.",
  enabledTools: ["calculator" as const],
};

function response(content: string | null, prompt = 10, completion = 4, cached = 2) {
  return {
    id: "test",
    object: "chat.completion",
    created: 1,
    model: "snapshot",
    choices: [{
      index: 0,
      finish_reason: content == null ? "tool_calls" : "stop",
      message: {
        role: "assistant",
        content,
        tool_calls: content == null ? [{
          id: "call_1",
          type: "function",
          function: { name: "calculator", arguments: '{"expression":"2+3"}' },
        }] : undefined,
      },
    }],
    usage: {
      prompt_tokens: prompt,
      completion_tokens: completion,
      total_tokens: prompt + completion,
      prompt_tokens_details: { cached_tokens: cached },
    },
  };
}

function mockChat(t: TestContext, ...responses: unknown[]) {
  const requests: {
    model: string;
    max_tokens: number;
    tools?: { function: { name: string } }[];
    messages: { role: string; content: string }[];
    response_format?: { type: string };
  }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://fixture.invalid/v1/chat/completions");
    requests.push(JSON.parse(String(init.body)));
    const value = responses.shift();
    assert.ok(value, "Unexpected extra model call");
    return value instanceof Response ? value : Response.json(value);
  });
  return requests;
}

const draft = {
  draftAnswer: "5",
  draftPlan: ["Add the numbers."],
  expectedToolCalls: [] as string[],
  confidenceScore: 0.95,
};

function review(decision: "accept" | "revise") {
  return response(JSON.stringify({ decision, reason: "Review complete.", confidenceScore: 0.9 }));
}

test("two baseline tool steps produce one trace with totalUsage and the returned model", async (t) => {
  const requests = mockChat(t, response(null), response("5", 25, 1, 8));
  const result = await runBaselineAgent(input);
  assert.equal(result.status, "succeeded", result.error ?? undefined);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map((r) => r.max_tokens), [512, 512]);
  assert.equal(requests[1].messages.at(-1)?.role, "tool");
  assert.equal(result.toolCalls[0].success, true);
  const calls = result.turnTrace.modelCalls;
  assert.ok(calls && calls[0].latencyMs >= 0);
  assert.deepEqual(calls, [{
    role: "baseline",
    requestedModel: "large",
    responseModel: "snapshot",
    inputTokens: 35,
    outputTokens: 5,
    cachedInputTokens: 10,
    latencyMs: calls[0].latencyMs,
    success: true,
    usageMissing: false,
    stepCount: 2,
  }]);
  assert.equal(result.metrics.totalTokens, 40);
  assert.doesNotMatch(JSON.stringify(calls), /fixture-key|fixture\.invalid|2\+3/);
});

test("a later network failure preserves tool usage and makes no implicit retries", async (t) => {
  const requests = mockChat(t, response(null), Response.json({ error: "offline" }, { status: 503 }));
  const result = await runBaselineAgent(input);
  assert.equal(requests.length, 2);
  assert.equal(result.status, "failed");
  assert.equal(result.metrics.totalTokens, 14);
  const call = result.turnTrace.modelCalls?.[0];
  assert.equal(call?.success, false);
  assert.equal(call?.stepCount, 1);
  assert.equal(call?.inputTokens, 10);
  assert.equal(call?.outputTokens, 4);
  assert.equal(call?.usageMissing, true);
});

test("partial tool usage cannot be mistaken for complete usage or a cache miss", async (t) => {
  mockChat(t, response(null), { ...response("5"), usage: { prompt_tokens: 25 } });
  const result = await runBaselineAgent(input);
  const call = result.turnTrace.modelCalls?.[0];
  assert.equal(call?.usageMissing, true);
  assert.equal(call?.inputTokens, 35);
  assert.equal(call?.outputTokens, 4);
  assert.equal(call?.cachedInputTokens, null);
  assert.equal(call?.success, true);
});

test("invalid structured draft, JSON retry, review and rewrite are all billed once", async (t) => {
  const requests = mockChat(t, response("invalid"), response(JSON.stringify(draft)),
    review("revise"), response("5"));
  const result = await runDraftVerifierAgent(input);
  assert.equal(result.status, "succeeded", result.error ?? undefined);
  assert.deepEqual(requests.map((r) => r.model), ["small", "small", "large", "large"]);
  assert.deepEqual(requests.map((r) => r.max_tokens), [384, 384, 192, 512]);
  assert.equal(requests[0].response_format?.type, "json_schema");
  assert.equal(requests[1].response_format, undefined);
  assert.deepEqual(result.turnTrace.fallbacks, ["draft_json"]);
  assert.deepEqual(result.turnTrace.modelCalls?.map((call) =>
    [call.role, call.success, call.inputTokens, call.outputTokens, call.usageMissing]), [
    ["draft", false, 10, 4, false],
    ["draft", true, 10, 4, false],
    ["verifier", true, 10, 4, false],
    ["rewrite", true, 10, 4, false],
  ]);
  assert.equal(result.metrics.totalTokens, 56);
  assert.equal(result.turnTrace.totalTokens, 56);
});

test("drafts requiring a tool skip tool-free review and use the enabled tool", async (t) => {
  const plan = { ...draft, expectedToolCalls: ["calculator"] };
  const requests = mockChat(t, response(JSON.stringify(plan)), response(null), response("5"));
  const result = await runDraftVerifierAgent(input);
  assert.equal(result.status, "succeeded", result.error ?? undefined);
  assert.equal(requests.length, 3);
  assert.equal(requests[1].tools?.[0].function.name, "calculator");
  assert.equal(result.toolCalls[0].toolName, "calculator");
  assert.equal(result.metrics.draftAccepted, false);
  assert.equal(result.metrics.verifierEscalated, true);
  assert.equal(result.metrics.totalTokens, 42);
  assert.deepEqual(result.turnTrace.modelCalls?.map((call) => [call.role, call.stepCount]),
    [["draft", 1], ["rewrite", 2]]);
});

test("fast path preserves draft-only metering with no verifier charge", async (t) => {
  const requests = mockChat(t, response(JSON.stringify({ ...draft, draftAnswer: "x".repeat(120) })));
  const result = await runDraftVerifierAgent({
    ...input,
    conversation: [{ role: "user", content: "First question" }, { role: "assistant", content: "OK" }],
  });
  assert.equal(requests.length, 1);
  assert.equal(result.metrics.verifierEscalated, false);
  assert.equal(result.metrics.totalTokens, 14);
  assert.deepEqual(result.turnTrace.modelCalls?.map((call) => call.role), ["draft"]);
});

test("a failed final rewrite still includes usage from the draft, review and empty answer", async (t) => {
  mockChat(t, response(JSON.stringify(draft)), review("revise"), response(""));
  const result = await runDraftVerifierAgent(input);
  assert.equal(result.status, "failed");
  assert.equal(result.metrics.totalTokens, 42);
  assert.equal(result.turnTrace.modelCalls?.at(-1)?.success, false);
  assert.equal(result.turnTrace.modelCalls?.at(-1)?.usageMissing, false);
});

test("truncation is visible on both text and rejected structured output", async (t) => {
  const short = response("Partial");
  short.choices[0].finish_reason = "length";
  mockChat(t, short, short, response(JSON.stringify(draft)), review("accept"));
  const baseline = await runBaselineAgent(input);
  assert.equal(baseline.turnTrace.modelCalls?.[0].truncated, true);
  const result = await runDraftVerifierAgent(input);
  assert.equal(result.status, "succeeded", result.error ?? undefined);
  assert.deepEqual(result.turnTrace.modelCalls?.map((call) => call.truncated ?? false),
    [true, false, false]);
  assert.equal(result.metrics.totalTokens, 42);
});

test("missing usage stays null when the legacy view estimates from text", async (t) => {
  mockChat(t, { ...response("5"), usage: undefined });
  const result = await runBaselineAgent(input);
  assert.ok(result.metrics.totalTokens > 0);
  const call = result.turnTrace.modelCalls?.[0];
  assert.equal(call?.usageMissing, true);
  assert.equal(call?.inputTokens, null);
  assert.equal(call?.outputTokens, null);
  assert.equal(call?.cachedInputTokens, null);
});
