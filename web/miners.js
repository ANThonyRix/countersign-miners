const MINERS = [
  {
    slug: "countersign-registry",
    name: "Countersign Multi-Register Corporate & VAT Verifier",
    shortTitle: "GLEIF LEI + parent chain, UK Companies House, US SEC EDGAR, live EU VIES VAT",
    description: "Authoritative corporate registration lookup and live European Commission VIES VAT validation. Returns legal entity IDs, active status, parent/ultimate-parent ownership, and disambiguation caveats.",
    intents: ["CORPORATE_REGISTRY_LOOKUP_GENERAL", "VENDOR_VERIFY_GENERAL"],
    endpoints: [
      {
        id: "lookup",
        method: "GET",
        path: "/api/miners/countersign-registry/lookup",
        intent: "CORPORATE_REGISTRY_LOOKUP_GENERAL",
        fields: [
          { name: "company", label: "Company name, LEI, or UK number", type: "text", required: true, placeholder: "Schaeffler AG" },
          { name: "jurisdiction", label: "Jurisdiction (country or ISO-2)", type: "text", required: false, placeholder: "Germany" },
        ],
        presets: [
          { label: "Schaeffler AG (DE)", values: { company: "Schaeffler AG", jurisdiction: "Germany" } },
          { label: "Apple Inc. (US)", values: { company: "Apple Inc.", jurisdiction: "US" } },
          { label: "Trafigura Pte Ltd (SG)", values: { company: "Trafigura Pte Ltd", jurisdiction: "Singapore" } },
        ],
      },
      {
        id: "vendor-verify",
        method: "GET",
        path: "/api/miners/countersign-registry/vendor-verify",
        intent: "VENDOR_VERIFY_GENERAL",
        fields: [
          { name: "vendor", label: "Vendor legal name", type: "text", required: true, placeholder: "Schaeffler AG" },
          { name: "vat_number", label: "EU VAT number", type: "text", required: true, placeholder: "DE132507686" },
        ],
        presets: [
          { label: "Schaeffler VAT (valid)", values: { vendor: "Schaeffler AG", vat_number: "DE132507686" } },
          { label: "Invalid VAT test", values: { vendor: "Example GmbH", vat_number: "DE000000000" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-sanctions",
    name: "Countersign Multi-Jurisdiction Official Sanctions Screener",
    shortTitle: "US OFAC SDN + Consolidated Non-SDN, UK FCDO, UN SC; Cyrillic & crypto wallets",
    description: "Sub-10ms local inverted-index screening across official public-domain government sanctions lists (OFAC SDN, OFAC Non-SDN, UK FCDO, UN Security Council) with wallet-address matching, Cyrillic-to-Latin transliteration, and explicit lists_checked provenance.",
    intents: ["SANCTIONS_SCREENING_MATCH_GENERAL"],
    endpoints: [
      {
        id: "screen",
        method: "GET",
        path: "/api/miners/countersign-sanctions/screen",
        intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
        fields: [
          { name: "name", label: "Person, company, vessel, or wallet address", type: "text", required: true, placeholder: "Rosoboronexport" },
        ],
        presets: [
          { label: "Haqqani Network (UN/UK/OFAC)", values: { name: "Haqqani Network" } },
          { label: "Rosoboronexport (OFAC)", values: { name: "Rosoboronexport" } },
          { label: "Schaeffler AG (clean)", values: { name: "Schaeffler AG" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-reconcile",
    name: "Countersign Deterministic Three-Way Invoice & PO Reconciler",
    shortTitle: "Zero-LLM Invoice / PO / GRN variance calculator (price, damaged qty, freight, currency)",
    description: "Penny-accurate deterministic three-way reconciliation computing unit-price, damaged/short-receipt GRN quantity, freight/tax, currency, and container variances without LLM arithmetic drift.",
    intents: ["INVOICE_LEDGER_RECONCILE_GENERAL"],
    endpoints: [
      {
        id: "three-way",
        method: "POST",
        path: "/api/miners/countersign-reconcile/three-way",
        intent: "INVOICE_LEDGER_RECONCILE_GENERAL",
        fields: [
          { name: "invoice", label: "Invoice text or JSON", type: "textarea", required: true, placeholder: "INV-2026-4410: ..." },
          { name: "ledger", label: "PO + GRN ledger text or JSON", type: "textarea", required: true, placeholder: "PO-2026-1102: ...; GRN-2026-889: ..." },
        ],
        presets: [
          {
            label: "Mission 16 HOLD ($626)",
            values: {
              invoice: "INV-2026-4410: 500x SKF 6205-2RS bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD, Net 30",
              ledger: "PO-2026-1102: 500x SKF 6205-2RS bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged",
            },
          },
          {
            label: "Clean 3-way APPROVE",
            values: {
              invoice: "INV-2026-5001: 200x industrial valves @ $25.00 = $5,000.00 + $300.00 freight = $5,300.00 EUR, Net 30",
              ledger: "PO-2026-2001: 200x industrial valves @ $25.00 = $5,000.00 + $300.00 freight = $5,300.00 EUR; GRN-2026-901: 200 units received intact, 0 damaged",
            },
          },
          {
            label: "Container & math error",
            values: {
              invoice: "INV-2026-9900 container MSCU1234567: 100x sensors @ $10.00 = $1,000.00 + $50.00 freight = $1,250.00 EUR",
              ledger: "PO-2026-9900 container EGHU9876543: 100x sensors @ $10.00 = $1,000.00 + $50.00 freight = $1,050.00 USD",
            },
          },
        ],
      },
    ],
  },
  {
    slug: "countersign-fx",
    name: "Countersign Central-Bank FX & Multi-Source Currency Converter",
    shortTitle: "Deterministic cross-source median across ECB (Frankfurter), Bank of Canada, Open ER-API",
    description: "Deterministic USD/EUR, USD/CAD, USD/SEK exchange rates and multi-currency conversions computed as a median across European Central Bank, Bank of Canada Valet API, and Open ExchangeRate-API.",
    intents: ["FX_NOW_EUR", "FX_NOW_CAD", "FX_NOW_SEK", "CURRENCY_EXCHANGE_CONVERT"],
    endpoints: [
      {
        id: "rate",
        method: "GET",
        path: "/api/miners/countersign-fx/rate",
        intent: "FX_NOW_EUR",
        fields: [
          { name: "currency", label: "Quote currency against USD", type: "text", required: true, placeholder: "EUR" },
        ],
        presets: [
          { label: "USD / EUR", values: { currency: "EUR" } },
          { label: "USD / CAD (ECB+BoC)", values: { currency: "CAD" } },
          { label: "USD / SEK", values: { currency: "SEK" } },
        ],
      },
      {
        id: "convert",
        method: "GET",
        path: "/api/miners/countersign-fx/convert",
        intent: "CURRENCY_EXCHANGE_CONVERT",
        fields: [
          { name: "from_currency", label: "From currency (ISO-3)", type: "text", required: true, placeholder: "EUR" },
          { name: "to_currency", label: "To currency (ISO-3)", type: "text", required: true, placeholder: "USD" },
          { name: "amount", label: "Amount", type: "text", required: true, placeholder: "18400" },
        ],
        presets: [
          { label: "18,400 EUR → USD", values: { from_currency: "EUR", to_currency: "USD", amount: "18400" } },
          { label: "100 USD → GBP", values: { from_currency: "USD", to_currency: "GBP", amount: "100" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-netsec",
    name: "Countersign Live TLS X.509 Certificate Verifier",
    shortTitle: "Direct Node TLS X.509 handshake verification (chain trust, hostname, expiry, protocol)",
    description: "Live deterministic TLS certificate chain, hostname, and expiration verifier over Node TLS with SSRF guards rejecting private and loopback addresses.",
    intents: ["SSL_VERIFICATION_CERT"],
    endpoints: [
      {
        id: "ssl",
        method: "GET",
        path: "/api/miners/countersign-netsec/ssl",
        intent: "SSL_VERIFICATION_CERT",
        fields: [
          { name: "host", label: "Public hostname", type: "text", required: true, placeholder: "countersign.ink" },
        ],
        presets: [
          { label: "countersign.ink (valid)", values: { host: "countersign.ink" } },
          { label: "expired.badssl.com (invalid)", values: { host: "expired.badssl.com" } },
          { label: "self-signed.badssl.com", values: { host: "self-signed.badssl.com" } },
        ],
      },
      {
        id: "cve",
        method: "GET",
        path: "/api/miners/countersign-netsec/cve",
        intent: "CVE_LOOKUP_CVSS",
        fields: [
          { name: "cve_id", label: "CVE identifier (auxiliary workbench)", type: "text", required: true, placeholder: "CVE-2021-44228" },
        ],
        presets: [
          { label: "CVE-2021-44228 (Log4Shell)", values: { cve_id: "CVE-2021-44228" } },
          { label: "CVE-2024-3094 (XZ Utils)", values: { cve_id: "CVE-2024-3094" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-maritime",
    name: "Countersign Maritime AIS, Port Conditions & Delay Risk Provider",
    shortTitle: "Fintraffic Digitraffic AIS & Portnet + Open-Meteo Marine across 36 global & Australian ports",
    description: "Live Baltic/Finnish AIS vessel telemetry and Portnet port calls paired with real-time Open-Meteo Marine sea-state & coastal wind disruption scoring across 36 global and Australian gateway ports (including Melbourne, Port Botany/Sydney, Brisbane, Fremantle, Adelaide, Port Hedland, Newcastle, Gladstone, Darwin).",
    intents: ["VESSEL_TELEMETRY_VERIFY_GENERAL", "LIVE_PORT_CONGESTION_GENERAL", "SHIPMENT_DELAY_RISK_GENERAL"],
    endpoints: [
      {
        id: "port",
        method: "GET",
        path: "/api/miners/countersign-maritime/port",
        intent: "LIVE_PORT_CONGESTION_GENERAL",
        fields: [
          { name: "port", label: "Port name or UN/LOCODE", type: "text", required: true, placeholder: "Melbourne" },
        ],
        presets: [
          { label: "Melbourne (AUMEL · AU)", values: { port: "Melbourne" } },
          { label: "Port Botany / Sydney (AUSYD)", values: { port: "Port Botany" } },
          { label: "Fremantle (AUFRE · WA)", values: { port: "Fremantle" } },
          { label: "Port Hedland (AUPHE · Pilbara)", values: { port: "Port Hedland" } },
          { label: "Rotterdam (NLRTM)", values: { port: "Rotterdam" } },
          { label: "Helsinki (FIHEL · Portnet)", values: { port: "Helsinki" } },
        ],
      },
      {
        id: "vessel",
        method: "GET",
        path: "/api/miners/countersign-maritime/vessel",
        intent: "VESSEL_TELEMETRY_VERIFY_GENERAL",
        fields: [
          { name: "vessel", label: "Vessel name, MMSI, or IMO", type: "text", required: true, placeholder: "FINLANDIA" },
        ],
        presets: [
          { label: "FINLANDIA (Baltic AIS)", values: { vessel: "FINLANDIA" } },
          { label: "MEGASTAR (Baltic AIS)", values: { vessel: "MEGASTAR" } },
        ],
      },
      {
        id: "delay-risk",
        method: "POST",
        path: "/api/miners/countersign-maritime/delay-risk",
        intent: "SHIPMENT_DELAY_RISK_GENERAL",
        fields: [
          { name: "shipment", label: "Shipment route & operational context", type: "textarea", required: true, placeholder: "Refrigerated retail container from Singapore to Port of Melbourne (AUMEL)..." },
        ],
        presets: [
          { label: "Singapore → Melbourne (DP World outage)", values: { shipment: "Refrigerated retail cold-chain container from Singapore (SGSIN) to Port of Melbourne (AUMEL) during stevedore terminal outage, tight deadline" } },
          { label: "Shanghai → Rotterdam (Suez)", values: { shipment: "Container shipment from Shanghai (CNSHA) to Rotterdam (NLRTM) via Suez Canal, tight deadline" } },
          { label: "Helsinki → Tallinn (short sea)", values: { shipment: "Ro-Ro trailer from Helsinki (FIHEL) to Tallinn (EETLL), standard schedule" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-biomed",
    name: "Countersign Biomedical & Scientific Literature Search Provider",
    shortTitle: "Europe PMC (PubMed/PMC), OpenAlex (250M+ works) & ClinicalTrials.gov v2",
    description: "Peer-reviewed biomedical and cross-discipline scientific literature search returning aligned paper titles, DOIs, citation counts, total matches, and registered clinical trial NCT IDs.",
    intents: ["ACADEMIC_SEARCH_GENERAL"],
    endpoints: [
      {
        id: "academic-search",
        method: "GET",
        path: "/api/miners/countersign-biomed/search",
        intent: "ACADEMIC_SEARCH_GENERAL",
        fields: [
          { name: "query", label: "Scholarly or clinical topic", type: "text", required: true, placeholder: "CRISPR gene editing" },
        ],
        presets: [
          { label: "CRISPR gene editing", values: { query: "CRISPR gene editing" } },
          { label: "Type 2 diabetes GLP-1 trials", values: { query: "semaglutide type 2 diabetes randomized clinical trial" } },
          { label: "Solid-state Li-ion electrolytes", values: { query: "solid-state lithium battery sulfide electrolyte conductivity" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-filings",
    name: "Countersign SEC EDGAR, Federal Register & US FDA Filing Monitor",
    shortTitle: "Full-window SEC EDGAR counts + US Federal Register rules/notices + US OpenFDA",
    description: "Official statutory filing and regulatory document monitor backed by US SEC EDGAR Submissions API (exact full-window counts and form breakdowns), US Federal Register API, and US OpenFDA.",
    intents: ["REGULATORY_FILING_MONITOR_GENERAL"],
    endpoints: [
      {
        id: "filings-monitor",
        method: "GET",
        path: "/api/miners/countersign-filings/monitor",
        intent: "REGULATORY_FILING_MONITOR_GENERAL",
        fields: [
          { name: "entity", label: "Issuer name, ticker, CIK, or regulatory topic", type: "text", required: true, placeholder: "Tesla" },
          { name: "period", label: "Window (last 12 months, Q3 2025, 2025, since 2024-01-01)", type: "text", required: false, placeholder: "last 12 months" },
          { name: "forms", label: "SEC forms filter (optional, e.g. 10-K,10-Q,8-K)", type: "text", required: false, placeholder: "" },
        ],
        presets: [
          { label: "Tesla (TSLA · 12m SEC)", values: { entity: "Tesla", period: "last 12 months", forms: "" } },
          { label: "Boeing (BA · Q3 2025)", values: { entity: "Boeing", period: "Q3 2025", forms: "" } },
          { label: "PFAS (Federal Register · 2025)", values: { entity: "PFAS", period: "2025", forms: "" } },
          { label: "Ozempic (Federal Register · 12m)", values: { entity: "Ozempic", period: "last 12 months", forms: "" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-macro",
    name: "Countersign World Bank Macroeconomic Indicator Provider",
    shortTitle: "Official World Bank API v2 (SL.UEM.TOTL.ZS unemployment, CPI inflation, GDP growth)",
    description: "Authoritative national macroeconomic statistics directly from the World Bank Open Data API v2 with exact observation year, indicator code, and official provenance URL.",
    intents: ["MACRO_ECONOMIC_INDICATOR_GENERAL"],
    endpoints: [
      {
        id: "macro-indicator",
        method: "GET",
        path: "/api/miners/countersign-macro/indicator",
        intent: "MACRO_ECONOMIC_INDICATOR_GENERAL",
        fields: [
          { name: "indicator", label: "Indicator (unemployment rate, cpi inflation, gdp growth)", type: "text", required: true, placeholder: "unemployment rate" },
          { name: "country", label: "Country name or ISO-3", type: "text", required: true, placeholder: "USA" },
          { name: "year", label: "Year (optional — blank for latest)", type: "text", required: false, placeholder: "2024" },
        ],
        presets: [
          { label: "USA Unemployment (latest)", values: { indicator: "unemployment rate", country: "USA", year: "" } },
          { label: "Germany Unemployment (2024)", values: { indicator: "unemployment rate", country: "Germany", year: "2024" } },
          { label: "Japan CPI Inflation", values: { indicator: "cpi inflation", country: "Japan", year: "" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-dns",
    name: "Countersign Authoritative DNS & Email Security Auditor",
    shortTitle: "Dual-resolver DoH (Cloudflare 1.1.1.1 + Google 8.8.8.8) DNS & SPF/DMARC/MX audit",
    description: "Authoritative DNS record existence (A/AAAA/CNAME/MX/NS/TXT/SOA/CAA/SRV/PTR) and live email-authentication security posture (NOERROR status, MX, SPF, DMARC) cross-verified across Cloudflare and Google DoH.",
    intents: ["DNS_RECORD_LOOKUP_GENERAL", "EMAIL_SECURITY_GENERAL"],
    endpoints: [
      {
        id: "dns-lookup",
        method: "GET",
        path: "/api/miners/countersign-dns/lookup",
        intent: "DNS_RECORD_LOOKUP_GENERAL",
        fields: [
          { name: "name", label: "Domain name", type: "text", required: true, placeholder: "countersign.ink" },
          { name: "record_type", label: "DNS record type", type: "text", required: true, placeholder: "A" },
        ],
        presets: [
          { label: "countersign.ink (A)", values: { name: "countersign.ink", record_type: "A" } },
          { label: "github.com (MX)", values: { name: "github.com", record_type: "MX" } },
          { label: "cloudflare.com (CAA)", values: { name: "cloudflare.com", record_type: "CAA" } },
        ],
      },
      {
        id: "email-security",
        method: "GET",
        path: "/api/miners/countersign-dns/email-security",
        intent: "EMAIL_SECURITY_GENERAL",
        fields: [
          { name: "domain", label: "Email domain", type: "text", required: true, placeholder: "github.com" },
          { name: "record_type", label: "DNS record type (MX / TXT)", type: "text", required: true, placeholder: "MX" },
        ],
        presets: [
          { label: "github.com (MX + SPF/DMARC)", values: { domain: "github.com", record_type: "MX" } },
          { label: "stripe.com (TXT + DMARC)", values: { domain: "stripe.com", record_type: "TXT" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-uptime",
    name: "Countersign Live Server Uptime & API Health Monitor",
    shortTitle: "Direct DNS + TLS + HTTP/HTTPS availability probes & REST/JSON payload health",
    description: "Real-time synthetic endpoint availability, DNS/TLS/TTFB latency measurement, and REST/JSON schema health verification with strict SSRF guards for enterprise outage and recovery monitoring.",
    intents: ["SERVER_UPTIME_MONITOR_GENERAL", "API_HEALTH_CHECK_GENERAL"],
    endpoints: [
      {
        id: "uptime-probe",
        method: "GET",
        path: "/api/miners/countersign-uptime/probe",
        intent: "SERVER_UPTIME_MONITOR_GENERAL",
        fields: [
          { name: "url", label: "Public URL or hostname", type: "text", required: true, placeholder: "https://countersign.ink" },
        ],
        presets: [
          { label: "countersign.ink", values: { url: "https://countersign.ink" } },
          { label: "woolworths.com.au", values: { url: "https://www.woolworths.com.au" } },
          { label: "nab.com.au", values: { url: "https://www.nab.com.au" } },
        ],
      },
      {
        id: "api-health",
        method: "GET",
        path: "/api/miners/countersign-uptime/api-health",
        intent: "API_HEALTH_CHECK_GENERAL",
        fields: [
          { name: "url", label: "Public REST/JSON API URL", type: "text", required: true, placeholder: "https://countersign.ink/api/miners/healthz" },
        ],
        presets: [
          { label: "Countersign Health API", values: { url: "https://countersign.ink/api/miners/healthz" } },
          { label: "GitHub API Root", values: { url: "https://api.github.com" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-threat",
    name: "Countersign Multi-Feed Threat Intelligence, URL & IP Reputation Auditor",
    shortTitle: "Feodo C2, CINSscore, Emerging Threats, OpenPhish, Phishing Army, Tor, Spamhaus ZEN/DBL",
    description: "Deterministic IOC threat verification, URL phishing/malware verdict scanning, and IP reputation scoring backed by primary security feeds, Spamhaus DoH DNSBL/DBL, CISA KEV, and RDAP.",
    intents: ["THREAT_INTELLIGENCE_INDICATOR", "URL_SCAN_VERDICT", "THREAT_IP_REPUTATION_GENERAL"],
    endpoints: [
      {
        id: "threat-indicator",
        method: "GET",
        path: "/api/miners/countersign-threat/indicator",
        intent: "THREAT_INTELLIGENCE_INDICATOR",
        fields: [
          { name: "indicator", label: "IP, domain, URL, or CVE", type: "text", required: true, placeholder: "185.220.101.4" },
        ],
        presets: [
          { label: "185.220.101.4 (Tor/Abuse IP)", values: { indicator: "185.220.101.4" } },
          { label: "CVE-2021-44228 (CISA KEV)", values: { indicator: "CVE-2021-44228" } },
          { label: "1.1.1.1 (Clean IP)", values: { indicator: "1.1.1.1" } },
        ],
      },
      {
        id: "url-scan",
        method: "GET",
        path: "/api/miners/countersign-threat/url-scan",
        intent: "URL_SCAN_VERDICT",
        fields: [
          { name: "url", label: "URL to scan", type: "text", required: true, placeholder: "https://countersign.ink/miners.html" },
        ],
        presets: [
          { label: "countersign.ink (Safe)", values: { url: "https://countersign.ink/miners.html" } },
          { label: "Lookalike phishing test", values: { url: "http://auspost-verify-parcel.top/login?confirm=1" } },
        ],
      },
      {
        id: "ip-reputation",
        method: "GET",
        path: "/api/miners/countersign-threat/ip-reputation",
        intent: "THREAT_IP_REPUTATION_GENERAL",
        fields: [
          { name: "ip", label: "Public IPv4 / IPv6 address", type: "text", required: true, placeholder: "185.220.101.4" },
        ],
        presets: [
          { label: "185.220.101.4 (Tor Exit)", values: { ip: "185.220.101.4" } },
          { label: "8.8.8.8 (Google DNS)", values: { ip: "8.8.8.8" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-intel",
    name: "Countersign Live Global, Australian & Cyber Incident News Provider",
    shortTitle: "Bing News RSS, BBC, Guardian AU/Tech, ABC News AU, BleepingComputer, HN (Replay-safe)",
    description: "Timestamped global, Australian, and cybersecurity news search and headline feeds supporting optional as_of UTC cutoffs for leak-free historical Replay analysis.",
    intents: ["NEWS_SEARCH_GENERAL", "NEWS_HEADLINES_GENERAL"],
    endpoints: [
      {
        id: "news-search",
        method: "GET",
        path: "/api/miners/countersign-intel/search",
        intent: "NEWS_SEARCH_GENERAL",
        fields: [
          { name: "query", label: "Search query", type: "text", required: true, placeholder: "Australia cybersecurity" },
          { name: "as_of", label: "Optional as_of ISO cutoff (Replay)", type: "text", required: false, placeholder: "" },
        ],
        presets: [
          { label: "Australia cybersecurity", values: { query: "Australia cybersecurity", as_of: "" } },
          { label: "Woolworths Australia", values: { query: "Woolworths Australia", as_of: "" } },
          { label: "Ransomware critical infrastructure", values: { query: "ransomware critical infrastructure", as_of: "" } },
        ],
      },
      {
        id: "news-headlines",
        method: "GET",
        path: "/api/miners/countersign-intel/headlines",
        intent: "NEWS_HEADLINES_GENERAL",
        fields: [
          { name: "topic", label: "Topic or region", type: "text", required: true, placeholder: "cybersecurity Australia" },
          { name: "as_of", label: "Optional as_of ISO cutoff (Replay)", type: "text", required: false, placeholder: "" },
        ],
        presets: [
          { label: "Cybersecurity Australia", values: { topic: "cybersecurity Australia", as_of: "" } },
          { label: "Technology", values: { topic: "technology", as_of: "" } },
          { label: "World Business", values: { topic: "world business", as_of: "" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-enrich",
    name: "Countersign B2B Firmographic & Shared Infrastructure Enricher",
    shortTitle: "Wikidata + GLEIF LEI firmographics + live DNS/HTTP shared SaaS & CDN fingerprinting",
    description: "Enriches company names or domains with authoritative firmographics (legal name, HQ, industry, headcount, LEI) plus evidence-backed third-party CDN, cloud, email, and SaaS dependencies.",
    intents: ["B2B_IDENTITY_ENRICHMENT_GENERAL"],
    endpoints: [
      {
        id: "b2b-enrich",
        method: "GET",
        path: "/api/miners/countersign-enrich/enrich",
        intent: "B2B_IDENTITY_ENRICHMENT_GENERAL",
        fields: [
          { name: "company", label: "Company name or web domain", type: "text", required: true, placeholder: "Woolworths Group" },
        ],
        presets: [
          { label: "Woolworths Group (AU)", values: { company: "Woolworths Group" } },
          { label: "National Australia Bank", values: { company: "National Australia Bank" } },
          { label: "Stripe (stripe.com)", values: { company: "stripe.com" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-supply-chain",
    name: "Countersign Supply-Chain & Logistics Propagation Engine",
    shortTitle: "Cross-builder Cascade engine: ace/osuwon-footing + AU Ports (#6596) + GLEIF (#6515) + Sensei (#6893)",
    description: "Models how supply-chain, stevedore, port, and enterprise operational disruptions propagate across dependent organisations and industries over 24h, 7d, and 30d horizons. Combines live supplier/customer links from Osuwon Footing (ace, #7039), live Australian & global port telemetry (#6596), GLEIF parent ownership (#6515), and optional live contract-trigger analysis (Go Hard Sensei #6893/#7040) with Replay as_of leak protection.",
    intents: ["SHIPMENT_DELAY_RISK_GENERAL"],
    endpoints: [
      {
        id: "supply-chain-propagate",
        method: "POST",
        path: "/api/miners/countersign-supply-chain/propagate",
        intent: "SHIPMENT_DELAY_RISK_GENERAL",
        fields: [
          { name: "shipment", label: "Organisation, port, or shipment disruption target", type: "text", required: true, placeholder: "Woolworths Group" },
          { name: "duration", label: "Disruption horizon (24h, 7d, 30d)", type: "text", required: false, placeholder: "7d" },
          { name: "mode", label: "Cascade mode (detonate, live, replay)", type: "text", required: false, placeholder: "detonate" },
          { name: "as_of", label: "Optional as_of ISO date cutoff (Replay)", type: "text", required: false, placeholder: "" },
          { name: "contract_terms", label: "Optional SLA/contract text (routed to Go Hard Sensei #6893)", type: "textarea", required: false, placeholder: "" },
        ],
        presets: [
          {
            label: "Woolworths Group (7d · ace + AU ports)",
            values: {
              shipment: "Woolworths Group",
              duration: "7d",
              mode: "detonate",
              as_of: "",
              contract_terms: "",
            },
          },
          {
            label: "DP World / AU Ports (7d + precedent)",
            values: {
              shipment: "DP World Australia Port of Melbourne stevedore outage",
              duration: "7d",
              mode: "detonate",
              as_of: "",
              contract_terms: "",
            },
          },
          {
            label: "Australia Post (7d Detonate)",
            values: {
              shipment: "Australia Post",
              duration: "7d",
              mode: "detonate",
              as_of: "",
              contract_terms: "",
            },
          },
          {
            label: "Woolworths + SLA (ace + Sensei #6893)",
            values: {
              shipment: "Woolworths Group",
              duration: "7d",
              mode: "detonate",
              as_of: "",
              contract_terms: "Monthly fee is $100,000. SLA requires 99.5% uptime with 5% service credit per 24 hours of outage, capped at 25% of monthly fee. Service was down for 168 hours from 2026-12-01 to 2026-12-08.",
            },
          },
          {
            label: "Woolworths Replay (as_of 2025-06-01)",
            values: {
              shipment: "Woolworths Group",
              duration: "7d",
              mode: "replay",
              as_of: "2025-06-01",
              contract_terms: "",
            },
          },
        ],
      },
    ],
  },
  {
    slug: "countersign-peg",
    name: "Countersign Multi-Source Stablecoin Peg & Depeg Verifier",
    shortTitle: "Cross-source median peg price, deviation in bps & depeg status (USD/EUR)",
    description: "Deterministic multi-source stablecoin peg verifier computing median market price, exact deviation in basis points (bps), and peg status across DefiLlama, Kraken, Coinbase, and ECB FX (for EUR-pegged coins).",
    intents: ["STABLECOIN_PEG_VERIFY_GENERAL"],
    endpoints: [
      {
        id: "peg-verify",
        method: "GET",
        path: "/api/miners/countersign-peg/verify",
        intent: "STABLECOIN_PEG_VERIFY_GENERAL",
        fields: [
          { name: "stablecoin", label: "Stablecoin symbol or contract address", type: "text", required: true, placeholder: "USDC" },
          { name: "chain", label: "Chain (optional)", type: "text", required: false, placeholder: "ethereum" },
        ],
        presets: [
          { label: "USDC (Ethereum)", values: { stablecoin: "USDC", chain: "ethereum" } },
          { label: "USDT (Ethereum)", values: { stablecoin: "USDT", chain: "ethereum" } },
          { label: "Base USDC contract", values: { stablecoin: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain: "base" } },
          { label: "EURC (EUR peg)", values: { stablecoin: "EURC", chain: "ethereum" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-token-sec",
    name: "Countersign On-Chain Token Security, Proxy & Honeypot Auditor",
    shortTitle: "GoPlus + Honeypot.is v2 + EVM proxy implementation bytecode audit",
    description: "Multi-source token security auditor verifying honeypot status, admin mint/freeze/blacklist capabilities (including inside EIP-1967 and ZeppelinOS proxy implementations), buy/sell taxes, and canonical token impersonation.",
    intents: ["TOKEN_SECURITY_VERIFY_GENERAL"],
    endpoints: [
      {
        id: "token-sec-verify",
        method: "GET",
        path: "/api/miners/countersign-token-sec/verify",
        intent: "TOKEN_SECURITY_VERIFY_GENERAL",
        fields: [
          { name: "token", label: "Token contract address or symbol", type: "text", required: true, placeholder: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
          { name: "chain", label: "Chain", type: "text", required: true, placeholder: "base" },
        ],
        presets: [
          { label: "USDC (Base proxy)", values: { token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain: "base" } },
          { label: "USDT (Ethereum)", values: { token: "0xdAC17F958D2ee523a2206206994597C13D831ec7", chain: "ethereum" } },
          { label: "WETH (Base)", values: { token: "0x4200000000000000000000000000000000000006", chain: "base" } },
          { label: "USDC (Solana SPL)", values: { token: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", chain: "solana" } },
        ],
      },
    ],
  },
  {
    slug: "countersign-txsign",
    name: "Countersign Transaction & EIP-712 Signing Risk Analyzer",
    shortTitle: "Deterministic ABI / EIP-712 Permit / eth_sign & phishing origin guard",
    description: "Pre-sign security analyzer decoding raw ABI calldata, EIP-712 Permit/Permit2/Seaport payloads, and eth_sign requests while checking spender addresses against OFAC/GoPlus and origins against live phishing feeds.",
    intents: ["TRANSACTION_SIGNING_RISK_GENERAL"],
    endpoints: [
      {
        id: "tx-signing-risk",
        method: "POST",
        path: "/api/miners/countersign-txsign/signing-risk",
        intent: "TRANSACTION_SIGNING_RISK_GENERAL",
        fields: [
          { name: "payload", label: "Unsigned tx, calldata, EIP-712 JSON, or description", type: "textarea", required: true, placeholder: "Sign EIP-712 Permit for unlimited USDC..." },
          { name: "chain", label: "Chain", type: "text", required: true, placeholder: "ethereum" },
          { name: "origin", label: "Requesting site / origin (optional)", type: "text", required: false, placeholder: "https://uniswap-airdrop-claim.xyz" },
        ],
        presets: [
          {
            label: "Unlimited Permit + phishing origin",
            values: {
              payload: "A site asks me to sign an EIP-712 Permit for unlimited USDC approval to 0x8589427373d6d84e98730d7795d8f6f8731fda16 to claim airdrop",
              chain: "ethereum",
              origin: "https://uniswap-airdrop-claim.xyz",
            },
          },
          {
            label: "setApprovalForAll(true) calldata",
            values: {
              payload: "0xa22cb465000000000000000000000000098b716b8aaf21512996dc57eb0615e2383e2f960000000000000000000000000000000000000000000000000000000000000001",
              chain: "ethereum",
              origin: "",
            },
          },
          {
            label: "Benign SIWE login",
            values: {
              payload: "app.uniswap.org wants you to sign in with your Ethereum account. Nonce: 8f3a21c9",
              chain: "ethereum",
              origin: "https://app.uniswap.org",
            },
          },
        ],
      },
    ],
  },
  {
    slug: "countersign-addr-risk",
    name: "Countersign Blockchain Address Sanctions, Exploit & Risk Screener",
    shortTitle: "Local OFAC/UK/UN sanctions + mixer/exploit registry + GoPlus + EVM RPC",
    description: "Deterministic counterparty risk screener combining our live local official sanctions index (OFAC/UK/UN), curated mixer/exploit registries, GoPlus Address Security API, and live EVM RPC contract/activity verification.",
    intents: ["BLOCKCHAIN_ADDRESS_RISK_GENERAL"],
    endpoints: [
      {
        id: "addr-risk-assess",
        method: "GET",
        path: "/api/miners/countersign-addr-risk/assess",
        intent: "BLOCKCHAIN_ADDRESS_RISK_GENERAL",
        fields: [
          { name: "address", label: "Wallet or smart contract address", type: "text", required: true, placeholder: "0x8589427373d6d84e98730d7795d8f6f8731fda16" },
          { name: "chain", label: "Chain", type: "text", required: true, placeholder: "ethereum" },
        ],
        presets: [
          { label: "Tornado Cash Router (OFAC)", values: { address: "0x8589427373d6d84e98730d7795d8f6f8731fda16", chain: "ethereum" } },
          { label: "Ronin / Lazarus (OFAC)", values: { address: "0x098b716b8aaf21512996dc57eb0615e2383e2f96", chain: "ethereum" } },
          { label: "Base USDC Contract (clean)", values: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain: "base" } },
        ],
      },
    ],
  },
];

const state = {
  catalog: new Map(),
  minerIndex: 0,
  endpointIndex: 0,
  presetIndex: 0,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function activeMiner() {
  return MINERS[state.minerIndex];
}

function activeEndpoint() {
  return activeMiner().endpoints[state.endpointIndex];
}

function renderMinerList() {
  const container = $("miner-list");
  container.innerHTML = MINERS.map((m, idx) => {
    const selected = idx === state.minerIndex;
    return `
      <button type="button" class="miner-item" role="tab" aria-selected="${selected}" data-miner-index="${idx}">
        <span class="miner-item-top">
          <span class="miner-slug">${escapeHtml(m.slug)}</span>
          <span class="miner-badge">LIVE</span>
        </span>
        <span class="miner-title">${escapeHtml(m.shortTitle)}</span>
        <span class="miner-intents">
          ${m.intents.map((i) => `<span class="intent-tag">${escapeHtml(i)}</span>`).join("")}
        </span>
      </button>
    `;
  }).join("");

  container.querySelectorAll("[data-miner-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.minerIndex = Number(btn.dataset.minerIndex);
      state.endpointIndex = 0;
      state.presetIndex = 0;
      renderAll();
    });
  });
}

function renderStageHeader() {
  const m = activeMiner();
  const meta = state.catalog.get(m.slug);
  $("active-name").textContent = m.name;
  $("active-desc").textContent = m.description;
  $("active-slug").textContent = m.slug;
  $("active-intents").textContent = m.intents.join(", ");
  $("active-sha").textContent = meta?.sha256 ?? "Fetching from /api/miners/catalog";
  $("active-yaml-link").setAttribute("href", `/miners/${m.slug}.yaml`);
}

function renderEndpointTabs() {
  const m = activeMiner();
  const wrap = $("endpoint-tabs");
  wrap.innerHTML = m.endpoints.map((ep, idx) => `
    <button type="button" class="ep-tab" role="tab" aria-selected="${idx === state.endpointIndex}" data-ep-index="${idx}">
      <span class="method-pill">${escapeHtml(ep.method)}</span>
      <span class="mono">${escapeHtml(ep.path.replace(/^\/api\/miners\/[^/]+/, ""))}</span>
    </button>
  `).join("");

  wrap.querySelectorAll("[data-ep-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.endpointIndex = Number(btn.dataset.epIndex);
      state.presetIndex = 0;
      renderEndpointTabs();
      renderForm();
      resetOutput();
    });
  });
}

function renderForm() {
  const ep = activeEndpoint();
  const preset = ep.presets[state.presetIndex] ?? ep.presets[0];
  const presetsWrap = $("preset-buttons");
  presetsWrap.innerHTML = ep.presets.map((p, idx) => `
    <button type="button" class="preset-btn ${idx === state.presetIndex ? "active" : ""}" data-preset-index="${idx}">
      ${escapeHtml(p.label)}
    </button>
  `).join("");

  presetsWrap.querySelectorAll("[data-preset-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.presetIndex = Number(btn.dataset.presetIndex);
      renderForm();
    });
  });

  const fieldsWrap = $("form-fields");
  fieldsWrap.innerHTML = ep.fields.map((f) => {
    const val = preset?.values?.[f.name] ?? "";
    const reqNote = f.required ? "required" : "optional";
    if (f.type === "textarea") {
      return `
        <div class="field">
          <label for="field-${f.name}">
            <span>${escapeHtml(f.label)}</span>
            <span class="field-hint">${reqNote}</span>
          </label>
          <textarea id="field-${f.name}" name="${escapeHtml(f.name)}" placeholder="${escapeHtml(f.placeholder)}" ${f.required ? "required" : ""}>${escapeHtml(val)}</textarea>
        </div>
      `;
    }
    return `
      <div class="field">
        <label for="field-${f.name}">
          <span>${escapeHtml(f.label)}</span>
          <span class="field-hint">${reqNote}</span>
        </label>
        <input id="field-${f.name}" name="${escapeHtml(f.name)}" type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder)}" ${f.required ? "required" : ""}>
      </div>
    `;
  }).join("");
}

function collectValues() {
  const ep = activeEndpoint();
  const values = {};
  for (const f of ep.fields) {
    const el = document.getElementById(`field-${f.name}`);
    values[f.name] = el ? el.value.trim() : "";
  }
  return values;
}

function buildCurlCommand() {
  const ep = activeEndpoint();
  const values = collectValues();
  const origin = window.location.origin;
  if (ep.method === "GET") {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(values)) if (v) params.set(k, v);
    return `curl -sS "${origin}${ep.path}?${params.toString()}"`;
  }
  const payload = JSON.stringify(values).replace(/'/g, "'\\''");
  return `curl -sS -X POST "${origin}${ep.path}" -H "Content-Type: application/json" -d '${payload}'`;
}

function resetOutput() {
  const pill = $("output-verdict");
  pill.className = "verdict-pill";
  pill.textContent = "Ready";
  $("output-summary").textContent = "Run a live request or choose a preset to verify actual output against upstream sources.";
  $("output-json").textContent = "// Live JSON response matching Telegraph intent_mapping will appear here.";
  $("run-meta").textContent = "";
}

function summarizeResponse(ep, data) {
  if (ep.id === "lookup") {
    const ok = Boolean(data.found && data.active);
    return {
      cls: ok ? "ok" : data.found ? "warn" : "err",
      pill: ok ? "ACTIVE" : data.found ? "INACTIVE" : "NOT FOUND",
      text: data.summary ?? "Lookup completed.",
    };
  }
  if (ep.id === "vendor-verify") {
    return {
      cls: data.valid ? "ok" : "err",
      pill: data.valid ? "VALID" : "INVALID",
      text: data.summary ?? "Vendor check completed.",
    };
  }
  if (ep.id === "screen") {
    return {
      cls: data.matched ? "err" : "ok",
      pill: data.matched ? `MATCHED (${Number(data.match_score ?? 0).toFixed(2)})` : "CLEAR",
      text: data.summary ?? "Screening completed.",
    };
  }
  if (ep.id === "three-way") {
    return {
      cls: data.reconciled ? "ok" : "err",
      pill: `${data.decision ?? "HOLD"} · Δ ${data.discrepancy ?? 0} ${data.currency ?? "USD"}`,
      text: data.explanation ?? "Reconciliation completed.",
    };
  }
  if (ep.id === "contract-audit") {
    const overdue = (data.overdue_count ?? 0) > 0;
    return {
      cls: overdue ? "err" : data.verdict === "compliant" ? "ok" : "warn",
      pill: String(data.verdict ?? "AUDITED").toUpperCase(),
      text: data.summary ?? "Audit completed.",
    };
  }
  if (ep.id === "rate") {
    return { cls: "ok", pill: `${data.pair ?? "FX"} = ${data.rate}`, text: data.answer ?? "Rate retrieved." };
  }
  if (ep.id === "convert") {
    return { cls: "ok", pill: `${data.converted_amount} ${data.to_currency}`, text: data.answer ?? "Converted." };
  }
  if (ep.id === "ssl") {
    return { cls: data.certificate_valid ? "ok" : "err", pill: data.certificate_valid ? "CERT VALID" : "CERT INVALID", text: data.answer ?? "TLS check completed." };
  }
  if (ep.id === "cve") {
    const sev = String(data.severity ?? "UNKNOWN");
    const cls = sev === "CRITICAL" || sev === "HIGH" ? "err" : sev === "MEDIUM" ? "warn" : "ok";
    return { cls, pill: `${data.cve_id} · CVSS ${data.cvss_score ?? "n/a"} (${sev})`, text: data.answer ?? "CVE lookup completed." };
  }
  if (ep.id === "port") {
    const lvl = String(data.congestion_level ?? "low");
    const cls = lvl === "severe" || lvl === "high" ? "err" : lvl === "moderate" ? "warn" : "ok";
    return { cls, pill: `${data.locode ?? data.port} · ${lvl.toUpperCase()} (${data.wait_hours}h)`, text: data.answer ?? "Port check completed." };
  }
  if (ep.id === "vessel") {
    return { cls: data.found ? "ok" : "warn", pill: data.found ? `AIS LIVE · ${data.speed_knots} kn` : "OUT OF COVERAGE", text: data.answer ?? "Vessel lookup completed." };
  }
  if (ep.id === "delay-risk") {
    const lvl = String(data.risk_level ?? "low");
    const cls = lvl === "severe" || lvl === "critical" || lvl === "high" ? "err" : lvl === "moderate" ? "warn" : "ok";
    return { cls, pill: `${lvl.toUpperCase()} · ${Math.round((data.delay_probability ?? 0) * 100)}%`, text: data.summary ?? "Risk assessed." };
  }
  if (ep.id === "academic-search") {
    const n = data.paper_titles?.length ?? 0;
    return { cls: n > 0 ? "ok" : "warn", pill: `${n} PAPERS · ${(data.total_matches ?? 0).toLocaleString()} HITS`, text: data.answer ?? "Literature search completed." };
  }
  if (ep.id === "filings-monitor") {
    const n = data.filing_count ?? 0;
    return { cls: n > 0 ? "ok" : "warn", pill: `${n} FILINGS · ${data.regulator ?? "REGULATOR"}`, text: data.answer ?? "Filing check completed." };
  }
  if (ep.id === "macro-indicator") {
    const hasVal = data.rate_pct !== null && data.rate_pct !== undefined;
    return { cls: hasVal ? "ok" : "warn", pill: hasVal ? `${data.country} · ${data.rate_pct}${data.unit === "percent" ? "%" : ""} (${data.year})` : "NO DATA", text: data.answer ?? "Macro lookup completed." };
  }
  if (ep.id === "dns-lookup") {
    return { cls: data.has_record ? "ok" : "warn", pill: `${data.record_type} · ${data.has_record ? "RECORD FOUND" : data.dns_status_name}`, text: data.answer ?? "DNS lookup completed." };
  }
  if (ep.id === "email-security") {
    const p = String(data.posture ?? "unverified");
    const cls = p === "strong" ? "ok" : p === "moderate" ? "warn" : "err";
    return { cls, pill: `${data.lookup_ok ? "NOERROR" : data.dns_status_name} · ${p.toUpperCase()}`, text: data.answer ?? "Email audit completed." };
  }
  if (ep.id === "uptime-probe") {
    const cls = data.up ? "ok" : data.status_class === "degraded" ? "warn" : "err";
    return { cls, pill: `${data.up ? "UP" : "DOWN"} · HTTP ${data.http_status ?? "ERR"} (${data.total_ms} ms)`, text: data.answer ?? "Uptime probe completed." };
  }
  if (ep.id === "api-health") {
    return { cls: data.healthy ? "ok" : "err", pill: `${data.healthy ? "HEALTHY" : "UNHEALTHY"} · ${data.valid_json ? "JSON" : "RAW"} (${data.response_ms} ms)`, text: data.answer ?? "API health check completed." };
  }
  if (ep.id === "threat-indicator") {
    return { cls: data.malicious ? "err" : "ok", pill: `${data.malicious ? "MALICIOUS" : "CLEAN"} · ${data.risk_score}/100`, text: data.answer ?? "Threat check completed." };
  }
  if (ep.id === "url-scan") {
    const cls = data.safe ? "ok" : data.verdict === "suspicious" ? "warn" : "err";
    return { cls, pill: `${String(data.verdict ?? (data.safe ? "SAFE" : "UNSAFE")).toUpperCase()} · ${data.risk_score}/100`, text: data.answer ?? "URL scan completed." };
  }
  if (ep.id === "ip-reputation") {
    return { cls: data.malicious ? "err" : "ok", pill: `${String(data.risk_level ?? "CLEAN").toUpperCase()} · ${data.risk_score}/100`, text: data.answer ?? "IP reputation completed." };
  }
  if (ep.id === "news-search") {
    const n = data.result_count ?? 0;
    return { cls: n > 0 ? "ok" : "warn", pill: `${n} ARTICLES`, text: data.answer ?? "News search completed." };
  }
  if (ep.id === "news-headlines") {
    const n = data.headlines?.length ?? 0;
    return { cls: n > 0 ? "ok" : "warn", pill: `${n} HEADLINES`, text: data.answer ?? "Headlines fetched." };
  }
  if (ep.id === "b2b-enrich") {
    const v = data.detected_saas_vendors?.length ?? 0;
    return { cls: data.domain || data.headquarters !== "Unverified" ? "ok" : "warn", pill: `${data.domain || data.company} · ${v} INFRA`, text: data.answer ?? "Enrichment completed." };
  }
  if (ep.id === "supply-chain-propagate") {
    const lvl = String(data.risk_level ?? "moderate");
    const cls = lvl === "severe" || lvl === "critical" || lvl === "high" ? "err" : lvl === "moderate" ? "warn" : "ok";
    const orgLinks = data.propagation_orders?.order_2_dependent_organisations?.length ?? 0;
    const ports = data.ports_assessed?.length ?? 0;
    return {
      cls,
      pill: `${lvl.toUpperCase()} · ${Math.round((data.delay_probability ?? 0) * 100)}% · ${orgLinks} ORGS · ${ports} PORTS`,
      text: data.summary ?? "Supply-chain propagation completed.",
    };
  }
  if (ep.id === "peg-verify") {
    const st = String(data.peg_status ?? "pegged");
    const cls = st === "depegged" ? "err" : st === "minor_deviation" ? "warn" : "ok";
    return {
      cls,
      pill: `${data.symbol ?? "STABLE"} · $${Number(data.price_usd ?? 0).toFixed(4)} · ${data.deviation_bps ?? 0} bps (${st.toUpperCase()})`,
      text: data.summary ?? "Stablecoin peg check completed.",
    };
  }
  if (ep.id === "token-sec-verify") {
    const lvl = String(data.risk_level ?? "low");
    const cls = data.honeypot || lvl === "critical" || lvl === "high" ? "err" : lvl === "medium" ? "warn" : "ok";
    return {
      cls,
      pill: `${data.symbol ?? "TOKEN"} · ${lvl.toUpperCase()} · ${data.honeypot ? "HONEYPOT" : "NOT HONEYPOT"}`,
      text: data.summary ?? "Token security check completed.",
    };
  }
  if (ep.id === "tx-signing-risk") {
    const rec = String(data.recommendation ?? "caution");
    const cls = rec === "do_not_sign" ? "err" : rec === "caution" ? "warn" : "ok";
    return {
      cls,
      pill: `${rec.toUpperCase().replace(/_/g, " ")} · ${String(data.risk_level ?? "").toUpperCase()} (${data.risk_score ?? 0})`,
      text: data.summary ?? "Signing risk check completed.",
    };
  }
  if (ep.id === "addr-risk-assess") {
    const lvl = String(data.risk_level ?? "low");
    const cls = lvl === "critical" || lvl === "high" ? "err" : lvl === "medium" ? "warn" : "ok";
    return {
      cls,
      pill: `${lvl.toUpperCase()} · ${data.risk_score ?? 0}${data.sanctioned ? " · SANCTIONED" : ""}`,
      text: data.summary ?? "Address risk check completed.",
    };
  }
  return { cls: "ok", pill: "OK", text: "Completed." };
}

async function runQuery(ev) {
  ev.preventDefault();
  const ep = activeEndpoint();
  const values = collectValues();
  const runBtn = $("run-btn");
  const pill = $("output-verdict");
  const summaryEl = $("output-summary");
  const jsonEl = $("output-json");
  const metaEl = $("run-meta");

  runBtn.disabled = true;
  pill.className = "verdict-pill warn";
  pill.textContent = "Running";
  summaryEl.textContent = `Calling ${ep.method} ${ep.path}…`;
  metaEl.textContent = "";

  const t0 = performance.now();
  try {
    let res;
    if (ep.method === "GET") {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(values)) if (v) qs.set(k, v);
      res = await fetch(`${ep.path}?${qs.toString()}`);
    } else {
      res = await fetch(ep.path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
    }
    const elapsed = Math.round(performance.now() - t0);
    const data = await res.json();
    metaEl.textContent = `HTTP ${res.status} · ${elapsed} ms`;
    jsonEl.textContent = JSON.stringify(data, null, 2);

    if (!res.ok) {
      pill.className = "verdict-pill err";
      pill.textContent = `HTTP ${res.status}`;
      summaryEl.textContent = data.error ?? "Request failed.";
    } else {
      const s = summarizeResponse(ep, data);
      pill.className = `verdict-pill ${s.cls}`;
      pill.textContent = s.pill;
      summaryEl.textContent = s.text;
    }
  } catch (err) {
    pill.className = "verdict-pill err";
    pill.textContent = "NETWORK ERROR";
    summaryEl.textContent = err instanceof Error ? err.message : String(err);
  } finally {
    runBtn.disabled = false;
  }
}

async function loadCatalog() {
  const chip = $("service-status");
  const chipText = $("service-status-text");
  try {
    const res = await fetch("/api/miners/catalog");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    for (const m of data.miners ?? []) {
      state.catalog.set(m.slug, m);
    }
    $("stat-miners").textContent = String((data.miners ?? []).length || MINERS.length);
    const totalIntents = (data.miners ?? []).reduce((sum, m) => sum + (m.intents?.length ?? 0), 0);
    $("stat-intents").textContent = String(totalIntents || 5);

    const si = data.sanctions_index;
    if (si?.ready) {
      $("stat-sanctions").textContent = `${Number(si.total_records).toLocaleString("en-US")} (${si.lists_checked.join(" · ")})`;
      chip.className = "status-chip";
      chipText.textContent = "All miners operational";
    } else {
      $("stat-sanctions").textContent = "Syncing index";
      chip.className = "status-chip warn";
      chipText.textContent = "Sanctions index syncing";
    }
    renderStageHeader();
  } catch {
    chip.className = "status-chip down";
    chipText.textContent = "Catalog unreachable";
    $("stat-sanctions").textContent = "Unavailable";
  }
}

function renderAll() {
  renderMinerList();
  renderStageHeader();
  renderEndpointTabs();
  renderForm();
  resetOutput();
}

$("tester-form").addEventListener("submit", runQuery);

$("copy-curl-btn").addEventListener("click", async () => {
  const btn = $("copy-curl-btn");
  try {
    await navigator.clipboard.writeText(buildCurlCommand());
    btn.textContent = "Copied curl";
    setTimeout(() => { btn.textContent = "Copy curl"; }, 1800);
  } catch {
    btn.textContent = "Copy failed";
  }
});

$("copy-sha-btn").addEventListener("click", async () => {
  const btn = $("copy-sha-btn");
  const sha = state.catalog.get(activeMiner().slug)?.sha256;
  if (!sha) return;
  try {
    await navigator.clipboard.writeText(sha);
    btn.textContent = "Copied SHA-256";
    setTimeout(() => { btn.textContent = "Copy SHA-256"; }, 1800);
  } catch {
    btn.textContent = "Copy failed";
  }
});

document.querySelectorAll(".chapter-btn[data-seek]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const video = $("demo-video");
    if (!video) return;
    video.currentTime = Number(btn.dataset.seek || 0);
    video.play().catch(() => {});
  });
});

renderAll();
loadCatalog();
