import { appendFileSync, existsSync, unlinkSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { credential } from "../openai-credential";
import { arms, type CurrentModel } from "../../src/lib/suite/current";
import { acceptDraft, messages, type Task } from "./tasks";
import {
  cost,
  hash,
  journal,
  keyFor,
  ledger,
  plan,
  protocol,
  type Event,
  type Result,
} from "./plan";
const response = z.object({
  id: z.string().min(1),
  model: z.string(),
  choices: z.tuple([
    z.object({
      message: z.object({ content: z.string().nullable() }),
      finish_reason: z.enum(["stop", "length", "content_filter"]),
    }),
  ]),
  usage: z.object({
    prompt_tokens: z.number().int().positive(),
    completion_tokens: z.number().int().min(0).max(protocol.cap),
  }),
});
async function main() {
  const { tasks, datasetHash } = plan();
  // A single writer must own the running spend and the append-only journal.
  const lock = journal + ".lock";
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch {
    console.error("Check the collector PID in the private journal lock before resuming.");
    process.exitCode = 1;
    return;
  }
  process.once("exit", () => unlinkSync(lock));
  if (!existsSync(journal))
    writeFileSync(journal, JSON.stringify({ datasetHash }) + "\n", { flag: "wx", mode: 0o600 });
  const bill = ledger(datasetHash);
  const append = (e: Event) => {
    appendFileSync(journal, JSON.stringify(e) + "\n");
    bill.apply(e);
  };
  const status = () =>
    console.log(
      new Date().toISOString(),
      bill.completed.size,
      "calls,",
      bill.attempts,
      "attempts, USD",
      bill.used.toFixed(4),
      "+ reserved",
      bill.reserved.toFixed(4),
    );
  status();
  const key = await credential();
  let stopped = false;
  async function call(model: CurrentModel, t: Task, id: string): Promise<Result> {
    const saved = bill.completed.get(id);
    if (saved) return saved;
    const body = JSON.stringify({
      model,
      messages: messages(t),
      store: false,
      reasoning_effort: protocol.reasoning,
      max_completion_tokens: protocol.cap,
    });
    const reserve = cost(model, Buffer.byteLength(body) + 128, protocol.cap);
    const start = performance.now();
    for (let retry = 0; retry < 6 && !stopped; retry++) {
      if (bill.attempts >= 3300 || bill.used + bill.reserved + reserve > protocol.limit)
        throw Error("guard");
      const attempt = bill.attempts + 1;
      append({ key: id, attempt, model, reserve, started: new Date().toISOString() });
      let result: Response | undefined;
      let raw: unknown;
      try {
        result = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
          redirect: "error",
          body,
          signal: AbortSignal.timeout(120000),
        });
        raw = await result.json();
      } catch {
        result = undefined;
      }
      if (result?.ok) {
        const parsed = response.safeParse(raw);
        if (!parsed.success || parsed.data.model !== model) throw Error("response");
        const { choices, usage, id: request } = parsed.data;
        const value: Result = {
          model,
          answer:
            choices[0].finish_reason === "content_filter" ? "" : (choices[0].message.content ?? ""),
          finish: choices[0].finish_reason,
          input: usage.prompt_tokens,
          output: usage.completion_tokens,
          request: hash(request),
          ms: Math.ceil(performance.now() - start),
        };
        append({ key: id, attempt, result: value });
        if (bill.completed.size % 100 === 0) status();
        return value;
      }
      const code = result?.status ?? 0;
      append({ key: id, attempt, status: code });
      console.log("Interrupted", code, model);
      if (
        (raw as { error?: { code?: string } })?.error?.code === "insufficient_quota" ||
        // Identical payloads can receive an isolated 400 during parallel collection.
        (code && code !== 408 && code !== 429 && code < 500 && !(code === 400 && retry < 2))
      )
        throw Error("api");
      await sleep(
        Math.min(
          60000,
          Math.max(1600 * 2 ** retry, Number(result?.headers.get("retry-after")) * 1000 || 0),
        ),
      );
    }
    throw Error("retry");
  }
  for (let r = 1; r <= protocol.repeats; r++) {
    // Offset task and arm order across waves. Finish each full panel before the next.
    const jobs = Array.from({ length: tasks.length * arms.length }, (_, i) => {
      const n = Math.floor(i / arms.length);
      const t = tasks[(n + 37 * (r - 1)) % tasks.length];
      const arm = arms[(i + n + r) % arms.length];
      return async () => {
        const draft = await call(arm.models[0], t, keyFor(r, t, arm.id, 0));
        if (
          arm.models.length === 2 &&
          (draft.finish !== "stop" || !acceptDraft(t.order, draft.answer))
        )
          await call(arm.models[1], t, keyFor(r, t, arm.id, 1));
      };
    });
    let cursor = 0;
    await Promise.all(
      Array.from({ length: protocol.concurrency }, async () => {
        while (cursor < jobs.length && !stopped) {
          try {
            await jobs[cursor++]();
          } catch (e) {
            if (!stopped)
              console.log(
                "Stop:",
                e instanceof Error && ["guard", "response", "api", "retry"].includes(e.message)
                  ? e.message
                  : "checkpoint",
              );
            stopped = true;
          }
        }
      }),
    );
    status();
    if (stopped) throw Error("stopped");
    console.log("Completed wave", r);
    if (r === 2 && !bill.runThirdWave) {
      console.log("Skipping wave 3 by pre-specified cost rule");
      break;
    }
  }
}
main().catch(() => {
  console.error("Collection stopped. Check private ledger.");
  process.exitCode = 1;
});
