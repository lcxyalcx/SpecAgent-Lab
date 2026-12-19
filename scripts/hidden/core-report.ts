import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { coreVendor } from "../../src/lib/suite/core-vendor";
import { corePanel } from "./core-panel";
import { readLog } from "./para";
import { vendorGrid } from "./roster";
import { hash } from "./plan";
const file = "public/benchmark/core-vendor-observations.json";
const observation = z
  .object({
    task: z.string(),
    lang: z.enum(["en", "zh"]),
    arm: z.string(),
    repeat: z.number().int().min(1).max(3),
    pass: z.boolean(),
    escalated: z.boolean(),
    ms: z.number().int().positive(),
    tokens: z.number().int().positive(),
  })
  .strict();
const format = z
  .object({
    datasetHash: z.string(),
    createdAt: z.string().datetime(),
    observations: z.array(observation).length(720),
  })
  .strict();

export function coreReport(collect = false) {
  const { tasks, arms, log, keep, datasetHash } = corePanel();
  if (collect) {
    const state = readLog(datasetHash, log);
    const observations: z.infer<typeof observation>[] = [];
    for (const task of tasks)
      for (const arm of arms)
        for (let repeat = 1; repeat <= 3; repeat++) {
          const key = [repeat, task.id, arm.id].join("/");
          const draft = state.completed.get(key + "/0");
          const next = state.completed.get(key + "/1");
          if (
            !draft ||
            draft.model !== arm.models[0] ||
            !!next !== (draft.finish !== "stop" || !keep(task, draft.answer)) ||
            (next && next.model !== arm.models[1])
          )
            throw Error("Incomplete Core comparison");
          const final = next ?? draft;
          const a = final.answer.trim(),
            valid = task.probe.validSkus;
          observations.push({
            task: task.probe.taskId,
            lang: task.lang,
            arm: arm.id,
            repeat,
            pass: final.finish === "stop" && (valid.length ? valid.includes(a) : a === "NONE"),
            escalated: !!next,
            ms: draft.ms + (next?.ms ?? 0),
            tokens: draft.input + draft.output + (next?.input ?? 0) + (next?.output ?? 0),
          });
        }
    if (
      state.completed.size !==
      observations.length + observations.filter((x) => x.escalated).length
    )
      throw Error("Unexpected Core call");
    writeFileSync(
      file,
      JSON.stringify(format.parse({ datasetHash, createdAt: state.createdAt, observations })) +
        "\n",
    );
  }
  const source = format.parse(JSON.parse(readFileSync(file, "utf8")));
  if (
    source.datasetHash !== datasetHash ||
    source.observations.some(
      (o) =>
        !tasks.some((t) => t.probe.taskId === o.task && t.lang === o.lang) ||
        !arms.some((a) => a.id === o.arm),
    )
  )
    throw Error("Unexpected public task or model");
  const reports = coreVendor(source.observations, vendorGrid);
  const byTeam = (language: keyof typeof reports) =>
    Object.fromEntries(
      arms.map(({ id }) => {
        const rows = source.observations.filter(
          (o) => o.arm === id && (language === "all" || language === o.lang),
        );
        return [
          id,
          {
            hits: rows.filter((o) => o.pass).length,
            kept: rows.filter((o) => !o.escalated).length,
            total: rows.length,
          },
        ];
      }),
    );
  const calls = source.observations.length + source.observations.filter((o) => o.escalated).length;
  const tokens = source.observations.reduce((s, o) => s + o.tokens, 0);
  const summary = {
    datasetHash,
    createdAt: source.createdAt,
    recordHash: hash(source),
    reports,
    teams: { all: byTeam("all"), en: byTeam("en"), zh: byTeam("zh") },
    calls,
    tokens,
  };
  writeFileSync("public/benchmark/core-vendor.json", JSON.stringify(summary) + "\n");
  console.log("Core 30 ·", calls, "calls", tokens, "tokens");
  return summary;
}
