import { translate, type Locale } from "@/lib/locale";
import type { BenchmarkRunnerResult } from "@/lib/benchmark/runner";

export type BenchmarkVerificationStatus = "PASS" | "PARTIAL" | "FAIL";

export type BenchmarkVerificationSummary = {
  status: BenchmarkVerificationStatus;
  title: string;
  message: string;
  tone: "default" | "secondary" | "destructive";
};

export function summarizeBenchmarkVerification(
  input: Pick<BenchmarkRunnerResult, "provider" | "benchmarkId" | "results" | "aggregates"> & {
    locale?: Locale;
  },
  locale: Locale = input.locale ?? "en",
): BenchmarkVerificationSummary {
  const t = translate(locale);
  const { provider, benchmarkId, results, aggregates } = input;
  const baseline = aggregates.find((row) => row.mode === "baseline");
  const spec = aggregates.find((row) => row.mode === "draft_verifier");
  const taskIds = new Set(results.map((row) => row.taskId));
  const incomplete =
    !benchmarkId ||
    !taskIds.size ||
    aggregates.length !== 2 ||
    !baseline ||
    !spec ||
    baseline.runCount !== taskIds.size ||
    spec.runCount !== taskIds.size ||
    results.length !== taskIds.size * 2 ||
    results.some(
      (row) =>
        row.provider !== provider ||
        row.benchmarkId !== benchmarkId ||
        row.status !== "succeeded" ||
        !row.outputText.trim() ||
        !row.turnCount ||
        row.turnCount !== row.turnTraces.length ||
        row.turnTraces.some(
          (turn) => turn.status !== "succeeded" || !turn.assistantResponse.trim(),
        ),
    ) ||
    [...taskIds].some((id) => {
      const pair = results.filter((row) => row.taskId === id);
      return (
        pair.length !== 2 ||
        pair[0].mode === pair[1].mode ||
        pair[0].turnCount !== pair[1].turnCount ||
        pair[0].turnTraces.some(
          (turn, index) => turn.userPrompt !== pair[1].turnTraces[index]?.userPrompt,
        )
      );
    });

  if (incomplete || !baseline || !spec) {
    return {
      status: "FAIL",
      tone: "destructive",
      title: t("Incomplete comparison", "对照不完整"),
      message: t(
        "Both workflows must finish every turn for the same tasks in one batch with a single provider. Check the selected workflows and any failed runs.",
        "同一批次须使用同一服务商，两种工作流都要完成每道题的全部对话。请检查工作流选择和失败记录。",
      ),
    };
  }
  if (provider === "lab_sim") {
    return {
      status: "PARTIAL",
      tone: "secondary",
      title: t("Workflow check complete", "流程检查完成"),
      message: t(
        "Measure latency on a live provider before drawing conclusions about speed.",
        "如需比较速度，请在远程模型服务上测量时延。",
      ),
    };
  }
  if (
    results.some(
      (row) =>
        row.metrics.evaluationMethod !== "llm_judge" ||
        row.metrics.evaluationFallback ||
        row.metrics.workflowFallbacks.length ||
        row.toolErrorCount,
    )
  ) {
    return {
      status: "PARTIAL",
      tone: "default",
      title: t("Review the evidence", "需复核评分或工具调用"),
      message: t(
        "Check the runs for rule-based scores, fallback behavior or tool errors before comparing quality and speed.",
        "请先检查规则评分、回退记录和工具错误，再比较质量与速度。",
      ),
    };
  }
  if (
    baseline.averageLatencyMs > spec.averageLatencyMs &&
    baseline.averageTurnLatencyMs > spec.averageTurnLatencyMs &&
    spec.averageTaskSuccessScore >= baseline.averageTaskSuccessScore - 0.03
  ) {
    return {
      status: "PASS",
      tone: "secondary",
      title: t("Comparison criteria met", "达到对照标准"),
      message: t(
        "Draft and verify cut average latency per run and per turn, with at most a three-point drop in mean score. Repeat the test to check consistency.",
        "草稿加校验降低了每次运行和每轮的平均时延，平均得分降幅未超过 3 个百分点。可再运行几次验证稳定性。",
      ),
    };
  }
  return {
    status: "PARTIAL",
    tone: "default",
    title: t("Comparison criteria unmet", "未达到对照标准"),
    message: t(
      "Draft and verify must reduce average latency per run and per turn while keeping the mean score within three percentage points of the baseline or higher.",
      "草稿加校验的平均总时延和每轮时延都需要下降，且平均得分相较单代理最多下降 3 个百分点。",
    ),
  };
}
