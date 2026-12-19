import { collectPanel } from "./para";
import { corePanel } from "./core-panel";
collectPanel(corePanel()).catch(() => {
  console.error("Core collection paused");
  process.exitCode = 1;
});
