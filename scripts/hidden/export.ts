import { writeFileSync } from "node:fs";
import { arms } from "../../src/lib/suite/current";
import { acceptDraft, rejectedBecause } from "./tasks";
import { keyFor, plan, ledger, protocol, type Result } from "./plan";
import { readLog, type ExtraResult } from "./para";
import { extraArms } from "./roster";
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
  const extra = readLog(datasetHash);
  const fullRoster = [...arms, ...extraArms];
  const usedRequests = new Set<string>();
  const decisions: Decision[] = [];
  const aggregates = fullRoster.flatMap(({ id }) =>
    (["zh", "en"] as const).map((lang) => ({
      arm: id,
      lang,
      none: 0,
      correctNone: 0,
      reasons: { none: 0, invalid: 0, infeasible: 0, incomplete: 0, improvable: 0 },
    })),
  );
  let repeats = 0;
  for (let r = 1; r <= protocol.repeats; r++) {
    const wave: Decision[] = [];
    for (const task of tasks)
      for (const arm of fullRoster) {
        const completed = arms.some((a) => a.id === arm.id) ? bill.completed : extra.completed;
        const draft = completed.get(keyFor(r, task, arm.id, 0));
        if (!draft) continue;
        const escalate =
          arm.models.length === 2 &&
          (draft.finish !== "stop" || !acceptDraft(task.order, draft.answer));
        const second = completed.get(keyFor(r, task, arm.id, 1));
        if (second && !escalate) throw Error("Unexpected escalation");
        if (escalate && !second) continue;
        const final = second ?? draft;
        // Project each call onto the public schema. Never copy an API response, request ID or task object.
        const redact = ({ model, input, output, finish, ms, request }: Result | ExtraResult) => {
          if (!request || usedRequests.has(request)) throw Error("Duplicate response ID");
          usedRequests.add(request);
          return { model, input, output, finish, ms };
        };
        const calls = second ? [redact(draft), redact(second)] : [redact(draft)];
        const { id, lang, size, group, gold } = task;
        const totals = aggregates.find((x) => x.arm === arm.id && x.lang === lang)!;
        if (second) totals.reasons[rejectedBecause(task.order, draft.answer, draft.finish)]++;
        if (final.finish === "stop" && final.answer.trim() === "NONE") {
          totals.none++;
          if (gold === "NONE") totals.correctNone++;
        }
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
    if (wave.length !== tasks.length * fullRoster.length) break;
    repeats++;
    decisions.push(...wave);
  }
  if (repeats !== 3) throw Error("Three complete waves required for this extension");
  const record: Artifact = {
    protocol: "hidden-100-v1",
    createdAt,
    datasetHash,
    repeats,
    extension: { provider: "paratera", mode: "direct-v1", createdAt: extra.createdAt, aggregates },
    decisions,
  };
  const totals = summarize(record);
  if (totals.openaiUsd > bill.used + 1e-7 || bill.used + bill.reserved > protocol.limit)
    throw Error("Inconsistent spend");
  if (
    totals.calls !== bill.completed.size + extra.completed.size ||
    totals.unpricedCalls !== extra.completed.size ||
    Math.abs(totals.openaiUsd - bill.used) > 1e-7
  )
    throw Error("Unmatched calls");
  console.log(
    "Paratera recorded calls",
    extra.completed.size,
    "retries",
    extra.retries,
    "OpenAI attempted",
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
