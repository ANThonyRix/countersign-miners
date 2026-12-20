# Telegraph MCP Live Evidence — Day 2 (2026-12-20, Epoch 234)

- **Date (UTC):** `2026-12-20` (second distinct UTC day of paid Telegraph MCP usage; Day 1 baseline was `2026-12-19`, Epoch 227)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_account`, `telegraph_find_miners`, `telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Target Active Miner:** `countersign-fx` (`registrationId: 6594`, `https://countersign.ink/miners/countersign-fx.yaml`)
- **Total Spend (Day 2):** `$0.03` test USDC (`3 × 10,000 uUSDC`), cumulative MCP spend `$0.06` across 2 distinct UTC dates

## Paid Queries & Cryptographic Receipts

### 1. `FX_NOW_EUR` — USD/EUR Central-Bank Reference Rate
- **Question:** `What is the current USD to EUR exchange rate from official central bank feeds?`
- **Result:** `rate = 0.934918` (`field_status.rate = ok`, median across ECB Frankfurter `0.93423` and Open ExchangeRate-API `0.935605`, spread `14.71 bps`, `as_of: 2026-12-18`)
- **Epoch:** `234` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x23e943146209dfa6216296071e36ca87a4871a4a4d7f994b15bf12a8e27390d2`
- **`signal_hash`:** `0x0985160ef73af616f711ba9fe34ae9016f3029b559c86f46bda66412713b0a20`

### 2. `FX_NOW_CAD` — USD/CAD Multi-Source Central-Bank Rate
- **Question:** `What is the latest official USD to CAD exchange rate?`
- **Result:** `rate = 1.4426` (`field_status.rate = ok`, median across 3 sources: ECB Frankfurter `1.4437`, Bank of Canada Valet API `1.4426`, Open ExchangeRate-API `1.44251`, spread `8.25 bps`, `as_of: 2026-12-18`)
- **Epoch:** `234` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xabf67a9870aae303a531477c2c729a33959afc3b615f1db66975299df37f9326`
- **`signal_hash`:** `0xea19095a1952c5030452e3c98019aa397c24452e2aaf3297971de34be0adbbee`

### 3. `CURRENCY_EXCHANGE_CONVERT` — Cross-Border Invoice Conversion (`18,600 EUR -> USD`)
- **Question:** `Convert 18600 EUR to USD using official central-bank reference rates.`
- **Result:** `converted_amount = 19894.91` (`field_status.converted_amount = ok`, `1 EUR = 1.069619 USD` across ECB Frankfurter and Open ExchangeRate-API, `as_of: 2026-12-18`)
- **Epoch:** `234` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xe2171507bf832c7e638d5850c8dc3e6a4d9d09ec47dbb5d891ef7b2e5aba8346`
- **`signal_hash`:** `0x8a8cbfef91c94c0afd6c6fb4fb81faa1a800ff3c67c9fa820d24160ea783df18`

## Track 2 — Evaluation Pool Material Admitted Summary (Zero Raw Rows Published)

Uploaded privately via `https://anjoman.ai/dashboard/eval` under submitter `0x56c9157c675ecb6c5c263adeb9656bd121002574` (`48 / 48` admitted on `devnode.telegraphprotocol.com`, `0` rejected, scheduled to freeze into `eligible` at Epoch 235):

- `CORPORATE_REGISTRY_LOOKUP_GENERAL`: `14` attested `preference_pair` rows (live GLEIF parent LEIs + realistic subsidiary-confusion traps)
- `INVOICE_LEDGER_RECONCILE_GENERAL`: `15` attested `preference_pair` rows (three-way match edge cases: damaged units, VAT proration, FOB freight, credit notes, weight tolerances, duplicate billing)
- `SHIPMENT_DELAY_RISK_GENERAL`: `15` attested `preference_pair` rows (Red Sea/Panama corridor exposure, gale crane cutoffs, IMDG/UFLPA/container-mismatch holds)
- `FX_NOW_CAD`: `2` `truth_source` YAML descriptors (Bank of Canada Valet API + Frankfurter ECB)
- `FX_NOW_EUR`: `1` `truth_source` YAML descriptor (Frankfurter ECB)
- `FX_NOW_SEK`: `1` `truth_source` YAML descriptor (Frankfurter ECB)
