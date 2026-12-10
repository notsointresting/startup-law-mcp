import { readFileSync } from "node:fs";
import path from "node:path";
import {
  BOUNDARY_LABEL,
  DEFAULT_STATUS_FILTER,
  DISCLAIMER,
  KNOWLEDGE_BASE_CUTOFF,
  NON_EQUIVALENCE_WARNINGS,
  OBLIGATION_TYPE_BADGE,
  REVENUE_BANDS,
  TOPIC_SPECIALTY,
} from "./constants.js";
import { defaultDataDir, type KnowledgeBase } from "./data.js";
import type { Jurisdiction, LegalInstrument, LegalObligation, SourceDocument, VerificationLevel } from "./types.js";

/** An execution error the agent can act on (returned as isError: true, never thrown to the protocol layer). */
export class ToolError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const EU_MEMBER_STATES = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
  "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
];

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export interface ResolvedJurisdiction {
  jurisdiction_id: string;
  name: string;
  coverage_tier: string;
  record?: Jurisdiction;
}

/** Common fields carried by every successful response. */
export function envelope(): { boundary_label: string; disclaimer: string; checked_as_of: string } {
  return { boundary_label: BOUNDARY_LABEL, disclaimer: DISCLAIMER, checked_as_of: KNOWLEDGE_BASE_CUTOFF };
}

export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function resolveJurisdiction(kb: KnowledgeBase, raw: string): ResolvedJurisdiction {
  const code = raw.trim().toUpperCase();
  const rec = kb.jurisdictionById.get(code);
  if (rec) return { jurisdiction_id: rec.jurisdiction_id, name: rec.name, coverage_tier: rec.coverage_tier, record: rec };
  if (/^[A-Z]{2}$/.test(code)) {
    const name = regionNames.of(code);
    if (name && name !== code) {
      if (EU_MEMBER_STATES.includes(code))
        return { jurisdiction_id: code, name, coverage_tier: "eu_member_state_via_eu_level" };
      return { jurisdiction_id: code, name, coverage_tier: "tier_3_register" };
    }
  }
  throw new ToolError(
    "INVALID_JURISDICTION",
    `Unknown jurisdiction "${raw}". Use an ISO 3166-1 alpha-2 code (for example IN, US, DE), "EU", "UK", or a subnational id such as US-CO, CA-QC, AE-DIFC.`,
  );
}

/** The jurisdiction plus every parent above it (DE -> EU, US-CO -> US, IT -> EU). */
export function withAncestors(kb: KnowledgeBase, id: string): string[] {
  const out = [id];
  let cur: string | null | undefined = id;
  const seen = new Set<string>([id]);
  while (cur) {
    const parent: string | null | undefined = kb.jurisdictionById.get(cur)?.parent_jurisdiction_id ??
      (EU_MEMBER_STATES.includes(cur) ? "EU" : null);
    if (!parent || seen.has(parent)) break;
    out.push(parent);
    seen.add(parent);
    cur = parent;
  }
  return out;
}

function parentOf(kb: KnowledgeBase, id: string): string | null {
  return kb.jurisdictionById.get(id)?.parent_jurisdiction_id ?? null;
}

export function coverageWarnings(resolved: ResolvedJurisdiction[]): string[] {
  const w: string[] = [];
  for (const r of resolved) {
    if (r.coverage_tier === "tier_2_enhanced")
      w.push(
        `${r.name} (${r.jurisdiction_id}) is a Tier-2 profile: only selected statutory updates and regulators are recorded, often from secondary sources. Expect gaps.`,
      );
    else if (r.coverage_tier === "tier_3_register")
      w.push(
        `${r.name} (${r.jurisdiction_id}) is in the Tier-3 global register only: NOT LOCATED — REQUIRES STAGE-1 PRIMARY VERIFICATION. No national law records are held; consult local counsel and the official national portal.`,
      );
    else if (r.coverage_tier === "eu_member_state_via_eu_level")
      w.push(
        `${r.name} (${r.jurisdiction_id}) is covered at EU level only. National transposition laws and local rules are not recorded.`,
      );
  }
  return w;
}

const VERIFICATION_RANK: Record<string, number> = {
  VERIFIED: 0,
  "PARTIALLY VERIFIED": 1,
  "SECONDARY SOURCE ONLY": 2,
  "PENDING / NOT YET IN FORCE": 3,
  "DRAFT / PROPOSED": 4,
  "UNVERIFIED / NOT LOCATED": 5,
  "NOT APPLICABLE": 6,
};

function weakest(levels: string[]): string {
  if (!levels.length) return "UNVERIFIED / NOT LOCATED";
  return levels.reduce((a, b) => ((VERIFICATION_RANK[b] ?? 9) > (VERIFICATION_RANK[a] ?? 9) ? b : a));
}

export interface Citation {
  source_id: string | null;
  instrument_id: string | null;
  title: string;
  locator: string | null;
  url: string | null;
  link_status: string;
  verification_level: string;
  translation_notice?: string;
}

function citationFromSource(s: SourceDocument, verification: string, locator?: string | null): Citation {
  const c: Citation = {
    source_id: s.source_id,
    instrument_id: s.instrument_id,
    title: s.title,
    locator: locator ?? s.citation_locator ?? null,
    url: s.url,
    link_status: s.link_status,
    verification_level: verification,
  };
  if (s.translation_notice) c.translation_notice = s.translation_notice;
  return c;
}

