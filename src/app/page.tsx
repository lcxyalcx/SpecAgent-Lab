import { Studio } from "@/components/studio/studio";
import { getConfiguredAiProvider } from "@/lib/env";

export default function Home() {
  return <Studio defaultProvider={getConfiguredAiProvider()} />;
}
