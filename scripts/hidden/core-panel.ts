import { join } from "node:path";
import { getProbes } from "../../src/lib/suite/dataset";
import { messagesFor } from "../../src/lib/suite/protocol";
import { hash, root } from "./plan";
import { extraArms, vendorGrid } from "./roster";
export function corePanel() {
  const arms = extraArms.filter((a) => vendorGrid.flat().includes(a.id));
  const tasks = (["zh", "en"] as const).flatMap((lang) =>
    getProbes(lang)
      .filter((p) => p.turn === 10 && p.variant === "main")
      .map((probe) => ({ id: lang + "-" + probe.id, lang, probe })),
  );
  if (
    tasks.length !== 60 ||
    arms.length !== 4 ||
    new Set(tasks.map((x) => x.probe.taskId)).size !== 30
  )
    throw Error("Expected 30 matched tasks");
  const prompt = (t: (typeof tasks)[number]) => messagesFor(t.probe, t.lang);
  // Unlike the bundle test there is no global price optimum. Only accept a real in-budget catalog ID.
  const keep = (t: (typeof tasks)[number], a: string) =>
    t.probe.catalog.some((item) => item.sku === a.trim() && item.price <= t.probe.target.maxPrice);
  const datasetHash = hash([
    "core30-turn10-price-v1",
    arms,
    tasks.map((t) => [t.id, prompt(t), t.probe.validSkus]),
  ]);
  return { tasks, prompt, keep, arms, datasetHash, log: join(root, "core30-vendors.jsonl") };
}