function citationsForObligation(kb: KnowledgeBase, o: LegalObligation): Citation[] {
  const cites = o.source_ids
    .map((sid) => kb.sourceById.get(sid))
    .filter((s): s is SourceDocument => !!s)
    .map((s) => citationFromSource(s, o.confidence, s.instrument_id === o.instrument_id ? o.section_or_article : null));
  if (!cites.length) {
    const inst = o.instrument_id ? kb.instrumentById.get(o.instrument_id) : undefined;
    cites.push({
      source_id: null,
      instrument_id: o.instrument_id,
      title: inst ? inst.official_title : o.section_or_article,
      locator: o.section_or_article,
      url: null,
      link_status: "SECONDARY_LINK_ONLY",
      verification_level: o.confidence,
    });
  }
  return cites;
}

function citationsForInstrument(kb: KnowledgeBase, i: LegalInstrument): Citation[] {
  return i.source_ids
    .map((sid) => kb.sourceById.get(sid))
    .filter((s): s is SourceDocument => !!s)
    .map((s) => citationFromSource(s, i.verification_level));
}

function primarySource(kb: KnowledgeBase, i: LegalInstrument): SourceDocument | undefined {
  const own = i.source_ids.map((s) => kb.sourceById.get(s)).filter((s): s is SourceDocument => !!s);
  return own.find((s) => s.instrument_id === i.instrument_id) ?? own[0];
}

// ---------------------------------------------------------------------------------------------
// 1. search_legal_sources
// ---------------------------------------------------------------------------------------------

export interface SearchArgs {
  query: string;
  jurisdiction_ids?: string[];
  topics?: string[];
  status_filter?: string[];
  as_of_date?: string;
  limit?: number;
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9.\-/ ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}
const STOPWORDS = new Set([
  "the", "of", "and", "for", "in", "on", "to", "a", "an", "what", "which", "laws", "law", "rules", "exist",
  "is", "are", "do", "does", "my", "our", "startup", "startups", "with", "by", "about", "how",
]);

const SYNONYMS: Record<string, string[]> = {
  ai: ["ai", "artificial", "intelligence", "synthetic", "generative", "chatbot", "admt", "automated"],
  privacy: ["privacy", "personal", "data", "gdpr", "dpdp", "pipl", "lgpd", "pipa", "appi", "pdpa"],
  labeling: ["labeling", "labelling", "marking", "label", "transparency"],
  cyber: ["cyber", "cybersecurity", "incident", "ransomware", "vulnerability", "cert-in"],
  tax: ["tax", "gst", "vat", "income-tax", "oidar"],
  hiring: ["employment", "labour", "labor", "dismissal", "workplace", "hiring"],
  fundraising: ["fundraising", "safe", "asa", "investment", "crowdfunding", "fdi", "83(b)"],
  payments: ["payment", "payments", "stablecoin", "crypto", "mica", "aggregators", "wallet"],
};

export function searchLegalSources(kb: KnowledgeBase, args: SearchArgs, now = new Date()) {
  const today = todayIso(now);
  if (args.as_of_date !== undefined) {
    if (!isIsoDate(args.as_of_date)) throw new ToolError("INVALID_DATE", "as_of_date must be an ISO date (YYYY-MM-DD).");
    if (args.as_of_date > today) throw new ToolError("FUTURE_DATE", `as_of_date ${args.as_of_date} is in the future.`);
  }
  const resolved = (args.jurisdiction_ids ?? []).map((j) => resolveJurisdiction(kb, j));
  const scope = new Set(resolved.flatMap((r) => withAncestors(kb, r.jurisdiction_id)));
  // Also include children of requested jurisdictions (US -> US-CO, US-DE).
  for (const j of kb.jurisdictions) if (j.parent_jurisdiction_id && scope.has(j.parent_jurisdiction_id) && resolved.some((r) => r.jurisdiction_id === j.parent_jurisdiction_id)) scope.add(j.jurisdiction_id);
  const statuses = new Set(args.status_filter?.length ? args.status_filter : DEFAULT_STATUS_FILTER);
  const topics = new Set(args.topics ?? []);
  const limit = args.limit ?? 10;

  let terms = tokenize(args.query);
  const expanded = new Set(terms);
  for (const t of terms) for (const [, syn] of Object.entries(SYNONYMS)) if (syn.includes(t)) syn.forEach((s) => expanded.add(s));
  terms = [...expanded];

  const scored: { inst: LegalInstrument; score: number }[] = [];
  for (const inst of kb.instruments) {
    if (scope.size && !scope.has(inst.jurisdiction_id)) continue;
    if (!statuses.has(inst.status)) continue;
    if (topics.size && !inst.topic_tags.some((t) => topics.has(t))) continue;
    const title = `${inst.official_title} ${inst.short_title}`.toLowerCase();
    const tags = inst.topic_tags.join(" ").toLowerCase();
    const notes = (inst.notes ?? "").toLowerCase();
    const obligText = kb.obligations
      .filter((o) => o.instrument_id === inst.instrument_id)
      .map((o) => `${o.title} ${o.plain_language_summary}`)
      .join(" ")
      .toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (title.includes(t)) score += 3;
      if (tags.includes(t)) score += 2;
      if (notes.includes(t)) score += 1;
      if (obligText.includes(t)) score += 1;
    }
    if (score === 0 && !(topics.size || scope.size)) continue;
    if (score === 0 && terms.length) continue;
    scored.push({ inst, score });
  }
  scored.sort((a, b) => b.score - a.score || a.inst.instrument_id.localeCompare(b.inst.instrument_id));

  const results = scored.slice(0, limit).map(({ inst }) => {
    const src = primarySource(kb, inst);
    let status_as_of: string | undefined;
    if (args.as_of_date) {
      const start = inst.commencement_date ?? inst.phase_in_dates?.[0]?.date;
      status_as_of = start && start > args.as_of_date ? "not_yet_in_force_on_as_of_date" : inst.status;
    }
    return {
      instrument_id: inst.instrument_id,
      official_title: inst.official_title,
      short_title: inst.short_title,
      jurisdiction_id: inst.jurisdiction_id,
      status: inst.status,
      ...(status_as_of ? { status_as_of_date: status_as_of } : {}),
      commencement_date: inst.commencement_date ?? null,
      next_or_key_dates: (inst.phase_in_dates ?? []).map((p) => `${p.date}: ${p.scope}`),
      snippet: inst.notes ?? null,
      section_locator: src?.citation_locator ?? null,
      official_url: src?.url ?? null,
      source_id: src?.source_id ?? null,
      verification_level: inst.verification_level,
      last_verified_at: KNOWLEDGE_BASE_CUTOFF,
    };
  });

  const coverage_warnings = coverageWarnings(resolved);
  if (!results.length)
    coverage_warnings.push(
      "No matching instruments in the knowledge base. Absence of a result does not mean no law applies; check the official legislation portal or ask local counsel.",
    );
  return { ...envelope(), query: args.query, result_count: results.length, results, coverage_warnings };
}

