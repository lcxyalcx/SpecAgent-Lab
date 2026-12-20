import assert from "node:assert/strict";
import test from "node:test";
import { routingExample } from "../src/lib/runs/routing-example";
import { amount, elapsed, sumKnown, costUnits, describeTurn } from "../src/lib/runs/turn-path";

const example = routingExample("zh").turnTraces;
const fromTrial = (index: number) => describeTurn(example[index], "draft_verifier", "zh", true);

test("a direct large answer, review and quality rescue are distinct paths", () => {
  assert.equal(example[0].verifierEscalated, true);
  assert.equal(fromTrial(0).reviewed, false);
  assert.equal(fromTrial(0).rescued, false);
  assert.equal(fromTrial(2).reviewed, true);
  assert.equal(fromTrial(2).rescued, false);
  assert.equal(fromTrial(6).tone, "small");
  const review = fromTrial(7);
  assert.equal(review.reviewed, true);
  assert.equal(review.rescued, true);
  assert.deepEqual(
    review.stages.map((s) => [s.kind, s.ms]),
    [
      ["draft", 400],
      ["review", 481],
      ["check", undefined],
      ["fallback", 848],
    ],
  );
  assert.equal(costUnits(example[7].modelCalls), 2564);
});

test("only explicit retries count, even after a failure or when the check was not saved", () => {
  const trace = { ...example[7], archivedCheck: undefined };
  const rescue = describeTurn({ ...trace, status: "failed" }, "draft_verifier", "en", true);
  assert.equal(rescue.rescued, true);
  assert.equal(rescue.issue, true);
  assert.equal(rescue.tone, "failure");
  const rewrite = describeTurn(
    { ...trace, modelCalls: [], fallbacks: ["review_json", "review_rewrite"] },
    "draft_verifier",
    "en",
    true,
  );
  assert.equal(rewrite.rescued, false);
  assert.equal(rewrite.tone, "rewrite");
  const selfRetry = describeTurn(
    {
      ...example[0],
      qualityCheck: {
        escalated: true,
        checkedMs: 8,
        reasons: ["user_echo"],
        finalReasons: ["truncated"],
        candidate: "candidate",
        candidateMs: 900,
        rescueMs: 670,
      },
    },
    "draft_verifier",
    "en",
    true,
  );
  assert.equal(selfRetry.rescued, true);
  assert.equal(selfRetry.reviewed, false);
  assert.deepEqual(
    selfRetry.stages.map((s) => s.kind),
    ["large", "check", "fallback", "failure"],
  );
});

test("legacy approval does not imply a skipped reviewer", () => {
  const old = {
    ...example[2],
    routing: undefined,
    archivedCheck: undefined,
    modelCalls: undefined,
    verifierEscalated: null,
  };
  assert.equal(describeTurn(old, "draft_verifier", "zh", false).skip, false);
  assert.equal(
    describeTurn({ ...old, verifierEscalated: false }, "draft_verifier", "zh", false).skip,
    true,
  );
  assert.equal(describeTurn(old, "baseline", "zh", false).label, "直接回答");
  assert.equal(describeTurn(old, "draft_verifier", "zh", true).tone, "unknown");
});
test("zero and missing measurements are distinct and relative units do not use a currency symbol", () => {
  assert.equal(sumKnown([0, 0]), 0);
  assert.equal(sumKnown([null, 1]), null);
  assert.equal(sumKnown([]), null);
  assert.equal(elapsed(null), "—");
  assert.equal(elapsed(0), "0 ms");
  assert.equal(amount(0, false), "$0.000000");
  assert.equal(amount(null, false), "—");
  assert.equal(amount(1234.5, true), "1,234.5");
  assert.equal(costUnits([{ ...example[7].modelCalls![0], usageMissing: true }]), null);
});
