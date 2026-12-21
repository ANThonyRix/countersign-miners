# Telegraph MCP Live Evidence — Day 3 (2026-12-21, Epoch 241)

- **Date (UTC):** `2026-12-21` (third distinct UTC day of paid Telegraph MCP usage; Day 1 was `2026-12-19` Epoch 227, Day 2 was `2026-12-20` Epoch 234)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_account`, `telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Target Active Miners Tested (6 distinct live miners):** `countersign-registry` (`6515`), `countersign-sanctions` (`6516`), `countersign-reconcile` (`6517`), `countersign-netsec` (`6595`), `countersign-biomed` (`6632`), `countersign-macro` (`6634`)
- **Missions Covered:** Mission 16 (Business & Commerce), Mission 17 (Healthcare & Life Sciences), Mission 18 (Science & Engineering), Mission 08 (Commodities), Mission 04 (Legal), Mission 14 (Web3 / Security)
- **Total Spend (Day 3):** `$0.06` test USDC (`6 × 10,000 uUSDC`), cumulative MCP spend `$0.12` across 3 distinct UTC dates (`2026-12-19`, `2026-12-20`, `2026-12-21`)

## Paid Queries & Cryptographic Receipts

### 1. `countersign-registry` (`#6515`) — `CORPORATE_REGISTRY_LOOKUP_GENERAL`
- **Question:** `Look up the official corporate registry status and LEI for Schaeffler AG in Germany.`
- **Result:** `legal_name = "Schaeffler AG"`, `registration_id = "549300Q7E782X7GC1P43"`, `active = true`, `jurisdiction = "DE"`, `incorporated = "2014-10-23"`, `local_registration_id = "HRB 14738"`, ultimate parent `INA-Holding Schaeffler GmbH & Co. KG` (`5299004S1OOP9VBIQJ18`); all 6 intent fields `ok`.
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xace163cff42130f02c09ddd1e8d7130077ee7fa7e4c6cd94e95467dd86680988`
- **`signal_hash`:** `0x4c3bcb7f8bd6ea774f828fd5dcc3268eaf46aaa56fa21b8ba92d0d397d678f89`

### 2. `countersign-sanctions` (`#6516`) — `SANCTIONS_SCREENING_MATCH_GENERAL`
- **Question:** `Screen the entity Rosoboronexport against official US OFAC, UK FCDO, and UN sanctions lists.`
- **Result:** `matched = true`, `match_score = 0.98`, `lists = ["OFAC Non-SDN", "OFAC SDN"]`, matched `ROSOBORONEKSPORT OAO` (`OFAC-CONS-18782` / `OFAC-18782`, alias `ROSOBORONEXPORT JSC`) across `27,608` official government records (`OFAC SDN`, `OFAC Non-SDN`, `UK FCDO`, `UN SC`).
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xfbd4074830038402266c9486be8b06d4305d2a05d0e191443e56e59cb1127e72`
- **`signal_hash`:** `0xe1d87d9d463e6f846c804eef4cbcced746b17e31e094af5433aec1c5b28a475c`

### 3. `countersign-reconcile` (`#6517`) — `INVOICE_LEDGER_RECONCILE_GENERAL`
- **Question:** `Perform a three-way match between invoice INV-2026-4410, purchase order PO-2026-1102, and goods receipt GRN-2026-889 and calculate the exact discrepancy.`
- **Result:** `reconciled = false`, `discrepancy = 626` (`decision = "HOLD"`, invoice `$7,700.00` vs three-way payable `$7,074.00`: `$350.00` unit-price variance + `$276.00` damaged GRN deduction for 20 damaged units); all 3 intent fields `ok`.
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xc6a76f18479392221f4d43165cda01438036ed9bf5c2f32e51f4f201b466fd18`
- **`signal_hash`:** `0x2bf5c6404f616bb19a4f66cb6b66cb889ea1fcb095a186ec9f68bb873fe51f7f`

### 4. `countersign-netsec` (`#6595`) — `SSL_VERIFICATION_CERT`
- **Question:** `Is the TLS certificate of countersign.ink currently valid and trusted?`
- **Result:** `certificate_valid = true` (`field_status.certificate_valid = ok`, live Node TLS handshake: `TLSv1.3`, issuer `Let's Encrypt / YE1`, valid until `2027-02-09`, 50 days remaining).
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x4985975715077bb4bbba5c0481669197daf5b7299837a23f78c8207cae2c47e7`
- **`signal_hash`:** `0xf24ae7ce525d49739c74ae0fc9ead4db977109fe101c8a3034d7e17932395692`

### 5. `countersign-biomed` (`#6632`) — `ACADEMIC_SEARCH_GENERAL`
- **Question:** `Search peer-reviewed biomedical literature and clinical trials for semaglutide in type 2 diabetes randomized clinical trials.`
- **Result:** `total_matches = 24751`, 6 aligned peer-reviewed paper titles and DOIs from Europe PMC + OpenAlex, plus 3 live ClinicalTrials.gov v2 NCT records (`NCT07859150`, `NCT04865770`, `NCT06851962`); all 5 intent fields `ok`.
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x6de0a37c0c27e8bbea2dcf6551104dc63ab75f225053489fb97f2639e4dda6cc`
- **`signal_hash`:** `0x736865629e7604ec6fc212f5bed927d73bb4309cdd7f4adcdf3e4d459fa58b6d`

### 6. `countersign-macro` (`#6634`) — `MACRO_ECONOMIC_INDICATOR_GENERAL`
- **Question:** `What is the latest official World Bank unemployment rate for the United States?`
- **Result:** `rate_pct = 4.198` (`field_status.rate_pct = ok`, official World Bank `SL.UEM.TOTL.ZS`, United States `USA`, year `2025`).
- **Epoch:** `241` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x489871d4731c6ff5b10cad05b73db3956e2a2865e86f5c90eb1574693a71de08`
- **`signal_hash`:** `0xd458b7855e6a2826fa6817b5914dac7dd6e8b15d14f8b1d11b48acec4ceacda6`
