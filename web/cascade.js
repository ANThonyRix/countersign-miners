const SAMPLE_SLA =
  "Monthly fee is AUD 100,000. SLA requires 99.5% uptime with 5% service credit per 24 hours of outage, capped at 25% of monthly fee. The customer may terminate if an outage lasts longer than 72 hours. Service was down for 168 hours from 2026-12-01 to 2026-12-08.";

const state = {
  mode: "detonate",
  duration: "7d",
  scenario: "baseline",
  activeHorizon: "7d",
  lastPayload: null,
  lastResponse: null,
  selectedNodeId: null,
  nodeIndex: new Map(),
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(str, max) {
  const s = String(str ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function riskClass(level) {
  const l = String(level ?? "").toLowerCase();
  if (l === "critical" || l === "severe" || l === "high") return "pill-err";
  if (l === "moderate" || l === "medium") return "pill-warn";
  if (l === "low") return "pill-ok";
  return "pill-neutral";
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll("[data-mode-val]").forEach((btn) => {
    const active = btn.dataset.modeVal === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  const asofWrap = $("asof-wrap");
  asofWrap.hidden = mode !== "replay";
}

function setDuration(dur) {
  state.duration = dur;
  state.activeHorizon = dur;
  document.querySelectorAll("[data-dur-val]").forEach((btn) => {
    const active = btn.dataset.durVal === dur;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  syncHorizonTabs();
}

function setScenario(scen) {
  state.scenario = scen;
  document.querySelectorAll("[data-scen-val]").forEach((btn) => {
    const active = btn.dataset.scenVal === scen;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}

function syncHorizonTabs() {
  document.querySelectorAll("[data-htab]").forEach((btn) => {
    const active = btn.dataset.htab === state.activeHorizon;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  if (state.lastResponse) renderHorizonPanel(state.lastResponse);
}

function buildPayload() {
  const payload = {
    shipment: $("input-target").value.trim(),
    duration: state.duration,
    mode: state.mode,
    scenario: state.scenario,
  };
  const asOf = $("input-asof").value.trim();
  if (state.mode === "replay" && asOf) payload.as_of = asOf;
  const contract = $("input-contract").value.trim();
  if (contract) payload.contract_terms = contract;
  const fpState = $("select-fp-state")?.value?.trim();
  const fpSector = $("select-fp-sector")?.value?.trim();
  if (fpState) payload.footprint_state = fpState;
  if (fpSector) payload.footprint_sector = fpSector;
  return payload;
}

function buildMcpSnippet(payload) {
  const mcpObj = {
    tool: "telegraph_ask_miner",
    arguments: {
      miner: "countersign-supply-chain",
      intent: "SHIPMENT_DELAY_RISK_GENERAL",
      params: { shipment: payload.shipment },
      question: `Assess ${payload.duration} (${payload.scenario}) supply-chain disruption risk for ${payload.shipment}.`,
    },
  };
  return JSON.stringify(mcpObj, null, 2);
}

function buildCurl(payload) {
  const origin = window.location.origin;
  const body = JSON.stringify(payload).replace(/'/g, "'\\''");
  return `curl -sS -X POST "${origin}/api/miners/countersign-supply-chain/propagate" -H "Content-Type: application/json" -d '${body}'`;
}

function renderHorizonPanel(data) {
  const h = data.horizons?.[state.activeHorizon];
  if (!h) {
    $("horizon-impact").textContent = "No horizon projection available.";
    $("horizon-assumptions").innerHTML = "";
    $("horizon-invalidations").innerHTML = "";
    return;
  }
  $("horizon-impact").textContent = h.operational_impact ?? "";
  const scenAssump = data.scenario_envelope?.scenario_assumptions ?? [];
  const scenInval = data.scenario_envelope?.invalidation_conditions ?? [];
  $("horizon-assumptions").innerHTML = [...scenAssump, ...(h.assumptions ?? [])]
    .map((a) => `<li>${escapeHtml(a)}</li>`)
    .join("");
  $("horizon-invalidations").innerHTML = [...scenInval, ...(h.invalidation_conditions ?? [])]
    .map((c) => `<li>${escapeHtml(c)}</li>`)
    .join("");
}

function renderPartners(data) {
  const rows = data.partner_integrations ?? [];
  const tbody = $("partners-tbody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted">No partner calls recorded.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows
    .map((p) => {
      const cls = p.status === "live_ok" ? "pill-ok" : p.status === "skipped" ? "pill-neutral" : "pill-err";
      const ms = typeof p.elapsed_ms === "number" ? `${p.elapsed_ms} ms` : "—";
      const note = p.note ? `<span class="quote-snippet">${escapeHtml(p.note)}</span>` : "";
      return `
        <tr>
          <td><strong>${escapeHtml(p.builder)}</strong> · ${escapeHtml(p.service)}${note}</td>
          <td><span class="pill ${cls}">${escapeHtml(p.status)}</span></td>
          <td class="mono">${escapeHtml(ms)}</td>
          <td class="mono">${escapeHtml(p.items_contributed)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderFootingTable(data) {
  const orgs = data.propagation_orders?.order_2_dependent_organisations ?? [];
  $("footing-count").textContent = `${orgs.length} link${orgs.length === 1 ? "" : "s"}`;
  const tbody = $("footing-tbody");
  if (!orgs.length) {
    const ace = (data.partner_integrations ?? []).find((p) => p.builder === "ace");
    const msg = ace?.note || "No bilateral supplier/customer links returned by osuwon-footing for this target/cutoff.";
    tbody.innerHTML = `<tr><td colspan="6" class="muted">${escapeHtml(msg)}</td></tr>`;
    return;
  }
  tbody.innerHTML = orgs
    .map((o) => {
      const dirLabel = o.direction === "relies_on_target" ? "Relies on target" : "Supplies target";
      const supplies = [o.supplies, o.service].filter(Boolean).join(" — ");
      const quoteHtml = o.quote ? `<span class="quote-snippet">“${escapeHtml(o.quote)}”</span>` : "";
      const srcLink = o.source_url
        ? `<a href="${escapeHtml(o.source_url)}" target="_blank" rel="noopener">${escapeHtml(o.source_type || "Primary source")}</a>`
        : `<span class="muted">${escapeHtml(o.source)}</span>`;
      return `
        <tr>
          <td><strong>${escapeHtml(o.organisation)}</strong></td>
          <td><span class="pill pill-neutral">${escapeHtml(dirLabel)}</span></td>
          <td>${escapeHtml(supplies || o.relation)}</td>
          <td><span class="pill pill-warn mono">${escapeHtml(o.effect || "unknown")}</span></td>
          <td class="mono">${escapeHtml(o.source_date || "—")}</td>
          <td>${srcLink}${quoteHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderTerminalsTable(data) {
  const ops = data.terminal_operations ?? [];
  const panel = $("terminals-panel");
  if (!ops.length) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  $("terminals-count").textContent = `${ops.length} terminal${ops.length === 1 ? "" : "s"}`;
  $("terminals-tbody").innerHTML = ops
    .map((t) => {
      const quoteHtml = t.quote ? `<span class="quote-snippet">“${escapeHtml(t.quote)}”</span>` : "";
      const srcLink = t.source_url
        ? `<a href="${escapeHtml(t.source_url)}" target="_blank" rel="noopener">Productivity Commission Report No. 99 (CC BY 4.0)</a>`
        : `<span class="muted">${escapeHtml(t.source)}</span>`;
      return `
        <tr>
          <td><strong>${escapeHtml(t.operator)}</strong></td>
          <td>${escapeHtml(t.port)}</td>
          <td><span class="pill pill-ok">${escapeHtml(t.relation || "operates a terminal at")}</span></td>
          <td><span class="pill pill-neutral mono">${escapeHtml(t.as_of_label || `as of ${t.as_of || "2022"}`)}</span></td>
          <td>${srcLink}${quoteHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderPortsTable(data) {
  const ports = data.ports_assessed ?? [];
  $("ports-count").textContent = `${ports.length} port${ports.length === 1 ? "" : "s"}`;
  const tbody = $("ports-tbody");
  if (!ports.length) {
    const msg =
      data.mode === "replay"
        ? "Live current port telemetry intentionally excluded in Replay mode to prevent post-as_of data leakage."
        : "No linked regional ports assessed for this target.";
    tbody.innerHTML = `<tr><td colspan="7" class="muted">${escapeHtml(msg)}</td></tr>`;
    return;
  }
  tbody.innerHTML = ports
    .map((p) => {
      const mc = p.marine_conditions ?? {};
      const weather =
        mc.wave_height_m !== undefined || mc.wind_gusts_kmh !== undefined
          ? `${mc.wave_height_m ?? "—"} m · ${mc.wind_speed_kmh ?? "—"} km/h (gusts ${mc.wind_gusts_kmh ?? "—"})`
          : "—";
      const stevedores = (p.stevedores ?? []).join(", ") || "—";
      return `
        <tr>
          <td><strong>${escapeHtml(p.port)}</strong> <span class="mono muted">${escapeHtml(p.locode)}</span></td>
          <td class="mono">${escapeHtml(p.state || p.country)}</td>
          <td><span class="pill ${riskClass(p.congestion_level)}">${escapeHtml(p.congestion_level)}</span></td>
          <td class="mono">${escapeHtml(p.wait_hours)}h</td>
          <td class="mono">${escapeHtml(weather)}</td>
          <td>${escapeHtml(stevedores)}</td>
          <td class="mono">${p.soci_critical_infrastructure ? "Yes (Critical)" : "—"}</td>
        </tr>
      `;
    })
    .join("");
}

function renderGridTable(data) {
  const zones = data.grid_exposure ?? [];
  $("grid-count").textContent = `${zones.length} zone${zones.length === 1 ? "" : "s"}`;

  const hazardEl = $("hazard-strip");
  const hz = data.hazard_grid_risk;
  if (hz) {
    const fireTxt = hz.closest_fire
      ? ` · ${hz.nearby_fires_count} NSW RFS fire(s) within 50 km (closest: ${hz.closest_fire.name}, ${hz.closest_fire.distance_km ?? "?"} km${hz.closest_fire.nearest_power_asset ? `, ${hz.closest_fire.nearest_power_asset.distance_km ?? "?"} km to ${hz.closest_fire.nearest_power_asset.name}` : ""})`
      : ` · ${hz.nearby_fires_count} nearby fire(s)`;
    hazardEl.innerHTML =
      `<span><strong>#7066 Storm &amp; Power-Asset Hazard</strong> (${escapeHtml(hz.location)}, 48h forecast):</span>` +
      `<span class="pill ${riskClass(hz.risk_level)} mono">${escapeHtml(hz.risk_level)} (${escapeHtml(hz.risk_score)})</span>` +
      `<span class="mono">Gust ${escapeHtml(hz.peak_gust_kmh ?? "—")} km/h${escapeHtml(fireTxt)}</span>` +
      `<span class="muted">damage_asserted: false</span>`;
    hazardEl.hidden = false;
  } else if (data.mode === "replay") {
    hazardEl.innerHTML =
      `<span><strong>#7066 Storm &amp; Power-Asset Hazard:</strong></span>` +
      `<span class="pill pill-neutral">Skipped in Replay</span>` +
      `<span class="muted">Forecast-only + live NSW RFS fire feed excluded to guarantee zero look-ahead (per Chrysolite494).</span>`;
    hazardEl.hidden = false;
  } else {
    hazardEl.hidden = true;
    hazardEl.innerHTML = "";
  }

  const tbody = $("grid-tbody");
  if (!zones.length) {
    const aemoPartner = (data.partner_integrations ?? []).find((p) => p.builder === "Chrysolite494");
    const msg =
      aemoPartner?.note ||
      (data.mode === "replay"
        ? "Historical AEMO NEM window was skipped or unavailable for this Replay cutoff."
        : "No NEM electricity zones mapped or returned for this target.");
    tbody.innerHTML = `<tr><td colspan="6" class="muted">${escapeHtml(msg)}</td></tr>`;
    return;
  }
  tbody.innerHTML = zones
    .map((g) => {
      const avg = g.window_average_aud_mwh !== null ? `A$${Number(g.window_average_aud_mwh).toFixed(1)}` : "—";
      const peak = g.window_peak_aud_mwh !== null ? `A$${Number(g.window_peak_aud_mwh).toFixed(1)}` : "—";
      const diffPct = g.change_vs_normal_pct !== null ? `${g.change_vs_normal_pct >= 0 ? "+" : ""}${Number(g.change_vs_normal_pct).toFixed(1)}%` : "—";
      const shock =
        g.total_spot_cost_change_aud !== null
          ? `${g.total_spot_cost_change_aud >= 0 ? "+" : "-"}A$${Math.abs(Math.round(g.total_spot_cost_change_aud)).toLocaleString("en-US")}`
          : "—";
      const diffCls =
        g.change_vs_normal_pct !== null && g.change_vs_normal_pct >= 50
          ? "pill-err"
          : g.change_vs_normal_pct !== null && g.change_vs_normal_pct >= 15
            ? "pill-warn"
            : "pill-ok";
      const sectors = (g.top_sectors ?? [])
        .slice(0, 3)
        .map((s) => `${truncate(s.sector, 28)} (${s.anzsic})`)
        .join("; ");
      return `
        <tr>
          <td><strong>${escapeHtml(g.region)}</strong> <span class="mono muted">${escapeHtml(g.state)}</span></td>
          <td class="mono">${escapeHtml(g.window_start_utc.replace("T", " ").slice(0, 16) + "Z")} (${escapeHtml(g.window_hours)}h)</td>
          <td class="mono">${escapeHtml(avg)} / ${escapeHtml(peak)}</td>
          <td><span class="pill ${diffCls} mono">${escapeHtml(diffPct)}</span></td>
          <td class="mono">${escapeHtml(shock)}</td>
          <td>${escapeHtml(sectors || "—")}</td>
        </tr>
      `;
    })
    .join("");
}

function renderReplayTimeline(data) {
  const tl = data.replay_timeline;
  const panel = $("replay-timeline-panel");
  if (!tl) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  $("replay-shown-pill").textContent = `${tl.shown_events} shown`;
  $("replay-hidden-pill").textContent = `${tl.filtered_post_cutoff_events} post-cutoff hidden`;
  $("replay-timeline-sub").textContent =
    `${tl.about} Strict as_of cutoff (${tl.cutoff_as_of || "unbounded"}): ${tl.shown_events} of ${tl.total_events_in_feed} public-statement events visible; ${tl.filtered_post_cutoff_events} later events hidden to prevent look-ahead.`;

  const shelvesBar = $("replay-shelves-bar");
  if (tl.latest_shelves && tl.latest_shelves.states) {
    const labels = { 2: "major gaps", 1: "some gaps", 0: "normal" };
    const chips = Object.entries(tl.latest_shelves.states)
      .map(([st, lvl]) => `<span class="shelf-chip lvl-${escapeHtml(lvl)}">${escapeHtml(st)} · ${escapeHtml(labels[lvl] ?? String(lvl))}</span>`)
      .join("");
    shelvesBar.innerHTML =
      `<span>Latest reported shelf impact &le; cutoff (<span class="mono">${escapeHtml(tl.latest_shelves.date)}</span>):</span>` +
      chips +
      `<a href="${escapeHtml(tl.latest_shelves.source_url)}" target="_blank" rel="noopener">${escapeHtml(tl.latest_shelves.source_name)}</a>`;
    shelvesBar.hidden = false;
  } else {
    shelvesBar.hidden = true;
    shelvesBar.innerHTML = "";
  }

  const tbody = $("replay-timeline-tbody");
  if (!tl.events.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">Zero events on or before ${escapeHtml(tl.cutoff_as_of || "cutoff")} (${escapeHtml(tl.filtered_post_cutoff_events)} post-cutoff events excluded — zero look-ahead verified).</td></tr>`;
    return;
  }
  tbody.innerHTML = tl.events
    .map((ev) => {
      const isWow = ev.case_relation === "woolworths_incident";
      const scopePill = isWow
        ? `<span class="pill pill-err">Woolworths case</span>`
        : `<span class="pill pill-neutral">Separate Dec 2026</span>`;
      const quoteHtml = ev.quote ? `<span class="quote-snippet">“${escapeHtml(ev.quote)}”</span>` : "";
      return `
        <tr>
          <td class="mono">${escapeHtml(ev.date)}</td>
          <td><strong>${escapeHtml(ev.who)}</strong></td>
          <td>${scopePill}</td>
          <td>${escapeHtml(ev.what)}${quoteHtml}</td>
          <td><a href="${escapeHtml(ev.source_url)}" target="_blank" rel="noopener">${escapeHtml(ev.source_name)}</a></td>
        </tr>
      `;
    })
    .join("");
}

function renderAttributionAndUnknowns(data) {
  const attr = data.attribution_separation ?? {};
  const labels = {
    delay_probability_and_scenario_source: "Delay probability & scenario projection",
    bilateral_links_source: "Confirmed bilateral links (osuwon-footing #7039)",
    port_telemetry_source: "Regional port telemetry (Countersign Maritime #6596)",
    grid_exposure_source: "Regional electricity grid exposure (Chrysolite494 #6895 / AEMO Grid Exposure)",
    hazard_grid_risk_source: "Storm, fire & power-asset proximity (Chrysolite494 #7066)",
    market_reaction_source: "ASX share price & reaction context (MrNetwork / Truvian #7052)",
    replay_timeline_source: "Incident Replay timeline (Go Hard Sensei · Knock-on incident.json)",
  };
  $("attribution-dl").innerHTML = Object.entries(attr)
    .map(([k, v]) => `<dt>${escapeHtml(labels[k] || k)}</dt><dd>${escapeHtml(v)}</dd>`)
    .join("");

  $("unknowns-list").innerHTML = (data.unknowns ?? [])
    .map((u) => `<li>${escapeHtml(u)}</li>`)
    .join("");
}

function renderFootprintAndProvenance(data) {
  const fp = data.enterprise_footprint;
  const fpPanel = $("footprint-panel");
  if (fp) {
    fpPanel.hidden = false;
    const labelMap = {
      direct_confirmed: ["DIRECT CONFIRMED", "pill-err"],
      indirect_regional_or_sector: ["INDIRECT EXPOSURE", "pill-warn"],
      low_or_unlinked: ["LOW / UNLINKED", "pill-ok"],
    };
    const [badgeText, badgeCls] = labelMap[fp.exposure_level] ?? [fp.exposure_level, "pill-neutral"];
    const badge = $("footprint-badge");
    badge.textContent = badgeText;
    badge.className = `pill ${badgeCls}`;
    $("footprint-sub").textContent = `Footprint filter: ${[fp.state, fp.sector].filter(Boolean).join(" · ") || "General"} — evaluated from live ports, AEMO NEM state grid, Replay shelves, and ABS/sector links.`;
    $("footprint-paths").innerHTML = (fp.exposure_paths ?? []).length
      ? fp.exposure_paths
          .map((p) => `<li><strong>[${escapeHtml(p.layer)}]</strong> ${escapeHtml(p.summary)} <span class="muted">(${escapeHtml(p.source)})</span></li>`)
          .join("")
      : `<li class="muted">No direct or regional exposure paths matched for this state/sector filter under the active target and cutoff.</li>`;
    const sociEl = $("footprint-soci");
    if (fp.soci_critical_infrastructure_context) {
      sociEl.hidden = false;
      sociEl.textContent = fp.soci_critical_infrastructure_context;
    } else {
      sociEl.hidden = true;
    }
    $("footprint-gaps").textContent = (fp.unverified_gaps ?? []).join(" ");
  } else {
    fpPanel.hidden = true;
  }

  const mkt = data.market_reaction;
  const mktPanel = $("market-panel");
  if (mkt) {
    mktPanel.hidden = false;
    const chg = mkt.change_pct !== null ? `${mkt.change_pct >= 0 ? "+" : ""}${Number(mkt.change_pct).toFixed(2)}%` : "—";
    const badge = $("market-badge");
    badge.textContent = `ASX:${mkt.ticker} A$${Number(mkt.price_aud).toFixed(2)} (${chg})`;
    badge.className = `pill ${mkt.change_pct !== null && mkt.change_pct < -2 ? "pill-err" : mkt.change_pct !== null && mkt.change_pct > 0 ? "pill-ok" : "pill-neutral"} mono`;
    $("market-sub").textContent =
      mkt.mode === "historical_close"
        ? `Replay historical close on ${mkt.as_of} (${mkt.market_status || "strict <= as_of"}) · ${mkt.sources}`
        : `Live 4-feed median (${mkt.sources}) · ${mkt.market_status || ""}`;
    const adjParts = [];
    if (mkt.previous_close_aud !== null) adjParts.push(`Previous close A$${Number(mkt.previous_close_aud).toFixed(2)}`);
    if (mkt.index_change_pct !== null) adjParts.push(`S&P/ASX 200 ${mkt.index_change_pct >= 0 ? "+" : ""}${Number(mkt.index_change_pct).toFixed(2)}%`);
    if (mkt.market_adjusted_pct !== null) adjParts.push(`Market-adjusted ${mkt.market_adjusted_pct >= 0 ? "+" : ""}${Number(mkt.market_adjusted_pct).toFixed(2)}%`);
    if (mkt.market_value_change_aud_m !== null) adjParts.push(`Est. value delta ${mkt.market_value_change_aud_m >= 0 ? "+" : "-"}A$${Math.abs(Number(mkt.market_value_change_aud_m)).toFixed(1)}M`);
    $("market-summary").textContent = `${mkt.company || mkt.ticker}: A$${Number(mkt.price_aud).toFixed(2)}${adjParts.length ? ` · ${adjParts.join(" · ")}` : ""}.`;
    $("market-disclaimer").textContent = mkt.disclaimer;
  } else {
    mktPanel.hidden = true;
  }

  const ti = data.truvian_cascade_intel;
  const tiPanel = $("truvian-intel-panel");
  if (tiPanel) {
    const items = [];
    if (ti?.io_scenarios) {
      items.push(`<li><strong>ABS 2023–24 I-O (${escapeHtml(ti.io_scenarios.industry)}):</strong> ${escapeHtml(ti.io_scenarios.brief)} — ${escapeHtml(ti.io_scenarios.answer)}</li>`);
    }
    if (ti?.shared_vendors) {
      const names = (ti.shared_vendors.vendors || []).slice(0, 6).map((v) => `${v.vendor} (${v.tier})`).join(", ");
      items.push(`<li><strong>Shared peer vendors (${escapeHtml(ti.shared_vendors.domains.join(" vs "))}, #7068):</strong> ${escapeHtml(ti.shared_vendors.brief)}${names ? ` — ${escapeHtml(names)}` : ""}. <code>shared_infra_is_causal: false</code>.</li>`);
    }
    if (ti?.soci_duties) {
      items.push(`<li><strong>Conditional SOCI Act duties (${escapeHtml(ti.soci_duties.sector)}, #7052):</strong> ${escapeHtml(ti.soci_duties.brief)} — ${escapeHtml(ti.soci_duties.answer.slice(0, 320))}${ti.soci_duties.answer.length > 320 ? "…" : ""} <em>(General information, not legal advice.)</em></li>`);
    }
    if (items.length) {
      tiPanel.hidden = false;
      $("truvian-intel-badge").textContent = `${items.length}/3 routes live`;
      $("truvian-intel-badge").className = "pill pill-ok mono";
      $("truvian-intel-list").innerHTML = items.join("");
    } else {
      tiPanel.hidden = true;
    }
  }

  const prov = data.telegraph_provenance;
  const tbody = $("provenance-tbody");
  if (!prov || !prov.verified_receipts?.length) {
    $("provenance-count").textContent = "0 receipts";
    tbody.innerHTML = `<tr><td colspan="6" class="muted">No Telegraph provenance receipts returned.</td></tr>`;
    return;
  }
  $("provenance-sub").textContent = prov.browser_fanout_disclosure;
  $("provenance-count").textContent = `${prov.verified_receipts.length} verified receipts`;
  tbody.innerHTML = prov.verified_receipts
    .map((r) => {
      const shortHash = r.receipt_hash ? `${r.receipt_hash.slice(0, 10)}…${r.receipt_hash.slice(-6)}` : "—";
      return `
        <tr>
          <td><strong>#${escapeHtml(r.miner_id)}</strong> <span class="mono">${escapeHtml(r.slug)}</span></td>
          <td>${escapeHtml(r.builder)}</td>
          <td class="mono">${escapeHtml(r.intent)}</td>
          <td class="mono">${r.epoch_id ? `Epoch ${escapeHtml(r.epoch_id)}` : "—"} · ${escapeHtml(r.verified_utc)}</td>
          <td class="mono" title="${escapeHtml(r.receipt_hash)}">${escapeHtml(shortHash)}<span class="quote-snippet">${escapeHtml(r.note)}</span></td>
          <td><a href="${escapeHtml(r.verify_url)}" target="_blank" rel="noopener">Verify signal</a></td>
        </tr>
      `;
    })
    .join("");
}

function renderPrecedentAndContract(data) {
  const prec = data.historical_precedent;
  const precPanel = $("precedent-panel");
  if (prec) {
    precPanel.hidden = false;
    $("precedent-title").textContent = prec.event ?? "";
    $("precedent-date").textContent = prec.date ?? "";
    $("precedent-facts").textContent = prec.confirmed_facts ?? "";
    $("precedent-note").textContent = prec.note ?? "";
    const link = $("precedent-link");
    link.href = prec.source_url ?? "#";
    link.textContent = prec.source_url ?? "Primary source";
  } else {
    precPanel.hidden = true;
  }

  const ce = data.contractual_exposure;
  const contractPanel = $("contract-panel");
  if (ce) {
    contractPanel.hidden = false;
    const verdict = ce.verdict || (ce.error ? "UNAVAILABLE" : "EVALUATED");
    const pill = $("contract-verdict");
    pill.textContent = verdict;
    pill.className = `pill ${ce.error ? "pill-err" : verdict.toLowerCase() === "unclear" ? "pill-warn" : verdict.toLowerCase() === "non-compliant" ? "pill-err" : "pill-ok"}`;
    $("contract-summary").textContent = ce.disruption_cost?.summary || ce.summary || ce.error || "";
    if (ce.disclaimer) $("contract-disclaimer").textContent = ce.disclaimer;

    const byLen = ce.disruption_cost?.providers?.[0]?.by_length ?? [];
    const costWrap = $("contract-cost-wrap");
    if (byLen.length) {
      costWrap.hidden = false;
      $("contract-cost-tbody").innerHTML = byLen
        .map((row) => {
          const amt = row.amount_owed === null || row.amount_owed === undefined
            ? "Unstated"
            : `${row.currency ? `${row.currency} ` : ""}${Number(row.amount_owed).toLocaleString("en-US")}`;
          const cap = row.cap_reached === true ? "Yes (cap)" : row.cap_reached === false ? "No" : "—";
          const term = row.can_terminate === true ? "Yes" : row.can_terminate === false ? "No" : "Unstated";
          const termCls = row.can_terminate === true ? "pill-err" : row.can_terminate === false ? "pill-ok" : "pill-neutral";
          return `
            <tr>
              <td class="mono">${escapeHtml(row.length)}</td>
              <td class="mono"><strong>${escapeHtml(amt)}</strong></td>
              <td>${escapeHtml(cap)}</td>
              <td><span class="pill ${termCls}">${escapeHtml(term)}</span></td>
            </tr>
          `;
        })
        .join("");
    } else {
      costWrap.hidden = true;
    }

    const missArr = Array.isArray(ce.missing) && ce.missing.length
      ? ce.missing
      : (ce.disruption_cost?.providers?.[0]?.missing ?? []);
    const missEl = $("contract-missing");
    if (missArr.length) {
      missEl.hidden = false;
      missEl.textContent = `Missing facts needed: ${missArr.join("; ")}`;
    } else {
      missEl.hidden = true;
    }

    const obs = Array.isArray(ce.obligations) ? ce.obligations : [];
    $("contract-obligations").innerHTML = obs
      .map((item) => `<li>${escapeHtml(typeof item === "string" ? item : JSON.stringify(item))}</li>`)
      .join("");
  } else {
    contractPanel.hidden = true;
  }
}

function showInspector(nodeInfo) {
  state.selectedNodeId = nodeInfo.id;
  $("insp-title").textContent = nodeInfo.title;
  const badge = $("insp-badge");
  badge.textContent = nodeInfo.badge;
  badge.className = `pill ${nodeInfo.badgeClass}`;
  $("insp-body").textContent = nodeInfo.body;

  const metaEl = $("insp-meta");
  metaEl.innerHTML = (nodeInfo.meta ?? [])
    .map(([k, v, isLink]) => {
      const valHtml = isLink && v
        ? `<a href="${escapeHtml(v)}" target="_blank" rel="noopener">${escapeHtml(truncate(v, 54))}</a>`
        : escapeHtml(v ?? "—");
      return `<div><dt>${escapeHtml(k)}</dt><dd class="${isLink ? "" : "mono"}">${valHtml}</dd></div>`;
    })
    .join("");

  // Highlight selected node & connected edges in SVG
  const svg = $("propagation-svg");
  svg.querySelectorAll(".svg-node").forEach((el) => {
    el.classList.toggle("selected", el.dataset.nodeId === nodeInfo.id);
  });
  svg.querySelectorAll(".svg-edge").forEach((el) => {
    const connected = el.dataset.from === nodeInfo.id || el.dataset.to === nodeInfo.id;
    el.classList.toggle("active", connected);
    el.classList.toggle("dim", !connected);
  });
}

function renderGraph(data) {
  const svg = $("propagation-svg");
  const empty = $("graph-empty");
  state.nodeIndex.clear();

  const ports = data.ports_assessed ?? [];
  const grids = data.grid_exposure ?? [];
  const orgs = data.propagation_orders?.order_2_dependent_organisations ?? [];
  const industries = data.propagation_orders?.order_3_industries_and_regions ?? [];

  const leftItems = [];
  const isDirectPortOp = String(data.target || "").toLowerCase().includes("dp world");
  ports.forEach((p) => leftItems.push({ kind: "port", p }));
  if (ports.length > 0 && grids.length > 0) leftItems.push({ spacer: true });
  grids.forEach((g) => leftItems.push({ kind: "grid", g }));

  const leftCount = leftItems.length;
  const rightTopCount = orgs.length;
  const rightBotCount = industries.length;
  const rightTotal = rightTopCount + rightBotCount + (rightTopCount > 0 && rightBotCount > 0 ? 1 : 0);

  const rowH = 58;
  const rows = Math.max(4, leftCount, rightTotal);
  const svgH = Math.max(420, 74 + rows * rowH + 24);
  const svgW = 920;
  svg.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);

  const centerNode = {
    id: "target-root",
    x: 345,
    y: Math.round(svgH / 2 - 36),
    w: 220,
    h: 72,
    title: data.target,
    sub: data.corporate_identity?.lei ? `LEI ${data.corporate_identity.lei}` : `${data.mode.toUpperCase()} · ${data.duration}`,
    kind: "target",
    info: {
      id: "target-root",
      title: data.target,
      badge: `${String(data.risk_level || "moderate").toUpperCase()} · ${Math.round((data.delay_probability ?? 0) * 100)}%`,
      badgeClass: riskClass(data.risk_level),
      body: data.summary,
      meta: [
        ["Legal Name (GLEIF)", data.corporate_identity?.legal_name || "Unresolved"],
        ["GLEIF LEI (#6515)", data.corporate_identity?.lei || "—"],
        ["Shared Infra Causal", String(data.shared_infra_is_causal)],
        ["Order 1 Direct Services", (data.propagation_orders?.order_1_direct ?? []).join("; ") || "—"],
      ],
    },
  };
  state.nodeIndex.set(centerNode.id, centerNode.info);

  const placedNodes = [centerNode];
  const edges = [];

  // Left column: Regional gateway ports (#6596) + AEMO NEM grid (#6895)
  const leftStartY = Math.round((svgH - Math.max(1, leftCount) * rowH) / 2) + 8;
  leftItems.forEach((entry, i) => {
    if (entry.spacer) return;
    const y = leftStartY + i * rowH;
    if (entry.kind === "port") {
      const p = entry.p;
      const id = `port:${p.locode}`;
      const mc = p.marine_conditions ?? {};
      const info = {
        id,
        title: `Port of ${p.port} (${p.locode})`,
        badge: `${String(p.congestion_level).toUpperCase()} · ${p.wait_hours}h`,
        badgeClass: riskClass(p.congestion_level),
        body: isDirectPortOp
          ? `Confirmed DP World container terminal port. Live Open-Meteo marine telemetry reports ${p.congestion_level} disruption (${p.wait_hours}h est. wait).`
          : `Regional Australian gateway context via Countersign Maritime (#6596). Live Open-Meteo marine telemetry reports ${p.congestion_level} disruption (${p.wait_hours}h est. wait). Specific supplier-to-port routing is unverified unless explicitly sourced.`,
        meta: [
          ["Evidence Class", "live_telemetry"],
          ["State / SOCI Critical", `${p.state || p.country} · ${p.soci_critical_infrastructure ? "SOCI Critical" : "Standard"}`],
          ["Wave / Wind / Gusts", `${mc.wave_height_m ?? "—"}m / ${mc.wind_speed_kmh ?? "—"} km/h / ${mc.wind_gusts_kmh ?? "—"} km/h`],
          ["Stevedores", (p.stevedores ?? []).join(", ") || "—"],
        ],
      };
      state.nodeIndex.set(id, info);
      placedNodes.push({
        id,
        x: 24,
        y,
        w: 224,
        h: 46,
        title: `${p.port} (${p.locode})`,
        sub: `${String(p.congestion_level).toUpperCase()} · ${p.wait_hours}h · ${mc.wind_gusts_kmh ?? "—"} km/h`,
        kind: "port",
        info,
      });
      edges.push({
        from: id,
        to: centerNode.id,
        x1: 248,
        y1: y + 23,
        x2: centerNode.x,
        y2: centerNode.y + 36,
        cls: isDirectPortOp ? "port-confirmed" : "port-unverified",
      });
    } else if (entry.kind === "grid") {
      const g = entry.g;
      const id = `grid:${g.region}`;
      const avg = g.window_average_aud_mwh !== null ? `A$${Number(g.window_average_aud_mwh).toFixed(1)}/MWh` : "—";
      const diffPct = g.change_vs_normal_pct !== null ? `${g.change_vs_normal_pct >= 0 ? "+" : ""}${Number(g.change_vs_normal_pct).toFixed(1)}%` : "—";
      const shock =
        g.total_spot_cost_change_aud !== null
          ? `${g.total_spot_cost_change_aud >= 0 ? "+" : "-"}A$${Math.abs(Math.round(g.total_spot_cost_change_aud)).toLocaleString("en-US")}`
          : "—";
      const info = {
        id,
        title: `AEMO NEM ${g.region} (${g.state})`,
        badge: `${avg} (${diffPct})`,
        badgeClass: g.change_vs_normal_pct !== null && g.change_vs_normal_pct >= 50 ? "pill-err" : g.change_vs_normal_pct !== null && g.change_vs_normal_pct >= 15 ? "pill-warn" : "pill-ok",
        body: g.outage_note,
        meta: [
          ["Provider", "Chrysolite494 / AEMO Grid Exposure"],
          ["Graph Link Attribution", "Countersign regional context (state-level market data, not company-specific)"],
          ["Window (UTC)", `${g.window_start_utc} (${g.window_hours}h)`],
          ["Avg / Peak / Normal", `${avg} / A$${g.window_peak_aud_mwh ?? "—"} / A$${g.normal_aud_mwh ?? "—"}`],
          ["State Spot Shock", `${shock} (supply_lost: null)`],
          ["Top Sectors", (g.top_sectors ?? []).slice(0, 3).map((s) => `${s.sector} (${s.anzsic})`).join("; ") || "—"],
        ],
      };
      state.nodeIndex.set(id, info);
      placedNodes.push({
        id,
        x: 24,
        y,
        w: 224,
        h: 46,
        title: `AEMO Grid ${g.region} (${g.state})`,
        sub: `${avg} · ${diffPct} vs normal`,
        kind: "grid",
        info,
      });
      edges.push({
        from: id,
        to: centerNode.id,
        x1: 248,
        y1: y + 23,
        x2: centerNode.x,
        y2: centerNode.y + 36,
        cls: "grid-link",
      });
    }
  });

  // Right column: Order 2 osuwon-footing orgs (top) + Order 3 industries (bottom)
  const rightItems = [];
  orgs.forEach((o, idx) => {
    const id = `org:${idx}:${o.organisation}`;
    const dirTag = o.direction === "relies_on_target" ? "Relies on target" : "Supplies target";
    const info = {
      id,
      title: o.organisation,
      badge: `effect: ${o.effect || "unknown"}`,
      badgeClass: "pill-warn",
      body: o.quote ? `Verbatim source quote: “${o.quote}”` : o.relation,
      meta: [
        ["Provider", "osuwon-footing by ace (#7039)"],
        ["Direction", dirTag],
        ["Supplies / Service", [o.supplies, o.service].filter(Boolean).join(" — ") || o.relation],
        ["Document Date / Status", `${o.source_date || "—"} · ${o.status || "current"}`],
        ["Port Linkage", o.port_linkage || "unverified_not_in_source"],
        ["Primary Source URL", o.source_url || "", true],
      ],
    };
    state.nodeIndex.set(id, info);
    rightItems.push({
      id,
      title: o.organisation,
      sub: `${dirTag} · effect:${o.effect || "unknown"}`,
      kind: "org",
      cls: "org-link",
      info,
    });
  });

  if (orgs.length > 0 && industries.length > 0) {
    rightItems.push({ spacer: true });
  }

  industries.forEach((ind, idx) => {
    const id = `ind:${idx}:${ind.industry}`;
    const info = {
      id,
      title: ind.industry,
      badge: "scenario_projection",
      badgeClass: "pill-neutral",
      body: ind.mechanism,
      meta: [
        ["Evidence Class", ind.evidence_class || "scenario_projection"],
        ["Regions", (ind.regions ?? []).join(", ") || "—"],
        ["Reference Basis", ind.reference_source || "—"],
      ],
    };
    state.nodeIndex.set(id, info);
    rightItems.push({
      id,
      title: ind.industry,
      sub: `${(ind.regions ?? []).slice(0, 3).join(", ")} · scenario`,
      kind: "ind",
      cls: "ind-link",
      info,
    });
  });

  const rightStartY = Math.round((svgH - Math.max(1, rightItems.length) * rowH) / 2) + 8;
  rightItems.forEach((item, i) => {
    if (item.spacer) return;
    const y = rightStartY + i * rowH;
    placedNodes.push({
      id: item.id,
      x: 644,
      y,
      w: 252,
      h: 46,
      title: item.title,
      sub: item.sub,
      kind: item.kind,
      info: item.info,
    });
    edges.push({
      from: centerNode.id,
      to: item.id,
      x1: centerNode.x + centerNode.w,
      y1: centerNode.y + 36,
      x2: 644,
      y2: y + 23,
      cls: item.cls,
    });
  });

  const colHeaders = `
    <text x="24" y="26" class="svg-col-label">Ports (#6596) &amp; AEMO Grid (State)</text>
    <text x="345" y="26" class="svg-col-label">Target &amp; GLEIF LEI (#6515)</text>
    <text x="644" y="26" class="svg-col-label">Footing Links (#7039) &amp; Industries</text>
  `;

  const edgeSvg = edges
    .map((e) => {
      const cx1 = Math.round(e.x1 + (e.x2 - e.x1) * 0.48);
      const cx2 = Math.round(e.x2 - (e.x2 - e.x1) * 0.48);
      return `<path class="svg-edge ${e.cls}" data-from="${escapeHtml(e.from)}" data-to="${escapeHtml(e.to)}" d="M ${e.x1} ${e.y1} C ${cx1} ${e.y1}, ${cx2} ${e.y2}, ${e.x2} ${e.y2}" />`;
    })
    .join("");

  const nodeSvg = placedNodes
    .map((n) => {
      const titleY = n.kind === "target" ? n.y + 30 : n.y + 19;
      const subY = n.kind === "target" ? n.y + 50 : n.y + 35;
      const maxTitle = n.kind === "target" ? 26 : n.kind === "port" ? 27 : 31;
      const maxSub = n.kind === "target" ? 28 : n.kind === "port" ? 31 : 35;
      return `
        <g class="svg-node type-${n.kind}" data-node-id="${escapeHtml(n.id)}" tabindex="0" role="button" aria-label="${escapeHtml(n.title)}">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" />
          <text x="${n.x + 12}" y="${titleY}" class="svg-node-title">${escapeHtml(truncate(n.title, maxTitle))}</text>
          <text x="${n.x + 12}" y="${subY}" class="svg-node-sub">${escapeHtml(truncate(n.sub, maxSub))}</text>
        </g>
      `;
    })
    .join("");

  svg.innerHTML = `${colHeaders}<g>${edgeSvg}</g><g>${nodeSvg}</g>`;
  empty.hidden = true;

  svg.querySelectorAll(".svg-node").forEach((el) => {
    const activate = () => {
      const info = state.nodeIndex.get(el.dataset.nodeId);
      if (info) showInspector(info);
    };
    el.addEventListener("click", activate);
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        activate();
      }
    });
  });

  // Auto-select first confirmed Footing link if available, else target node
  const firstOrg = placedNodes.find((n) => n.kind === "org");
  showInspector((firstOrg ?? centerNode).info);
}

async function runPropagation(ev) {
  if (ev) ev.preventDefault();
  const payload = buildPayload();
  if (!payload.shipment) {
    $("error-banner").textContent = "Enter a target organisation, Australian port, or shipment route to run propagation.";
    $("error-banner").hidden = false;
    return;
  }
  state.lastPayload = payload;
  $("error-banner").hidden = true;

  const btn = $("run-btn");
  const svg = $("propagation-svg");
  const chip = $("desk-status");
  const chipText = $("desk-status-text");
  btn.disabled = true;
  btn.textContent = "Running…";
  svg.classList.add("loading");
  chip.className = "status-chip warn";
  chipText.textContent = "Querying live miners";

  const t0 = performance.now();
  try {
    const res = await fetch("/api/miners/countersign-supply-chain/propagate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const elapsed = Math.round(performance.now() - t0);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    state.lastResponse = data;
    state.activeHorizon = data.duration || state.duration;

    $("meta-target").textContent = data.target || payload.shipment;
    $("meta-lei").textContent = data.corporate_identity?.lei || "Not indexed";
    $("meta-causal").textContent = String(data.shared_infra_is_causal);
    $("meta-checked").textContent = data.checked_at ? data.checked_at.replace("T", " ").slice(0, 19) + "Z" : "—";

    const rPill = $("risk-pill");
    rPill.textContent = `${String(data.risk_level || "moderate").toUpperCase()} · ${String(data.scenario || state.scenario).toUpperCase()}`;
    rPill.className = `pill ${riskClass(data.risk_level)}`;
    $("model-prob").textContent = `${Math.round((data.delay_probability ?? 0) * 100)}%`;
    const env = data.scenario_envelope;
    $("model-envelope").textContent = env
      ? `${Math.round(env.best_case_probability * 100)}% / ${Math.round(env.baseline_probability * 100)}% / ${Math.round(env.worst_case_probability * 100)}%`
      : "—";
    const modeStr = data.mode === "replay" ? `REPLAY (${data.as_of || "cutoff"})` : `${String(data.mode).toUpperCase()} · ${data.duration}`;
    $("model-mode").textContent = `${modeStr} · ${elapsed} ms`;

    syncHorizonTabs();
    renderPartners(data);
    renderFootprintAndProvenance(data);
    renderPrecedentAndContract(data);
    renderReplayTimeline(data);
    renderFootingTable(data);
    renderTerminalsTable(data);
    renderPortsTable(data);
    renderGridTable(data);
    renderAttributionAndUnknowns(data);
    renderGraph(data);
    $("raw-json-pre").textContent = JSON.stringify(data, null, 2);

    chip.className = "status-chip";
    chipText.textContent = `Live · ${elapsed} ms`;
  } catch (err) {
    $("error-banner").textContent = `Propagation request failed: ${err instanceof Error ? err.message : String(err)}`;
    $("error-banner").hidden = false;
    chip.className = "status-chip down";
    chipText.textContent = "Request failed";
  } finally {
    btn.disabled = false;
    btn.textContent = "Run propagation";
    svg.classList.remove("loading");
  }
}

// Event wiring
document.querySelectorAll(".preset-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".preset-chip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    $("input-target").value = btn.dataset.target || "";
    if (btn.dataset.mode) setMode(btn.dataset.mode);
    if (btn.dataset.duration) setDuration(btn.dataset.duration);
    void runPropagation();
  });
});

document.querySelectorAll("[data-mode-val]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setMode(btn.dataset.modeVal);
    if (btn.dataset.modeVal === "replay") void runPropagation();
  });
});

document.querySelectorAll(".asof-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".asof-chip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    $("input-asof").value = btn.dataset.asof || "";
    setMode("replay");
    void runPropagation();
  });
});

document.querySelectorAll("[data-dur-val]").forEach((btn) => {
  btn.addEventListener("click", () => setDuration(btn.dataset.durVal));
});

document.querySelectorAll("[data-scen-val]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setScenario(btn.dataset.scenVal);
    void runPropagation();
  });
});

$("apply-fp-btn").addEventListener("click", () => void runPropagation());
$("clear-fp-btn").addEventListener("click", () => {
  $("select-fp-state").value = "";
  $("select-fp-sector").value = "";
  void runPropagation();
});

$("copy-mcp-btn").addEventListener("click", async () => {
  const btn = $("copy-mcp-btn");
  try {
    await navigator.clipboard.writeText(buildMcpSnippet(buildPayload()));
    btn.textContent = "Copied MCP";
    setTimeout(() => { btn.textContent = "Copy MCP"; }, 1800);
  } catch {
    btn.textContent = "Copy failed";
  }
});

document.querySelectorAll("[data-htab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeHorizon = btn.dataset.htab;
    syncHorizonTabs();
  });
});

