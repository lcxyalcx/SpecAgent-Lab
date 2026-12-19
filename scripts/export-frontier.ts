import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getFrontier } from "../src/lib/suite/frontier";
import { datasetFingerprint, goldRow, inputRow } from "../src/lib/suite/protocol";

async function main() {
  for (const locale of ["zh", "en"] as const) {
    const probes = getFrontier(locale);
    for (const [kind, rows] of [
      ["inputs", probes.map((probe) => inputRow(probe, locale))],
      ["gold", probes.map(goldRow)],
    ] as const) {
      await writeFile(
        join("public", "benchmark", "frontier-" + kind + "-" + locale + ".jsonl"),
        rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
      );
    }
    console.log(
      locale,
      probes.length,
      "Frontier 32 probes",
      await datasetFingerprint(probes, locale),
    );
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
