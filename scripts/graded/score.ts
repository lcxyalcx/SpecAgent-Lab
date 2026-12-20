import { z } from "zod";
import type { Arm, GradeRecord, GradedRelease } from "../../src/lib/suite/graded-types";
import { analyzeExpandedGraded, analyzeGraded } from "../../src/lib/suite/graded-analysis";
import { vendorReports, vendorTotals } from "../../src/lib/suite/vendor-comparison";
import { vendorGrid } from "../hidden/roster";
import { hash } from "../hidden/plan";
import { batch, readLog, type ExtraResult } from "../hidden/para";
import { type panel, version } from "./panel";
import { type Task, keep } from "./tasks";

type Panel = ReturnType<typeof panel>;
const id = /^(?:NONE|A[1-8](?:-B[1-3])?)$/;
const call = z
  .object({
    model: z.string(),
    finish: z.enum(["stop", "length", "content_filter"]),
    answer: z.string().regex(id).nullable(),
    ms: z.number().int().positive(),
    input: z.number().int().positive(),
    output: z.number().int().nonnegative(),
  })
  .strict();
type Call = z.infer<typeof call>;
const observation = z
  .object({
    task: z.string(),
    arm: z.string(),
    repeat: z.number().int().min(1).max(batch.repeats),
    calls: z.array(call).min(1).max(2),
  })
  .strict();
const recording = z
  .object({
    version: z.literal(version),
    datasetHash: z.string(),
    createdAt: z.string().datetime(),
    interruptions: z.number().int().nonnegative(),
    decisions: z.array(observation),
  })
  .strict();

export function publicCall(result: ExtraResult): Call {
  const { model, finish, ms, input, output } = result;
  const value = result.answer.trim();
  return call.parse({ model, finish, ms, input, output, answer: id.test(value) ? value : null });
}

export function fromJournal(p: Panel) {
  const { completed, retries, createdAt } = readLog(p.datasetHash, p.log);
  const decisions: z.infer<typeof observation>[] = [];
  let used = 0;
  for (const task of p.tasks)
    for (const arm of p.arms)
      for (let repeat = 1; repeat <= batch.repeats; repeat++) {
        const prefix = [repeat, task.id, arm.id].join("/");
        const draft = completed.get(prefix + "/0");
        const next = completed.get(prefix + "/1");
        if (!draft) throw Error("Missing first call for " + prefix);
        const calls = next ? [publicCall(draft), publicCall(next)] : [publicCall(draft)];
        used += calls.length;
        decisions.push({ task: task.id, arm: arm.id, repeat, calls });
      }
  if (used !== completed.size) throw Error("Unexpected call in recording");
  return recording.parse({
    version,
    datasetHash: p.datasetHash,
    createdAt,
    interruptions: retries,
    decisions,
  });
}
export function scoreDecision(
  t: Task,
  models: readonly string[],
  raw: z.infer<typeof observation>,
  registeredId = models.join("+"),
): GradeRecord {
  const { task, arm, repeat, calls } = raw;
  const [draft, next] = calls;
  if (
    task !== t.id ||
    arm !== registeredId ||
    draft.model !== models[0] ||
    (next && next.model !== models[1])
  )
    throw Error("Model or task mismatch");
  const escalated =
    models.length === 2 &&
    (draft.finish !== "stop" || draft.answer === null || !keep(t, draft.answer));
  if (escalated !== Boolean(next)) throw Error("Unexpected fallback path");
  const final = next ?? draft;
  return {
    task,
    arm,
    repeat,
    level: t.level,
    lang: t.lang,
    escalated,
    pass: final.finish === "stop" && final.answer === t.answer,
    noSolution: t.answer === "NONE",
    truncated: final.finish === "length",
    ms: calls.reduce((n, c) => n + c.ms, 0),
    tokens: calls.reduce((n, c) => n + c.input + c.output, 0),
  };
}
// The 2×2 crossover is exploratory and never changes the leaderboards.
function compareVendors(p: Panel, records: GradeRecord[]): GradedRelease["vendor"] {
  const byKey = new Map(records.map((d) => [[d.task, d.arm, d.repeat].join("/"), d]));
  const strata = (level: Task["level"], lang: Task["lang"]) =>
    p.tasks
      .filter((t) => t.level === level && t.lang === lang)
      .map((t) =>
        vendorTotals(
          vendorGrid
            .flat()
            .flatMap((arm) => [1, 2, 3].map((i) => byKey.get([t.id, arm, i].join("/"))!)),
        ),
      );
  const levels = ["L1", "L2", "L3"] as const;
  const cells = levels.map((l) => ({ zh: strata(l, "zh"), en: strata(l, "en") }));
  const combined = vendorReports(
    vendorGrid,
    cells.map((c) => c.en),
    cells.map((c) => c.zh),
    120,
    60,
  );
  const [L1, L2, L3] = cells.map((c) => vendorReports(vendorGrid, [c.en], [c.zh], 40, 20));
  const report = (lang: keyof typeof combined) => ({
    all: combined[lang],
    L1: L1[lang],
    L2: L2[lang],
    L3: L3[lang],
  });
  return { all: report("all"), zh: report("zh"), en: report("en") };
}
export function scoreRecording(p: Panel, raw: unknown) {
  const data = recording.parse(raw);
  if (data.datasetHash !== p.datasetHash) throw Error("Unexpected release fingerprint");
  const tasks = new Map(p.tasks.map((t) => [t.id, t]));
  const arms = new Map(p.arms.map((a) => [a.id, a]));
  const records = data.decisions.map((d) => {
    const t = tasks.get(d.task),
      a = arms.get(d.arm);
    if (!t || !a) throw Error("Unexpected task or arm");
    return scoreDecision(t, a.models, d);
  });
  return { data, records };
}

export function reportPanel(
  p: Panel,
  data: Omit<z.infer<typeof recording>, "version"> & { version: string },
  records: GradeRecord[],
  supplement: Arm[] = [],
) {
  const arms = [...p.arms, ...supplement];
  const result: GradedRelease = {
    version: data.version,
    createdAt: data.createdAt,
    datasetHash: p.datasetHash,
    recordHash: hash(data),
    decisions: records.length,
    calls: data.decisions.reduce((n, d) => n + d.calls.length, 0),
    tokens: records.reduce((n, d) => n + d.tokens, 0),
    repeats: batch.repeats,
    reports: supplement.length
      ? analyzeExpandedGraded(records, p.arms, supplement)
      : analyzeGraded(records, p.arms),
    vendor: compareVendors(p, records),
  };
  const singles = arms.filter((a) => a.models.length === 1);
  const items = Object.fromEntries(
    p.tasks.map((t) => {
      const hits = Object.fromEntries(arms.map((a) => [a.id, 0]));
      return [t.id, { hits, mixed: false }];
    }),
  );
  for (const d of records) if (d.pass) items[d.task].hits[d.arm]++;
  for (const item of Object.values(items)) {
    const passes = singles.filter((a) => item.hits[a.id] >= 2).length;
    item.mixed = passes > 0 && passes < singles.length;
  }
  return { result, detail: { datasetHash: p.datasetHash, recordHash: result.recordHash, items } };
}

export function scorePanel(p: Panel, raw: unknown) {
  const { data, records } = scoreRecording(p, raw);
  return reportPanel(p, data, records);
}
