import { casesFor } from "@/lib/assessment/cases";
import { runRequest } from "@/lib/assessment/protocol";
import { demoId, runExperiment, selectTasks } from "@/lib/assessment/run";
import { experimentStore } from "@/lib/assessment/store";
import type { RunEvent } from "@/lib/assessment/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const locale = params.get("locale") ?? "en";
  if (locale !== "en" && locale !== "zh")
    return Response.json({ message: "Choose en or zh." }, { status: 400 });
  const store = experimentStore();
  try {
    if (id !== null) {
      const exp = await store.get(id);
      return exp
        ? Response.json(exp, { headers })
        : Response.json(
            { message: locale === "zh" ? "未找到此实验。" : "Experiment not found." },
            { status: 404 },
          );
    }
    const [demo, history] = await Promise.all([store.get(demoId(locale)), store.history(locale)]);
    return Response.json({ cases: casesFor(locale), demo, history }, { headers });
  } catch {
    return Response.json(
      {
        message:
          locale === "zh"
            ? "无法加载实验，请检查数据目录。"
            : "Could not load experiments. Check the data directory.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const zh = body?.locale === "zh";
  const parsed = runRequest.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      {
        message: zh
          ? "请检查实验名称、任务、模型与 API 设置。"
          : issue.code === "custom" && issue.message !== "Invalid input"
            ? issue.message
            : "Check the experiment name, tasks, models and API settings.",
      },
      { status: 400 },
    );
  }
  try {
    selectTasks(parsed.data);
  } catch {
    return Response.json(
      { message: zh ? "请选择当前题集中的任务。" : "Choose tasks from the selected split." },
      { status: 400 },
    );
  }
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const write = (event: RunEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      try {
        const experiment = await runExperiment(parsed.data, { signal, onProgress: write });
        signal.throwIfAborted();
        await experimentStore().save(experiment);
        write({ type: "complete", experiment });
      } catch {
        write({
          type: "error",
          message: zh
            ? "无法保存实验，请检查数据目录后重试。"
            : "The run could not be saved. Check the data directory before retrying.",
        });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, {
    headers: {
      ...headers,
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
