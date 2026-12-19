import { z } from "zod";
import { decoding, messagesFor, type Reading } from "./protocol";
import type { Probe, SuiteRun } from "./types";

export const pinnedModels = { small: "Qwen3-0.6B-Q8_0", large: "Qwen3-4B-Instruct-2507-Q4_K_M" };
const response = z.object({
  model: z.string(),
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]),
  usage: z.object({
    prompt_tokens: z.number().int().positive(),
    completion_tokens: z.number().int().nonnegative(),
  }),
});
export async function measure(
  model: string,
  port: number,
  probe: Probe,
  locale: SuiteRun["locale"],
  request = fetch,
): Promise<Reading> {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid port");
  const body = JSON.stringify({ model, messages: messagesFor(probe, locale), ...decoding });
  const start = performance.now();
  let raw: unknown;
  try {
    const res = await request("http://127.0.0.1:" + port + "/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90000),
      body,
    });
    if (!res.ok) throw new Error("Endpoint returned " + res.status);
    raw = await res.json();
  } catch {
    return {
      answer: "",
      ms: performance.now() - start,
      inputTokens: null,
      outputTokens: null,
      runtime: true,
    };
  }
  const ms = performance.now() - start;
  const result = response.parse(raw);
  if (result.model !== model) throw new Error("Wrong model returned for " + model);
  return {
    answer: result.choices[0].message.content,
    ms: Math.round(ms * 1000) / 1000,
    inputTokens: result.usage.prompt_tokens,
    outputTokens: result.usage.completion_tokens,
  };
}
