import { parseArgs } from "node:util";
import { runExperiment, demoRequest } from "../src/lib/assessment/run";
import { experimentStore } from "../src/lib/assessment/store";
import { compare, summarize } from "../src/lib/assessment/stats";
import { runRequest } from "../src/lib/assessment/protocol";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    provider: { type: "string", default: "lab_sim" },
    split: { type: "string", default: "dev" },
    models: { type: "string" },
    cases: { type: "string" },
    strategies: { type: "string", default: "original,strict" },
    judge: { type: "string" },
    prices: { type: "string" },
    name: { type: "string" },
    save: { type: "boolean" },
    help: { type: "boolean" },
  },
});

async function main() {
  if (values.help) {
    console.log(
      "pnpm eval --split dev|holdout [--cases ID,ID] [--models MODEL,MODEL] [--strategies original,strict] [--provider lab_sim|openai|siliconflow] [--judge MODEL] [--prices JSON] [--name NAME] [--save]",
    );
    return;
  }
  const local = values.provider === "lab_sim";
  const silicon = values.provider === "siliconflow";
  if (!local && !values.models) throw new Error("远程评测必须显式指定 --models。");
  const input = runRequest.safeParse({
    name: values.name ?? "CLI · " + values.split,
    split: values.split,
    models: values.models?.split(",") ?? demoRequest.models,
    strategies: values.strategies.split(","),
    caseIds: values.cases?.split(","),
    judgeModel: values.judge ?? (local ? demoRequest.judgeModel : undefined),
    prices: values.prices && JSON.parse(values.prices),
    providerConfig: {
      provider: values.provider,
      apiKey: local ? "" : silicon ? process.env.SILICONFLOW_API_KEY : process.env.OPENAI_API_KEY,
      baseURL: local
        ? undefined
        : silicon
          ? process.env.SILICONFLOW_BASE_URL
          : process.env.OPENAI_BASE_URL,
    },
  });
  if (!input.success) throw new Error("实验参数或模型凭证无效。请检查 --help 和环境配置。");
  const exp = await runExperiment(input.data);
  if (values.save) await experimentStore().save(exp);
  console.log(
    "Provider",
    exp.provider,
    "·",
    exp.datasetVersion,
    "·",
    exp.graderVersion,
    "·",
    exp.split,
  );
  console.log(
    exp.caseIds.length,
    "cases /",
    exp.trials.length,
    "trials /",
    exp.trials.reduce((s, t) => s + t.turns.length, 0),
    "turns",
  );
  console.table(
    exp.arms.map((a) => {
      const s = summarize(exp, a.id);
      return {
        model: a.model,
        tool: a.strategy,
        pass: s.passed + "/" + s.total,
        errors: s.errors,
        p50: s.p50,
        p95: s.p95,
        successCostUSD: s.costPerSuccess,
        avgTokens: s.avgTokens,
      };
    }),
  );
  for (const a of exp.arms.filter((a) => a.strategy === "original")) {
    const b = exp.arms.find((b) => b.model === a.model && b.strategy === "strict");
    if (!b) continue;
    const c = compare(exp, a.id, b.id);
    console.log(
      a.model,
      "strict - original",
      (100 * c.delta).toFixed(1) + " pp",
      "fixed",
      c.fixed.join(",") || "—",
      "regressed",
      c.regressed.join(",") || "—",
      "·",
      c.reason,
    );
  }
  if (values.save) console.log("Saved", exp.id);
  const failed = exp.trials.filter((t) => t.error || t.judgeError);
  if (failed.length) {
    console.error(failed.length, "条轨迹执行或评审异常。", failed[0].error ?? failed[0].judgeError);
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof SyntaxError
      ? "无效的价格 JSON"
      : error instanceof Error
        ? error.message
        : "实验失败",
  );
  process.exitCode = 1;
});
