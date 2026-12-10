import { describe, it, expect, beforeAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { loadKnowledgeBase, validateKnowledgeBase } from "../src/data.js";
import { DISCLAIMER } from "../src/constants.js";

let client: Client;

async function call(name: string, args: Record<string, unknown>) {
  const res = (await client.callTool({ name, arguments: args })) as any;
  return res;
}
const sc = (res: any) => res.structuredContent as any;

const baseProfile = {
  incorporation_jurisdiction: "IN",
  target_jurisdictions: ["IN", "EU"],
  customer_type: "B2C",
  stage: "public_launch",
  revenue_band_usd: "under_500k",
  headcount_band: "1_to_10",
  features: ["ai_chatbot", "paid_subscriptions", "user_accounts"],
};

beforeAll(async () => {
  const server = createServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
});

describe("knowledge base", () => {
  it("has no dangling references or duplicates", () => {
    expect(validateKnowledgeBase(loadKnowledgeBase())).toEqual([]);
  });
  it("seeds the full 85-row source register", () => {
    expect(loadKnowledgeBase().sources).toHaveLength(85);
  });
  it("never stores content hashes it did not compute", () => {
    for (const s of loadKnowledgeBase().sources) expect((s as any).content_hash ?? null).toBeNull();
  });
});

describe("tool surface", () => {
  it("exposes exactly 8 read-only tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "build_founder_checklist",
        "check_legal_updates",
        "compare_jurisdictions",
        "get_legal_instrument",
        "get_official_document",
        "get_startup_obligations",
        "prepare_questions_for_counsel",
        "search_legal_sources",
      ].sort(),
    );
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.outputSchema).toBeDefined();
    }
  });
  it("exposes disclaimer, coverage and source resources and a prompt", async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(
      expect.arrayContaining(["startup-law://disclaimer", "startup-law://coverage", "startup-law://sources"]),
    );
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain("startup_legal_checkup");
  });
});

