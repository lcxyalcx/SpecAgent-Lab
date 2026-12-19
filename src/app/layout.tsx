import type { Metadata } from "next";
import { TopNav } from "@/components/app/top-nav";
import { getPublicAppUrl } from "@/lib/env";
import { LocaleProvider } from "@/components/locale";
import { getLocale } from "@/lib/locale-server";

import "./globals.css";
import "@/components/studio/studio.css";

export async function generateMetadata(): Promise<Metadata> {
  const zh = (await getLocale()) === "zh";
  return {
    metadataBase: new URL(getPublicAppUrl()),
    title: zh ? "SpecAgent Lab · 多轮智能体评测" : "SpecAgent Lab · Multi-turn Agent Evaluation",
    description: zh
      ? "在同一组多轮任务上比较单模型和模型组合的答题表现、耗时与费用。可用公开题库复测，逐轮核对回答。"
      : "Compare individual models and teams on accuracy, latency and cost. Run public tasks and check each turn against the user’s requirements.",
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  return (
    <html lang={locale === "zh" ? "zh-CN" : "en"} className="h-full">
      <body className="min-h-full bg-background text-foreground antialiased">
        <LocaleProvider locale={locale}>
          <TopNav />
          <main className="site-main">{children}</main>
        </LocaleProvider>
      </body>
    </html>
  );
}
