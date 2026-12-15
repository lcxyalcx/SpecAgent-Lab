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
    locale: { type: "string", default: "en" },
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

const zh = values.locale === "zh";
const split = zh ? (values.split === "dev" ? "开发集" : "留出集") : values.split;

async function main() {
  if (values.help) {
    console.log(
      "pnpm run eval --split dev|holdout [--locale en|zh] [--cases ID,ID] [--models MODEL,MODEL] [--strategies original,strict] [--provider lab_sim|openai|siliconflow] [--judge MODEL] [--prices JSON] [--name NAME] [--save]",
    );
    return;
  }
  const local = values.provider === "lab_sim";
  const silicon = values.provider === "siliconflow";
  if (!local && !values.models)
    throw new Error(
      zh ? "调用远程服务前，请用 --models 指定模型。" : "Set --models to run a remote evaluation.",
    );
  const input = runRequest.safeParse({
    name: values.name ?? "CLI · " + split,
    locale: values.locale,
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
  if (!input.success)
    throw new Error(
      zh
        ? "参数或凭据有误，请检查 --help 和环境变量。"
        : "Invalid options or credentials. Check --help and your environment.",
    );
  const exp = await runExperiment(input.data);
  if (values.save) await experimentStore().save(exp);
  console.log(
    zh ? "服务" : "Provider",
    exp.provider,
    "·",
    exp.datasetVersion,
    "·",
    exp.graderVersion,
    "·",
    exp.protocolVersion,
    "·",
    split,
  );
  console.log(
    exp.caseIds.length,
    zh ? "项任务 /" : "cases /",
    exp.trials.length,
    zh ? "段会话 /" : "trials /",
    exp.trials.reduce((s, t) => s + t.turns.length, 0),
    zh ? "轮" : "turns",
  );
  console.table(
    exp.arms.map((a) => {
      const s = summarize(exp, a.id);
      return {
        [zh ? "模型" : "model"]: a.model,
        [zh ? "检索" : "tool"]: zh ? (a.strategy === "original" ? "原版" : "严格") : a.strategy,
        [zh ? "通过" : "pass"]: s.passed + "/" + s.total,
        [zh ? "错误" : "errors"]: s.errors,
        p50: s.p50,
        p95: s.p95,
        [zh ? "每次成功成本（美元）" : "successCostUSD"]: s.costPerSuccess,
        [zh ? "平均用量（token）" : "avgTokens"]: s.avgTokens,
      };
    }),
  );
  for (const a of exp.arms.filter((a) => a.strategy === "original")) {
    const b = exp.arms.find((b) => b.model === a.model && b.strategy === "strict");
    if (!b) continue;
    const c = compare(exp, a.id, b.id);
    console.log(
      a.model,
      zh ? "严格 - 原版" : "strict - original",
      (100 * c.delta).toFixed(1) + (zh ? " 个百分点" : " pp"),
      zh ? "修复" : "fixed",
      c.fixed.join(",") || "—",
      zh ? "退化" : "regressed",
      c.regressed.join(",") || "—",
      "·",
      c.reason,
    );
  }
  if (values.save) console.log(zh ? "已保存" : "Saved", exp.id);
  const failed = exp.trials.filter((t) => t.error || t.judgeError);
  if (failed.length) {
    console.error(
      failed.length,
      zh ? "次运行或评审失败。" : "runs or reviews failed.",
      failed[0].error ?? failed[0].judgeError,
    );
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof SyntaxError
      ? zh
        ? "价格配置需要有效的 JSON。"
        : "Invalid JSON for prices"
      : error instanceof Error
        ? error.message
        : zh
          ? "实验运行失败。"
          : "Experiment failed",
  );
  process.exitCode = 1;
});