describe("get_startup_obligations", () => {
  it("returns the blueprint example obligations with citations and disclaimer", async () => {
    const res = await call("get_startup_obligations", { business_profile: baseProfile, topics: ["ai", "privacy", "consumer_ecommerce"] });
    expect(res.isError).toBeFalsy();
    const out = sc(res);
    expect(out.disclaimer).toBe(DISCLAIMER);
    expect(out.boundary_label).toMatch(/not legal advice/);
    expect(res.content[0].text).toContain("General information, not legal advice");
    const ids = out.obligations.map((o: any) => o.obligation_id);
    expect(ids).toContain("EU-AIA-ART50-CHATBOT");
    expect(ids).toContain("IN-ECOMM-2026-DARK-PATTERNS");
    const art50 = out.obligations.find((o: any) => o.obligation_id === "EU-AIA-ART50-CHATBOT");
    expect(art50.applicability_status).toBe("likely_applies");
    expect(art50.citations[0].url).toMatch(/^https:\/\/eur-lex\.europa\.eu\//);
    expect(art50.obligation_badge).toBe("[STATUTORY]");
    expect(out.missing_facts_questions.join(" ")).toMatch(/under age 18/);
  });

  it("refuses to guess when customer type or revenue is unknown (missing-fact detection)", async () => {
    const res = await call("get_startup_obligations", {
      business_profile: { ...baseProfile, target_jurisdictions: ["AU", "EU"], customer_type: "unknown", revenue_band_usd: "unknown", features: ["paid_subscriptions", "takes_payments"] },
    });
    const out = sc(res);
    const crd = out.obligations.find((o: any) => o.obligation_id === "EU-CRD-WITHDRAWAL");
    expect(crd.applicability_status).toBe("insufficient_facts");
    expect(crd.boundary_tags).toContain("Not enough information to determine");
    const au = out.obligations.find((o: any) => o.obligation_id === "AU-CSA2024-S27-RANSOMWARE");
    expect(au.applicability_status).toBe("insufficient_facts");
  });

  it("drops threshold-based obligations below the threshold", async () => {
    const res = await call("get_startup_obligations", { business_profile: { ...baseProfile, target_jurisdictions: ["AU"], revenue_band_usd: "under_500k" } });
    expect(sc(res).obligations.map((o: any) => o.obligation_id)).not.toContain("AU-CSA2024-S27-RANSOMWARE");
  });

  it("maps EU member states to EU law and lists repealed requirements separately", async () => {
    const res = await call("get_startup_obligations", {
      business_profile: { ...baseProfile, incorporation_jurisdiction: "US", target_jurisdictions: ["DE"], features: ["collects_personal_data", "founder_equity_vesting"] },
    });
    const out = sc(res);
    const ids = out.obligations.map((o: any) => o.obligation_id);
    expect(ids).toContain("EU-GDPR-CORE");
    expect(ids).toContain("EU-GDPR-ART27-REP");
    expect(ids).toContain("US-83B-ELECTION");
    expect(ids).not.toContain("US-CTA-BOI-ENDED");
    expect(out.repealed_or_not_required.map((o: any) => o.obligation_id)).toContain("US-CTA-BOI-ENDED");
  });

  it("never presents draft law as in force", async () => {
    const res = await call("get_startup_obligations", { business_profile: { ...baseProfile, target_jurisdictions: ["BR"], features: ["ai_automated_decisions"] } });
    const out = sc(res);
    expect(JSON.stringify(out.obligations)).not.toContain("BR-PL-2338-2023");
    expect(out.pending_or_draft_not_applied.join(" ")).toMatch(/PL 2338|Brazil AI Bill/);
  });

  it("warns about Tier-3 coverage gaps", async () => {
    const res = await call("get_startup_obligations", { business_profile: { ...baseProfile, target_jurisdictions: ["NP"] } });
    expect(sc(res).coverage_warnings.join(" ")).toMatch(/NOT LOCATED/);
  });

  it("returns isError for an invalid jurisdiction", async () => {
    const res = await call("get_startup_obligations", { business_profile: { ...baseProfile, target_jurisdictions: ["XX"] } });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("INVALID_JURISDICTION");
  });
});

describe("search_legal_sources", () => {
  it("finds AI labeling laws across EU, China and Korea", async () => {
    const res = await call("search_legal_sources", { query: "AI labeling synthetic content", jurisdiction_ids: ["EU", "CN", "KR"] });
    const ids = sc(res).results.map((r: any) => r.instrument_id);
    expect(ids).toEqual(expect.arrayContaining(["EU-REG-2024-1689", "CN-AI-LABELING-2025", "KR-AI-BASIC-ACT"]));
  });
  it("retrieves India's Income-tax Act 2025, not the repealed 1961 Act", async () => {
    const res = await call("search_legal_sources", { query: "income tax act", jurisdiction_ids: ["IN"] });
    expect(sc(res).results[0].instrument_id).toBe("IN-ACT-2025-30");
  });
  it("excludes drafts by default", async () => {
    const res = await call("search_legal_sources", { query: "AI bill", jurisdiction_ids: ["BR"] });
    expect(sc(res).results.map((r: any) => r.instrument_id)).not.toContain("BR-PL-2338-2023");
  });
  it("rejects a future as_of_date", async () => {
    const res = await call("search_legal_sources", { query: "privacy", as_of_date: "2999-01-01" });
    expect(res.isError).toBe(true);
  });
});

describe("get_legal_instrument", () => {
  it("separates commencement phases for India DPDP", async () => {
    const out = sc(await call("get_legal_instrument", { instrument_id: "IN-ACT-2023-22" }));
    const dates = out.instrument.phase_in_dates.map((p: any) => p.date);
    expect(dates).toEqual(["2025-11-13", "2026-11-13", "2027-05-13"]);
    expect(out.freshness.last_verified_at).toBe("2026-12-09");
  });
  it("shows the AI Act amendment history", async () => {
    const out = sc(await call("get_legal_instrument", { instrument_id: "EU-REG-2024-1689" }));
    expect(out.amendment_history.amended_by[0].instrument_id).toBe("EU-REG-2026-1744");
  });
  it("returns INSTRUMENT_NOT_FOUND", async () => {
    const res = await call("get_legal_instrument", { instrument_id: "EU-NOPE-1" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("INSTRUMENT_NOT_FOUND");
  });
});

describe("compare_jurisdictions", () => {
  it("compares privacy across 3 jurisdictions with non-equivalence warnings", async () => {
    const out = sc(await call("compare_jurisdictions", { topic: "privacy", jurisdiction_ids: ["IN", "EU", "BR"] }));
    expect(out.matrix).toHaveLength(3);
    expect(out.non_equivalence_warnings.join(" ")).toMatch(/not rank|best country/);
    expect(out.matrix.find((m: any) => m.jurisdiction_id === "IN").instruments.length).toBeGreaterThan(0);
  });
  it("rejects fewer than 2 jurisdictions", async () => {
    const res = await call("compare_jurisdictions", { topic: "privacy", jurisdiction_ids: ["IN"] });
    expect(res.isError).toBe(true);
  });
});

describe("build_founder_checklist", () => {
  it("keeps industry standards separate from statutory duties", async () => {
    const out = sc(await call("build_founder_checklist", { business_profile: { ...baseProfile, features: ["takes_payments"] }, gate: "pre_payment" }));
    const pci = out.items.filter((i: any) => /PCI/.test(i.action));
    expect(pci.length).toBeGreaterThan(0);
    for (const i of pci) expect(i.obligation_type).toBe("industry_standard");
    expect(out.excluded_out_of_scope_notes.join(" ")).toMatch(/does not certify compliance/);
  });
});

describe("check_legal_updates", () => {
  it("returns EU and India updates since 2025-11-01, excluding drafts", async () => {
    const out = sc(await call("check_legal_updates", { since_date: "2025-11-01", jurisdiction_ids: ["EU", "IN", "US"] }));
    const ids = out.updates.map((u: any) => u.update_id);
    expect(ids).toContain("UPD-EU-AI-OMNIBUS-2026");
    expect(ids).toContain("UPD-IN-DPDP-COMMENCEMENT-2025");
    expect(ids).not.toContain("UPD-US-CIRCIA-PENDING");
  });
  it("includes drafts only on request", async () => {
    const out = sc(await call("check_legal_updates", { since_date: "2025-01-01", jurisdiction_ids: ["BR"], include_drafts: true }));
    expect(out.updates.map((u: any) => u.update_id)).toContain("UPD-BR-PL2338-DRAFT");
  });
  it("rejects malformed dates", async () => {
    expect((await call("check_legal_updates", { since_date: "2025-13-40" })).isError).toBe(true);
  });
});

describe("get_official_document", () => {
  it("returns a verified direct PDF", async () => {
    const out = sc(await call("get_official_document", { source_id: "SRC-IN-01" }));
    expect(out.documents[0].mime_type).toBe("application/pdf");
    expect(out.documents[0].content_hash).toBeNull();
  });
  it("falls back to HTML with NO_DIRECT_PDF_LOCATED instead of inventing a PDF", async () => {
    const out = sc(await call("get_official_document", { instrument_id: "EU-REG-2022-2065", preferred_format: "pdf" }));
    expect(out.notices.join(" ")).toContain("NO_DIRECT_PDF_LOCATED");
    expect(out.documents[0].mime_type).toBe("text/html");
  });
  it("refuses to fabricate a URL when no official source exists", async () => {
    const res = await call("get_official_document", { instrument_id: "IN-IGST-OIDAR" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("NO_OFFICIAL_SOURCE_LOCATED");
  });
  it("labels unofficial translations", async () => {
    const out = sc(await call("get_official_document", { source_id: "SRC-JP-02" }));
    expect(out.documents[0].translation_notice).toMatch(/Japanese text prevails/);
  });
});

describe("prepare_questions_for_counsel", () => {
  it("builds a briefing grouped by specialty with citations", async () => {
    const out = sc(
      await call("prepare_questions_for_counsel", {
        jurisdiction_ids: ["IN", "EU"],
        startup_summary: "Indian B2C AI chatbot startup with paid subscriptions launching in the EU.",
        flagged_issue_ids: ["IN-ECOMM-2026-DARK-PATTERNS", "EU-AIA-ART50-CHATBOT"],
      }),
    );
    expect(out.briefing_markdown).toContain("Counsel briefing pack");
    expect(out.briefing_markdown).toContain("not legal advice");
    expect(out.jurisdiction_questions.length).toBeGreaterThanOrEqual(2);
    expect(out.attached_official_citations.length).toBeGreaterThan(0);
  });
  it("errors when no issues are flagged", async () => {
    const res = await call("prepare_questions_for_counsel", { jurisdiction_ids: ["IN"], startup_summary: "Some startup summary", flagged_issue_ids: [] });
    expect(res.isError).toBe(true);
  });
});
