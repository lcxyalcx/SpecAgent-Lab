import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { getProbes } from "../src/lib/suite/dataset";
import {
  challengeHeader,
  currentHeader,
  readChallenge,
  readCheckpoint,
  readCurrent,
} from "../src/lib/suite/current-record";
import { datasetFingerprint, messagesFor } from "../src/lib/suite/protocol";
import {
  arms,
  cap,
  escalate,
  prices,
  policyVersion,
  type CurrentModel,
} from "../src/lib/suite/current";
import type { Probe, SuiteRun } from "../src/lib/suite/types";

type Language = SuiteRun["locale"];
const ok = z.object({
  model: z.string(),
  choices: z.tuple([
    z.object({
      message: z.object({ content: z.string() }),
      finish_reason: z.enum(["stop", "length"]),
    }),
  ]),
  usage: z.object({
    prompt_tokens: z.number().int().positive(),
    completion_tokens: z.number().int().nonnegative().max(cap),
  }),
});
const round = (n: number) => Math.ceil(n * 1000) / 1000;
const cost = (name: CurrentModel, input: number, output: number) =>
  (prices[name].input * input + prices[name].output * output) / 1e6;
type Call = {
  model: CurrentModel;
  answer: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  finish: "stop" | "length";
};
type Row = { id: string; ms: number; calls: Call[] };
class CollectionError extends Error {}
// Only checkpointed spend can be reconstructed from disk. Keep everything else
// across retries, including interrupted teams and requests with unknown usage.
export class CollectionBudget {
  constructor(readonly suite: "current" | "challenge" = "current") {}

  get limit() {
    return this.suite === "challenge" ? 17 : 20;
  }

  saved = 0;
  attempts = 0;
  private outstanding = 0;

  get estimate() {
    return this.saved + this.outstanding;
  }

  reserve(allowance: number) {
    if (this.estimate + allowance > this.limit || this.attempts >= 7000)
      throw new CollectionError("Budget guard triggered");
    this.outstanding += allowance;
    this.attempts++;
  }

  settle(allowance: number, charged: number) {
    this.outstanding += charged - allowance;
  }

