import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { models, prices } from "../../src/lib/suite/current";
import {
  checkedRecording,
  measure,
  reportRoutes,
  scoreRecording,
  totals,
  validateAttempts,
} from "../adaptive/score";
import { panel as adaptivePanel } from "../adaptive/panel";
import { hash } from "../hidden/plan";
import { extension, retry, wire } from "./openai-plan";
import { panel as hybridPanel, version as hybridVersion } from "./panel";
import { audit, retryInput } from "./router";

type Run = "hybrid" | "adaptive";
type Panel = ReturnType<typeof hybridPanel> | ReturnType<typeof adaptivePanel>;

export function scoreOpenAI(p: Panel, raw: unknown) {
  const hybrid = p.version === hybridVersion;
  const protocol = extension(hybrid ? "hybrid" : "adaptive");
  const data = checkedRecording
    .extend({
      version: z.literal(protocol.version),
      datasetHash: z.literal(protocol.datasetHash),
      protocolHash: z.literal(protocol.protocolHash),
      arms: z.array(z.unknown()),
    })
    .parse(raw);
  assert.equal(data.datasetHash, p.datasetHash, "Wrong 120-task panel");
  assert.equal(protocol.repeats, p.settings.repeats);
  assert.equal(protocol.cap, p.settings.max_tokens);
  // Only a complete prefix of the registered waves can be published.
  const size = data.arms.length;
  const sizes = protocol.waves.map((_, i, waves) =>
    waves.slice(0, i + 1).reduce((a, b) => a + b, 0),
  );
  assert.ok(sizes.includes(size), "Incomplete OpenAI wave");
  const roster = protocol.arms.slice(0, size);
  assert.deepEqual(data.arms, roster, "Unregistered OpenAI roster");
  assert.equal(data.decisions.length, size * p.tasks.length * protocol.repeats, "Incomplete panel");
  validateAttempts(data);

  const used = models.filter((m) => roster.some((a) => a.models.includes(m)));
  const url = "https://developers.openai.com/api/docs/pricing";
  const rates = Object.fromEntries(used.map((m) => [m, { ...prices[m], url }]));
  const tasks = new Map(p.tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const records = data.decisions.map((d) => {
    const key = [d.repeat, d.task, d.arm].join("/");
    if (seen.has(key)) throw Error("Duplicate OpenAI decision " + key);
    seen.add(key);
    const task = tasks.get(d.task);
    const arm = roster.find((a) => a.id === d.arm);
    if (!task || !arm) throw Error("Unrecognized task or arm " + key);
    const step = wire(task.input, arm);
    const bundle = arm.kind === "hybrid" && step.t.level === "L3";
    const capacity = arm.kind === "v2" && step.t.level === "L1" && step.t.change === "capacity";
    const compact = arm.compact || (arm.kind === "hybrid" && step.t.level === "L2");
    assert.deepEqual(step.input, compact ? task.compactInput : task.input);
    const [first, next] = d.calls;
    if (step.first !== first.model || retry(step.t, arm, first) !== next?.model)
      throw Error("Inconsistent OpenAI call path " + key);
    // Only these two gates certify optimality. V1 can keep feasible suboptimal answers.
    const firstPass = first.finish === "stop" && first.answer === task.answer;
    if ((bundle || capacity) && (next === undefined) !== firstPass)
      throw Error("Gate and independent answer key disagree " + key);
    const { checkMs, ...timed } = d;
    if (checkMs > d.localMs || (!bundle && !capacity && arm.kind !== "v1" && checkMs !== 0))
      throw Error("Inconsistent check time " + key);
    if (d.calls.some((c) => c.output > protocol.cap)) throw Error("Output cap exceeded " + key);
    // Route 120 has no separate check times for the original arms. Keep the supplement's
    // measurements in its recording, and report the comparable totals on the combined board.
    const record = measure(task, hybrid ? d : timed, rates);
    if (bundle) {
      if (next) {
        assert.ok("retryInput" in task);
        assert.deepEqual(retryInput(step.input, step.t.lang), task.retryInput);
      }
      if ((audit(step.t, next ?? first) === "pass") !== record.pass)
        throw Error("L3 audit and answer key disagree " + key);
    }
    return record;
  });
  return { data, roster, rates, records };
}

export function expand(run: Run = "hybrid") {
  const p = run === "hybrid" ? hybridPanel() : adaptivePanel();
  const read = (suffix: string) =>
    JSON.parse(readFileSync("public/benchmark/" + run + suffix + ".json", "utf8"));
  const base = scoreRecording(p, read("-observations"));
  assert.equal(hash(base.data), read("").recordHash, "Original recording changed");
  const raw = read("-openai-observations");
  const extra = scoreOpenAI(p, raw);
  const observations = {
    ...base.data,
    version: run + "-expanded-v1",
    interruptions: base.data.interruptions + extra.data.interruptions,
    attempts: [...base.data.attempts, ...extra.data.attempts],
    decisions: [...base.data.decisions, ...extra.data.decisions],
  };
  // Recompute every contrast in one bootstrap so all arms share the same task draws.
  const { result, detail } = reportRoutes(
    p,
    observations,
    [...base.records, ...extra.records],
    [...p.settings.arms, ...extra.roster],
    { ...p.settings.prices, ...extra.rates },
  );
  const openai = {
    createdAt: extra.data.createdAt,
    ...totals(extra.data, extra.records),
    recordHash: hash(raw),
    arms: extra.roster.map((a) => a.id),
  };
  return { result: { ...result, openai }, detail, observations };
}

if (require.main === module) {
  const { values } = parseArgs({
    options: { write: { type: "boolean" }, adaptive: { type: "boolean" } },
  });
  const run = values.adaptive ? "adaptive" : "hybrid";
  const { result, detail, observations } = expand(run);
  const files = { "-observations": observations, "-items": detail, "": result };
  for (const [suffix, data] of Object.entries(files)) {
    const file = "public/benchmark/" + run + "-expanded" + suffix + ".json";
    const json = JSON.stringify(data);
    if (values.write) writeFileSync(file, json + "\n");
    assert.ok(readFileSync(file, "utf8").trimEnd() === json, "Stale release: " + file);
  }
  console.log(result.version, result.recordHash, result.openai);
}
