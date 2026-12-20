import type { Locale } from "@/lib/locale";
import type { Replay, ReplayQuery, ReplaySource } from "./types";
import { sources } from "./links";

export type Params = Record<string, string | string[] | undefined>;

export function parseQuery(params: Params): ReplayQuery | null {
  const { run = "core", task, single, team, lang, level, repeat, anchor } = params;
  for (const value of [run, task, single, team, lang, level, repeat, anchor]) {
    if (value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 256))
      return null;
  }
  if (
    !sources.some((id) => id === run) ||
    (lang !== undefined && lang !== "zh" && lang !== "en") ||
    (level !== undefined && level !== "L1" && level !== "L2" && level !== "L3") ||
    (repeat !== undefined && !/^[1-9]\d?$/.test(String(repeat)))
  )
    return null;
  return {
    run: run as ReplaySource,
    task: task as string | undefined,
    single: single as string | undefined,
    team: team as string | undefined,
    anchor: anchor as string | undefined,
    lang,
    level,
    repeat: repeat === undefined ? undefined : Number(repeat),
  };
}

export async function resolveReplay(params: Params, locale: Locale): Promise<Replay | null> {
  const q = parseQuery(params);
  if (!q) return null;
  switch (q.run) {
    case "core":
    case "challenge":
    case "frontier":
      return (await import("./live")).liveReplay(q, locale);
    case "hybrid":
    case "adaptive":
    case "graded":
    case "hidden":
      return (await import("./routing")).routingReplay(q, locale);
    default:
      return (await import("./history")).historyReplay(q, locale);
  }
}
