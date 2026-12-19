import { setTimeout as pause } from "node:timers/promises";
import { credential } from "./openai-credential";
import { CollectionBudget, measureCurrent } from "./measure-current";

async function waitForApi() {
  for (let check = 0; check < 8; check++) {
    try {
      const r = await fetch("https://api.openai.com/v1/models", {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (r.status === 401 || r.ok) return;
    } catch {
      /* Public readiness probe. Never send a credential on this request. */
    }
    if (check < 7) await pause(15000);
  }
  throw new Error("API unavailable");
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  if (args.some((arg) => arg !== "--challenge")) throw new Error("Invalid collection option");
  const budget = new CollectionBudget(args.includes("--challenge") ? "challenge" : "current");
  const key = await credential();
  for (let retry = 0; ; retry++) {
    try {
      await measureCurrent(key, budget, retry ? waitForApi : undefined);
      return;
    } catch (error) {
      if (
        retry >= 8 ||
        !(error instanceof Error) ||
        !/^(Transport failed|HTTP 429|HTTP 5)/.test(error.message)
      )
        throw error;
      console.log("Waiting to resume interrupted collection from disk");
      await pause(Math.min(60000, 10000 * (retry + 1)));
    }
  }
}
main().catch(() => {
  console.error("Collection failed. Check local checkpoints and API availability.");
  process.exitCode = 1;
});
