import { readFileSync } from "node:fs";
import { z } from "zod";
import { analyzeRoutes } from "../../src/lib/suite/adaptive-stats";
import type { RouteArm, RouteRecord, RouteRelease } from "../../src/lib/suite/adaptive-types";
import { hash } from "../hidden/plan";
import { batch, readLog } from "../hidden/para";
import { publicCall } from "../graded/score";
import { log, version, type panel } from "./panel";
import { readTimes } from "./collect";
import { prices, check, route, air } from "./router";
import * as hybrid from "../hybrid/router";
import {
  log as hybridLog,
  version as hybridVersion,
  type panel as hybridPanel,
} from "../hybrid/panel";
import { readTimings } from "../hybrid/collect";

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
const checkedTrial = trial.extend({ checkMs: z.number().finite().nonnegative() });
export const checkedRecording = recording.extend({
  version: z.literal(hybridVersion),
  decisions: z.array(checkedTrial),
});
type Panel = ReturnType<typeof panel> | ReturnType<typeof hybridPanel>;
type Trial = z.infer<typeof trial> | z.infer<typeof checkedTrial>;
type Recording = Omit<z.infer<typeof recording>, "version"> & { version: string };

function schemaFor(p: Panel) {
  if (p.version === hybridVersion) return checkedRecording;
  if (p.version === version) return recording;
  throw Error("Unknown routing protocol");
}

export function fromJournal(p: Panel) {
  const isHybrid = p.version === hybridVersion;
  const journal = isHybrid ? hybridLog : log;
  const { completed, retries, createdAt } = readLog(p.datasetHash, journal);
  const times = isHybrid ? readTimings() : readTimes();
  const decisions: Trial[] = [];
  let n = 0;
  for (const t of p.tasks)
    for (const a of p.settings.arms)
      for (let repeat = 1; repeat <= p.settings.repeats; repeat++) {
        const key = [repeat, t.id, a.id].join("/");
        const first = completed.get(key + "/0"),
          next = completed.get(key + "/1"),
          timing = times.get(key + "/0");
        if (!first || timing === undefined) throw Error("Missing call or timing " + key);
        const calls = next ? [publicCall(first), publicCall(next)] : [publicCall(first)];
        n += calls.length;
        const local = typeof timing === "number" ? { localMs: timing } : timing;
        decisions.push({ task: t.id, arm: a.id, repeat, ...local, calls });
      }
  if (n !== completed.size || times.size !== decisions.length)
    throw Error("Unexpected measurements");
  return schemaFor(p).parse({
    version: p.version,
    createdAt,
    datasetHash: p.datasetHash,
    interruptions: retries,
    attempts: readFileSync(journal, "utf8")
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
export function price(
  c: Pick<Trial["calls"][number], "model" | "input" | "output">,
  rates = prices,
) {
  const rate = rates[c.model];
  if (!rate) throw Error("Missing price for " + c.model);
  return (c.input * rate.input + c.output * rate.output) / 1000;
}
export function rescore(
  t: Panel["tasks"][number],
  a: RouteArm,
  d: Trial,
): RouteRecord & { reason: string; finalReview?: string } {
  const measured = "checkMs" in d;
  const step = (measured ? hybrid.route : route)(t.input, a);
  const [first, next] = d.calls;
  const result = (measured ? hybrid.check : check)(step.t, a, first);
  const bundle = a.kind === "hybrid" && step.t.level === "L3";
  if (measured && !bundle && !(a.kind === "v2" && step.first === air) && d.checkMs !== 0)
    throw Error("Unexpected check time");
  if (
    first.model !== step.first ||
    next?.model !== result.next ||
    d.task !== t.id ||
    d.arm !== a.id
  )
    throw Error("Inconsistent live path for " + d.task + " " + d.arm);
  const record = measure(t, d);
  const finalReview = bundle ? hybrid.audit(step.t, next ?? first) : undefined;
  if (
    bundle &&
    ((finalReview === "pass") !== record.pass ||
      (result.reason === "pass") !== (first.finish === "stop" && first.answer === t.answer))
  )
    throw Error("Independent answer key and live check disagree");
  return { ...record, reason: result.reason, ...(measured ? { finalReview } : {}) };
}

export function measure(t: Panel["tasks"][number], d: Trial, rates = prices): RouteRecord {
  const [first, next] = d.calls;
  const final = next ?? first;
  const pass = final.finish === "stop" && final.answer === t.answer;
  return {
    task: t.id,
    arm: d.arm,
    level: t.level,
    lang: t.lang,
    repeat: d.repeat,
    first: first.model,
    pass,
    ...("checkMs" in d
      ? {
          checkMs: d.checkMs,
          fallbackMs: next?.ms ?? 0,
          fallbackCost: next ? price(next, rates) : 0,
          fallbackPass: !!next && pass,
          fallbackFalseNone:
            next?.finish === "stop" && next.answer === "NONE" && t.answer !== "NONE",
        }
      : {}),
    noSolution: t.answer === "NONE",
    truncated: final.finish === "length",
    escalated: !!next,
    localMs: d.localMs,
    ms: d.calls.reduce((s, c) => s + c.ms, d.localMs),
    cost: d.calls.reduce((s, c) => s + price(c, rates), 0),
    tokens: d.calls.reduce((s, c) => s + c.input + c.output, 0),
  };
}
export function validateAttempts(data: Recording) {
  const stages = new Set(
    data.decisions.flatMap((d) => d.calls.map((_, i) => [d.repeat, d.task, d.arm, i].join("/"))),
  );
  if (
    data.attempts.length !== data.interruptions ||
    data.attempts.some(({ key }) => !stages.has(key))
  )
    throw Error("Unmatched interrupted attempt");
}
export function scoreRecording(p: Panel, raw: unknown) {
  const data = schemaFor(p).parse(raw);
  if (data.datasetHash !== p.datasetHash) throw Error("Release mismatch");
  validateAttempts(data);
  const tasks = new Map(p.tasks.map((t) => [t.id, t]));
  const arms = p.settings.arms;
  const records = data.decisions.map((d) => {
    const a = arms.find((a) => a.id === d.arm),
      t = tasks.get(d.task);
    if (!t || !a) throw Error("Unrecognized task or arm");
    return rescore(t, a, d);
  });
  return { data, records };
}

export function totals(data: Recording, records: RouteRecord[]) {
  return {
    decisions: records.length,
    interruptions: data.interruptions,
    calls: data.decisions.reduce((n, d) => n + d.calls.length, 0),
    tokens: records.reduce((n, d) => n + d.tokens, 0),
    totalUsd: Number((records.reduce((n, d) => n + d.cost, 0) / 1000).toFixed(9)),
  };
}

export function reportRoutes<T extends RouteRecord>(
  p: Panel,
  data: Recording,
  records: T[],
  arms = p.settings.arms,
  rates = prices,
) {
  const reports = analyzeRoutes(records, arms);
  const result: RouteRelease = {
    version: data.version,
    createdAt: data.createdAt,
    datasetHash: p.datasetHash,
    recordHash: hash(data),
    ...totals(data, records),
    repeats: p.settings.repeats,
    prices: rates,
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

export function replay(p: Panel, raw: unknown) {
  const { data, records } = scoreRecording(p, raw);
  return reportRoutes(p, data, records);
}