$("cascade-form").addEventListener("submit", runPropagation);

$("fill-sla-btn").addEventListener("click", () => {
  $("input-contract").value = SAMPLE_SLA;
});

$("clear-sla-btn").addEventListener("click", () => {
  $("input-contract").value = "";
});

$("copy-curl-btn").addEventListener("click", async () => {
  const btn = $("copy-curl-btn");
  try {
    await navigator.clipboard.writeText(buildCurl(buildPayload()));
    btn.textContent = "Copied curl";
    setTimeout(() => { btn.textContent = "Copy curl"; }, 1800);
  } catch {
    btn.textContent = "Copy failed";
  }
});

$("toggle-json-btn").addEventListener("click", () => {
  const panel = $("raw-json-panel");
  const open = panel.hidden;
  panel.hidden = !open;
  $("toggle-json-btn").setAttribute("aria-expanded", String(open));
  if (open) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

$("copy-json-btn").addEventListener("click", async () => {
  const btn = $("copy-json-btn");
  if (!state.lastResponse) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.lastResponse, null, 2));
    btn.textContent = "Copied JSON";
    setTimeout(() => { btn.textContent = "Copy JSON"; }, 1800);
  } catch {
    btn.textContent = "Copy failed";
  }
});

// ── Plain-Language Reverse Situation Discovery ────────────────────────────────
const sitState = {
  scenario: "baseline",
  duration: "7d",
  hasBackup: false,
  bufferDays: 3,
  stateOverride: "",
  lastData: null,
};

