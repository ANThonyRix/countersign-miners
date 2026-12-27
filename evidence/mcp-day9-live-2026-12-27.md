# Telegraph MCP Live Evidence — Day 9 (2026-12-27, Epoch 287)

- **Date (UTC):** `2026-12-27` (ninth consecutive distinct UTC day of paid Telegraph MCP usage: Dec 19–27, 2026)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Audit Scope:** Cross-builder Telegraph execution audit for Telegraph Cascade — verifying `ace` (`#7039 osuwon-footing`), `Chrysolite494` (`#6895 chrysolite-aemo-nem-price` & `#7066 chrysolite-storm-fire-grid`), `MrNetwork / Truvian` (`#7052 truvian-asx-price`), and Countersign (`#6763 countersign-enrich`) live through Telegraph Protocol.
- **Total Spend (Day 9):** `$0.05` test USDC (`5 × 10,000 uUSDC` across Epochs `287` & `290`), cumulative MCP spend `$0.36` across **9 consecutive distinct UTC dates** (`2026-12-19` through `2026-12-27`)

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

### 3. `chrysolite-aemo-nem-price` (`#6895`, by `Chrysolite494`) — `GRID_POWER_PRICE_GENERAL`
- **Parameters:** `node_or_zone = "NSW1"`, `interval_start = "2026-12-27T12:00:00Z"`
- **Result (`5/5` canonical fields `ok`):** Official AEMO 5-minute NEM dispatch price for `NSW1` = `101.95953 AUD/MWh` (`66.4427 USD/MWh` at ECB rate), citing `PUBLIC_DISPATCHIS_202612272205_0000000556414807.zip`.
- **Epoch:** `290` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x993b9eae7f8b41cd2e0a36f30bc5d57060de0b5546c7b9d9af07918cab86da3b`
- **`signal_hash`:** `0x9d776c11966914e447999f018b1c07aa8eba922474ea38540d3e82a39aa30c23`
- **Verify:** https://devnode.telegraphprotocol.com/engine/v1/signal/0x9d776c11966914e447999f018b1c07aa8eba922474ea38540d3e82a39aa30c23

### 4. `chrysolite-storm-fire-grid` (`#7066`, by `Chrysolite494`) — `STORM_ALERT_GENERAL`
- **Parameters:** `location = "Sydney, NSW"`, `window_hours = 48`
- **Result (`6/6` canonical fields `ok`):** `risk_level = "LOW"` (`0.185`), `peak_gust_kmh = 54.2`, `precipitation_mm = 0`, `1` NSW RFS bushfire listed within 50 km (`WEDDERBURN RD, ST HELENS PARK`, 42.2 km away, 1.5 km from Kentlyn 66 kV substation; `damage_asserted: false`). Live/forecast-only — explicitly excluded in Replay mode.
- **Epoch:** `290` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x4cc02bceda93b7962a1156a8dc2c56f19257252eb2f90c81df3e41249be8cda1`
- **`signal_hash`:** `0x07dcc960801a96002fe9265688a33331d3b932e8805317e3aec34e8ec0d6237e`
- **Verify:** https://devnode.telegraphprotocol.com/engine/v1/signal/0x07dcc960801a96002fe9265688a33331d3b932e8805317e3aec34e8ec0d6237e

### 5. `truvian-asx-price` (`#7052`, by `MrNetwork / Truvian`) — `STOCK_PRICE_ASX_EQUITY`
- **Parameters:** `ticker = "WOW"` (Woolworths Group Limited)
- **Result (`1/1` canonical field `ok`):** `price_aud = 36.6` (median across 4 live feeds: ASX `36.60`, CNBC `36.60`, Yahoo Finance `36.60`, TradingView `36.60`; previous close `36.49`, `+0.30%`). Paired with zero-lookahead `/reaction` historical closes in Replay mode.
- **Epoch:** `290` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x4f558176cfde265131dd8594828e05e9a4e1d657767b2e9b37343ded0d3121ff`
- **`signal_hash`:** `0x1dea7f60e9ed724c788e2baebf2d13937933548536a1650d7cf692a133d6c631`
- **Verify:** https://devnode.telegraphprotocol.com/engine/v1/signal/0x1dea7f60e9ed724c788e2baebf2d13937933548536a1650d7cf692a133d6c631
