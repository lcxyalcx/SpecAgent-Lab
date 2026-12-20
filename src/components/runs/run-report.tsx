import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  RotateCcw,
  Wrench,
  Activity,
  FileText,
  SlidersHorizontal,
  ClipboardCheck,
} from "lucide-react";
import type { ReactNode } from "react";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import { qualityReasonLabels } from "@/lib/runs/check-labels";
import { formatCategory } from "@/lib/benchmark/task-categories";
import { translate, type Locale } from "@/lib/locale";
import { formatFallback, formatDecision, type RunDetailViewModel } from "@/lib/runs/run-detail";
import { describeTurn, elapsed, amount, costUnits, sumKnown } from "@/lib/runs/turn-path";
import { TurnExplorer } from "./turn-explorer";
import s from "./run.module.css";

const pct = (v: number | null) => (v == null ? "—" : Number((v * 100).toFixed(1)) + "%");
const printable = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2);

export function MissingRun({ id, locale, error }: { id: string; locale: Locale; error?: string }) {
  const t = translate(locale);
  return (
    <div className={s.page}>
      <EvaluationHeader
        kind="run"
        title={error ? t("Run unavailable", "暂时无法读取") : t("Run not found", "未找到运行记录")}
        description={error ?? t("There is no saved copy of this run.", "没有找到这次运行的存档。")}
      />
      <div className={s.empty}>
        <Link className={s.button} href="/dashboard">
          <ArrowLeft size={14} />
          {t("Results", "评测结果")}
        </Link>
        <Link className={s.primary} href="/runs/routing-example">
          {t("See a routing example", "查看路由实录")}
          <ArrowRight size={14} />
        </Link>
        <span>ID · {id}</span>
      </div>
    </div>
  );
}

type Props = {
  compareHref?: string | null;
  vm: RunDetailViewModel;
  locale: Locale;
  source: "database" | "file" | "demo" | "archive";
  warning?: string;
};

