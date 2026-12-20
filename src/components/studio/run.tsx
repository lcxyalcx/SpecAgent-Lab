import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
} from "@/lib/ai/catalog";
import type { ApiProviderConfig } from "@/lib/ai/config";
import { useLocale } from "@/components/locale";
import { translate } from "@/lib/locale";
import { getChangeLabels } from "@/lib/assessment/stats";
import type { EvalCase, Experiment, RunRequest, RunEvent, Strategy } from "@/lib/assessment/types";
import { modelName, getSplits, getStrategies } from "./labels";
import { Action, Failure, Pick, Popup } from "./ui";

type Progress = Extract<RunEvent, { type: "progress" }>;
async function run(request: RunRequest, update: (progress: Progress) => void, signal: AbortSignal) {
  const t = translate(request.locale ?? "en");
  const res = await fetch("/api/assessment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok) throw new Error((await res.json()).message ?? t("Could not start the experiment.", "无法启动实验。"));
  if (!res.body) throw new Error(t("The server returned no results.", "服务器未返回结果。"));
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    const lines = (buffer + (value ?? "") + (done ? "\n" : "")).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event: RunEvent = JSON.parse(line);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "complete") return event.experiment;
      update(event);
    }
    if (done)
      throw new Error(t("Connection lost. Check Experiment history to see if the run finished.", "连接已断开，可在实验记录中查看是否完成。"));
  }
}

export type RunScope = { label: string; caseIds: string[] };
type RunProps = {
  cases: EvalCase[];
  task?: EvalCase;
  scope?: RunScope;
  close: () => void;
  complete: (exp: Experiment) => void;
};

function useTaskSelection({ cases, task, scope }: RunProps) {
  const { locale } = useLocale();
  const changeLabels = getChangeLabels(locale);
  const first = cases.find((c) => c.id === scope?.caseIds[0]);
  const [split, setSplit] = useState<EvalCase["split"]>(task?.split ?? first?.split ?? "dev");
  const tasks = cases.filter((c) => c.split === split);
  const groups = Object.entries(changeLabels)
    .map(([key, label]) => ({ key, label, tasks: tasks.filter((c) => c.change === key) }))
    .filter((g) => g.tasks.length);
  const fromLibrary = tasks.filter((c) => scope?.caseIds.includes(c.id));
  const valid = scope && fromLibrary.length > 0 && fromLibrary.length === scope.caseIds.length;
  // Reuse built-in options when the library passed exactly one task, a full type or a split.
  const libraryRange = !valid
    ? "invalid"
    : fromLibrary.length === 1
      ? fromLibrary[0].id
      : fromLibrary.length === tasks.length
        ? "all"
        : (groups.find(
            (g) =>
              g.tasks.length === fromLibrary.length &&
              g.tasks.every((t) => scope.caseIds.includes(t.id)),
          )?.key ?? "library");
  const [range, setRange] = useState(task?.id ?? (scope ? libraryRange : "all"));
  const group = groups.find((g) => g.key === range);
  const selected =
    range === "all"
      ? tasks
      : range === "library" && valid
        ? fromLibrary
        : (group?.tasks ?? tasks.filter((c) => c.id === range));
  const defaultName =
    range === "library"
      ? scope?.label
      : (group?.label ?? (selected.length === 1 ? selected[0].title : undefined));

  function switchSplit(next: EvalCase["split"]) {
    if (split === next) return;
    const choices = cases.filter((c) => c.split === next);
    const sameType = choices.filter((c) => c.change === selected[0]?.change);
    // An explicit choice is required to increase the number of tasks.
    const keepGroup = group && sameType.length && sameType.length <= selected.length;
    setSplit(next);
    setRange(keepGroup ? group.key : ((sameType[0] ?? choices[0])?.id ?? "invalid"));
  }
  return {
    split,
    switchSplit,
    range,
    setRange,
    tasks,
    groups,
    selected,
    defaultName,
    customScope: libraryRange === "library" ? scope : undefined,
  };
}

