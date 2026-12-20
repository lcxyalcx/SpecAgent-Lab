import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { credential } from "../openai-credential";
import { cost, hash, ledger, keyFor, type Event, type Result } from "../hidden/plan";
import type { CurrentModel } from "../../src/lib/suite/current";
import { panel } from "./panel";
import { panel as routePanel } from "../adaptive/panel";
import { checkedPanel, manifest } from "../graded/manifest";
import { retryInput, audit } from "./router";
import { extension, type Suite, wire, retry } from "./openai-plan";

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
    completion_tokens: z.number().int().min(0).max(extension("hybrid").cap),
  }),
});
const keyPattern = /^(?:NONE|A[1-8](?:-B[1-3])?)$/;
function publish(c: Result) {
  const { model, finish, ms, input, output } = c;
  return {
    model,
    finish,
    ms,
    input,
    output,
    answer: keyPattern.test(c.answer.trim()) ? c.answer.trim() : null,
  };
}
type Time = { key: string; localMs: number; checkMs: number };
type Input = { role: string; content: string }[];

async function run(suite: Suite, flag: string, getKey: () => Promise<string>) {
  const p = extension(suite),
    { protocolHash } = p;
  const root = join(".specagent-lab", p.version),
    journal = join(root, "calls.jsonl"),
    timings = join(root, "local.jsonl");
  const { tasks, datasetHash } =
    suite === "hybrid" ? panel() : suite === "adaptive" ? routePanel() : manifest(checkedPanel());
  console.log(p.version, protocolHash);
  if (datasetHash !== p.datasetHash) throw Error("dataset");
  const collecting = flag === "--collect";
  if (collecting) {
    mkdirSync(root, { recursive: true });
    const lock = journal + ".lock";
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    process.once("exit", () => unlinkSync(lock));
    if (!existsSync(journal))
      writeFileSync(
        journal,
        JSON.stringify({ datasetHash: protocolHash, createdAt: new Date().toISOString() }) + "\n",
        { flag: "wx", mode: 0o600 },
      );
  }
  const bill = ledger(protocolHash, journal);
  const local = new Map<string, Time>();
  if (existsSync(timings))
    for (const line of readFileSync(timings, "utf8").trimEnd().split("\n")) {
      const t: Time = JSON.parse(line);
      if (local.has(t.key)) throw Error("duplicate timing");
      local.set(t.key, t);
    }
  const status = () =>
    console.log(
      new Date().toISOString(),
      "calls",
      bill.completed.size,
      "decisions",
      local.size,
      "attempts",
      bill.attempts,
      "USD",
      bill.used.toFixed(6),
      "reserved",
      bill.reserved.toFixed(6),
    );
  status();
  if (flag === "--status") return;
  if (!collecting) {
    const [first, ...rows] = readFileSync(journal, "utf8").trimEnd().split("\n");
    const events: Event[] = rows.map((row) => JSON.parse(row));
    const requests = new Set(Array.from(bill.completed.values(), (r) => r.request));
    if (requests.size !== bill.completed.size) throw Error("duplicate request");
    const decisions = [];
    const arms = p.arms.filter(
      (a) =>
        Array.from(local.keys()).filter((key) => key.split("/")[2] === a.id).length ===
        tasks.length * p.repeats,
    );
    if (arms.length < p.waves[0] || arms.some((a, i) => a !== p.arms[i])) throw Error("incomplete");
    const keys = new Set<string>();
    for (const a of arms)
      for (const task of tasks)
        for (let repeat = 1; repeat <= p.repeats; repeat++) {
          const key = keyFor(repeat, task, a.id, 0);
          const { checkMs, localMs } = local.get(key)!;
          const next = bill.completed.get(keyFor(repeat, task, a.id, 1));
          const calls = [publish(bill.completed.get(key)!)];
          keys.add(key);
          if (next) {
            calls.push(publish(next));
            keys.add(keyFor(repeat, task, a.id, 1));
          }
          decisions.push({ arm: a.id, task: task.id, repeat, checkMs, localMs, calls });
        }
    const attempts = events.flatMap((e) =>
      "status" in e && keys.has(e.key) ? [{ key: e.key, status: e.status }] : [],
    );
    const out = {
      version: p.version,
      datasetHash,
      protocolHash,
      createdAt: JSON.parse(first).createdAt,
      arms,
      interruptions: attempts.length,
      attempts,
      decisions,
    };
    writeFileSync(
      "public/benchmark/" + suite + "-openai-observations.json",
      JSON.stringify(out) + "\n",
    );
    console.log(
      "Published",
      arms.length,
      "arms,",
      keys.size,
      "calls, unranked calls",
      bill.completed.size - keys.size,
    );
    return;
  }
  const key = await getKey();
  let stopped = false;
  const append = (event: Event) => {
    appendFileSync(journal, JSON.stringify(event) + "\n");
    bill.apply(event);
  };
  async function call(model: CurrentModel, input: Input, id: string): Promise<Result> {
    const existing = bill.completed.get(id);
    if (existing) return existing;
    const body = JSON.stringify({
      model,
      messages: input,
      store: false,
      reasoning_effort: p.reasoning,
      max_completion_tokens: p.cap,
    });
    const reserve = cost(model, Buffer.byteLength(body) + 128, p.cap);
    let start = performance.now();
    for (let count = 0; count < 5 && !stopped; count++) {
      // Wait for live reservations to settle. Unknown usage remains reserved across restarts.
      if (bill.used + bill.reserved + reserve > p.limit) {
        if (count > 0) throw Error("guard");
        for (let i = 0; i < 90 && bill.used + bill.reserved + reserve > p.limit && !stopped; i++)
          await wait(200);
        start = performance.now();
      }
      if (
        stopped ||
        bill.attempts >= p.arms.length * 650 ||
        bill.used + bill.reserved + reserve > p.limit
      )
        throw Error("guard");
      const attempt = bill.attempts + 1;
      append({ key: id, attempt, model, reserve, started: new Date().toISOString() });
      let res: Response | undefined, raw: unknown;
      try {
        res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
          body,
          signal: AbortSignal.timeout(120000),
        });
        raw = await res.json();
      } catch {
        res = undefined;
      }
      if (res?.ok) {
        const parsed = response.safeParse(raw);
        if (!parsed.success || parsed.data.model !== model) throw Error("response");
        const {
          choices: [choice],
          usage,
          id: request,
        } = parsed.data;
        const result: Result = {
          model,
          finish: choice.finish_reason,
          answer:
            choice.finish_reason === "content_filter" ? "" : (choice.message.content ?? "").trim(),
          input: usage.prompt_tokens,
          output: usage.completion_tokens,
          request: hash(request),
          ms: Math.ceil(performance.now() - start),
        };
        append({ key: id, attempt, result });
        if (bill.completed.size % 100 === 0) status();
        return result;
      }
      const code = res?.status ?? 0;
      append({ key: id, attempt, status: code });
      const exhausted =
        (raw as { error?: { code?: string } })?.error?.code === "insufficient_quota";
      console.log("Interrupted", model, code, exhausted ? "quota" : "");
      if (
        exhausted ||
        [401, 403, 404].includes(code) ||
        (code >= 400 && code < 500 && code !== 408 && code !== 429 && !(code === 400 && count < 1))
      )
        throw Error("api");
      await wait(
        Math.min(
          60000,
          Math.max(1600 * 2 ** count, Number(res?.headers.get("retry-after")) * 1000 || 0),
        ),
      );
    }
    throw Error("retry");
  }

  let offset = 0;
  for (const size of p.waves) {
    const arms = p.arms.slice(offset, offset + size);
    // Optional arms come after the complete primary block. Decide on the cost
    // of the first balanced repeat, never on scores or individual answers.
    const previous = () =>
      [...bill.completed].reduce(
        (n, [k, v]) =>
          n + (arms.some((a) => k.split("/")[2] === a.id) ? cost(v.model, v.input, v.output) : 0),
        0,
      );
    for (let repeat = 1; repeat <= p.repeats; repeat++) {
      if (
        offset &&
        repeat === 2 &&
        !Array.from(bill.completed.keys()).some(
          (k) => k.startsWith("2/") && k.split("/")[2] === arms[0].id,
        ) &&
        bill.used + bill.reserved + previous() * 2.1 > p.limit
      ) {
        console.log("Skipping optional waves at projected cost");
        return;
      }
      const jobs = Array.from({ length: tasks.length * size }, (_, i) => {
        const position = Math.floor(i / size),
          task = tasks[(position + 37 * (repeat - 1)) % tasks.length],
          arm = arms[(i + position + repeat) % size];
        const id = keyFor(repeat, task, arm.id, 0);
        return async () => {
          if (local.has(id)) return;
          const start = performance.now();
          const { first, input, t } = wire(task.input, arm);
          const parsedMs = performance.now() - start;
          const draft = await call(first, input, id);
          const bundle = t.level === "L3" && arm.kind === "hybrid";
          const gate = performance.now();
          const next = retry(t, arm, draft);
          const checkTime =
            arm.kind === "v1" || bundle || (arm.kind === "v2" && first === "gpt-6-luna")
              ? performance.now() - gate
              : 0;
          let localMs = parsedMs,
            checkMs = checkTime;
          if (next) {
            const follow = bundle ? retryInput(input, t.lang) : input;
            localMs += performance.now() - gate;
            const result = await call(next, follow, keyFor(repeat, task, arm.id, 1));
            if (bundle) {
              const second = performance.now();
              audit(t, result);
              const ms = performance.now() - second;
              localMs += ms;
              checkMs += ms;
            }
          } else localMs += performance.now() - gate;
          const timing = { key: id, localMs, checkMs };
          appendFileSync(timings, JSON.stringify(timing) + "\n");
          local.set(id, timing);
        };
      });
      let cursor = 0;
      await Promise.all(
        Array.from({ length: p.concurrency }, async () => {
          while (cursor < jobs.length && !stopped) {
            try {
              await jobs[cursor++]();
            } catch (error) {
              if (!stopped)
                console.log(
                  "Paused",
                  error instanceof Error &&
                    ["guard", "response", "api", "retry"].includes(error.message)
                    ? error.message
                    : "checkpoint",
                );
              stopped = true;
            }
          }
        }),
      );
      status();
      if (stopped) throw Error("paused");
      console.log("Finished", arms.length, "arms, repeat", repeat);
    }
    offset += size;
    if (bill.used + bill.reserved + 0.25 > p.limit) break;
  }
}
async function main() {
  const [flag, ...runs] = process.argv.slice(2);
  if (
    !["--collect", "--export", "--status"].includes(flag) ||
    new Set(runs).size !== runs.length ||
    runs.some((r) => !["hybrid", "graded", "adaptive"].includes(r))
  )
    throw Error("mode");
  let key: Promise<string> | undefined;
  for (const suite of runs.length ? runs : ["hybrid"])
    await run(suite as Suite, flag, () => (key ??= credential()));
}
main().catch(() => {
  console.error("Unable to complete OpenAI panel. Inspect the private journal.");
  process.exitCode = 1;
});
