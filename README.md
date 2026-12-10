# startup-law-mcp

**A read-only [Model Context Protocol](https://modelcontextprotocol.io) server that helps founders understand which laws may apply to their startup across countries, with official-source citations, verification tags and a clear "not legal advice" boundary.**

[![CI](https://github.com/notsointresting/startup-law-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/notsointresting/startup-law-mcp/actions/workflows/ci.yml)
![MCP](https://img.shields.io/badge/MCP-server-blue)
![read-only](https://img.shields.io/badge/tools-read--only-green)
![license](https://img.shields.io/badge/license-MIT-lightgrey)

**Website:** [notsointresting.github.io/startup-law-mcp](https://notsointresting.github.io/startup-law-mcp/) (live obligation finder, cited enforcement cases, legal-updates timeline)

> ⚖️ **General information, not legal advice.** This server returns educational legal information from a curated knowledge base (research cut-off **9 December 2026**). It does not create an attorney-client relationship, does not guarantee compliance and may be out of date. Every response carries this disclaimer. Verify each citation against the official source and talk to qualified local counsel before signing agreements, publishing legal notices or making filings.

---

## Why

Founders ship products into many countries at once, but legal duties depend on where you are incorporated, where your users are, what your product does and how big you are. Static summaries go stale fast: dates get postponed, laws get repealed, and secondary blog posts get repeated as fact.

`startup-law-mcp` gives an AI assistant (Claude, or any MCP client) a structured, source-grounded way to answer:

- *"I'm an Indian B2C AI chatbot with subscriptions launching in the EU. What applies to me?"*
- *"Compare children's privacy rules in the US, EU and India."*
- *"What changed in EU and India startup law since November 2025?"*
- *"Give me the official PDF of the DPDP commencement notification."*
- *"Prepare questions for my lawyer about these three issues."*

## What makes it trustworthy

| Principle | How it is enforced |
|---|---|
| **Read-only** | All 8 tools carry `readOnlyHint: true`. Nothing is filed, paid, sent or written. |
| **Cites official sources** | 85-row official source register (47 direct PDFs, gazettes, EUR-Lex, legislation.gov.uk, eCFR...). URLs are never guessed; if no official source is recorded the tool says so (`NO_OFFICIAL_SOURCE_LOCATED`). |
| **Verification tags** | Every record is tagged `VERIFIED`, `PARTIALLY VERIFIED`, `SECONDARY SOURCE ONLY`, `PENDING / NOT YET IN FORCE` or `DRAFT / PROPOSED`. |
| **Obligation-type badges** | `[STATUTORY]`, `[CONTRACTUAL]`, `[PLATFORM POLICY]`, `[INDUSTRY STANDARD]`, `[RECOMMENDED PRACTICE]` are kept strictly separate (SOC 2 / PCI-DSS are never labelled as law). |
| **Boundary tags** | `Jurisdiction-specific rule`, `Potential issue`, `Requires local counsel`, `Not enough information to determine`. |
| **Asks instead of guessing** | Missing facts (customer type, revenue, user ages) yield `insufficient_facts` plus the questions to ask. |
| **Dates done right** | Enactment, publication, commencement and phase-in dates are stored separately (e.g. India DPDP: 13 Nov 2025 / 13 Nov 2026 / 13 May 2027). |
| **Drafts are not law** | Pending and draft regimes (Brazil PL 2338/2023, US CIRCIA final rule...) are excluded unless explicitly requested. Repealed rules (US domestic BOI reporting) are shown as *not required*. |
| **Honest coverage** | Tier-2 and Tier-3 jurisdictions return explicit coverage-gap warnings instead of invented law. |

## Tools

| # | Tool | Use it for | Key inputs |
|---|---|---|---|
| 1 | `search_legal_sources` | Discover laws, rules and guidance by topic, jurisdiction and status | `query`, `jurisdiction_ids?`, `topics?`, `status_filter?`, `as_of_date?`, `limit?` |
| 2 | `get_legal_instrument` | Lifecycle dates, phase-ins, amendments and section summaries for one instrument | `instrument_id`, `sections?`, `include_amendment_history?`, `refresh_if_stale_days?` |
| 3 | `get_startup_obligations` | Match a startup's facts to obligations (likely / possible / insufficient facts) | `business_profile`, `topics?` |
| 4 | `compare_jurisdictions` | Compare one topic across 2–5 jurisdictions with non-equivalence caveats (no "best country" rankings) | `topic`, `jurisdiction_ids`, `business_context?` |
| 5 | `build_founder_checklist` | Stage-gated checklist for a launch gate | `business_profile`, `gate` |
| 6 | `check_legal_updates` | Commencements, amendments and repeals since a date | `since_date`, `jurisdiction_ids?`, `topics?`, `include_drafts?` |
| 7 | `get_official_document` | Official PDF/HTML link, language, translation notice, link status | `source_id` **or** `instrument_id`, `preferred_format?` |
| 8 | `prepare_questions_for_counsel` | Lawyer-intake brief grouped by specialty, with citations | `jurisdiction_ids`, `startup_summary`, `flagged_issue_ids`, `missing_facts?` |

Also included:

- **Resources:** `startup-law://disclaimer`, `startup-law://coverage` (tiers and counts), `startup-law://sources` (full source register).
- **Prompt:** `startup_legal_checkup`, a guided check-up that gathers facts, lists obligations and offers a counsel brief.

### The business profile

```json
{
  "incorporation_jurisdiction": "IN",
  "target_jurisdictions": ["IN", "EU"],
  "customer_type": "B2C",
  "stage": "public_launch",
  "revenue_band_usd": "under_500k",
  "headcount_band": "1_to_10",
  "features": ["ai_chatbot", "paid_subscriptions", "user_accounts"],
  "employee_jurisdictions": ["IN"]
}
```

- `customer_type`: `B2C`, `B2B`, `B2B2C`, `mixed`, `unknown`
- `stage`: `idea`, `pre_incorporation`, `building`, `private_beta`, `public_launch`, `scaling`, `fundraising`
- `revenue_band_usd`: `pre_revenue`, `under_500k`, `500k_to_2m`, `2m_to_10m`, `10m_to_50m`, `over_50m`, `unknown`
- `headcount_band`: `solo`, `1_to_10`, `11_to_50`, `51_to_250`, `over_250`, `unknown`
- `features`: `collects_personal_data`, `user_accounts`, `children_or_minors`, `sensitive_or_health_data`, `biometric_data`, `ads_tracking_or_cookies`, `cross_border_data_transfer`, `ai_chatbot`, `generative_ai_content`, `ai_automated_decisions`, `ai_model_training_on_user_data`, `takes_payments`, `paid_subscriptions`, `payments_or_wallet_service`, `crypto_or_stablecoins`, `marketplace_or_ugc`, `reviews_or_influencer_marketing`, `cloud_saas_to_business`, `connected_device_or_software_product`, `has_employees`, `uses_contractors`, `founder_equity_vesting`, `raising_capital`, `foreign_investors`
- Gates: `pre_incorporation`, `pre_data`, `pre_launch`, `pre_payment`, `pre_hiring`, `pre_fundraise`, `pre_expansion`
- Topics: `privacy`, `children`, `ai`, `cybersecurity`, `consumer_ecommerce`, `platform_content`, `accessibility`, `product_liability`, `tax`, `employment`, `corporate`, `fundraising`, `foreign_investment`, `payments_fintech`, `ip`, `competition`, `health`, `trade_export`

Jurisdiction ids are ISO 3166-1 alpha-2 codes plus `EU`, `UK` (alias `GB`), `INT` and subnational ids such as `US-CO`, `US-DE`, `CA-QC`, `AE-DIFC`, `AE-ADGM`. EU Member States automatically pick up EU-level law.

### Example response (trimmed)

```json
{
  "boundary_label": "Preliminary legal information — not legal advice",
  "disclaimer": "General information, not legal advice. ...",
  "checked_as_of": "2026-12-09",
  "obligations": [
    {
      "obligation_id": "EU-AIA-ART50-CHATBOT",
      "obligation_badge": "[STATUTORY]",
      "applicability_status": "likely_applies",
      "trigger_rationale": "You target or are established in European Union (supranational). Triggered by product feature(s): ai_chatbot.",
      "plain_summary": "Inform EU users clearly that they are interacting with an AI system unless it is obvious from context. In application since 2 August 2026.",
      "verification_level": "VERIFIED",
      "boundary_tags": ["Jurisdiction-specific rule"],
      "citations": [
        {
          "source_id": "SRC-EU-02",
          "title": "Regulation (EU) 2024/1689: Artificial Intelligence Act (consolidated 27/07/2026)",
          "locator": "Article 50 & Article 113 (as amended by Reg. (EU) 2026/1744)",
          "url": "https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng",
          "link_status": "OFFICIAL_PAGE_VERIFIED_DOCUMENT_NOT_DIRECT",
          "verification_level": "VERIFIED"
        }
      ]
    }
  ],
  "missing_facts_questions": [
    "Can individuals under age 18 (India) or under 13-16 (US, EU) register accounts or use the product?"
  ]
}
```

## Install and run

Requires Node.js 20 or newer.

```bash
git clone https://github.com/notsointresting/startup-law-mcp.git
cd startup-law-mcp
npm install
npm run build
node dist/index.js   # speaks MCP over stdio
```

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "startup-law": {
      "command": "node",
      "args": ["/absolute/path/to/startup-law-mcp/dist/index.js"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add startup-law -- node /absolute/path/to/startup-law-mcp/dist/index.js
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector node dist/index.js
```

## Knowledge base

The seed data lives in [`data/`](data) as plain JSON, so it can be reviewed and corrected in pull requests:

| File | Contents | Count |
|---|---|---|
| `jurisdictions.json` | Jurisdictions with coverage tier and confidence | 52 |
| `sources.json` | Official source register (one official document or portal per row) | 85 |
| `instruments.json` | Laws, rules and guidance with status and lifecycle dates | 84 |
| `obligations.json` | Founder obligations with applicability rules, badges and citations | 47 |
| `updates.json` | Commencements, amendments, repeals, pending and draft items | 26 |
| `checklist_gates.json` | Seven-gate master launch checklist | 7 gates |

**Coverage tiers**

- **Tier 1 (deep dive):** India, United States (+ Colorado, Delaware), European Union (+ DE, FR, IE, NL, EE), United Kingdom, Canada (+ Québec), Singapore, Australia, China, UAE (+ DIFC, ADGM), Japan, South Korea, Brazil.
- **Tier 2 (profiles):** 26 secondary markets plus Hong Kong, Taiwan and the Cayman Islands. Mostly secondary sources; expect gaps.
- **Tier 3 (register only):** every other sovereign state is recognised but returns `NOT LOCATED — REQUIRES STAGE-1 PRIMARY VERIFICATION`.

**Provenance.** All records were seeded from the *Global Startup Legal Handbook* (research cut-off 9 December 2026): its official source register (Deliverable C), JSON schemas and sample records (Deliverable D), jurisdiction dossiers (Deliverable E) and MCP blueprint (Deliverable F). URLs were taken from the handbook's verified register and works-cited list, not reconstructed. Verification levels are the handbook's own; several 2025–2026 items in China, Korea, Japan, Brazil, Australia and US state law are marked `PARTIALLY VERIFIED` or `SECONDARY SOURCE ONLY` and need native-language primary verification before commercial use. `content_hash` is always `null` because no binary was fetched and hashed.

### Updating the data

1. Edit the JSON in `data/`. Never infer dates, penalties, thresholds, URLs or verification levels; copy them from an official source.
2. Run `npm run validate-data` (checks ids, references and date formats).
3. Run `npm run build-site` to refresh the data snapshot embedded in the GitHub Pages site (`docs/index.html`).
4. Run `npm test`.

## Development

```bash
npm run dev            # run from source with tsx
npm test               # vitest suite (in-memory MCP client)
npm run typecheck
npm run validate-data
npm run build
```

The test suite drives the server through a real MCP client and covers the handbook's evaluation categories where they can be automated: statute retrieval (Income-tax Act 2025, not 1961), commencement precision, repeal detection, missing-fact detection, draft vs. law in force, territorial mapping (EU Member States, subnational ids), refusal to invent URLs, unofficial-translation labelling and disclaimer presence on every response.

```
src/
  index.ts       stdio entry point
  server.ts      tool, resource and prompt registration (zod schemas, readOnly annotations)
  logic.ts       pure tool logic and applicability engine
  data.ts        knowledge-base loader and integrity checks
  constants.ts   enums, disclaimer, badges
data/            seed knowledge base (JSON)
tests/           end-to-end tests over an in-memory MCP transport
```

## Limitations and roadmap

- **Snapshot, not live.** Data reflects the 9 Dec 2026 cut-off. `freshness` reports staleness, but live gazette polling and just-in-time re-verification are not implemented yet.
- **Summaries, not verbatim text.** Passages are plain-language summaries tied to section locators; read the official text for exact wording.
- **Curated subset.** An obligation missing from results may still apply.
- **Lexical search.** Search is keyword plus synonyms; hybrid BM25 + vector retrieval over section-level official text is planned.
- Planned: remote Streamable HTTP transport with OAuth 2.1, scheduled link checks, lawyer-reviewed gold-set evaluation, and Tier-2/Tier-3 primary-source ingestion.

## Contributing

Corrections are very welcome, especially from lawyers. Please include the official source URL, the exact section and the date you checked it.

## License

[MIT](LICENSE). The legal information in `data/` is provided for educational purposes only and comes with no warranty of accuracy or completeness.
