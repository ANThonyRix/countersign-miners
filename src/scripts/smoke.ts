import path from "node:path";
import { fileURLToPath } from "node:url";
import { corporateRegistryLookup, verifyVendor } from "../miners/registry.ts";
import { SanctionsScreener } from "../miners/sanctions.ts";
import { auditContractObligations, reconcileInvoiceAndLedger } from "../miners/reconcile.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SANCTIONS_FILE = path.join(ROOT, "data", "sanctions-index.json");

console.log("=== 1. LIVE REGISTRY: Schaeffler AG (Germany) ===");
const r1 = await corporateRegistryLookup("Schaeffler AG", "Germany");
console.log({
  found: r1.found,
  legal_name: r1.legal_name,
  registration_id: r1.registration_id,
  local_id: r1.local_registration_id,
  active: r1.active,
  incorporated: r1.incorporated,
  parent: r1.parent_entity,
  ultimate_parent: r1.ultimate_parent_entity,
  sources: r1.sources,
});

console.log("\n=== 2. LIVE VENDOR+VIES: Schaeffler AG + DE132507686 ===");
const r2 = await verifyVendor("Schaeffler AG", "DE132507686");
console.log({
  valid: r2.valid,
  vat_valid: r2.vat_check.valid,
  registered_name: r2.registered_name,
  sources: r2.sources,
});

console.log("\n=== 3. LIVE UK COMPANIES HOUSE: 00110796 (SKF UK) ===");
const r3 = await corporateRegistryLookup("00110796", "UK");
console.log({
  found: r3.found,
  legal_name: r3.legal_name,
  registration_id: r3.registration_id,
  active: r3.active,
  sources: r3.sources,
});

console.log("\n=== 4. LIVE SANCTIONS (official synced index) ===");
const sc = SanctionsScreener.fromFile(SANCTIONS_FILE);
for (const q of ["Rosoboronexport", "Рособоронэкспорт", "Schaeffler AG"]) {
  const t0 = Date.now();
  const s = sc.screen(q);
  console.log({
    query: q,
    ms: Date.now() - t0,
    matched: s.matched,
    score: s.match_score,
    lists_matched: s.lists_matched,
    lists_checked: s.lists_checked,
    hits: s.matches.length,
    top: s.matches[0] ? `${s.matches[0].list}:${s.matches[0].id}:${s.matches[0].name}` : null,
  });
}

console.log("\n=== 5. LIVE RECONCILE: INV-2026-4410 ===");
const rec = reconcileInvoiceAndLedger(
  "INV-2026-4410: 500x SKF 6205-2RS bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD, Net 30",
  "PO-2026-1102: 500x SKF 6205-2RS bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged",
);
console.log({
  reconciled: rec.reconciled,
  decision: rec.decision,
  discrepancy: rec.discrepancy,
  payable: rec.three_way_payable_total,
  variances: rec.variances,
});

console.log("\n=== 6. LIVE CONTRACT AUDIT ===");
const aud = auditContractObligations(
  "Supplier shall deliver 500 bearings to Rotterdam by 2026-11-15. Buyer shall pay $7,350.00 USD within Net 30 of clean goods receipt.",
  "2026-12-19",
);
console.log({ verdict: aud.verdict, overdue_count: aud.overdue_count, obligations: aud.obligations.length });
