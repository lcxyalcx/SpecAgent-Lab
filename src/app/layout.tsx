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
      ? "用多轮任务比较智能体，查看工具调用、定位失败原因，独立盲评回答。"
      : "Compare agents on multi-turn tasks. Inspect decisions, trace tool calls and review answers blind.",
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