function syncSitButtons() {
  document.querySelectorAll("[data-sit-scen]").forEach((b) => {
    const on = b.dataset.sitScen === sitState.scenario;
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", String(on));
  });
  document.querySelectorAll("[data-sit-dur]").forEach((b) => {
    const on = b.dataset.sitDur === sitState.duration;
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", String(on));
  });
  document.querySelectorAll("[data-sit-backup]").forEach((b) => {
    const on = b.dataset.sitBackup === String(sitState.hasBackup);
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", String(on));
  });
  $("sit-buffer-val").textContent = String(sitState.bufferDays);
}

function renderSituationResult(data) {
  $("situation-results").hidden = false;
  $("sit-clear-btn").hidden = false;

  const est = data.quantified_scenarios?.active_estimate;
  const rPill = $("sit-risk-pill");
  rPill.textContent = est ? `${String(est.risk_level).toUpperCase()} · ${String(data.assumptions.scenario).toUpperCase()}` : "—";
  rPill.className = `pill ${riskClass(est?.risk_level)}`;

  const parsedSubParts = [data.parsed.activity_summary];
  if (data.parsed.domain_checked) parsedSubParts.push(`DNS/HTTP checked: ${data.parsed.domain_checked}`);
  $("sit-parsed-sub").textContent = parsedSubParts.join(" · ");

  $("sit-now-list").innerHTML = (data.what_is_happening_now ?? [])
    .map((item) => {
      const cls =
        item.status === "confirmed" ? "pill-err" : item.status === "observed" ? "pill-warn" : item.status === "outside_scope" ? "pill-neutral" : "pill-ok";
      const linkHtml = item.source_url
        ? ` · <a href="${escapeHtml(item.source_url)}" target="_blank" rel="noopener">${escapeHtml(item.source)}</a>`
        : ` · <span class="muted">${escapeHtml(item.source)}</span>`;
      return `<li><span class="pill ${cls}">${escapeHtml(item.status)}</span> <strong>${escapeHtml(item.area)}:</strong> ${escapeHtml(item.summary)}${linkHtml}</li>`;
    })
    .join("");

  $("sit-prob").textContent = est ? `${Math.round(est.disruption_probability * 100)}%` : "—";
  $("sit-delay").textContent = est?.estimated_delivery_delay_hours
    ? `${est.estimated_delivery_delay_hours.min}–${est.estimated_delivery_delay_hours.max}h`
    : "Digital / N/A";
  $("sit-cost").textContent = est
    ? `+${est.estimated_cost_pressure_pct.min}–${est.estimated_cost_pressure_pct.max}%`
    : "—";
  $("sit-quant-summary").textContent = est?.operational_summary ?? "";
  $("sit-assumptions-list").innerHTML = (data.quantified_scenarios?.assumptions_applied ?? [])
    .map((a) => `<li>${escapeHtml(a)}</li>`)
    .join("");

  // Dynamic follow-up questions
  const fqs = data.follow_up_questions ?? [];
  const fqWrap = $("sit-followups");
  if (fqs.length) {
    fqWrap.hidden = false;
    fqWrap.innerHTML = fqs
      .map((q) => {
        const opts = (q.options ?? [])
          .map(
            (o) =>
              `<button type="button" class="asof-chip sit-fq-opt" data-fq-id="${escapeHtml(q.id)}" data-fq-val="${escapeHtml(o.value)}">${escapeHtml(o.label)}</button>`,
          )
          .join("");
        return `<div class="sit-fq-item"><strong>Follow-up:</strong> <span>${escapeHtml(q.question)}</span> ${opts || `<span class="muted">${escapeHtml(q.why)}</span>`}</div>`;
      })
      .join("");
    fqWrap.querySelectorAll(".sit-fq-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.fqId;
        const val = btn.dataset.fqVal;
        if (id === "state") sitState.stateOverride = val;
        if (id === "backup") {
          sitState.hasBackup = val === "true";
          syncSitButtons();
        }
        void runSituation();
      });
    });
  } else {
    fqWrap.hidden = true;
    fqWrap.innerHTML = "";
  }

  // Multi-order butterfly chain
  const steps = data.chain_steps ?? [];
  $("sit-chain-count").textContent = `${steps.length} step${steps.length === 1 ? "" : "s"}`;
  $("sit-chain-tbody").innerHTML = steps
    .map((s) => {
      const cls = s.evidence_class === "confirmed_live_data" ? "pill-ok" : s.direction === "spillover" ? "pill-warn" : "pill-neutral";
      const srcHtml = s.source_url
        ? `<a href="${escapeHtml(s.source_url)}" target="_blank" rel="noopener">${escapeHtml(s.source)}</a>`
        : escapeHtml(s.source);
      return `
        <tr>
          <td class="mono">Order ${escapeHtml(s.order)} · ${escapeHtml(s.direction)}</td>
          <td><strong>${escapeHtml(s.entity)}</strong></td>
          <td><span class="pill ${cls}">${escapeHtml(s.evidence_class.replace(/_/g, " "))}</span></td>
          <td>${escapeHtml(s.summary)}</td>
          <td>${srcHtml}</td>
        </tr>
      `;
    })
    .join("");

  // Provider agreement, disagreement & uncertainty
  const cons = data.provider_consensus ?? [];
  $("sit-consensus-count").textContent = `${cons.length} provider${cons.length === 1 ? "" : "s"}`;
  $("sit-consensus-tbody").innerHTML = cons
    .map((c) => {
      const cls =
        c.agreement === "corroborated"
          ? "pill-ok"
          : c.agreement === "outside_scope"
            ? "pill-neutral"
            : c.agreement === "uncertain"
              ? "pill-warn"
              : "pill-neutral";
      return `
        <tr>
          <td><strong>${escapeHtml(c.miner_or_provider)}</strong><span class="quote-snippet">${escapeHtml(c.builder)}</span></td>
          <td>${escapeHtml(c.question_asked)}</td>
          <td><span class="pill ${cls}">${escapeHtml(c.status.replace(/_/g, " "))} · ${escapeHtml(c.agreement.replace(/_/g, " "))}</span></td>
          <td>${escapeHtml(c.finding)}<span class="quote-snippet">${escapeHtml(c.caveat)}</span></td>
        </tr>
      `;
    })
    .join("");

  $("sit-actions-list").innerHTML = (data.what_to_monitor_next ?? []).map((a) => `<li>${escapeHtml(a)}</li>`).join("");
  $("sit-unknowns-list").innerHTML = (data.unknowns ?? []).map((u) => `<li>${escapeHtml(u)}</li>`).join("");

  // Push the reverse-discovered butterfly map straight into the main interactive SVG graph
  if (data.map?.nodes?.length) {
    renderGraph({
      target: data.parsed.activity_summary,
      ports_assessed: data.ports_assessed ?? [],
      grid_exposure: (data.grid_context?.nem_zones ?? []).map((z) => ({
        ...z,
        window_hours: 3,
        window_start_utc: data.checked_at,
        window_peak_aud_mwh: null,
        total_spot_cost_change_aud: null,
        top_sectors: [],
      })),
      propagation_orders: {
        order_2_dependent_organisations: (data.chain_steps ?? [])
          .filter((s) => s.direction === "upstream" || s.direction === "downstream")
          .slice(0, 6)
          .map((s) => ({
            organisation: s.entity,
            direction: s.direction === "upstream" ? "supplies_target" : "relies_on_target",
            supplies: s.category,
            effect: s.evidence_class,
            source: s.source,
            quote: s.summary,
          })),
        order_3_industries_and_regions: (data.chain_steps ?? [])
          .filter((s) => s.direction === "spillover")
          .map((s) => ({
            industry: s.entity,
            regions: data.parsed.states.length ? data.parsed.states : ["National AU"],
            mechanism: s.summary,
            reference_source: s.source,
          })),
      },
      corporate_identity: null,
      delay_probability: est?.disruption_probability ?? 0.4,
      risk_level: est?.risk_level ?? "moderate",
      mode: "live",
      duration: data.assumptions.duration,
    });
  }
}

