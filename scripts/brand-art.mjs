// Run node scripts/brand-art.mjs to refresh both READMEs' headers and diagrams.
import { readFileSync, writeFileSync } from "node:fs";

const art = (path) => new URL("../" + path, import.meta.url);
const palette = {
  small: ["#f7dfce", "#8d3a20"],
  large: ["#e0eae2", "#285749"],
  plain: ["#ece9e2", "#454037"],
};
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
    const [fill, ink] = palette[kind];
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

function diagram(title, description, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${height}" width="1200" height="${height}" role="img" aria-labelledby="title desc">
  <title id="title">${title}</title>
  <desc id="desc">${description}</desc>
  <defs>
    <marker id="arrow" markerWidth="6" markerHeight="8" refX="5" refY="4" orient="auto">
      <path d="M1 1L5 4L1 7" fill="none" stroke="#82786b" stroke-linecap="round" stroke-linejoin="round"/>
    </marker>
  </defs>
  <rect width="1200" height="${height}" rx="22" fill="#f8f6f0"/>
  <g font-family="Arial, Helvetica, Microsoft YaHei, sans-serif" text-anchor="middle">
    ${body.join("\n    ")}
  </g>
</svg>\n`;
}

function box(cx, cy, width, title, detail, kind = "plain") {
  const [fill, ink] = palette[kind];
  return `<g fill="${ink}">
      <rect x="${cx - width / 2}" y="${cy - 52}" width="${width}" height="104" rx="16" fill="${fill}"/>
      <text x="${cx}" y="${cy - 6}" font-size="26" font-weight="bold">${title}</text>
      <text x="${cx}" y="${cy + 28}" font-size="22">${detail}</text>
    </g>`;
}

function arrow(path, dashed = false) {
  return `<path d="${path}" fill="none" stroke="#82786b" stroke-width="3" marker-end="url(#arrow)"${dashed ? ' stroke-dasharray="7 5"' : ""}/>`;
}

function caption(x, y, label) {
  return `<text x="${x}" y="${y}" font-size="22" fill="#62584b">${label}</text>`;
}

function routing(t) {
  return diagram(
    t("How a live draft becomes a reply", "在线工作流如何从草稿生成答复"),
    t("A draft can skip review, pass review unchanged or go through a rewrite. The final reply updates memory for the next turn.",
      "草稿可跳过校验、经校验后原样采纳或由大模型改写。最终答复用于更新下一轮的工作记忆。"),
    420,
    [
      box(170, 86, 276, t("Small model", "小模型起草"), t("Draft and plan", "生成草稿与计划"), "small"),
      arrow("M316 86H397"),
      box(548, 86, 282, t("Skip review?", "能跳过校验吗？"), t("Check all four rules", "检查四项条件")),
      caption(779, 69, t("Yes", "能")),
      arrow("M697 86H859"),
      box(1000, 86, 262, t("Use draft", "采用草稿"), t("Return it unchanged", "原样回复用户")),
      caption(585, 194, t("No", "不能")),
      arrow("M548 146V222"),
      box(548, 284, 282, t("Large model", "大模型校验"), t("Read the full history", "对照完整对话"), "large"),
      arrow("M697 257H727Q741 257 741 243V199Q741 185 755 185H986Q1000 185 1000 171V147"),
      caption(870, 171, t("Accept", "采纳")),
      caption(778, 284, t("Revise or reject", "修改或拒绝")),
      arrow("M697 302H859"),
      box(1000, 284, 262, t("Rewrite", "大模型改写"), t("Tools available", "可按需调用工具"), "large"),
      arrow("M1139 86H1155Q1170 86 1170 101V367Q1170 382 1155 382H185Q170 382 170 367V346"),
      arrow("M1139 284H1168"),
      caption(588, 370, t("Final reply", "最终答复")),
      box(170, 284, 276, t("Update memory", "更新工作记忆"), t("Keep recent excerpts", "保留近期对话摘录")),
      arrow("M170 224V148", true),
      caption(106, 194, t("Next turn", "下一轮")),
    ],
  );
}

function shopping(t) {
  return diagram(
    t("How the shopping grader checks a turn", "购物任务如何逐轮判分"),
    t("The assistant searches and answers. Separately, the grader checks the full catalog against the annotated requirements and verifies the answer and its evidence.",
      "助手检索并回答。判分器根据本轮标注独立检查完整目录，再核对回答和检索证据。"),
    316,
    [
      box(158, 84, 252, t("Conversation", "用户对话"), t("Up to this turn", "截至本轮的消息"), "small"),
      box(462, 84, 246, t("Assistant query", "助手检索"), t("Find candidates", "查找候选商品"), "small"),
      box(766, 84, 252, t("Assistant reply", "助手作答"), t("Pick or decline", "推荐或说明无匹配"), "small"),
      box(158, 232, 252, t("Turn labels", "本轮标注"), t("Active requirements", "当前有效条件"), "large"),
      box(462, 232, 246, t("Full catalog", "完整商品目录"), t("Check every item", "逐件检查条件"), "large"),
      box(766, 232, 252, t("Eligible items", "合格商品"), t("All matching SKUs", "保留全部匹配项"), "large"),
      ...[84, 232].flatMap((y) => [arrow(`M291 ${y}H329`), arrow(`M592 ${y}H630`)]),
      arrow("M900 84H920Q934 84 934 98V124Q934 138 948 138H964"),
      arrow("M900 232H920Q934 232 934 218V192Q934 178 948 178H964"),
      box(1071, 158, 194, t("Grade turn", "本轮判分"), t("Check evidence", "核对答复与证据")),
    ],
  );
}

for (const zh of [false, true]) {
  const dir = zh ? "docs/zh" : "docs";
  const t = (en, cn) => (zh ? cn : en);
  writeFileSync(art(`${dir}/cover.svg`), cover(zh));
  writeFileSync(art(`${dir}/routing.svg`), routing(t));
  writeFileSync(art(`${dir}/shopping.svg`), shopping(t));
}
