import type { AiProvider } from "@/lib/ai/catalog";

export type BenchmarkVerificationMode = "baseline" | "draft_verifier";

export type BenchmarkVerificationStatus = "PASS" | "PARTIAL" | "FAIL";

export type BenchmarkVerificationTone = "default" | "secondary" | "destructive";

export type BenchmarkVerificationAggregate = {
  mode: BenchmarkVerificationMode;
  averageLatencyMs: number;
  averageTurnLatencyMs: number;
  averageCompressionRatio: number | null;
  verifierEscalationRate: number | null;
  averageTaskSuccessScore: number;
  draftAcceptanceRate: number | null;
};

export type BenchmarkVerificationRow = {
  taskId: string;
  mode: BenchmarkVerificationMode;
  status: "succeeded" | "failed";
  error: string | null;
};

export type BenchmarkVerificationSummary = {
  status: BenchmarkVerificationStatus;
  title: string;
  message: string;
  tone: BenchmarkVerificationTone;
};

export function summarizeBenchmarkVerification(input: {
  provider: AiProvider;
  aggregates: BenchmarkVerificationAggregate[];
  results: BenchmarkVerificationRow[];
}): BenchmarkVerificationSummary {
  const baseline = input.aggregates.find((aggregate) => aggregate.mode === "baseline");
  const spec = input.aggregates.find((aggregate) => aggregate.mode === "draft_verifier");

  if (!baseline || !spec) {
    return {
      status: "FAIL",
      title: "Verification incomplete",
      message:
        "The current result set does not include both baseline and draft_verifier rows, so acceleration cannot be judged yet.",
      tone: "destructive",
    };
  }

  const failedRows = input.results.filter((row) => row.status !== "succeeded");
  if (failedRows.length > 0) {
    const sample = failedRows
      .slice(0, 2)
      .map((row) => `${row.taskId}/${row.mode}${row.error ? `: ${row.error}` : ""}`)
      .join("; ");

    return {
      status: "FAIL",
      title: "Acceleration unproven",
      message: `One or more benchmark runs failed, so this comparison cannot count as acceleration evidence. Sample: ${sample}`,
      tone: "destructive",
    };
  }

  const totalLatencyGain = baseline.averageLatencyMs - spec.averageLatencyMs;
  const perTurnLatencyGain = baseline.averageTurnLatencyMs - spec.averageTurnLatencyMs;
  const qualityDelta = spec.averageTaskSuccessScore - baseline.averageTaskSuccessScore;
  const hasCompression = spec.averageCompressionRatio != null && spec.averageCompressionRatio < 1;
  const hasEscalationSignal = spec.verifierEscalationRate != null;

  if (input.provider === "lab_sim") {
    if (totalLatencyGain > 0 && perTurnLatencyGain > 0 && hasCompression && hasEscalationSignal) {
      return {
        status: "PASS",
        title: "Local mechanism verified",
        message:
          "Multi-turn execution, working-memory compression, and verifier escalation all behaved as expected. This is strong mechanism evidence, but it is still not the same as real-provider acceleration proof.",
        tone: "secondary",
      };
    }

    return {
      status: "FAIL",
      title: "Local mechanism not yet verified",
      message:
        "The lab_sim comparison did not show the expected combination of lower latency plus compression or escalation signals, so the local workflow evidence is still incomplete.",
      tone: "destructive",
    };
  }

  if (totalLatencyGain > 0 && perTurnLatencyGain > 0 && qualityDelta >= -0.03) {
    return {
      status: "PASS",
      title: "Remote evidence established",
      message:
        "The remote-provider run is faster than baseline without a material task-success regression. This is the strongest available evidence of real workflow acceleration.",
      tone: "secondary",
    };
  }

  if (hasCompression || hasEscalationSignal) {
    return {
      status: "PARTIAL",
      title: "Remote run completed but acceleration is unproven",
      message:
        "The draft/verifier workflow executed on a real provider, but the current result does not yet show a strong enough latency and quality win to count as proof.",
      tone: "default",
    };
  }

  return {
    status: "FAIL",
    title: "Remote evidence not established",
    message:
      "The remote-provider comparison did not show compression, escalation, or latency gains, so real acceleration is still unproven.",
    tone: "destructive",
  };
}
