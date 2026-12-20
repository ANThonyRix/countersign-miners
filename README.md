# Countersign Miners — Telegraph Protocol V2

Ten independent, deterministic, primary-source **Telegraph Protocol V2 Miners** built for **Telegraph Hackathon Season II · Part 2** and hosted at [`https://countersign.ink/miners.html`](https://countersign.ink/miners.html).

Each Miner connects distinct authoritative public registries, scientific/biomedical indexes, SEC/FDA filings, World Bank statistics, central-bank APIs, dual-resolver DoH DNS, live TLS/NVD/AIS telemetry, or deterministic math engines — zero generic LLM wrappers, zero fabricated fields, explicit source provenance, and Telegraph V2 `intent_mapping`.

## Hosted Miners (10 Services · 18 Canonical Intents)

| Wave | Miner Slug | Canonical Intents | Class | Primary Authoritative Sources | YAML Manifest |
|---|---|---|---|---|---|
| 1 | `countersign-registry` | `CORPORATE_REGISTRY_LOOKUP_GENERAL`, `VENDOR_VERIFY_GENERAL` | judgment | GLEIF Global LEI (+ direct/ultimate parent), UK Companies House, US SEC EDGAR, EU Commission VIES VAT | `/miners/countersign-registry.yaml` |
| 1 | `countersign-sanctions` | `SANCTIONS_SCREENING_MATCH_GENERAL` | judgment | US OFAC SDN/ALT, US OFAC Consolidated Non-SDN, UK FCDO, UN Security Council (with wallet & Cyrillic matching) | `/miners/countersign-sanctions.yaml` |
| 1 | `countersign-reconcile` | `INVOICE_LEDGER_RECONCILE_GENERAL` | judgment | Deterministic zero-LLM three-way Invoice / PO / GRN reconciliation engine | `/miners/countersign-reconcile.yaml` |
| 2 | `countersign-fx` | `FX_NOW_EUR`, `FX_NOW_CAD`, `FX_NOW_SEK`, `CURRENCY_EXCHANGE_CONVERT` | **deterministic** | Cross-source median across ECB (Frankfurter), Bank of Canada Valet API, and Open ExchangeRate-API | `/miners/countersign-fx.yaml` |
| 2 | `countersign-netsec` | `SSL_VERIFICATION_CERT`, `CVE_LOOKUP_CVSS` | **deterministic + hybrid** | Live Node `tls` X.509 handshake + NIST NVD API v2, OSV.dev, CISA KEV, FIRST EPSS | `/miners/countersign-netsec.yaml` |
| 2 | `countersign-maritime` | `VESSEL_TELEMETRY_VERIFY_GENERAL`, `LIVE_PORT_CONGESTION_GENERAL`, `SHIPMENT_DELAY_RISK_GENERAL` | judgment | Fintraffic Digitraffic AIS & Portnet + Open-Meteo Marine & coastal wind telemetry across 27 global ports | `/miners/countersign-maritime.yaml` |
| 3 | `countersign-biomed` | `ACADEMIC_SEARCH_GENERAL` | judgment | Europe PMC (PubMed/PMC), OpenAlex (250M+ scholarly works), ClinicalTrials.gov API v2 (Missions 17 & 18) | `/miners/countersign-biomed.yaml` |
| 3 | `countersign-filings` | `REGULATORY_FILING_MONITOR_GENERAL` | judgment | US SEC EDGAR Submissions API (10-K/10-Q/8-K accession URLs) + US OpenFDA Drug Labeling & Recalls (Missions 16 & 17) | `/miners/countersign-filings.yaml` |
| 3 | `countersign-macro` | `MACRO_ECONOMIC_INDICATOR_GENERAL` | judgment | World Bank Open Data API v2 (`SL.UEM.TOTL.ZS`, `FP.CPI.TOTL.ZG`, `NY.GDP.MKTP.KD.ZG`, `FR.INR.RINR`) (Missions 16 & 18) | `/miners/countersign-macro.yaml` |
| 3 | `countersign-dns` | `DNS_RECORD_LOOKUP_GENERAL`, `EMAIL_SECURITY_GENERAL` | judgment (exact bool) | Dual-resolver DoH (Cloudflare 1.1.1.1 + Google 8.8.8.8) authoritative DNS + live MX/SPF/DMARC posture audit | `/miners/countersign-dns.yaml` |

## Telegraph MCP Live Evidence

- **Day 1 Baseline (2026-12-19, Epoch 227, `$0.03`):** Three paid Mission 16 queries documenting single-list sanctions and LLM reconciliation bugs — [`evidence/mcp-mission-16-baseline.md`](evidence/mcp-mission-16-baseline.md) and [`evidence/mcp-mission-16-baseline-2026-12-19.json`](evidence/mcp-mission-16-baseline-2026-12-19.json).
- **Day 2 Live Miner Calls (2026-12-20, Epoch 234, `$0.03`):** Three paid `telegraph_ask_miner` calls against active `countersign-fx` (`#6594`) plus 48/48 admitted Track 2 Evaluation Pool Material summary — [`evidence/mcp-day2-live-2026-12-20.md`](evidence/mcp-day2-live-2026-12-20.md).

## Quickstart & Reproduction

Requires Node.js 20.18+ (tested on Node 22 & Node 24).

```bash
npm install
npm run typecheck
npm run yaml:hash          # validates all 6 V2 YAML manifests and prints SHA-256 hashes
npm test                   # runs unit + HTTP integration tests
npm run sync:sanctions     # downloads official OFAC SDN, OFAC Non-SDN, UK FCDO, UN SC lists
npm start                  # starts the miner server on http://127.0.0.1:4403
```

## Licensing & Data Provenance

- Code: MIT License (`LICENSE`).
- Upstream datasets: GLEIF Global LEI (CC0), UK Companies House (Open Government Licence v3.0), US SEC EDGAR (Public Domain), EU VIES, US OFAC SDN & Consolidated Non-SDN (Public Domain), UK FCDO (OGL v3.0), UN Security Council Consolidated List, ECB / Frankfurter, Bank of Canada Valet, NIST NVD, OSV.dev, CISA KEV, FIRST EPSS, Fintraffic Digitraffic Marine (CC BY 4.0), Open-Meteo Marine (CC BY 4.0), Europe PMC (EMBL-EBI), OpenAlex (CC0), ClinicalTrials.gov (NLM/NIH Public Domain), US OpenFDA (Public Domain), World Bank Open Data (CC BY 4.0), Cloudflare DoH & Google Public DNS DoH.
