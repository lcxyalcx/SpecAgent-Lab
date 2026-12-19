import assert from "node:assert/strict";
import test from "node:test";
import {
  agreement,
  blindResponses,
  mergeBallot,
  newBallot,
  readBallot,
  reviewable,
  type Ballot,
  type Vote,
} from "../src/lib/suite/judge";
import type { Observation, Pair, SuiteRun } from "../src/lib/suite/types";

function answer(text: string, pass: boolean): Observation {
  return {
    answer: text,
    choice: text,
    pass,
    issues: pass ? [] : ["over_budget"],
    ms: 12,
    inputTokens: 30,
    outputTokens: 4,
  };
}

function row(id: string, small: Observation, large: Observation): Pair {
  return {
    probe: {
      id,
      taskId: id,
      title: "Shop",
      turn: 1,
      variant: "main",
      skills: ["constraints"],
      history: [],
      prompt: "Under 200",
      target: { category: "laptop", maxPrice: 200, tags: [] },
      validSkus: ["good"],
      catalog: [],
      checks: [],
    },
    small,
    large,
  };
}

const good = answer("good", true);
const bad = answer("bad", false);
const run: SuiteRun = {
  id: "r1",
  models: { small: "hidden-1", large: "hidden-2" },
  locale: "en",
  datasetVersion: "1",
  protocolVersion: "1",
  datasetHash: "abc",
  createdAt: "2026-12-19T12:00:00Z",
  pairs: [
    row("turn1", good, bad),
    row("turn2", bad, good),
    row("equal", good, good),
    row("excluded", good, { ...bad, answer: "", choice: null, issues: ["runtime"] }),
  ],
};

function reviewer(name: string, order = "000") {
  return { ...newBallot(run, name), order };
}

function vote(ballot: Ballot, index: number): Vote {
  const responses = blindResponses(run.pairs[index], ballot, index);
  const mark = (answer: string) => ({
    answer,
    pass: answer === "good",
    critical: answer !== "good",
  });
  return {
    probeId: run.pairs[index].probe.id,
    submittedAt: run.createdAt,
    grades: [mark(responses[0]), mark(responses[1])],
    note: "Turn 1 over budget",
  };
}

test("blind answers and ballot exports hide model names, scores and timing", () => {
  const a = reviewer("甲");
  const b = reviewer("乙", "111");
  assert.equal(run.pairs.filter(reviewable).length, 3);
  assert.equal(newBallot(run, "reviewer").order.length, 3);
  assert.deepEqual(blindResponses(run.pairs[0], a, 0), ["bad", "good"]);
  assert.deepEqual(blindResponses(run.pairs[0], b, 0), ["good", "bad"]);
  a.votes.push(vote(a, 0));
  const text = JSON.stringify(a);
  assert.doesNotMatch(text, /hidden-|inputTokens|ms|issues|small|large|validSkus/);
  assert.deepEqual(readBallot(run, JSON.parse(text)), a);
});

test("agreement aligns response text across positions and includes only shared answers", () => {
  const a = reviewer("a"),
    b = reviewer("b", "111");
  a.votes.push(vote(a, 0), vote(a, 1), vote(a, 2));
  b.votes.push(vote(b, 0), vote(b, 1));
  assert.equal(agreement(run, a, b).kappa, 1);
  b.votes[1].grades[1] = { answer: "bad", pass: true, critical: false };
  const result = agreement(run, a, b);
  assert.equal(result.n, 4);
  assert.deepEqual(result.matrix, [
    [2, 0],
    [1, 1],
  ]);
  assert.equal(result.kappa, 0.5);
  assert.equal(result.rate, 0.75);
  assert.equal(result.critical, 2);
  assert.equal(result.criticalCaught, 1);
  assert.deepEqual(result.disagreements, ["turn2"]);
  assert.equal(agreement(run, b).kappa, 0.5);
  assert.equal(agreement(run, a).n, 6);
  assert.throws(() => agreement(run, a, reviewer("A")));
});

test("empty overlap and constant labels do not produce fabricated kappa", () => {
  const a = reviewer("a"),
    b = reviewer("b");
  a.votes.push(vote(a, 2));
  b.votes.push(vote(b, 0));
  assert.equal(agreement(run, a, b).rate, null);
  assert.equal(agreement(run, a, b).kappa, null);
  assert.equal(agreement(run, a).rate, 1);
  assert.equal(agreement(run, a).kappa, null);
});

test("imports reject stale runs, runtime probes, altered answers and impossible ratings", () => {
  const a = reviewer("a");
  a.votes.push(vote(a, 0));
  for (const key of ["id", "datasetHash", "protocolVersion", "createdAt"]) {
    assert.throws(() => readBallot({ ...run, [key]: "changed" }, a));
  }
  const one = vote(a, 0);
  const same = vote(a, 2);
  same.grades[1].pass = false;
  const both = vote(a, 0);
  both.grades[0].pass = true;
  for (const votes of [
    [one, one],
    [same],
    [both],
    [vote(a, 3)],
    [{ ...one, note: " " }],
    [{ ...one, grades: [...one.grades].reverse() }],
    [{ ...one, modelScore: 1 }],
  ])
    assert.throws(() => readBallot(run, { ...a, votes }));
});

test("incremental exchange preserves locked votes and rejects reviewer conflicts", () => {
  const a = reviewer("a");
  a.votes.push(vote(a, 0));
  const newer = { ...a, votes: [...a.votes, vote(a, 1)] };
  assert.deepEqual(mergeBallot([a], newer), [newer]);
  assert.deepEqual(mergeBallot([newer], a), [newer]);
  assert.throws(() => mergeBallot([a], reviewer("a", "111")));
  assert.throws(() => mergeBallot([a], { ...a, votes: [{ ...a.votes[0], note: "revision" }] }));
});
