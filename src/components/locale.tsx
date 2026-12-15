"use client";

import { createContext, useContext, useEffect, useRef, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { localeCookie, translate, type Locale } from "@/lib/locale";

const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  return { locale, t: translate(locale) };
}

export function LanguageSwitch() {
  const { locale, t } = useLocale();
  const [pending, startTransition] = useTransition();
  const returnTo = useRef<string | null>(null);
  // The app router may restore the last server URL, without a studio hash.
  useEffect(() => {
    const route = returnTo.current;
    if (!pending && route) {
      returnTo.current = null;
      if (route !== window.location.href) window.location.replace(route);
    }
  }, [pending, locale]);
  const router = useRouter();
  const target = locale === "en" ? "zh" : "en";
  return (
    <button
      type="button"
      className="language-switch"
      title={t("Switch to Chinese", "切换至英文")}
      aria-label={t("Switch to Chinese · 中文", "切换至英文 · English")}
      disabled={pending}
      onClick={() => {
        document.cookie = `${localeCookie}=${target}; Path=/; Max-Age=31536000; SameSite=Lax`;
        returnTo.current = window.location.href;
        startTransition(() => router.refresh());
      }}
    >
      <Languages size={16} aria-hidden />
      <span lang={target}>{t("中文", "English")}</span>
    </button>
  );
}
