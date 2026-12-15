import type { BenchmarkRunnerResult } from "@/lib/benchmark/runner";

export type BenchmarkVerificationStatus = "PASS" | "PARTIAL" | "FAIL";

export type BenchmarkVerificationSummary = {
  status: BenchmarkVerificationStatus;
  title: string;
  message: string;
  tone: "default" | "secondary" | "destructive";
};

export function summarizeBenchmarkVerification(
  input: Pick<BenchmarkRunnerResult, "provider" | "benchmarkId" | "results" | "aggregates">,
): BenchmarkVerificationSummary {
  const { provider, benchmarkId, results, aggregates } = input;
  const baseline = aggregates.find(row => row.mode === "baseline");
  const spec = aggregates.find(row => row.mode === "draft_verifier");
  const taskIds = new Set(results.map(row => row.taskId));
  const incomplete = !benchmarkId || !taskIds.size || aggregates.length !== 2 ||
    !baseline || !spec || baseline.runCount !== taskIds.size || spec.runCount !== taskIds.size ||
    results.length !== taskIds.size * 2 ||
    results.some(row => row.provider !== provider || row.benchmarkId !== benchmarkId ||
      row.status !== "succeeded" || !row.outputText.trim() || !row.turnCount ||
      row.turnCount !== row.turnTraces.length ||
      row.turnTraces.some(turn => turn.status !== "succeeded" || !turn.assistantResponse.trim())) ||
    [...taskIds].some(id => {
      const pair = results.filter(row => row.taskId === id);
      return pair.length !== 2 || pair[0].mode === pair[1].mode ||
        pair[0].turnCount !== pair[1].turnCount ||
        pair[0].turnTraces.some((turn, index) => turn.userPrompt !== pair[1].turnTraces[index]?.userPrompt);
    });

  if (incomplete || !baseline || !spec) {
    return {
      status: "FAIL", tone: "destructive", title: "对照不完整",
      message: "需要同一批次、同一提供商、逐题逐轮配对且执行成功的两种模式。请检查失败记录和所选模式。",
    };
  }
  if (provider === "lab_sim") {
    return {
      status: "PARTIAL", tone: "secondary", title: "本地模拟流程已完成",
      message: "时延、用量和费用由模拟公式生成。这里只检查多轮流程，无法据此判断真实推理是否加速。",
    };
  }
  if (results.some(row => row.metrics.evaluationMethod !== "llm_judge" ||
    row.metrics.evaluationFallback || row.metrics.workflowFallbacks.length || row.toolErrorCount)) {
    return {
      status: "PARTIAL", tone: "default", title: "仅作探索性对照",
      message: "存在启发式评分、回退或工具报错。请核对各条记录后再解释质量与速度差异。",
    };
  }
  if (baseline.averageLatencyMs > spec.averageLatencyMs &&
      baseline.averageTurnLatencyMs > spec.averageTurnLatencyMs &&
      spec.averageTaskSuccessScore >= baseline.averageTaskSuccessScore - 0.03) {
    return {
      status: "PASS", tone: "secondary", title: "本批次达到对照条件",
      message: "本批次草稿加校验的平均总时延与单轮时延均较低，平均评分下降不超过 3 个百分点。单批结果不能说明稳定加速。",
    };
  }
  return {
    status: "PARTIAL", tone: "default", title: "本批次未达到对照条件",
    message: "尚未同时观察到总时延和单轮时延下降、平均评分下降不超过 3 个百分点。",
  };
}
