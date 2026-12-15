"use client";

import { useEffect, useState } from "react";
import { FileJson, FileSpreadsheet, LoaderCircle, RefreshCw } from "lucide-react";
import { ApiConfigCard } from "@/components/home/api-config-card";
import type { AiProvider } from "@/lib/ai/catalog";
import { calibration, compare, summarize } from "@/lib/assessment/stats";
import type { EvalCase, Experiment, StudioData } from "@/lib/assessment/types";
import { defaultPair, type Pair, type CaseFilter } from "./labels";
import { Action, Failure, Frame, Popup, readSection, type Section } from "./ui";
import { Overview } from "./overview";
import { Compare, Dataset, History } from "./analysis";
import { Diagnosis } from "./diagnosis";
import { ReviewDesk } from "./review";
import { CreateExperiment } from "./run";

async function get<T>(suffix = "", signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/assessment" + suffix, { cache: "no-store", signal });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message ?? "读取实验失败");
  return body;
}

function Export({ exp, pair, close }: { exp: Experiment; pair: Pair; close: () => void }) {
  function download(csv: boolean) {
    const rows = exp.arms.map((a) => ({ ...a, ...summarize(exp, a.id) }));
    let text: string;
    if (csv) {
      const fields = [
        "id",
        "model",
        "strategy",
        "total",
        "passed",
        "passRate",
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
    <Popup title="导出当前实验" close={close}>
      <p>
        {exp.name} · {exp.trials.length} 条会话
      </p>
      <Action onClick={() => download(false)}>
        <FileJson size={16} />
        完整记录 · JSON
      </Action>
      <p className="ev-muted">包含模型输出、工具轨迹、评分、评审代号与备注，请核对后再分享。</p>
      <Action onClick={() => download(true)}>
        <FileSpreadsheet size={16} />
        实验组汇总 · CSV
      </Action>
    </Popup>
  );
}

export function Studio({ defaultProvider }: { defaultProvider: AiProvider }) {
  const [section, setSection] = useState<Section>("overview");
  const [data, setData] = useState<StudioData>();
  const [exp, setExp] = useState<Experiment>();
  const [pair, setPair] = useState<Pair>();
  const [filter, setFilter] = useState<CaseFilter>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [creating, setCreating] = useState<EvalCase | true>();
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    function sync() {
      setSection(readSection());
      window.scrollTo(0, 0);
    }
    sync();
    window.addEventListener("hashchange", sync);
    const controller = new AbortController();
    get<StudioData>("", controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setExp(result.demo);
        setPair(defaultPair(result.demo));
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", sync);
    };
  }, [retry]);
  function show(e: Experiment) {
    setExp(e);
    setPair(defaultPair(e));
    setFilter({});
    setError("");
    window.location.hash = "overview";
    window.scrollTo(0, 0);
  }
  async function open(id: string) {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      show(await get<Experiment>("?id=" + encodeURIComponent(id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取实验失败");
    } finally {
      setLoading(false);
    }
  }
  function inspect(next: CaseFilter) {
    setFilter(next);
    window.location.hash = "cases";
  }
  const view = exp && pair && { exp, pair, setPair, inspect };
  return (
    <Frame
      section={section}
      create={() => setCreating(true)}
      busy={loading}
      download={exp && !loading ? () => setExporting(true) : undefined}
    >
      {error && (
        <Failure>
          {error}{" "}
          <Action
            onClick={() => {
              setError("");
              if (!data) setRetry(retry + 1);
            }}
          >
            {data ? "关闭" : "重试"}
          </Action>
        </Failure>
      )}
      {section === "settings" ? (
        <ApiConfigCard defaultProvider={defaultProvider} />
      ) : data && view && exp && pair ? (
        <>
          {section === "overview" && (
            <>
              {exp.trials.some((t) => t.error || t.judgeError) && (
                <Failure>
                  有 {exp.trials.filter((t) => t.error).length} 条执行异常，
                  {exp.trials.filter((t) => t.judgeError).length} 条解释评分失败。
                  <Action quiet onClick={() => inspect({ all: true })}>
                    查看详情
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
          {section === "dataset" && <Dataset cases={data.cases} create={setCreating} />}
          {section === "compare" && <Compare {...view} cases={data.cases} />}
          {section === "cases" && <Diagnosis exp={exp} cases={data.cases} filter={filter} />}
          {section === "review" && (
            <ReviewDesk
              key={exp.id}
              exp={exp}
              save={(updated) =>
                setExp((current) =>
                  current?.id === updated.id ? { ...current, reviews: updated.reviews } : current,
                )
              }
            />
          )}
        </>
      ) : (
        !error && (
          <div className="ev-row ev-muted" role="status">
            <RefreshCw className="animate-spin" size={16} />
            正在读取实验…
          </div>
        )
      )}
      {creating && data && (
        <CreateExperiment
          task={creating === true ? undefined : creating}
          cases={data.cases}
          close={() => setCreating(undefined)}
          complete={(e) => {
            setCreating(undefined);
            setData({ ...data, history: [e, ...data.history] });
            show(e);
          }}
        />
      )}
      {exporting && exp && pair && (
        <Export exp={exp} pair={pair} close={() => setExporting(false)} />
      )}
    </Frame>
  );
}
