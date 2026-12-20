# Countersign Miners — Telegraph Protocol V2

Six independent, deterministic, primary-source **Telegraph Protocol V2 Miners** built for **Telegraph Hackathon Season II · Part 2** and hosted at [`https://countersign.ink/miners.html`](https://countersign.ink/miners.html).

Each Miner connects distinct authoritative public registries, central-bank APIs, government datasets, live TLS/NVD/AIS telemetry, or deterministic math engines — zero generic LLM wrappers, zero fabricated fields, explicit source provenance, and Telegraph V2 `intent_mapping`.

## Hosted Miners (6 Services · 13 Canonical Intents)

| Wave | Miner Slug | Canonical Intents | Class | Primary Authoritative Sources | YAML Manifest |
|---|---|---|---|---|---|
| 1 | `countersign-registry` | `CORPORATE_REGISTRY_LOOKUP_GENERAL`, `VENDOR_VERIFY_GENERAL` | judgment | GLEIF Global LEI (+ direct/ultimate parent), UK Companies House, US SEC EDGAR, EU Commission VIES VAT | `/miners/countersign-registry.yaml` |
| 1 | `countersign-sanctions` | `SANCTIONS_SCREENING_MATCH_GENERAL` | judgment | US OFAC SDN/ALT, US OFAC Consolidated Non-SDN, UK FCDO, UN Security Council (with wallet & Cyrillic matching) | `/miners/countersign-sanctions.yaml` |
| 1 | `countersign-reconcile` | `INVOICE_LEDGER_RECONCILE_GENERAL` | judgment | Deterministic zero-LLM three-way Invoice / PO / GRN reconciliation engine | `/miners/countersign-reconcile.yaml` |
| 2 | `countersign-fx` | `FX_NOW_EUR`, `FX_NOW_CAD`, `FX_NOW_SEK`, `CURRENCY_EXCHANGE_CONVERT` | **deterministic** | Cross-source median across ECB (Frankfurter), Bank of Canada Valet API, and Open ExchangeRate-API | `/miners/countersign-fx.yaml` |
| 2 | `countersign-netsec` | `SSL_VERIFICATION_CERT`, `CVE_LOOKUP_CVSS` | **deterministic + hybrid** | Live Node `tls` X.509 handshake + NIST NVD API v2, OSV.dev, CISA KEV, FIRST EPSS | `/miners/countersign-netsec.yaml` |
| 2 | `countersign-maritime` | `VESSEL_TELEMETRY_VERIFY_GENERAL`, `LIVE_PORT_CONGESTION_GENERAL`, `SHIPMENT_DELAY_RISK_GENERAL` | judgment | Fintraffic Digitraffic AIS & Portnet + Open-Meteo Marine & coastal wind telemetry across 27 global ports | `/miners/countersign-maritime.yaml` |

## Telegraph MCP Baseline Evidence

Before building Wave 1, we ran three real paid Mission 16 queries through `@telegraphprotocol/telegraph-protocol-mcp` (Epoch 227, `$0.03` total via Anjoman escrow). Full receipts and signal hashes are archived in [`evidence/mcp-mission-16-baseline.md`](evidence/mcp-mission-16-baseline.md) and [`evidence/mcp-mission-16-baseline-2026-12-19.json`](evidence/mcp-mission-16-baseline-2026-12-19.json).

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
- Upstream datasets: GLEIF Global LEI (CC0), UK Companies House (Open Government Licence v3.0), US SEC EDGAR (Public Domain), EU VIES, US OFAC SDN & Consolidated Non-SDN (Public Domain), UK FCDO (OGL v3.0), UN Security Council Consolidated List, ECB / Frankfurter, Bank of Canada Valet, NIST NVD, OSV.dev, CISA KEV, FIRST EPSS, Fintraffic Digitraffic Marine (CC BY 4.0), Open-Meteo Marine (CC BY 4.0).
