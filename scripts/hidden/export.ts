import { writeFileSync } from "node:fs";
import { arms } from "../../src/lib/suite/current";
import { acceptDraft } from "./tasks";
import { keyFor, plan, ledger, protocol, type Result } from "./plan";
import {
  committedHash,
  summarize,
  recordsPath,
  recompute,
  type Artifact,
  type Decision,
} from "./report";

function exportResults() {
  const { tasks, datasetHash, createdAt } = plan();
  if (datasetHash !== committedHash) throw Error("Unregistered dataset");
  const bill = ledger(datasetHash);
  const usedRequests = new Set<string>();
  const decisions: Decision[] = [];
  let repeats = 0;
  for (let r = 1; r <= protocol.repeats; r++) {
    const wave: Decision[] = [];
    for (const task of tasks)
      for (const arm of arms) {
        const draft = bill.completed.get(keyFor(r, task, arm.id, 0));
        if (!draft) continue;
        const escalate =
          arm.models.length === 2 &&
          (draft.finish !== "stop" || !acceptDraft(task.order, draft.answer));
        const second = bill.completed.get(keyFor(r, task, arm.id, 1));
        if (second && !escalate) throw Error("Unexpected escalation");
        if (escalate && !second) continue;
        const final = second ?? draft;
        // Project each call onto the public schema. Never copy an API response, request ID or task object.
        const redact = ({ model, input, output, finish, ms, request }: Result) => {
          if (!request || usedRequests.has(request)) throw Error("Duplicate response ID");
          usedRequests.add(request);
          return { model, input, output, finish, ms };
        };
        const calls = second ? [redact(draft), redact(second)] : [redact(draft)];
        const { id, lang, size, group, gold } = task;
        wave.push({
          task: id,
          lang,
          size,
          group,
          arm: arm.id,
          repeat: r,
          calls,
          pass: final.finish === "stop" && final.answer.trim() === gold,
        });
      }
    if (wave.length !== tasks.length * arms.length) break;
    repeats++;
    decisions.push(...wave);
  }
  if (repeats !== 2 && repeats !== 3) throw Error("At least two complete waves required");
  if (repeats === 2 && bill.runThirdWave && !process.argv.includes("--end-after-interruption"))
    throw Error("Third wave still pending");
  const record: Artifact = {
    protocol: "hidden-100-v1",
    createdAt,
    datasetHash,
    repeats,
    decisions,
  };
  const totals = summarize(record);
  if (totals.usd > bill.used + 1e-7 || bill.used + bill.reserved > protocol.limit)
    throw Error("Inconsistent spend");
  if (
    repeats === 3 &&
    (totals.calls !== bill.completed.size || Math.abs(totals.usd - bill.used) > 1e-7)
  )
    throw Error("Unmatched calls");
  console.log(
    "Total attempted",
    bill.attempts,
    "saved",
    bill.completed.size,
    "USD",
    bill.used,
    "reserved",
    bill.reserved,
  );
  writeFileSync(recordsPath, JSON.stringify(record) + "\n");
  recompute();
}
exportResults();
