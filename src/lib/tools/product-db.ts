import { tool } from "ai";
import { z } from "zod";

export type ProductCategory =
  | "laptop"
  | "audio"
  | "monitor"
  | "software"
  | "air-purifier"
  | "wearable"
  | "coffee-machine"
  | "stroller"
  | "mattress"
  | "projector"
  | "robot-vacuum"
  | "office-chair";

export type ProductRecord = {
  sku: string;
  name: string;
  category: ProductCategory;
  price: number;
  tags: string[];
};

export const productCatalog: ProductRecord[] = [
  {
    sku: "prod-roadbook-13",
    name: "RoadBook 13",
    category: "laptop",
    price: 1099,
    tags: ["travel", "battery", "lightweight", "commute"],
  },
  {
    sku: "prod-ultralite-13",
    name: "Ultralite 13",
    category: "laptop",
    price: 1199,
    tags: ["travel", "battery", "lightweight", "coding"],
  },
  {
    sku: "prod-studio-air-14",
    name: "Studio Air 14",
    category: "laptop",
    price: 1399,
    tags: ["design", "battery", "dual-screen", "creator"],
  },
  {
    sku: "prod-workbench-15",
    name: "Workbench 15",
    category: "laptop",
    price: 1699,
    tags: ["performance", "coding", "multitasking", "windows"],
  },
  {
    sku: "prod-focusbuds",
    name: "FocusBuds Pro",
    category: "audio",
    price: 249,
    tags: ["travel", "meetings", "noise-cancellation", "calls"],
  },
  {
    sku: "prod-cloudcommute-max",
    name: "CloudCommute Max",
    category: "audio",
    price: 329,
    tags: ["commute", "calls", "comfort", "over-ear"],
  },
  {
    sku: "prod-office-tone-nc",
    name: "OfficeTone NC",
    category: "audio",
    price: 199,
    tags: ["meetings", "comfort", "budget", "calls"],
  },
  {
    sku: "prod-deskview-34",
    name: "DeskView 34",
    category: "monitor",
    price: 699,
    tags: ["analysis", "coding", "productivity", "ultrawide"],
  },
  {
    sku: "prod-color-edge-27",
    name: "ColorEdge 27",
    category: "monitor",
    price: 749,
    tags: ["design", "color", "4k", "mac"],
  },
  {
    sku: "prod-codecanvas-32",
    name: "CodeCanvas 32",
    category: "monitor",
    price: 589,
    tags: ["coding", "4k", "windows", "dual-input"],
  },
  {
    sku: "prod-noteflow",
    name: "NoteFlow",
    category: "software",
    price: 29,
    tags: ["meetings", "summaries", "collaboration"],
  },
  {
    sku: "prod-budgetboard",
    name: "BudgetBoard",
    category: "software",
    price: 49,
    tags: ["finance", "budget", "planning"],
  },
  {
    sku: "prod-pipeline-pilot",
    name: "Pipeline Pilot CRM",
    category: "software",
    price: 69,
    tags: ["crm", "sales", "pipeline", "small-team"],
  },
  {
    sku: "prod-dealtrack-starter",
    name: "DealTrack Starter",
    category: "software",
    price: 45,
    tags: ["crm", "leads", "budget", "sales"],
  },
  {
    sku: "prod-quietpure-s",
    name: "QuietPure S",
    category: "air-purifier",
    price: 399,
    tags: ["quiet", "baby", "pets", "bedroom"],
  },
  {
    sku: "prod-familyshield-max",
    name: "FamilyShield Max",
    category: "air-purifier",
    price: 599,
    tags: ["pets", "living-room", "filter", "large-room"],
  },
  {
    sku: "prod-pacepilot-255",
    name: "PacePilot 255",
    category: "wearable",
    price: 299,
    tags: ["running", "training", "battery", "triathlon"],
  },
  {
    sku: "prod-marathon-one",
    name: "Marathon One",
    category: "wearable",
    price: 459,
    tags: ["running", "maps", "marathon", "training"],
  },
  {
    sku: "prod-capsuleflow-mini",
    name: "CapsuleFlow Mini",
    category: "coffee-machine",
    price: 219,
    tags: ["office", "maintenance", "capsule", "fast"],
  },
  {
    sku: "prod-beanstation-one",
    name: "BeanStation One",
    category: "coffee-machine",
    price: 699,
    tags: ["office", "automatic", "maintenance", "espresso"],
  },
  {
    sku: "prod-metrofold-air",
    name: "MetroFold Air",
    category: "stroller",
    price: 339,
    tags: ["travel", "lightweight", "city", "foldable"],
  },
  {
    sku: "prod-trailnest-360",
    name: "TrailNest 360",
    category: "stroller",
    price: 479,
    tags: ["shock-absorption", "baby", "durable", "travel"],
  },
  {
    sku: "prod-supportcloud-hybrid",
    name: "SupportCloud Hybrid",
    category: "mattress",
    price: 899,
    tags: ["back", "couples", "hybrid", "support"],
  },
  {
    sku: "prod-firmrest-duo",
    name: "FirmRest Duo",
    category: "mattress",
    price: 1099,
    tags: ["firm", "back", "durable", "couples"],
  },
  {
    sku: "prod-classbeam-go",
    name: "ClassBeam Go",
    category: "projector",
    price: 369,
    tags: ["portable", "classroom", "hdmi", "budget"],
  },
  {
    sku: "prod-brightclass-4200",
    name: "BrightClass 4200",
    category: "projector",
    price: 649,
    tags: ["classroom", "brightness", "portable", "usb"],
  },
  {
    sku: "prod-cleandock-lite",
    name: "CleanDock Lite",
    category: "robot-vacuum",
    price: 499,
    tags: ["pets", "self-empty", "maintenance", "budget"],
  },
  {
    sku: "prod-petsweep-ultra",
    name: "PetSweep Ultra",
    category: "robot-vacuum",
    price: 799,
    tags: ["pets", "obstacle-avoidance", "mop", "self-empty"],
  },
  {
    sku: "prod-lumbarflex-core",
    name: "LumbarFlex Core",
    category: "office-chair",
    price: 289,
    tags: ["office", "lumbar", "budget", "small-space"],
  },
  {
    sku: "prod-ergonest-air",
    name: "ErgoNest Air",
    category: "office-chair",
    price: 499,
    tags: ["office", "lumbar", "comfort", "adjustable"],
  },
];

