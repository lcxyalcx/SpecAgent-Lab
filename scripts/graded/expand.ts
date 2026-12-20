import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { models } from "../../src/lib/suite/current";
import { checkedRecording, validateAttempts } from "../adaptive/score";
import { batch } from "../hidden/para";
import { cost, hash } from "../hidden/plan";
import { extension } from "../hybrid/openai-plan";
import { checkedPanel } from "./manifest";
import { reportPanel, scoreDecision, scoreRecording } from "./score";

const plan = extension("graded");
const supplement = checkedRecording.extend({
  version: z.literal(plan.version),
  datasetHash: z.literal(plan.datasetHash),
  protocolHash: z.literal(plan.protocolHash),
  arms: z.array(z.unknown()),
});

export function scoreOpenAI(p: ReturnType<typeof checkedPanel>, raw: unknown) {
  const data = supplement.parse(raw);
  assert.equal(data.datasetHash, p.datasetHash, "Wrong Graded 120 tasks");
  assert.equal(plan.repeats, batch.repeats);
  assert.equal(plan.cap, batch.max_tokens);
  assert.deepEqual(data.arms, plan.arms, "Unregistered Graded OpenAI roster");
  const count = p.tasks.length * plan.arms.length * plan.repeats;
  assert.equal(data.decisions.length, count, "Incomplete Graded OpenAI panel");
  validateAttempts(data);

  const tasks = new Map(p.tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  let totalUsd = 0;
  const records = data.decisions.map((d) => {
    const key = [d.repeat, d.task, d.arm].join("/");
    if (seen.has(key)) throw Error("Duplicate Graded OpenAI decision " + key);
    seen.add(key);
    const task = tasks.get(d.task);
    const arm = plan.arms.find((a) => a.id === d.arm);
    if (!task || !arm) throw Error("Unrecognized task or arm " + key);
    if (d.checkMs > d.localMs || (arm.kind === "single" && d.checkMs !== 0))
      throw Error("Inconsistent check time " + key);
    const record = scoreDecision(task, arm.models, d, arm.id);
    for (const call of d.calls) {
      if (call.output > plan.cap) throw Error("Output cap exceeded " + key);
      const model = models.find((m) => m === call.model);
      if (!model) throw Error("Unknown OpenAI model " + key);
      totalUsd += cost(model, call.input, call.output);
    }
    // The measured local processing already includes the feasibility check.
    return { ...record, ms: record.ms + d.localMs };
  });
  const openai = {
    createdAt: data.createdAt,
    decisions: records.length,
    calls: data.decisions.reduce((n, d) => n + d.calls.length, 0),
    interruptions: data.interruptions,
    tokens: records.reduce((n, d) => n + d.tokens, 0),
    totalUsd: Number(totalUsd.toFixed(9)),
    recordHash: hash(raw),
    arms: plan.arms.map((a) => a.id),
  };
  return { data, records, openai };
}

const path = "public/benchmark/graded";
const read = (suffix: string) => JSON.parse(readFileSync(path + suffix + ".json", "utf8"));

export function expand(raw: unknown = read("-openai-observations")) {
  const p = checkedPanel();
  const base = scoreRecording(p, read("-observations"));
  assert.equal(hash(base.data), read("").recordHash, "Original Graded recording changed");
  const extra = scoreOpenAI(p, raw);
  const observations = {
    ...base.data,
    version: "graded-expanded-v1",
    interruptions: base.data.interruptions + extra.data.interruptions,
    attempts: extra.data.attempts,
    decisions: [...base.data.decisions, ...extra.data.decisions],
  };
  const { result, detail } = reportPanel(
    p,
    observations,
    [...base.records, ...extra.records],
    plan.arms,
  );
  const roster = [...p.arms, ...plan.arms];
  return { result: { ...result, roster, openai: extra.openai }, detail, observations };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--write"))
    throw Error("Expected --write or no arguments to verify");
  const { result, detail, observations } = expand();
  const files = { "-observations": observations, "-items": detail, "": result };
  for (const [suffix, data] of Object.entries(files)) {
    const file = path + "-expanded" + suffix + ".json";
    const json = JSON.stringify(data);
    if (args.length) writeFileSync(file, json + "\n");
    assert.ok(readFileSync(file, "utf8").trimEnd() === json, "Stale release: " + file);
  }
  console.log(result.version, result.recordHash, result.openai);
}
