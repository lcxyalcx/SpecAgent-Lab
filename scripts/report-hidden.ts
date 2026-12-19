import { readFile } from "node:fs/promises";
import { readFrontier } from "../src/lib/suite/current-record";
import { recompute } from "./hidden/report";
import { coreReport } from "./hidden/core-report";

// Compare the previous leaders on the last change only. This describes the
// two panels without treating different tasks as paired or pooling their ranks.
async function main() {
  const source = recompute();
  coreReport();
  const panels = await Promise.all(
    (["zh", "en"] as const).map(async (lang) => {
      const raw = await readFile("public/benchmark/frontier-" + lang + ".json", "utf8");
      return readFrontier(JSON.parse(raw), lang);
    }),
  );
  const count = (left: Map<string, boolean>, right: Map<string, boolean>) => {
    if (left.size !== right.size || [...left.keys()].some((id) => !right.has(id)))
      throw Error("Panel mismatch");
    return [...left].filter(([id, pass]) => pass !== right.get(id)).length;
  };
  for (const prefix of ["", "luna+"]) {
    const sol = prefix + "gpt-6.2-sol",
      astra = prefix + "gpt-6.3-astra";
    const past = panels.map((runs) => {
      const final = (id: string) =>
        new Map(
          runs
            .find((r) => r.live.id === id)!
            .pairs.filter((p) => p.probe.variant === "contrast")
            .map((p) => [p.probe.id, p.large.pass]),
        );
      return count(final(sol), final(astra));
    });
    const current = Array.from({ length: source.repeats }, (_, i) => {
      const final = (arm: string) =>
        new Map(
          source.decisions
            .filter((d) => d.arm === arm && d.repeat === i + 1)
            .map((d) => [d.task, d.pass]),
        );
      return count(final(sol), final(astra));
    });
    console.log(
      sol,
      "vs",
      astra,
      "splits on last change · Frontier 32 (ZH, EN) /32",
      past,
      "Frontier 100 per run /100",
      current,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
