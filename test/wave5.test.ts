import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import {
  applyScenarioProbability,
  computeReplayAemoWindow,
  extractTargetAndDuration,
  filterKnockOnTimeline,
  filterTruvianReactionForReplay,
  normalizeScenario,
  type KnockOnIncidentFeed,
  type TruvianAsxReactionResponse,
} from "../src/miners/supply-chain.ts";
import { validateMinerYaml } from "../src/scripts/yaml-hash.ts";
import { createMinerServer } from "../src/server.ts";
import { SanctionsScreener } from "../src/miners/sanctions.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUPPLY_CHAIN_YAML = path.join(ROOT, "yamls", "countersign-supply-chain.yaml");

describe("Wave 5: Supply-Chain & Logistics Propagation Engine", () => {
  it("parses disruption duration from natural language and honors explicit overrides", () => {
    assert.deepEqual(extractTargetAndDuration("Woolworths Group 24h outage"), {
      target: "Woolworths Group 24h outage",
      duration: "24h",
    });
    assert.deepEqual(extractTargetAndDuration("DP World Australia 30-day terminal strike"), {
      target: "DP World Australia 30-day terminal strike",
      duration: "30d",
    });
    assert.deepEqual(extractTargetAndDuration("DP World Australia 30 day terminal strike"), {
      target: "DP World Australia 30 day terminal strike",
      duration: "30d",
    });
    assert.deepEqual(extractTargetAndDuration("Australia Post 1 week disruption"), {
      target: "Australia Post 1 week disruption",
      duration: "7d",
    });
    assert.deepEqual(extractTargetAndDuration("Woolworths Group 24h outage", "30d"), {
      target: "Woolworths Group 24h outage",
      duration: "30d",
    });
  });

  it("computes leak-free historical AEMO Replay windows aligned to end-of-day Australia/Sydney for date-only cutoffs", () => {
    const nowMs = Date.parse("2026-12-25T16:00:00Z");

    // December is AEDT (UTC+11): end of 2026-12-15 in Sydney = 2026-12-15T13:00:00Z
    const summerDay = computeReplayAemoWindow("2026-12-15", nowMs);
    assert.equal(summerDay.eligible, true);
    assert.equal(summerDay.cutoffIso, "2026-12-15T13:00:00Z");
    assert.equal(summerDay.intervalStartIso, "2026-12-15T10:00:00Z");

    // June is AEST (UTC+10): end of 2026-06-15 in Sydney = 2026-06-15T14:00:00Z
    const winterDay = computeReplayAemoWindow("2026-06-15", nowMs);
    assert.equal(winterDay.eligible, true);
    assert.equal(winterDay.cutoffIso, "2026-06-15T14:00:00Z");
    assert.equal(winterDay.intervalStartIso, "2026-06-15T11:00:00Z");

    // Explicit UTC timestamps remain exact
    const exactTs = computeReplayAemoWindow("2026-12-15T06:00:00Z", nowMs);
    assert.equal(exactTs.eligible, true);
    assert.equal(exactTs.cutoffIso, "2026-12-15T06:00:00Z");
    assert.equal(exactTs.intervalStartIso, "2026-12-15T03:00:00Z");

    const tooOld = computeReplayAemoWindow("2023-11-12", nowMs);
    assert.equal(tooOld.eligible, false);
    assert.match(tooOld.reason ?? "", /13 months/i);

    const future = computeReplayAemoWindow("2027-02-01", nowMs);
    assert.equal(future.eligible, false);

    const invalid = computeReplayAemoWindow("not-a-date", nowMs);
    assert.equal(invalid.eligible, false);
  });

  it("filters Go Hard Sensei Knock-on incident.json strictly by as_of with zero look-ahead", () => {
    const sampleFeed: KnockOnIncidentFeed = {
      about: "December 2026 Woolworths incident",
      events: [
        { day: 4, case: 1, who: "Woolworths Group", what: "Database accessed", quote: "unauthorised access", source: "w04" },
        { day: 10, case: 1, who: "Endeavour Group", what: "Systems impacted", quote: null, source: "edv" },
        { day: 14, case: 0, who: "Bunnings", what: "Separate notice", quote: null, source: "bun" },
        { day: 15, case: 1, who: "Inghams", what: "ASX notice", quote: "supply impact", source: "ing" },
        { day: 20, case: 1, who: "Woolworths Group", what: "Recovery update", quote: null, source: "w20" },
      ],
      shelves: [
        { day: 14, source: "w14", states: { QLD: 2, SA: 2, NSW: 1 } },
        { day: 17, source: "w17", states: { QLD: 2, SA: 2, NSW: 2 } },
      ],
      sources: {
        w04: { name: "Woolworths ASX", url: "https://example.com/w04" },
        edv: { name: "Endeavour ASX", url: "https://example.com/edv" },
        bun: { name: "Bunnings ASX", url: "https://example.com/bun" },
        ing: { name: "Inghams ASX", url: "https://example.com/ing" },
        w14: { name: "Woolworths 14 Dec", url: "https://example.com/w14" },
        w17: { name: "Woolworths 17 Dec", url: "https://example.com/w17" },
        w20: { name: "Woolworths 20 Dec", url: "https://example.com/w20" },
      },
    };

    const preIncident = filterKnockOnTimeline(sampleFeed, "2026-12-03");
    assert.equal(preIncident.shown_events, 0);
    assert.equal(preIncident.filtered_post_cutoff_events, 5);
    assert.equal(preIncident.latest_shelves, null);

    const day10 = filterKnockOnTimeline(sampleFeed, "2026-12-10");
    assert.equal(day10.shown_events, 2);
    assert.equal(day10.filtered_post_cutoff_events, 3);
    assert.equal(day10.latest_shelves, null);

    const day15 = filterKnockOnTimeline(sampleFeed, "2026-12-15");
    assert.equal(day15.shown_events, 4);
    assert.equal(day15.filtered_post_cutoff_events, 1);
    assert.equal(day15.events[2].case_relation, "separate_dec_2026_incident");
    assert.equal(day15.events[3].case_relation, "woolworths_incident");
    assert.equal(day15.latest_shelves?.day, 14);
    assert.equal(day15.latest_shelves?.source_url, "https://example.com/w14");

    // Mid-day UTC timestamp (2026-12-15T00:00:00Z = 11:00 AEDT Sydney) excludes date-only Dec 15 events
    // so an afternoon statement on Dec 15 cannot leak beside a morning AEMO price window
    const morningDec15 = filterKnockOnTimeline(sampleFeed, "2026-12-15T00:00:00Z");
    assert.equal(morningDec15.shown_events, 3);
    assert.equal(morningDec15.filtered_post_cutoff_events, 2);

    // Invalid as_of must fail closed (0 events shown, zero look-ahead)
    const invalidDate = filterKnockOnTimeline(sampleFeed, "not-a-date");
    assert.equal(invalidDate.shown_events, 0);
    assert.equal(invalidDate.filtered_post_cutoff_events, 5);
    assert.equal(invalidDate.latest_shelves, null);
  });

  it("enforces strict zero look-ahead on Truvian #7052 /reaction historical ASX closes in Replay mode", () => {
    const weekdaySample: TruvianAsxReactionResponse = {
      ticker: "WOW",
      company: "WOOLWORTHS GROUP LIMITED",
      event_date: "2026-12-15",
      base: { date: "2026-12-14", close: 37.32, traded: true },
      event_day: { date: "2026-12-15", close: 37.58, traded: true },
      windows: [
        {
          trading_days_after: 0,
          date: "2026-12-15",
          close: 37.58,
          return_pct: 0.7,
          index_return_pct: -0.31,
          market_adjusted_pct: 1.01,
          market_value_change_aud_m: 316.7,
        },
      ],
      sources: [{ name: "CNBC" }, { name: "Yahoo Finance" }],
    };

    const exact = filterTruvianReactionForReplay(weekdaySample, "2026-12-15", "https://truth.truvian.xyz/intel/asx/reaction");
    assert.ok(exact);
    assert.equal(exact.price_aud, 37.58);
    assert.equal(exact.as_of, "2026-12-15");
    assert.equal(exact.market_adjusted_pct, 1.01);

    // Weekend/holiday cutoff where event_day rolled forward to Monday Dec 15: MUST NOT leak Monday's close!
    const weekendRolled = filterTruvianReactionForReplay(weekdaySample, "2026-12-14", "https://truth.truvian.xyz/intel/asx/reaction");
    assert.ok(weekendRolled);
    assert.equal(weekendRolled.price_aud, 37.32);
    assert.equal(weekendRolled.as_of, "2026-12-14");
    assert.equal(weekendRolled.change_pct, null);

    // Invalid date fails closed
    assert.equal(filterTruvianReactionForReplay(weekdaySample, "not-a-date", "https://truth.truvian.xyz/intel/asx/reaction"), null);
  });

  it("scales scenario probabilities across best-case, baseline, and worst-case deterministically", () => {
    assert.equal(normalizeScenario("best-case"), "best");
    assert.equal(normalizeScenario("worst"), "worst");
    assert.equal(normalizeScenario("anything-else"), "baseline");

    const best = applyScenarioProbability(0.74, "best");
    const base = applyScenarioProbability(0.74, "baseline");
    const worst = applyScenarioProbability(0.74, "worst");
    assert.ok(best.adjusted < base.adjusted);
    assert.ok(base.adjusted < worst.adjusted);
    assert.equal(best.adjusted, 0.56);
    assert.equal(base.adjusted, 0.74);
    assert.equal(worst.adjusted, 0.88);
  });

  it("validates countersign-supply-chain.yaml with zero schema errors and SHIPMENT_DELAY_RISK_GENERAL", () => {
    const check = validateMinerYaml(SUPPLY_CHAIN_YAML);
    assert.deepEqual(check.errors, [], `Unexpected YAML errors: ${check.errors.join("; ")}`);
    assert.equal(check.slug, "countersign-supply-chain");
    assert.deepEqual(check.intents, ["SHIPMENT_DELAY_RISK_GENERAL"]);
    assert.match(check.sha256, /^0x[0-9a-f]{64}$/);
  });

  it("serves /miners/countersign-supply-chain.yaml and validates required target parameter on /propagate", async () => {
    const screener = new SanctionsScreener({
      generated_at: "2026-12-23T00:00:00Z",
      lists_loaded: [],
      entries: [],
    });
    const { server } = createMinerServer(screener);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const yamlRes = await fetch(`${base}/miners/countersign-supply-chain.yaml`);
      assert.equal(yamlRes.status, 200);
      const yamlText = await yamlRes.text();
      assert.ok(yamlText.includes("slug: countersign-supply-chain"));
      assert.ok(yamlText.includes("SHIPMENT_DELAY_RISK_GENERAL"));

      const badPost = await fetch(`${base}/api/miners/countersign-supply-chain/propagate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ duration: "7d" }),
      });
      assert.equal(badPost.status, 400);

      const badGet = await fetch(`${base}/api/miners/countersign-supply-chain/propagate`);
      assert.equal(badGet.status, 400);

      const catalog = await fetch(`${base}/api/miners/catalog`).then(
        (r) => r.json() as Promise<{ miners: Array<{ slug: string }> }>,
      );
      assert.ok(catalog.miners.some((m) => m.slug === "countersign-supply-chain"));
      assert.ok(catalog.miners.length >= 15);

      const cascadeHtml = await fetch(`${base}/cascade.html`);
      assert.equal(cascadeHtml.status, 200);
      assert.ok((await cascadeHtml.text()).includes("Supply-Chain &amp; Logistics Propagation Desk"));

      const cascadeCss = await fetch(`${base}/miners/cascade.css`);
      assert.equal(cascadeCss.status, 200);

      const cascadeJs = await fetch(`${base}/miners/cascade.js`);
      assert.equal(cascadeJs.status, 200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
