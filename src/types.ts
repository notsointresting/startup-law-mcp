export type VerificationLevel =
  | "VERIFIED"
  | "PARTIALLY VERIFIED"
  | "SECONDARY SOURCE ONLY"
  | "UNVERIFIED / NOT LOCATED"
  | "PENDING / NOT YET IN FORCE"
  | "DRAFT / PROPOSED"
  | "NOT APPLICABLE";

export type LinkStatus =
  | "OPENED_AND_VERIFIED"
  | "OFFICIAL_PAGE_VERIFIED_DOCUMENT_NOT_DIRECT"
  | "REDIRECTS_TO_OFFICIAL_SOURCE"
  | "OFFICIAL_LINK_ACCESS_BLOCKED"
  | "BROKEN_OR_UNAVAILABLE"
  | "SECONDARY_LINK_ONLY";

export type CoverageTier = "tier_1_deep_dive" | "tier_2_enhanced" | "tier_3_register" | "reference";

export interface Jurisdiction {
  jurisdiction_id: string;
  name: string;
  aliases?: string[];
  jurisdiction_type: string;
  parent_jurisdiction_id?: string | null;
  coverage_tier: CoverageTier;
  coverage_confidence: VerificationLevel;
  official_languages?: string[];
  official_gazette_url?: string;
  official_legislation_portal_url?: string;
  notes?: string;
}

export interface SourceDocument {
  source_id: string;
  jurisdiction_id: string;
  instrument_id: string | null;
  title: string;
  issuing_authority: string;
  url: string;
  alternate_urls?: string[];
  format: "pdf" | "html" | "xml" | "doc";
  direct_file: boolean;
  language: string;
  translation_notice?: string;
  version_date: string | null;
  link_status: LinkStatus;
  citation_locator?: string;
}

export interface PhaseInDate {
  date: string;
  scope: string;
}

export interface LegalInstrument {
  instrument_id: string;
  jurisdiction_id: string;
  official_title: string;
  short_title: string;
  instrument_type: string;
  topic_tags: string[];
  issuing_authority: string;
  status: string;
  publication_date?: string | null;
  assent_or_signature_date?: string | null;
  commencement_date?: string | null;
  phase_in_dates?: PhaseInDate[];
  amended_by?: string[];
  repeals_or_replaces?: string[];
  source_ids: string[];
  verification_level: VerificationLevel;
  notes?: string;
}

export type ObligationType =
  | "statutory"
  | "contractual"
  | "platform_policy"
  | "industry_standard"
  | "recommended_practice";

export interface AppliesWhen {
  nexus: "market" | "incorporation" | "employees" | "any";
  features_any?: string[];
  customer_types?: string[];
  incorporated_outside?: boolean;
  min_revenue_usd?: number;
}

export interface LegalObligation {
  obligation_id: string;
  jurisdiction_id: string;
  instrument_id: string | null;
  section_or_article: string;
  title: string;
  plain_language_summary: string;
  obligation_type: ObligationType;
  risk_tier: "critical" | "high" | "medium" | "low";
  gates: string[];
  topics: string[];
  deadline_or_timing: string;
  penalty_or_consequence?: string;
  required_action: string;
  evidence_required: string[];
  confidence: VerificationLevel;
  counsel_escalation_required: boolean;
  applies_when: AppliesWhen;
  follow_up_questions: string[];
  source_ids: string[];
  repealed_notice?: boolean;
}

export interface LegalUpdate {
  update_id: string;
  jurisdiction_id: string;
  instrument_id: string;
  change_type: string;
  announcement_date?: string;
  publication_date?: string;
  effective_date: string | null;
  summary: string;
  affected_obligation_ids: string[];
  topics: string[];
  source_id: string | null;
  verification_status: VerificationLevel;
  is_draft?: boolean;
}
