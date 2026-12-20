import { readFileSync } from "node:fs";
import { z } from "zod";
import { analyzeRoutes } from "../../src/lib/suite/adaptive-stats";
import type { RouteArm, RouteRecord, RouteRelease } from "../../src/lib/suite/adaptive-types";
import { hash } from "../hidden/plan";
import { batch, readLog } from "../hidden/para";
import { publicCall } from "../graded/score";
import { log, version, type panel } from "./panel";
import { readTimes } from "./collect";
import { prices, check, route, type Reason } from "./router";

const call = z
  .object({
    model: z.string(),
    answer: z
      .string()
      .regex(/^(?:NONE|A[1-8](?:-B[1-3])?)$/)
      .nullable(),
    finish: z.enum(["stop", "length", "content_filter"]),
    ms: z.number().int().positive(),
    input: z.number().int().positive(),
    output: z.number().int().nonnegative(),
  })
  .strict();
const trial = z
  .object({
    arm: z.string(),
    task: z.string(),
    repeat: z.number().int().min(1).max(batch.repeats),
    localMs: z.number().finite().nonnegative(),
    calls: z.array(call).min(1).max(2),
  })
  .strict();
const recording = z
  .object({
    version: z.literal(version),
    datasetHash: z.string(),
    createdAt: z.string().datetime(),
    interruptions: z.number().int().nonnegative(),
    attempts: z.array(
      z.object({ key: z.string(), status: z.number().int().min(0).max(599) }).strict(),
    ),
    decisions: z.array(trial),
  })
  .strict();
type Panel = ReturnType<typeof panel>;
type Trial = z.infer<typeof trial>;

export function fromJournal(p: Panel) {
  const { completed, retries, createdAt } = readLog(p.datasetHash, log);
  const times = readTimes();
  const decisions: Trial[] = [];
  let n = 0;
  for (const t of p.tasks)
    for (const a of p.settings.arms)
      for (let repeat = 1; repeat <= p.settings.repeats; repeat++) {
        const key = [repeat, t.id, a.id].join("/");
        const first = completed.get(key + "/0"),
          next = completed.get(key + "/1"),
          localMs = times.get(key + "/0");
        if (!first || localMs === undefined) throw Error("Missing call or timing " + key);
        const calls = next ? [publicCall(first), publicCall(next)] : [publicCall(first)];
        n += calls.length;
        decisions.push({ task: t.id, arm: a.id, repeat, localMs, calls });
      }
  if (n !== completed.size || times.size !== decisions.length)
    throw Error("Unexpected measurements");
  return recording.parse({
    version,
    createdAt,
    datasetHash: p.datasetHash,
    interruptions: retries,
    attempts: readFileSync(log, "utf8")
      .trimEnd()
      .split("\n")
      .slice(1)
      .map((line) => JSON.parse(line))
      .filter((row) => row.status !== undefined)
      .map(({ key, status }) => ({ key, status })),
    decisions,
  });
}
// USD per thousand decisions. Charge each stage at its own input and output rates.
export function price(c: Pick<Trial["calls"][number], "model" | "input" | "output">) {
  const rate = prices[c.model];
  if (!rate) throw Error("Missing price for " + c.model);
  return (c.input * rate.input + c.output * rate.output) / 1000;
}
export function rescore(
  t: Panel["tasks"][number],
  a: RouteArm,
  d: Trial,
): RouteRecord & { reason: Reason } {
  const step = route(t.input, a);
  const [first, next] = d.calls;
  const result = check(step.t, a, first);
  if (
    first.model !== step.first ||
    next?.model !== result.next ||
    d.task !== t.id ||
    d.arm !== a.id
  )
    throw Error("Inconsistent live path for " + d.task + " " + d.arm);
  const final = next ?? first;
  return {
    task: t.id,
    arm: a.id,
    level: t.level,
    lang: t.lang,
    repeat: d.repeat,
    first: first.model,
    pass: final.finish === "stop" && final.answer === t.answer,
    noSolution: t.answer === "NONE",
    truncated: final.finish === "length",
    escalated: !!next,
    reason: result.reason,
    localMs: d.localMs,
    ms: d.calls.reduce((s, c) => s + c.ms, d.localMs),
    cost: d.calls.reduce((s, c) => s + price(c), 0),
    tokens: d.calls.reduce((s, c) => s + c.input + c.output, 0),
  };
}
export function replay(p: Panel, raw: unknown) {
  const data = recording.parse(raw);
  if (data.datasetHash !== p.datasetHash) throw Error("Release mismatch");
  const stages = new Set(
    data.decisions.flatMap((d) => d.calls.map((_, i) => [d.repeat, d.task, d.arm, i].join("/"))),
  );
  if (
    data.attempts.length !== data.interruptions ||
    data.attempts.some(({ key }) => !stages.has(key))
  )
    throw Error("Unmatched interrupted attempt");
  const tasks = new Map(p.tasks.map((t) => [t.id, t]));
  const arms = p.settings.arms;
  const records = data.decisions.map((d) => {
    const a = arms.find((a) => a.id === d.arm),
      t = tasks.get(d.task);
    if (!t || !a) throw Error("Unrecognized task or arm");
    return rescore(t, a, d);
  });
  const reports = analyzeRoutes(records, arms);
  const result: RouteRelease = {
    version,
    createdAt: data.createdAt,
    datasetHash: p.datasetHash,
    recordHash: hash(data),
    decisions: records.length,
    interruptions: data.interruptions,
    calls: data.decisions.reduce((n, d) => n + d.calls.length, 0),
    tokens: records.reduce((n, d) => n + d.tokens, 0),
    totalUsd: Number((records.reduce((n, d) => n + d.cost, 0) / 1000).toFixed(9)),
    repeats: p.settings.repeats,
    prices,
    reports,
  };
  const items = Object.fromEntries(
    p.tasks.map((t) => [
      t.id,
      { hits: Object.fromEntries(arms.map((a) => [a.id, 0])), mixed: false },
    ]),
  );
  for (const d of records) if (d.pass) items[d.task].hits[d.arm]++;
  const base = arms.filter((a) => a.kind === "single" && !a.compact);
  for (const item of Object.values(items)) {
    const votes = base.filter((a) => item.hits[a.id] >= 2).length;
    item.mixed = votes > 0 && votes < base.length;
  }
  return {
    result,
    records,
    detail: { datasetHash: result.datasetHash, recordHash: result.recordHash, items },
  };
}
