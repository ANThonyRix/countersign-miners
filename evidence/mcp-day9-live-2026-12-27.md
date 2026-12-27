# Telegraph MCP Live Evidence — Day 9 (2026-12-27, Epoch 287)

- **Date (UTC):** `2026-12-27` (ninth consecutive distinct UTC day of paid Telegraph MCP usage: Dec 19–27, 2026)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Audit Scope:** Cross-builder Telegraph execution audit for Telegraph Cascade (verifying `ace`'s `#7039 osuwon-footing` directly through Telegraph, plus Countersign `#6763 countersign-enrich` live shared-infrastructure fingerprinting on `Woolworths Group`).
- **Total Spend (Day 9):** `$0.02` test USDC (`2 × 10,000 uUSDC` in Epoch `287`), cumulative MCP spend `$0.33` across **9 consecutive distinct UTC dates** (`2026-12-19` through `2026-12-27`)

## Paid Queries & Cryptographic Receipts

### 1. `osuwon-footing` (`#7039`, by `ace`) — Direct Telegraph Call (`GET /footing`)
- **Parameters:** `organisation = "Woolworths Group"`, `depth = 2`
- **Result returned through Telegraph:** `recognised = true`, `1` `relies_on_it` link + `13` `sells_to_it` links (`14` verified public bilateral links with primary source URLs, quotes, document dates, and `effect = "unknown"`).
- **Epoch:** `287` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xc349887c20e9088a3b97c729a3d558b970e5373e00e5704dda94cba2c106e074`
- **`signal_hash`:** `0xa2643762bab20d0cb46f7d4d29a2c54f11d2ef92866ad3092ff764451266d484`
- **Verify:** https://devnode.telegraphprotocol.com/engine/v1/signal/0xa2643762bab20d0cb46f7d4d29a2c54f11d2ef92866ad3092ff764451266d484

### 2. `countersign-enrich` (`#6763`) — `B2B_IDENTITY_ENRICHMENT_GENERAL`
- **Question:** `Enrich Woolworths Group corporate identity, website, headquarters, and observable shared SaaS/CDN dependencies in Australia.`
- **Result:** `company = "Woolworths Group"`, `legal_name = "WOOLWORTHS GROUP LIMITED"`, `domain = "woolworthsgroup.com.au"`, `lei = "QNWEWQBS7HP85QHXQL92"`, `headquarters = "Sydney, Australia"`, `industry = "retail"`, live DNS/HTTP shared infrastructure fingerprint (`Akamai` via `NS a6-66.akam.net.`, `Fastly` via `x-served-by: cache-sin-wsap440091-SIN`, `Google Workspace / Cloud` via TXT verification); `employee_count = null` (explicitly left null rather than guessed).
- **Epoch:** `287` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xe62c95b0c255f335660ada5e41234a8e1f76ac4991e2a15e02f6c34244687334`
- **`signal_hash`:** `0xb317dc739d2f1596ffd845298aefbf23d3ce79a6288af427cf68647c93d81771`
- **Verify:** https://devnode.telegraphprotocol.com/engine/v1/signal/0xb317dc739d2f1596ffd845298aefbf23d3ce79a6288af427cf68647c93d81771
