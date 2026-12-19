import { Leaderboard } from "@/components/leaderboard/leaderboard";
import {
  buildCurrentLeaderboard,
  buildFrontierLeaderboard,
  buildLeaderboard,
} from "@/lib/suite/leaderboard";
import { getLocale } from "@/lib/locale-server";
import { getProbes } from "@/lib/suite/dataset";
import english from "../../../public/benchmark/qwen-en.json";
import chinese from "../../../public/benchmark/qwen-zh.json";
import midEn from "../../../public/benchmark/qwen-17-en.json";
import midZh from "../../../public/benchmark/qwen-17-zh.json";
import cloudZh from "../../../public/benchmark/openai-zh.json";
import cloudEn from "../../../public/benchmark/openai-en.json";
import currentEn from "../../../public/benchmark/current-en.json";
import currentZh from "../../../public/benchmark/current-zh.json";
import challengeEn from "../../../public/benchmark/challenge-en.json";
import challengeZh from "../../../public/benchmark/challenge-zh.json";
import frontierZh from "../../../public/benchmark/frontier-zh.json";
import frontierEn from "../../../public/benchmark/frontier-en.json";

export async function generateMetadata() {
  return {
    title:
      (await getLocale()) === "zh"
        ? "模型榜单 · SpecAgent Lab"
        : "Model leaderboard · SpecAgent Lab",
  };
}

// Grade the public recordings on the server. Only aggregate metrics reach the client.
async function scores() {
  const [legacyEn, legacyZh, en, zh, latestZh, latestEn] = await Promise.all([
    buildLeaderboard(english, midEn, "en", cloudEn),
    buildLeaderboard(chinese, midZh, "zh", cloudZh),
    buildCurrentLeaderboard(currentEn, "en", challengeEn),
    buildCurrentLeaderboard(currentZh, "zh", challengeZh),
    buildFrontierLeaderboard(frontierZh, "zh"),
    buildFrontierLeaderboard(frontierEn, "en"),
  ]);
  const counts: Record<string, number> = {};
  for (const { target, variant } of getProbes("en")) {
    if (variant === "main") counts[target.category] = (counts[target.category] ?? 0) + 1;
  }
  return { en: [...latestEn, ...en, ...legacyEn], zh: [...latestZh, ...zh, ...legacyZh], counts };
}
let cached: ReturnType<typeof scores> | undefined;
export default async function LeaderboardPage() {
  const { en, zh, counts } = await (cached ??= scores());
  return <Leaderboard data={{ en, zh }} counts={counts} />;
}
