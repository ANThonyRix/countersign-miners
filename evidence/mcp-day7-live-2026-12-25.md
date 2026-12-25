# Telegraph MCP Live Evidence — Day 7 (2026-12-25, Epoch 271)

- **Date (UTC):** `2026-12-25` (seventh consecutive distinct UTC day of paid Telegraph MCP usage: Dec 19–25, 2026)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Cross-Builder Verification:** Confirmed Go Hard Sensei's `#7040` (`sensei-disruption-cost`) fix over Telegraph returning full 24h / 7d / 30d `providers[].by_length` table from JSON passed inside the `"contract"` field.
- **Total Spend (Day 7):** `$0.01` test USDC (`10,000 uUSDC`), cumulative MCP spend `$0.28` across 7 consecutive UTC dates (`2026-12-19` through `2026-12-25`)

## Paid Query & Cryptographic Receipt

### 1. `sensei-disruption-cost` (`#7040`, by Go Hard Sensei) — `POST /disruption-cost`
- **Payload (`contract`):** Hypothetical multi-duration JSON payload (`AUD 100,000` monthly fee, `99.5%` uptime, `5%` per 24h capped at `25%`, termination `> 72h`, `lasts_hours: [24, 168, 720]`).
- **Result:** `verdict = "Non-compliant"`, `missing = []`, full `providers[].by_length` table returned directly through Telegraph:
  - `24 hours`: `AUD 5,000` owed, `cap_reached = false`, `can_terminate = false`
  - `7 days`: `AUD 25,000` owed, `cap_reached = true`, `can_terminate = true`
  - `30 days`: `AUD 25,000` owed, `cap_reached = true`, `can_terminate = true`
- **Epoch:** `271` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xc896ad839d1fc771b2104a2d26db37c8aa030ab560d5e10456751821bb4f585c`
- **`signal_hash`:** `0xd3ce23e3c6230b609b444122b2b88c1a2c0df21c75f9f33c3181addf53c9884d`

## Reciprocal Third-Party Verification (External Builder Paid Call to Countersign)

### 2. `countersign-maritime` (`#6596`, called by Go Hard Sensei / [Knock-on](https://34-153-169-35.sslip.io/)) — `SHIPMENT_DELAY_RISK_GENERAL`
- **Caller:** Go Hard Sensei (author of `#6893 sensei-contract-triggers`, `#7040 sensei-disruption-cost`, and **Knock-on**; explicitly approved citing his test and Knock-on in our repo and submission).
- **Query:** `Cold-chain container shipment from Singapore (SGSIN) to Port of Melbourne (AUMEL) and Port Botany Sydney (AUSYD) for Woolworths Group, tight 48h delivery window`
- **Result returned through Telegraph:** `risk_level = "severe"`, `delay_probability = 0.78` (`78%`), estimated wait `36h` at Sydney / Port Botany (`AUSYD`), `8h` at Melbourne (`AUMEL`), `3h` at Singapore (`SGSIN`) — corroborated independently by Go Hard Sensei against live Sydney strong-wind and hazardous-surf conditions on `2026-12-25`.
- **Third-Party `receipt_hash`:** `0xb0650bccf53de5517ae852357fa9def948fe33209308f1c94837eaa4022c3776`

