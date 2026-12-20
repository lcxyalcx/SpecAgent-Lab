import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyCompact } from "../scripts/adaptive/verify-compact";

type Row = Parameters<typeof verifyCompact>[0][number];
const rows: Row[] = JSON.parse(readFileSync("public/benchmark/adaptive-tasks.json", "utf8")).tasks;

function reject(level: Row["level"], mutate: (task: Row) => void) {
  const original = rows.find((t) => t.level === level)!;
  const copy = structuredClone(original);
  mutate(copy);
  assert.throws(() => verifyCompact(rows.map((t) => (t === original ? copy : t))));
}

test("all 120 compact transcripts preserve their catalog, constraints and optimum", () => {
  verifyCompact(rows);
  for (const level of ["L1", "L2", "L3"])
    for (const lang of ["zh", "en"])
      assert.equal(rows.filter((r) => r.lang === lang && r.level === level).length, 20);
});

test("compact verification rejects omitted options, column swaps and obsolete constraints", () => {
  reject("L1", ({ compactInput }) => {
    compactInput[1].content = compactInput[1].content.replace(/\nA2 [^\n]+/, "");
  });
  reject("L2", ({ compactInput }) => {
    compactInput[1].content = compactInput[1].content.replace(
      /days capacity|天数 容量/,
      "capacity days",
    );
  });
  reject("L3", (task) => {
    task.after = task.before;
  });
  reject("L1", (task) => {
    task.answer = task.previous;
  });
});

test("zero, prepaid and shared shipping are checked separately", () => {
  for (const level of ["L1", "L2", "L3"] as const)
    reject(level, (task) => {
      task.fees[task.items[0].store]++;
    });
  reject("L2", (task) => {
    const item = task.items[0];
    const user = task.compactInput[1];
    user.content = user.content.replace(
      "A1 " + item.store + " " + (item.price + task.fees[item.store]),
      "A1 " + item.store + " " + item.price,
    );
  });
});
