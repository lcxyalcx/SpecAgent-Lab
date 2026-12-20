import type { Metadata } from "next";
import Link from "next/link";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import { PairedReplay } from "@/components/replay/paired-replay";
import { translate } from "@/lib/locale";
import { getLocale } from "@/lib/locale-server";
import { replayHref } from "@/lib/replay/links";
import { resolveReplay, type Params } from "@/lib/replay/resolve";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: translate(await getLocale())("Side by side", "同题回放") + " · SpecAgent Lab",
    robots: { index: false, follow: false },
  };
}

export default async function Compare({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, locale] = await Promise.all([searchParams, getLocale()]);
  const data = await resolveReplay(params, locale);
  const t = translate(locale);
  if (!data?.turns.length)
    return (
      <EvaluationHeader
        kind="compare"
        title={t("No matching pair", "未找到同题记录")}
        description={t(
          "Check the task, model and trial, or pick a different pair.",
          "请核对题号、模型和复测次数，或选择另一组记录。",
        )}
        actions={
          <>
            <Link className="ev-link" href="/dashboard">
              {t("Results", "评测结果")}
            </Link>
            <Link className="ev-link" href="/compare?run=core">
              Core 30 →
            </Link>
          </>
        }
      />
    );
  return <PairedReplay key={replayHref(data.query)} data={data} locale={locale} />;
}
