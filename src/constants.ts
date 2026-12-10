export const SERVER_NAME = "startup-law-mcp";
export const SERVER_VERSION = "0.1.0";

/** Research cut-off of the seeded knowledge base (Global Startup Legal Handbook). */
export const KNOWLEDGE_BASE_CUTOFF = "2026-12-09";

export const BOUNDARY_LABEL = "Preliminary legal information — not legal advice";

export const DISCLAIMER =
  "General information, not legal advice. This server returns educational legal information drawn from a " +
  "curated knowledge base (research cut-off " +
  KNOWLEDGE_BASE_CUTOFF +
  "). It does not create an attorney-client relationship, does not guarantee compliance, and may be out of date. " +
  "Legal obligations depend on your specific facts. Verify every citation against the official source and consult " +
  "qualified local counsel before signing agreements, publishing legal notices or making regulatory filings.";

export const TOPICS = [
  "privacy",
  "children",
  "ai",
  "cybersecurity",
  "consumer_ecommerce",
  "platform_content",
  "accessibility",
  "product_liability",
  "tax",
  "employment",
  "corporate",
  "fundraising",
  "foreign_investment",
  "payments_fintech",
  "ip",
  "competition",
  "health",
  "trade_export",
] as const;

export const FEATURES = [
  "collects_personal_data",
  "user_accounts",
  "children_or_minors",
  "sensitive_or_health_data",
  "biometric_data",
  "ads_tracking_or_cookies",
  "cross_border_data_transfer",
  "ai_chatbot",
  "generative_ai_content",
  "ai_automated_decisions",
  "ai_model_training_on_user_data",
  "takes_payments",
  "paid_subscriptions",
  "payments_or_wallet_service",
  "crypto_or_stablecoins",
  "marketplace_or_ugc",
  "reviews_or_influencer_marketing",
  "cloud_saas_to_business",
  "connected_device_or_software_product",
  "has_employees",
  "uses_contractors",
  "founder_equity_vesting",
  "raising_capital",
  "foreign_investors",
] as const;

export const CUSTOMER_TYPES = ["B2C", "B2B", "B2B2C", "mixed", "unknown"] as const;

export const STAGES = [
  "idea",
  "pre_incorporation",
  "building",
  "private_beta",
  "public_launch",
  "scaling",
  "fundraising",
] as const;

/** Revenue bands mapped to the lower and upper bound in USD (upper null = open-ended). */
export const REVENUE_BANDS: Record<string, [number, number | null]> = {
  pre_revenue: [0, 0],
  under_500k: [0, 500_000],
  "500k_to_2m": [500_000, 2_000_000],
  "2m_to_10m": [2_000_000, 10_000_000],
  "10m_to_50m": [10_000_000, 50_000_000],
  over_50m: [50_000_000, null],
};

export const HEADCOUNT_BANDS = ["solo", "1_to_10", "11_to_50", "51_to_250", "over_250"] as const;

export const GATES = [
  "pre_incorporation",
  "pre_data",
  "pre_launch",
  "pre_payment",
  "pre_hiring",
  "pre_fundraise",
  "pre_expansion",
] as const;

export const OBLIGATION_TYPE_BADGE: Record<string, string> = {
  statutory: "[STATUTORY]",
  contractual: "[CONTRACTUAL]",
  platform_policy: "[PLATFORM POLICY]",
  industry_standard: "[INDUSTRY STANDARD]",
  recommended_practice: "[RECOMMENDED PRACTICE]",
};

export const BOUNDARY_TAGS = [
  "General information",
  "Jurisdiction-specific rule",
  "Potential issue",
  "Requires local counsel",
  "Not enough information to determine",
] as const;

export const STATUS_VALUES = [
  "in_force",
  "partially_commenced",
  "partially_commenced_amended",
  "enacted_not_in_force",
  "pending",
  "draft",
  "repealed",
  "voluntary_guidance",
] as const;

/** Statuses returned by default from search (active or pending, never repealed or draft). */
export const DEFAULT_STATUS_FILTER = [
  "in_force",
  "partially_commenced",
  "partially_commenced_amended",
  "enacted_not_in_force",
  "pending",
  "voluntary_guidance",
];

export const TOPIC_SPECIALTY: Record<string, string> = {
  privacy: "Privacy and data protection counsel",
  children: "Privacy and data protection counsel",
  ai: "Technology / AI regulatory counsel",
  cybersecurity: "Cybersecurity and incident response counsel",
  consumer_ecommerce: "Consumer protection and e-commerce counsel",
  platform_content: "Technology / platform regulatory counsel",
  accessibility: "Consumer protection and e-commerce counsel",
  product_liability: "Product liability and litigation counsel",
  tax: "Tax adviser",
  employment: "Employment counsel",
  corporate: "Corporate counsel",
  fundraising: "Corporate / venture financing counsel",
  foreign_investment: "Foreign investment and regulatory counsel",
  payments_fintech: "Financial regulatory counsel",
  ip: "Intellectual property counsel",
  competition: "Competition / antitrust counsel",
  health: "Healthcare regulatory counsel",
  trade_export: "Trade and export controls counsel",
};

export const NON_EQUIVALENCE_WARNINGS: Record<string, string[]> = {
  default: [
    "Laws in different jurisdictions are not directly equivalent: scope, definitions, thresholds and enforcement differ. Read each row on its own terms.",
    "This comparison does not rank jurisdictions. There is no single 'best country'; the right choice depends on your facts.",
  ],
  privacy: [
    "Lawful bases differ: the EU, UK and Brazil allow legitimate interests, while India (DPDP s. 4), UAE Mainland (PDPL Art. 4) and China (PIPL Art. 13) have no general legitimate-interests ground.",
    "Children's age thresholds range from under 13 (US COPPA) through 13-16 (EU Member States) and under 14 (Québec, Korea) to under 18 (India).",
  ],
  ai: [
    "Some regimes are binding statutes (EU AI Act, Korea AI Basic Act, China labeling measures) while others are cooperative or voluntary (Japan AI Promotion Act, Singapore IMDA frameworks).",
  ],
  cybersecurity: [
    "Incident clocks are not comparable one-to-one: China 1h/4h, India 6h, Korea 24h, and other regimes 72h apply to different triggering events and entities.",
  ],
  fundraising: [
    "Instruments are not interchangeable: US SAFE, UK ASA, India CCPS/CCD wrappers, Korea K-SAFE and Brazil LC 182 instruments have different legal mechanics and tax treatment.",
  ],
};