// ---------------------------------------------------------------------------------------------
// 2. get_legal_instrument
// ---------------------------------------------------------------------------------------------

export interface GetInstrumentArgs {
  instrument_id: string;
  sections?: string[];
  include_amendment_history?: boolean;
  refresh_if_stale_days?: number;
}

export function freshness(refreshDays: number, now = new Date()) {
  const ageDays = Math.floor((now.getTime() - new Date(KNOWLEDGE_BASE_CUTOFF + "T00:00:00Z").getTime()) / 86_400_000);
  return {
    last_verified_at: KNOWLEDGE_BASE_CUTOFF,
    age_days: Math.max(0, ageDays),
    freshness_status: ageDays > refreshDays ? "stale" : "fresh",
    live_refresh: "not_available_in_v1",
    note:
      ageDays > refreshDays
        ? `Record is older than ${refreshDays} days. Live re-verification is not implemented in this version: re-check the official source before relying on it.`
        : "Record is within the freshness window. Still confirm against the official source before acting.",
  };
}

export function getLegalInstrument(kb: KnowledgeBase, args: GetInstrumentArgs, now = new Date()) {
  const id = args.instrument_id.trim().toUpperCase();
  const inst = kb.instrumentById.get(id);
  if (!inst) {
    const similar = kb.instruments
      .filter((i) => i.instrument_id.startsWith(id.split("-")[0] + "-"))
      .slice(0, 8)
      .map((i) => i.instrument_id);
    throw new ToolError("INSTRUMENT_NOT_FOUND", `No instrument with id ${args.instrument_id}. Use search_legal_sources to find ids.`, {
      similar_ids: similar,
    });
  }
  const obligations = kb.obligations.filter((o) => o.instrument_id === inst.instrument_id);
  let passages = obligations.map((o) => ({
    section_or_article: o.section_or_article,
    exact_text: null as string | null,
    summary: o.plain_language_summary,
    translation_status: (() => {
      const s = o.source_ids.map((x) => kb.sourceById.get(x)).find((x) => x?.translation_notice);
      return s?.translation_notice ?? "original_language_or_official_english";
    })(),
    source_id: o.source_ids[0] ?? null,
    obligation_id: o.obligation_id,
  }));
  let unindexed: string[] = [];
  if (args.sections?.length) {
    const wanted = args.sections.map((s) => s.toLowerCase());
    const matched = passages.filter((p) => wanted.some((w) => p.section_or_article.toLowerCase().includes(w)));
    unindexed = args.sections.filter((s) => !passages.some((p) => p.section_or_article.toLowerCase().includes(s.toLowerCase())));
    if (!matched.length)
      throw new ToolError(
        "SECTION_NOT_INDEXED",
        `None of the requested sections (${args.sections.join(", ")}) are indexed for ${inst.instrument_id}. Open the official text instead.`,
        { official_sources: citationsForInstrument(kb, inst) },
      );
    passages = matched;
  }
  const primary = primarySource(kb, inst);
  const result: Record<string, unknown> = {
    ...envelope(),
    instrument: inst,
    passages,
    passages_note:
      "Verbatim statutory text is not stored in this version. Passages are plain-language summaries tied to a section locator; read the official text for exact wording.",
    unindexed_sections: unindexed,
    official_sources: citationsForInstrument(kb, inst),
    link_status: primary?.link_status ?? "UNVERIFIED / NOT LOCATED",
    freshness: freshness(args.refresh_if_stale_days ?? 30, now),
  };
  if (args.include_amendment_history ?? true) {
    result.amendment_history = {
      amended_by: (inst.amended_by ?? []).map((a) => ({
        instrument_id: a,
        title: kb.instrumentById.get(a)?.official_title ?? null,
      })),
      repeals_or_replaces: inst.repeals_or_replaces ?? [],
      related_updates: kb.updates
        .filter((u) => u.instrument_id === inst.instrument_id)
        .map((u) => ({ update_id: u.update_id, change_type: u.change_type, effective_date: u.effective_date, summary: u.summary })),
    };
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// 3. get_startup_obligations (applicability engine)
// ---------------------------------------------------------------------------------------------

export interface BusinessProfile {
  incorporation_jurisdiction: string;
  target_jurisdictions: string[];
  customer_type: string;
  stage: string;
  revenue_band_usd: string;
  headcount_band: string;
  features: string[];
  employee_jurisdictions?: string[];
}

type Applicability = "likely_applies" | "possible" | "insufficient_facts";

interface Evaluation {
  status: Applicability;
  rationale: string[];
  questions: string[];
}

export function evaluateObligation(kb: KnowledgeBase, o: LegalObligation, p: BusinessProfile): Evaluation | null {
  const w = o.applies_when;
  const rationale: string[] = [];
  const questions: string[] = [];
  let status: Applicability = "likely_applies";
  const downgrade = (s: Applicability) => {
    const order: Applicability[] = ["likely_applies", "possible", "insufficient_facts"];
    if (order.indexOf(s) > order.indexOf(status)) status = s;
  };
  const inc = p.incorporation_jurisdiction.toUpperCase();
  const incScope = withAncestors(kb, inc);
  const targetScope = new Set(p.target_jurisdictions.flatMap((t) => withAncestors(kb, t.toUpperCase())));
  const jName = kb.jurisdictionById.get(o.jurisdiction_id)?.name ?? o.jurisdiction_id;

  // Territorial nexus
  if (w.nexus === "market") {
    if (targetScope.has(o.jurisdiction_id) || incScope.includes(o.jurisdiction_id)) {
      rationale.push(`You target or are established in ${jName}.`);
    } else {
      const parent = parentOf(kb, o.jurisdiction_id);
      if (parent && (targetScope.has(parent) || incScope.includes(parent))) {
        downgrade("possible");
        rationale.push(`You target ${kb.jurisdictionById.get(parent)?.name ?? parent}; this rule is specific to ${jName}.`);
        questions.push(`Do you have users, customers or operations in ${jName}?`);
      } else return null;
    }
  } else if (w.nexus === "incorporation") {
    if (incScope.includes(o.jurisdiction_id)) rationale.push(`Your entity is incorporated in ${jName}.`);
    else {
      const parent = parentOf(kb, o.jurisdiction_id);
      if (parent && incScope.includes(parent)) {
        downgrade("possible");
        rationale.push(`Your entity is incorporated in ${parent}; confirm whether it is formed in ${jName}.`);
      } else return null;
    }
  } else if (w.nexus === "employees") {
    const emp = (p.employee_jurisdictions?.length ? p.employee_jurisdictions : [inc]).flatMap((e) => withAncestors(kb, e.toUpperCase()));
    if (emp.includes(o.jurisdiction_id)) {
      rationale.push(`You have or plan workers in ${jName}.`);
      if (!p.employee_jurisdictions?.length) {
        downgrade("possible");
        questions.push("Where are your employees and contractors physically based?");
      }
    } else return null;
  } else {
    rationale.push("Applies to startups generally, wherever they operate.");
  }

  if (w.incorporated_outside && incScope.includes(o.jurisdiction_id)) return null;
  if (w.incorporated_outside) rationale.push(`Your entity is incorporated outside ${jName}.`);

  // Feature triggers
  if (w.features_any?.length) {
    const hit = w.features_any.filter((f) => p.features.includes(f));
    if (!hit.length) return null;
    rationale.push(`Triggered by product feature(s): ${hit.join(", ")}.`);
  }

  // Customer type
  if (w.customer_types?.length) {
    if (!p.customer_type || p.customer_type === "unknown") {
      downgrade("insufficient_facts");
      questions.push("Do you sell to consumers (B2C), businesses (B2B), or both?");
    } else if (!w.customer_types.includes(p.customer_type)) return null;
    else rationale.push(`Your customer type (${p.customer_type}) is in scope.`);
  }

  // Revenue threshold
  if (w.min_revenue_usd !== undefined) {
    const band = REVENUE_BANDS[p.revenue_band_usd];
    if (!band) {
      downgrade("insufficient_facts");
      questions.push("What is your annual revenue (turnover)?");
    } else {
      const [lo, hi] = band;
      if (hi !== null && hi <= w.min_revenue_usd) return null;
      if (lo >= w.min_revenue_usd) rationale.push("Your revenue band is above the approximate threshold.");
      else {
        downgrade("possible");
        rationale.push("Your revenue band straddles the threshold (thresholds are approximate USD conversions).");
      }
    }
  }

  if (o.confidence === "PENDING / NOT YET IN FORCE" || o.confidence === "DRAFT / PROPOSED") {
    downgrade("possible");
    rationale.push(`The underlying rule is marked ${o.confidence}.`);
  }
  questions.push(...o.follow_up_questions);
  return { status, rationale, questions };
}

const RISK_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function boundaryTags(status: Applicability, counsel: boolean): string[] {
  const tags =
    status === "likely_applies"
      ? ["Jurisdiction-specific rule"]
      : status === "possible"
        ? ["Potential issue"]
        : ["Not enough information to determine"];
  if (counsel) tags.push("Requires local counsel");
  return tags;
}

function validateProfile(kb: KnowledgeBase, p: BusinessProfile): ResolvedJurisdiction[] {
  if (!p.target_jurisdictions?.length)
    throw new ToolError("MALFORMED_PROFILE", "business_profile.target_jurisdictions must list at least one jurisdiction.");
  const all = [p.incorporation_jurisdiction, ...p.target_jurisdictions, ...(p.employee_jurisdictions ?? [])];
  const seen = new Set<string>();
  const out: ResolvedJurisdiction[] = [];
  for (const j of all) {
    const r = resolveJurisdiction(kb, j);
    if (!seen.has(r.jurisdiction_id)) {
      seen.add(r.jurisdiction_id);
      out.push(r);
    }
  }
  return out;
}

function profileQuestions(p: BusinessProfile): string[] {
  const q: string[] = [];
  if (!p.customer_type || p.customer_type === "unknown") q.push("Do you sell to consumers (B2C), businesses (B2B), or both?");
  if (!REVENUE_BANDS[p.revenue_band_usd]) q.push("What is your approximate annual revenue?");
  if ((p.features.includes("user_accounts") || p.features.includes("collects_personal_data")) && !p.features.includes("children_or_minors"))
    q.push("Can individuals under age 18 (India) or under 13-16 (US, EU) register accounts or use the product?");
  if (p.features.some((f) => f.startsWith("ai_") || f === "generative_ai_content"))
    q.push("Does the AI generate synthetic audio/image/video outputs, or make or support credit, employment, insurance or health decisions?");
  if (!p.features.includes("has_employees") && !p.features.includes("uses_contractors"))
    q.push("Do you have employees or contractors, and where are they based?");
  return q;
}

export function getStartupObligations(kb: KnowledgeBase, args: { business_profile: BusinessProfile; topics?: string[] }) {
  const p = args.business_profile;
  const resolved = validateProfile(kb, p);
  const topics = new Set(args.topics ?? []);
  const obligations: Record<string, unknown>[] = [];
  const notRequired: Record<string, unknown>[] = [];
  const questions = new Set<string>(profileQuestions(p));

  for (const o of kb.obligations) {
    if (topics.size && !o.topics.some((t) => topics.has(t))) continue;
    const ev = evaluateObligation(kb, o, p);
    if (!ev) continue;
    if (o.repealed_notice) {
      notRequired.push({
        obligation_id: o.obligation_id,
        jurisdiction_id: o.jurisdiction_id,
        title: o.title,
        summary: o.plain_language_summary,
        citations: citationsForObligation(kb, o),
      });
      continue;
    }
    ev.questions.forEach((q) => questions.add(q));
    obligations.push({
      obligation_id: o.obligation_id,
      jurisdiction_id: o.jurisdiction_id,
      title: o.title,
      obligation_type: o.obligation_type,
      obligation_badge: OBLIGATION_TYPE_BADGE[o.obligation_type],
      applicability_status: ev.status,
      trigger_rationale: ev.rationale.join(" "),
      plain_summary: o.plain_language_summary,
      deadline_or_timing: o.deadline_or_timing,
      required_action: o.required_action,
      risk_tier: o.risk_tier,
      verification_level: o.confidence,
      boundary_tags: boundaryTags(ev.status, o.counsel_escalation_required),
      counsel_escalation_required: o.counsel_escalation_required,
      citations: citationsForObligation(kb, o),
    });
  }
  obligations.sort(
    (a, b) =>
      (RISK_ORDER[a.risk_tier as string] ?? 9) - (RISK_ORDER[b.risk_tier as string] ?? 9) ||
      String(a.obligation_id).localeCompare(String(b.obligation_id)),
  );

  const coverage_warnings = coverageWarnings(resolved);
  coverage_warnings.push(
    "The knowledge base holds a curated subset of obligations. An obligation missing from this list may still apply.",
  );
  const draftNotes = kb.instruments
    .filter((i) => (i.status === "draft" || i.status === "pending") && resolved.some((r) => withAncestors(kb, r.jurisdiction_id).includes(i.jurisdiction_id)))
    .map((i) => `${i.short_title} (${i.instrument_id}) is ${i.verification_level}; it is not treated as current law.`);

  return {
    ...envelope(),
    profile_echo: p,
    obligation_count: obligations.length,
    obligations,
    repealed_or_not_required: notRequired,
    missing_facts_questions: [...questions],
    pending_or_draft_not_applied: draftNotes,
    coverage_warnings,
  };
}

// ---------------------------------------------------------------------------------------------
// 4. compare_jurisdictions
// ---------------------------------------------------------------------------------------------

export function compareJurisdictions(kb: KnowledgeBase, args: { topic: string; jurisdiction_ids: string[]; business_context?: string }) {
  const ids = [...new Set(args.jurisdiction_ids.map((j) => j.trim().toUpperCase()))];
  if (ids.length < 2 || ids.length > 5)
    throw new ToolError("INVALID_JURISDICTION_COUNT", "Provide between 2 and 5 distinct jurisdictions to compare.");
  const resolved = ids.map((j) => resolveJurisdiction(kb, j));
  const matrix = resolved.map((r) => {
    const scope = withAncestors(kb, r.jurisdiction_id);
    const children = kb.jurisdictions.filter((j) => j.parent_jurisdiction_id === r.jurisdiction_id).map((j) => j.jurisdiction_id);
    const inScope = (jid: string) => scope.includes(jid) || children.includes(jid);
    const insts = kb.instruments.filter((i) => inScope(i.jurisdiction_id) && i.topic_tags.includes(args.topic));
    const obls = kb.obligations.filter((o) => inScope(o.jurisdiction_id) && o.topics.includes(args.topic) && !o.repealed_notice);
    const levels = [...insts.map((i) => i.verification_level), ...obls.map((o) => o.confidence)];
    const keyDates = insts.flatMap((i) => [
      ...(i.commencement_date ? [`${i.commencement_date}: ${i.short_title} commencement`] : []),
      ...(i.phase_in_dates ?? []).map((p) => `${p.date}: ${i.short_title}: ${p.scope}`),
    ]);
    const viaParent = scope.length > 1 && insts.some((i) => i.jurisdiction_id !== r.jurisdiction_id && scope.includes(i.jurisdiction_id));
    return {
      jurisdiction_id: r.jurisdiction_id,
      name: r.name,
      coverage_tier: r.coverage_tier,
      instruments: insts.map((i) => ({
        instrument_id: i.instrument_id,
        short_title: i.short_title,
        jurisdiction_id: i.jurisdiction_id,
        status: i.status,
        verification_level: i.verification_level,
      })),
      core_rule: obls.length
        ? obls.map((o) => `${o.title}: ${o.plain_language_summary}`)
        : insts.map((i) => `${i.short_title}${i.notes ? ": " + i.notes : ""}`),
      thresholds: obls.filter((o) => o.applies_when.min_revenue_usd !== undefined).map((o) => `${o.obligation_id}: see summary (approx. USD ${o.applies_when.min_revenue_usd})`),
      key_dates: [...new Set(keyDates)].sort(),
      includes_parent_level_law: viaParent,
      confidence: insts.length || obls.length ? weakest(levels) : "UNVERIFIED / NOT LOCATED",
      citations: [...insts.flatMap((i) => citationsForInstrument(kb, i))].filter(
        (c, idx, arr) => arr.findIndex((x) => x.source_id === c.source_id) === idx,
      ),
      local_counsel_trigger:
        r.coverage_tier !== "tier_1_deep_dive" || obls.some((o) => o.counsel_escalation_required) || !insts.length,
      gap_note: !insts.length && !obls.length ? "No records for this topic in this jurisdiction. This is a knowledge-base gap, not evidence that no law exists." : null,
    };
  });
  return {
    ...envelope(),
    topic: args.topic,
    business_context: args.business_context ?? null,
    comparable_dimensions: ["instruments in force or pending", "core rule", "thresholds", "key dates", "confidence", "local counsel trigger"],
    non_equivalence_warnings: [...NON_EQUIVALENCE_WARNINGS.default, ...(NON_EQUIVALENCE_WARNINGS[args.topic] ?? [])],
    matrix,
    coverage_warnings: coverageWarnings(resolved),
    checked_at: KNOWLEDGE_BASE_CUTOFF,
  };
}

// ---------------------------------------------------------------------------------------------
// 5. build_founder_checklist
// ---------------------------------------------------------------------------------------------

interface GateItem {
  task_id: string;
  obligation_type: string;
  risk_tier: string;
  action: string;
  evidence_artifact: string;
  counsel_review: boolean;
}

let gateCache: Record<string, GateItem[]> | null = null;
function gateItems(): Record<string, GateItem[]> {
  if (!gateCache) gateCache = JSON.parse(readFileSync(path.join(defaultDataDir(), "checklist_gates.json"), "utf8"));
  return gateCache!;
}

export function buildFounderChecklist(kb: KnowledgeBase, args: { business_profile: BusinessProfile; gate: string }) {
  const base = gateItems()[args.gate];
  if (!base) throw new ToolError("INVALID_GATE", `Unknown gate "${args.gate}". Valid gates: ${Object.keys(gateItems()).join(", ")}.`);
  const p = args.business_profile;
  const resolved = validateProfile(kb, p);

  const items: Record<string, unknown>[] = base.map((b) => ({
    ...b,
    obligation_badge: OBLIGATION_TYPE_BADGE[b.obligation_type],
    source: "seven_gate_master_checklist",
    applicability_status: "general",
    citations: [] as Citation[],
  }));
  for (const o of kb.obligations) {
    if (!o.gates.includes(args.gate) || o.repealed_notice) continue;
    const ev = evaluateObligation(kb, o, p);
    if (!ev) continue;
    items.push({
      task_id: o.obligation_id,
      obligation_type: o.obligation_type,
      obligation_badge: OBLIGATION_TYPE_BADGE[o.obligation_type],
      risk_tier: o.risk_tier,
      action: `${o.title}: ${o.required_action}`,
      evidence_artifact: o.evidence_required.join("; ") || null,
      counsel_review: o.counsel_escalation_required,
      source: "profile_matched_obligation",
      applicability_status: ev.status,
      timing: o.deadline_or_timing,
      verification_level: o.confidence,
      citations: citationsForObligation(kb, o),
    });
  }
  items.sort((a, b) => (RISK_ORDER[a.risk_tier as string] ?? 9) - (RISK_ORDER[b.risk_tier as string] ?? 9));

  const notes = [
    "Items tagged [INDUSTRY STANDARD] (for example PCI-DSS, SOC 2, ISO 27001) are voluntary unless required by contract or a sector rule; they are never presented as statutory.",
    "Items tagged [PLATFORM POLICY] are app-store, cloud or API terms, not law, though breaching them can suspend your account.",
    "This checklist does not certify compliance.",
    ...coverageWarnings(resolved),
  ];
  return {
    ...envelope(),
    gate: args.gate,
    item_count: items.length,
    items,
    excluded_out_of_scope_notes: notes,
  };
}

// ---------------------------------------------------------------------------------------------
// 6. check_legal_updates
// ---------------------------------------------------------------------------------------------

export function checkLegalUpdates(
  kb: KnowledgeBase,
  args: { since_date: string; jurisdiction_ids?: string[]; topics?: string[]; include_drafts?: boolean },
  now = new Date(),
) {
  if (!isIsoDate(args.since_date)) throw new ToolError("INVALID_DATE", "since_date must be an ISO date (YYYY-MM-DD).");
  const today = todayIso(now);
  if (args.since_date > today) throw new ToolError("FUTURE_DATE", `since_date ${args.since_date} is in the future.`);
  const resolved = (args.jurisdiction_ids ?? []).map((j) => resolveJurisdiction(kb, j));
  const scope = new Set(resolved.flatMap((r) => withAncestors(kb, r.jurisdiction_id)));
  for (const j of kb.jurisdictions) if (j.parent_jurisdiction_id && resolved.some((r) => r.jurisdiction_id === j.parent_jurisdiction_id)) scope.add(j.jurisdiction_id);
  const topics = new Set(args.topics ?? []);

  const updates = kb.updates
    .filter((u) => {
      if (u.is_draft && !args.include_drafts) return false;
      if (scope.size && !scope.has(u.jurisdiction_id)) return false;
      if (topics.size && !u.topics.some((t) => topics.has(t))) return false;
      const d = [u.effective_date, u.publication_date].filter((x): x is string => !!x).sort().reverse()[0];
      if (u.is_draft) return true;
      return !!d && d >= args.since_date;
    })
    .map((u) => {
      const src = u.source_id ? kb.sourceById.get(u.source_id) : undefined;
      return {
        update_id: u.update_id,
        jurisdiction_id: u.jurisdiction_id,
        instrument_id: u.instrument_id,
        change_type: u.change_type,
        publication_date: u.publication_date ?? null,
        effective_date: u.effective_date,
        timing: u.is_draft ? "draft_or_pending" : u.effective_date && u.effective_date > today ? "scheduled" : "in_effect",
        summary: u.summary,
        affected_obligation_ids: u.affected_obligation_ids,
        official_source_url: src?.url ?? null,
        verification_status: u.verification_status,
      };
    })
    .sort((a, b) => String(a.effective_date ?? "9999").localeCompare(String(b.effective_date ?? "9999")));

  return {
    ...envelope(),
    since_date: args.since_date,
    update_count: updates.length,
    updates,
    drafts_included: !!args.include_drafts,
    last_crawl_at: KNOWLEDGE_BASE_CUTOFF,
    crawl_note:
      "Updates come from the curated knowledge-base snapshot, not a live gazette crawl. Changes after the snapshot date are not reflected.",
    coverage_warnings: coverageWarnings(resolved),
  };
}

// ---------------------------------------------------------------------------------------------
// 7. get_official_document
// ---------------------------------------------------------------------------------------------

function sourceRecord(s: SourceDocument) {
  return {
    source_id: s.source_id,
    instrument_id: s.instrument_id,
    jurisdiction_id: s.jurisdiction_id,
    title: s.title,
    issuing_authority: s.issuing_authority,
    url: s.url,
    alternate_urls: s.alternate_urls ?? [],
    mime_type: s.format === "pdf" ? "application/pdf" : s.format === "xml" ? "application/xml" : "text/html",
    is_direct_file: s.direct_file,
    language: s.language,
    translation_notice: s.translation_notice ?? null,
    publication_or_version_date: s.version_date,
    link_status: s.link_status,
    download_status: s.link_status === "OPENED_AND_VERIFIED" ? "OPENED_AND_VERIFIED" : s.link_status,
    content_hash: null,
    retrieved_at: KNOWLEDGE_BASE_CUTOFF,
    citation_locator: s.citation_locator ?? null,
  };
}

export function getOfficialDocument(
  kb: KnowledgeBase,
  args: { source_id?: string; instrument_id?: string; preferred_format?: string },
) {
  if (!!args.source_id === !!args.instrument_id)
    throw new ToolError("INVALID_ARGUMENTS", "Provide exactly one of source_id or instrument_id.");
  let candidates: SourceDocument[];
  if (args.source_id) {
    const s = kb.sourceById.get(args.source_id.trim().toUpperCase());
    if (!s) throw new ToolError("SOURCE_NOT_FOUND", `No source with id ${args.source_id}.`);
    candidates = [s];
  } else {
    const inst = kb.instrumentById.get(args.instrument_id!.trim().toUpperCase());
    if (!inst) throw new ToolError("INSTRUMENT_NOT_FOUND", `No instrument with id ${args.instrument_id}.`);
    candidates = inst.source_ids.map((x) => kb.sourceById.get(x)).filter((x): x is SourceDocument => !!x);
    if (!candidates.length)
      throw new ToolError(
        "NO_OFFICIAL_SOURCE_LOCATED",
        `No verified official document is recorded for ${inst.instrument_id} (${inst.verification_level}). This server never guesses URLs; check the jurisdiction's official legislation portal.`,
        { portal: kb.jurisdictionById.get(inst.jurisdiction_id)?.official_legislation_portal_url ?? null },
      );
  }
  const notices: string[] = [];
  let chosen = candidates;
  if (args.preferred_format) {
    const fmt = candidates.filter((c) => c.format === args.preferred_format && (args.preferred_format !== "pdf" || c.direct_file));
    if (fmt.length) chosen = fmt;
    else if (args.preferred_format === "pdf") {
      notices.push("NO_DIRECT_PDF_LOCATED: no verified direct PDF is recorded; returning the verified official HTML page instead.");
    } else notices.push(`No ${args.preferred_format} version recorded; returning available formats.`);
  }
  for (const c of chosen) {
    if (c.link_status === "OFFICIAL_LINK_ACCESS_BLOCKED")
      notices.push(`${c.source_id}: official URL confirmed but automated retrieval was blocked; open it in a browser.`);
    if (c.translation_notice) notices.push(`${c.source_id}: ${c.translation_notice}`);
  }
  return { ...envelope(), documents: chosen.map(sourceRecord), notices };
}

// ---------------------------------------------------------------------------------------------
// 8. prepare_questions_for_counsel
// ---------------------------------------------------------------------------------------------

export function prepareQuestionsForCounsel(
  kb: KnowledgeBase,
  args: { jurisdiction_ids: string[]; startup_summary: string; flagged_issue_ids: string[]; missing_facts?: Record<string, unknown> },
) {
  if (!args.flagged_issue_ids?.length)
    throw new ToolError("NO_FLAGGED_ISSUES", "flagged_issue_ids must contain at least one obligation, instrument or update id.");
  const resolved = args.jurisdiction_ids.map((j) => resolveJurisdiction(kb, j));
  const unresolved: string[] = [];
  const groups = new Map<string, { specialty: string; jurisdiction_id: string; questions: string[] }>();
  const cites: Citation[] = [];
  const addQ = (specialty: string, jid: string, q: string) => {
    const key = `${specialty}|${jid}`;
    if (!groups.has(key)) groups.set(key, { specialty, jurisdiction_id: jid, questions: [] });
    const g = groups.get(key)!;
    if (!g.questions.includes(q)) g.questions.push(q);
  };

  for (const raw of args.flagged_issue_ids) {
    const id = raw.trim().toUpperCase();
    const o = kb.obligationById.get(id);
    const inst = kb.instrumentById.get(id);
    const upd = kb.updates.find((u) => u.update_id === id);
    if (o) {
      const spec = TOPIC_SPECIALTY[o.topics[0]] ?? "General corporate counsel";
      addQ(spec, o.jurisdiction_id, `Does "${o.title}" (${o.section_or_article}) apply to us on the facts below? If so, what exactly must we do and by when (knowledge base timing: ${o.deadline_or_timing})?`);
      if (o.confidence !== "VERIFIED")
        addQ(spec, o.jurisdiction_id, `Our research source rates this rule ${o.confidence}. Can you confirm the current primary-law position${o.penalty_or_consequence ? ", including the penalty" : ""}?`);
      o.follow_up_questions.forEach((q) => addQ(spec, o.jurisdiction_id, q));
      cites.push(...citationsForObligation(kb, o));
    } else if (inst) {
      const spec = TOPIC_SPECIALTY[inst.topic_tags[0]] ?? "General corporate counsel";
      addQ(spec, inst.jurisdiction_id, `How does ${inst.short_title} (${inst.instrument_id}, status: ${inst.status}) affect our business, and which provisions are relevant to us?`);
      cites.push(...citationsForInstrument(kb, inst));
    } else if (upd) {
      const spec = TOPIC_SPECIALTY[upd.topics[0]] ?? "General corporate counsel";
      addQ(spec, upd.jurisdiction_id, `What do we need to change because of this development: ${upd.summary}`);
      const s = upd.source_id ? kb.sourceById.get(upd.source_id) : undefined;
      if (s) cites.push(citationFromSource(s, upd.verification_status));
    } else unresolved.push(raw);
  }
  if (unresolved.length === args.flagged_issue_ids.length)
    throw new ToolError("ISSUES_NOT_FOUND", "None of the flagged_issue_ids matched an obligation, instrument or update in the knowledge base.", {
      unresolved,
    });

  const uniqueCites = cites.filter((c, i, arr) => arr.findIndex((x) => x.source_id === c.source_id && x.locator === c.locator) === i);
  const facts = [
    `Startup summary: ${args.startup_summary}`,
    `Jurisdictions in scope: ${resolved.map((r) => `${r.name} (${r.jurisdiction_id})`).join(", ")}`,
    ...Object.entries(args.missing_facts ?? {}).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`),
    "Entity structure, cap table and where founders and staff are based",
    "Product data flows, user ages and countries of users",
    "Revenue by country and customer type (B2C/B2B)",
  ];
  const jurisdiction_questions = [...groups.values()];
  const md = [
    `# Counsel briefing pack`,
    ``,
    `> ${DISCLAIMER}`,
    ``,
    `## Startup summary`,
    args.startup_summary,
    ``,
    `## Facts to provide counsel`,
    ...facts.map((f) => `- ${f}`),
    ``,
    `## Questions by specialty`,
    ...jurisdiction_questions.flatMap((g) => [`### ${g.specialty} (${g.jurisdiction_id})`, ...g.questions.map((q) => `- ${q}`), ``]),
    `## Official citations`,
    ...uniqueCites.map((c) => `- ${c.title}${c.locator ? `, ${c.locator}` : ""}${c.url ? ` <${c.url}>` : " (no official URL located)"} [${c.verification_level}]`),
  ].join("\n");

  return {
    ...envelope(),
    briefing_markdown: md,
    key_facts_to_provide_counsel: facts,
    jurisdiction_questions,
    attached_official_citations: uniqueCites,
    unresolved_issue_ids: unresolved,
    non_advice_notice:
      "This briefing organises questions for a qualified lawyer. It is not legal advice and has not been sent anywhere; sharing it is your decision.",
    coverage_warnings: coverageWarnings(resolved),
  };
}

export type { VerificationLevel };
