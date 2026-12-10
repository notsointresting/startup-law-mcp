import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  CUSTOMER_TYPES,
  DISCLAIMER,
  FEATURES,
  GATES,
  HEADCOUNT_BANDS,
  KNOWLEDGE_BASE_CUTOFF,
  REVENUE_BANDS,
  SERVER_NAME,
  SERVER_VERSION,
  STAGES,
  STATUS_VALUES,
  TOPICS,
} from "./constants.js";
import { loadKnowledgeBase, type KnowledgeBase } from "./data.js";
import {
  ToolError,
  buildFounderChecklist,
  checkLegalUpdates,
  compareJurisdictions,
  getLegalInstrument,
  getOfficialDocument,
  getStartupObligations,
  prepareQuestionsForCounsel,
  searchLegalSources,
} from "./logic.js";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const jurisdictionId = z
  .string()
  .min(2)
  .max(10)
  .describe("ISO 3166-1 alpha-2 code (IN, US, DE...), 'EU', 'UK', or a subnational id such as US-CO, CA-QC, AE-DIFC");
const topic = z.enum(TOPICS);

const businessProfile = z
  .object({
    incorporation_jurisdiction: jurisdictionId.describe("Where the company is (or will be) incorporated"),
    target_jurisdictions: z.array(jurisdictionId).min(1).max(20).describe("Markets where you have or target users/customers"),
    customer_type: z.enum(CUSTOMER_TYPES),
    stage: z.enum(STAGES),
    revenue_band_usd: z.enum(Object.keys(REVENUE_BANDS) as [string, ...string[]]).or(z.literal("unknown")),
    headcount_band: z.enum(HEADCOUNT_BANDS).or(z.literal("unknown")),
    features: z.array(z.enum(FEATURES)).max(30).describe("Product and business features that can trigger legal duties"),
    employee_jurisdictions: z.array(jurisdictionId).max(20).optional().describe("Where employees/contractors are based"),
  })
  .describe("Structured startup facts. Use 'unknown' rather than guessing.");

/** Loose output envelope: every response carries the disclaimer and boundary label. */
const envelopeShape = {
  boundary_label: z.string(),
  disclaimer: z.string(),
  checked_as_of: z.string(),
};
const looseOutput = (extra: Record<string, z.ZodTypeAny>) => z.looseObject({ ...envelopeShape, ...extra });

function ok(payload: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: `${DISCLAIMER}\n\n${JSON.stringify(payload, null, 2)}` }],
    structuredContent: payload,
  };
}

function fail(err: unknown): CallToolResult {
  if (err instanceof ToolError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ error_code: err.code, message: err.message, ...(err.details ?? {}), disclaimer: DISCLAIMER }, null, 2),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error_code: "INTERNAL_ERROR", message: String(err) }) }],
  };
}

function run(fn: () => Record<string, unknown>): CallToolResult {
  try {
    return ok(fn());
  } catch (e) {
    return fail(e);
  }
}

