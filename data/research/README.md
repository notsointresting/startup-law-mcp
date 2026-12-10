# Startup law research data (first batch)

Scope: primary-source checks for the six items the handbook lists as highest priority before commercial use (section 8, item 1): Brazil, Korea, Japan, Australia and India. Retrieval date 2026-12-10.

## Files

- `startup_legal_research.jsonl`: 9 records in the Deliverable D schema shape (LegalInstrument, SourceDocument). Unverified fields are null, never inferred.
- `official_source_register_extension.csv`: one row per source, Deliverable C columns.
- `validate_research.py`: checks the tags, null rules and URLs. Run it with `python3 -I data/research/validate_research.py`.

## Tag legend (from handbook section 1.2)

Verification tags used here:

| Tag | Meaning in this batch |
|---|---|
| VERIFIED | Not used yet. Needs the full primary text plus a second check. |
| PARTIALLY VERIFIED | Official page opened, but not all fields confirmed from it. |
| NOT LOCATED | Source blocked or not opened. Nothing in it is confirmed. |

Boundary tags: General information, Requires local counsel, Jurisdiction-specific rule. Tag values come from the handbook's set, and the script rejects any other value.

Link status: OFFICIAL_PAGE_VERIFIED, OFFICIAL_PAGE_VERIFIED_CONSOLIDATED_TEXT, OFFICIAL_PAGE_VERIFIED_TOC_ONLY, OFFICIAL_LINK_ACCESS_BLOCKED.

## What was verified

| Item | Result |
|---|---|
| Brazil LGPD, Lei 13.709/2018 | Title and enactment date (14 Aug 2018) confirmed. Art. 65 vigência read from the consolidated page. DOU publication date not confirmed. |
| Korea AI Basic Act | law.go.kr page fetched. Act 22076, partial amendment 20 Oct 2026, enforcement 21 Apr 2027. Conflicts with an earlier version (enforcement 22 Jan 2026) from a search summary. |
| Australia F2025L00278 | Title, in-force status, registration and authorising Act confirmed. Only the table of contents was fetched, so the 72-hour clock and penalty are NOT confirmed. |

## What was blocked or not confirmed

- Japan APPI: e-Gov returned only the site banner. The July 2026 amendment (Act No. 56) from the handbook is not verified.
- India DPDP Act and Rules: HTTP 403 on indiacode.nic.in and meity.gov.in. The handbook's India entries stay unverified.
- China, UAE, and the remaining handbook gaps were not attempted in this batch.

## Null rules enforced

- `content_hash` stays null, because no binary was downloaded and hashed.
- `penalty_or_consequence` and `deadline_or_timing` stay null. The handbook's obligation values (for example the 72-hour ransomware clock) are not written as facts until the primary text confirms them.
- Blocked sources are tagged NOT LOCATED and carry no content.

## Open items

1. Retry Japan from a browser or the e-Gov API (laws.e-gov.go.jp/api).
2. Retry India from a browser and save the PDF for SHA-256 hashing. The handbook requires a hash before content_hash can be filled.
3. Pull the full F2025L00278 text to confirm s.5 to s.7 timing and the commencement clause.
4. Resolve the Korea in-force version conflict against the official 부칙 (附則).
5. Confirm the LGPD DOU publication date and the amendments listed on the page (Lei 15.352/2026 and MPV 1.317/2025 were not opened).

Records are research notes for counsel review, not legal advice.
