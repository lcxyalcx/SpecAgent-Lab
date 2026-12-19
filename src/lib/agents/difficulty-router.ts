import type { AgentTurnTrace } from "./conversation";
import { translate, type Locale } from "@/lib/locale";

export const DIFFICULTY_VERSION = "turn-rules-v1";

// No access to the task ID, annotated difficulty, future turns, rubric or answers.
// A short follow-up about an unresolved payment can still be consequential.
const sensitive = /退款|赔付|补偿|支付|欠款|扣费|转账|税号|发票|审批|合同|隐私|密码|验证码|安全|用药|诊断|\b(refund|payment|chargeback|tax|invoice|contract|password|consent|security|diagnosis|medication)\b/i;
const quantitative = /[%％￥$¥]|[0-9][\d,.]*\s*(?:元|万|天|晚|点|小时|公斤|米|分|人|次|折|岁|[a-z]+)|预算|金额|差额|比例|上限|多少|最晚|几点|计算|统计|总计|转化率|概率|\b(how (much|many)|budget|cost|total|calculate|ratio|rate|percentage|deadline)\b/i;
const synthesis = /对比|取舍|对照|梳理|总结|分析|逐[一项]|汇总|权衡|完整|分别|分开|最终|重新|更正|撤回|冲突|纠正|之前|原先|最初|改成|代替|列出|步骤|方案|路线|行程|流程|需求|风险|政策|条件|指标|审核|实验|验证|承诺|规则|查询|查一下|\b(compare|analy[sz]e|plan|itinerary|recommend|decide|summari[sz]e|final|previous|correction|replace|instead|policy|checklist|calculate|verify|look up)\b/i;
const ambiguous = /或者|还是|要是|如果|能否|该不该|可不可以|怎么办|为什么|是否|合适吗|帮我选|\b(or|if|should|whether|why|what if|could)\b/i;

export function routeByDifficulty(
  current: string,
  priorUsers: readonly string[],
  locale: Locale,
): NonNullable<AgentTurnTrace["routing"]> {
  const t = translate(locale);
  const text = current.trim();
  const length = locale === "zh" ? Array.from(text).length : text.split(/\s+/).length;
  if (!text || sensitive.test(text) || priorUsers.some(message => sensitive.test(message))) {
    return { route: "large", reason: t("Consequential action or unresolved policy", "涉及重要操作或尚待确认的规则") };
  }
  if (quantitative.test(text) || (text.match(/\d+/g)?.length ?? 0) > 1 ||
      /[一二三四五六七八九十两半]+(?:天|周|月|年|点|时|分钟|小时|折|晚|岁)|[0-9]+[:：][0-9]+/.test(text)) {
    return { route: "large", reason: t("Numeric or time constraints", "需要核对数字或时间限制") };
  }
  if (synthesis.test(text) || /选择|决策|同时|还要|优先级|权重|下结论/.test(text) ||
      length > (locale === "zh" ? 38 : 23) ||
      (text.match(/[?？]/g)?.length ?? 0) > 1) {
    return { route: "large", reason: t("Multiple requirements or a revision", "需综合多项要求或处理条件变更") };
  }
  if (ambiguous.test(text) || (!priorUsers.length && /[?？]|建议|推荐|帮我/i.test(text))) {
    return { route: "review", reason: t("Conditional or ambiguous request", "条件性问题或意图待确认") };
  }
  return { route: "small", reason: t("Short, low-risk request or preference", "简短低风险请求或偏好补充") };
}
