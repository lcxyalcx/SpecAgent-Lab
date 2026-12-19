import { z } from "zod";
import type { Pair, SuiteRun } from "./types";

const gradeSchema = z
  .object({
    answer: z.string(),
    pass: z.boolean(),
    critical: z.boolean(),
  })
  .strict();

const voteSchema = z
  .object({
    probeId: z.string(),
    grades: z.tuple([gradeSchema, gradeSchema]),
    note: z.string().max(1000),
    submittedAt: z.string().datetime(),
  })
  .strict();

const ballotSchema = z
  .object({
    schema: z.literal("specagent.human.v1"),
    run: z.string(),
    reviewer: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[\p{L}\p{N}_. -]+$/u),
    order: z.string().regex(/^[01]*$/),
    votes: z.array(voteSchema),
  })
  .strict();

export type Vote = z.infer<typeof voteSchema>;
export type Ballot = z.infer<typeof ballotSchema>;

export function reviewKey(run: SuiteRun) {
  return JSON.stringify([
    run.id,
    run.createdAt,
    run.datasetHash,
    run.datasetVersion,
    run.protocolVersion,
    run.locale,
  ]);
}

export function reviewable(pair: Pair) {
  return !pair.small.issues.includes("runtime") && !pair.large.issues.includes("runtime");
}

export function newBallot(run: SuiteRun, reviewer: string): Ballot {
  const bits = crypto.getRandomValues(new Uint8Array(run.pairs.filter(reviewable).length));
  return ballotSchema.parse({
    schema: "specagent.human.v1",
    run: reviewKey(run),
    reviewer: reviewer.normalize("NFKC"),
    order: Array.from(bits, (bit) => bit % 2).join(""),
    votes: [],
  });
}

// Sorting first means the stored shuffle bit has no relationship to model identity.
// Only answer text crosses into the blind annotation controls and exported grades.
export function blindResponses(pair: Pair, ballot: Ballot, index: number) {
  const answers = [pair.small.answer, pair.large.answer].sort();
  return ballot.order[index] === "1" ? answers.reverse() : answers;
}

export function readBallot(run: SuiteRun, value: unknown): Ballot {
  const ballot = ballotSchema.parse(value);
  const rows = run.pairs.filter(reviewable);
  if (ballot.run !== reviewKey(run) || ballot.order.length !== rows.length) {
    throw new Error("The ballot belongs to another run.");
  }
  const positions = new Map(rows.map(({ probe }, i) => [probe.id, i]));
  const seen = new Set<string>();
  for (const { probeId, grades, note } of ballot.votes) {
    const index = positions.get(probeId);
    if (index === undefined || seen.has(probeId)) throw new Error("Invalid or repeated probe.");
    seen.add(probeId);
    const answers = blindResponses(rows[index], ballot, index);
    if (
      grades.some((g, i) => g.answer !== answers[i] || (g.critical && (g.pass || !note.trim())))
    ) {
      throw new Error("Invalid response, severity or missing evidence.");
    }
    const [a, b] = grades;
    if (a.answer.trim() === b.answer.trim() && (a.pass !== b.pass || a.critical !== b.critical)) {
      throw new Error("Identical responses need the same verdict.");
    }
  }
  return ballot;
}

export function reviewerId(ballot: Ballot) {
  return ballot.reviewer.normalize("NFKC").toLowerCase();
}

// Imports are additive. A more recent file may extend a review, never revise it.
export function mergeBallot(current: Ballot[], next: Ballot): Ballot[] {
  const previous = current.find((b) => reviewerId(b) === reviewerId(next));
  if (!previous) return [...current, next];
  if (
    previous.run !== next.run ||
    previous.order !== next.order ||
    previous.reviewer !== next.reviewer
  ) {
    throw new Error("Reviewer alias already in use.");
  }
  const votes = new Map(previous.votes.map((v) => [v.probeId, v]));
  for (const vote of next.votes) {
    const saved = votes.get(vote.probeId);
    if (saved && JSON.stringify(saved) !== JSON.stringify(vote)) throw new Error("Vote conflict.");
    votes.set(vote.probeId, vote);
  }
  return current.map((b) => (b === previous ? { ...b, votes: [...votes.values()] } : b));
}

// Rows are the first human's verdict, columns the comparator's verdict.
// The unit is a model answer. Both answers count even on identical outputs.
export function agreement(run: SuiteRun, human: Ballot, other?: Ballot) {
  if (other && reviewerId(human) === reviewerId(other))
    throw new Error("Select distinct reviewers.");
  const left = new Map(readBallot(run, human).votes.map((v) => [v.probeId, v]));
  const right = other && new Map(readBallot(run, other).votes.map((v) => [v.probeId, v]));
  const matrix = [
    [0, 0],
    [0, 0],
  ];
  const disagreements: string[] = [];
  let critical = 0,
    criticalCaught = 0;
  for (const pair of run.pairs) {
    const id = pair.probe.id;
    const vote = left.get(id);
    const peer = right?.get(id);
    if (!vote || (right && !peer)) continue;
    let differs = false;
    for (const arm of [pair.small, pair.large]) {
      // readBallot verified exact response text and a single grade for duplicates.
      const grade = vote.grades.find((g) => g.answer === arm.answer)!;
      const compared = peer ? peer.grades.find((g) => g.answer === arm.answer)!.pass : arm.pass;
      matrix[Number(!grade.pass)][Number(!compared)]++;
      differs ||= grade.pass !== compared;
      if (grade.critical) {
        critical++;
        if (!compared) criticalCaught++;
      }
    }
    if (differs) disagreements.push(id);
  }
  const [[pp, pf], [fp, ff]] = matrix;
  const n = pp + pf + fp + ff;
  const matches = pp + ff;
  const expectedNumerator = (pp + pf) * (pp + fp) + (fp + ff) * (pf + ff);
  const denominator = n * n - expectedNumerator;
  return {
    matrix,
    n,
    disagreements,
    critical,
    criticalCaught,
    rate: n ? matches / n : null,
    kappa: denominator ? (n * matches - expectedNumerator) / denominator : null,
  };
}