function Fold({
  id,
  icon,
  title,
  brief,
  children,
}: {
  id?: string;
  icon: ReactNode;
  title: string;
  brief?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className={s.fold} id={id}>
      <summary>
        {icon}
        <strong>{title}</strong>
        <span>{brief}</span>
        <ChevronDown size={16} />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function RunReport({ vm, locale, source, warning, compareHref }: Props) {
  const t = translate(locale),
    { benchmarkMeta: meta } = vm;
  const single = vm.workflowMode === "baseline";
  const relative = source === "archive";
  const simulated = source === "demo" || meta.provider === "lab_sim";
  const routed = vm.routingPolicy === "difficulty" && !single;
  const reasons = qualityReasonLabels(locale);
  const describe = (code: string) => reasons.get(code) ?? code;
  const rows = vm.turnTraces.map((trace) => {
    const path = describeTurn(trace, vm.workflowMode, locale, routed);
    const gate = trace.qualityCheck ?? trace.archivedCheck;
    return {
      trace,
      path,
      cost: relative ? costUnits(trace.modelCalls) : trace.estimatedCostUsd,
      fallbackNotes: trace.fallbacks.map((code) => formatFallback(code, locale)),
      reasons: gate?.reasons.map(describe) ?? [],
      finalReasons: trace.qualityCheck?.finalReasons?.map(describe),
      tools: vm.toolCalls
        .filter((tool) => tool.turnNumber === trace.turnNumber)
        .map(({ sequence, toolName, status, rejectedCandidate }) => ({
          sequence,
          toolName,
          status,
          rejectedCandidate,
        })),
    };
  });
  const rescues = rows.filter((row) => row.path.rescued);
  const missing = rows.length !== vm.turnCount;
  const retry = !!rescues.length || routed;
  const third = retry
    ? t("Large retries", "大模型兜底")
    : single
      ? t("Tools", "工具调用")
      : t("Sent to review", "送审轮次");
  const score = vm.judgeControlsFailed ? t("Review needed", "待复核") : pct(vm.taskSuccessScore);
  const cost = relative ? sumKnown(rows.map((row) => row.cost)) : vm.costUsd;
  const tools = vm.toolCalls;
  const sourceLabel = {
    database: t("Database", "数据库"),
    file: t("Local file", "本地文件"),
    archive: t("Qwen · recorded", "Qwen 实测"),
    demo: t("Lab Sim · sample", "Lab Sim 示例"),
  }[source];
  const title = meta.taskTitle || vm.name;
  const { draftVerifier: draft } = vm;
  const needsReview = rows.some(({ trace }) => trace.modelCalls?.some((call) => call.truncated));
  const failed = vm.status === "FAILED";
  const sourceLine = relative
    ? t("Qwen · local run in Chinese", "Qwen 本地实测")
    : simulated
      ? source === "demo"
        ? t("Lab Sim sample", "Lab Sim 示例")
        : t("Lab Sim run", "Lab Sim 模拟")
      : meta.provider;
  const reviewCount = rows.filter((row) => row.path.reviewed).length;
  const unknownReviews = rows.some((row) => !row.path.reviewed && !row.path.skip);
  const badge = failed
    ? t("Failed", "失败")
    : vm.status === "SUCCEEDED"
      ? t("Completed", "完成")
      : vm.status === "RUNNING"
        ? t("Running", "运行中")
        : vm.status;
  return (
    <div className={s.page} data-run={source}>
      <EvaluationHeader
        kind="run"
        title={t("Run details", "运行详情")}
        description={
          <span className={s.title}>
            {title}
            {sourceLine && <span> · {sourceLine}</span>}
          </span>
        }
        actions={
          <>
            <Link href={vm.dashboardHref} prefetch={false} className={s.button}>
              <ArrowLeft size={15} />
              {meta.benchmarkId && source !== "demo" && !relative
                ? t("Batch report", "返回批次")
                : t("Results", "评测结果")}
            </Link>
            <Link href={vm.rerunHref ?? "/playground"} prefetch={false} className={s.primary}>
              <RotateCcw size={14} />
              {vm.rerunHref ? t("Set up retest", "复测设置") : t("Playground", "试用台")}
            </Link>
          </>
        }
      />
      {warning && (
        <p className={s.notice} role="status">
          {warning}
        </p>
      )}
      {failed && (
        <p className={s.notice} role="alert">
          {vm.errorMessage || t("This run failed.", "运行失败。")}
        </p>
      )}
      {needsReview && (
        <p className={s.notice}>
          {t(
            "A response was truncated. Check the affected turn before comparing scores.",
            "有回答被截断，请先核对对应轮次。",
          )}
        </p>
      )}
      <dl className={s.totals}>
        <div>
          <dt>{t("Turns", "对话轮次")}</dt>
          <dd>
            {rows.length || vm.turnCount}
            {rows.length > 0 && missing ? " / " + vm.turnCount : ""}
          </dd>
        </div>
        <div>
          <dt>{third}</dt>
          <dd data-hot={retry && !!rescues.length}>
            {single && !retry
              ? vm.toolCallCount
              : retry
                ? !rows.length
                  ? "—"
                  : rescues.length + (missing ? "+" : "")
                : !rows.length || (unknownReviews && !reviewCount)
                  ? "—"
                  : reviewCount + (missing || unknownReviews ? "+" : "")}
          </dd>
        </div>
        <div>
          <dt>{t("Total time", "总耗时")}</dt>
          <dd>{elapsed(vm.latencyMs)}</dd>
        </div>
        <div>
          <dt>{relative ? t("Cost units", "成本单位") : t("Est. cost", "预估费用")}</dt>
          <dd>{amount(cost, relative)}</dd>
        </div>
        <div>
          <dt>{t("Task score", "任务得分")}</dt>
          <dd>
            <a href="#scores" className={vm.judgeControlsFailed ? s.pending : undefined}>
              {score}
              <ChevronDown size={14} />
            </a>
          </dd>
        </div>
      </dl>
      <div className={s.line}>
        <span>
          <i data-failed={failed} />
          {badge} · {vm.modeLabel}
          {relative && (single ? " · Qwen3 4B" : " · Qwen3 0.6B → 4B")}
        </span>
        {relative ? (
          <a href="#costs">
            {t("Weighted tokens, including retries", "按加权 Token 计，含兜底")}{" "}
            <ChevronDown size={13} />
          </a>
        ) : simulated ? (
          <span>
            {t(
              "Simulated timing, tokens and cost. No charge.",
              "耗时、用量与费用均为模拟值，不计费。",
            )}
          </span>
        ) : (
          <a href="#costs">
            {t("Cost basis", "费用口径")} <ChevronDown size={13} />
          </a>
        )}
      </div>
      <TurnExplorer
        compareHref={compareHref}
        key={vm.id}
        rows={rows}
        relative={relative}
        total={vm.turnCount}
        draft={draft}
        lang={meta.locale}
        models={vm.modelsLabel}
      />
      {!rows.length && (
        <section className={s.emptyRun}>
          {vm.userPrompt && (
            <>
              <h2>{t("Question", "问题")}</h2>
              <p>{vm.userPrompt}</p>
            </>
          )}
          <h2>{t("Answer", "回答")}</h2>
          <p>{vm.finalAnswer || t("No answer saved.", "没有保存回答。")}</p>
          <small>{t("No turn-by-turn measurements were saved.", "此记录没有逐轮计量数据。")}</small>
        </section>
      )}
      <div className={s.folds}>
        <Fold
          id="scores"
          icon={<ClipboardCheck size={17} />}
          title={t("Scoring", "评分依据")}
          brief={
            vm.judgeControlsFailed
              ? score
              : vm.evaluationMethod === "heuristic"
                ? t("Rule scoring", "规则评分")
                : vm.evaluationMethod === "llm_judge"
                  ? t("LLM judge", "模型评分")
                  : (vm.evaluationMethod ?? t("Unscored", "未评分"))
          }
        >
          {vm.judgeControlsFailed ? (
            <p className={s.notice}>
              {t(
                "The judge failed a control. Scores are hidden pending review.",
                "裁判未通过对照题，分数已隐藏。",
              )}
            </p>
          ) : (
            <div className={s.scores}>
              {[
                [t("Task", "任务得分"), vm.taskSuccessScore],
                [t("Reasoning", "推理质量"), vm.reasoningQualityScore],
                [t("Constraints", "约束满足"), vm.constraintSatisfactionScore],
                [t("Tool use", "工具使用"), vm.toolUseScore],
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <i>
                    {typeof value === "number" && (
                      <b style={{ width: Math.max(0, Math.min(1, value)) * 100 + "%" }} />
                    )}
                  </i>
                  <strong>{pct(typeof value === "number" ? value : null)}</strong>
                </div>
              ))}
            </div>
          )}
          {vm.judgeModel && (
            <p>
              {t("Judge", "裁判")} · {vm.judgeModel}
            </p>
          )}
          {vm.evaluationFallback && (
            <p>
              {t("Judge fallback", "裁判回退")} · {formatFallback(vm.evaluationFallback, locale)}
            </p>
          )}
          {vm.evaluationExplanation && <p>{vm.evaluationExplanation}</p>}
        </Fold>
        <Fold
          id="costs"
          icon={<Activity size={17} />}
          title={t("Time and cost", "耗时与成本")}
          brief={vm.modelsLabel}
        >
          {relative ? (
            <>
              <p>
                {t(
                  "One unit equals one large-model input token. Output tokens weigh 4×. The small model uses 20% of each rate. This local run had no API bill.",
                  "大模型输入每 Token 计 1 单位，输出计 4 单位。小模型按对应单价的 20% 计。本地实测无 API 账单。",
                )}
              </p>
              <a
                className={s.link}
                href="https://github.com/lcxyalcx/SpecAgent-Lab/blob/main/docs/zh/quality-routing.md"
                target="_blank"
                rel="noreferrer"
              >
                {t("Original report (Chinese)", "原始实验报告")} <ArrowUpRight size={14} />
              </a>
            </>
          ) : simulated ? (
            <p>
              {t(
                "Lab Sim estimates timing, token use and cost.",
                "Lab Sim 的耗时、用量与费用均为模拟估算。",
              )}
            </p>
          ) : (
            <p>
              {t(
                "USD estimates cover model calls, including retries. Judge calls are excluded. A dash means no recorded value.",
                "美元估算含重试，不含裁判调用。破折号代表没有记录。",
              )}
            </p>
          )}
          {rescues.length > 0 && (
            <p>
              {t(
                "Turn totals already include retries. Check time includes any recheck.",
                "逐轮总计已含兜底。质检时间包含复检。",
              )}
            </p>
          )}
          <dl className={s.facts}>
            <dt>{t("Mean time per turn", "平均每轮耗时")}</dt>
            <dd>{elapsed(vm.averageTurnLatencyMs)}</dd>
            <dt>{t("Mean tokens per turn", "平均每轮 Token")}</dt>
            <dd>{vm.averageTurnTokens?.toLocaleString("en-US") ?? "—"}</dd>
            <dt>{t("Context retained", "上下文与完整历史的平均长度比")}</dt>
            <dd>{pct(vm.averageCompressionRatio)}</dd>
            {!single && (
              <>
                <dt>
                  {routed
                    ? t("Large model involvement", "大模型介入率")
                    : t("Review rate", "送审率")}
                </dt>
                <dd>{pct(vm.verifierEscalationRate)}</dd>
              </>
            )}
            {vm.summaryHints.draftAcceptanceRate !== null && (
              <>
                <dt>{t("Draft acceptance", "草稿采纳率")}</dt>
                <dd>{pct(vm.summaryHints.draftAcceptanceRate)}</dd>
              </>
            )}
            {vm.workflowFallbacks.length > 0 && (
              <>
                <dt>{t("Workflow retries", "流程回退")}</dt>
                <dd>{vm.workflowFallbacks.map((c) => formatFallback(c, locale)).join(" · ")}</dd>
              </>
            )}
          </dl>
        </Fold>
        <Fold
          id="tools"
          icon={<Wrench size={17} />}
          title={t("Tool calls", "工具调用")}
          brief={
            vm.toolErrorCount
              ? t(vm.toolErrorCount + " failed", vm.toolErrorCount + " 次失败")
              : vm.toolCallCount
          }
        >
          {!tools.length && (
            <p>
              {vm.toolCallCount
                ? t("No tool details saved.", "未保存工具明细。")
                : t("No tool calls.", "没有工具调用。")}
            </p>
          )}
          {tools.map((tool) => (
            <details key={tool.id} id={"tool-" + tool.sequence} className={s.tool}>
              <summary>
                <span>
                  #{tool.sequence} · {tool.toolName}
                </span>
                <span>{elapsed(tool.latencyMs)}</span>
                <b data-bad={tool.status === "FAILED"}>
                  {tool.status === "SUCCEEDED"
                    ? t("OK", "成功")
                    : tool.status === "FAILED"
                      ? t("Failed", "失败")
                      : tool.status}
                </b>
                <ChevronDown size={15} />
              </summary>
              {tool.turnNumber ? (
                <a className={s.link} href={"#turn-" + tool.turnNumber}>
                  {t("Turn ", "第 ")}
                  {tool.turnNumber}
                  {t("", " 轮")} ↗
                </a>
              ) : (
                t("No linked turn", "未关联轮次")
              )}
              {tool.rejectedCandidate && (
                <p>{t("From the discarded candidate", "来自被替换的候选回答")}</p>
              )}
              <p>{t("Input", "输入")}</p>
              <pre>{printable(tool.input)}</pre>
              <p>{t("Output", "输出")}</p>
              <pre>{printable(tool.output)}</pre>
              {tool.error != null && <pre>{printable(tool.error)}</pre>}
            </details>
          ))}
        </Fold>
        <Fold
          id="settings"
          icon={<SlidersHorizontal size={17} />}
          title={t("Run settings", "运行设置")}
          brief={sourceLabel}
        >
          <dl className={s.facts}>
            <dt>ID</dt>
            <dd>{vm.id}</dd>
            <dt>{t("Date", "时间")}</dt>
            <dd>{vm.createdAt.replace("T", " ").slice(0, 19)} UTC</dd>
            <dt>{t("Models", "模型")}</dt>
            <dd>{vm.modelsLabel}</dd>
            {vm.routerVersion && (
              <>
                <dt>{t("Router", "路由版本")}</dt>
                <dd>{vm.routerVersion}</dd>
              </>
            )}
            {meta.provider && (
              <>
                <dt>{t("Provider", "服务商")}</dt>
                <dd>{meta.provider}</dd>
              </>
            )}
            {meta.locale && (
              <>
                <dt>{t("Task language", "题目语言")}</dt>
                <dd>{meta.locale === "zh" ? t("Chinese", "中文") : t("English", "英文")}</dd>
              </>
            )}
            {meta.benchmarkId && (
              <>
                <dt>{t("Batch", "批次")}</dt>
                <dd>{meta.benchmarkId}</dd>
              </>
            )}
            {meta.taskId && (
              <>
                <dt>{t("Task", "题目")}</dt>
                <dd>{meta.taskId}</dd>
              </>
            )}
            {meta.category && (
              <>
                <dt>{t("Category", "领域")}</dt>
                <dd>{formatCategory(meta.category, locale)}</dd>
              </>
            )}
            {meta.difficulty != null && (
              <>
                <dt>{t("Difficulty", "难度")}</dt>
                <dd>{meta.difficulty}</dd>
              </>
            )}
          </dl>
          {vm.systemPrompt && (
            <>
              <h3>{t("System prompt", "系统提示词")}</h3>
              <p>{vm.systemPrompt}</p>
            </>
          )}
          {vm.workingMemory && (
            <>
              <h3>{t("Working memory", "工作记忆")}</h3>
              <p>{vm.workingMemory}</p>
            </>
          )}
        </Fold>
        {draft && (
          <Fold
            id="draft"
            icon={<FileText size={17} />}
            title={t("Last-turn draft", "末轮草稿")}
            brief={formatDecision(draft.verifierDecision, locale)}
          >
            <p>{draft.draftAnswer || t("Draft text unavailable.", "未保存草稿原文。")}</p>
            <p>{draft.verifierReason}</p>
            {draft.draftPlan.length > 0 && <p>{draft.draftPlan.join("\n")}</p>}
            {draft.expectedToolCalls.length > 0 && (
              <p>
                {t("Planned tools", "计划调用")} · {draft.expectedToolCalls.join(", ")}
              </p>
            )}
          </Fold>
        )}
        <Fold
          id="raw"
          icon={<FileText size={17} />}
          title={t("Saved data", "存档数据")}
          brief="JSON"
        >
          <details>
            <summary>{t("Input", "输入")}</summary>
            <pre>{printable(vm.rawInput)}</pre>
          </details>
          <details>
            <summary>{t("Output", "输出")}</summary>
            <pre>{printable(vm.rawOutput)}</pre>
          </details>
        </Fold>
      </div>
      {vm.rerunHref && (routed || (meta.locale && meta.locale !== locale)) && (
        <p className={s.foot}>
          {meta.locale &&
            meta.locale !== locale &&
            (meta.locale === "zh"
              ? t("Switch to Chinese for the original task. ", "复测中文原题请切换到中文。")
              : t("Switch to English for the original task. ", "复测英文原题请切换到英文。"))}
          {routed &&
            t(
              "Retesting carries over the task only. Select the provider and routing policy again.",
              "复测只带入题目，需重新选择服务商和路由策略。",
            )}
        </p>
      )}
    </div>
  );
}
