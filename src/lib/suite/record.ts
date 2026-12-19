import { z } from "zod";
import { getProbes } from "./dataset";
import { datasetFingerprint, datasetVersion, digest, grade, protocolVersion } from "./protocol";
import type { Probe, SuiteRun } from "./types";

const reading = z
  .object({
    answer: z.string().max(4096),
    inputTokens: z.number().int().min(1).max(1000000).nullable(),
    outputTokens: z.number().int().nonnegative().max(1000000).nullable(),
    ms: z.number().positive().finite().max(3600000),
    runtime: z.boolean().optional(),
  })
  .strict()
  .refine(
    (r) => !r.runtime || (r.answer === "" && r.inputTokens === null && r.outputTokens === null),
  );
const name = z.string().trim().min(1).max(120);
const schema = z
  .object({
    protocolVersion: z.literal(protocolVersion),
    datasetVersion: z.literal(datasetVersion),
    datasetHash: z.string().regex(/^[0-9a-f]{64}$/),
    locale: z.enum(["en", "zh"]),
    createdAt: z.string().datetime(),
    models: z.object({ small: name, large: name }).strict(),
    records: z
      .array(z.object({ id: name, small: reading, large: reading }).strict())
      .min(1)
      .max(330),
  })
  .strict();
export type RunFile = z.infer<typeof schema>;

export function selectProbes(probes: Probe[], raw: unknown) {
  const ids = z.array(name).nonempty().parse(raw);
  const unique = new Set(ids);
  const selected = probes.filter((probe) => unique.has(probe.id));
  if (selected.length !== ids.length) throw new Error("Unknown or duplicate probe IDs");
  return selected;
}

// Local references are authoritative. Files contain measurements, never labels or scores.
export async function readRun(raw: unknown): Promise<SuiteRun> {
  const { records, ...meta } = schema.parse(raw);
  const probes = getProbes(meta.locale);
  const fingerprint = await datasetFingerprint(probes, meta.locale);
  if (meta.datasetHash !== fingerprint) throw new Error("Unexpected dataset fingerprint");
  const selected = selectProbes(
    probes,
    records.map((r) => r.id),
  );
  const index = new Map(records.map((r) => [r.id, r]));
  const main = new Map(
    probes.filter((p) => p.variant === "main").map((p) => [p.taskId + "/" + p.turn, p]),
  );
  const pairs = selected.map((probe) => {
    const r = index.get(probe.id)!;
    const previous = main.get(probe.taskId + "/" + (probe.turn - Number(probe.variant === "main")));
    return {
      probe,
      small: grade(probe, r.small, previous),
      large: grade(probe, r.large, previous),
    };
  });
  const id = await digest([meta, selected.map((p) => index.get(p.id))]);
  return { ...meta, id, pairs };
}
