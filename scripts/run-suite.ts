import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { getProbes } from "../src/lib/suite/dataset";
import { getTaskIndex } from "../src/lib/suite/coverage";
import { compareRuns, contrastScores, frontier, type Side } from "../src/lib/suite/analysis";
import { measure, pinnedModels } from "../src/lib/suite/inference";
import {
  datasetFingerprint,
  datasetVersion,
  goldRow,
  inputRow,
  protocolVersion,
} from "../src/lib/suite/protocol";
import { readRun, selectProbes, type RunFile } from "../src/lib/suite/record";
import type { SuiteRun } from "../src/lib/suite/types";

async function json(path: string) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")) as unknown;
}
function summarize(run: SuiteRun) {
  console.log(run.id, run.locale, run.models);
  for (const side of ["small", "large"] as const) {
    for (const variant of ["main", "contrast"]) {
      const rows = run.pairs.filter((p) => p.probe.variant === variant).map((p) => p[side]);
      if (!rows.length) continue;
      const ms = rows.reduce((sum, r) => sum + r.ms, 0) / rows.length;
      const errors = rows.filter((r) => r.issues.includes("runtime")).length;
      console.log(
        side,
        variant,
        rows.filter((r) => r.pass).length + "/" + rows.length,
        "mean ms",
        ms.toFixed(1),
        "errors",
        errors,
      );
      if (errors) process.exitCode = 1;
    }
  }
}
async function report(run: SuiteRun, reference: SuiteRun, side: Side, ref: Side, path?: string) {
  const { rows, ...result } = compareRuns(run, side, reference, ref);
  const ids = (change: string) =>
    rows.filter((row) => row.change === change).map((row) => row.probe.id);
  const summary = {
    candidate: {
      id: run.id,
      side,
      model: run.models[side],
      contrasts: contrastScores(run.pairs, side),
    },
    baseline: {
      id: reference.id,
      side: ref,
      model: reference.models[ref],
      contrasts: contrastScores(reference.pairs, ref),
    },
    ...result,
    frontier: frontier(run.pairs),
    regressions: ids("regression"),
    fixes: ids("fix"),
    persistent: ids("persistent"),
    failed: run.pairs.filter((p) => !p[side].pass).map((p) => p.probe.id),
  };
  console.log(
    "Decision",
    result.verdict,
    result.gates,
    "quality delta 95% CI",
    result.stats?.pass.ci ?? "n/a",
    "regressions",
    summary.regressions.length,
    "fixes",
    summary.fixes.length,
  );
  if (path) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(summary, null, 2) + "\n");
  }
}
async function main() {
  const { values } = parseArgs({
    options: {
      locale: { type: "string" },
      output: { type: "string" },
      ids: { type: "string" },
      export: { type: "string" },
      score: { type: "string" },
      baseline: { type: "string" },
      report: { type: "string" },
      candidate: { type: "string" },
      reference: { type: "string" },
      "small-model": { type: "string" },
      "large-model": { type: "string" },
      "small-port": { type: "string" },
      "large-port": { type: "string" },
    },
  });
  if (values.score) {
    if (
      Object.keys(values).some(
        (k) => !["score", "baseline", "report", "candidate", "reference"].includes(k),
      )
    )
      throw new Error("Scoring accepts only --baseline, --reference, --candidate and --report");
    const side = values.candidate ?? "small";
    const ref = values.reference ?? (values.baseline ? "small" : "large");
    if ((side !== "small" && side !== "large") || (ref !== "small" && ref !== "large")) {
      throw new Error("Choose small or large for each side");
    }
    const current = await readRun(await json(values.score));
    const reference = values.baseline ? await readRun(await json(values.baseline)) : current;
    summarize(current);
    return report(current, reference, side, ref, values.report);
  }
  if (values.baseline || values.report || values.candidate || values.reference)
    throw new Error("Use --score for comparisons");
  const locale = values.locale ?? "zh";
  if (locale !== "zh" && locale !== "en") throw new Error("Use --locale en or zh");
  const all = getProbes(locale);
  const datasetHash = await datasetFingerprint(all, locale);
  const metadata = { datasetVersion, protocolVersion, datasetHash, locale } as const;
  if (values.export) {
    if (Object.keys(values).some((k) => k !== "locale" && k !== "export"))
      throw new Error("Export is always the full dataset");
    await mkdir(values.export, { recursive: true });
    const rows = (items: unknown[]) => items.map((x) => JSON.stringify(x)).join("\n") + "\n";
    for (const [name, data] of [
      [
        "tasks",
        getTaskIndex(locale).map(({ id, title, domain, skills, tags }) => ({
          id,
          title,
          domain,
          skills,
          tags,
        })),
      ],
      ["inputs", all.map((p) => inputRow(p, locale))],
      ["gold", all.map(goldRow)],
      ["manifest", [{ ...metadata, count: all.length }]],
    ] as const) {
      await writeFile(join(values.export, name + "-" + locale + ".jsonl"), rows([...data]));
    }
    console.log(metadata);
    return;
  }
  const probes = values.ids ? selectProbes(all, await json(values.ids)) : all;
  const models = {
    small: values["small-model"] ?? pinnedModels.small,
    large: values["large-model"] ?? pinnedModels.large,
  };
  const ports = {
    small: Number(values["small-port"] ?? 18081),
    large: Number(values["large-port"] ?? 18082),
  };
  const started = new Date();
  const path = values.output || ".specagent-lab/core-" + started.getTime() + ".json";
  await mkdir(dirname(path), { recursive: true });
  const file: RunFile = { ...metadata, createdAt: started.toISOString(), models, records: [] };
  console.log("Running", probes.length, "pairs", metadata, models);
  for (const [i, p] of probes.entries()) {
    const call = (side: keyof typeof models) => measure(models[side], ports[side], p, locale);
    const first = i % 2 ? "large" : "small";
    const second = i % 2 ? "small" : "large";
    const a = await call(first);
    const b = await call(second);
    if (!i && (a.runtime || b.runtime))
      throw new Error("Check local model servers on " + ports.small + " and " + ports.large);
    file.records.push({ id: p.id, small: i % 2 ? b : a, large: i % 2 ? a : b });
    if ((i + 1) % 22 === 0) console.log(i + 1, "/", probes.length, p.id);
  }
  const run = await readRun(file);
  await writeFile(path, JSON.stringify(file, null, 2) + "\n");
  console.log("Saved", path);
  summarize(run);
  await report(run, run, "small", "large");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
