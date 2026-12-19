export async function credential(
  variable: "OPENAI_API_KEY" | "PARATERA_API_KEY" = "OPENAI_API_KEY",
) {
  if (process.env[variable]) return process.env[variable]!.trim();
  if (!process.stdin.isTTY) throw new Error("Set " + variable + " for this process.");
  process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  console.log("API key (hidden, press Enter):");
  return new Promise<string>((resolve, reject) => {
    let value = "";
    const input = (chunk: string) => {
      for (const c of chunk) {
        if (c === "\r" || c === "\n" || c === "\u0003") {
          process.stdin.off("data", input);
          process.stdin.pause();
          process.stdin.setRawMode(false);
          if (c === "\u0003" || !value.trim()) reject(new Error("Cancelled"));
          else resolve(value.trim());
          return;
        }
        if (c === "\b" || c === "\u007f") value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on("data", input);
  });
}
