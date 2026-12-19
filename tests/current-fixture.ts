import { arms, cap, policyVersion, protocol } from "../src/lib/suite/current";
import type { CurrentFile } from "../src/lib/suite/current-record";
import { getProbes } from "../src/lib/suite/dataset";
import { datasetFingerprint, datasetVersion } from "../src/lib/suite/protocol";

/** Deliberately expensive contrasts expose leaks into the main-turn metrics. */
export async function currentFixture(locale: "en" | "zh"): Promise<CurrentFile> {
  const probes = getProbes(locale);
  return {
    datasetVersion,
    datasetHash: await datasetFingerprint(probes, locale),
    protocolVersion: protocol,
    policyVersion,
    locale,
    createdAt: "2026-12-19T10:00:00.000Z",
    reasoning: "low",
    maxTokens: cap,
    runs: arms.map(({ id, models }) => ({
      id,
      models: [...models],
      rows: probes.map((probe) => {
        const correct = probe.validSkus[0] ?? "NONE";
        const contrast = probe.variant === "contrast";
        // Each team uses one listed SKU on turns 1–5, even when no item qualifies.
        const earlyTeam = probe.turn <= 5 && models.length === 2;
        const calls = (earlyTeam ? models.slice(0, 1) : models).map((model, i) => ({
          model,
          ms: (i + 1) * 10,
          answer: earlyTeam ? probe.validSkus[0] ?? probe.catalog[0].sku : correct,
          inputTokens: contrast ? 10_000 : 100,
          outputTokens: 20,
          finish: "stop" as const,
        }));
        return { id: probe.id, ms: contrast ? 10_000 : calls.length === 1 ? 17 : 37, calls };
      }),
    })),
  };
}
