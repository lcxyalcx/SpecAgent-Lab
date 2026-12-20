import { readFileSync, writeFileSync } from "node:fs";
import { checkedPanel } from "./manifest";
import { audit } from "./audit";
import { fromJournal, scorePanel } from "./score";

const observations = "public/benchmark/graded-observations.json";
const panel = checkedPanel();
const publish = process.argv[2] === "--from-journal";
const data: ReturnType<typeof fromJournal> = publish
  ? fromJournal(panel)
  : JSON.parse(readFileSync(observations, "utf8"));
const { result, detail } = scorePanel(panel, data);
console.table(audit(panel.tasks, detail));
const kept = data.decisions.filter((d) => d.arm.includes("+") && d.calls.length === 1);
const tasks = new Map(panel.tasks.map((t) => [t.id, t]));
const wrong = kept.filter((d) => d.calls[0].answer !== tasks.get(d.task)!.answer);
console.log(
  kept.length,
  "drafts accepted,",
  wrong.length,
  "suboptimal,",
  wrong.filter((d) => d.calls[0].answer === tasks.get(d.task)!.previous).length,
  "matched previous answer",
);
if (publish) writeFileSync(observations, JSON.stringify(data) + "\n");
writeFileSync("public/benchmark/graded.json", JSON.stringify(result) + "\n");
writeFileSync("public/benchmark/graded-items.json", JSON.stringify(detail) + "\n");
console.log(
  "Graded 120",
  result.decisions,
  "decisions",
  result.calls,
  "calls",
  data.interruptions,
  "interruptions",
  result.tokens,
  "tokens",
  result.recordHash,
);
console.table(
  result.reports.all.all.rows.map(({ name, levels, score, mean, tokens, escalation, vsSolo }) => ({
    name,
    ...levels,
    score,
    mean,
    tokens,
    escalation,
    gap: vsSolo?.score,
  })),
);