export function createServer(kb: KnowledgeBase = loadKnowledgeBase()): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "startup-law-mcp is a read-only legal research assistant for founders. It returns general legal information with " +
        "official citations, verification tags (VERIFIED, PARTIALLY VERIFIED, SECONDARY SOURCE ONLY, PENDING, DRAFT) and " +
        "obligation-type badges ([STATUTORY], [CONTRACTUAL], [PLATFORM POLICY], [INDUSTRY STANDARD], [RECOMMENDED PRACTICE]). " +
        "Always show the user the disclaimer, the verification level and the citations. Never present results as legal advice " +
        "or as a guarantee of compliance, never invent URLs, penalties or thresholds, and treat 'insufficient_facts' as a reason " +
        "to ask the user the missing questions. Typical flow: get_startup_obligations -> build_founder_checklist -> " +
        "get_official_document -> prepare_questions_for_counsel. Knowledge base cut-off: " +
        KNOWLEDGE_BASE_CUTOFF +
        ".",
    },
  );

  server.registerTool(
    "search_legal_sources",
    {
      title: "Search legal sources",
      description:
        "Search verified laws, rules, guidance and authorities by topic, jurisdiction and status. Use for exploratory discovery " +
        "(e.g. 'What AI labeling laws exist in EU, China and Korea?'). Does NOT decide whether a law applies to a specific startup.",
      inputSchema: {
        query: z.string().min(3).max(300),
        jurisdiction_ids: z.array(jurisdictionId).max(10).optional(),
        topics: z.array(topic).max(10).optional(),
        status_filter: z.array(z.enum(STATUS_VALUES)).optional().describe("Defaults to active and pending (excludes repealed and draft)"),
        as_of_date: z.string().optional().describe("ISO date; flags instruments not yet in force on that date"),
        limit: z.number().int().min(1).max(25).optional(),
      },
      outputSchema: looseOutput({ results: z.array(z.record(z.string(), z.unknown())), coverage_warnings: z.array(z.string()) }),
      annotations: { title: "Search legal sources", ...READ_ONLY },
    },
    async (args) => run(() => searchLegalSources(kb, args)),
  );

  server.registerTool(
    "get_legal_instrument",
    {
      title: "Get legal instrument",
      description:
        "Retrieve metadata, lifecycle dates (publication, commencement, phase-ins, amendments) and section-level summaries for a " +
        "known instrument_id (from search_legal_sources). Not free-text search.",
      inputSchema: {
        instrument_id: z.string().regex(/^[A-Za-z]{2,3}-[A-Za-z0-9-]+$/),
        sections: z.array(z.string().min(1)).max(20).optional(),
        include_amendment_history: z.boolean().optional(),
        refresh_if_stale_days: z.number().int().min(1).max(365).optional(),
      },
      outputSchema: looseOutput({ instrument: z.record(z.string(), z.unknown()), passages: z.array(z.record(z.string(), z.unknown())) }),
      annotations: { title: "Get legal instrument", ...READ_ONLY },
    },
    async (args) => run(() => getLegalInstrument(kb, args)),
  );

  server.registerTool(
    "get_startup_obligations",
    {
      title: "Get startup obligations",
      description:
        "Match structured startup facts against applicability rules and return obligations that likely apply, possibly apply, " +
        "or need more facts, each with obligation type, timing, citations and counsel flags, plus the missing-fact questions to " +
        "ask. Never a definitive legal opinion.",
      inputSchema: {
        business_profile: businessProfile,
        topics: z.array(topic).max(18).optional(),
      },
      outputSchema: looseOutput({ obligations: z.array(z.record(z.string(), z.unknown())), missing_facts_questions: z.array(z.string()) }),
      annotations: { title: "Get startup obligations", ...READ_ONLY },
    },
    async (args) => run(() => getStartupObligations(kb, args)),
  );

  server.registerTool(
    "compare_jurisdictions",
    {
      title: "Compare jurisdictions",
      description:
        "Compare ONE topic across 2 to 5 jurisdictions with explicit comparable dimensions and non-equivalence caveats. " +
        "Never ranks a 'best country'.",
      inputSchema: {
        topic,
        jurisdiction_ids: z.array(jurisdictionId).min(2).max(5),
        business_context: z.string().max(1000).optional(),
      },
      outputSchema: looseOutput({ matrix: z.array(z.record(z.string(), z.unknown())), non_equivalence_warnings: z.array(z.string()) }),
      annotations: { title: "Compare jurisdictions", ...READ_ONLY },
    },
    async (args) => run(() => compareJurisdictions(kb, args)),
  );

  server.registerTool(
    "build_founder_checklist",
    {
      title: "Build founder checklist",
      description:
        "Build a stage-gated checklist (pre_incorporation, pre_data, pre_launch, pre_payment, pre_hiring, pre_fundraise, " +
        "pre_expansion) that keeps [STATUTORY], [CONTRACTUAL], [PLATFORM POLICY], [INDUSTRY STANDARD] and [RECOMMENDED PRACTICE] " +
        "items separate. Never certifies compliance.",
      inputSchema: { business_profile: businessProfile, gate: z.enum(GATES) },
      outputSchema: looseOutput({ gate: z.string(), items: z.array(z.record(z.string(), z.unknown())) }),
      annotations: { title: "Build founder checklist", ...READ_ONLY },
    },
    async (args) => run(() => buildFounderChecklist(kb, args)),
  );

  server.registerTool(
    "check_legal_updates",
    {
      title: "Check legal updates",
      description:
        "Return recorded enactments, commencements, amendments and repeals since an ISO date, optionally filtered by " +
        "jurisdiction and topic. Drafts and pending bills are excluded unless include_drafts is true.",
      inputSchema: {
        since_date: z.string().describe("ISO date YYYY-MM-DD"),
        jurisdiction_ids: z.array(jurisdictionId).max(10).optional(),
        topics: z.array(topic).max(18).optional(),
        include_drafts: z.boolean().optional(),
      },
      outputSchema: looseOutput({ updates: z.array(z.record(z.string(), z.unknown())), last_crawl_at: z.string() }),
      annotations: { title: "Check legal updates", ...READ_ONLY },
    },
    async (args) => run(() => checkLegalUpdates(kb, args)),
  );

  server.registerTool(
    "get_official_document",
    {
      title: "Get official document",
      description:
        "Return the verified official PDF/HTML link for a source_id or instrument_id, with format, language, translation " +
        "notice and link status. Never fabricates document paths; falls back to the verified HTML page when no direct PDF exists.",
      inputSchema: {
        source_id: z.string().regex(/^SRC-[A-Za-z]{2,3}-\d{2}$/).optional(),
        instrument_id: z.string().regex(/^[A-Za-z]{2,3}-[A-Za-z0-9-]+$/).optional(),
        preferred_format: z.enum(["pdf", "html", "xml", "doc"]).optional(),
      },
      outputSchema: looseOutput({ documents: z.array(z.record(z.string(), z.unknown())), notices: z.array(z.string()) }),
      annotations: { title: "Get official document", ...READ_ONLY },
    },
    async (args) => run(() => getOfficialDocument(kb, args)),
  );

  server.registerTool(
    "prepare_questions_for_counsel",
    {
      title: "Prepare questions for counsel",
      description:
        "Package flagged obligations, instruments or updates into a structured lawyer-intake brief (markdown plus structured " +
        "questions grouped by specialty and official citations). Does not send anything anywhere.",
      inputSchema: {
        jurisdiction_ids: z.array(jurisdictionId).min(1).max(10),
        startup_summary: z.string().min(10).max(2000),
        flagged_issue_ids: z.array(z.string().min(3)).max(30),
        missing_facts: z.record(z.string(), z.unknown()).optional(),
      },
      outputSchema: looseOutput({ briefing_markdown: z.string(), jurisdiction_questions: z.array(z.record(z.string(), z.unknown())) }),
      annotations: { title: "Prepare questions for counsel", ...READ_ONLY },
    },
    async (args) => run(() => prepareQuestionsForCounsel(kb, args)),
  );

  // Application-controlled resources
  server.registerResource(
    "disclaimer",
    "startup-law://disclaimer",
    { title: "Legal-information disclaimer", mimeType: "text/plain" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/plain", text: DISCLAIMER }] }),
  );
  server.registerResource(
    "coverage",
    "startup-law://coverage",
    { title: "Jurisdiction coverage tiers", mimeType: "application/json" },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              knowledge_base_cutoff: KNOWLEDGE_BASE_CUTOFF,
              counts: {
                jurisdictions: kb.jurisdictions.length,
                sources: kb.sources.length,
                instruments: kb.instruments.length,
                obligations: kb.obligations.length,
                updates: kb.updates.length,
              },
              jurisdictions: kb.jurisdictions.map((j) => ({
                jurisdiction_id: j.jurisdiction_id,
                name: j.name,
                coverage_tier: j.coverage_tier,
                coverage_confidence: j.coverage_confidence,
              })),
              tier_3_note:
                "Any other sovereign state is in the Tier-3 register only: NOT LOCATED — REQUIRES STAGE-1 PRIMARY VERIFICATION.",
            },
            null,
            2,
          ),
        },
      ],
    }),
  );
  server.registerResource(
    "source-register",
    "startup-law://sources",
    { title: "Official legal source register", mimeType: "application/json" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(kb.sources, null, 2) }] }),
  );

  // User-controlled prompt
  server.registerPrompt(
    "startup_legal_checkup",
    {
      title: "Startup legal check-up",
      description: "Guided check-up: gather facts, list likely obligations, and prepare questions for a lawyer.",
      argsSchema: { startup_description: z.string().describe("What the startup does, where it is incorporated and where it sells") },
    },
    ({ startup_description }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Help me check my startup's legal position. ${startup_description}\n\n` +
              "1. Turn this into a business_profile (use 'unknown' for anything I did not say) and call get_startup_obligations.\n" +
              "2. Ask me the missing_facts_questions before drawing conclusions.\n" +
              "3. Group results by risk tier, show each obligation's badge, verification level and citation.\n" +
              "4. Offer prepare_questions_for_counsel for anything critical, high-risk or flagged 'Requires local counsel'.\n" +
              "Always repeat that this is general information, not legal advice.",
          },
        },
      ],
    }),
  );

  return server;
}
