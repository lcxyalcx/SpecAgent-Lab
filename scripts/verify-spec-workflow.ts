import { runBenchmark, type BenchmarkMode, type BenchmarkModelProfile } from "../src/lib/benchmark/runner";
import { getAiProvider } from "../src/lib/ai/provider";
import type { ApiProviderConfigInput } from "../src/lib/ai/config";
import { summarizeBenchmarkVerification } from "../src/lib/benchmark/verification";

type CliOptions = {
  providerConfig: ApiProviderConfigInput;
  taskIds: string[];
  modes: BenchmarkMode[];
  useLlmJudge: boolean;
  persistRuns: boolean;
  modelProfile?: Partial<BenchmarkModelProfile>;
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const provider = getAiProvider(options.providerConfig);

  console.log("Spec workflow verification");
  console.log(`Provider: ${provider}`);
  console.log(`Tasks: ${options.taskIds.join(", ")}`);
  console.log(`Modes: ${options.modes.join(", ")}`);
  console.log(`LLM judge: ${options.useLlmJudge ? "on" : "off"}`);
  if (options.modelProfile) {
    console.log(`Model overrides: ${JSON.stringify(options.modelProfile)}`);
  }
  console.log("");

  const result = await runBenchmark({
    taskIds: options.taskIds,
    modes: options.modes,
    useLlmJudge: options.useLlmJudge,
    providerConfig: options.providerConfig,
    persistRuns: options.persistRuns,
    modelProfile: options.modelProfile,
  });

  const verification = summarizeBenchmarkVerification({
    provider,
    aggregates: result.aggregates,
    results: result.results,
  });

  console.log(`Verification: ${verification.status}`);
  console.log(verification.message);
  console.log("");

  console.log("Aggregate metrics");
  for (const row of result.aggregates) {
    console.log(
      [
        `- ${row.mode}`,
        `total=${row.averageLatencyMs}ms`,
        `perTurn=${row.averageTurnLatencyMs}ms`,
        `turnTokens=${row.averageTurnTokens}`,
        `compression=${formatPercent(row.averageCompressionRatio)}`,
        `escalation=${formatPercent(row.verifierEscalationRate)}`,
        `success=${formatPercent(row.averageTaskSuccessScore)}`,
        `draftAccept=${formatPercent(row.draftAcceptanceRate)}`,
      ].join(" | "),
    );
  }
  console.log("");

  console.log("Per-task metrics");
  for (const row of result.results) {
    console.log(
      [
        `- ${row.taskId}`,
        row.mode,
        `turns=${row.turnCount}`,
        `total=${row.metrics.latencyMs}ms`,
        `perTurn=${row.metrics.averageTurnLatencyMs}ms`,
        `compression=${formatPercent(row.metrics.averageCompressionRatio)}`,
        `escalation=${formatPercent(row.metrics.verifierEscalationRate)}`,
        `success=${formatPercent(row.metrics.taskSuccessScore)}`,
      ].join(" | "),
    );
  }
  console.log("");

  console.log(`Benchmark id: ${result.benchmarkId}`);
  console.log(
    `Storage: ${result.storage.target}${result.persistenceIssue ? ` (${result.persistenceIssue})` : ""}`,
  );

  if (verification.status === "FAIL") {
    process.exitCode = 1;
  }
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    providerConfig: { provider: "lab_sim", apiKey: "" },
    taskIds: [
      "travel-japan-family-rail",
      "travel-pet-friendly-weekend",
      "prd-self-service-returns",
    ],
    modes: ["baseline", "draft_verifier"],
    useLlmJudge: false,
    persistRuns: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];

    if (arg === "--provider" && next) {
      options.providerConfig = {
        ...options.providerConfig,
        provider: next as NonNullable<ApiProviderConfigInput>["provider"],
      };
      index += 1;
      continue;
    }

    if (arg === "--api-key" && next) {
      options.providerConfig = {
        ...options.providerConfig,
        apiKey: next,
      };
      index += 1;
      continue;
    }

    if (arg === "--base-url" && next) {
      options.providerConfig = {
        ...options.providerConfig,
        baseURL: next,
      };
      index += 1;
      continue;
    }

    if (arg === "--tasks" && next) {
      options.taskIds = next
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      index += 1;
      continue;
    }

    if (arg === "--modes" && next) {
      options.modes = next
        .split(",")
        .map((value) => value.trim())
        .filter((value): value is BenchmarkMode => value === "baseline" || value === "draft_verifier");
      index += 1;
      continue;
    }

    if (arg === "--llm-judge") {
      options.useLlmJudge = true;
      continue;
    }

    if (arg === "--persist") {
      options.persistRuns = true;
      continue;
    }

    if (arg === "--baseline-model" && next) {
      options.modelProfile = { ...options.modelProfile, baseline: next };
      index += 1;
      continue;
    }

    if (arg === "--draft-model" && next) {
      options.modelProfile = { ...options.modelProfile, draft: next };
      index += 1;
      continue;
    }

    if (arg === "--verifier-model" && next) {
      options.modelProfile = { ...options.modelProfile, verifier: next };
      index += 1;
      continue;
    }

    if (arg === "--judge-model" && next) {
      options.modelProfile = { ...options.modelProfile, judge: next };
      index += 1;
      continue;
    }
  }

  return options;
}
function formatPercent(value: number | null) {
  return value == null ? "-" : `${Math.round(value * 100)}%`;
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Verification failed: ${message}`);
  process.exitCode = 1;
});
