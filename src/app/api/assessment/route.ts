import { evalCases } from "@/lib/assessment/cases";
import { runRequest } from "@/lib/assessment/protocol";
import { runExperiment, selectTasks } from "@/lib/assessment/run";
import { experimentStore } from "@/lib/assessment/store";
import type { RunEvent } from "@/lib/assessment/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const store = experimentStore();
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (id !== null) {
      const exp = await store.get(id);
      return exp
        ? Response.json(exp, { headers })
        : Response.json({ message: "未找到该批次。" }, { status: 404 });
    }
    const [demo, history] = await Promise.all([store.get("demo"), store.history()]);
    return Response.json({ cases: evalCases, demo, history }, { headers });
  } catch {
    return Response.json({ message: "无法读取实验记录，请检查本地数据目录。" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const parsed = runRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      {
        message:
          issue.code === "custom" && issue.message !== "Invalid input"
            ? issue.message
            : "请检查实验名、任务集、模型、供应商和凭证。",
      },
      { status: 400 },
    );
  }
  try {
    selectTasks(parsed.data);
  } catch {
    return Response.json({ message: "所选任务不在当前题集中。" }, { status: 400 });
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
        await store.save(experiment);
        write({ type: "complete", experiment });
      } catch {
        write({ type: "error", message: "实验未完整保存，请检查存储目录或重新运行。" });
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
