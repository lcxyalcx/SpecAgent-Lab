/** The SDK reports exceptions separately from an application's structured failure. */
export function toolOutcome(output: unknown) {
  if (output && typeof output === "object" && "ok" in output && output.ok === false) {
    return {
      success: false,
      error: "error" in output && typeof output.error === "string" ? output.error : "Tool reported failure.",
    };
  }
  return { success: true, error: null };
}