async function runSituation(ev) {
  if (ev) ev.preventDefault();
  const description = $("input-situation").value.trim();
  if (!description) {
    $("sit-error").textContent = "Describe your business, activity, product, route, or website in plain words first.";
    $("sit-error").hidden = false;
    return;
  }
  $("sit-error").hidden = true;
  const btn = $("sit-run-btn");
  btn.disabled = true;
  btn.textContent = "Investigating…";
  try {
    const payload = {
      description,
      scenario: sitState.scenario,
      duration: sitState.duration,
      has_backup_provider: sitState.hasBackup,
      buffer_days: sitState.bufferDays,
    };
    const dom = $("input-sit-domain").value.trim();
    if (dom) payload.domain = dom;
    if (sitState.stateOverride) payload.state = sitState.stateOverride;

    const res = await fetch("/api/miners/countersign-supply-chain/situation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    sitState.lastData = data;
    renderSituationResult(data);
  } catch (err) {
    $("sit-error").textContent = `Situation analysis failed: ${err instanceof Error ? err.message : String(err)}`;
    $("sit-error").hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Discover my exposure";
  }
}

document.querySelectorAll(".sit-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".sit-chip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    $("input-situation").value = btn.dataset.sit || "";
    sitState.stateOverride = "";
    void runSituation();
  });
});

