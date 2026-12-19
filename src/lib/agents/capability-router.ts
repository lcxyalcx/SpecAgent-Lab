import type { AgentTurnTrace } from "./conversation";
import { translate, type Locale } from "@/lib/locale";

export const CAPABILITY_VERSION = "capability-v1";

const highStakes = /退款|退费|赔偿|赔付|补偿|支付|扣费|转账|合同|隐私|密码|验证码|安全|用药|诊断|赔款|发票|权限|\b(refund|chargeback|reimburse|payment|invoice|contract|privacy|password|security|diagnosis|medication)\b/i;
const numerical = /\d|[%％￥$¥]|[零一二三四五六七八九十两半]+(?:天|小时|点|分钟|时|分|周|月|晚|年|次|元|折|人|岁)|多少|几[点时天]|计算|预算|金额|占比|平均|差额|单价|转化率|比例|增长率|限额|截至|最[早晚]|\b(how (much|many)|calculate|ratio|budget|total|deadline|rate|price)\b/i;
const depend = /前面|上述|之前|原先|刚才|原来|这[种个些样]|那个|其[余中]|第二|上一|前一|仍|还要|改[为成]|更正|重排|重新|纠正|取消|撤回|取代|顺延|不再|变成|代替|调整|改口|其实|要是|如果|否则|而是|但|怎么办|怎么选|是否|能不能|会不会|还是|[哪几]个|\b(earlier|above|previous|instead|correct|those|these|that|still|change|unless|if|whether|but|which)\b/i;
const complex = /逐[项一]|取舍|判断|对[比照]|总结|比较|分析|完整|分别|一起|同时|最[后终]|汇总|综合|实验|指标|审批|风险|政策|规则|优先级|查询|查[一下]|推荐|安排|执行|验证|方案|流程|行程|路线|清单|规划|决定|原因|为什么|[；;]|\b(compare|decide|plan|recommend|final|why|policy|verify|look up|schedule|analy[sz]e|prioriti[sz]e)\b/i;
const bounded = /翻译|润色|换个说法|改写|简写|缩短|一句话|措辞|语气|解释|什么意思|举个例子|起名|标题|简单介绍|确认一下|\b(translate|rephrase|rewrite|tone|explain|define|title|example)\b/i;
const preference = /我想|我会|希望|我[们家]?更|我喜欢|我偏|我不|不喜欢|在意|重视|偏好|偏向|喜欢|倾向|想要|更看重|尽量|最好|只需|不想|不用|不需要|别用|避免|\b(prefer|like|avoid|want|i care|i need|i don't)\b/i;

/** Estimate suitability before generating. The only model feedback consumed
 * is a prior check outcome. Neither the task annotations nor answers enter. */
export function routeByCapability(
  current: string,
  prior: readonly Pick<AgentTurnTrace, "userPrompt" | "qualityCheck">[],
  locale: Locale,
): NonNullable<AgentTurnTrace["routing"]> {
  const t = translate(locale);
  const text = current.normalize("NFKC").trim();
  const large = (en: string, zh: string) => ({ route: "large" as const, reason: t(en, zh) });
  if (!text || highStakes.test(text) || prior.some(p => highStakes.test(p.userPrompt))) {
    return large("Consequential action or unresolved obligation", "涉及重要操作或未决责任");
  }
  if (numerical.test(text)) return large("Numbers or a time constraint", "需核对数字或时间条件");
  if (prior.slice(-2).some(p => p.qualityCheck?.escalated || p.qualityCheck?.finalReasons?.length)) {
    return large("A recent answer failed a check", "最近两轮内有回答未通过检查");
  }
  const length = locale === "zh" ? Array.from(text).length : text.split(/\s+/).length;
  if (length > (locale === "zh" ? 42 : 24) || (text.match(/[?？,，。！!]/gu)?.length ?? 0) >= 3 ||
      complex.test(text)) return large("Synthesis, evidence or multiple requirements", "需综合约束、取证或多步决策");
  if (depend.test(text) || (prior.length && /^(那|只要|还有|也|再|另外|它|他|她|改|再加|补充|then\b|also\b|it\b)/i.test(text))) {
    return large("Depends on earlier facts or a correction", "依赖前文、条件或更正");
  }
  if (bounded.test(text)) {
    return { route: "small", reason: t("Bounded language task", "独立的简短语言任务") };
  }
  if (preference.test(text) && !/[?？]|怎么|能否|请问|\b(how|could|should)\b/i.test(text)) {
    return { route: "small", reason: t("A single stated preference", "仅需回应一项明确偏好") };
  }
  if (!prior.length && length <= (locale === "zh" ? 26 : 16)) {
    return { route: "small", reason: t("Short independent request", "不依赖历史的简短请求") };
  }
  return large("No clear evidence the small model can handle this turn", "未确认小模型可独立完成");
}
