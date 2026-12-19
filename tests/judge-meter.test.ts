import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateBenchmarkRun,
  type BenchmarkEvaluationInput,
} from "../src/lib/benchmark/evaluator";

const input: BenchmarkEvaluationInput = {
  rubric: {
    successCriteria: ["reserve hotel"],
    failureModes: [],
    scoringNotes: "Check reservations.",
  },
  expectedTurns: ["Reserve hotel"],
  agentOutput: "Hotel reserved",
  runStatus: "succeeded",
  toolCalls: [],
  verifier: { reason: "private-review" },
};
const options = {
  providerConfig: {
    provider: "siliconflow",
    apiKey: "offline-key",
    baseURL: "https://judge.invalid/v1",
  },
  useLlmJudge: true,
  judgeModel: "judge-alias",
} as const;
const scores = {
  taskSuccessScore: 1,
  reasoningQualityScore: 0.8,
  constraintSatisfactionScore: 1,
  toolUseScore: 0.5,
  explanation: "Turn 1 confirmed the reservation.",
};
const valid = JSON.stringify(scores);
const usage = {
  prompt_tokens: 42,
  prompt_tokens_details: { cached_tokens: 8 },
  completion_tokens: 15,
  total_tokens: 57,
};
function chatResponse(content: string, finishReason = "stop") {
  return {
    id: "test",
    object: "chat.completion",
    created: 1,
    model: "judge-snapshot",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finishReason }],
    usage,
  };
}

for (const provider of ["siliconflow", "openai"] as const) {
  test(`${provider} judge meters the returned model and usage separately from the answer`, async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      const chat = provider === "siliconflow";
      assert.ok(String(url).endsWith(chat ? "/chat/completions" : "/responses"));
      assert.equal(JSON.parse(String(init.body)).model, options.judgeModel);
      assert.doesNotMatch(String(init.body), /private-review/);
      if (chat) return Response.json(chatResponse(valid));
      return Response.json({
        id: "resp_test",
        object: "response",
        status: "completed",
        created_at: 1,
        model: "judge-snapshot",
        output: [{
          type: "message",
          id: "msg_test",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: valid, annotations: [] }],
        }],
        usage: {
          input_tokens: 42,
          input_tokens_details: { cached_tokens: 8 },
          output_tokens: 15,
          total_tokens: 57,
        },
      });
    });
    const result = await evaluateBenchmarkRun(input, {
      ...options,
      providerConfig: { ...options.providerConfig, provider },
    });
    assert.equal(fetch.mock.callCount(), 1);
    const { judgeCall, ...evaluation } = result;
    assert.deepEqual(evaluation, { ...scores, method: "llm_judge", fallbackReason: null });
    assert.ok(judgeCall && judgeCall.latencyMs >= 0);
    assert.deepEqual(judgeCall, {
      role: "judge",
      requestedModel: options.judgeModel,
      responseModel: "judge-snapshot",
      inputTokens: 42,
      cachedInputTokens: 8,
      outputTokens: 15,
      latencyMs: judgeCall.latencyMs,
      success: true,
      usageMissing: false,
      stepCount: 1,
    });
    assert.doesNotMatch(JSON.stringify(result), /offline-key|judge\.invalid|private-review/);
  });
}

test("invalid or truncated grades fall back without losing billable usage", async (t) => {
  const replies = [
    chatResponse("not JSON"),
    chatResponse(JSON.stringify({ ...scores, explanation: " " })),
    chatResponse(valid, "length"),
  ];
  let reply = replies[0];
  t.mock.method(globalThis, "fetch", async () => Response.json(reply));
  for (reply of replies) {
    const result = await evaluateBenchmarkRun(input, options);
    assert.equal(result.method, "heuristic");
    assert.equal(result.fallbackReason, "invalid_response");
    assert.equal(result.judgeCall?.inputTokens, 42);
    assert.equal(result.judgeCall?.outputTokens, 15);
  }
});

test("a missing model or partial usage stays unknown without discarding the grade", async (t) => {
  const replies = [undefined, { prompt_tokens: 42 }];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...chatResponse(valid), model: undefined, usage: replies.shift() }),
  );
  for (const inputTokens of [null, 42]) {
    const result = await evaluateBenchmarkRun({ ...input, runStatus: "failed" }, options);
    assert.equal(result.method, "llm_judge");
    assert.equal(result.taskSuccessScore, 0);
    assert.equal(result.judgeCall?.responseModel, null);
    assert.equal(result.judgeCall?.usageMissing, true);
    assert.equal(result.judgeCall?.inputTokens, inputTokens);
    assert.equal(result.judgeCall?.outputTokens, null);
  }
});

test("a failed judge request records one attempt without storing the provider error", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { message: "private-provider-error" } }, { status: 503 }),
  );
  const result = await evaluateBenchmarkRun(input, options);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(result.method, "heuristic");
  assert.equal(result.fallbackReason, "request_failed");
  assert.equal(result.judgeCall?.success, false);
  assert.equal(result.judgeCall?.usageMissing, true);
  assert.equal(result.judgeCall?.responseModel, null);
  assert.doesNotMatch(JSON.stringify(result), /private-provider-error|offline-key|judge\.invalid/);
});

test("disabled, simulated and unconfigured judges create no call", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.error());
  for (const [override, reason] of [
    [{ useLlmJudge: false }, null],
    [{ providerConfig: { provider: "lab_sim" } }, "local_provider"],
    [{ providerConfig: { provider: "openai", apiKey: "" } }, "missing_credentials"],
  ] as const) {
    const result = await evaluateBenchmarkRun(input, { ...options, ...override });
    assert.equal(result.fallbackReason, reason);
    assert.equal(result.judgeCall, undefined);
  }
  assert.equal(fetch.mock.callCount(), 0);
});
