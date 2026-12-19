import { BenchmarkRunner } from "@/components/benchmark/benchmark-runner";
import { getAiProvider } from "@/lib/ai/provider";

export default async function BenchmarkPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string | string[]; tasks?: string | string[]; category?: string | string[] }>;
}) {
  const { task, tasks, category } = await searchParams;
  // Malformed or repeated query values must not silently load a different task pack.
  const initialTask = Array.isArray(task) ? "" : task;
  const initialTasks = Array.isArray(tasks) ? "" : tasks;
  const initialCategory = Array.isArray(category) ? "" : category;
  return (
    <BenchmarkRunner
      key={JSON.stringify([initialTask, initialTasks, initialCategory])}
      defaultProvider={getAiProvider()}
      initialTask={initialTask}
      initialTasks={initialTasks}
      initialCategory={initialCategory}
    />
  );
}
