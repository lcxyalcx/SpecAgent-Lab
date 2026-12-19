import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { demoExperiment } from "./run";
import { isComplete, uniqueTrials } from "./stats";
import type { Experiment, ExperimentSummary, Locale, Review } from "./types";

async function atomicJson(directory: string, name: string, data: unknown) {
  await mkdir(directory, { recursive: true });
  const temp = path.join(directory, randomUUID() + ".tmp");
  try {
    await writeFile(temp, JSON.stringify(data), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temp, path.join(directory, name));
  } finally {
    await unlink(temp).catch(() => {});
  }
}
async function names(directory: string) {
  try {
    return await readdir(directory);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

function isDemo(id: string) {
  return id === "demo" || id === "demo-zh";
}

function withLocale(exp: Experiment): Experiment {
  // The original 2.x catalog was Chinese only and predates the locale field.
  return { ...exp, locale: exp.locale ?? (exp.datasetVersion.startsWith("2.") ? "zh" : "en") };
}

export function isExperimentId(id: string) {
  return isDemo(id) || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
}

export function experimentStore(
  root = process.env.SPECAGENT_DATA_DIR ||
    path.join(process.cwd(), ".specagent-lab", "assessments"),
) {
  function reviewsPath({ id, datasetVersion, graderVersion, protocolVersion }: Experiment) {
    const folder = isDemo(id) ? [id, datasetVersion, graderVersion, protocolVersion].join("-") : id;
    return path.join(root, "reviews", folder);
  }
  async function get(id: string): Promise<Experiment | null> {
    if (!isExperimentId(id)) return null;
    let record: Experiment;
    try {
      record = isDemo(id)
        ? await demoExperiment(id === "demo-zh" ? "zh" : "en")
        : withLocale(JSON.parse(await readFile(path.join(root, id + ".json"), "utf8")));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
    const dir = reviewsPath(record);
    const files = (await names(dir)).filter((n) => n.endsWith(".json"));
    const entries: { review: Review; createdAt: string }[] = await Promise.all(
      files.map(async (n) => JSON.parse(await readFile(path.join(dir, n), "utf8"))),
    );
    entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { ...record, reviews: entries.map((e) => e.review) };
  }
  async function history(locale?: Locale): Promise<ExperimentSummary[]> {
    const files = (await names(root)).filter(
      (n) => n.endsWith(".json") && isExperimentId(n.slice(0, -5)),
    );
    const rows: ExperimentSummary[] = [];
    for (const file of files) {
      const record = withLocale(JSON.parse(await readFile(path.join(root, file), "utf8")));
      if (locale && record.locale !== locale) continue;
      const { trials, reviews, ...summary } = record;
      if (Array.isArray(trials) && Array.isArray(reviews)) rows.push(summary);
    }
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return {
    get,
    history,
    async save(exp: Experiment) {
      if (!isExperimentId(exp.id) || isDemo(exp.id)) throw new Error("Invalid experiment ID");
      await atomicJson(root, exp.id + ".json", exp);
    },
    async review(id: string, review: Review) {
      const exp = await get(id);
      if (!exp || !uniqueTrials(exp).some((t) => t.id === review.trialId && isComplete(t))) return null;
      // One file per reviewer and trial. Concurrent reviewers never overwrite
      // one another. Re-scoring retains the original primary/secondary order.
      const dir = reviewsPath(exp);
      const name =
        createHash("sha256")
          .update(JSON.stringify([review.trialId, review.reviewer]))
          .digest("hex") + ".json";
      let createdAt = new Date().toISOString();
      try {
        createdAt = JSON.parse(await readFile(path.join(dir, name), "utf8")).createdAt;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
      await atomicJson(dir, name, { review, createdAt });
      return get(id);
    },
  };
}
