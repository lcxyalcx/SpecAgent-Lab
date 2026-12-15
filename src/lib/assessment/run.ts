import { createHash, randomUUID } from "node:crypto";
import { casesFor } from "./cases";
import { catalog, tagLabels, categoryLabels, zhTagLabels, zhCategoryLabels } from "./catalog";
import { executeTrial, remoteGenerator, type Generate } from "./execution";
import { runRequest, type ValidRun } from "./protocol";
import type { Experiment, Locale, RunEvent, RunRequest } from "./types";

function fingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

function versions(locale: Locale) {
  const tags = locale === "zh" ? zhTagLabels : tagLabels;
  const categories = locale === "zh" ? zhCategoryLabels : categoryLabels;
  return {
    datasetVersion:
      "3.0-" + locale + "-" + fingerprint([casesFor(locale), catalog, tags, categories]),
    graderVersion: "rules-3.0-" + locale,
    protocolVersion: "catalog-3.0-" + locale,
  };
}

export const versionsByLocale = { en: versions("en"), zh: versions("zh") };
export const { datasetVersion, graderVersion, protocolVersion } = versionsByLocale.en;

export function demoId(locale: Locale = "en") {
  return locale === "zh" ? "demo-zh" : "demo";
}

export function selectTasks(config: ValidRun) {
  const data = casesFor(config.locale).filter(
    (t) => t.split === config.split && (!config.caseIds || config.caseIds.includes(t.id)),
  );
  if (!data.length || (config.caseIds && data.length !== config.caseIds.length)) {
    throw new Error(
      config.locale === "zh"
        ? "有任务不存在或不属于当前题集。"
        : "One or more tasks are missing or belong to a different split.",
    );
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
  const { locale } = config;
  const id = options.demo ? demoId(locale) : randomUUID();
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
    locale,
    ...versionsByLocale[locale],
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
      const trialId = fingerprint([id, experiment.datasetVersion, task.id, arm.id]);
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
  name: "Shopping assistant · Search comparison",
  split: "dev",
  models: ["specagent/lab-sim-fast", "specagent/lab-sim-balanced"],
  strategies: ["original", "strict"],
  providerConfig: { provider: "lab_sim", apiKey: "" },
  judgeModel: "specagent/lab-sim-auditor",
};
const demos: Partial<Record<Locale, Promise<Experiment>>> = {};
export function demoExperiment(locale: Locale = "en") {
  return (demos[locale] ??= runExperiment(
    {
      ...demoRequest,
      locale,
      name: locale === "zh" ? "购物助手" : "Shopping assistant",
      split: "holdout",
    },
    { demo: true },
  ));
}
