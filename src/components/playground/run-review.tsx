import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocale } from "@/components/locale";
import { getProviderLabel, type AiProvider } from "@/lib/ai/catalog";
import type { PlaygroundRunResponse } from "./agent-playground";
import s from "./playground.module.css";

const ms = (n: number) => n.toLocaleString("en-US") + " ms";
const count = (n: number) => n.toLocaleString("en-US");
type Run = PlaygroundRunResponse;

function Usage({ run }: { run: Run }) {
  const { t } = useLocale();
  const [tokens, change] = useState(false);
  const { result } = run;
  const dual = "workflow" in result;
  const partial = result.turnTrace?.modelCalls?.some((call) => call.usageMissing);
  const total = tokens ? result.metrics.totalTokens : run.latency;
  const rows = tokens
    ? ([
        [t("Input", "输入"), result.metrics.inputTokens],
        [t("Output", "输出"), result.metrics.outputTokens],
      ] as const)
    : dual
      ? ([
          [t("Draft", "起草"), result.metrics.draftLatencyMs],
          [t("Review", "复核"), result.metrics.verifierLatencyMs],
        ] as const)
      : ([[t("Direct answer", "直接回答"), run.latency]] as const);
  const format = tokens ? count : ms;
  return (
    <aside className={s.usage}>
      <div className={s.sectionHead}>
        <h3>{t("Usage", "本次用量")}</h3>
        <div className={s.measure} role="group" aria-label={t("Breakdown", "用量明细")}>
          <button type="button" aria-pressed={!tokens} onClick={() => change(false)}>
            {t("Time", "耗时")}
          </button>
          <button type="button" aria-pressed={tokens} onClick={() => change(true)}>
            Tokens
          </button>
        </div>
      </div>
      <div className={s.breakdown} key={String(tokens)} aria-live="polite">
        <strong>{format(total)}</strong>
        <div className={s.bar} aria-hidden>
          {rows.map(([name, value]) => (
            <i key={name} style={{ flexGrow: Math.max(value, 0) }} />
          ))}
        </div>
        {rows.map(([name, value], i) => (
          <div key={name} className={s.readout}>
            <i />
            {name}
            <b>
              {!tokens && i === 1 && dual && !result.metrics.verifierEscalated && value === 0
                ? t("Skipped", "已跳过")
                : format(value)}
            </b>
          </div>
        ))}
      </div>
      <dl>
        <div>
          <dt>{t("Estimated cost", "预估费用")}</dt>
          <dd>${run.cost.toFixed(6)}</dd>
        </div>
        <div>
          <dt>{t("Tool calls", "工具调用")}</dt>
          <dd>
            {run.toolCalls.length
              ? t(
                  `${run.toolCalls.filter((c) => c.success).length}/${run.toolCalls.length} succeeded`,
                  `${run.toolCalls.filter((c) => c.success).length}/${run.toolCalls.length} 次成功`,
                )
              : "0"}
          </dd>
        </div>
      </dl>
      {partial && (
        <p>
          {t(
            "Some token counts are missing. Usage and cost may be incomplete.",
            "缺少部分 Token 记录，用量和费用可能偏低。",
          )}
        </p>
      )}
      {result.turnTrace?.modelCalls?.length ? (
        <details>
          <summary>
            {t("Model calls", "模型调用")} · {result.turnTrace.modelCalls.length}
            <ChevronDown size={15} />
          </summary>
          {result.turnTrace.modelCalls.map((call, i) => (
            <div className={s.call} key={i}>
              <strong>{call.responseModel ?? call.requestedModel}</strong>
              <p>
                {call.role} · {ms(call.latencyMs)} ·{" "}
                {call.success ? t("Completed", "完成") : t("Failed", "失败")}
                {call.truncated && t(" · Truncated", " · 已截断")}
              </p>
              <p>
                {t("Input", "输入")} {call.inputTokens ?? "—"} · {t("Output", "输出")}{" "}
                {call.outputTokens ?? "—"}
              </p>
            </div>
          ))}
        </details>
      ) : null}
    </aside>
  );
}

