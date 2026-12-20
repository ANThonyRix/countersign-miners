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
          { label: "Rosoboronexport (EN)", values: { name: "Rosoboronexport" } },
          { label: "Рособоронэкспорт (RU)", values: { name: "Рособоронэкспорт" } },
          { label: "Haqqani Network (UN/UK)", values: { name: "Haqqani Network" } },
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
    name: "Countersign Live TLS X.509 & CVE/CVSS Security Verifier",
    shortTitle: "Direct Node TLS X.509 handshake + NIST NVD v2, OSV.dev, CISA KEV, FIRST EPSS",
    description: "Live deterministic TLS certificate chain verification and authoritative CVE/CVSS vulnerability intelligence combining NIST NVD, OSV.dev, CISA Known Exploited Vulnerabilities, and FIRST EPSS.",
    intents: ["SSL_VERIFICATION_CERT", "CVE_LOOKUP_CVSS"],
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
          { name: "cve_id", label: "CVE identifier", type: "text", required: true, placeholder: "CVE-2021-44228" },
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
    shortTitle: "Fintraffic Digitraffic AIS & Portnet + Open-Meteo Marine across 27 global ports",
    description: "Live Baltic/Finnish AIS vessel telemetry and Portnet port calls paired with real-time Open-Meteo Marine sea-state & coastal wind disruption scoring across 27 major global ports.",
    intents: ["VESSEL_TELEMETRY_VERIFY_GENERAL", "LIVE_PORT_CONGESTION_GENERAL", "SHIPMENT_DELAY_RISK_GENERAL"],
    endpoints: [
      {
        id: "port",
        method: "GET",
        path: "/api/miners/countersign-maritime/port",
        intent: "LIVE_PORT_CONGESTION_GENERAL",
        fields: [
          { name: "port", label: "Port name or UN/LOCODE", type: "text", required: true, placeholder: "Rotterdam" },
        ],
        presets: [
          { label: "Rotterdam (NLRTM)", values: { port: "Rotterdam" } },
          { label: "Helsinki (FIHEL · Portnet)", values: { port: "Helsinki" } },
          { label: "Singapore (SGSIN)", values: { port: "Singapore" } },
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
          { name: "shipment", label: "Shipment route & operational context", type: "textarea", required: true, placeholder: "Container shipment from Shanghai to Rotterdam via Suez Canal..." },
        ],
        presets: [
          { label: "Shanghai → Rotterdam (Suez)", values: { shipment: "Container shipment from Shanghai (CNSHA) to Rotterdam (NLRTM) via Suez Canal, tight deadline" } },
          { label: "Helsinki → Tallinn (short sea)", values: { shipment: "Ro-Ro trailer from Helsinki (FIHEL) to Tallinn (EETLL), standard schedule" } },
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
  $("output-json").textContent = "// Live JSON response matching Telegraph V2 intent_mapping will appear here.";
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
    const cls = lvl === "critical" || lvl === "high" ? "err" : lvl === "moderate" ? "warn" : "ok";
    return { cls, pill: `${lvl.toUpperCase()} · ${Math.round((data.delay_probability ?? 0) * 100)}%`, text: data.summary ?? "Risk assessed." };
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

renderAll();
loadCatalog();
