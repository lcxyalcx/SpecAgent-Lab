import { Download } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { RouteRelease } from "@/lib/suite/adaptive-types";
import type { RoutingRun } from "./board-controls";
import { More } from "./result-notes";
import styles from "./leaderboard.module.css";

export type Release = Pick<RouteRelease, "createdAt" | "openai">;

export function recordedAt(release: Release, id: string) {
  return release.openai?.arms.includes(id) ? release.openai.createdAt : release.createdAt;
}

// Keep model versions in the dialog, selector and hover title.
export function rankingName(id: string, name: string, t: ReturnType<typeof useLocale>["t"]) {
  if (id === "luna-hybrid") return t("Luna → Sol · Hybrid", "Luna → Sol · 混合路由");
  if (id.startsWith("luna+")) {
    const pair = name.replace(/^V1 · /, "").replace(/GPT-\S+ /g, "");
    return pair + t(" · V1", " · 可行性");
  }
  if (id.startsWith("gpt-adaptive") || id.startsWith("gpt-direct")) {
    const policy = id.startsWith("gpt-adaptive") ? t("Adaptive", "自适应") : t("By level", "分档");
    return "GPT · " + policy + (id.endsWith("-compact") ? t(" · Short", " · 精简") : "");
  }
  return name;
}

export function RetestNote({ release }: { release: Release }) {
  const { t } = useLocale();
  if (!release.openai) return null;
  const date = release.openai.createdAt.slice(0, 10);
  const stamp = date === release.createdAt.slice(0, 10) ? "" : " · " + date;
  return (
    <p className={styles.routing}>
      {t(
        `OpenAI retest${stamp} · The tasks were already public. Times include network delays across different API endpoints.`,
        `OpenAI 复测${stamp} · 题目已公开，复测非盲测。两批使用不同的 API 入口，耗时含网络延迟。`,
      )}
    </p>
  );
}

export function RetestRules({ release }: { release: Release }) {
  const { t } = useLocale();
  const retest = release.openai;
  if (!retest) return null;
  const original = release.createdAt.slice(0, 16).replace("T", " ");
  const followup = retest.createdAt.slice(0, 16).replace("T", " ");
  return (
    <More title={t("OpenAI retest", "OpenAI 复测")}>
      <p>
        {t(
          `The original run used Paratera (${original} UTC). We tested OpenAI models later (${followup} UTC), once the tasks and answers were public. This was an unblinded comparison. API endpoints and network conditions differed.`,
          `首轮使用并行科技接口（${original} UTC）。OpenAI 复测时（${followup} UTC），题目与答案均已公开，属于非盲测。两批使用的接口和网络环境不同。`,
        )}
      </p>
      <p>
        {t(
          "OpenAI calls used low reasoning effort and a 1,536-token output limit. ",
          "OpenAI 调用使用低推理强度，输出上限为 1,536 token。",
        )}
        {t(
          `OpenAI models made ${retest.decisions.toLocaleString("en-US")} decisions in ${retest.calls.toLocaleString("en-US")} completed calls, using ${retest.tokens.toLocaleString("en-US")} tokens (estimated $${retest.totalUsd.toFixed(4)} at uncached list prices).`,
          `OpenAI 补测共 ${retest.decisions.toLocaleString("en-US")} 次决策，完成 ${retest.calls.toLocaleString("en-US")} 次调用，用量 ${retest.tokens.toLocaleString("en-US")} 个 token，按未缓存公开单价估算约 ${retest.totalUsd.toFixed(4)} 美元。`,
        )}
        {retest.interruptions > 0 &&
          t(
            ` Times include retries for ${retest.interruptions} interrupted requests. Their token counts and cost are unknown.`,
            `${retest.interruptions} 次中断后的重试等待已计入延迟。中断请求未返回用量，无法计价。`,
          )}
      </p>
    </More>
  );
}

export function ReleaseDownloads({ run }: { run: RoutingRun | "graded" }) {
  const { t } = useLocale();
  const results = run + "-expanded";
  return (
    <div className={styles.links}>
      {[
        [run + "-tasks.json", t("Tasks and answers", "题面与答案")],
        [results + "-observations.json", t("Decision records", "逐次记录")],
        [results + "-items.json", t("Hits by task", "逐题命中")],
        [results + ".json", t("Summary", "汇总数据")],
        [run + ".json", t("Original summary", "首轮汇总")],
        [run + "-openai-observations.json", t("OpenAI records", "本题集 OpenAI 记录")],
        ["openai-120.csv", t("OpenAI · all three sets (CSV)", "OpenAI 三套题复测 (CSV)")],
      ].map(([file, label]) => (
        <a key={file} href={"/benchmark/" + file} download>
          <Download size={15} />
          {label}
        </a>
      ))}
    </div>
  );
}
