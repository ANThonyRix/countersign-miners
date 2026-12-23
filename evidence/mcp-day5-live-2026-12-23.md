# Telegraph MCP Live Evidence — Day 5 (2026-12-23, Epoch 256)

- **Date (UTC):** `2026-12-23` (fifth distinct UTC day of paid Telegraph MCP usage; Day 1 `2026-12-19` Epoch 227, Day 2 `2026-12-20` Epoch 234, Day 3 `2026-12-21` Epoch 241, Day 4 `2026-12-22` Epoch 249)
- **Tool:** Official `@telegraphprotocol/telegraph-protocol-mcp` (`telegraph_ask_miner`)
- **Anjoman Payer Address:** `0x56c9157c675ecb6c5c263adeb9656bd121002574`
- **Miner Owner / `feeAddress`:** `0x8b1e102902cc4bbDBb76274569ccf9E0828F1eF7`
- **Target Active Miners Tested (completing 13/13 LIVE miner MCP receipt coverage):** newly activated `countersign-threat` (`6761` across all 3 threat/URL/IP intents) plus upgraded Australian port coverage on `countersign-maritime` (`6596` — Port of Melbourne `AUMEL`)
- **Missions & Commercial Initiatives Covered:** Telegraph Cascade (Australian Enterprise Cyber-Impact & Supply-Chain/Port Disruption Intelligence), Mission 14 (Security), Mission 08 (Commodities)
- **Total Spend (Day 5):** `$0.04` test USDC (`4 × 10,000 uUSDC`), cumulative MCP spend `$0.21` across 5 distinct UTC dates (`2026-12-19`, `2026-12-20`, `2026-12-21`, `2026-12-22`, `2026-12-23`)

## Paid Queries & Cryptographic Receipts

### 1. `countersign-threat` (`#6761`) — `THREAT_INTELLIGENCE_INDICATOR`
- **Question:** `Assess threat intelligence indicator 185.220.101.4 across active threat feeds and DNSBLs.`
- **Result:** `malicious = true` (`field_status.malicious = ok`), `risk_level = "medium"`, `risk_score = 45`, `is_tor_exit = true`, checked across Feodo Tracker, CINSscore, Emerging Threats, Tor Bulk Exit List, OpenPhish, and Phishing Army (`confidence = 0.96`).
- **Epoch:** `256` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xe0ed4900a9eac22e8d33152bf9c8ecf575d3ebd5b1504c0c88a0bb6e62ab60fd`
- **`signal_hash`:** `0x20d833e1f6e4c213f634fee0e6a8909c8a5a206b71ea68e712a26af56efd2f5b`

### 2. `countersign-threat` (`#6761`) — `URL_SCAN_VERDICT`
- **Question:** `Scan https://countersign.ink/miners.html for phishing or malware verdict and risk score.`
- **Result:** `safe = true` (`field_status.safe = ok`), `verdict = "safe"`, `risk_score = 0`, `https = true`, `dns_resolves = true`, zero matches in OpenPhish, Phishing Army, or Spamhaus DBL (`confidence = 0.96`).
- **Epoch:** `256` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0xeb85f86bb8f7eff9fa258a524f6626697b916bbd337dd2305e01d526fbfb7736`
- **`signal_hash`:** `0xecb88d0226e72961644d21fb257174d3430a66016f328b13443b7691855e5363`

### 3. `countersign-threat` (`#6761`) — `THREAT_IP_REPUTATION_GENERAL`
- **Question:** `Check IP reputation, risk score, and threat feed matches for 185.220.101.4.`
- **Result:** `malicious = true`, `risk_level = "medium"`, `risk_score = 45`, `tor_exit = true`, `matched_feeds = ["Tor Project Bulk Exit List"]`, `rdap_org = "ARTIKEL10-MNT"`, `rdap_country = "DE"`, `confidence = 0.96`.
- **Epoch:** `256` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x84a9ee99e27d8feda4724e27c360e936e518907d42d3e4bd8adb3f3b7cb8687c`
- **`signal_hash`:** `0x6cc01808538fc6ffa9507685b3acb37db1f4c3745f5f88243ee2057dec360907`

### 4. `countersign-maritime` (`#6596`) — `LIVE_PORT_CONGESTION_GENERAL` (New Australian Port Coverage)
- **Question:** `Check live port congestion, wait hours, and marine weather conditions for the Port of Melbourne (AUMEL), Australia.`
- **Result:** `port = "Melbourne"`, `locode = "AUMEL"`, `state = "VIC"`, `congestion_level = "high"`, `wait_hours = 18`, live Open-Meteo marine conditions (`wave_height_m = 1.9`, `wind_speed_kmh = 55.5`, `wind_gusts_kmh = 79.6`), `soci_critical_infrastructure = true`, `stevedores = ["DP World Australia", "Patrick Terminals", "Victoria International Container Terminal (VICT)"]`; all 5/5 canonical intent fields `ok`.
- **Epoch:** `256` (`rail: escrow`, `settlement: epoch`, `amount_uusdc: 10000`)
- **`receipt_hash`:** `0x5601194eea2b09a606b020e53e6f5bedec394f268533358dfba726d94800cb5b`
- **`signal_hash`:** `0xb2ed090cf1656b9f8fc76db1789f22e0caa2a6c061905ed57d73ce7dcec9a366`
