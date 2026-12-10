import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type {
  Jurisdiction,
  LegalInstrument,
  LegalObligation,
  LegalUpdate,
  SourceDocument,
} from "./types.js";

export interface KnowledgeBase {
  jurisdictions: Jurisdiction[];
  sources: SourceDocument[];
  instruments: LegalInstrument[];
  obligations: LegalObligation[];
  updates: LegalUpdate[];
  jurisdictionById: Map<string, Jurisdiction>;
  sourceById: Map<string, SourceDocument>;
  instrumentById: Map<string, LegalInstrument>;
  obligationById: Map<string, LegalObligation>;
}

export function defaultDataDir(): string {
  // Works from both src/ (tsx) and dist/ (compiled): data/ sits one level above.
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "data");
}

function readJson<T>(dir: string, file: string): T {
  return JSON.parse(readFileSync(path.join(dir, file), "utf8")) as T;
}

export function loadKnowledgeBase(dir: string = defaultDataDir()): KnowledgeBase {
  const jurisdictions = readJson<Jurisdiction[]>(dir, "jurisdictions.json");
  const sources = readJson<SourceDocument[]>(dir, "sources.json");
  const instruments = readJson<LegalInstrument[]>(dir, "instruments.json");
  const obligations = readJson<LegalObligation[]>(dir, "obligations.json");
  const updates = readJson<LegalUpdate[]>(dir, "updates.json");

  const jurisdictionById = new Map<string, Jurisdiction>();
  for (const j of jurisdictions) {
    jurisdictionById.set(j.jurisdiction_id, j);
    for (const a of j.aliases ?? []) jurisdictionById.set(a, j);
  }
  return {
    jurisdictions,
    sources,
    instruments,
    obligations,
    updates,
    jurisdictionById,
    sourceById: new Map(sources.map((s) => [s.source_id, s])),
    instrumentById: new Map(instruments.map((i) => [i.instrument_id, i])),
    obligationById: new Map(obligations.map((o) => [o.obligation_id, o])),
  };
}

/** Returns a list of integrity problems (dangling references, duplicates, bad dates). Empty = OK. */
export function validateKnowledgeBase(kb: KnowledgeBase): string[] {
  const problems: string[] = [];
  const dup = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`duplicate ${label} id ${id}`);
      seen.add(id);
    }
  };
  dup("jurisdiction", kb.jurisdictions.map((j) => j.jurisdiction_id));
  dup("source", kb.sources.map((s) => s.source_id));
  dup("instrument", kb.instruments.map((i) => i.instrument_id));
  dup("obligation", kb.obligations.map((o) => o.obligation_id));
  dup("update", kb.updates.map((u) => u.update_id));

  const idRe = /^[A-Z]{2,3}-[A-Z0-9-]+$/;
  const dateRe = /^\d{4}(-\d{2}(-\d{2})?)?$/;
  const knownJ = (id: string) => kb.jurisdictionById.has(id);

  for (const s of kb.sources) {
    if (!knownJ(s.jurisdiction_id)) problems.push(`source ${s.source_id}: unknown jurisdiction ${s.jurisdiction_id}`);
    if (s.instrument_id && !kb.instrumentById.has(s.instrument_id))
      problems.push(`source ${s.source_id}: unknown instrument ${s.instrument_id}`);
    if (!/^https?:\/\//.test(s.url)) problems.push(`source ${s.source_id}: bad url`);
  }
  for (const i of kb.instruments) {
    if (!idRe.test(i.instrument_id)) problems.push(`instrument id format ${i.instrument_id}`);
    if (!knownJ(i.jurisdiction_id)) problems.push(`instrument ${i.instrument_id}: unknown jurisdiction ${i.jurisdiction_id}`);
    for (const sid of i.source_ids)
      if (!kb.sourceById.has(sid)) problems.push(`instrument ${i.instrument_id}: unknown source ${sid}`);
    for (const a of i.amended_by ?? [])
      if (!kb.instrumentById.has(a)) problems.push(`instrument ${i.instrument_id}: unknown amended_by ${a}`);
    for (const d of [i.publication_date, i.commencement_date, ...(i.phase_in_dates ?? []).map((p) => p.date)])
      if (d && !dateRe.test(d)) problems.push(`instrument ${i.instrument_id}: bad date ${d}`);
  }
  for (const o of kb.obligations) {
    if (!knownJ(o.jurisdiction_id)) problems.push(`obligation ${o.obligation_id}: unknown jurisdiction ${o.jurisdiction_id}`);
    if (o.instrument_id && !kb.instrumentById.has(o.instrument_id))
      problems.push(`obligation ${o.obligation_id}: unknown instrument ${o.instrument_id}`);
    for (const sid of o.source_ids)
      if (!kb.sourceById.has(sid)) problems.push(`obligation ${o.obligation_id}: unknown source ${sid}`);
  }
  for (const u of kb.updates) {
    if (!knownJ(u.jurisdiction_id)) problems.push(`update ${u.update_id}: unknown jurisdiction ${u.jurisdiction_id}`);
    if (!kb.instrumentById.has(u.instrument_id)) problems.push(`update ${u.update_id}: unknown instrument ${u.instrument_id}`);
    if (u.source_id && !kb.sourceById.has(u.source_id)) problems.push(`update ${u.update_id}: unknown source ${u.source_id}`);
    for (const oid of u.affected_obligation_ids)
      if (!kb.obligationById.has(oid)) problems.push(`update ${u.update_id}: unknown obligation ${oid}`);
    if (u.effective_date && !dateRe.test(u.effective_date)) problems.push(`update ${u.update_id}: bad date`);
  }
  return problems;
}
