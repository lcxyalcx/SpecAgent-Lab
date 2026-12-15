import assert from "node:assert/strict";
import { test } from "node:test";

import { runExperiment } from "../src/lib/assessment/run";
import { evalCases } from "../src/lib/assessment/cases";
import { simulateChoice } from "../src/lib/assessment/sim";

// Intercept the SDK transport at fetch. The fixture deliberately passes the
// gold query so that an adapter failure is distinguishable from a model error.
for (const provider of ["openai", "siliconflow"] as const) {
  test(provider + " 使用真实 SDK 编解码四轮协议，传输层离线替身不访问外网", async (t) => {
    const chat = provider === "siliconflow";
    let calls = 0;
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.ok(String(url).endsWith(chat ? "/chat/completions" : "/responses"));
      const body = JSON.parse(String(init.body));
      const messages = chat ? body.messages : body.input;
      const content = messages.at(-1).content;
      const prompt = JSON.parse(typeof content === "string" ? content : content[0].text);
      const task = evalCases[0];
      const value = Array.isArray(prompt)
        ? { rating: 1, reason: "需要补充取舍" }
        : prompt.candidates
          ? simulateChoice(prompt.query, prompt.candidates, false)
          : task.turns[prompt.history.length].target;
      const text = JSON.stringify(value);
      calls++;
      const data = chat
        ? {
            id: "test",
            object: "chat.completion",
            created: 1,
            model: body.model,
            choices: [
              { index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" },
            ],
            usage: { prompt_tokens: 8, completion_tokens: 4, total_tokens: 12 },
          }
        : {
            id: "resp_test",
            object: "response",
            status: "completed",
            created_at: 1,
            model: body.model,
            output: [
              {
                type: "message",
                id: "msg_test",
                role: "assistant",
                status: "completed",
                content: [{ type: "output_text", text, annotations: [] }],
              },
            ],
            usage: { input_tokens: 8, output_tokens: 4, total_tokens: 12 },
          };
      return Response.json(data);
    });
    const exp = await runExperiment({
      providerConfig: {
        provider,
        apiKey: "fixture-offline",
        baseURL: "https://fixture.invalid/v1",
      },
      name: "transport",
      split: "dev",
      caseIds: ["dev-01"],
      models: ["test-model"],
      strategies: ["strict"],
      judgeModel: "test-judge",
    });
    assert.equal(calls, 9);
    assert.equal(exp.trials[0].pass, true);
    assert.equal(exp.trials[0].tokens, 96);
    assert.equal(exp.trials[0].judgeTokens, 12);
    assert.equal(exp.trials[0].judge?.rating, 1);
    assert.doesNotMatch(JSON.stringify(exp), /fixture-offline|fixture\.invalid/);
  });
}
