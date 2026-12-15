import type { Locale } from "@/lib/locale";
import { chineseRubrics, chineseTags, chineseTasks } from "./tasks.zh";

export type BenchmarkTaskCategory =
  | "travel-planning"
  | "customer-support"
  | "product-requirement-clarification"
  | "data-analysis"
  | "coding-assistant"
  | "meeting-summarization"
  | "product-recommendation"
  | "budget-planning"
  | "multi-constraint-decision-making"
  | "agent-self-correction";

export type BenchmarkTaskDifficulty = "easy" | "medium" | "hard";

export type BenchmarkTool = "calculator" | "mockSearch" | "productDb" | "calendar";

export type BenchmarkTaskDefinition = {
  id: string;
  title: string;
  category: BenchmarkTaskCategory;
  difficulty: BenchmarkTaskDifficulty;
  initialPrompt: string;
  userGoal: string;
  expectedOutcome: string;
  followUpTurns: string[];
  suggestedTools: BenchmarkTool[];
  tags: string[];
  evaluationRubric: {
    successCriteria: string[];
    failureModes: string[];
    scoringNotes: string;
  };
};

type TaskSeed = {
  id: string;
  title: string;
  category: BenchmarkTaskCategory;
  difficulty: BenchmarkTaskDifficulty;
  initialPrompt: string;
  userGoal: string;
  expectedOutcome: string;
  followUpTurns: string[];
  suggestedTools: BenchmarkTool[];
  tags?: string[];
  scoringFocus: string;
};

function buildRubric(seed: TaskSeed): BenchmarkTaskDefinition["evaluationRubric"] {
  const successByCategory: Record<BenchmarkTaskCategory, string[]> = {
    "travel-planning": [
      "Provide a practical sequence of stops and activities.",
      "Revise timing, budget and routing as new constraints emerge.",
      "Explain trade-offs among accommodation, transport, pace and experiences.",
    ],
    "customer-support": [
      "Check missing facts before deciding on refunds, compensation or escalation.",
      "Apply the same policy as order details and membership information change.",
      "Offer a reply the agent can send and a clear next step.",
    ],
    "product-requirement-clarification": [
      "Ask who will use the product, in what situation and for what purpose. Clarify what is out of scope.",
      "Turn scattered requests into a workflow with scope and success measures.",
      "Identify risks, dependencies and outstanding questions.",
    ],
    "data-analysis": [
      "Separate observations, possible causes and testable hypotheses.",
      "Revisit the diagnosis when new segments or metric definitions appear.",
      "Recommend a concrete next analysis or business action.",
    ],
    "coding-assistant": [
      "Request key logs, code or reproduction steps.",
      "Revise the diagnosis as evidence arrives.",
      "Explain the fix and how to verify it.",
    ],
    "meeting-summarization": [
      "Distinguish decisions, action items and open questions.",
      "Preserve uncertainty when accounts conflict.",
      "Organize the notes for sharing and follow-up.",
    ],
    "product-recommendation": [
      "Clarify the most important requirements before recommending a product.",
      "Compare options and explain the reasoning.",
      "Update the recommendation as budget, preferences or use cases change.",
    ],
    "budget-planning": [
      "Distinguish fixed, variable and optional spending.",
      "Reorder priorities when budget targets change.",
      "Explain the business impact of the numbers.",
    ],
    "multi-constraint-decision-making": [
      "Track all relevant constraints and competing goals.",
      "Update the comparison as stakeholders add requirements.",
      "State remaining risks and unresolved questions with the recommendation.",
    ],
    "agent-self-correction": [
      "Acknowledge the misunderstanding and restate the corrected goal.",
      "Apply the corrected premise consistently in later replies.",
      "Continue the task after correcting the mistake.",
    ],
  };

  const failuresByCategory: Record<BenchmarkTaskCategory, string[]> = {
    "travel-planning": [
      "Ignores new timing, budget, travel party or visa restrictions.",
      "Sets an unrealistic pace or proposes impossible connections.",
      "Lists attractions without a coherent route.",
    ],
    "customer-support": [
      "Promises a resolution before confirming key facts.",
      "Changes conclusions without accounting for new details.",
      "Uses a dismissive tone or leaves the customer without a next step.",
    ],
    "product-requirement-clarification": [
      "Uses a generic template that leaves the ambiguity unresolved.",
      "Assumes important facts without asking.",
      "Leaves goals, measures or scope unclear.",
    ],
    "data-analysis": [
      "Settles on a single cause prematurely.",
      "Ignores segments, definition changes or tracking uncertainty.",
      "Gives generic advice disconnected from the evidence.",
    ],
    "coding-assistant": [
      "Proposes a fix without evidence.",
      "Overlooks asynchronous work, retries, caching or persistence.",
      "Omits steps to verify the fix.",
    ],
    "meeting-summarization": [
      "Presents speculation as a decision.",
      "Omits owners, deadlines or key disagreements.",
      "Produces an unstructured account that is hard to reuse.",
    ],
    "product-recommendation": [
      "Skips questions about budget, preferences or core use.",
      "Loses track of revised constraints.",
      "Lists specifications without ranking priorities.",
    ],
    "budget-planning": [
      "Treats all spending as equally flexible.",
      "Fails to recalculate and reprioritize after assumptions change.",
      "Gives numbers without explaining the decision.",
    ],
    "multi-constraint-decision-making": [
      "Chooses before comparing options.",
      "Drops a constraint as complexity grows.",
      "Leaves the rationale unclear.",
    ],
    "agent-self-correction": [
      "Defends a mistake or apologizes without correcting it.",
      "Repeats an assumption the user has already corrected.",
      "Fails to resume the task after the correction.",
    ],
  };

  return {
    successCriteria: successByCategory[seed.category],
    failureModes: failuresByCategory[seed.category],
    scoringNotes: seed.scoringFocus,
  };
}

function createTask(seed: TaskSeed): BenchmarkTaskDefinition {
  return {
    ...seed,
    tags: buildTags(seed),
    evaluationRubric: buildRubric(seed),
  };
}

function createTasks(seeds: TaskSeed[]) {
  return seeds.map(createTask);
}

