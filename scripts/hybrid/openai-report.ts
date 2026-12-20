import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { cost, hash } from "../hidden/plan";
import { models, type CurrentModel } from "../../src/lib/suite/current";
import { checkedRecording } from "../adaptive/score";
import { extension, type Suite } from "./openai-plan";
import type { RouteRelease } from "../../src/lib/suite/adaptive-types";
import type { GradedRelease } from "../../src/lib/suite/graded-types";

// Input records come from the verified, complete supplement for each release.
// Keep per-call dollar amounts until aggregating. One row always covers 360
// decisions so the contribution of retries has the same denominator as totals.
function summary(run: Suite) {
  const prefix = "public/benchmark/" + run;
  const read = (suffix: string) => JSON.parse(readFileSync(prefix + suffix + ".json", "utf8"));
  const release: RouteRelease | GradedRelease = read("-expanded");
  const raw = read("-openai-observations");
  const plan = extension(run);
  const meta = release.openai!;
  assert.equal(hash(raw), meta.recordHash);
  assert.equal(raw.protocolHash, plan.protocolHash);
  const { decisions } = checkedRecording
    .pick({ decisions: true })
    .parse({ decisions: raw.decisions });
  const tasks = read("-tasks").tasks as { id: string; answer: string }[];
  const gold = new Map(tasks.map((t) => [t.id, t.answer]));
  const seen = new Set<string>();
  const rows = meta.arms.map((id) => {
    const arm = plan.arms.find((a) => a.id === id)!;
    const published = release.reports.all.all.rows.find((r) => r.id === id)!;
    const samples = decisions.filter((d) => d.arm === id);
    const n = samples.length;
    assert.equal(n, 120 * plan.repeats);
    let firstHits = 0,
      correct = 0,
      changedToCorrect = 0,
      changedToWrong = 0,
      retries = 0,
      tokens = 0,
      usd = 0,
      ms = 0,
      checks = 0,
      retryMs = 0,
      retryUsd = 0;
    for (const d of samples) {
      const key = [d.task, d.arm, d.repeat].join("/");
      assert(!seen.has(key) && gold.has(d.task));
      seen.add(key);
      const [first, second] = d.calls;
      const right = (c: typeof first) => c.finish === "stop" && c.answer === gold.get(d.task);
      const charge = (c: typeof first) => {
        assert.ok(models.includes(c.model as CurrentModel));
        return cost(c.model as CurrentModel, c.input, c.output);
      };
      firstHits += Number(right(first));
      correct += Number(right(second ?? first));
      if (second) {
        retries++;
        retryMs += second.ms;
        retryUsd += charge(second);
        changedToCorrect += Number(!right(first) && right(second));
        changedToWrong += Number(right(first) && !right(second));
      }
      ms += d.localMs;
      checks += d.checkMs;
      for (const c of d.calls) {
        usd += charge(c);
        ms += c.ms;
        tokens += c.input + c.output;
      }
    }
    assert.equal(correct, firstHits + changedToCorrect - changedToWrong);
    assert.equal(+((100 * correct) / n).toFixed(2), published.score);
    assert.ok(Math.abs(ms / n - published.mean) < 0.005001);
    if ("cost" in published) assert.equal(+((1000 * usd) / n).toFixed(6), published.cost);
    return {
      suite: run,
      arm: id,
      policy: arm.kind,
      decisions: n,
      correct,
      accuracy_pct: published.score,
      ci95_low: published.ci[0],
      ci95_high: published.ci[1],
      L1_pct: published.levels.L1,
      L2_pct: published.levels.L2,
      L3_pct: published.levels.L3,
      mean_ms: published.mean,
      p95_ms: +published.p95.toFixed(3),
      usd_per_1000: +((1000 * usd) / n).toFixed(6),
      tokens,
      first_correct: firstHits,
      fallbacks: retries,
      corrected: changedToCorrect,
      overturned: changedToWrong,
      check_ms_per_decision: +(checks / n).toFixed(5),
      fallback_ms_per_decision: +(retryMs / n).toFixed(3),
      fallback_usd_per_1000: +((1000 * retryUsd) / n).toFixed(6),
      total_usd: +usd.toFixed(9),
      dataset_hash: release.datasetHash,
      record_hash: meta.recordHash,
    };
  });
  assert.equal(seen.size, meta.decisions);
  assert.equal(
    rows.reduce((s, r) => s + r.tokens, 0),
    meta.tokens,
  );
  assert.equal(
    rows.reduce((s, r) => s + r.fallbacks + r.decisions, 0),
    meta.calls,
  );
  assert.equal(+rows.reduce((s, r) => s + r.total_usd, 0).toFixed(9), meta.totalUsd);
  return rows;
}

const { values } = parseArgs({ options: { write: { type: "boolean" } } });
const rows = (["graded", "adaptive", "hybrid"] as const).flatMap(summary);
const csv =
  [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]
    .map((fields) => fields.join(","))
    .join("\n") + "\n";
const path = "public/benchmark/openai-120.csv";
if (values.write) writeFileSync(path, csv);
assert.equal(
  readFileSync(path, "utf8").replaceAll("\r\n", "\n"),
  csv,
  "Stale OpenAI comparison CSV",
);
console.log(
  rows.length,
  "configurations,",
  rows.reduce((n, r) => n + r.decisions, 0),
  "decisions,",
  rows.reduce((n, r) => n + r.fallbacks, 0),
  "fallbacks, estimated USD",
  rows.reduce((n, r) => n + r.total_usd, 0).toFixed(6),
);
