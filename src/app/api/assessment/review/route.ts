import { reviewRequest } from "@/lib/assessment/protocol";
import { experimentStore } from "@/lib/assessment/store";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const zh =
    body?.locale === "zh" ||
    body?.id === "demo-zh" ||
    new URL(request.url).searchParams.get("locale") === "zh";
  const parsed = reviewRequest.safeParse(body);
  if (!parsed.success)
    return Response.json(
      {
        message: zh ? "请检查评审人代号、评分和备注。" : "Check the reviewer ID, rating and notes.",
      },
      { status: 400 },
    );
  try {
    const { id, review } = parsed.data;
    const result = await experimentStore().review(id, review);
    if (!result)
      return Response.json(
        { message: zh ? "该会话暂时无法评审。" : "This run is unavailable for review." },
        { status: 404 },
      );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      {
        message: zh
          ? "无法保存评审，请检查本地存储。"
          : "Could not save the review. Check local storage.",
      },
      { status: 500 },
    );
  }
}
