import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { z } from "zod";
import { getAiProvider, getDefaultAgentModels, getModelOptions, hasAiProviderCredentials } from "@/lib/ai/provider";
import { checkJudgeControls } from "@/lib/benchmark/judge-controls";
import { runBenchmark, runRoutingComparison, type BenchmarkRunnerInput } from "@/lib/benchmark/runner";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { parseHoldout } from "@/lib/benchmark/holdout";
import { modelRoleConflicts } from "@/lib/benchmark/verification";
import { AGENT_OUTPUT_LIMITS } from "@/lib/agents/model-meter";
import { summarizeLiveBenchmark } from "@/lib/benchmark/live-report";
import { compareRouting } from "@/lib/benchmark/routing-comparison";
import { configuredLivePrices } from "@/lib/benchmark/live-cost";
import { gpuEnergy, type InferenceWindow, type PowerSample } from "@/lib/benchmark/gpu-energy";

const { values } = parseArgs({ options: {
  tasks: { type: "string" },
  locale: { type: "string", default: "zh" },
  reverse: { type: "boolean" },
  "tool-policy": { type: "string" },
  "difficulty-routing": { type: "boolean" },
  "compare-routing": { type: "boolean" },
  "compare-capability": { type: "boolean" },
  holdout: { type: "string" },
  "gpu-power": { type: "boolean" },
  persist: { type: "boolean" },
} });

function sampleDevicePower() {
  const samples: PowerSample[] = [];
  const child = spawn("nvidia-smi", ["-i", "0", "--query-gpu=power.draw.instant",
    "--format=csv,noheader,nounits", "-lms", "200"], { windowsHide: true });
  child.on("error", () => console.warn("GPU power sampling unavailable"));
  child.stderr.resume();
  createInterface({ input: child.stdout }).on("line", line => {
    const watts = Number(line);
    if (line.trim() && Number.isFinite(watts) && watts >= 0) samples.push({ at: Date.now(), watts });
  });
  return { samples, stop: () => child.kill() };
}

async function main() {
  const provider = getAiProvider();
  if (provider === "lab_sim" || !hasAiProviderCredentials()) {
    throw new Error("Set AI_PROVIDER and configure live endpoints or credentials.");
  }
  const locale = z.enum(["zh", "en"]).parse(values.locale);
  const capabilityRouting = values["compare-capability"];
  const compare = values["compare-routing"] || capabilityRouting;
  if (capabilityRouting && values["compare-routing"]) throw new Error("Select a single three-way comparison.");
  const routingPolicy = values["difficulty-routing"] || compare ? "difficulty" : undefined;
  const toolPolicy = z.enum(["required", "advisory"]).parse(values["tool-policy"] ?? (routingPolicy ? "advisory" : "required"));
  if (compare && toolPolicy !== "advisory") throw new Error("Use advisory tools for the quality-gated comparison.");
  if (values.holdout && (values.tasks || locale !== "zh" || !capabilityRouting)) {
    throw new Error("Use --holdout with --compare-capability and Chinese, without --tasks.");
  }
  const raw = values.holdout ? await readFile(values.holdout, "utf8") : undefined;
  const datasetSha256 = raw === undefined ? undefined : createHash("sha256").update(raw).digest("hex");
  const taskDefinitions = raw === undefined ? undefined :
    parseHoldout(JSON.parse(raw.replace(/^\uFEFF/, "")), datasetSha256!.slice(0, 12));
  const taskIds = taskDefinitions?.map(task => task.id) ??
    (values.tasks ?? "prd-self-service-returns").split(",").map(id => id.trim());
  const known = new Set((taskDefinitions ?? getBenchmarkTasks(locale)).map(task => task.id));
  if (new Set(taskIds).size !== taskIds.length || taskIds.some(id => !known.has(id))) {
    throw new Error("Choose unique task IDs from the workflow library.");
  }
  const defaults = getDefaultAgentModels();
  const large = process.env.SPECAGENT_LARGE?.trim() || defaults.baseline;
  const modelProfile = {
    baseline: large, verifier: large, draft: process.env.SPECAGENT_SMALL?.trim() || defaults.draft,
    judge: process.env.SPECAGENT_JUDGE?.trim() || defaults.judge,
  };
  if (Object.values(modelRoleConflicts(modelProfile, true)).some(Boolean)) throw new Error("Use three distinct models.");
  if (provider === "local" && Object.values(modelProfile).some(id => !getModelOptions().includes(id))) {
    throw new Error("Map every selected model in SPECAGENT_LOCAL_PORTS.");
  }
  const prices = configuredLivePrices();
  console.log({ provider, modelProfile, taskIds, locale, routingPolicy, toolPolicy, compare, capabilityRouting, datasetSha256 });
  const startedAt = new Date().toISOString();
  const controls = await checkJudgeControls(modelProfile.judge, locale);
  console.log("Judge controls", controls.passed, controls.good.taskSuccessScore, controls.bad.taskSuccessScore);
  if (!controls.passed) console.warn("Judge controls failed. Quality comparison disabled.");
  const power = values["gpu-power"] && provider === "local" ? sampleDevicePower() : undefined;
  const windows: InferenceWindow[] = [];
  try {
    const input: BenchmarkRunnerInput = {
      locale, taskIds, taskDefinitions, modelProfile, prices, toolPolicy, routingPolicy, capabilityRouting,
      modes: values.reverse ? ["draft_verifier", "baseline"] : ["baseline", "draft_verifier"],
      counterbalance: true, useLlmJudge: true, judgeControlsPassed: controls.passed,
      persistRuns: values.persist, databaseAvailable: false,
      onInference(phase, taskId, mode, arm) {
        const now = Date.now();
        if (phase === "start") windows.push({ taskId, mode: arm ?? mode, start: now, end: now });
        else windows[windows.length - 1].end = now;
        console.log(new Date(now).toISOString(), phase, taskId, arm ?? mode);
      },
    };
    const trial = compare ? await runRoutingComparison(input) : undefined;
    const result = trial?.quality ?? await runBenchmark(input);
    const difficultyResults = trial?.difficulty.results.filter(r => r.mode === "draft_verifier");
    const energy = (arm: "quality" | "difficulty") => power ? gpuEnergy(
      !trial ? windows : windows.filter(w => w.mode === "baseline" || w.mode === arm)
        .map(w => w.mode === arm ? { ...w, mode: "draft_verifier" } : w), power.samples,
    ) : undefined;
    const primary = summarizeLiveBenchmark(result, prices);
    const previous = trial && summarizeLiveBenchmark(trial.difficulty, prices);
    const summary = {
      ...primary,
      gpu: energy("quality"),
      difficulty: previous && { ...previous, gpu: energy("difficulty") },
      comparison: trial && previous && compareRouting(trial, primary, previous, prices),
    };
    const folder = join(".specagent-lab", "experiments");
    await mkdir(folder, { recursive: true });
    const path = join(folder, result.benchmarkId + ".json");
    await writeFile(path, JSON.stringify({
      startedAt, finishedAt: new Date().toISOString(), limits: AGENT_OUTPUT_LIMITS, prices, toolPolicy,
      controls, windows, gpuSamples: power?.samples, datasetSha256, result, difficultyResults, summary,
    }, null, 2), { flag: "wx" });
    console.log("Evidence", path);
    console.log(JSON.stringify(summary, null, 2));
    if ([...result.results, ...(difficultyResults ?? [])].some(r => r.status !== "succeeded" || r.metrics.evaluationMethod !== "llm_judge")) {
      process.exitCode = 1;
    }
  } finally {
    power?.stop();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Live comparison failed.");
  process.exitCode = 1;
});
