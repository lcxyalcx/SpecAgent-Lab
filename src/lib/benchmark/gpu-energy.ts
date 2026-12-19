export type PowerSample = { at: number; watts: number };
export type InferenceWindow = { mode: string; taskId: string; start: number; end: number };

/**
 * Device-wide gross energy during the measured inference windows. Sample
 * intervals may jitter, so integrate over time. Never bridge a judge call
 * or treat missing telemetry as zero consumption.
 */
export function gpuEnergy(windows: InferenceWindow[], samples: PowerSample[]) {
  const maxGapMs = 600;
  function integrate({ start, end }: InferenceWindow) {
    const points = samples.filter(p => p.at >= start && p.at <= end);
    if (end <= start || points.length < 2 ||
        points[0].at - start > maxGapMs || end - points[points.length - 1].at > maxGapMs) return null;
    // Hold the first/last readings over the small unsampled edge intervals.
    let wattMs = (points[0].at - start) * points[0].watts;
    for (const [i, point] of points.entries()) {
      if (!Number.isFinite(point.watts) || point.watts < 0) return null;
      if (!i) continue;
      const prev = points[i - 1];
      const delta = point.at - prev.at;
      if (delta < 0 || delta > maxGapMs) return null;
      wattMs += delta * (point.watts + prev.watts) / 2;
    }
    const last = points[points.length - 1];
    return (wattMs + (end - last.at) * last.watts) / 3_600_000;
  }
  const tasks = windows.map(w => ({ taskId: w.taskId, mode: w.mode, wh: integrate(w) }));
  const sum = (mode: string) => {
    const rows = tasks.filter(t => t.mode === mode);
    return !rows.length || rows.some(t => t.wh === null) ? null
      : rows.reduce((s, t) => s + (t.wh ?? 0), 0);
  };
  return { baselineWh: sum("baseline"), draftVerifierWh: sum("draft_verifier"), tasks };
}
