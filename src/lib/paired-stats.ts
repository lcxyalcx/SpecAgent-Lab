export function percentile(sorted: number[], p: number) {
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? 0;
}

// Pair-resample whole scenarios, never individual turns. A fixed seed
// makes refreshing a report reproduce the identical percentile interval.
export function pairedInterval(diffs: number[]): [number, number] {
  if (!diffs.length) return [0, 0];
  let state = 0x18c64;
  const samples = Array.from({ length: 2000 }, () => {
    let sum = 0;
    for (let i = 0; i < diffs.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      sum += diffs[Math.floor((state / 4294967296) * diffs.length)];
    }
    return sum / diffs.length;
  }).sort((a, b) => a - b);
  return [percentile(samples, 0.025), percentile(samples, 0.975)];
}
