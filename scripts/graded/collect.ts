import { mkdirSync } from "node:fs";
import { collectPanel } from "../hidden/para";
import { directory, panel } from "./panel";
import { checkedPanel, exportTasks } from "./manifest";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw Error("Specify --export, --pilot or --collect");
  if (args[0] === "--export") return exportTasks();
  if (args[0] !== "--pilot" && args[0] !== "--collect") throw Error("Unknown collection mode");
  const p = args[0] === "--pilot" ? panel(true) : checkedPanel();
  mkdirSync(directory, { recursive: true });
  await collectPanel(p);
}
main().catch((e: unknown) => {
  console.error(
    "Graded collection stopped.",
    e instanceof Error ? e.message.slice(0, 180) : "Check the panel",
  );
  process.exitCode = 1;
});
