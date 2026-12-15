export type Locale = "en" | "zh";
export const localeCookie = "specagent-language";
export const translate = (locale: Locale) => (english: string, chinese: string) =>
  locale === "zh" ? chinese : english;
