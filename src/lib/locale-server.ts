import { cookies } from "next/headers";
import { localeCookie, type Locale } from "./locale";

export async function getLocale(): Promise<Locale> {
  return (await cookies()).get(localeCookie)?.value === "zh" ? "zh" : "en";
}
