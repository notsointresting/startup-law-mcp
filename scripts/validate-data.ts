import { loadKnowledgeBase, validateKnowledgeBase } from "../src/data.js";

const kb = loadKnowledgeBase();
const problems = validateKnowledgeBase(kb);
console.log(
  `jurisdictions=${kb.jurisdictions.length} sources=${kb.sources.length} instruments=${kb.instruments.length} ` +
    `obligations=${kb.obligations.length} updates=${kb.updates.length}`,
);
if (problems.length) {
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log("Knowledge base OK");