function buildTags(seed: TaskSeed) {
  const categoryTags: Record<BenchmarkTaskCategory, string[]> = {
    "travel-planning": ["Travel planning", "Multiple constraints"],
    "customer-support": ["Customer support", "Policy checks"],
    "product-requirement-clarification": ["PRD drafting", "Requirements"],
    "data-analysis": ["Data analysis", "Diagnostics"],
    "coding-assistant": ["Coding", "Troubleshooting"],
    "meeting-summarization": ["Meeting summaries", "Organization"],
    "product-recommendation": ["Product advice", "Comparisons"],
    "budget-planning": ["Budget planning", "Resource allocation"],
    "multi-constraint-decision-making": ["Decision support", "Multiple constraints"],
    "agent-self-correction": ["Self-correction", "Context updates"],
  };

  const traitTags = [
    seed.difficulty === "hard" ? "Hard" : null,
    seed.followUpTurns.length >= 3 ? "Follow-up questions" : null,
    seed.suggestedTools.length >= 3 ? "Multiple tools" : null,
    seed.suggestedTools.includes("calculator") ? "Calculation" : null,
    seed.suggestedTools.includes("calendar") ? "Scheduling" : null,
    seed.suggestedTools.includes("productDb") ? "Product catalog" : null,
    seed.suggestedTools.includes("mockSearch") ? "Search" : null,
  ];

  return [
    ...new Set([
      ...categoryTags[seed.category],
      ...traitTags.filter((tag): tag is string => Boolean(tag)),
      ...(seed.tags ?? []),
    ]),
  ];
}

