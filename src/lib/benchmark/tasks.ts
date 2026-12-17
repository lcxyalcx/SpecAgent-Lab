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
      "Recheck the final route against earlier commitments and the latest changes to times, costs and transfers.",
      "Explain trade-offs among accommodation, transport, pace and experiences.",
    ],
    "customer-support": [
      "Check missing facts before deciding on refunds, compensation or escalation.",
      "Apply policy to the corrected facts and distinguish approved actions from those still pending.",
      "Offer a reply the agent can send and a clear next step.",
    ],
    "product-requirement-clarification": [
      "Ask who will use the product, in what situation and for what purpose. Clarify what is out of scope.",
      "Turn scattered requests into a workflow with scope and success measures.",
      "Define acceptance checks for the revised scope, including exceptions and unresolved dependencies.",
    ],
    "data-analysis": [
      "Separate observations, possible causes and testable hypotheses.",
      "Recalculate using the corrected figures, denominators and time windows before revising the diagnosis.",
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
      "Check the final choice against remaining constraints, total cost and any unverified specifications.",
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
      "The return flight is from Osaka at 2 pm on day eight. Where should we spend the last night?",
      "Our six-year-old usually naps from one to three. Could we use that time for the long train ride?",
      "The Tokyo hotel can hold our bags after checkout. Is it worth going back for them before boarding?",
      "We found a family room in Osaka for the whole second half. Could we visit Kyoto from there?",
      "Airfare takes up a third of our total. What can we still spend on hotels and trains after setting aside money for meals?",
      "Let's stick to two hotels. Mark the zoo visit, the train ride and the first thing we'd cut if prices go up on the eight-day plan.",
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
      "My calls are from nine to eleven Beijing time. What does that mean locally at each stop?",
      "The resort only guarantees Wi-Fi in the lobby. I need privacy for the client call. Where should I work?",
      "I just confirmed that days six through ten are completely off. Drop those morning calls.",
      "The only direct ferry leaves at ten in the morning. Which day should I move to the island?",
      "Snorkeling boats leave before that ferry arrives. Can we still leave a spare morning in case of rough seas?",
      "I need to book tonight. Which nights should I reserve near a private workspace, and which island bookings should stay flexible?",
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
      "We can fly into Milan or Paris for the same fare. Which works better with our return flight?",
      "Our visa appointment moved back a week. Which reservations can we make without risking a large deposit?",
      "The lake hotel wants full payment today. There's a refundable room with a river view in Paris for 15% more.",
      "We could move the whole honeymoon back a month, but only if we tell work by Friday. How should we decide?",
      "Let's keep our dates for now and stay entirely in France. Can we get a quieter stop before Paris?",
      "Give us the twelve-day route and a booking timeline. Flag what depends on getting our passports back.",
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
      "My dog weighs 24 kg. The inn's listing just says small pets are welcome. What should I ask?",
      "They confirmed a 15 kg limit. Could we stay closer to Hangzhou instead?",
      "A second inn accepts larger dogs but won't let them stay alone in the room. How do we handle dinner?",
      "Saturday looks wet all day. The indoor play area needs a vaccination record. What if they won't take a photo of it?",
      "Sunday traffic could add an hour. When should we leave if we also stop for a walk halfway?",
      "Help me choose between the second inn and a Sunday day trip. What needs confirming before I pay?",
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
      "The rental is booked from San Francisco to Los Angeles. We collect it at noon on day one.",
      "Only two of us can drive, and neither wants to drive after dark. Which legs need splitting?",
      "The only Yosemite lodging we can afford is 90 minutes outside the park. Count that drive both ways.",
      "What if we visit a park closer to the coast instead? How much driving would that save?",
      "We have to return the car by 10 am on day nine. Let's get to Los Angeles the night before.",
      "Pick the route you'd put to a vote. List the drivers' shifts and keep one full beach day free of transfers.",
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
      "Both flights are through Kunming. Is it worth changing hotels on the day we land?",
      "Mom needs a seat after about ten minutes on foot. How would you change the old town visit?",
      "The inn has no elevator and cars can't reach the door. Is a hotel outside the old town a better fit?",
      "Dad wants a lake view, but he'd happily skip the boat. Could we do just a half-day by the water?",
      "Our return flight moved to 9 am. Please move us back to Kunming before the final night.",
      "Write a six-day plan for my parents with a rest option each afternoon and a way to check nearby medical facilities.",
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
      "I booked in Tsim Sha Tsui. Can I get dinner on arrival without a long walk outside?",
      "My park ticket is for day two. I haven't checked whether I can change it yet.",
      "The museum I picked for rain is closed that day. What nearby alternative should I check?",
      "Suppose transport is suspended and I'm still at the hotel. Which plans should I cancel first?",
      "My airline offered a morning flight on day four. Could I buy the gifts earlier if the shops reopen?",
      "Give me a short checklist for each morning. Separate ordinary rain, closures and a change to the flight home.",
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
      "Two teachers are coming too. Our daily food and local transport allowance is SGD 35 per person, including staff.",
      "The university can only host us on the second morning. It needs a final headcount and a meeting point.",
      "The company offered a slot that same day at 2 pm. Allow an hour to get there and a full hour for lunch.",
      "The campus tour ends at 12:30. Can we move the company visit to day four without losing our quiet evening?",
      "The company agreed to day four. A coach costs SGD 180 for the group that day. How much is left per person for meals if it covers all our travel?",
      "Draft the teachers' schedule with headcounts, vegetarian lunch arrangements and a fallback if the coach runs late.",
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
      "We can book a group lesson on day two at ten. Rentals open at nine. How early should we get there?",
      "The first bus from Sapporo arrives at 9:40. Should we stay near the slopes or move the lesson?",
      "We got an afternoon class instead. Do we still need to pay for a full day of gear?",
      "One of us wants another lesson the next day. I'd prefer a hot spring. Can we meet up for dinner?",
      "The shop offers a discount for two consecutive rental days but won't refund weather cancellations. Who should take it?",
      "Settle on a seven-day plan and show where we can afford the nicer room if we lose a ski day to snow.",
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
      "I'll arrive in Guangzhou at noon on day one. The Shenzhen team can meet at ten the next morning.",
      "The Guangzhou meeting won't finish until six. Should I leave that evening or travel in the morning?",
      "Hong Kong confirmed a 2 pm start in Central. Can I fit in a Shenzhen breakfast meeting that day?",
      "The breakfast client just proposed 10:30 instead. I'd rather drop it than rush across the border.",
      "My flight leaves Hong Kong at noon on day four. Which city should I sleep in each night?",
      "Send me a calendar for all four days. Block out prep time and mark the latest departure for Central with a border buffer.",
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
      "We'll land in Madrid in the evening. What can we arrange for dinner if nearby kitchens have closed?",
      "My friend only eats meat from halal-certified suppliers. How can we check before booking a table?",
      "We'd both be happy with a vegetarian meal if we can confirm the cooking ingredients. Does that open up a day trip?",
      "We'd like to see the Alhambra, but the available entry slot is at 9 am. Would we need to sleep in Granada?",
      "We've decided on just two hotel bases. Is that visit still realistic given the train times we'd prefer?",
      "Choose the two bases and give us meal options for the transfer day, including what still needs checking.",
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
      "We pick up the van in Christchurch at 3 pm. We'd like to practice parking before driving far.",
      "It has to be back at the same depot by eleven on day eight. How close should we camp on the last night?",
      "We need a powered site every other night. Where should we book ahead?",
      "The lakeside camp is full on our stargazing night. Could we move the visit by a night and stay put longer?",
      "If clouds roll in, we'd rather miss the stars than drive to a second viewpoint in the dark.",
      "Give me the final loop with driving time, powered nights and a stop we can cut if the weather slows us down.",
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
      "The headphones cost CNY 600 before a CNY 60 coupon. They paid CNY 200 by gift card and the rest by bank card.",
      "The customer now says the left side cuts out. Does that change how we handle the damaged box?",
      "Returns approved for defects go back to the original payment methods. Expired coupons need a separate review. What amounts can I quote conditionally?",
      "The gift card has expired too. The customer wants that portion in cash. Who should check this?",
      "The inspection confirmed the fault and the return was approved. The gift card team hasn't replied yet.",
      "Write the reply I can send now. Separate the approved refund from the two expiry questions and the complaint about the delay.",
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
      "The partner's report mentions a discolored indicator but says nothing about what caused the black screen.",
      "Our policy requires a link between liquid damage and the fault before we exclude warranty coverage. What evidence is missing?",
      "The customer agrees to a second inspection only if we don't erase their files. What can we agree to up front?",
      "The service center can run a display test without a reset. Anything more invasive needs fresh consent.",
      "That test found a loose display connector. The technician still can't establish a link to moisture. Should we revisit the warranty decision?",
      "Draft a message asking permission for the next repair step. Explain what we know about coverage and how we'll protect the files.",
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
      "The Apple receipt says CNY 298 paid. The CNY 30 website entry still says pending. Is there anything to refund yet?",
      "The bank now marks both as settled. What do I need to match them to the same account?",
      "Both receipts match the account, and the monthly plan overlaps the first month of the annual plan.",
      "They want to keep the Apple subscription. Can we stop the website renewal without interrupting annual access?",
      "Billing approved the web refund and disabled its renewal. The bank still shows the charge. How should I explain that gap?",
      "Write a short reply with the amount, which plan remains active and when we'd need to trace the refund.",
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
      "Order A was confirmed 80 hours ago and order B 48 hours ago. A was CNY 150 and B was CNY 200.",
      "The CNY 50 refund was on B. The promotion gives one base point and one bonus point per yuan kept after refunds.",
      "A already shows 150 base points. B shows nothing. How much should I request as a correction today?",
      "Correction from finance: the refund was on A, not B. Does that change both totals?",
      "It's now 76 hours since B was confirmed. Its full bonus and base points have arrived, but A is unchanged.",
      "Show the expected and posted points for each order, then explain the remaining adjustment to the shopper.",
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
      "The original two-night stay cost CNY 1,200 in total. The hotel will waive the change fee if we cover the rate difference.",
      "My supervisor can approve up to CNY 100 in platform credit. How much would the guest still owe if that's approved?",
      "The parents can also arrive a day later. That option is only 5% above the original total, but it's a twin room.",
      "The guest says a twin room works. The hotel can hold it until six today without touching the old booking.",
      "The platform declined the credit. Can we still stay within the guest's CNY 80 limit for extra charges?",
      "Write a confirmation request with the room type, extra cost and deadline. Make clear what happens if they don't reply.",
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
      "The tracking page now says delivered to reception. The customer says they work from home and have no reception desk.",
      "The courier sent a photo with an unfamiliar lobby and another person's name visible. What can I share?",
      "The customer has opened a bank dispute. A teammate also queued a refund. How do we avoid processing the same amount twice?",
      "Payments says the refund is on hold. The courier needs a day to check the drop-off location. Who updates the customer?",
      "The courier confirmed a wrong delivery. We still don't know who authorized the purchase. What changes in the case notes?",
      "Draft a customer update for today and an internal handoff listing the evidence, open questions and next check-in.",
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
      "The gift cost CNY 320. The CNY 25 rush fee applied only to that parcel. Standard shipping was free.",
      "Our guarantee returns the rush fee for late delivery. VIP staff can also offer a CNY 20 credit with approval.",
      "The courier says the customer accepted the parcel at five. Can I still offer the fee refund?",
      "It turns out a neighbor signed for it. The customer wants to return the unopened gift and keep the other item.",
      "The return was accepted, with the item refund due after warehouse inspection. The VIP credit is still waiting for approval.",
      "Write the response so the customer can tell what we'll refund now, what comes after inspection and what is still pending.",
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
      "The company name on the order is correct. Only the final digit of the tax ID was mistyped. How should we collect the correction?",
      "The buyer has uploaded the corrected details through the billing portal. Do I need another copy in chat?",
      "Finance can review a correction today. Changing the invoice type needs a separate approval that takes two business days.",
      "The customer now says a corrected standard invoice is fine. Which request should we withdraw?",
      "The billing portal shows the original invoice is being reversed. There's no replacement number yet.",
      "Give me a reply the buyer can forward to finance before today's cutoff, with the current status and the next update.",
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
      "The shipped item was CNY 180 and the late one CNY 120. A CNY 30 coupon was split in proportion to the prices.",
      "The customer has decided to keep the first item. What would we refund for the second if the discount stays allocated?",
      "A shipping label just appeared for the second item too. Does that mean we missed the cancellation window?",
      "The warehouse confirmed it's still on the shelf and has stopped dispatch. The first parcel arrived this morning.",
      "The promotion team says to keep the original coupon split and waive any new shipping charge. The coupon itself won't be reissued.",
      "Write the partial cancellation notice with the refund calculation, the status of both parcels and the answer about shipping.",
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
      "They asked us to send the contract to a personal email address we've never seen. How should I respond?",
      "An administrator is listed on the company account. Can they help the customer without changing the locked account?",
      "The administrator can sign in but only has billing access. Who else should we check with?",
      "We found a registered contract owner. Our procedure allows that person to download the file through the portal after verification.",
      "The owner got the document in time. The original caller still needs a new phone number linked. Can we close the case?",
      "Draft the follow-up for the caller. Explain what was resolved, which checks remain and where to submit the recovery request.",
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
      "They paid CNY 79 and the regular price is CNY 99. The offer says the group price ends when the campaign closes.",
      "The order page says refund initiated. Their card statement hasn't changed. Do we need another refund request?",
      "Our courtesy coupon saves CNY 10 on purchases of CNY 100 or more. Can they use it on this item alone?",
      "They don't want to buy anything else. The supervisor can swap that coupon for CNY 5 off with no minimum.",
      "The original refund has arrived. The buyer asks whether accepting the new coupon would give them the group price.",
      "Explain the price they'd actually pay and how much more it is than before. Acknowledge the friends they invited.",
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
      "The first-response target is four hours. The weekday ticket took six hours and the holiday ticket took nine.",
      "Each qualifying breach earns 3% of the monthly fee in credits, capped at 5% per month. The fee is CNY 40,000.",
      "The account already received 1% this month under the same cap. Show me both outcomes for internal review.",
      "Legal confirmed the holiday ticket counts. The weekday log also shows an automatic acknowledgment after two minutes.",
      "The signed schedule requires a human reply. Finance needs the additional credit amount, excluding what's already posted.",
      "Draft the customer success manager's update with the calculation and approval status. Keep the renewal discussion separate.",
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
      "Reps already upload transcripts to the CRM after a call. Where should they review the notes?",
      "In one transcript, someone says 'I'll send the quote on Friday' but there's no speaker label. What should the rep see?",
      "Later in that call they move the deadline to Monday. How do we let the rep trace the change?",
      "We can create CRM tasks after review. Sending anything to clients is still out of scope.",
      "The CRM logs when a task is created and when a rep actually contacts the client. Which timestamp should we use?",
      "Draft the pilot brief for one sales team. Include an acceptance test for that quote and a way to catch missed commitments.",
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
      "We have renewal dates and weekly seat usage. Reps rarely log calls. Which signals can we trust?",
      "A school account goes quiet every summer. Can a rep pause alerts for just that account until September?",
      "What if the contract comes up for renewal in August while the pause is active?",
      "Two reps share the account, but only one owns the renewal. Who should act and who can dismiss the warning?",
      "Managers can review five alerts a week. How do we learn about false alarms and accounts we missed?",
      "Write the launch rules using the school as an example. Show the profile text and what a future WeCom message would need.",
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
      "A single order can contain a shirt, an expensive watch and fresh fruit. Can I return just the shirt?",
      "We've settled on manual review for watches and a separate spoilage claim for fruit. How would you explain that on the order page?",
      "The courier only accepts address changes before assigning a driver. What if the assignment happens during an edit?",
      "People sometimes pick 'changed my mind' and then discover a defect. Would changing that reason affect the return label?",
      "Operations wants both the original and final reasons. How do we keep the report from counting one return twice?",
      "Map the mixed order from selection to pickup. Mark the handoffs and how we'll tell if repeat support contacts fall.",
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
      "A rep in a 10% region wants 12% for a customer based in a 15% region. Which region should govern?",
      "Finance just confirmed we use the selling team's region. Anything over its limit goes to the national director.",
      "The director is away next week. What can a temporary delegate approve, and how will we know when that access ends?",
      "Suppose 12% gets approved and the rep edits the quote to 14% before sending it. Is that approval still valid?",
      "For mobile we can only send a secure link to a read-only summary. What happens if someone forwards it?",
      "Give engineering a decision table covering exactly 10%, the edited quote and an expired delegation. Include what Finance can audit.",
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
      "We can choose from the approved help center, a sales wiki with page permissions and a legal drive with no access API.",
      "A rep can open an old sales page promising 30 days for returns. The current help article says 14. How should the answer read?",
      "We found one region still allows 30 days. What should happen if the question leaves out the region?",
      "Page access can be revoked immediately, but we rebuild the index overnight. What has to happen at query time?",
      "Two reps may ask the same question with different access. Can we reuse the first answer to save time?",
      "Set launch criteria for both sources. Include tests for a revoked page, missing region and a policy with no current evidence.",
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
      "Brand managers supply a product sheet and approved claims. Operations adds the posting date and deliverables.",
      "One launch needs a playful video script and a formal review outline. Which parts of the brief should they share?",
      "A creator rewrote the opening. If we regenerate the selling points, how can we keep that edit?",
      "The brand just withdrew a battery-life claim used in both drafts. What should happen to the edited sections?",
      "For the pilot, only a brand manager can approve exports. Can operations still reuse last month's layout?",
      "Walk me through publishing both briefs after the withdrawal. Specify what each person checks and how we measure editing time.",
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
      "Stockouts caused half of last week's missed dispatches. Let's pilot those at one warehouse.",
      "Three pickers can report the same empty bin for different orders. How would you group the reports without losing the orders?",
      "We found stock in another zone for two orders. The third needs purchasing to confirm a restock date.",
      "Support needs time to call the customer before the 5 pm cutoff. Who owns the third order while purchasing checks?",
      "A restock message arrived after the customer canceled. How do we keep that order from going back into the picking queue?",
      "Use these three orders to define the states, handoffs and closure checks. How will we tell if the pilot prevents late dispatches?",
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
      "Two subsidiaries can share read-only exports of intercompany invoices. Could we start with matching those?",
      "One team closes at midnight local time and the other uses UTC. How should we treat entries near the cutoff?",
      "Their tolerance rules also differ. A difference of ¥8 is acceptable at one subsidiary but needs review at the other.",
      "The controller wants each draft explanation to cite the rows and the rule version. What if the matching invoice is missing?",
      "A corrected file can arrive after sign-off. How should we reopen affected items and preserve the original review?",
      "Set out the three monthly trials and a go or stop decision based on review time, missed discrepancies and human sign-off.",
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
      "Individuals need to save a first project. Admins need to invite a teammate and get them into the workspace.",
      "Invites often sit overnight. Would a day-one target penalize admins for something outside their control?",
      "Some people start a personal project, then create a team workspace later that week. Where should we count them?",
      "Design can add one optional hint per path. Where would each hint do the most good?",
      "The app logs invitations sent, but only the server sees someone join. What events would you link across devices?",
      "Give growth one activation metric with a window and denominator, then show how we'd check each path before rolling out.",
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
      "Let's pilot with coffee beans. A bag sells for ¥80 and costs ¥48. The brand is considering ¥72.",
      "They normally sell 300 bags a week. How many would they need to sell at the lower price to keep gross profit flat?",
      "I missed a ¥4 packing charge on every bag at either price. Update the comparison and label the profit measure.",
      "Comparable promotions suggest 350 to 450 bags, but the warehouse can ship only 380 this week. How should that appear?",
      "A new tea brand wants to try it too. We have costs for tea but no comparable promotions. What can we still show?",
      "Write the first-release requirements around the coffee decision. Include the stock cap, missing data behavior and an acceptance example.",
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
      "Billing supports 10% or 20% off the next monthly invoice. Annual plans and free trials can't redeem either.",
      "For now Legal has cleared just one market. Sometimes we don't know the billing country until checkout.",
      "A subscriber opens cancellation twice in a day, first on a phone and later on a laptop. What should they see?",
      "We want to stop repeated discounts for 90 days. Should the clock start when we show the offer or when they redeem it?",
      "Finance cares about revenue after the discounted month. How would you set up a control group and avoid counting delayed cancellations as saves?",
      "Give us a rule table for both discounts and no offer, including how customers can finish canceling and when we'd stop the test.",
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
      "New hires struggle with warranty claims. We have current product manuals, a service policy and a folder of old replies.",
      "Suppose the customer describes a broken screen but gives no model number or purchase date. What should the agent see first?",
      "The model is now confirmed, but an old reply promises a free repair that the current policy excludes.",
      "Team leads can approve exceptions. What evidence should travel with a handoff so the customer needn't explain twice?",
      "We can add a button to copy a draft into the reply box. What needs to happen before the agent can send it?",
      "Sketch the warranty card for a new hire, then give the lead a test for unsupported promises and a way to track resolution time.",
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
      "We used to convert 10%. Old channels now have 700 payments from 7,000 registrations, the new one 120 from 3,000. Does that explain the drop?",
      "I just learned that 1,000 new-channel registrations are less than 48 hours old. We normally count payments made within seven days of registration.",
      "Of those 120 payments, 20 came from that recent group. Everyone else has had seven full days. Rework the comparison.",
      "One correction about the form. It's shown after registration, before activation, and only the new channel sees it.",
      "Sales also takes two days longer to call those leads. We can randomize the form length next week. How should we handle call timing?",
      "Should we cut the channel budget today? Give Marketing the corrected rates, what remains uncertain and a decision rule for next week's test.",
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
      "Among small annual accounts due this quarter, 30 of 120 with a price increase and 6 of 60 on old terms haven't renewed.",
      "Renewals get a 14-day grace period. Twelve of the 30 and two of the six are still in it. How should we report them?",
      "Most of the usage decline started a month before customers received their new quotes. How does that change the price hypothesis?",
      "The old-price group also has dedicated account managers. The others moved to a pooled renewal team.",
      "We can call only 12 accounts, including customers who stayed. How would you select them and what would you ask?",
      "For the renewal meeting, rank two explanations and recommend one action before the next contracts expire. Keep pending renewals visible.",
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
      "We have time to review 40 tickets. Some denials involve late requests and others missing proof of purchase.",
      "New hires handled most of the missing-proof cases. How should we adjust the sample so experience is a fair comparison?",
      "Our policy applies by purchase date. The ticket system shows the latest policy even on older orders.",
      "In our first ten reviews, three agents used the wrong policy and four others gave the right decision with no explanation. How should we code those?",
      "I checked the sample. Those ten all came from one-star reviews. Can we use the remaining 30 to estimate how common each issue is?",
      "Tell Operations what to fix this week, what would justify revising the policy itself and how to check satisfaction after the fix.",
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
      "Two warehouses shipped 2,000 appliances and saw 160 refunds. The others shipped 8,000 and saw 240. How large is the gap?",
      "The two warehouses handled most of the bulky TVs sold in the promotion. Which comparisons can separate product mix from packing quality?",
      "For the same TV on the same offer, the two warehouses had 24 damage refunds on 600 units versus 6 on 300 elsewhere.",
      "The other warehouses switched carriers midway through the sale. We have dispatch dates and carrier IDs for each parcel.",
      "One correction. The first set of refund counts includes unopened returns. Damage refunds are only a subset.",
      "Should we pause the discount or inspect packaging first? Quantify both comparisons and name a result that would change your recommendation.",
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
      "We have promised dispatch, actual dispatch, gate arrival and shelf-ready times. Which intervals would you compare across weeks?",
      "For affected items the median arrival-to-shelf time rose from 6 to 18 hours before the sale. Dispatch punctuality barely moved.",
      "The warehouse just clarified that the gate timestamp is the first scan after unloading. Trucks can wait outside for hours.",
      "We can get driver check-in times for one supplier only. What can we learn from those records about the missing wait?",
      "Both suppliers deliver bulky items in the same morning slot. One can move half its loads to the afternoon next week.",
      "Design that trial before the next sale. How will we tell whether total restocking time improves or the queue just moves later?",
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
      "We randomly assigned 10,000 shoppers to each group. Control had 500 first orders averaging ¥100, the test 560 averaging ¥91. Compare revenue per shopper.",
      "Variable cost is ¥60 per order in both groups. The order values already include the discount. Does the initial conclusion change?",
      "We tagged high intent before assignment using saved carts. In this segment 200 of 1,000 controls and 202 of 1,000 test shoppers bought.",
      "Can we call 200 of those 202 orders displaced full-price sales? Explain how much we can infer about individual buyers.",
      "Suppose each extra repeat order contributes ¥30. How many more would the test group need to close the initial profit gap?",
      "Should we expand the offer, narrow eligibility or wait? Give a recommendation for each intent group and a 60-day follow-up measure.",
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
      "We forecast ¥20 million in signed contracts and booked ¥17 million. Deals worth ¥2 million were signed in the first week of the next quarter.",
      "Only ¥1.2 million of that ¥2 million was in the original forecast. How much of the miss can we trace to timing now?",
      "The new incentive pays on collection instead of signature. Which dates should we compare to see if reps changed priorities?",
      "Managers can overwrite expected close dates. We do have snapshots from the start of each month. Can we reconstruct the original signals?",
      "One region kept the old incentives, but it sells mainly to larger clients. How could we use it as a comparison?",
      "Draft the quarterly review with the original miss, confirmed slippage and the balance still unexplained. Choose one change for the next forecast.",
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
      "Last week day staff made 24 errors on 12,000 picks and night staff 60 on 20,000. Compare rates per thousand picks.",
      "Bundles accounted for 2,000 daytime picks with 12 errors and 10,000 night picks with 50 errors. What about the remaining picks?",
      "Use the day shift's mix of bundles and singles for both shifts. Does the pattern we started with still hold?",
      "The new scanner prompt runs only in two aisles with look-alike bundles. What would a fair comparison look like there?",
      "Next week we can rotate the prompt versions by aisle and shift, but nobody can change shifts. How do we account for new staff?",
      "Should the supervisor retrain everyone tonight? Use the adjusted rates to recommend an immediate action and a safety check for the trial.",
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
      "MQLs doubled from 500 to 1,000 while qualified opportunities rose from 100 to 120. How should we describe that change?",
      "We changed scoring the day a campus campaign launched. Downloading a guide now earns enough points to qualify.",
      "Replaying the old rule on the same 1,000 leaves 600 leads and keeps 108 of the 120 opportunities. What would we lose?",
      "Sales reached only half the 400 leads that would be excluded. How does that affect our reading of the other 12 opportunities?",
      "We can reserve 40 calls a week for an audit. How should we sample across campus and other channels under both rules?",
      "Which should we change first, scoring or targeting? Give both teams a shared measure and a reason to revisit the decision after the audit.",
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
      "English brand searches belong to both groups. Can you allocate all 50 slots without counting any query twice?",
      "Engineering still has both index versions. We can replay each sampled query against the same catalog snapshot. What should we record?",
      "Of the 50 reported failures, eight actually returned products on the server. The client logged zero before rendering finished.",
      "Of the remaining 42, the old index finds products for 15 queries that the new one misses. Most of those names contain hyphens.",
      "Marketing also launched a brand we don't stock. Can the replay distinguish missing inventory from a tokenization issue?",
      "Would you roll back the index today? Separate the tracking fix from the search fix and explain which sample rates can be generalized.",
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
      "We enabled the entry point for new accounts in two cities first. The other cities will get it next month.",
      "Seven-day retention went from 22% to 29% in those cities and from 19% to 23% elsewhere. How many percentage points more did retention improve in the pilot cities?",
      "The pilot cities had already been gaining a point a week before launch. Elsewhere retention was flat. Does that change the interpretation?",
      "I said users were more active beforehand, but the activity report actually includes the first three days after they saw the entry point.",
      "We have signup source, device and eight weeks of earlier city cohorts. What would you use for matching or a placebo check?",
      "Before the next cities launch, write the strongest claim we can support and suggest one rollout change that would make the next estimate more credible.",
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
      "For appliances, 10,000 visits used to yield 500 orders and 60 cancellations. After the change, 10,000 visits yielded 480 orders and 24 cancellations.",
      "The old orders had 14 days to cancel. We counted the new ones after only three days. How many more cancellations would erase the apparent gain?",
      "We now have the full 14 days. There were 12 more cancellations in the new group. Update the rates per visit and per order.",
      "Some appliance orders also fail at installation. The old group lost four such orders and the new group lost ten, all separate from cancellations.",
      "Everyday goods account for most visits and need no installation. How should we combine the categories without hiding the appliance result?",
      "What delivery message would you keep for each category? Give Operations the final appliance counts and a threshold for revisiting the choice.",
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
      "IT just confirmed our reporting add-in only runs on Windows. I can't use a virtual machine.",
      "The office dock belongs to my colleague. I need to drive both 4K screens with my own setup.",
      "One quote is CNY 9,400 for the laptop and CNY 800 for the dock. Does that fit the original limit?",
      "I can borrow a dock at work after all, but I still need a charger for travel. It costs CNY 300.",
      "Another laptop is lighter by 300 g, but the vendor only mentions one external display. What should I ask them to demonstrate?",
      "Would you approve the first quote under the original ceiling or wait for the lighter model? Include the accessories I still have to buy and any checks that could change your pick.",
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
      "At night we'd move it to a 12 m² bedroom. Can one unit cover both rooms at different times?",
      "A lists air delivery at top speed and noise at the lowest speed. Can we use those figures together?",
      "A replacement filter is ¥280 every six months for A, or ¥190 every four months for B. Compare a year of upkeep.",
      "The cats shed a lot in spring. What if each filter lasts a month less?",
      "We found a place for it in the living room full time. Keep the noise requirement for afternoon naps.",
      "Give me a buying rule for the original room. Which figure do I need at the quiet setting before I can choose?",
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
      "A costs ¥60 per seat per month. B charges ¥900 a month for up to 18 seats. Compare today's bill.",
      "We're hiring six reps at the start of month seven. What does that do to the first-year total?",
      "A exports contacts but leaves out deal history. Our director wants a usable exit plan.",
      "Correction from the vendor. A can export deal history for a one-time ¥600 fee. Include one export in the trial budget.",
      "Only two reps can spare a day for the pilot. What should they try with the same sample leads?",
      "Recommend a plan for year one. Give me one condition that would make us switch before the new hires start.",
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
      "I wear glasses and the last pair pressed against my temples after half an hour.",
      "Meetings are on a laptop. I also need to pick up calls on my phone without pairing again.",
      "One option has great noise cancellation but my colleague heard the station announcements through its mic. How should I test it?",
      "Work will give me a wired headset for my desk. That covers office meetings.",
      "I still take calls on the platform twice a week. Make the earlier budget a firm cap.",
      "Which features would you pay for now, and what would make you return the pair after a week?",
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
      "My longest run takes about two hours and I leave my phone at home. Can I still record the route?",
      "I already own a chest strap. What compatibility detail should I check before buying?",
      "The cheaper model advertises seven days in watch mode and eight hours with GPS. Can it last a training week?",
      "For that estimate use three 45-minute runs, the long run and a 90-minute ride, all with GPS.",
      "I can now charge it at my desk midweek. I'd still like to see my pace at a glance in bright sun.",
      "Pick the basic or specialist tier for race day and work. What would justify paying for the upgrade?",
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
      "Assume two cups per person per day, 20 workdays a month. How many cups should we budget for?",
      "Capsules cost ¥3 each. Beans cost ¥1 per cup, but the automatic machine costs ¥4,800 more up front. When do we break even?",
      "I checked attendance. Only nine people are in on a typical day now. Recalculate.",
      "Six people need their first cup within ten minutes. One machine takes 90 seconds per cup before rinsing.",
      "The maintenance quote is ¥180 a month for the automatic machine. Staff would still have to empty the tray daily.",
      "Draft a purchase note for a one-year lease. Use actual attendance, account for servicing and assign the daily cleanup.",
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
      "I measured the gap between the speakers. The entire monitor has to fit within 64 cm.",
      "I spend four days a week coding and one preparing artwork for print. Does that change your priority?",
      "The Mac charges over USB-C at 90 W. The monitor I like only delivers 65 W. Can I still use it?",
      "I can keep the charger plugged in. Switching the same keyboard and mouse between machines matters more.",
      "The 4K option has a fixed stand. The other screen adjusts in height. I can spend ¥300 on an arm.",
      "Give me a shortlist for this desk and a test I can run on each laptop before the return window closes.",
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
      "One adult usually handles the stairs. Can we compare folded weight with the basket and canopy fitted?",
      "Our hallway has a 48 cm gap for storage. What folded dimensions should I ask for?",
      "I tried a very light one. Its wheels caught on the paving outside our building.",
      "My parents can keep a second stroller near the station. We can drop the train requirement for this one.",
      "The sturdier one is rated to 15 kg. The shop says it will last until age three. What is still unknown?",
      "Which one would you try again on our daily route? Include a storage check and a reason to walk away from both.",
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
      "We tried a firm one. My partner liked it, but my shoulder felt squeezed when I lay on my side.",
      "The shop offers two firmness levels in one mattress. How can we check the seam in the middle?",
      "Our frame is 180 by 200 cm with widely spaced slats. What should we measure for the warranty?",
      "The split model is ¥9,600 plus ¥500 for a required base. The single-firmness one is ¥8,700 including delivery.",
      "The store will now include the base for free, but returns cost ¥800. How does that change the risk?",
      "Give us a joint decision rule for the trial period, including when to return it and how to document any sagging.",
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
      "The back row is eight meters away. We mainly show spreadsheets with small type.",
      "One quote lists ANSI lumens and the other just says lumens. Can we rank them yet?",
      "Teachers have five minutes between classes, including packing up and walking upstairs.",
      "IT will provide a laptop in every room. Drop direct USB playback, but keep a way to connect a guest laptop.",
      "The brighter model weighs twice as much. We could leave it in the sunniest room and move a cheaper one.",
      "Write a one-lesson acceptance test and tell us when to buy one shared unit versus the two-unit setup.",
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
      "Downstairs is mostly tile. The bedrooms upstairs have thick rugs. Can it keep a separate routine for each floor?",
      "There is only room for a dock downstairs. What will still need doing by hand upstairs?",
      "A friend lent us one. Dog hair wrapped around the roller after two days, even though the bin emptied itself.",
      "We can skip mopping altogether if that cuts maintenance. Which dock functions still matter?",
      "A second basic robot costs about the same as upgrading to the premium dock. Compare the weekly chores.",
      "Choose a setup for the two floors and give me a weekend test for hair, rugs and the toys I mentioned.",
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
      "My desk is fixed at 75 cm and the underside of the drawer is 63 cm above the floor.",
      "At a comfortable typing height my feet hang off the floor. Would a footrest help me compare chairs?",
      "Chair A feels good initially but the seat edge presses behind my knees. B has a sliding seat.",
      "B costs ¥2,850. The footrest is ¥180. Keep both purchases inside the original budget.",
      "I found a footrest at work I can use. B's armrests only lower to 65 cm from the floor.",
      "I need to tuck the chair under the drawer after work. Which model, if either, should I take home for a trial?",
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
