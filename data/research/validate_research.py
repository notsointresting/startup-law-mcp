"""Validate data/research records against the handbook's tag and null rules.

Run: python3 -I data/research/validate_research.py
Exit code 0 when all checks pass, 1 otherwise.
"""
import csv
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
JSONL = HERE / "startup_legal_research.jsonl"
CSV = HERE / "official_source_register_extension.csv"

VERIFICATION = {
    "VERIFIED", "PARTIALLY VERIFIED", "SECONDARY SOURCE ONLY",
    "PENDING / NOT YET IN FORCE", "DRAFT / PROPOSED", "NOT LOCATED",
}
BOUNDARY = {
    "General information", "Jurisdiction-specific rule", "Potential issue",
    "Requires local counsel", "Not enough information to determine",
}
DOWNLOAD_BLOCKED = "OFFICIAL_LINK_ACCESS_BLOCKED"

errors = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


def check_jsonl():
    records = []
    for n, line in enumerate(JSONL.read_text(encoding="utf-8").splitlines(), 1):
        where = f"{JSONL.name}:{n}"
        try:
            rec = json.loads(line)
        except json.JSONDecodeError as e:
            err(where, f"invalid JSON ({e})")
            continue
        records.append(rec)
        rtype = rec.get("record_type")
        if rtype not in {"LegalInstrument", "SourceDocument"}:
            err(where, f"unknown record_type {rtype!r}")

        level = rec.get("verification_level")
        if level not in VERIFICATION:
            err(where, f"verification_level {level!r} not in handbook set")

        for tag in rec.get("boundary_tags", []):
            if tag not in BOUNDARY:
                err(where, f"boundary tag {tag!r} not in handbook set")

        # Non-inference rule: content_hash must stay null unless a binary was hashed.
        if rec.get("content_hash") is not None:
            err(where, "content_hash set without a hashed binary")

        url = rec.get("url") or rec.get("official_text_url")
        if url and not url.startswith("https://"):
            err(where, f"URL is not https: {url}")

        # A blocked source must not claim any verification.
        if rec.get("download_status") == DOWNLOAD_BLOCKED and level != "NOT LOCATED":
            err(where, "blocked source must be NOT LOCATED")

        # Non-inference rule: no penalty or deadline values in this batch.
        for forbidden in ("penalty_or_consequence", "deadline_or_timing"):
            if rec.get(forbidden) not in (None, ""):
                err(where, f"{forbidden} must stay null in this batch")
    return records


def check_csv():
    with CSV.open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    for i, row in enumerate(rows, 2):
        where = f"{CSV.name}:{i}"
        if row["Verification Level"] not in VERIFICATION:
            err(where, f"verification level {row['Verification Level']!r} not in handbook set")
        if not row["Official URL"].startswith("https://"):
            err(where, "Official URL is not https")
    return rows


def main():
    records = check_jsonl()
    rows = check_csv()
    ids_jsonl = {r.get("source_id") for r in records if r.get("source_id")}
    ids_csv = {r["Source ID"] for r in rows}
    for missing in ids_csv - ids_jsonl:
        err("cross-check", f"CSV source {missing} has no JSONL SourceDocument")
    if errors:
        print("FAIL")
        print("\n".join(errors))
        return 1
    print(f"OK: {len(records)} JSONL records, {len(rows)} register rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
