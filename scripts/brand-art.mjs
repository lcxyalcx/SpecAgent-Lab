// Regenerate the two README headers after editing Scout or the workflow diagram.
import { readFileSync, writeFileSync } from "node:fs";

const art = (path) => new URL("../" + path, import.meta.url);
const scout = readFileSync(art("public/scout.svg"), "utf8")
  .replace(/\r/g, "")
  .trim()
  .replace("<svg ", '<svg x="885" y="14" width="239" height="177" ');

function cover(zh) {
  const label = (en, cn) => (zh ? cn : en);
  const title = label("Evaluating small and large models together", "大小模型协同评测");
  const text = (x, y, name, size = 25, color = "#332e28", anchor = "middle") =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${color}">${name}</text>`;
  const step = (x, y, w, name, kind = "plain") => {
    const [fill, ink] = {
      small: ["#f7dfce", "#8d3a20"],
      large: ["#e0eae2", "#285749"],
      plain: ["#ece9e2", "#454037"],
    }[kind];
    return `<rect x="${x}" y="${y}" width="${w}" height="60" rx="13" fill="${fill}"/>
      ${text(x + w / 2, y + 38, name, 24, ink)}`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 494" width="1200" height="494" role="img" aria-labelledby="brand flow">
  <title id="brand">SpecAgent Lab · ${title}</title>
  <desc id="flow">${label("Compare a large model answering every turn with a smaller model drafting and a large model checking selected drafts.", "对照大模型逐轮作答和小模型起草、大模型按需校验两种工作流。")}</desc>
  <rect width="1200" height="494" rx="22" fill="#f8f6f0"/>
  <g font-family="Georgia, Times New Roman, Songti SC, SimSun, serif" fill="#2e2a25">
    <text x="51" y="105" font-size="84" letter-spacing="-3">SpecAgent <tspan fill="#b65232" font-style="italic">Lab</tspan></text>
    ${text(55, 161, title, 33, "#514b41", "start")}
    <path d="M462 123q61-10 103-5m-79 7 52-2" fill="none" stroke="#cc7352" stroke-linecap="round" stroke-width="3"/>
  </g>
  ${scout}
  <g stroke="#dedad0" stroke-width="1.5"><path d="M54 206H1146M54 320H1146"/></g>
  <g fill="none" stroke="#958c7d" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">
    <path d="M506 263H924m-9-7 9 7-9 7"/>
    <path d="M506 400H532Q547 400 547 385V375Q547 360 562 360H581m-9-7 9 7-9 7"/>
    <path d="M547 385V425Q547 440 562 440H581m-9-7 9 7-9 7"/>
    <path d="M885 360H924m-9-7 9 7-9 7M885 440H924m-9-7 9 7-9 7"/>
  </g>
  <g font-family="Arial, Helvetica, Microsoft YaHei, sans-serif">
    ${text(54, 271, label("Single agent", "单模型"), 26, "#413b33", "start")}
    ${text(54, 408, label("Two models", "大小模型协同"), 26, "#413b33", "start")}
    ${step(249, 233, 244, label("Large model", "大模型作答"), "large")}
    ${step(937, 233, 209, label("Answer", "返回答案"))}
    ${step(249, 370, 244, label("Small model drafts", "小模型起草"), "small")}
    ${step(594, 330, 278, label("Skip review", "跳过校验"))}
    ${step(594, 410, 278, label("Large model reviews", "大模型校验"), "large")}
    ${step(937, 330, 209, label("Use draft", "直接采用"))}
    ${step(937, 410, 209, label("Keep or rewrite", "采纳或改写"))}
  </g>
</svg>\n`;
}

writeFileSync(art("docs/cover.svg"), cover(false));
writeFileSync(art("docs/zh/cover.svg"), cover(true));
