import type { ReportRun } from "@/lib/dashboard/types";

export function sameExperiment(a: ReportRun, b: ReportRun) {
  const x = a.modelProfile,
    y = b.modelProfile;
  return (
    a.provider === b.provider &&
    a.benchmarkId === b.benchmarkId &&
    a.locale === b.locale &&
    a.routingPolicy === b.routingPolicy &&
    a.routerVersion === b.routerVersion &&
    a.qualityGate === b.qualityGate &&
    a.capabilityRouting === b.capabilityRouting &&
    a.toolPolicy === b.toolPolicy &&
    x &&
    y &&
    x.baseline === y.baseline &&
    x.draft === y.draft &&
    x.verifier === y.verifier &&
    x.judge === y.judge
  );
}
