// Refreshes the knowledge-base snapshot embedded in docs/index.html (the GitHub Pages site).
// Run after editing data/*.json:  npm run build-site
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => JSON.parse(readFileSync(join(root, "data", f), "utf8"));

const jurisdictions: any[] = read("jurisdictions.json");
const sources: any[] = read("sources.json");
const instruments: any[] = read("instruments.json");
const obligations: any[] = read("obligations.json");
const updates: any[] = read("updates.json");

const jName = new Map(jurisdictions.map((j) => [j.jurisdiction_id, j]));
const src = new Map(sources.map((s) => [s.source_id, s]));
const name = (id: string) => (id === "INT" ? "All markets" : jName.get(id)?.name ?? id);

const ob = obligations.map((o) => ({
  id: o.obligation_id,
  j: o.jurisdiction_id,
  p: jName.get(o.jurisdiction_id)?.parent_jurisdiction_id ?? null,
  jn: name(o.jurisdiction_id),
  ti: o.title,
  su: o.plain_language_summary,
  ac: o.required_action,
  ty: o.obligation_type,
  r: o.risk_tier,
  cf: o.confidence,
  dl: o.deadline_or_timing,
  cc: o.counsel_escalation_required,
  w: o.applies_when,
  rp: !!o.repealed_notice,
  c: (o.source_ids as string[])
    .map((id) => src.get(id))
    .filter(Boolean)
    .map((s) => ({ t: s.title, u: s.url })),
}));

const up = updates.map((u) => ({
  id: u.update_id,
  j: u.jurisdiction_id,
  jn: name(u.jurisdiction_id),
  d: u.effective_date ?? u.publication_date ?? u.announcement_date ?? null,
  k: u.change_type,
  s: u.summary,
  v: u.verification_status,
  u: src.get(u.source_id)?.url ?? null,
}));

const tiers = { tier_1_deep_dive: 0, tier_2_enhanced: 0 } as Record<string, number>;
for (const j of jurisdictions) tiers[j.coverage_tier] = (tiers[j.coverage_tier] ?? 0) + 1;

const kb = {
  counts: {
    jurisdictions: jurisdictions.length,
    sources: sources.length,
    direct: sources.filter((s) => s.direct_file).length,
    instruments: instruments.length,
    obligations: obligations.length,
    updates: updates.length,
  },
  tiers,
  ob,
  up,
};

const file = join(root, "docs", "index.html");
const html = readFileSync(file, "utf8");
const re = /(<script id="kb" type="application\/json">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) throw new Error('docs/index.html has no <script id="kb"> block');
const json = JSON.stringify(kb).replace(/</g, "\\u003c");
writeFileSync(file, html.replace(re, (_m, a, b) => a + json + b));
console.log(`docs/index.html refreshed: ${ob.length} obligations, ${up.length} updates, ${sources.length} sources`);