$("situation-form").addEventListener("submit", runSituation);
$("sit-clear-btn").addEventListener("click", () => {
  $("situation-results").hidden = true;
  $("sit-clear-btn").hidden = true;
  if (state.lastResponse) renderGraph(state.lastResponse);
});

document.querySelectorAll("[data-sit-scen]").forEach((btn) => {
  btn.addEventListener("click", () => {
    sitState.scenario = btn.dataset.sitScen;
    syncSitButtons();
    if ($("input-situation").value.trim()) void runSituation();
  });
});
document.querySelectorAll("[data-sit-dur]").forEach((btn) => {
  btn.addEventListener("click", () => {
    sitState.duration = btn.dataset.sitDur;
    syncSitButtons();
    if ($("input-situation").value.trim()) void runSituation();
  });
});
document.querySelectorAll("[data-sit-backup]").forEach((btn) => {
  btn.addEventListener("click", () => {
    sitState.hasBackup = btn.dataset.sitBackup === "true";
    syncSitButtons();
    if ($("input-situation").value.trim()) void runSituation();
  });
});
$("input-sit-buffer").addEventListener("input", () => {
  sitState.bufferDays = Number($("input-sit-buffer").value);
  $("sit-buffer-val").textContent = String(sitState.bufferDays);
});
$("input-sit-buffer").addEventListener("change", () => {
  if ($("input-situation").value.trim()) void runSituation();
});

// Auto-run default benchmark scenario on first load so the desk opens populated with live data
void runPropagation();
