import assert from "node:assert/strict";
import { test } from "node:test";

import { runExperiment } from "../src/lib/assessment/run";
import { casesFor } from "../src/lib/assessment/cases";
import { simulateChoice } from "../src/lib/assessment/sim";

// Intercept the SDK transport at fetch. The fixture deliberately passes the
// gold query so that an adapter failure is distinguishable from a model error.
for (const provider of ["openai", "siliconflow"] as const) {
  for (const locale of ["en", "zh"] as const) {
    test(
      provider +
        " / " +
        locale +
        " encodes and decodes ten turns using the SDK with an offline transport",
      async (t) => {
        const chat = provider === "siliconflow";
        let calls = 0;
        t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
          assert.ok(String(url).endsWith(chat ? "/chat/completions" : "/responses"));
          const body = JSON.parse(String(init.body));
          const messages = chat ? body.messages : body.input;
          const content = messages.at(-1).content;
          const prompt = JSON.parse(typeof content === "string" ? content : content[0].text);
          const task = casesFor(locale)[0];
          if (!Array.isArray(prompt))
            assert.equal(prompt.prompt, task.turns[prompt.history.length].prompt);
          assert.equal(/\p{Script=Han}/u.test(JSON.stringify(messages[0])), locale === "zh");
          const value = Array.isArray(prompt)
            ? { rating: 1, reason: locale === "zh" ? "请说明取舍。" : "Explain the trade-offs." }
            : prompt.candidates
              ? simulateChoice(prompt.query, prompt.candidates, false, locale)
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
                  {
                    index: 0,
                    message: { role: "assistant", content: text },
                    finish_reason: "stop",
                  },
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
          locale,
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
        assert.equal(calls, 21);
        assert.equal(exp.locale, locale);
        assert.equal(exp.trials[0].pass, true);
        assert.equal(exp.trials[0].tokens, 240);
        assert.equal(exp.trials[0].judgeTokens, 12);
        assert.equal(exp.trials[0].judge?.rating, 1);
        assert.doesNotMatch(JSON.stringify(exp), /fixture-offline|fixture\.invalid/);
      },
    );
  }
}
