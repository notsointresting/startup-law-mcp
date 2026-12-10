# Startup law research data (first batch)

Scope: primary-source checks for the six items the handbook lists as highest priority before commercial use (section 8, item 1): Brazil, Korea, Japan, Australia and India. Retrieval date 2026-12-10.

## Files

- `startup_legal_research.jsonl`: records in the Deliverable D schema shape (LegalInstrument, SourceDocument). Unverified fields are null, never inferred.
- `official_source_register_extension.csv`: one row per source, Deliverable C columns.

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

## Open items

1. Retry Japan from a browser or the e-Gov API (laws.e-gov.go.jp/api).
2. Retry India from a browser and save the PDF for SHA-256 hashing. The handbook requires a hash before content_hash can be filled.
3. Pull the full F2025L00278 text to confirm s.5 to s.7 timing and the commencement clause.
4. Resolve the Korea in-force version conflict against the official 부칙 (附則).

Records are research notes for counsel review, not legal advice. Every record keeps its boundary tag.
