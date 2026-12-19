import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { arms, models } from "../../src/lib/suite/current";
import { analyzeHidden, type Observation } from "../../src/lib/suite/hidden-analysis";
import { cost, hash, protocol } from "./plan";
import { groups } from "./tasks";

const call = z
  .object({
    model: z.enum(models),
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
    decisions: z.array(decision),
  })
  .strict();
export type Decision = z.infer<typeof decision>;
export type Artifact = z.infer<typeof artifact>;

export function summarize(input: unknown) {
  const source = artifact.parse(input);
  let calls = 0,
    cut = 0;
  const observations = source.decisions.map(({ calls: steps, ...row }): Observation => {
    const arm = arms.find((a) => a.id === row.arm);
    if (!arm || steps.some((c, i) => arm.models[i] !== c.model)) throw Error("Invalid call order");
    const truncated = steps.at(-1)!.finish === "length";
    if (steps.at(-1)!.finish !== "stop" && (row.pass || arm.models.length > steps.length))
      throw Error("Invalid incomplete decision");
    calls += steps.length;
    cut += steps.filter((c) => c.finish === "length").length;
    return {
      ...row,
      ms: steps.reduce((n, c) => n + c.ms, 0),
      cost: steps.reduce((n, c) => n + cost(c.model, c.input, c.output), 0),
      truncated,
      escalated: steps.length === 2,
    };
  });
  const reports = analyzeHidden(observations, source.repeats);
  const { createdAt, datasetHash, repeats } = source;
  return {
    createdAt,
    datasetHash,
    repeats,
    recordHash: hash(source),
    decisions: observations.length,
    calls,
    cut,
    usd: Number(observations.reduce((n, c) => n + c.cost, 0).toFixed(8)),
    reports,
  };
}
export const recordsPath = "public/benchmark/hidden-observations.json";
export const summaryPath = "public/benchmark/hidden.json";
export function recompute() {
  const source: Artifact = JSON.parse(readFileSync(recordsPath, "utf8"));
  const data = summarize(source);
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
  console.log(data.decisions, "decisions", data.calls, "calls", data.usd, "USD", data.recordHash);
  return source;
}
