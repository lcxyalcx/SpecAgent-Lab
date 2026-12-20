import { panel } from "./adaptive/panel";
import { start } from "./adaptive/collect";

if (process.argv[2] === "--export") {
  const p = panel(true);
  console.log(p.version, p.tasks.length, p.settings.arms.length, p.datasetHash);
} else if (process.argv[2] === "--collect") {
  start().catch((e) => {
    console.error("Route collection paused", e instanceof Error ? e.message.slice(0, 120) : "");
    process.exitCode = 1;
  });
} else throw Error("Specify --export or --collect");