const priceRangeSchema = z.object({
  min: z.number().int().nonnegative(),
  max: z.number().int().nonnegative(),
});

export const productDbInputSchema = z.object({
  category: z
    .enum([
      "laptop",
      "audio",
      "monitor",
      "software",
      "air-purifier",
      "wearable",
      "coffee-machine",
      "stroller",
      "mattress",
      "projector",
      "robot-vacuum",
      "office-chair",
    ])
    .optional()
    .describe("Optional product category filter."),
  priceRange: priceRangeSchema.optional().describe("Optional inclusive price range filter."),
  userNeed: z
    .string()
    .min(2)
    .max(80)
    .optional()
    .describe("A short user need such as travel, coding, baby, pets, or meetings."),
});

export type ProductDbInput = z.infer<typeof productDbInputSchema>;

function computeRelevance(product: ProductRecord, normalizedNeed: string | undefined) {
  if (!normalizedNeed) {
    return 0;
  }

  const tokens = normalizedNeed.split(/[\s,/]+/).filter(Boolean);
  const haystack = `${product.name} ${product.tags.join(" ")}`.toLowerCase();

  return tokens.reduce((score, token) => {
    if (product.tags.includes(token)) {
      return score + 3;
    }

    if (haystack.includes(token)) {
      return score + 2;
    }

    return score;
  }, 0);
}

export async function queryProductCatalog({
  category,
  priceRange,
  userNeed,
}: ProductDbInput) {
  if (priceRange && priceRange.min > priceRange.max) {
    return {
      ok: false,
      tool: "productDb" as const,
      error: "priceRange.min cannot be greater than priceRange.max.",
      latencyMs: 21,
    };
  }

  const normalizedNeed = userNeed?.trim().toLowerCase();
  const matches = productCatalog
    .filter((product) => !category || product.category === category)
    .filter(
      (product) =>
        !priceRange ||
        (product.price >= priceRange.min && product.price <= priceRange.max),
    )
    .map((product) => ({
      product,
      relevance: computeRelevance(product, normalizedNeed),
    }))
    .filter(({ relevance }) => !normalizedNeed || relevance > 0)
    .sort(
      (left, right) =>
        right.relevance - left.relevance ||
        left.product.price - right.product.price ||
        left.product.sku.localeCompare(right.product.sku),
    )
    .slice(0, 4);

  return {
    ok: true,
    tool: "productDb" as const,
    filters: {
      category: category ?? null,
      priceRange: priceRange ?? null,
      userNeed: normalizedNeed ?? null,
    },
    latencyMs: deterministicLatency(category, normalizedNeed, priceRange),
    resultCount: matches.length,
    options: matches.map(({ product, relevance }) => ({
      sku: product.sku,
      name: product.name,
      category: product.category,
      price: product.price,
      matchedNeeds: normalizedNeed
        ? product.tags.filter((tag) => normalizedNeed.includes(tag))
        : [],
      relevance,
    })),
  };
}

export const productDb = tool({
  description:
    "Return deterministic product options from a local catalog using category, price range, and user-need filters.",
  inputSchema: productDbInputSchema,
  execute: async (input) => queryProductCatalog(input),
});

function deterministicLatency(
  category: string | undefined,
  userNeed: string | undefined,
  priceRange: { min: number; max: number } | undefined,
) {
  const categoryScore = category ? category.length : 3;
  const needScore = userNeed ? userNeed.length : 5;
  const rangeScore = priceRange ? Math.abs(priceRange.max - priceRange.min) % 11 : 4;

  return 26 + categoryScore + needScore + rangeScore;
}
