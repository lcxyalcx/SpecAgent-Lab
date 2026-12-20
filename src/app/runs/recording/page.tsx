import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PairedReplay } from "@/components/replay/paired-replay";
import { translate } from "@/lib/locale";
import { getLocale } from "@/lib/locale-server";
import { replayHref } from "@/lib/replay/links";
import { resolveReplay, type Params } from "@/lib/replay/resolve";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: translate(await getLocale())("Run details", "运行详情") + " · SpecAgent Lab",
    robots: { index: false, follow: false },
  };
}

export default async function Recording({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, locale] = await Promise.all([searchParams, getLocale()]);
  const { side } = params;
  if (side !== "single" && side !== "team") notFound();
  const data = await resolveReplay(params, locale);
  if (!data?.turns.length || data.singleHref || data.teamHref) notFound();
  return (
    <PairedReplay key={side + replayHref(data.query)} data={data} locale={locale} side={side} />
  );
}