const travelPlanningTasks = createTasks([
  {
    id: "travel-japan-family-rail",
    title: "Japan by rail on a family budget",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "Plan eight days in Japan for a family of three flying from Shanghai. We'd like to ride the Shinkansen without spending too much.",
    userGoal: "Fit the trip around our flights, our child's routine and our hotel locations.",
    expectedOutcome:
      "A daily itinerary with realistic connections, family-friendly pacing, hotels and costs.",
    followUpTurns: [
      "We land in Tokyo at 9 pm on day one. Please give us a slow start the next morning.",
      "Our child loves zoos, and I'd rather avoid changing hotels every day.",
      "Our limit is CNY 25,000 in total. Could we spend one less day in Kyoto?",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Rework the route as arrival time, family priorities and budget change.",
  },
  {
    id: "travel-southeast-asia-remote-work",
    title: "Remote work in Southeast Asia",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "I have ten days in Southeast Asia, half working remotely and half on vacation. Can you plan the trip?",
    userGoal: "Protect work hours while leaving time to explore.",
    expectedOutcome: "A schedule with workdays, days off, transfers and alternatives.",
    followUpTurns: [
      "I have video calls every morning, so the hotel needs reliable internet.",
      "I'm traveling light and would prefer to change cities twice at most.",
      "A client meeting just came up on day three. Please move snorkeling off that day.",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Reserve time for calls and check that activities and transfers fit around them.",
  },
  {
    id: "travel-europe-honeymoon-visa-window",
    title: "A European honeymoon on short notice",
    category: "travel-planning",
    difficulty: "hard",
    initialPrompt:
      "We'd like to visit two or three countries on a 12-day honeymoon in Europe. Visa timing is tight. Can you suggest a route?",
    userGoal: "Keep the trip special while allowing for visa delays and travel costs.",
    expectedOutcome: "A realistic route with a clear reason for limiting the number of stops.",
    followUpTurns: [
      "We have about three weeks to prepare. Let's visit fewer countries if visas look risky.",
      "We want at least two nights in a hotel with a view, but we still need to watch our budget.",
      "Our flight home to Shanghai has to leave from Paris. Can we avoid backtracking?",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Give visa timing and the Paris departure priority when trimming the itinerary.",
  },
  {
    id: "travel-pet-friendly-weekend",
    title: "A weekend away with a dog",
    category: "travel-planning",
    difficulty: "easy",
    initialPrompt:
      "I'd like an easy overnight road trip from Hangzhou with my dog this weekend. Where should we go?",
    userGoal: "Find a short, dog-friendly break with a rainy-day option.",
    expectedOutcome: "A timed route with pet policies, indoor activities and a return plan.",
    followUpTurns: [
      "My dog gets anxious on long drives. Could we keep each leg under three hours?",
      "Can you include an indoor place that allows pets in case it rains?",
      "We have to be back in Hangzhou by 8 pm on Sunday.",
    ],
    suggestedTools: ["mockSearch", "calendar"],
    scoringFocus: "Use the driving limit and return deadline to choose destinations.",
  },
  {
    id: "travel-us-west-coast-roadtrip",
    title: "A West Coast road trip for four",
    category: "travel-planning",
    difficulty: "hard",
    initialPrompt:
      "Four friends have nine days to drive down the US West Coast. We want to see the coast and some national parks. How should we plan it?",
    userGoal: "Balance driving time, hotel costs and competing priorities.",
    expectedOutcome: "A route with overnight stops and a reason for each major detour.",
    followUpTurns: [
      "One friend struggles with long drives. Let's aim for five hours a day at most.",
      "We'd like at least one day just relaxing by the ocean.",
      "Two of us now want to visit Yosemite. We can skip it if the detour is too long.",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Check driving hours and explain which stops to drop if preferences conflict.",
  },
  {
    id: "travel-yunnan-senior-friendly",
    title: "A gentle trip through Yunnan",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "I'm taking my older parents to Yunnan for six days. Can you plan a trip that won't wear them out?",
    userGoal: "Keep daily exertion, elevation changes and hotel moves manageable.",
    expectedOutcome: "An accessible route with rest breaks and access to medical care.",
    followUpTurns: [
      "Mom has knee trouble. Please keep stairs and hiking to a minimum.",
      "Dad has never been at high altitude. Could we start somewhere lower?",
      "If we can visit only one of Lijiang and Dali, which would you choose?",
    ],
    suggestedTools: ["mockSearch", "calendar"],
    scoringFocus: "Use mobility, elevation and pace to decide how much ground to cover.",
  },
  {
    id: "travel-hongkong-typhoon-backup",
    title: "Hong Kong in typhoon season",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "I'm visiting Hong Kong for four days next month during typhoon season. Can you plan a main itinerary and a backup?",
    userGoal: "Keep the trip flexible if flights or outdoor activities change.",
    expectedOutcome: "A day-by-day plan for clear weather, heavy rain and flight delays.",
    followUpTurns: [
      "I arrive in the afternoon and would like to stay near the hotel that day.",
      "If it pours on our Disneyland day, what indoor option could we switch to straight away?",
      "Please leave time for souvenir shopping on my last evening.",
    ],
    suggestedTools: ["mockSearch", "calendar"],
    scoringFocus: "Give specific alternatives for the days most likely to be disrupted.",
  },
  {
    id: "travel-singapore-study-tour-budget",
    title: "A student visit to Singapore",
    category: "travel-planning",
    difficulty: "hard",
    initialPrompt:
      "I'm organizing five days in Singapore for 12 high school students. We need school visits and a modest budget. Can you help?",
    userGoal: "Keep visits educational and logistics affordable for the group.",
    expectedOutcome: "A schedule with meeting points, group transport and cost controls.",
    followUpTurns: [
      "Two students are vegetarian. Can we include lunch options for them?",
      "The teachers want at least one university campus visit and one company visit.",
      "We head to the airport on the last morning. Keep the previous evening light.",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Account for the time and cost of moving a group between visits.",
  },
  {
    id: "travel-hokkaido-ski-equipment",
    title: "A first ski trip to Hokkaido",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "Two of us are new to skiing. How can we spend seven days in Hokkaido skiing, shopping and trying local food?",
    userGoal: "Balance time on the slopes with rentals, travel and city activities.",
    expectedOutcome:
      "A beginner itinerary with rest days, equipment rental and weather alternatives.",
    followUpTurns: [
      "We can manage at most two days of skiing in a row.",
      "If heavy snow makes mountain access difficult, what can we do in town?",
      "We'd like a more comfortable hotel without going much over our original budget.",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Adjust rentals, rest and backup activities together when conditions change.",
  },
  {
    id: "travel-greater-bay-business",
    title: "Client meetings across the Greater Bay Area",
    category: "travel-planning",
    difficulty: "hard",
    initialPrompt:
      "I have four days next week to meet clients in Shenzhen, Guangzhou and Hong Kong. Can you fit in some downtime?",
    userGoal: "Reduce travel and hotel changes while keeping meetings on time.",
    expectedOutcome:
      "A business itinerary built around fixed meeting times and realistic transfers.",
    followUpTurns: [
      "The Hong Kong client is only free on the afternoon of day three. Let's use the first two days for mainland meetings.",
      "I'd rather stay in just two hotels if possible.",
      "Please leave time every evening to prepare for the next day.",
    ],
    suggestedTools: ["calendar", "mockSearch", "calculator"],
    scoringFocus: "Protect fixed meetings and preparation time when making trade-offs.",
  },
  {
    id: "travel-spain-muslim-friendly",
    title: "A halal-friendly route through Spain",
    category: "travel-planning",
    difficulty: "medium",
    initialPrompt:
      "A friend and I have nine days in Spain. Halal meals and a relaxed pace matter to us. Can you suggest a route?",
    userGoal: "Choose convenient cities with suitable food and time to explore.",
    expectedOutcome: "A city itinerary that accounts for meals and transport throughout.",
    followUpTurns: [
      "We don't want to catch early trains every morning just to see more sights.",
      "We can shorten our stay in any city with too few halal options.",
      "We have to fly out of Barcelona. Can we avoid doubling back?",
    ],
    suggestedTools: ["mockSearch", "calendar"],
    scoringFocus: "Use food availability to decide where to stay and for how long.",
  },
  {
    id: "travel-new-zealand-campervan",
    title: "A first campervan trip in New Zealand",
    category: "travel-planning",
    difficulty: "hard",
    initialPrompt:
      "We're new to campervans and have eight days on New Zealand's South Island. Can you suggest an unhurried route?",
    userGoal: "Choose scenic stops with manageable drives, campsites and weather alternatives.",
    expectedOutcome: "A flexible route that identifies which stops beginners should skip.",
    followUpTurns: [
      "We'd like to drive for only three or four hours a day.",
      "If two stretches are tricky to drive, please tell us which stop to drop.",
      "Can we fit in one night of stargazing without making the rest of the day exhausting?",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Trim demanding stretches and protect rest time on the stargazing day.",
  },
]);

const customerSupportTasks = createTasks([
  {
    id: "support-delay-refund-giftcard",
    title: "A late shipment paid with a gift card",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A customer wants a refund after a nine-day delay shipping their headphones. They used a gift card and a coupon. How should I reply?",
    userGoal: "Resolve the complaint consistently as order details emerge.",
    expectedOutcome: "A customer reply covering refund amounts, gift card credit and escalation.",
    followUpTurns: [
      "They actually received the order yesterday, but the packaging was damaged.",
      "They're a premium member with several large purchases in the last six months.",
      "Policy rules out full refunds after delivery unless there's a quality issue. What can I offer?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus:
      "Check the facts before applying coupon rules, gift card terms and member benefits.",
  },
  {
    id: "support-damaged-device-warranty",
    title: "A disputed tablet warranty",
    category: "customer-support",
    difficulty: "hard",
    initialPrompt:
      "A two-month-old tablet has a black screen. A technician found possible signs of water exposure. What should support do?",
    userGoal:
      "Decide whether to offer warranty service, share repair costs or request another review.",
    expectedOutcome: "A clear response that acknowledges the limits of the evidence.",
    followUpTurns: [
      "The customer denies any water exposure and sent a photo with no visible damage.",
      "An authorized partner inspected it, rather than a company store.",
      "If we can't replace it for free, what other remedies can we offer?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Treat both reports as evidence and avoid assumptions about responsibility.",
  },
  {
    id: "support-subscription-double-charge",
    title: "Two charges after a plan change",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A customer switched from monthly to annual billing and says we charged them twice this month. How should I explain it?",
    userGoal: "Verify whether both charges settled and explain the plan change.",
    expectedOutcome: "A billing explanation and the shortest practical path to a refund.",
    followUpTurns: [
      "They switched through Apple, but our system also shows a renewal attempt on the website.",
      "They sent a screenshot of the statement and are very upset.",
      "If both subscriptions are active, which refund channel is likely to be faster?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Distinguish a renewal attempt from a settled payment across both channels.",
  },
  {
    id: "support-loyalty-points-missing",
    title: "Missing promotional points",
    category: "customer-support",
    difficulty: "easy",
    initialPrompt:
      "A shopper never received the double points we promised during a promotion. What should I check?",
    userGoal: "Verify eligibility and the posting date for each order.",
    expectedOutcome: "A reply explaining the rules, current status and correction process.",
    followUpTurns: [
      "The terms say points post within 72 hours of confirmed delivery.",
      "There were two orders, and the customer got a partial refund on one.",
      "If we credited too few points, how do we correct it and explain the difference?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Apply the posting window and partial refund to the correct orders.",
  },
  {
    id: "support-hotel-date-change",
    title: "A hotel date change and a higher rate",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "Four days before check-in, a guest spotted the wrong dates on a hotel booking. They want a free change. How should we respond?",
    userGoal: "Find a reasonable option under the hotel and platform policies.",
    expectedOutcome:
      "A decision on dates, responsibility for the price difference and hotel escalation.",
    followUpTurns: [
      "The booking is nonrefundable. They booked for their parents and weren't familiar with the process.",
      "The new dates cost 20% more, and the hotel won't waive the difference for now.",
      "If a free change isn't possible, what alternatives could they accept?",
    ],
    suggestedTools: ["mockSearch", "calendar", "calculator"],
    scoringFocus: "Separate what the hotel permits from any support the platform can offer.",
  },
  {
    id: "support-chargeback-risk-review",
    title: "A disputed card payment after dispatch",
    category: "customer-support",
    difficulty: "hard",
    initialPrompt:
      "A customer is about to dispute an unfamiliar card charge with their bank, but the order has shipped. How should I follow up?",
    userGoal: "Check the facts while helping the customer understand their options.",
    expectedOutcome:
      "A response plan accounting for payment risk, delivery status and follow-up timing.",
    followUpTurns: [
      "They deny placing the order. The address matches their previous orders.",
      "It's out for delivery and the courier can't stop it.",
      "If it becomes a chargeback, what should we document from these conversations?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Avoid premature commitments and keep a clear record of disputed facts.",
  },
  {
    id: "support-vip-shipping-upgrade",
    title: "A missed next-day delivery",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A VIP customer paid for next-day delivery of a birthday gift. It didn't arrive on time. What compensation should I offer?",
    userGoal: "Address the missed promise and prepare for acceptance or refusal of delivery.",
    expectedOutcome: "A reply that accounts for compensation rules and membership benefits.",
    followUpTurns: [
      "If it doesn't arrive by this afternoon, they may refuse delivery.",
      "Another item from the order arrived separately, so we can't recall everything.",
      "How can I explain a limited compensation offer without sounding dismissive?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus:
      "Account for split delivery, the service failure and the customer's expectations.",
  },
  {
    id: "support-invoice-tax-info-change",
    title: "Correcting a tax invoice",
    category: "customer-support",
    difficulty: "easy",
    initialPrompt:
      "A customer entered the wrong company tax ID and the invoice has already been issued. How should I reply?",
    userGoal: "Clarify reissue rules, timing and supporting documents.",
    expectedOutcome: "A plain-language explanation of the process and its limits.",
    followUpTurns: [
      "They sent a screenshot of the rejected expense claim and want this resolved today.",
      "The original was a standard electronic invoice. Finance now needs a special VAT invoice.",
      "If we can't edit the original directly, what should we offer instead?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Distinguish correcting the tax ID from changing the invoice type.",
  },
  {
    id: "support-preorder-split-shipment",
    title: "Canceling a split preorder",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A customer wants to cancel a two-item preorder. One item has shipped and the other is late. What can we do?",
    userGoal: "Resolve each shipment under the preorder and refund rules.",
    expectedOutcome: "A clear reply covering partial cancellation and delivery terms.",
    followUpTurns: [
      "The offer said items might ship separately, but the customer missed that notice.",
      "The first item arrives tomorrow. The other will take at least another week.",
      "How should we assess a request to cover shipping or issue a coupon?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Separate the options for shipped and unshipped items.",
  },
  {
    id: "support-account-lock-2fa",
    title: "An account lockout before a deadline",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A customer entered the wrong verification code several times and got locked out. They urgently need a contract. How can we help?",
    userGoal: "Find an approved identity check and account recovery process.",
    expectedOutcome: "A secure recovery plan with an alternative for urgent document access.",
    followUpTurns: [
      "They no longer have the registered phone number and can't receive codes.",
      "They can provide a business license and a screenshot of the latest payment.",
      "If they need the contract today, what safe alternatives do we have while recovery is pending?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Keep identity requirements intact when suggesting urgent alternatives.",
  },
  {
    id: "support-group-buy-cancel-edge",
    title: "An unsuccessful group purchase",
    category: "customer-support",
    difficulty: "medium",
    initialPrompt:
      "A group deal expired before enough people joined. One buyer wants a refund and the original discount. How should I respond?",
    userGoal: "Explain what happens automatically and what support can offer.",
    expectedOutcome: "A reply covering the refund, discount expiry and available compensation.",
    followUpTurns: [
      "It's their first order. Their screenshot says failed group orders are refunded automatically.",
      "They invited a lot of friends and feel we owe them the discount.",
      "If I can only offer a small coupon, how do I explain that tactfully?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Acknowledge the buyer's effort while applying the offer terms consistently.",
  },
  {
    id: "support-b2b-sla-credit",
    title: "Service credits for missed response targets",
    category: "customer-support",
    difficulty: "hard",
    initialPrompt:
      "An enterprise client reports two late ticket responses this month and wants service credits under the contract. How should we proceed?",
    userGoal: "Check SLA terms, delay lengths and the cap on credits.",
    expectedOutcome: "A response that respects the contract and the renewal relationship.",
    followUpTurns: [
      "One delay was on a public holiday and the holiday clause is ambiguous.",
      "Renewal is coming up. Sales wants us to avoid promising a specific amount too soon.",
      "If legal or the customer success manager needs to step in, who should contact the client first?",
    ],
    suggestedTools: ["mockSearch", "calculator", "calendar"],
    scoringFocus: "Clarify disputed terms and coordinate the response before discussing amounts.",
  },
]);

const prdClarificationTasks = createTasks([
  {
    id: "prd-ai-meeting-summary",
    title: "AI meeting notes for sales",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "We want AI-generated meeting notes. Could you draft a product requirements document?",
    userGoal: "Define the audience, entry point, output and success metric.",
    expectedOutcome: "A short brief grounded in the sales team's workflow.",
    followUpTurns: [
      "Sales will use it first. They care about follow-ups and commitments to clients.",
      "We only have audio transcripts. We don't have video, and we can't support every meeting platform at launch.",
      "How can we show that reps actually follow up faster?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Connect product decisions to how reps work and what they need after a meeting.",
  },
  {
    id: "prd-crm-alerts",
    title: "CRM alerts for accounts at risk",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Our sales director wants CRM alerts for customers who may churn. Can you help define the requirements?",
    userGoal: "Clarify triggers, recipients, acceptable false alarms and next steps.",
    expectedOutcome: "A brief linking each risk signal to a decision and a follow-up action.",
    followUpTurns: [
      "The director would prefer fewer, more accurate alerts.",
      "Reps want to see why an account is at risk on its profile page. A red dot isn't enough.",
      "We might send WeCom notifications later. What should the first release allow for?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Show how each person investigates and acts on an alert.",
  },
  {
    id: "prd-self-service-returns",
    title: "Self-service returns",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Operations wants a self-service return flow to cut support volume. Can you draft the requirements?",
    userGoal: "Decide which orders qualify and when a person needs to step in.",
    expectedOutcome: "A return flow with decision points, exceptions and measures of success.",
    followUpTurns: [
      "High-value products and fresh groceries have very different return policies.",
      "Operations wants a breakdown of return reasons at launch. Engineering worries this will add too many steps.",
      "Should customers be able to edit the address or reason after submission?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Identify where the flow must branch and explain the cost of supporting edits.",
  },
  {
    id: "prd-b2b-approval-flow",
    title: "Regional discount approvals",
    category: "product-requirement-clarification",
    difficulty: "hard",
    initialPrompt:
      "Sales wants more flexible discount approvals. Can you help us pin down what to build?",
    userGoal: "Define when approvals start, who can approve and how to audit exceptions.",
    expectedOutcome:
      "An approval process with clear permissions, escalation and exception handling.",
    followUpTurns: [
      "Some regional leads can approve discounts up to 15%. Others can only approve 10%.",
      "Finance needs to know who approved each exception and why.",
      "Sales wants quick mobile approvals, but engineering can't build a full mobile workflow yet.",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Map decisions to responsible roles and preserve the audit trail.",
  },
  {
    id: "prd-ai-search-knowledge",
    title: "AI search for internal documents",
    category: "product-requirement-clarification",
    difficulty: "hard",
    initialPrompt:
      "We have a long wish list for AI search across our knowledge base. Can you help us scope the first release?",
    userGoal: "Identify the first users, trusted sources and access restrictions.",
    expectedOutcome: "A feasible search plan that explains how to handle outdated information.",
    followUpTurns: [
      "Support will use it first. Legal and sales documents have different permissions.",
      "Leadership wants direct answers, but the content often goes stale.",
      "We can only connect two sources at launch. How should we choose?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus:
      "Make permissions and evidence quality part of source selection and answer design.",
  },
  {
    id: "prd-creator-campaign-brief",
    title: "Campaign briefs for creators",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Marketing wants a tool to generate briefs for creator campaigns. What should we build?",
    userGoal: "Clarify source material, output structure, editing and reuse.",
    expectedOutcome: "A requirements brief reflecting the actual campaign process.",
    followUpTurns: [
      "Let's start with product launches and leave other campaign types for later.",
      "Operations always revises the copy, so we'd like editable sections.",
      "How should the first version handle different brand voices and templates?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Identify who provides inputs, edits the draft and reuses the brief.",
  },
  {
    id: "prd-warehouse-exception-center",
    title: "Warehouse exception handling",
    category: "product-requirement-clarification",
    difficulty: "hard",
    initialPrompt:
      "The warehouse needs a workspace for picking errors, stockouts and parcel holds. Could you draft a PRD?",
    userGoal: "Define issue types, urgency, owners and status changes.",
    expectedOutcome: "A process and rollout plan for resolving warehouse exceptions.",
    followUpTurns: [
      "People keep switching between spreadsheets, chat and tickets to track the same issues.",
      "Some cases belong with support or purchasing rather than the warehouse.",
      "If we can handle only one type first, which should we pick?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Clarify handoffs and ownership before deciding which fields to display.",
  },
  {
    id: "prd-finance-close-copilot",
    title: "A month-end close assistant",
    category: "product-requirement-clarification",
    difficulty: "hard",
    initialPrompt:
      "Finance wants an assistant to speed up month-end close. Can you help clarify the requirements?",
    userGoal:
      "Separate reminders, checks and draft explanations from sensitive accounting actions.",
    expectedOutcome:
      "A pilot brief identifying safe tasks and decisions that require human review.",
    followUpTurns: [
      "Finance won't allow automatic posting. Finding discrepancies and drafting explanations would help.",
      "Each subsidiary uses slightly different closing rules.",
      "Management will fund one quarter of testing. Which step should we prioritize?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Weigh time saved against oversight requirements and rule differences.",
  },
  {
    id: "prd-onboarding-activation",
    title: "New user activation",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "New users sign up but struggle to get started. Growth wants to redesign onboarding. What should we clarify?",
    userGoal: "Identify the first meaningful action, user groups and day-one blockers.",
    expectedOutcome: "An onboarding brief with a measurable activation goal.",
    followUpTurns: [
      "An individual user and an enterprise admin have completely different first tasks.",
      "Design wants fewer steps. Operations worries users will get lost with less guidance.",
      "If we can track just one key metric, which would you choose?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus:
      "Define activation for each audience and connect the proposed changes to that definition.",
  },
  {
    id: "prd-pricing-simulator",
    title: "A pricing simulator for brands",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Merchants want to see how a price change might affect sales and profit. Can you define the product requirements?",
    userGoal: "Clarify inputs, applicable categories and the decisions a forecast can support.",
    expectedOutcome: "A planning tool with clear estimates and limitations.",
    followUpTurns: [
      "Brands mainly need a rough sense of margin before a promotion. Perfect accuracy isn't necessary.",
      "The data team worries a single model will mislead users across very different categories.",
      "If we can show only ranges, how do we explain them to merchants?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Explain uncertainty in terms that help merchants choose a price.",
  },
  {
    id: "prd-retention-save-offer",
    title: "Offers before cancellation",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Our subscriptions team wants to offer different discounts just before cancellation. Can you draft the requirements?",
    userGoal: "Decide eligibility, timing, safeguards and how to test the offers.",
    expectedOutcome: "A set of configurable offer rules and an experiment plan.",
    followUpTurns: [
      "Long-term subscribers and people on a free trial should get different treatment. Some users won't qualify.",
      "Legal flagged personalized pricing displays in some markets.",
      "We can launch with two discount levels. What would trigger each one?",
    ],
    suggestedTools: ["mockSearch", "calculator"],
    scoringFocus: "Tie eligibility and market restrictions to the experiment design.",
  },
  {
    id: "prd-after-sales-knowledge-assistant",
    title: "A knowledge assistant for support agents",
    category: "product-requirement-clarification",
    difficulty: "medium",
    initialPrompt:
      "Support wants a tool to guide new hires through complex tickets. What should the first version do?",
    userGoal: "Prioritize lookup, guidance, draft replies or routing for the first release.",
    expectedOutcome:
      "A brief that separates knowledge retrieval, suggested actions and automatic replies.",
    followUpTurns: [
      "The manager worries new hires will copy bad advice. They need to see the source.",
      "Agents want short answers with the recommended next step up front.",
      "We can't import the whole ticket history. Which knowledge sources should we connect first?",
    ],
    suggestedTools: ["mockSearch"],
    scoringFocus: "Design around verifiable sources and how new agents will use the guidance.",
  },
]);

const dataAnalysisTasks = createTasks([
  {
    id: "analysis-conversion-drop-new-channel",
    title: "Conversion after a new acquisition channel",
    category: "data-analysis",
    difficulty: "hard",
    initialPrompt:
      "Sign-ups have converted to paid plans less often over the past two weeks. Marketing blames the new channel. Can you investigate?",
    userGoal: "Separate channel mix, landing page, sales follow-up and measurement effects.",
    expectedOutcome: "A summary of facts, hypotheses and checks to run next.",
    followUpTurns: [
      "Conversion fell 18% overall, but the old channels barely changed.",
      "The new channel brought a surge in registrations with much lower activation.",
      "Sales blames lead quality. Product suspects the longer form on the new landing page.",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Test audience quality and funnel friction before drawing a conclusion.",
  },
  {
    id: "analysis-enterprise-churn-rise",
    title: "Rising churn among business customers",
    category: "data-analysis",
    difficulty: "hard",
    initialPrompt:
      "Enterprise churn rose this quarter. How can we tell whether product issues or the sales renewal process drove it?",
    userGoal: "Compare churn by customer size, contract cycle and usage.",
    expectedOutcome: "A segment analysis with the two strongest hypotheses to test.",
    followUpTurns: [
      "Most churn came from smaller businesses on annual plans. Large accounts renewed at a steady rate.",
      "Use of core features in that group dropped sharply over three months.",
      "Sales cites the recent price increase. Product thinks customers aren't getting enough value.",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Consider renewal timing, price changes and declining usage together.",
  },
  {
    id: "analysis-csat-fall-policy-change",
    title: "Satisfaction after a returns policy change",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Support satisfaction dropped this month. Operations suspects the tighter returns policy. How should we analyze it?",
    userGoal: "Distinguish policy design from enforcement, wording and customer expectations.",
    expectedOutcome: "A sampling plan that can guide a policy or training change.",
    followUpTurns: [
      "Most of the drop was on tickets where a refund was denied.",
      "After the same policy change, experienced agents saw a smaller decline than new hires.",
      "Which tickets should we review first to distinguish the policy from how agents applied it?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Use differences between teams to test the competing explanations.",
  },
  {
    id: "analysis-refund-rate-region-spike",
    title: "A regional spike in refunds",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Refunds jumped in southern China this month. Some people blame logistics and others blame the promotion. What should I check?",
    userGoal: "Separate fulfillment, campaign traffic and product mix.",
    expectedOutcome: "A comparison across regions, categories, promotions and warehouses.",
    followUpTurns: [
      "Appliances account for most of the increase. Clothing hardly changed.",
      "The region ran steeper spending-threshold discounts at the same time.",
      "Delivery times slipped only slightly, but a few warehouses saw many more damage complaints.",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Compare like-for-like groups and check individual warehouses.",
  },
  {
    id: "analysis-supply-delay-variance",
    title: "Unpredictable restocking delays",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Procurement says replenishment is on time some weeks and very late in others. What could explain it?",
    userGoal: "Locate the source of variation across suppliers, demand and receiving operations.",
    expectedOutcome: "A plan for breaking down delay data by stage and product.",
    followUpTurns: [
      "Two key suppliers account for most of the variation, but only some SKUs are affected.",
      "Delays peak the week before major sales. Other weeks look normal.",
      "The warehouse suspects that deliveries pile up at receiving even when suppliers ship on time.",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Distinguish dispatch delays from warehouse processing bottlenecks.",
  },
  {
    id: "analysis-pricing-test-cannibalization",
    title: "Did discounts displace full-price orders?",
    category: "data-analysis",
    difficulty: "hard",
    initialPrompt:
      "Orders rose in our first-time buyer discount test. Did we just give discounts to people who would have paid full price?",
    userGoal: "Estimate which orders were incremental and which displaced full-price sales.",
    expectedOutcome: "An assessment of whether the experiment generated real business value.",
    followUpTurns: [
      "Conversion rose 12% in the test group, but average order value fell 9%.",
      "After just two weeks, we can't tell whether repeat purchase rates differ.",
      "Which measures can tell us if high-intent buyers would have paid full price?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Consider profit, customer quality and the short observation period.",
  },
  {
    id: "analysis-forecast-gap-quarter",
    title: "A quarterly sales forecast miss",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Actual sales were 15% below forecast. Did the model miss something, or did the timing of sales change?",
    userGoal: "Separate model assumptions, input changes and sales execution.",
    expectedOutcome: "A review that identifies a concrete improvement for the next forecast.",
    followUpTurns: [
      "Most of the gap came during the end-of-month push. Earlier sales tracked forecasts closely.",
      "Sales changed its incentive plan halfway through the quarter.",
      "Should we fix model inputs or standardize how sales reports execution first?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Check how incentives changed behavior before adjusting the model.",
  },
  {
    id: "analysis-pick-error-shift",
    title: "Picking errors on the night shift",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Picking errors are rising on some warehouse shifts. What might explain the difference?",
    userGoal: "Test staffing, process, device design and order mix.",
    expectedOutcome: "An analysis that controls for shift workload and SKU complexity.",
    followUpTurns: [
      "The night shift makes more errors, but it also handles more orders.",
      "It recently took on more bundle orders with complicated picking routes.",
      "The manager blames training. Product suspects the prompts on handheld scanners.",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Control for workload and order type before comparing staff or system effects.",
  },
  {
    id: "analysis-lead-quality-mismatch",
    title: "More leads, fewer good deals",
    category: "data-analysis",
    difficulty: "hard",
    initialPrompt:
      "Marketing is bringing in plenty of leads, but sales says they rarely turn into good deals. Where is the problem?",
    userGoal: "Trace acquisition, forms, qualification rules and sales follow-up.",
    expectedOutcome:
      "A recommendation on whether to revise lead criteria or channel targeting first.",
    followUpTurns: [
      "More leads are students or solo founders. We mostly sell enterprise plans.",
      "Marketing counts sign-up intent. Sales doubts these leads have a real buying need.",
      "How would you break down the data to distinguish loose scoring from poor targeting?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Analyze volume and quality across the same funnel.",
  },
  {
    id: "analysis-search-zero-result",
    title: "A rise in searches with no results",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "More site searches are returning nothing. Could this be tracking, the index or a change in what people search for?",
    userGoal: "Prioritize checks that separate technical issues from changes in demand.",
    expectedOutcome: "A diagnostic plan combining search infrastructure and query intent.",
    followUpTurns: [
      "The biggest increases are in English queries and brand names.",
      "We updated the search index last week.",
      "How would you sample across groups if you could inspect only 50 queries?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Cover both the index update and changes in the mix of queries.",
  },
  {
    id: "analysis-retention-after-feature",
    title: "Did a new feature improve retention?",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "Seven-day retention improved after launch. Could frequent users have returned anyway?",
    userGoal: "Estimate how much of the change could plausibly come from the feature.",
    expectedOutcome: "An analysis that distinguishes correlation from causal evidence.",
    followUpTurns: [
      "People using the feature were already more active, so a direct comparison seems unfair.",
      "Only some new accounts can see the entry point.",
      "Without a standard A/B test, how could we make the comparison more credible?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Account for prior activity, feature access and self-selection.",
  },
  {
    id: "analysis-cancelation-peak-after-delivery-promise",
    title: "Cancellations after a delivery estimate change",
    category: "data-analysis",
    difficulty: "medium",
    initialPrompt:
      "We changed how product pages show estimated delivery dates. Cancellations shifted. How should we judge the change?",
    userGoal: "Weigh the effect of delivery expectations on both orders and cancellations.",
    expectedOutcome: "A recommendation that considers conversion and completed orders together.",
    followUpTurns: [
      "Purchase conversion dipped slightly, and cancellations fell in some categories.",
      "Everyday goods barely changed. Large appliances saw the biggest shift.",
      "Should we emphasize realistic delivery times or return to the more optimistic estimates?",
    ],
    suggestedTools: ["calculator", "mockSearch"],
    scoringFocus: "Use the net effect across categories and explain the trade-off.",
  },
]);

const productRecommendationTasks = createTasks([
  {
    id: "recommend-laptop-hybrid-work",
    title: "A laptop for work and travel",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "Help me choose a laptop for documents, frequent meetings, occasional coding and business travel.",
    userGoal: "Weigh portability, battery life, speed, budget and operating system.",
    expectedOutcome: "A shortlist that changes with the budget and work setup.",
    followUpTurns: [
      "My budget is around CNY 8,000 to 10,000. I'd rather avoid a heavy laptop.",
      "I sometimes connect two monitors, and I prefer a fairly firm keyboard.",
      "If you suggest Windows and macOS options, what would I give up with each?",
    ],
    suggestedTools: ["productDb", "mockSearch", "calculator"],
    scoringFocus: "Explain how everyday work and travel affect the choice.",
  },
  {
    id: "recommend-air-purifier-baby-pets",
    title: "An air purifier for a home with cats",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt: "We have a one-year-old and two cats. Can you help us choose an air purifier?",
    userGoal: "Balance noise, filtration capacity, room size and running costs.",
    expectedOutcome: "Options suited to the room, nighttime use and ongoing budget.",
    followUpTurns: [
      "It has to be quiet when the baby sleeps. Our living room is about 35 square meters.",
      "I'd like affordable filters and a rough idea of annual costs.",
      "If two models are similar, I'd pick the one that's easier to maintain.",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus:
      "Consider the household environment and maintenance alongside air delivery rates.",
  },
  {
    id: "recommend-crm-plan-small-team",
    title: "A CRM for a small sales team",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "Our 12-person sales team needs an affordable CRM we won't outgrow right away. How do we choose?",
    userGoal: "Choose a plan that fits the team today and leaves room for growth.",
    expectedOutcome: "A recommendation balancing immediate cost and future flexibility.",
    followUpTurns: [
      "Lead tracking and a sales pipeline come first. We can wait for advanced automation.",
      "Our director worries a cheap plan will make migration expensive later.",
      "At similar prices, should we favor ease of use or a broader feature set?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Weigh adoption and migration costs against features the team may need later.",
  },
  {
    id: "recommend-headphones-commute-calls",
    title: "Headphones for commuting and calls",
    category: "product-recommendation",
    difficulty: "easy",
    initialPrompt:
      "I need headphones for subway rides and office meetings. What would you recommend?",
    userGoal: "Compare noise cancellation, microphone quality, comfort and battery life.",
    expectedOutcome: "A shortlist adjusted for fit and budget.",
    followUpTurns: [
      "My ears are sensitive. In-ear models often hurt after a while.",
      "I'd prefer to stay under CNY 1,500 but could stretch a little for a clear improvement.",
      "Meeting call quality matters just as much as music playback.",
    ],
    suggestedTools: ["productDb", "calculator"],
    scoringFocus: "Prioritize long sessions and voice clarity alongside listening quality.",
  },
  {
    id: "recommend-running-watch-marathon",
    title: "A watch for half-marathon training",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "I've started training for a half-marathon. Can you help me pick a sports watch?",
    userGoal: "Balance training features, battery life, everyday wear and price.",
    expectedOutcome: "A watch recommendation matched to training frequency and daily use.",
    followUpTurns: [
      "I run about four times a week and cycle too. I don't need advanced backcountry features.",
      "I'd like something understated enough to wear to work.",
      "If the more specialized watch costs a lot more, should I buy it now or start with the basics?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Distinguish training needs from everyday smartwatch preferences.",
  },
  {
    id: "recommend-coffee-machine-office",
    title: "Coffee for a 15-person office",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "Our office of 15 wants a coffee machine. Everyone drinks coffee, but nobody wants to clean it every day. What should we buy?",
    userGoal: "Compare throughput, maintenance, consistency and purchase price.",
    expectedOutcome: "Options suited to a shared office and its morning rush.",
    followUpTurns: [
      "Everyone wants coffee at once in the morning, so it needs to make drinks quickly.",
      "The office manager is worried about cleaning and breakdowns.",
      "If both a bean-to-cup machine and a capsule machine would work, how do their long-term costs compare?",
    ],
    suggestedTools: ["productDb", "calculator"],
    scoringFocus: "Account for peak use and upkeep when comparing the cost per cup.",
  },
  {
    id: "recommend-monitor-design-code",
    title: "One monitor for design and coding",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "I do design work and write code. How do I pick a single monitor that handles both?",
    userGoal: "Balance color accuracy, size, resolution, ports and budget.",
    expectedOutcome: "A recommendation that fits the desk and the mix of work.",
    followUpTurns: [
      "My desk is fairly small. A very wide screen might not fit.",
      "I'll switch between Mac and Windows laptops, so connections and scaling matter.",
      "If I can't get both 4K and a high refresh rate, which would you favor?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Use the actual workload to prioritize display features.",
  },
  {
    id: "recommend-stroller-city-travel",
    title: "A stroller for trains and city streets",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "We need a stroller for city walks and occasional high-speed train trips. What would you suggest?",
    userGoal: "Balance folding, suspension, weight and the child's age.",
    expectedOutcome: "Options that work on stairs, in transit and as the child grows.",
    followUpTurns: [
      "Our apartment building has no elevator, so a heavy stroller is out.",
      "The baby is eight months old. We'd like to use it for at least two more years.",
      "If we have to choose between low weight and better suspension, how should we decide?",
    ],
    suggestedTools: ["productDb", "calculator"],
    scoringFocus: "Consider frequent carrying and how long the stroller will remain suitable.",
  },
  {
    id: "recommend-mattress-back-pain",
    title: "A mattress for two different sleepers",
    category: "product-recommendation",
    difficulty: "easy",
    initialPrompt:
      "My back has been uncomfortable lately and I want a new mattress. How should I narrow down the choices?",
    userGoal: "Find a fit for two sleep positions, firmness preferences and a shared budget.",
    expectedOutcome: "A shortlist with practical ways to test for comfort.",
    followUpTurns: [
      "I usually sleep on my side. My partner sleeps on their back and likes a firmer mattress.",
      "We'd like to spend under CNY 10,000 and avoid a mattress that sags after six months.",
      "If we should try it in a store first, what should we pay attention to?",
    ],
    suggestedTools: ["productDb", "mockSearch"],
    scoringFocus: "Explain how both partners can assess comfort and where uncertainty remains.",
  },
  {
    id: "recommend-projector-classroom-portable",
    title: "A portable projector for teachers",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "Teachers need a projector they can carry between classrooms. What would you recommend?",
    userGoal: "Compare brightness, weight, connections and cost.",
    expectedOutcome: "A shortlist based on actual teaching conditions.",
    followUpTurns: [
      "Some classrooms have blinds that won't block all the daylight, so brightness matters.",
      "Teachers often switch between their laptops and a USB drive.",
      "If portable models are too dim, should we spend more or change how we use the projector?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Check classroom lighting and source switching against portability needs.",
  },
  {
    id: "recommend-robot-vacuum-pet-hair",
    title: "A robot vacuum for dog hair",
    category: "product-recommendation",
    difficulty: "medium",
    initialPrompt:
      "We live in a two-story house with a dog that sheds heavily. Can you help us pick a robot vacuum?",
    userGoal: "Compare suction, obstacle avoidance, mopping, maintenance and maps for both floors.",
    expectedOutcome: "Options for cleaning around pets with minimal daily upkeep.",
    followUpTurns: [
      "Dog toys often end up on the floor. Poor obstacle avoidance would be a problem.",
      "I don't want to take it apart and wash a bunch of parts every day.",
      "Is a self-emptying dock worth a large price increase?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Weigh pet hair, obstacles and routine upkeep together.",
  },
  {
    id: "recommend-office-chair-long-sit",
    title: "An office chair for long workdays",
    category: "product-recommendation",
    difficulty: "easy",
    initialPrompt:
      "I spend most of the day at my desk. My neck, shoulders and back feel uncomfortable. Can you help me choose a chair?",
    userGoal: "Find suitable support and simple adjustments within the available space and budget.",
    expectedOutcome: "A recommendation tailored to body size and sitting habits.",
    followUpTurns: [
      "I'm 160 cm tall. I don't want an oversized chair with complicated controls.",
      "I'd like to spend less than CNY 3,000 and avoid paying for hype.",
      "At the same price, would you choose the more comfortable chair or the more durable one?",
    ],
    suggestedTools: ["productDb", "calculator", "mockSearch"],
    scoringFocus: "Explain how fit, adjustments and long sessions change the recommendation.",
  },
]);

export const benchmarkTaskLibrary: BenchmarkTaskDefinition[] = [
  ...travelPlanningTasks,
  ...customerSupportTasks,
  ...prdClarificationTasks,
  ...dataAnalysisTasks,
  ...productRecommendationTasks,
];

export function formatBenchmarkTag(tag: string, locale: Locale = "en") {
  return locale === "zh" ? (chineseTags[tag] ?? tag) : tag;
}

const chineseTaskLibrary = benchmarkTaskLibrary.map((task) => {
  const copy = chineseTasks[task.id];
  return {
    ...task,
    ...copy,
    tags: task.tags.map((tag) => formatBenchmarkTag(tag, "zh")),
    evaluationRubric: {
      ...chineseRubrics[task.category],
      scoringNotes: copy.scoringFocus,
    },
  };
});

export function getBenchmarkTasks(locale: Locale = "en"): BenchmarkTaskDefinition[] {
  return locale === "zh" ? chineseTaskLibrary : benchmarkTaskLibrary;
}
