import { z } from "zod";
import { arms, cap, escalate, labelFor, models, policyVersion, prices, protocol } from "./current";
import { getProbes } from "./dataset";
import { datasetFingerprint, datasetVersion, grade } from "./protocol";
import type { Pair, Probe, SuiteRun } from "./types";

const model = z.enum(models);
const ms = z.number().finite().positive().max(3_600_000);
const callSchema = (maxTokens: number) =>
  z
    .object({
      model,
      ms,
      inputTokens: z.number().int().positive().max(1_000_000),
      outputTokens: z.number().int().nonnegative().max(maxTokens),
      answer: z.string().max(maxTokens * 8),
      finish: z.enum(["stop", "length"]),
    })
    .strict()
    .refine((call) => call.outputTokens > 0 || call.answer === "");
const call = callSchema(cap);
const row = z
  .object({
    id: z.string(),
    ms,
    calls: z.array(call).min(1).max(2),
  })
  .strict();
const run = z
  .object({
    id: z.string(),
    models: z.array(model).min(1).max(2),
    rows: z.array(row).length(330),
  })
  .strict();
const recording = z
  .object({
    datasetVersion: z.literal(datasetVersion),
    datasetHash: z.string().regex(/^[0-9a-f]{64}$/),
    protocolVersion: z.literal(protocol),
    policyVersion: z.literal(policyVersion),
    locale: z.enum(["en", "zh"]),
    createdAt: z.string().datetime(),
    reasoning: z.literal("low"),
    maxTokens: z.literal(cap),
    runs: z.array(run).length(arms.length),
  })
  .strict();
export type CurrentFile = z.infer<typeof recording>;
export const currentHeader = recording.omit({ runs: true });
export const challengeHeader = currentHeader.extend({
  datasetVersion: z.literal("challenge-30-v1"),
  protocolVersion: z.literal("checkout-low-v1"),
});
const challengeRecording = challengeHeader.extend({
  runs: z.array(run.extend({ rows: z.array(row).length(150) })).length(arms.length),
});
export type ChallengeFile = z.infer<typeof challengeRecording>;
export const frontierHeader = currentHeader.extend({
  datasetVersion: z.literal("frontier-32-v1"),
  protocolVersion: z.literal("bundle-low-v1"),
  maxTokens: z.literal(1536),
});
const frontierCap = frontierHeader.shape.maxTokens.value;
const frontierRow = row.extend({ calls: z.array(callSchema(frontierCap)).min(1).max(2) });
const frontierRecording = frontierHeader.extend({
  runs: z.array(run.extend({ rows: z.array(frontierRow).length(128) })).length(arms.length),
});
export type FrontierFile = z.infer<typeof frontierRecording>;
const checkpoint = z.object({ arm: z.string(), row }).strict();
const frontierCheckpoint = checkpoint.extend({ row: frontierRow });

function verifyTurn(
  run: (typeof arms)[number],
  probe: Probe,
  row: z.infer<typeof checkpoint>["row"],
) {
  const [first, second] = row.calls;
  const expected = run.models.length === 2 && escalate(probe, first.answer) ? 2 : 1;
  if (row.calls.length !== expected || row.calls.some((c, i) => c.model !== run.models[i])) {
    throw new Error(`Unexpected call sequence in ${run.id}: ${probe.id}`);
  }
  // Compare durations at the recorder's microsecond precision.
  if (Math.round(row.ms * 1000) < Math.round((first.ms + (second?.ms ?? 0)) * 1000)) {
    throw new Error(`Wall time shorter than sequential calls in ${run.id}: ${probe.id}`);
  }
}

export function readCheckpoint(
  raw: unknown,
  probes: ReadonlyMap<string, Probe>,
  maxTokens: typeof cap | typeof frontierCap = cap,
) {
  const parsed = (maxTokens === frontierCap ? frontierCheckpoint : checkpoint).parse(raw);
  const arm = arms.find((a) => a.id === parsed.arm);
  const probe = probes.get(parsed.row.id);
  if (!arm || !probe) throw new Error("Unknown checkpoint arm or probe");
  verifyTurn(arm, probe, parsed.row);
  return parsed;
}