function Tools({ run }: { run: Run }) {
  const { t } = useLocale();
  const longest = Math.max(1, ...run.toolCalls.map((call) => call.latencyMs));
  return run.toolCalls.length ? (
    <div className={s.calls}>
      {run.toolCalls.map((call, i) => (
        <details key={call.toolCallId || i}>
          <summary>
            <b>
              {i + 1}. {call.toolName}
            </b>
            <span className={s.track} aria-hidden>
              <i style={{ width: (call.latencyMs / longest) * 100 + "%" }} />
            </span>
            {ms(call.latencyMs)}
            <span data-error={!call.success}>
              {call.success ? t("OK", "成功") : t("Failed", "失败")}
            </span>
            <ChevronDown size={14} />
          </summary>
          {call.stepNumber != null && (
            <p>
              {t("Step", "步骤")} {call.stepNumber}
            </p>
          )}
          <b>{t("Input", "输入")}</b>
          <pre>{JSON.stringify(call.input, null, 2)}</pre>
          <b>{call.success ? t("Output", "输出") : t("Error", "错误")}</b>
          <pre>{JSON.stringify(call.success ? call.output : call.error, null, 2)}</pre>
        </details>
      ))}
    </div>
  ) : (
    <p>{t("No tools were called.", "本次没有调用工具。")}</p>
  );
}

export function RunReview({ run, provider }: { run: Run; provider: AiProvider }) {
  const { t } = useLocale();
  const { result } = run;
  const dual = "workflow" in result;
  const decision = dual ? result.verifier.decision : null;
  const status =
    run.status === "failed"
      ? t("Failed", "未完成")
      : decision === "revise"
        ? t("Revised", "已改写")
        : decision === "reject"
          ? t("Rejected", "未采纳")
          : t("Accepted", "已采纳");
  return (
    <>
      <div className={s.sectionHead}>
        <h2>{t("Last run", "上次运行")}</h2>
        <span className={s.source}>
          {getProviderLabel(provider)}
          {provider === "lab_sim" && t(" · Simulated", " · 模拟")} · {result.model}
        </span>
        {run.persisted && (
          <Link href={"/runs/" + encodeURIComponent(run.runId)} prefetch={false}>
            {t("Run details", "运行详情")} <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      <div className={s.output}>
        <Tabs defaultValue="answer" className={s.answers}>
          <TabsList variant="line" aria-label={t("Run result", "运行结果")}>
            <TabsTrigger value="answer">{t("Answer", "回答")}</TabsTrigger>
            {dual && <TabsTrigger value="draft">{t("Draft & review", "草稿与复核")}</TabsTrigger>}
            <TabsTrigger value="tools">
              {t("Tools", "工具")} · {run.toolCalls.length}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="answer">
            <details className={s.request}>
              <summary>
                {t("Original question", "原问题")}
                <ChevronDown size={15} />
              </summary>
              <p>{result.userPrompt}</p>
            </details>
            <p className={s.answer}>{run.output || t("No answer returned.", "未返回回答。")}</p>
          </TabsContent>
          {dual && (
            <TabsContent value="draft">
              <div className={s.review}>
                <strong>
                  {!result.metrics.verifierEscalated && run.status === "succeeded"
                    ? t("Review skipped", "跳过复核")
                    : status}
                </strong>
                <span>
                  {t("Confidence", "置信度")} {Math.round(result.verifier.confidenceScore * 100)}%
                </span>
              </div>
              <p>{result.verifier.reason}</p>
              <h3>{t("Original draft", "初稿")}</h3>
              <p className={s.answer}>{result.draft.draftAnswer || "—"}</p>
              <details>
                <summary>
                  {t("Planned tools", "计划调用的工具")} · {result.draft.expectedToolCalls.length}
                  <ChevronDown size={15} />
                </summary>
                <p>{result.draft.expectedToolCalls.join(", ") || t("None", "无")}</p>
              </details>
            </TabsContent>
          )}
          <TabsContent value="tools">
            <Tools run={run} />
          </TabsContent>
        </Tabs>
        <Usage run={run} />
      </div>
      {run.persisted ? (
        <details className={s.saved}>
          <summary>
            {t("Saved", "已保存")} · {run.storage.label}
            <ChevronDown size={15} />
          </summary>
          <p>{run.storage.message}</p>
        </details>
      ) : (
        <p role="status" className={s.error}>
          {run.storage.message ||
            run.persistence.message ||
            t(
              "Not saved. Copy the result before refreshing.",
              "运行记录未保存，请在刷新前复制结果。",
            )}
        </p>
      )}
    </>
  );
}
