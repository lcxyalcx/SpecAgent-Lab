import { collect } from "./para";
collect().catch(() => {
  console.error("Collection stopped. Inspect the private checkpoint.");
  process.exitCode = 1;
});
