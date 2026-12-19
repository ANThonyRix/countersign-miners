# Telegraph MCP Baseline Evidence — Mission 16 (Business & Commerce)

- **Recorded:** 2026-12-19 UTC (Epoch 227)
- **Client:** Antigravity with `@telegraphprotocol/telegraph-protocol-mcp@latest`
- **Account mode:** Anjoman API key (`countersign_miner`, escrow rail on Telegraph Sepolia devnode)
- **Spending caps:** `$0.25` max per ask / `$2.00` daily limit
- **Total spend:** `$0.03` (3 paid asks, `$0.01` each)

## 1. Corporate Registry Lookup (`CORPORATE_REGISTRY_LOOKUP_GENERAL`)
- **Params:** `company="Schaeffler AG"`, `jurisdiction="Germany"`
- **Served by:** `TxLens (id 6121)`
- **Signal hash:** `0x4891ec2088753f92c4c95dc6fece4c25d98a96bfb1d97efe983334e6ce575d7e`
- **Receipt hash:** `0xafc2b367e55c41139fe4e1a165afdf376c784b1af8139d625bccb916b3acea6a`
- **Result:** Returned GLEIF LEI `549300Q7E782X7GC1P43` (`HRB 14738`, active, `Industriestr. 1 - 3, Herzogenaurach, DE-BY, 91074, DE`, `2014-10-23`).
- **Observed gap:** Single-source GLEIF lookup only — no multi-register corroboration (UK Companies House, SEC EDGAR, EU VIES VAT) and no parent/ultimate-parent ownership lookup.

## 2. Multi-Jurisdiction Sanctions Screening (`SANCTIONS_SCREENING_MATCH_GENERAL`)
- **Params:** `name="Rosoboronexport"`
- **Served by:** `TxLens (id 6121)`
- **Signal hash:** `0x3af6340d1adc91368346ff88eb3d9223b274ec0be004e79389834959b6400795`
- **Receipt hash:** `0x631c7c31eb46e1729cc21e04e8635117e320261d7b62781bfb7b7ca176d75b36`
- **Result:** `matched: true`, `match_score: 1`, `lists: ["OFAC SDN"]`.
- **Observed gap:** Despite explicitly requesting **OFAC SDN, EU, UN, and UK** lists, the miner screened **OFAC SDN only** (missing EU Financial Sanctions, UK OFSI, and UN Security Council lists), returned raw CSV bracket artifacts in `program`, and truncated `remarks` mid-word (`"For more infor"`).

## 3. Three-Way Invoice / PO / GRN Reconciliation (`INVOICE_LEDGER_RECONCILE_GENERAL`)
- **Params:**
  - `invoice`: `INV-2026-4410: 500x SKF 6205-2RS bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD, Net 30`
  - `ledger`: `PO-2026-1102: 500x SKF 6205-2RS bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged`
- **Served by:** `PREFLIGHT Infrastructure Signals (id 6255)`
- **Signal hash:** `0xf3fc6d3cc09ee3e22c2a340eb51036838a4f15dfa20d2dd733f7d0354cfcdef1`
- **Receipt hash:** `0x2541228f4c85a9a18cef6ff14e7a832913830200ddd0f0d8701f906b3d49a00e`
- **Result:** `reconciled: false`, `discrepancy: -350` (powered by `gemini-3.5-flash-lite`, confidence `0.7`).
- **Observed gap:** The LLM wrapper computed only the 2-way PO price variance (`500 x ($14.50 - $13.80) = $350.00`) and **failed to include the 20 damaged units from `GRN-2026-889`** (`20 x $13.80 = $276.00`). Actual three-way payable for 480 intact units at the PO unit price (`$6,624.00 + $450.00 = $7,074.00`) produces a true total overbilling discrepancy of **`$626.00`** (`$350.00` price variance + `$276.00` damaged-goods deduction).

## How Countersign Miners Address These Gaps
1. **`countersign-registry`**: Multi-register authoritative lookup combining **GLEIF LEI** (including parent relationships), **UK Companies House**, **SEC EDGAR**, and **EU VIES VAT** (`CORPORATE_REGISTRY_LOOKUP_GENERAL`, `VENDOR_VERIFY_GENERAL`).
2. **`countersign-sanctions`**: Multi-jurisdiction local-index screener over official **OFAC SDN + EU Financial Sanctions + UN Security Council + UK OFSI** datasets with exact + fuzzy matching, clean parsed programs, and explicit `lists_checked` vs `lists_matched` (`SANCTIONS_SCREENING_MATCH_GENERAL`).
3. **`countersign-reconcile`**: Deterministic TypeScript three-way PO/Invoice/GRN reconciliation and contract obligation extraction engine — zero LLM arithmetic drift (`INVOICE_LEDGER_RECONCILE_GENERAL`, `CONTRACT_OBLIGATION_AUDIT_GENERAL`).
