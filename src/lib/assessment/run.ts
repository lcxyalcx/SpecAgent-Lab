import { createHash, randomUUID } from "node:crypto";
import { evalCases } from "./cases";
import { catalog, tagLabels, categoryLabels } from "./catalog";
import { executeTrial, remoteGenerator, type Generate } from "./execution";
import { runRequest, type ValidRun } from "./protocol";
import type { Experiment, RunEvent, RunRequest } from "./types";

function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

export const datasetVersion = "2.0-" + fingerprint([evalCases, catalog, tagLabels, categoryLabels]);
export const graderVersion = "rules-2.0";
export const protocolVersion = "catalog-2.0";

export function selectTasks(config: ValidRun) {
  const data = evalCases.filter(
    (t) => t.split === config.split && (!config.caseIds || config.caseIds.includes(t.id)),
  );
  if (!data.length || (config.caseIds && data.length !== config.caseIds.length)) {
    throw new Error("任务不存在或不属于当前题集。");
  }
  return data;
}

type Options = {
  demo?: boolean;
  signal?: AbortSignal;
  generate?: Generate;
  onProgress?: (event: Extract<RunEvent, { type: "progress" }>) => void;
};

export async function runExperiment(input: RunRequest, options: Options = {}): Promise<Experiment> {
  const config = runRequest.parse(input);
  const tasks = selectTasks(config);
  const id = options.demo ? "demo" : randomUUID();
  const arms = config.models.flatMap((model, i) =>
    config.strategies.map((strategy) => ({ id: "m" + (i + 1) + "-" + strategy, model, strategy })),
  );
  const experiment: Experiment = {
    id,
    createdAt: new Date().toISOString(),
    name: config.name,
    split: config.split,
    provider: config.providerConfig.provider,
    arms,
    caseIds: tasks.map((t) => t.id),
    datasetVersion,
    graderVersion,
    protocolVersion,
    judgeModel: config.judgeModel ?? null,
    trials: [],
    reviews: [],
    prices:
      config.prices &&
      Object.fromEntries(
        Object.entries(config.prices).filter(
          ([name]) => config.models.includes(name) || config.judgeModel === name,
        ),
      ),
  };
  const generate = options.generate ?? remoteGenerator(config.providerConfig);
  const total = tasks.length * arms.length;
  // Counterbalance first position across cases. Keep one request in flight to
  // avoid varying concurrency between arms, and store the actual execution order.
  for (const [i, task] of tasks.entries()) {
    for (let j = 0; j < arms.length; j++) {
      options.signal?.throwIfAborted();
      const arm = arms[(j + i) % arms.length];
      const trialId = fingerprint([id, datasetVersion, task.id, arm.id]);
      const trial = await executeTrial(task, arm, config, trialId, generate, options.signal);
      experiment.trials.push(trial);
      options.onProgress?.({
        type: "progress",
        completed: experiment.trials.length,
        total,
        caseId: task.id,
        armId: arm.id,
      });
    }
  }
  return experiment;
}

export const demoRequest: RunRequest = {
  name: "多轮商品选型 · 工具对照",
  split: "dev",
  models: ["specagent/lab-sim-fast", "specagent/lab-sim-balanced"],
  strategies: ["original", "strict"],
  providerConfig: { provider: "lab_sim", apiKey: "" },
  judgeModel: "specagent/lab-sim-auditor",
};
let demo: Promise<Experiment> | undefined;
export function demoExperiment() {
  return (demo ??= runExperiment(
    {
      ...demoRequest,
      name: "多轮商品选型 · 工具复测",
      split: "holdout",
    },
    { demo: true },
  ));
}
