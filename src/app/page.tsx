import { HomePage } from "@/components/home/home-page";
import { releases } from "@/components/home/index-data";
import { getConfiguredAiProvider } from "@/lib/env";

export default function Home() {
  return <HomePage defaultProvider={getConfiguredAiProvider()} releases={releases} />;
}
