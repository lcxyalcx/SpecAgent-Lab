import { reviewRequest } from "@/lib/assessment/protocol";
import { experimentStore } from "@/lib/assessment/store";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const parsed = reviewRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ message: "请检查评审人、分数和备注。" }, { status: 400 });
  try {
    const { id, review } = parsed.data;
    const result = await experimentStore().review(id, review);
    if (!result) return Response.json({ message: "此轨迹不可评审。" }, { status: 404 });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ message: "评审记录未保存，请检查本地存储。" }, { status: 500 });
  }
}