  checkpoint(charged: number) {
    this.outstanding -= charged;
    this.saved += charged;
  }
}
export async function measureCurrent(
  key: string,
  budget = new CollectionBudget(),
  beforeRequests?: () => Promise<void>,
) {
  const challenge = budget.suite === "challenge";
  const root = join(".specagent-lab", budget.suite);
  const concurrency = challenge ? 22 : 16;
  const getAll: typeof getProbes = challenge
    ? (await import("../src/lib/suite/challenge")).getChallenges
    : getProbes;
  const schema = challenge ? challengeHeader : currentHeader;
  const readRecording = challenge ? readChallenge : readCurrent;
  const template = {
    datasetVersion: schema.shape.datasetVersion.value,
    protocolVersion: schema.shape.protocolVersion.value,
    policyVersion,
    reasoning: "low",
    maxTokens: cap,
  };
  budget.saved = 0;
  let stopped = false;
  await mkdir(root, { recursive: true });
  async function call(model: CurrentModel, p: Probe, locale: Language): Promise<Call> {
    const body = JSON.stringify({
      model,
      messages: messagesFor(p, locale),
      store: false,
      reasoning_effort: "low",
      max_completion_tokens: cap,
    });
    const allowance = cost(model, Buffer.byteLength(body) + 128, cap);
    const started = performance.now();
    for (let i = 0; i < 6 && !stopped; i++) {
      budget.reserve(allowance);
      let result: Response;
      try {
        result = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
          body,
          redirect: "error",
          signal: AbortSignal.timeout(60000),
        });
      } catch {
        throw new CollectionError("Transport failed. Retry from the last local checkpoint.");
      }
      if (!result.ok) {
        if (result.status < 500) budget.settle(allowance, 0);
        const quota = await result
          .json()
          .then((r) => r.error?.code === "insufficient_quota")
          .catch(() => false);
        if (quota) throw new CollectionError("Insufficient quota");
        if ((result.status === 429 || result.status >= 500) && i < 5) {
          await pause(
            Math.min(
              65000,
              Math.max(1500 * 2 ** i, Number(result.headers.get("retry-after")) * 1000 || 0),
            ),
          );
          continue;
        }
        throw new CollectionError("HTTP " + result.status + " on " + model);
      }
      const raw = await result.json();
      const ms = round(performance.now() - started);
      const parsed = ok.safeParse(raw);
      if (!parsed.success || parsed.data.model !== model)
        throw new CollectionError("Invalid model response for " + model);
      const { choices, usage } = parsed.data;
      const inputTokens = usage.prompt_tokens,
        outputTokens = usage.completion_tokens;
      budget.settle(allowance, cost(model, inputTokens, outputTokens));
      return {
        model,
        answer: choices[0].message.content,
        finish: choices[0].finish_reason,
        ms,
        inputTokens,
        outputTokens,
      };
    }
    throw new CollectionError("Stopped");
  }
  const work: Array<() => Promise<void>> = [];
  const finalize: Array<() => Promise<void>> = [];
  for (const locale of ["zh", "en"] as const) {
    const all = getAll(locale);
    if (challenge && (all.length !== 150 || all.filter((p) => p.variant === "main").length !== 120))
      throw new CollectionError("Expected 120 challenge turns and 30 contrasts");
    const probes = new Map(all.map((p) => [p.id, p]));
    if (probes.size !== all.length) throw new CollectionError("Duplicate probe ID");
    const meta = { ...template, locale, datasetHash: await datasetFingerprint(all, locale) };
    const log = join(root, locale + ".jsonl");
    const saved = existsSync(log) ? (await readFile(log, "utf8")).trim().split("\n") : [];
    const header = { ...meta, createdAt: new Date().toISOString() };
    if (saved.length) {
      const prior = schema.parse(JSON.parse(saved.shift()!));
      header.createdAt = prior.createdAt;
      if (prior.locale !== locale || prior.datasetHash !== meta.datasetHash)
        throw new CollectionError("Stale checkpoint");
    } else await writeFile(log, JSON.stringify(header) + "\n", { flag: "wx" });
    const answered = new Map<string, Row>();
    for (const line of saved) {
      const { arm, row } = readCheckpoint(JSON.parse(line), probes);
      if (answered.has(arm + "/" + row.id)) throw new CollectionError("Duplicate checkpoint");
      answered.set(arm + "/" + row.id, row);
      for (const c of row.calls) budget.saved += cost(c.model, c.inputTokens, c.outputTokens);
    }
    let writes = Promise.resolve();
    for (const [n, probe] of all.entries()) {
      // Rotate dispatch order to spread each workflow across the collection window.
      for (let a = 0; a < arms.length; a++) {
        const arm = arms[(n + a) % arms.length];
        const id = arm.id + "/" + probe.id;
        if (answered.has(id)) continue;
        work.push(async () => {
          const start = performance.now();
          const calls = [await call(arm.models[0], probe, locale)];
          if (arm.models.length === 2 && escalate(probe, calls[0].answer)) {
            calls.push(await call(arm.models[1], probe, locale));
          }
          const ms = Math.max(
            round(performance.now() - start),
            calls.reduce((s, c) => s + c.ms, 0),
          );
          const row = { id: probe.id, ms, calls };
          const line = JSON.stringify({ arm: arm.id, row }) + "\n";
          writes = writes.then(() => appendFile(log, line));
          await writes;
          for (const c of calls) budget.checkpoint(cost(c.model, c.inputTokens, c.outputTokens));
          answered.set(id, row);
          if (answered.size % 250 === 0)
            console.log(locale, answered.size, "decisions, USD", budget.estimate.toFixed(3));
        });
      }
    }
    finalize.push(async () => {
      const runs = arms.map((arm) => ({
        ...arm,
        rows: all.map((p) => answered.get(arm.id + "/" + p.id)),
      }));
      if (runs.some((arm) => arm.rows.some((r) => !r))) throw new CollectionError("Incomplete set");
      await readRecording({ ...header, runs }, locale);
      await writeFile(
        join(root, budget.suite + "-" + locale + ".json"),
        JSON.stringify({ ...header, runs }) + "\n",
      );
    });
  }
  console.log("Pending decisions", work.length, "concurrency", concurrency, "guard USD", budget.limit);
  if (work.length) await beforeRequests?.();
  let next = 0;
  let failure: unknown;
  async function worker() {
    while (next < work.length && !stopped) {
      try {
        await work[next++]();
      } catch (e) {
        if (!stopped) failure = e;
        stopped = true;
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  console.log(
    "Collection attempts",
    budget.attempts,
    "estimated USD including checkpoints",
    budget.estimate.toFixed(5),
  );
  if (failure) {
    console.log(
      failure instanceof CollectionError
        ? failure.message
        : "Failed to read response or checkpoint.",
    );
    throw failure;
  }
  for (const finish of finalize) await finish();
  console.log("Complete");
}
