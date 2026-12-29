# Countersign Miners & Telegraph Cascade Desk — Telegraph Protocol V2

Fifteen independent, deterministic, primary-source **Telegraph Protocol V2 Miners** (26 canonical intents — **`15/15 ACTIVE/LIVE`**, `58/61` = `95.1%` on graded `devnode` validations) plus the live **6-builder Supply-Chain & Logistics Propagation Desk** (including plain-language **Reverse Situation Discovery**) built for **Telegraph Hackathon Season II · Part 2** and **Telegraph Cascade**.

- **Live Cascade Propagation Desk:** [`https://countersign.ink/cascade.html`](https://countersign.ink/cascade.html)
- **Live Miners Workbench (`15/15 LIVE` + 1080p Demo Video):** [`https://countersign.ink/miners.html`](https://countersign.ink/miners.html)
- **3-Level / 13-Requirement Commercial Audit Report:** [`evidence/cascade-audit-13-requirements.md`](evidence/cascade-audit-13-requirements.md)

Each Miner connects authoritative public registries, scientific/biomedical indexes, SEC/Federal Register/FDA filings, World Bank statistics, central-bank APIs, dual-resolver DoH DNS, live TLS/uptime/API health probes, multi-feed threat intelligence, Replay-safe global/Australian incident news, B2B SaaS/CDN infrastructure fingerprinting, Baltic AIS & 36-port (including 9 Australian SOCI) marine telemetry, or cross-builder supply-chain propagation — zero generic LLM wrappers, zero fabricated fields, explicit source provenance, and Telegraph V2 `intent_mapping`.

## Hosted Miners (`15/15 LIVE` · 26 Canonical Intents)

| ID | Wave | Miner Slug | Canonical Intents | Graded Score | Primary Authoritative Sources |
|---|---|---|---|---|---|
| `#6515` | 1 | `countersign-registry` | `CORPORATE_REGISTRY_LOOKUP_GENERAL`, `VENDOR_VERIFY_GENERAL` | **5/5** | GLEIF Global LEI (+ direct/ultimate parent), UK Companies House, US SEC EDGAR, EU VIES VAT |
| `#6516` | 1 | `countersign-sanctions` | `SANCTIONS_SCREENING_MATCH_GENERAL` | **4/4** | US OFAC SDN/ALT, US OFAC Consolidated Non-SDN, UK FCDO, UN Security Council (wallet & Cyrillic matching) |
| `#6517` | 1 | `countersign-reconcile` | `INVOICE_LEDGER_RECONCILE_GENERAL` | **4/4** | Deterministic zero-LLM three-way Invoice / PO / GRN reconciliation engine |
| `#6594` | 2 | `countersign-fx` | `FX_NOW_EUR`, `FX_NOW_CAD`, `FX_NOW_SEK`, `CURRENCY_EXCHANGE_CONVERT` | **6/6** | Cross-source median across ECB (Frankfurter), Bank of Canada Valet API, and Open ExchangeRate-API |
| `#6595` | 2 | `countersign-netsec` | `SSL_VERIFICATION_CERT` | **2/2** | Live Node `tls` X.509 handshake (+ auxiliary NVD/MITRE/OSV/KEV/EPSS endpoint) |
| `#6596` | 2 | `countersign-maritime` | `VESSEL_TELEMETRY_VERIFY_GENERAL`, `LIVE_PORT_CONGESTION_GENERAL`, `SHIPMENT_DELAY_RISK_GENERAL` | **3/3** | Fintraffic Digitraffic AIS & Portnet + Open-Meteo Marine across 36 global/Australian ports (incl. 9 Australian SOCI ports) |
| `#6632` | 3 | `countersign-biomed` | `ACADEMIC_SEARCH_GENERAL` | **5/5** | Europe PMC (PubMed/PMC), OpenAlex (250M+ works), ClinicalTrials.gov API v2 (Missions 17 & 18) |
| `#6633` | 3 | `countersign-filings` | `REGULATORY_FILING_MONITOR_GENERAL` | **4/5** | US SEC EDGAR Submissions API + US Federal Register API + OpenFDA (Missions 16 & 17) |
| `#6634` | 3 | `countersign-macro` | `MACRO_ECONOMIC_INDICATOR_GENERAL` | **4/5** | World Bank Open Data API v2 (`SL.UEM.TOTL.ZS`, `FP.CPI.TOTL.ZG`, `NY.GDP.MKTP.KD.ZG`, `FR.INR.RINR`) |
| `#6635` | 3 | `countersign-dns` | `DNS_RECORD_LOOKUP_GENERAL`, `EMAIL_SECURITY_GENERAL` | **4/4** | Dual-resolver DoH (Cloudflare 1.1.1.1 + Google 8.8.8.8) authoritative DNS + MX/SPF/DMARC posture |
| `#6760` | 4 | `countersign-uptime` | `SERVER_UPTIME_MONITOR_GENERAL`, `API_HEALTH_CHECK_GENERAL` | **10/10** | Direct DNS + TLS + HTTP/HTTPS availability probes & REST/JSON health checks with strict SSRF guards |
| `#6761` | 4 | `countersign-threat` | `THREAT_INTELLIGENCE_INDICATOR`, `URL_SCAN_VERDICT`, `THREAT_IP_REPUTATION_GENERAL` | **7/7** | Abuse.ch Feodo, CINSscore, Emerging Threats, OpenPhish, Phishing Army, Tor Exit List, Spamhaus DoH, CISA KEV, RDAP |
| `#6762` | 4 | `countersign-intel` | `NEWS_HEADLINES_GENERAL` | `ACTIVE` | Bing News RSS, BBC, The Guardian AU/Tech, ABC News AU, BleepingComputer, Hacker News (Replay-safe `as_of`) |
| `#6763` | 4 | `countersign-enrich` | `B2B_IDENTITY_ENRICHMENT_GENERAL` | **3/4** | Wikidata + GLEIF LEI + Wikipedia + live DNS/HTTP shared SaaS & CDN dependency fingerprinting |
| `#7057` | 5 | `countersign-supply-chain` | `SHIPMENT_DELAY_RISK_GENERAL` | `ACTIVE` | Cross-builder Supply-Chain & Logistics Propagation Engine (`Best/Baseline/Worst`, `Live/Detonate/Replay`, `My Footprint`, `Reverse Situation Discovery`) |

## Live 6-Builder Telegraph Cascade Integrations & Community PRs

### On [`https://countersign.ink/cascade.html`](https://countersign.ink/cascade.html) (12 Verified Telegraph Receipts Across 5 Builders)
- **`ace` (`osuwon-footing` `#7039`):** Consumes live `result.relies_on_it`, `result.sells_to_it` (`effect: "unknown"` preserved verbatim), and `result.operates_at` (`as of 2022`, kept strictly separate from supplier links — populated from 12 CC BY 4.0 Productivity Commission AU port records + 4 GLEIF LEIs we verified together). Verified over Telegraph (`Epoch 287`, `0xc349…e074`). Credited in [`ace-coderr/osuwon`](https://github.com/ace-coderr/osuwon#readme).
- **`Go Hard Sensei` (`#6893`, `#7040`, [Knock-on](https://34-153-169-35.sslip.io/)):** Live `24h / 7d / 30d` contractual disruption-cost table (`Epoch 271`, `0xc896…585c`) plus zero-lookahead **Replay** timeline from Knock-on's open `incident.json`. Reciprocal third-party paid call to our `#6596` (`0xb065…3776`) is displayed live on Knock-on with credit to Countersign.
- **`Chrysolite494` (`#6895` `chrysolite-aemo-nem-price`, `/api/aemo-exposure`, & `#7066` `chrysolite-storm-fire-grid`):** Live and historical Replay 3-hour NEM state spot-price windows (`interval_start = as_of - 3h`, `window_hours = 3`, aligned to end-of-day `Australia/Sydney` AEDT/AEST, `supply_lost: null`), plus live-only 48h storm and NSW RFS bushfire-to-power-asset proximity (`#7066`, `damage_asserted: false`, strictly excluded in Replay). Both `#6895` (`0x993b…da3b`) and `#7066` (`0x4cc0…cda1`) verified over Telegraph (`Epoch 290`). Credited first in [`investor567768/telegraph-provider`](https://github.com/investor567768/telegraph-provider#readme).
- **`MrNetwork / Truvian` (`#7052` `truvian-asx-price` & `#7068` `truvian-url-verdict`):** Live 4-feed median ASX quotes (`WOW`, `WES`, `NAB`) + zero-lookahead Replay closes (`/reaction`), plus `#7068 /deps/shared` shared-vendor overlap (`0x7561…d270`), `#7052 /io/scenarios` ABS 2023–24 Input-Output Best/Baseline/Worst multipliers (`0xeb31…62d5`), and `#7052 /soci/classify` conditional SOCI Act regimes (`0xe745…755e`) — all verified over Telegraph (`Epochs 290 & 301`). Credited in Truvian's README.
- **`RitaCryptoTips` ([AdversarialEval Cascade](https://adversarialeval.vercel.app/cascade) — *My Footprint*):** Reciprocal `#6596` integration; updated non-Baltic ports to return explicit `vessels_waiting: null` and `wait_hours_basis` per her review.
- **`Countersign` (`#7057`, `#6596`, `#6515`, `#6763`, `#6762`):** Australian SOCI critical ports, GLEIF parent chains, shared SaaS/CDN fingerprinting, `Best/Baseline/Worst` scenario controls, `My Footprint` state/sector exposure, and bidirectional plain-language **Reverse Situation Discovery** (`POST /api/miners/countersign-supply-chain/situation`) with editable assumptions and provider consensus/uncertainty table.

### Merged & Open PRs in Community [`ace-coderr/telegraph-cascade`](https://github.com/ace-coderr/telegraph-cascade)
- **Merged [PR #3](https://github.com/ace-coderr/telegraph-cascade/pull/3)** (`2026-12-27`): Wired `#6763 countersign-enrich` into My Footprint shared SaaS/CDN checks inside the shared Telegraph budget.
- **Merged [PR #30](https://github.com/ace-coderr/telegraph-cascade/pull/30)** (`2026-12-29`): Wired `#6762 countersign-intel` into My situation for named providers outside saved maps.
- **Open [PR #38](https://github.com/ace-coderr/telegraph-cascade/pull/38)** (`2026-12-29`): Sources & receipts UX upgrade (plain receipt summaries, intent mismatch notes, plain provider names, no-receipts explanation).

## Telegraph MCP Live Evidence (`11 Consecutive UTC Days` · `$0.42` · `15/15` LIVE + 4 Partner Builders Covered)

- **Day 1 (2026-12-19, Epoch 227, `$0.03`):** Baseline Mission 16 queries — [`evidence/mcp-mission-16-baseline.md`](evidence/mcp-mission-16-baseline.md)
- **Day 2 (2026-12-20, Epoch 234, `$0.03`):** `#6594 countersign-fx` + 48/48 admitted Track 2 Eval Pool — [`evidence/mcp-day2-live-2026-12-20.md`](evidence/mcp-day2-live-2026-12-20.md)
- **Day 3 (2026-12-21, Epoch 241, `$0.06`):** `#6515`, `#6516`, `#6517`, `#6595`, `#6632`, `#6634` — [`evidence/mcp-day3-live-2026-12-21.md`](evidence/mcp-day3-live-2026-12-21.md)
- **Day 4 (2026-12-22, Epoch 249, `$0.05`):** `#6760`, `#6763`, `#6635`, `#6633`, `#6596` — [`evidence/mcp-day4-live-2026-12-22.md`](evidence/mcp-day4-live-2026-12-22.md)
- **Day 5 (2026-12-23, Epoch 256, `$0.04`):** `#6761` (3 intents) + `#6596` Melbourne `AUMEL` — [`evidence/mcp-day5-live-2026-12-23.md`](evidence/mcp-day5-live-2026-12-23.md)
- **Day 6 (2026-12-24, Epochs 263 & 265, `$0.06`):** `#6762`, `#6515` (Woolworths LEI), `#6596` (`SGSIN -> AUMEL`), plus cross-builder calls to Go Hard Sensei `#6893` & `#7040` — [`evidence/mcp-day6-live-2026-12-24.md`](evidence/mcp-day6-live-2026-12-24.md)
- **Day 7 (2026-12-25, Epoch 271, `$0.01`):** Confirmed `#7040` fix over Telegraph + reciprocal third-party `#6596` receipt from Go Hard Sensei (`0xb065…3776`) — [`evidence/mcp-day7-live-2026-12-25.md`](evidence/mcp-day7-live-2026-12-25.md)
- **Day 8 (2026-12-26, Epochs 280 & 281, `$0.03`):** `#6596` (`4/4 ok`), `#6632` (`5/5 ok`), and `#7057 countersign-supply-chain` (`4/4 ok`, completing **15/15 LIVE** coverage) — [`evidence/mcp-day8-live-2026-12-26.md`](evidence/mcp-day8-live-2026-12-26.md)
- **Day 9 (2026-12-27, Epochs 287 & 290, `$0.05`):** Cross-builder paid Telegraph calls to `ace` `#7039`, `Chrysolite494` `#6895` (`5/5 ok`) & `#7066` (`6/6 ok`), `MrNetwork / Truvian` `#7052` (`1/1 ok`), plus `#6763 countersign-enrich` — [`evidence/mcp-day9-live-2026-12-27.md`](evidence/mcp-day9-live-2026-12-27.md)
- **Day 10 (2026-12-28, Epoch 293, `$0.03`):** `#7057` (`DP World Australia`, `4/4 ok`), `#6763` (`bunnings.com.au`, `5/5 ok`), and `#6596` (`AUSYD`) — [`evidence/mcp-day10-live-2026-12-28.md`](evidence/mcp-day10-live-2026-12-28.md)
- **Day 11 (2026-12-29, Epoch 301, `$0.03`):** Cross-builder paid Telegraph calls to `MrNetwork / Truvian` `#7068 /deps/shared`, `#7052 /io/scenarios`, and `#7052 /soci/classify` — [`evidence/mcp-day11-live-2026-12-29.md`](evidence/mcp-day11-live-2026-12-29.md)

## Track 2 & Track 3 Contributions (Season II · Part 2)

- **Evaluation Pool Material (Track 2):** `~99` admitted rows across 11 canonical intents uploaded privately via `https://anjoman.ai/dashboard/eval` (zero raw rows published in this repository to preserve evaluation integrity).
- **Smart Contract Security (Track 3):** Audited `telegraphprotocol/telegraph-contracts` (`contracts/evm/**`); 3 privately reported GHSA advisories confirmed and fixed in `season2-part2-fix1` (`8162ff3`): `GHSA-xrjw-x7cm-pgmq`, `GHSA-rvg7-4wgf-g8p7`, and `GHSA-gr27-ggmj-pgh6`.

## Quickstart & Reproduction

Requires Node.js 20.18+ (tested on Node 22 & Node 24).

```bash
npm install
npm run typecheck
npm run yaml:hash          # validates all 15 V2 YAML manifests and prints SHA-256 hashes
npm test                   # runs all 37 unit + HTTP integration tests
npm run sync:sanctions     # downloads official OFAC SDN, OFAC Non-SDN, UK FCDO, UN SC lists
npm start                  # starts the miner server on http://127.0.0.1:4403
```

## Licensing & Data Provenance

- **Code:** **MIT License** ([`LICENSE`](LICENSE)) — explicitly permits commercial deployment, modification, and derivative integration.
- **Upstream datasets:** GLEIF Global LEI (CC0), UK Companies House (OGL v3.0), US SEC EDGAR (Public Domain), EU VIES, US OFAC SDN & Consolidated Non-SDN (Public Domain), UK FCDO (OGL v3.0), UN Security Council Consolidated List, Australian Productivity Commission Inquiry Report No. 99 (CC BY 4.0), ECB / Frankfurter, Bank of Canada Valet, NIST NVD, OSV.dev, CISA KEV, FIRST EPSS, Fintraffic Digitraffic Marine (CC BY 4.0), Open-Meteo Marine (CC BY 4.0), Europe PMC, OpenAlex (CC0), ClinicalTrials.gov (Public Domain), US OpenFDA (Public Domain), World Bank Open Data (CC BY 4.0), Cloudflare DoH & Google Public DNS DoH, plus live partner intelligence from `ace`, `Go Hard Sensei`, `Chrysolite494`, and `MrNetwork / Truvian`.
