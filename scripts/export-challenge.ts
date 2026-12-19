import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getChallenges } from "../src/lib/suite/challenge";
import { cap } from "../src/lib/suite/current";
import { datasetFingerprint, goldRow, messagesFor } from "../src/lib/suite/protocol";

async function main() {
  for (const locale of ["zh", "en"] as const) {
    const probes = getChallenges(locale);
    const inputs = probes.map((p) => ({
      id: p.id,
      messages: messagesFor(p, locale),
      reasoning_effort: "low",
      max_completion_tokens: cap,
      store: false,
    }));
    const gold = probes.map((p) => {
      const { quantity, deadline, fastest, either, exclude } = p.checkout!;
      return { ...goldRow(p), order: { quantity, deadline, fastest, either, exclude } };
    });
    for (const [kind, rows] of [
      ["inputs", inputs],
      ["gold", gold],
    ] as const) {
      await writeFile(
        join("public", "benchmark", "challenge-" + kind + "-" + locale + ".jsonl"),
        rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
      );
    }
    console.log(
      locale,
      probes.length,
      "Challenge 30 prompts and references",
      await datasetFingerprint(probes, locale),
    );
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
