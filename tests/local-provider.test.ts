import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { generateText } from "ai";

import { getKnownModelProvider } from "../src/lib/ai/catalog";
import { apiProviderConfigSchema, type ApiProviderConfigInput } from "../src/lib/ai/config";
import {
  getAiProvider,
  getDefaultAgentModels,
  getLanguageModel,
  getModelOptions,
  hasAiProviderCredentials,
} from "../src/lib/ai/provider";

const defaults = {
  draft: "Qwen3-0.6B-Q8_0",
  baseline: "Qwen3-4B-Instruct-2507-Q4_K_M",
  verifier: "Qwen3-4B-Instruct-2507-Q4_K_M",
  judge: "Qwen3-1.7B-Q8_0",
};
const ports = {
  [defaults.draft]: 18081,
  [defaults.baseline]: 18082,
  [defaults.judge]: 18083,
  "other/8B-Instruct": 18084,
};
const original = {
  AI_PROVIDER: process.env.AI_PROVIDER,
  SPECAGENT_LOCAL_PORTS: process.env.SPECAGENT_LOCAL_PORTS,
};

afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("only the server can enable local routing", () => {
  process.env.SPECAGENT_LOCAL_PORTS = JSON.stringify(ports);
  process.env.AI_PROVIDER = "lab_sim";
  assert.equal(getAiProvider(), "lab_sim");
  const forged = { provider: "local", baseURL: "http://127.0.0.1:9999/v1", port: 9999 };
  assert.equal(apiProviderConfigSchema.safeParse(forged).success, false);
  for (const provider of ["lab_sim", "local"]) {
    process.env.AI_PROVIDER = provider;
    assert.equal(hasAiProviderCredentials(forged as ApiProviderConfigInput), false);
    assert.throws(
      () => getLanguageModel(defaults.draft, forged as ApiProviderConfigInput),
      /Invalid provider configuration/,
    );
  }
});

test("malformed local routing tables fail closed without a provider fallback", () => {
  process.env.AI_PROVIDER = "local";
  for (const raw of [
    "", "not-json", "null", "[]", "{}", "true", '{"__proto__":8000}',
    ...["", "  ", "bad\nmodel"].map((id) => JSON.stringify({ [id]: 8000 })),
    ...[0, -1, 1.2, 65536, true, null, "8080", "80/remote", {}].map((port) =>
      JSON.stringify({ ...ports, bad: port }),
    ),
  ]) {
    process.env.SPECAGENT_LOCAL_PORTS = raw;
    assert.equal(getAiProvider(), "local");
    assert.equal(hasAiProviderCredentials(), false);
    assert.throws(() => getLanguageModel(defaults.draft), /SPECAGENT_LOCAL_PORTS/);
  }
  process.env.SPECAGENT_LOCAL_PORTS = JSON.stringify({ "other/8B-Instruct": 18084 });
  assert.deepEqual(getModelOptions(), ["other/8B-Instruct"]);
  assert.throws(() => getLanguageModel(defaults.draft), /Unsupported local model/);
  assert.throws(() => getLanguageModel("toString"), /Unsupported local model/);
});

test("local models use the configured loopback chat ports without credentials", async (t) => {
  process.env.AI_PROVIDER = "local";
  process.env.SPECAGENT_LOCAL_PORTS = JSON.stringify(ports);
  assert.equal(getAiProvider(), "local");
  assert.equal(hasAiProviderCredentials(), true);
  assert.deepEqual(getDefaultAgentModels(), defaults);
  assert.deepEqual(getModelOptions(), Object.keys(ports));
  for (const id of Object.values(defaults)) assert.equal(getKnownModelProvider(id), "local");

  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body));
    assert.equal(String(url), `http://127.0.0.1:${ports[model]}/v1/chat/completions`);
    assert.equal(new Headers(init.headers).has("authorization"), false);
    assert.equal(init.redirect, "error");
    requests.push(model);
    return Response.json({
      id: "test",
      model,
      created: 1,
      object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
    });
  });
  for (const id of Object.keys(ports)) {
    const result = await generateText({
      model: getLanguageModel(id),
      prompt: "test",
      maxRetries: 0,
    });
    assert.equal(result.response.modelId, id);
    assert.equal(result.usage.totalTokens, 6);
  }
  assert.deepEqual(requests, Object.keys(ports));
});
