// Rebuild the self-contained GitHub cover after editing the illustration.
import { readFileSync, writeFileSync } from "node:fs";

const art = (path) => new URL("../" + path, import.meta.url);
const scout = readFileSync(art("public/scout.svg"), "utf8")
  .replace(/\r/g, "")
  .trim()
  .replace("<svg ", '<svg x="822" y="28" width="310" height="224" ');

const cover = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 285" width="1200" height="285" role="img" aria-labelledby="brand">
  <title id="brand">SpecAgent Lab · 中文多轮 Agent 评测与诊断工作台</title>
  <rect width="1200" height="285" rx="19" fill="#f6f3ec"/>
  <g font-family="Georgia, Times New Roman, Noto Serif SC, Songti SC, SimSun, serif" fill="#2e2a25">
    <text x="75" y="147" font-size="96" letter-spacing="-4">SpecAgent <tspan fill="#b65232" font-style="italic">Lab</tspan></text>
    <text x="81" y="210" font-size="30" fill="#514b41" letter-spacing="1">中文多轮 Agent 评测与诊断工作台</text>
  </g>
  <path d="M536 169q66-11 112-5m-90 8 64-2" fill="none" stroke="#cc7352" stroke-linecap="round" stroke-width="3"/>
  ${scout}
</svg>`;
writeFileSync(art("docs/cover.svg"), cover + "\n");
