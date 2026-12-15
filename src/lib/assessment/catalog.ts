import { productCatalog, type ProductCategory } from "../tools/product-db";
import type { Candidate, Query, Strategy } from "./types";

export const catalog: Candidate[] = productCatalog.map((row) => ({ ...row, tags: [...row.tags] }));

export const categoryLabels: Record<string, string> = {
  laptop: "Laptop",
  audio: "Headphones",
  monitor: "Monitor",
  software: "Software",
  "air-purifier": "Air purifier",
  wearable: "Sports watch",
  "coffee-machine": "Coffee machine",
  stroller: "Stroller",
  mattress: "Mattress",
  projector: "Projector",
  "robot-vacuum": "Robot vacuum",
  "office-chair": "Office chair",
} satisfies Record<ProductCategory, string>;

export const tagLabels: Record<string, string> = {
  "4k": "4K",
  adjustable: "Adjustable",
  analysis: "Data analysis",
  automatic: "Fully automatic",
  baby: "Baby",
  back: "Back support",
  battery: "Long battery life",
  bedroom: "Bedroom",
  brightness: "High brightness",
  budget: "Budget-friendly",
  calls: "Calls",
  capsule: "Capsules",
  city: "City use",
  classroom: "Classroom",
  coding: "Coding",
  collaboration: "Collaboration",
  color: "Color accuracy",
  comfort: "Comfort",
  commute: "Commute",
  couples: "Couples",
  creator: "Content creation",
  crm: "CRM",
  design: "Design",
  "dual-input": "Dual inputs",
  "dual-screen": "Dual displays",
  durable: "Durable",
  espresso: "Espresso",
  fast: "Fast brewing",
  filter: "Filter",
  finance: "Finance",
  firm: "Firm",
  foldable: "Foldable",
  hdmi: "HDMI",
  hybrid: "Hybrid",
  "large-room": "Large room",
  leads: "Leads",
  lightweight: "Lightweight",
  "living-room": "Living room",
  lumbar: "Lumbar support",
  mac: "Mac",
  maintenance: "Easy maintenance",
  maps: "Maps",
  marathon: "Marathon",
  meetings: "Meetings",
  mop: "Mopping",
  multitasking: "Multitasking",
  "noise-cancellation": "Noise cancellation",
  "obstacle-avoidance": "Obstacle avoidance",
  office: "Office",
  "over-ear": "Over-ear",
  performance: "High performance",
  pets: "Pets",
  pipeline: "Sales pipeline",
  planning: "Planning",
  portable: "Portable",
  productivity: "Productivity",
  quiet: "Quiet",
  running: "Running",
  sales: "Sales",
  "self-empty": "Self-emptying",
  "shock-absorption": "Shock absorption",
  "small-space": "Small space",
  "small-team": "Small team",
  summaries: "Summaries",
  support: "Support",
  training: "Training",
  travel: "Travel",
  triathlon: "Triathlon",
  ultrawide: "Ultrawide",
  usb: "USB",
  windows: "Windows",
};

export const zhCategoryLabels: Record<string, string> = {
  laptop: "笔记本电脑",
  audio: "耳机",
  monitor: "显示器",
  software: "软件",
  "air-purifier": "空气净化器",
  wearable: "运动手表",
  "coffee-machine": "咖啡机",
  stroller: "婴儿车",
  mattress: "床垫",
  projector: "投影仪",
  "robot-vacuum": "扫地机器人",
  "office-chair": "办公椅",
} satisfies Record<ProductCategory, string>;

export const zhTagLabels: Record<string, string> = {
  "4k": "4K",
  adjustable: "可调节",
  analysis: "数据分析",
  automatic: "全自动",
  baby: "婴儿",
  back: "护背",
  battery: "长续航",
  bedroom: "卧室",
  brightness: "高亮度",
  budget: "经济型",
  calls: "通话",
  capsule: "胶囊",
  city: "城市",
  classroom: "教室",
  coding: "编程",
  collaboration: "协作",
  color: "色彩",
  comfort: "舒适",
  commute: "通勤",
  couples: "双人",
  creator: "内容创作",
  crm: "客户关系管理",
  design: "设计",
  "dual-input": "双输入",
  "dual-screen": "双屏",
  durable: "耐用",
  espresso: "意式浓缩",
  fast: "快速出杯",
  filter: "滤网",
  finance: "财务",
  firm: "偏硬",
  foldable: "可折叠",
  hdmi: "HDMI",
  hybrid: "混合结构",
  "large-room": "大空间",
  leads: "销售线索",
  lightweight: "轻便",
  "living-room": "客厅",
  lumbar: "腰托",
  mac: "Mac",
  maintenance: "易维护",
  maps: "地图",
  marathon: "马拉松",
  meetings: "会议",
  mop: "拖地",
  multitasking: "多任务",
  "noise-cancellation": "降噪",
  "obstacle-avoidance": "避障",
  office: "办公",
  "over-ear": "头戴式",
  performance: "高性能",
  pets: "宠物",
  pipeline: "销售管道",
  planning: "规划",
  portable: "便携",
  productivity: "生产力",
  quiet: "静音",
  running: "跑步",
  sales: "销售",
  "self-empty": "自动集尘",
  "shock-absorption": "减震",
  "small-space": "小空间",
  "small-team": "小团队",
  summaries: "摘要",
  support: "支撑",
  training: "训练",
  travel: "旅行",
  triathlon: "铁人三项",
  ultrawide: "超宽屏",
  usb: "USB",
  windows: "Windows",
};

// Mirror productDb's synchronous ranking for a space-delimited list of tag keys.
// Always expose the same fields in both arms so only retrieval changes.
function relevance(row: Candidate, tags: string[]) {
  const text = [row.name, ...row.tags].join(" ").toLowerCase();
  return tags.reduce((score, tag) => {
    if (row.tags.includes(tag)) return score + 3;
    return text.includes(tag) ? score + 2 : score;
  }, 0);
}

export function searchCatalog(query: Query, strategy: Strategy): Candidate[] {
  const keys = query.tags
    .join(" ")
    .toLowerCase()
    .split(/[\s,/]+/)
    .filter(Boolean);
  return catalog
    .filter((row) => row.category === query.category && row.price <= query.maxPrice)
    .map((row) => ({ row, score: relevance(row, keys) }))
    .filter(({ row, score }) =>
      strategy === "strict"
        ? query.tags.every((tag) => row.tags.includes(tag))
        : keys.length === 0 || score > 0,
    )
    .sort(
      (a, b) =>
        b.score - a.score || a.row.price - b.row.price || a.row.sku.localeCompare(b.row.sku),
    )
    .slice(0, 4)
    .map(({ row }) => ({ ...row, tags: [...row.tags] }));
}