export type LiveSummary = {
  kind: "single" | "team";
  models: string[];
  label: string;
  id: string;
  calls: number;
  cost: number;
  escalation: number;
  truncated: number;
};

function gradeCall(probe: Probe, reading: z.infer<typeof call>, previous?: Probe) {
  const result = grade(probe, reading, previous);
  if (reading.finish === "length") {
    result.pass = false;
    result.issues.push("truncated");
  }
  return result;
}

function regrade(run: CurrentFile["runs"][number], probes: Probe[], meterEdits: boolean) {
  const team = run.models.length === 2;
  const rows = new Map(run.rows.map((row) => [row.id, row]));
  const previousMain = new Map<string, Probe>();
  let turns = 0;
  let calls = 0;
  let truncated = 0;
  const usage = run.models.map(() => ({ input: 0, output: 0 }));

  // Index by the local dataset, so reordering the recording cannot change any pairing.
  const pairs: Pair[] = probes.map((probe) => {
    const row = rows.get(probe.id);
    if (!row) throw new Error(`Missing or duplicate probe in ${run.id}: ${probe.id}`);
    verifyTurn(run, probe, row);
    const [first, second] = row.calls;
    const final = second ?? first;
    const previous = previousMain.get(probe.taskId);
    const result = gradeCall(probe, { ...final, ms: row.ms }, previous);
    if (probe.variant === "main") previousMain.set(probe.taskId, probe);
    if (probe.variant === "main" || meterEdits) {
      turns++;
      calls += row.calls.length;
      if (final.finish === "length") truncated++;
      row.calls.forEach((c, i) => {
        usage[i].input += c.inputTokens;
        usage[i].output += c.outputTokens;
      });
    }
    // The paired analysis reads only the final (large) side. A one-call turn has no draft.
    return { probe, small: second ? gradeCall(probe, first, previous) : result, large: result };
  });
  // USD per million tokens, scaled to 1,000 metered decisions. Include replaced drafts.
  const cost =
    run.models.reduce((sum, model, i) => {
      const { input, output } = prices[model];
      return sum + usage[i].input * input + usage[i].output * output;
    }, 0) /
    (1000 * turns);
  const live: LiveSummary = {
    kind: team ? "team" : "single",
    models: run.models,
    label: run.models.map(labelFor).join(" → "),
    id: run.id,
    calls: calls / turns,
    cost,
    escalation: (calls - turns) / turns,
    truncated,
  };
  return { pairs, live };
}

export async function readCurrent(raw: unknown, locale: SuiteRun["locale"]) {
  return readRecording(recording.parse(raw), locale, getProbes(locale));
}

export async function readChallenge(raw: unknown, locale: SuiteRun["locale"]) {
  const file = challengeRecording.parse(raw);
  const { getChallenges } = await import("./challenge");
  return readRecording(file, locale, getChallenges(locale));
}

export async function readFrontier(raw: unknown, locale: SuiteRun["locale"]) {
  const file = frontierRecording.parse(raw);
  const { getFrontier } = await import("./frontier");
  return readRecording(file, locale, getFrontier(locale));
}

async function readRecording(
  file: CurrentFile | ChallengeFile | FrontierFile,
  locale: SuiteRun["locale"],
  probes: Probe[],
) {
  if (file.locale !== locale) throw new Error("Unexpected leaderboard language");
  if (file.datasetHash !== (await datasetFingerprint(probes, locale))) {
    throw new Error("Unexpected dataset fingerprint");
  }
  const runs = new Map(file.runs.map((run) => [run.id, run]));
  return arms.map(({ id, models }) => {
    const run = runs.get(id);
    if (!run || run.models.length !== models.length || models.some((m, i) => run.models[i] !== m)) {
      throw new Error("Missing or unexpected leaderboard model identity: " + id);
    }
    return {
      ...regrade(run, probes, file.datasetVersion === "frontier-32-v1"),
      createdAt: file.createdAt,
    };
  });
}
