import { BenchmarkRunner } from "@/components/benchmark/benchmark-runner";
import { getConfiguredAiProvider } from "@/lib/env";

export default async function BenchmarkPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string | string[]; category?: string | string[] }>;
}) {
  const { task, category } = await searchParams;
  // Malformed or repeated query values must not silently load a different task pack.
  const initialTask = Array.isArray(task) ? "" : task;
  const initialCategory = Array.isArray(category) ? "" : category;
  return (
    <BenchmarkRunner
      key={JSON.stringify([initialTask, initialCategory])}
      defaultProvider={getConfiguredAiProvider()}
      initialTask={initialTask}
      initialCategory={initialCategory}
    />
  );
}
