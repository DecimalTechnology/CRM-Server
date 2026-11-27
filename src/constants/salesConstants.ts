export const DEAL_STAGES = [
  "Lead / Inquiry",
  "Proposal",
  "Follow-up",
  "Negotiation",
  "Won",
  "Lost",
] as const;

export type DealStage = (typeof DEAL_STAGES)[number];

export const STAGE_PROBABILITIES: Record<DealStage, number> = {
  "Lead / Inquiry": 10,
  "Proposal": 50,
  "Follow-up": 70,
  "Negotiation": 80,
  "Won": 100,
  "Lost": 0,
};

export const TARGET_TYPES = ["Monthly", "Quarterly", "Yearly"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export const DEFAULT_SERVICES = [
  "Website Development",
  "SEO",
  "WhatsApp API",
  "Mobile Application",
  "Cloud & DevOps",
  "Digital Marketing",
  "CRM Implementation",
  "Other Services",
] as const;

export const DEFAULT_CURRENCY = "AED";