export function CreateExperiment(props: RunProps) {
  const { t } = useLocale();
  const { providerConfig, isConfigured, isLocalSimulation } = useLocalApiConfig();
  const selection = useTaskSelection(props);
  const [remote, setRemote] = useState(false);
  const [progress, update] = useState<Progress>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const config = remote
    ? isConfigured && !isLocalSimulation
      ? providerConfig
      : null
    : { provider: "lab_sim" as const, apiKey: "" };
  async function submit(request: RunRequest) {
    if (controller.current) return;
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError("");
    update(undefined);
    try {
      props.complete(await run(request, update, current.signal));
    } catch (e) {
      setError(
        current.signal.aborted
          ? t("Experiment stopped. Partial results were discarded.", "已停止实验，未保存本次结果。") +
              (remote ? t(" Your provider may still charge for requests already sent.", "已发出的请求仍可能产生费用。") : "")
          : e instanceof Error
            ? e.message
            : t("Experiment failed. Check your connection.", "实验失败，请检查网络连接。"),
      );
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }
  return (
    <Popup
      title={t("New experiment", "新建实验")}
      close={() => {
        if (!busy) props.close();
      }}
    >
      <div className="ev-row">
        <Action
          disabled={busy}
          aria-pressed={!remote}
          onClick={() => {
            setRemote(false);
            setError("");
          }}
        >
          {t("Local", "本地运行")}
        </Action>
        <Action
          disabled={busy}
          aria-pressed={remote}
          onClick={() => {
            if (!remote && selection.selected.length > 1) {
              selection.setRange(selection.selected[0].id);
            }
            setRemote(true);
            setError("");
          }}
        >
          {t("Live models", "调用模型")}
        </Action>
      </div>
      {config ? (
        <Plan
          key={config.provider}
          selection={selection}
          config={config}
          submit={submit}
          busy={busy}
          progress={progress}
          error={error}
          abort={() => controller.current?.abort()}
        />
      ) : (
        <div className="ev-box ev-stack">
          {t("Save an OpenAI or SiliconFlow API key in this browser to run live models.", "请先在此浏览器中保存 OpenAI 或 SiliconFlow 的 API 密钥。")}
          <a href="#settings" className="ev-btn" onClick={props.close}>
            {t("Open API settings", "打开 API 设置")}
          </a>
        </div>
      )}
    </Popup>
  );
}

function Plan({
  selection,
  config,
  submit,
  busy,
  progress,
  error,
  abort,
}: {
  selection: ReturnType<typeof useTaskSelection>;
  abort: () => void;
  config: ApiProviderConfig;
  submit: (request: RunRequest) => void;
  busy: boolean;
  progress?: Progress;
  error: string;
}) {
  const { locale, t } = useLocale();
  const splits = getSplits(locale);
  const strategies = getStrategies(locale);
  const changeLabels = getChangeLabels(locale);
  const sim = config.provider === "lab_sim";
  const options = getModelOptionsForProvider(config.provider);
  const { split, switchSplit, range, setRange, tasks, groups, selected, defaultName, customScope } =
    selection;
  const caseIds = selected.map((c) => c.id);
  const [customName, setName] = useState<string>();
  const name = customName ?? (defaultName || t("Product selection · Tool comparison", "商品推荐 · 检索策略对比")).slice(0, 100);
  const [dual, setDual] = useState(sim);
  const [first, setFirst] = useState<string>(sim ? "specagent/lab-sim-fast" : options[0]);
  const [second, setSecond] = useState<string>(sim ? "specagent/lab-sim-balanced" : options[1]);
  const [versions, setVersions] = useState<Strategy[]>(["original", "strict"]);
  const [judge, setJudge] = useState(sim);
  const [judgeName, setJudgeName] = useState<string>(
    getDefaultModelsForProvider(config.provider).judge,
  );
  const [priced, setPriced] = useState(false);
  const models = (dual ? [first, second] : [first]).map((m) => m.trim());
  const armCount = models.length * versions.length;
  const samples = selected.length * armCount;
  const turns = selected.reduce((sum, task) => sum + task.turns.length, 0) * armCount;
  const requests = turns * 2 + samples * Number(judge);
  const unique = [...new Set([...models, ...(judge ? [judgeName.trim()] : [])])];
  const valid =
    !!name.trim() &&
    models.every(Boolean) &&
    (!dual || models[0] !== models[1]) &&
    samples > 0 &&
    (!judge || !!judgeName.trim());
  const field = (value: string, onPick: (v: string) => void) =>
    sim ? (
      <Pick value={value} onPick={onPick}>
        {options
          .filter((o) => !o.endsWith("auditor"))
          .map((o) => (
            <option key={o} value={o}>
              {modelName(o, locale)}
            </option>
          ))}
      </Pick>
    ) : (
      <input
        list="ev-models"
        value={value}
        onChange={(e) => onPick(e.target.value)}
        required
        maxLength={128}
      />
    );
  return (
    <form
      className="ev-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || busy) return;
        const data = new FormData(e.currentTarget);
        const prices = priced
          ? Object.fromEntries(
              unique.map((m, i) => [
                m,
                { input: Number(data.get("in" + i)), output: Number(data.get("out" + i)) },
              ]),
            )
          : undefined;
        submit({
          locale,
          name: name.trim(),
          split,
          models,
          strategies: versions,
          providerConfig: config,
          caseIds,
          judgeModel: judge ? judgeName.trim() : undefined,
          prices,
        });
      }}
    >
      <fieldset disabled={busy} className="ev-stack">
        <label>
          {t("Experiment name", "实验名称")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <div className="ev-cols">
          <label>
            {t("Dataset split", "数据集")}
            <Pick
              aria-label={t("Dataset split", "数据集")}
              value={split}
              onPick={(v) => switchSplit(v as EvalCase["split"])}
            >
              {Object.entries(splits).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Pick>
          </label>
          <label>
            {t("Task selection", "任务范围")}
            <Pick aria-label={t("Task selection", "任务范围")} value={range} onPick={setRange}>
              {range === "invalid" && (
                <option value="invalid" disabled>
                  {t("Choose tasks", "请选择任务")}
                </option>
              )}
              {customScope && (
                <optgroup label={t("From task library", "来自任务库")}>
                  <option value="library">
                    {customScope.label} ({customScope.caseIds.length})
                  </option>
                </optgroup>
              )}
              <option value="all">{t("All tasks", "全部任务")} ({tasks.length})</option>
              <optgroup label={t("By task type", "按任务类型")}>
                {groups.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label} ({g.tasks.length})
                  </option>
                ))}
              </optgroup>
              <optgroup label={t("Individual tasks", "单个任务")}>
                {tasks.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} · {changeLabels[c.change]}
                  </option>
                ))}
              </optgroup>
            </Pick>
          </label>
        </div>
        {!selected.length && (
          <Failure>{t("Some tasks are missing or belong to another split. Choose tasks again.", "部分任务不存在或不在当前数据集中，请重新选择。")}</Failure>
        )}
        {!sim && selected.length === 1 && (
          <p className="ev-muted">
            {t("One task selected. Choose a task type or all tasks to run a batch.", "已选 1 个任务。要批量运行，可选择一个类型或全部任务。")}
          </p>
        )}
        <div className="ev-row ev-wrap">
          <b>{getProviderLabel(config.provider)}</b>
          <span className="ev-muted">{t("Tasks in English", "中文任务")}</span>
          <Action aria-pressed={!dual} onClick={() => setDual(false)}>
            {t("One model", "评测一款模型")}
          </Action>
          <Action aria-pressed={dual} onClick={() => setDual(true)}>
            {t("Two models", "对比两款模型")}
          </Action>
        </div>
        <datalist id="ev-models">
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        <div className="ev-cols">
          <label>
            {dual ? t("Model A", "模型 A") : t("Model", "模型")}
            {field(first, setFirst)}
          </label>
          {dual && <label>{t("Model B", "模型 B")}{field(second, setSecond)}</label>}
        </div>
        {dual && first.trim() === second.trim() && <Failure>{t("Choose two different models.", "请选择两个不同的模型。")}</Failure>}
        <div className="ev-row ev-wrap">
          <b>{t("Tools", "检索策略")}</b>
          {(["original", "strict"] as const).map((v) => (
            <label key={v} className="ev-row">
              <input
                type="checkbox"
                checked={versions.includes(v)}
                onChange={(e) =>
                  setVersions(e.target.checked ? [...versions, v] : versions.filter((k) => k !== v))
                }
              />
              {strategies[v]}
            </label>
          ))}
        </div>
        {!versions.length && <Failure>{t("Choose at least one tool version.", "请至少选择一种检索策略。")}</Failure>}
        <p className="ev-muted">
          {t("Both tools filter by category and budget. The original allows partial matches. Strict requires every tag.", "两种策略都先按品类和预算筛选。部分匹配只需商品名或标签命中一个关键词，全部匹配要求商品具备所有指定标签。")}
        </p>
        <label className="ev-row">
          <input type="checkbox" checked={judge} onChange={(e) => setJudge(e.target.checked)} />
          {sim ? t("Score explanations with local rules", "用本地规则评估回答中的解释") : t("Use a model to judge explanations", "用模型评估回答中的解释")}
        </label>
        {!sim && judge && <label>{t("Judge model", "评分模型")}{field(judgeName, setJudgeName)}</label>}
        {!sim && judge && models.includes(judgeName.trim()) && (
          <p className="ev-down">{t("A model may favor its own answers.", "模型给自己的回答打分时，结果可能偏高。")}</p>
        )}
        {!sim && (
          <label className="ev-row">
            <input type="checkbox" checked={priced} onChange={(e) => setPriced(e.target.checked)} />
            {t("Estimate cost with rates in USD per million tokens", "按每百万 token 的美元单价估算费用")}
          </label>
        )}
        {priced &&
          unique.map((m, i) => (
            <div key={m}>
              {m}
              <div className="ev-cols">
                {["in", "out"].map((k) => (
                  <input
                    key={k}
                    type="number"
                    min="0"
                    max="1000000"
                    step="any"
                    name={k + i}
                    required
                    aria-label={m + k}
                    placeholder={k === "in" ? t("Input rate", "输入单价") : t("Output rate", "输出单价")}
                  />
                ))}
              </div>
            </div>
          ))}
        <div className="ev-box" aria-live="polite">
          <b>
            {t(
              `${selected.length} ${selected.length === 1 ? "task" : "tasks"} × ${armCount} ${armCount === 1 ? "group" : "groups"} = ${samples} ${samples === 1 ? "conversation" : "conversations"}`,
              `${selected.length} 个任务 × ${armCount} 组 = ${samples} 次对话`,
            )}
          </b>
          <p>{sim ? t("Runs locally at no cost.", "本地运行，不产生费用。") : t(`Up to ${requests} model requests.`, `最多请求模型 ${requests} 次。`)}</p>
          {!sim && (
            <p>
              {t(
                `${turns} turns in total, with two calls per turn${judge ? " and one final review per conversation" : ""}. Prompts and responses go to ${config.baseURL || getProviderLabel(config.provider)}. Usage charges apply.`,
                `合计 ${turns} 轮，每轮调用模型 2 次${judge ? "，每段对话结束后再评分 1 次" : ""}。提示词和回答将发送给 ${config.baseURL || getProviderLabel(config.provider)}，按实际用量收费。`,
              )}
            </p>
          )}
        </div>
        {!sim && (
          <label className="ev-row">
            <input
              key={JSON.stringify([locale, caseIds, models, versions, judge && judgeName, priced])}
              type="checkbox"
              required
            />
            {t("I’ve reviewed the request count and agree to the charges.", "我已核对请求次数，同意承担相应费用。")}
          </label>
        )}
      </fieldset>
      {error && <Failure>{error}</Failure>}
      {busy ? (
        <div role="status" className="ev-stack">
          <progress value={progress?.completed} max={samples} />
          {progress
            ? t(`Completed ${progress.completed} of ${samples} · ${progress.caseId} · ${progress.armId}`, `已完成 ${progress.completed} / ${samples} · ${progress.caseId} · ${progress.armId}`)
            : t("Running… Keep this page open.", "正在运行，请勿关闭页面。")}
          <Action onClick={abort}>{t("Stop experiment", "停止实验")}</Action>
        </div>
      ) : (
        <Action primary type="submit" disabled={!valid}>
          <Play size={15} />
          {sim ? t("Run experiment", "运行实验") : t("Run live experiment", "调用模型并运行")}
        </Action>
      )}
    </form>
  );
}
