import { readFileSync, writeFileSync } from "node:fs";
import { panel } from "./panel";
import { panel as hybridPanel } from "../hybrid/panel";
import { fromJournal, price, replay } from "./score";

const hybrid = process.argv.includes("--hybrid");
const path = "public/benchmark/" + (hybrid ? "hybrid" : "adaptive");
const p = hybrid ? hybridPanel() : panel();
const release = process.argv.includes("--from-journal");
const file = path + "-observations.json";
const recording = release ? fromJournal(p) : JSON.parse(readFileSync(file, "utf8"));
const { result, detail, records } = replay(p, recording);
if (release) writeFileSync(file, JSON.stringify(recording) + "\n");
writeFileSync(path + "-items.json", JSON.stringify(detail) + "\n");
writeFileSync(path + ".json", JSON.stringify(result) + "\n");
const { decisions, calls, tokens, totalUsd, recordHash, reports } = result;
console.log({
  decisions,
  calls,
  tokens,
  totalUsd,
  recordHash,
  interruptions: recording.interruptions,
});
console.table(
  reports.all.all.rows.map((r) => ({
    name: r.name,
    score: r.score,
    ...r.levels,
    mean: r.mean,
    USDper1000: r.cost,
    tokens: r.tokens,
    fallback: r.escalation,
    ...(hybrid
      ? {
          checkMs: r.checkMs,
          fallbackMs: r.fallbackMs,
          fallbackUSD: r.fallbackCost,
          recovered: r.fallbackPass,
        }
      : {}),
  })),
);
// Descriptive sensitivity analysis only. Remove entire interrupted tasks across
// every arm and wave, never individual slow calls. Rankings always use all tasks.
const log: ReturnType<typeof fromJournal> = recording;
const affected = new Set(log.attempts.map((a) => a.key.split("/")[1]));
console.log("Interrupted attempts", log.attempts);
console.table(
  reports.all.all.rows.map(({ id }) => {
    const subset = records.filter((r) => r.arm === id);
    const times = subset.map((r) => r.ms).sort((x, y) => x - y);
    const clean = subset.filter((r) => !affected.has(r.task));
    const fallback = log.decisions.flatMap((d) => (d.arm === id ? d.calls.slice(1) : []));
    const n = subset.length;
    return {
      id,
      medianMs: ((times[(n >> 1) - 1] + times[n >> 1]) / 2).toFixed(2),
      unaffectedMeanMs: clean.length
        ? (clean.reduce((s, d) => s + d.ms, 0) / clean.length).toFixed(2)
        : null,
      fallbacks: fallback.length,
      fallbackMsPerDecision: (fallback.reduce((s, c) => s + c.ms, 0) / n).toFixed(2),
      fallbackUsdPer1000: (fallback.reduce((s, c) => s + price(c), 0) / n).toFixed(6),
      recovered: subset.filter((r) => r.escalated && r.pass).length,
    };
  }),
);
for (const id of hybrid
  ? ["adaptive", "adaptive-compact", "hybrid"]
  : ["adaptive", "adaptive-compact"]) {
  const subset = records.filter((d) => d.arm === id);
  console.log(
    id,
    Array.from(new Set(subset.map((d) => d.reason))).map((r) => [
      r,
      subset.filter((d) => d.reason === r).length,
    ]),
  );
}
for (const pair of reports.all.all.pairs.filter(
  (d) => d.a === (hybrid ? "hybrid" : "adaptive-compact"),
)) {
  const pass = pair.joint ?? (pair.score.ci[0] >= 0 && pair.mean.ci[1] < 0 && pair.cost.ci[1] < 0);
  console.log(
    pair.a,
    "vs",
    pair.b,
    pass ? "meets all three" : "inconclusive or worse",
    pair.score.ci,
    pair.mean.ci,
    pair.cost.ci,
  );
}
