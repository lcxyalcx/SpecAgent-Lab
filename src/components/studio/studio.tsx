"use client";

import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileJson, FileSpreadsheet, LoaderCircle, RefreshCw } from "lucide-react";
import { ApiConfigCard } from "@/components/home/api-config-card";
import type { AiProvider } from "@/lib/ai/catalog";
import { calibration, compare, isComplete, summarize } from "@/lib/assessment/stats";
import type { EvalCase, Experiment, StudioData } from "@/lib/assessment/types";
import { defaultPair, type Pair, type CaseFilter } from "./labels";
import { Action, Failure, Frame, Popup, readSection } from "./ui";
import { Overview } from "./overview";
import { Compare, History } from "./analysis";
import { Diagnosis } from "./diagnosis";
import { ReviewDesk } from "./review";
import { CreateExperiment, type RunScope } from "./run";
import { TaskLibrary, LibrarySearch } from "./task-library";

async function get<T>(suffix = "", signal?: AbortSignal, chinese = false): Promise<T> {
  const res = await fetch("/api/assessment" + suffix, { cache: "no-store", signal });
  const body = await res.json();
  if (!res.ok)
    throw new Error(
      body.message ?? (chinese ? "无法加载实验。" : "Could not load this experiment."),
    );
  return body;
}

function Export({ exp, pair, close }: { exp: Experiment; pair: Pair; close: () => void }) {
  const { locale } = useLocale();
  const { countLabel, tr } = studioLabels(locale);

  function download(csv: boolean) {
    const rows = exp.arms.map((a) => ({
      ...a,
      locale: exp.locale ?? "en",
      datasetVersion: exp.datasetVersion,
      ...summarize(exp, a.id),
    }));
    let text: string;
    if (csv) {
      const fields = [
        "id",
        "model",
        "strategy",
        "locale",
        "datasetVersion",
        "total",
        "passed",
        "passRate",
        "missing",
        "errors",
        "p50",
        "p95",
        "costPerSuccess",
        "avgTokens",
      ] as const;
      text =
        "\uFEFF" +
        [
          fields.join(","),
          ...rows.map((row) =>
            fields.map((k) => '"' + String(row[k] ?? "").replaceAll('"', '""') + '"').join(","),
          ),
        ].join("\r\n");
    } else {
      text = JSON.stringify(
        {
          ...exp,
          summaries: rows,
          calibration: calibration(exp),
          comparison: pair.base && {
            base: pair.base.id,
            candidate: pair.candidate.id,
            ...compare(exp, pair.base.id, pair.candidate.id),
          },
        },
        null,
        2,
      );
    }
    const link = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([text], { type: csv ? "text/csv;charset=utf-8" : "application/json" }),
    );
    link.href = url;
    link.download = "specagent-" + exp.id + (csv ? ".csv" : ".json");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    close();
  }
  return (
    <Popup title={tr("Export experiment", "导出实验")} close={close}>
      <p>
        {exp.name} · {countLabel(exp.trials.length, "run")}
      </p>
      <Action onClick={() => download(false)}>
        <FileJson size={16} />
        {tr("Full results · JSON", "完整结果 · JSON")}
      </Action>
      <p className="ev-muted">
        {tr(
          "Includes answers, tool calls, scores, reviewer IDs and notes. Check for sensitive details before sharing.",
          "包含回答、工具调用、评分、评审人 ID 和备注。分享前请检查是否含有敏感信息。",
        )}
      </p>
      <Action onClick={() => download(true)}>
        <FileSpreadsheet size={16} />
        {tr("Summary by group · CSV", "分组汇总 · CSV")}
      </Action>
    </Popup>
  );
}

