// Both variants send a single request. The difference is who reconciles revisions.
export function inputLabel(compact: boolean) {
  return compact ? "最终条件" : "逐轮要求";
}

export const inputGuide =
  "“逐轮要求”按顺序列出用户的要求和每次修改。“最终条件”由程序先合并修改，再把生效的条件和商品表交给模型。";
