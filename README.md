# Countersign Miners — Telegraph Protocol V2

Independent, deterministic, primary-source **Telegraph Protocol V2 Miners** built for **Telegraph Hackathon Season II · Part 2** (hosted at `https://countersign.ink/`).

Each Miner connects distinct authoritative public registries, official government datasets, or deterministic verification engines — zero generic LLM wrappers, zero fabricated fields, explicit source provenance, and Telegraph V2 `intent_mapping` for deterministic field extraction.

## Wave 1 Miners (Mission 16: Business & Commerce · Mission 08: Commodities · Mission 04: Legal)

| Miner Slug | Canonical Intents | Primary Authoritative Sources | Endpoint | YAML Manifest |
|---|---|---|---|---|
| `countersign-registry` | `CORPORATE_REGISTRY_LOOKUP_GENERAL`, `VENDOR_VERIFY_GENERAL` | GLEIF Global LEI (with direct/ultimate parent links), UK Companies House public JSON, US SEC EDGAR, EU Commission VIES VAT REST API | `/api/miners/countersign-registry/*` | `/miners/countersign-registry.yaml` |
| `countersign-sanctions` | `SANCTIONS_SCREENING_MATCH_GENERAL` | Direct official public-domain government lists: US OFAC SDN + ALT, UK FCDO Sanctions List, UN Security Council Consolidated XML, EU Financial Sanctions (FSF) | `/api/miners/countersign-sanctions/screen` | `/miners/countersign-sanctions.yaml` |
| `countersign-reconcile` | `INVOICE_LEDGER_RECONCILE_GENERAL`, `CONTRACT_OBLIGATION_AUDIT_GENERAL` | Deterministic zero-LLM three-way PO / Invoice / GRN reconciliation engine & structured contract obligation / deadline auditor | `/api/miners/countersign-reconcile/*` | `/miners/countersign-reconcile.yaml` |

## Why We Built These (Telegraph MCP Baseline Evidence)

Before writing any miner, we ran three real paid Mission 16 queries through `@telegraphprotocol/telegraph-protocol-mcp` (Epoch 227, `$0.03` total via Anjoman escrow). Full receipts and signal hashes are archived in [`evidence/mcp-mission-16-baseline.md`](evidence/mcp-mission-16-baseline.md) and [`evidence/mcp-mission-16-baseline-2026-12-19.json`](evidence/mcp-mission-16-baseline-2026-12-19.json):

1. **Multi-jurisdiction sanctions gap**: Screening `Rosoboronexport` explicitly requested OFAC, EU, UN, and UK lists, but the answering miner screened OFAC SDN only and truncated remarks mid-word. `countersign-sanctions` indexes official US OFAC + UK FCDO + UN SC + EU FSF datasets locally and states `lists_checked` vs `lists_matched` explicitly.
2. **Three-way reconciliation arithmetic bug**: An LLM-wrapped miner (`gemini-3.5-flash-lite`) reported `discrepancy: -350` on `INV-2026-4410` vs `PO-2026-1102` + `GRN-2026-889`, missing the 20 damaged units (`20 x $13.80 = $276.00`). `countersign-reconcile` deterministically calculates the exact `$626.00` total overbilling discrepancy (`$350.00` unit-price variance + `$276.00` GRN damaged-goods deduction).
3. **Single-register lookup gap**: Existing corporate lookup relied solely on GLEIF. `countersign-registry` corroborates across GLEIF (plus parent links), UK Companies House, US SEC EDGAR, and live EU VIES VAT validation.

## Quickstart & Reproduction

Requires Node.js 20.18+ (tested on Node 24).

```bash
npm install
npm run typecheck
npm run yaml:hash          # validates all V2 YAML manifests and prints SHA-256 hashes
npm test                   # runs unit + HTTP integration tests
npm run sync:sanctions     # downloads official OFAC, UK FCDO, UN SC, and EU FSF lists locally
npm start                  # starts the miner server on http://127.0.0.1:4403
```

## Example Calls (Local)

```bash
# 1. Corporate registry lookup (GLEIF + parent links + local registers)
curl "http://127.0.0.1:4403/api/miners/countersign-registry/lookup?company=Schaeffler+AG&jurisdiction=Germany"

# 2. Live EU VIES VAT + corporate corroboration
curl "http://127.0.0.1:4403/api/miners/countersign-registry/vendor-verify?vendor=Schaeffler+AG&vat_number=DE132507686"

# 3. Multi-jurisdiction sanctions screening (OFAC + UK + UN + EU)
curl "http://127.0.0.1:4403/api/miners/countersign-sanctions/screen?name=Rosoboronexport"

# 4. Deterministic three-way invoice/PO/GRN reconciliation
curl -X POST "http://127.0.0.1:4403/api/miners/countersign-reconcile/three-way" \
  -H "Content-Type: application/json" \
  -d '{"invoice":"INV-2026-4410: 500x SKF 6205-2RS bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD, Net 30","ledger":"PO-2026-1102: 500x SKF 6205-2RS bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged"}'
```

## Licensing & Data Provenance

- Code: MIT License (`LICENSE`).
- Upstream datasets: GLEIF Global LEI (CC0), UK Companies House (Open Government Licence v3.0), US SEC EDGAR (US Public Domain), EU Commission VIES (public EU service), US OFAC SDN/ALT (US Public Domain), UK FCDO Sanctions List (Open Government Licence v3.0), UN Security Council Consolidated List (UN public data), EU Financial Sanctions FSF (EU Open Data CC BY 4.0).