export function Studio({ defaultProvider }: { defaultProvider: AiProvider }) {
  const { locale } = useLocale();
  const { countLabel, tr } = studioLabels(locale);

  const [path, setPath] = useState("dataset");
  const section = readSection(path);
  const [query, search] = useState("");
  const [data, setData] = useState<StudioData>();
  const [exp, setExp] = useState<Experiment>();
  const [pair, setPair] = useState<Pair>();
  const [filter, setFilter] = useState<CaseFilter>({});
  const [error, setError] = useState("");
  const params = useSearchParams();
  const requested = params.getAll("experiment").length > 1 ? "" : params.get("experiment");
  const activeId = requested ?? data?.demo.id;
  const loading = !!data && activeId !== exp?.id;
  const [retry, setRetry] = useState(0);
  const [creating, setCreating] = useState<{ task?: EvalCase; scope?: RunScope }>();
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    function sync() {
      setPath(window.location.hash.slice(1) || "dataset");
      search("");
      window.scrollTo(0, 0);
    }
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    const controller = new AbortController();
    get<StudioData>("?locale=" + locale, controller.signal, locale === "zh")
      .then((result) => {
        if (controller.signal.aborted) return;
        setError("");
        setData(result);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [retry, locale]);
  useEffect(() => {
    if (!data || !loading) return;
    const controller = new AbortController();
    const request = requested === null ? Promise.resolve(data.demo) :
      get<Experiment>("?locale=" + locale + "&id=" + encodeURIComponent(requested), controller.signal, locale === "zh");
    request.then((e) => {
      if (controller.signal.aborted) return;
      setExp(e);
      setPair(defaultPair(e));
      setFilter({});
      setError("");
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [data, loading, locale, requested, retry]);

  function open(id: string) {
    const url = new URL(window.location.href);
    if (id.startsWith("demo")) url.searchParams.delete("experiment");
    else url.searchParams.set("experiment", id);
    url.hash = "overview";
    window.history.pushState(null, "", url);
    setPath("overview");
    setExporting(false);
    setError("");
    window.scrollTo(0, 0);
  }
  function show(e: Experiment) {
    setExp(e);
    setPair(defaultPair(e));
    setFilter({});
    open(e.id);
  }
  function inspect(next: CaseFilter) {
    setFilter(next);
    window.location.assign("#cases");
  }
  const view = exp && pair && { exp, pair, setPair, inspect };
  return (
    <Frame
      section={section}
      create={() => setCreating({})}
      toolbar={
        <LibrarySearch value={query} onSearch={search} home={!path.startsWith("dataset/")} />
      }
      busy={loading}
      download={exp && !loading ? () => setExporting(true) : undefined}
    >
      {error && (
        <Failure>
          {error}{" "}
          <Action
            onClick={() => {
              setError("");
              if (!data || loading) setRetry(retry + 1);
            }}
          >
            {data && !loading ? tr("Close", "关闭") : tr("Try again", "重试")}
          </Action>
          {loading && <Link href="/#history" className="ev-link" onClick={() => {
            setPath("history");
            setError("");
          }}>{tr("Experiment history", "实验记录")}</Link>}
        </Failure>
      )}
      {section === "settings" ? (
        <ApiConfigCard defaultProvider={defaultProvider} />
      ) : data && !loading && view && exp && pair ? (
        <>
          {exp.locale && exp.locale !== locale && !["dataset", "history"].includes(section) && (
            <p className="ev-muted ev-row ev-wrap">
              {tr(
                "Recorded in Chinese. The original prompts and responses are preserved.",
                "这份实验用英文运行，题目与回答保留原文。",
              )}
              <Action quiet onClick={() => show(data.demo)}>
                {tr("Open English sample", "打开中文示例")}
              </Action>
            </p>
          )}
          {section === "overview" && (
            <>
              {exp.trials.some((t) => !isComplete(t) || t.judgeError) && (
                <Failure>
                  {countLabel(exp.trials.filter((t) => !isComplete(t)).length, "run")}
                  {tr(" incomplete. ", "未完成。")}
                  {countLabel(exp.trials.filter((t) => t.judgeError).length, "review")}
                  {tr(" failed.", "失败。")}
                  <Action quiet onClick={() => inspect({ status: "errors" })}>
                    {tr("View details", "查看详情")}
                  </Action>
                </Failure>
              )}
              <Overview {...view} />
            </>
          )}
          {section === "history" &&
            (loading ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <History exp={exp} history={[...data.history, data.demo]} open={open} />
            ))}
          {section === "dataset" && (
            <TaskLibrary
              key={locale + path}
              cases={data.cases}
              create={setCreating}
              path={path}
              query={query.trim()}
              reset={() => search("")}
              demo={() => show(data.demo)}
            />
          )}
          {section === "compare" && <Compare {...view} cases={data.cases} />}
          {section === "cases" && (
            <Diagnosis key={exp.id} exp={exp} cases={data.cases} filter={filter} />
          )}
          {section === "review" && (
            <ReviewDesk
              key={exp.id}
              exp={exp}
              inspect={inspect}
              save={(updated) => {
                if (updated.id === data.demo.id) {
                  setData({ ...data, demo: { ...data.demo, reviews: updated.reviews } });
                }
                setExp((current) =>
                  current?.id === updated.id ? { ...current, reviews: updated.reviews } : current,
                );
              }}
            />
          )}
        </>
      ) : (
        !error && (
          <div className="ev-row ev-muted" role="status">
            <RefreshCw className="animate-spin" size={16} />
            {tr("Loading…", "加载中…")}
          </div>
        )
      )}
      {creating && data && (
        <CreateExperiment
          {...creating}
          cases={data.cases}
          close={() => setCreating(undefined)}
          complete={(e) => {
            setCreating(undefined);
            setData({ ...data, history: [e, ...data.history] });
            show(e);
          }}
        />
      )}
      {exporting && !loading && exp && pair && (
        <Export exp={exp} pair={pair} close={() => setExporting(false)} />
      )}
    </Frame>
  );
}
