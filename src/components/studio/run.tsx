import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
} from "@/lib/ai/catalog";
import type { ApiProviderConfig } from "@/lib/ai/config";
import type { EvalCase, Experiment, RunRequest, RunEvent, Strategy } from "@/lib/assessment/types";
import { modelName, splits, strategies } from "./labels";
import { Action, Failure, Pick, Popup } from "./ui";

type Progress = Extract<RunEvent, { type: "progress" }>;
async function run(request: RunRequest, update: (progress: Progress) => void, signal: AbortSignal) {
  const res = await fetch("/api/assessment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok) throw new Error((await res.json()).message ?? "无法启动实验");
  if (!res.body) throw new Error("没有收到实验结果。");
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
    if (done) throw new Error("连接中断，请在实验记录中核实完成情况。");
  }
}

type RunProps = {
  cases: EvalCase[];
  task?: EvalCase;
  close: () => void;
  complete: (exp: Experiment) => void;
};
export function CreateExperiment(props: RunProps) {
  const { providerConfig, isConfigured, isLocalSimulation } = useLocalApiConfig();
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
          ? "已中止请求，未保存部分结果。已发送的请求可能计费，请在实验记录中核实最终状态。"
          : e instanceof Error
            ? e.message
            : "实验失败，请检查连接。",
      );
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }
  return (
    <Popup
      title="新建实验"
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
          本地模拟
        </Action>
        <Action
          disabled={busy}
          aria-pressed={remote}
          onClick={() => {
            setRemote(true);
            setError("");
          }}
        >
          真实模型
        </Action>
      </div>
      {config ? (
        <Plan
          key={config.provider}
          {...props}
          config={config}
          submit={submit}
          busy={busy}
          progress={progress}
          error={error}
          abort={() => controller.current?.abort()}
        />
      ) : (
        <div className="ev-box ev-stack">
          真实调用需要在本浏览器保存 OpenAI 或 SiliconFlow 凭证。
          <a href="#settings" className="ev-btn" onClick={props.close}>
            前往 API 配置
          </a>
        </div>
      )}
    </Popup>
  );
}

function Plan({
  cases,
  task,
  config,
  submit,
  busy,
  progress,
  error,
  abort,
}: RunProps & {
  abort: () => void;
  config: ApiProviderConfig;
  submit: (request: RunRequest) => void;
  busy: boolean;
  progress?: Progress;
  error: string;
}) {
  const sim = config.provider === "lab_sim";
  const options = getModelOptionsForProvider(config.provider);
  const [name, setName] = useState(task?.title ?? "多轮商品选型 · 工具对照");
  const [split, setSplit] = useState<EvalCase["split"]>(task?.split ?? "dev");
  const [id, setId] = useState(
    task?.id ?? (sim ? "" : (cases.find((c) => c.split === split)?.id ?? "")),
  );
  const [dual, setDual] = useState(sim);
  const [first, setFirst] = useState<string>(sim ? "specagent/lab-sim-fast" : options[0]);
  const [second, setSecond] = useState<string>(sim ? "specagent/lab-sim-balanced" : options[1]);
  const [versions, setVersions] = useState<Strategy[]>(["original", "strict"]);
  const [judge, setJudge] = useState(sim);
  const [judgeName, setJudgeName] = useState<string>(
    getDefaultModelsForProvider(config.provider).judge,
  );
  const [priced, setPriced] = useState(false);
  const tasks = cases.filter((c) => c.split === split);
  const models = (dual ? [first, second] : [first]).map((m) => m.trim());
  const samples = (id ? 1 : tasks.length) * models.length * versions.length;
  const requests = samples * (8 + Number(judge));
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
              {modelName(o)}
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
          name: name.trim(),
          split,
          models,
          strategies: versions,
          providerConfig: config,
          caseIds: id ? [id] : undefined,
          judgeModel: judge ? judgeName.trim() : undefined,
          prices,
        });
      }}
    >
      <fieldset disabled={busy} className="ev-stack">
        <label>
          实验名称
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <div className="ev-cols">
          <label>
            评测集
            <Pick
              value={split}
              onPick={(v) => {
                setSplit(v as EvalCase["split"]);
                setId(sim ? "" : (cases.find((c) => c.split === v)?.id ?? ""));
              }}
            >
              {Object.entries(splits).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Pick>
          </label>
          <label>
            题目范围
            <Pick value={id} onPick={setId}>
              <option value="">全部 {tasks.length} 题</option>
              {tasks.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Pick>
          </label>
        </div>
        <div className="ev-row ev-wrap">
          <b>{getProviderLabel(config.provider)}</b>
          <Action aria-pressed={!dual} onClick={() => setDual(false)}>
            单模型
          </Action>
          <Action aria-pressed={dual} onClick={() => setDual(true)}>
            双模型
          </Action>
        </div>
        <datalist id="ev-models">
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        <div className="ev-cols">
          <label>模型 A{field(first, setFirst)}</label>
          {dual && <label>模型 B{field(second, setSecond)}</label>}
        </div>
        {dual && first.trim() === second.trim() && <Failure>请选择两个不同的模型。</Failure>}
        <div className="ev-row ev-wrap">
          <b>工具版本</b>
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
        <p className="ev-muted">
          原版按相关性召回，改版要求商品满足全部标签。两者均限制类别与预算。
        </p>
        <label className="ev-row">
          <input type="checkbox" checked={judge} onChange={(e) => setJudge(e.target.checked)} />
          解释质量评委{sim && "（规则模拟）"}
        </label>
        {!sim && judge && <label>评委模型{field(judgeName, setJudgeName)}</label>}
        {!sim && judge && models.includes(judgeName.trim()) && (
          <p className="ev-down">评委与受评模型相同，可能存在自评偏差。</p>
        )}
        {!sim && (
          <label className="ev-row">
            <input type="checkbox" checked={priced} onChange={(e) => setPriced(e.target.checked)} />
            设置每百万 tokens 单价（美元）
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
                    placeholder={k === "in" ? "输入单价" : "输出单价"}
                  />
                ))}
              </div>
            </div>
          ))}
        <div className="ev-box">
          <b>
            {samples} 条会话 · {sim ? "0 次外部调用" : "预计最多 " + requests + " 次模型请求"}
          </b>
          {!sim && (
            <p>
              每题每组 4 轮 × 2 次生成{judge && " + 1 次解释评审"}，会向{" "}
              {config.baseURL || getProviderLabel(config.provider)} 发送题目与对话，可能产生费用。
            </p>
          )}
        </div>
        {!sim && (
          <label className="ev-row">
            <input key={requests} type="checkbox" required />
            我已核对请求量和费用，确认调用真实模型
          </label>
        )}
      </fieldset>
      {error && <Failure>{error}</Failure>}
      {busy ? (
        <div role="status" className="ev-stack">
          <progress value={progress?.completed} max={samples} />
          {progress
            ? `已完成 ${progress.completed} / ${samples} · ${progress.caseId} · ${progress.armId}`
            : "正在运行，请保持页面打开…"}
          <Action onClick={abort}>中止实验</Action>
        </div>
      ) : (
        <Action primary type="submit" disabled={!valid}>
          <Play size={15} />
          {sim ? "开始模拟实验" : "确认调用真实模型"}
        </Action>
      )}
    </form>
  );
}
