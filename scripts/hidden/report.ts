import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { models, type CurrentModel } from "../../src/lib/suite/current";
import { analyzeHidden, type Observation } from "../../src/lib/suite/hidden-analysis";
import { vendorComparison } from "../../src/lib/suite/vendor-comparison";
import { combined, openaiArms, parateraModels, vendorGrid } from "./roster";
import { cost, hash, protocol } from "./plan";
import { groups } from "./tasks";

const call = z
  .object({
    model: z.enum([...models, ...parateraModels]),
    input: z.number().int().positive(),
    output: z.number().int().nonnegative().max(protocol.cap),
    ms: z.number().int().positive(),
    finish: z.enum(["length", "stop", "content_filter"]),
  })
  .strict();
const decision = z
  .object({
    task: z
      .string()
      .regex(/^H(0[0-9][0-9]|100)$/)
      .refine((x) => x !== "H000"),
    lang: z.enum(["zh", "en"]),
    size: z.union([z.literal(625), z.literal(1024)]),
    group: z.enum(groups),
    arm: z.string(),
    repeat: z.number().int().positive(),
    pass: z.boolean(),
    calls: z.array(call).min(1).max(2),
  })
  .strict();
export const committedHash = "7d3bd631eba7525b78b4be9cca4f32c7cdbdcb46cf805759e465b26d9ccd8539";
const artifact = z
  .object({
    protocol: z.literal("hidden-100-v1"),
    datasetHash: z.literal(committedHash),
    createdAt: z.string().datetime(),
    repeats: z.union([z.literal(2), z.literal(3)]),
    extension: z
      .object({
        provider: z.literal("paratera"),
        mode: z.literal("direct-v1"),
        createdAt: z.string().datetime(),
        aggregates: z
          .array(
            z
              .object({
                arm: z.string(),
                lang: z.enum(["zh", "en"]),
                none: z.number().int().min(0).max(150),
                correctNone: z.number().int().min(0).max(15),
                reasons: z
                  .object({
                    none: z.number().int().nonnegative(),
                    invalid: z.number().int().nonnegative(),
                    infeasible: z.number().int().nonnegative(),
                    incomplete: z.number().int().nonnegative(),
                    improvable: z.number().int().nonnegative(),
                  })
                  .strict(),
              })
              .strict(),
          )
          .length(combined.length * 2),
      })
      .strict()
      .optional(),
    decisions: z.array(decision),
  })
  .strict();
export type Decision = z.infer<typeof decision>;
export type Artifact = z.infer<typeof artifact>;

const priced = (m: string): m is CurrentModel => models.some((model) => model === m);
export function originalPanel(source: Artifact): Artifact {
  const { protocol, datasetHash, createdAt, repeats, decisions } = source;
  return {
    protocol,
    datasetHash,
    createdAt,
    repeats,
    decisions: decisions.filter((d) => openaiArms.some((a) => a.id === d.arm)),
  };
}

export function summarize(input: unknown) {
  const source = artifact.parse(input);
  const roster = source.extension ? combined : openaiArms;
  let calls = 0,
    cut = 0,
    unpricedCalls = 0;
  const observations = source.decisions.map(({ calls: steps, ...row }): Observation => {
    const arm = roster.find((a) => a.id === row.arm);
    if (!arm || steps.some((c, i) => arm.models[i] !== c.model)) throw Error("Invalid call order");
    const truncated = steps.at(-1)!.finish === "length";
    if (steps.at(-1)!.finish !== "stop" && (row.pass || arm.models.length > steps.length))
      throw Error("Invalid incomplete decision");
    calls += steps.length;
    const metered = priced(steps[0].model);
    if (!metered) unpricedCalls += steps.length;
    cut += steps.filter((c) => c.finish === "length").length;
    return {
      ...row,
      ms: steps.reduce((n, c) => n + c.ms, 0),
      cost: metered
        ? steps.reduce((n, c) => n + (priced(c.model) ? cost(c.model, c.input, c.output) : 0), 0)
        : null,
      tokens: steps.reduce((n, c) => n + c.input + c.output, 0),
      truncated,
      escalated: steps.length === 2,
    };
  });
  const reports = analyzeHidden(observations, source.repeats, roster);
  if (source.extension) {
    const { aggregates } = source.extension;
    for (const [locale, report] of Object.entries(reports)) {
      for (const row of report.rows) {
        const counts = aggregates.filter(
          (x) => x.arm === row.id && (locale === "all" || locale === x.lang),
        );
        const none = counts.reduce((s, c) => s + c.none, 0);
        const correctNone = counts.reduce((s, c) => s + c.correctNone, 0);
        const total = report.n * source.repeats;
        const reasons = { none: 0, invalid: 0, infeasible: 0, incomplete: 0, improvable: 0 };
        for (const entry of counts) {
          for (const reason of Object.keys(reasons) as (keyof typeof reasons)[])
            reasons[reason] += entry.reasons[reason];
        }
        if (
          Object.values(reasons).reduce((s, n) => s + n, 0) !==
          Math.round((row.escalation * total) / 100)
        )
          throw Error("Invalid fallback totals");
        const hits = Math.round((row.score * total) / 100);
        if (
          counts.length !== report.n / 50 ||
          correctNone > none ||
          correctNone > hits ||
          hits - correctNone > total * 0.9 ||
          none - correctNone > total - hits - row.truncated
        )
          throw Error("Inconsistent aggregate abstentions");
        // Only publish totals. A per-task feasibility flag would expose the answer on no-match tasks.
        Object.assign(row, { none, correctNone, feasibleHits: hits - correctNone, reasons });
      }
    }
  }
  const vendor = source.extension ? vendorComparison(observations, vendorGrid) : undefined;
  const { createdAt, datasetHash, repeats } = source;
  return {
    createdAt,
    datasetHash,
    repeats,
    recordHash: hash(source),
    decisions: observations.length,
    calls,
    cut,
    unpricedCalls,
    openaiUsd: Number(observations.reduce((n, c) => n + (c.cost ?? 0), 0).toFixed(8)),
    ...(vendor ? { vendor } : {}),
    reports,
  };
}
export const recordsPath = "public/benchmark/hidden-observations.json";
export const summaryPath = "public/benchmark/hidden.json";
export function recompute() {
  const source: Artifact = JSON.parse(readFileSync(recordsPath, "utf8"));
  const data = summarize(source);
  if (source.extension) {
    const original = summarize(originalPanel(source));
    if (original.recordHash !== "1fbc4fb46e41cce0177138af421611a5384c32d12960666d08c8a42107da8f81")
      throw Error("Original panel changed");
    writeFileSync("public/benchmark/hidden-openai.json", JSON.stringify(original) + "\n");
  }
  writeFileSync(summaryPath, JSON.stringify(data) + "\n");
  console.table(
    data.reports.all.rows.map(({ name, rank, score, ci, rounds, cost, mean }) => ({
      name,
      rank,
      score,
      ci: ci.join(" – "),
      rounds: rounds.join(" / "),
      cost,
      mean,
    })),
  );
  console.log(
    data.decisions,
    "decisions",
    data.calls,
    "calls",
    data.openaiUsd,
    "OpenAI USD",
    data.unpricedCalls,
    "unpriced calls",
    data.recordHash,
  );
  return source;
}
