import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { computeSituationQuantification, parseSituation } from "../src/miners/situation.ts";
import { createMinerServer } from "../src/server.ts";
import { SanctionsScreener } from "../src/miners/sanctions.ts";

describe("Bidirectional Reverse Situation Discovery", () => {
  it("dynamically parses diverse plain-language situations including WA-outside-NEM and interstate corridors", () => {
    const waStand = parseSituation("I sell strawberries at a roadside stand in Western Australia.");
    assert.deepEqual(waStand.states, ["WA"]);
    assert.deepEqual(waStand.non_nem_states, ["WA"]);
    assert.deepEqual(waStand.nem_zones, []);
    assert.deepEqual(waStand.ports_to_check, ["AUFRE"]);
    assert.ok(waStand.traits.includes("perishable_produce"));
    assert.ok(waStand.traits.includes("in_person_retail"));

    const fedexApples = parseSituation("I sell apples and use FedEx for deliveries.");
    assert.deepEqual(fedexApples.named_carriers, ["FedEx"]);
    assert.ok(fedexApples.traits.includes("perishable_produce"));
    assert.ok(fedexApples.traits.includes("parcel_delivery_user"));
    assert.equal(fedexApples.enrich_target?.query, "fedex.com");
    assert.equal(fedexApples.ace_org_query, "Australia Post");

    const truck = parseSituation("I'm a truck driver operating between Sydney and Melbourne.");
    assert.deepEqual(truck.states, ["NSW", "VIC"]);
    assert.ok(truck.corridor);
    assert.equal(truck.corridor.from, "NSW");
    assert.equal(truck.corridor.to, "VIC");
    assert.deepEqual(truck.ports_to_check, ["AUSYD", "AUMEL"]);
    assert.deepEqual(truck.nem_zones, ["NSW1", "VIC1"]);
    assert.ok(truck.traits.includes("road_freight_transport"));

    const godaddy = parseSituation("My online store is hosted on GoDaddy.");
    assert.deepEqual(godaddy.named_hosts, ["GoDaddy"]);
    assert.ok(godaddy.traits.includes("online_storefront"));
    assert.equal(godaddy.enrich_target?.query, "godaddy.com");
  });

  it("generalizes cleanly to previously unseen user circumstances and explicit domains", () => {
    const hobartBakery = parseSituation("I run a cold-storage bakery in Hobart using StarTrack for parcels.");
    assert.deepEqual(hobartBakery.states, ["TAS"]);
    assert.deepEqual(hobartBakery.nem_zones, ["TAS1"]);
    assert.deepEqual(hobartBakery.ports_to_check, ["AUMEL"]);
    assert.deepEqual(hobartBakery.named_carriers, ["StarTrack"]);
    assert.ok(hobartBakery.traits.includes("perishable_produce"));
    assert.ok(hobartBakery.traits.includes("energy_intensive_coldchain"));
    assert.ok(hobartBakery.traits.includes("parcel_delivery_user"));

    const solarImporter = parseSituation(
      "I import solar inverters through Brisbane port and take Stripe payments on sungrid.com.au.",
    );
    assert.deepEqual(solarImporter.states, ["QLD"]);
    assert.deepEqual(solarImporter.ports_to_check, ["AUBNE"]);
    assert.deepEqual(solarImporter.nem_zones, ["QLD1"]);
    assert.ok(solarImporter.traits.includes("import_export_trade"));
    assert.equal(solarImporter.explicit_domain, "sungrid.com.au");
    assert.equal(solarImporter.enrich_target?.is_user_domain, true);
    assert.equal(solarImporter.enrich_target?.query, "sungrid.com.au");
  });

  it("scales quantified delivery delay and cost pressure with editable scenario, backup, and buffer assumptions", () => {
    const noBackup = computeSituationQuantification({
      traits: ["perishable_produce", "parcel_delivery_user"],
      duration: "7d",
      hasBackup: false,
      bufferDays: 2,
      maxPortWaitHours: 12,
      hasElevatedGrid: false,
      hasShelfDisruption: true,
      hasActiveNewsSignal: false,
    });
    assert.ok(noBackup.best.disruption_probability < noBackup.baseline.disruption_probability);
    assert.ok(noBackup.baseline.disruption_probability < noBackup.worst.disruption_probability);
    assert.ok(noBackup.baseline.estimated_delivery_delay_hours !== null);

    const withBackup = computeSituationQuantification({
      traits: ["perishable_produce", "parcel_delivery_user"],
      duration: "7d",
      hasBackup: true,
      bufferDays: 10,
      maxPortWaitHours: 12,
      hasElevatedGrid: false,
      hasShelfDisruption: true,
      hasActiveNewsSignal: false,
    });
    assert.ok(withBackup.baseline.disruption_probability < noBackup.baseline.disruption_probability);
    assert.ok(
      withBackup.baseline.estimated_delivery_delay_hours!.max < noBackup.baseline.estimated_delivery_delay_hours!.max,
    );
    assert.ok(withBackup.baseline.estimated_cost_pressure_pct.max < noBackup.baseline.estimated_cost_pressure_pct.max);
  });

  it("validates required description on POST/GET /api/miners/countersign-supply-chain/situation", async () => {
    const screener = new SanctionsScreener({ generated_at: "2026-12-28T00:00:00Z", lists_loaded: [], entries: [] });
    const { server } = createMinerServer(screener);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const badPost = await fetch(`${base}/api/miners/countersign-supply-chain/situation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "WA" }),
      });
      assert.equal(badPost.status, 400);

      const badGet = await fetch(`${base}/api/miners/countersign-supply-chain/situation`);
      assert.equal(badGet.status, 400);

      const html = await fetch(`${base}/cascade.html`).then((r) => r.text());
      assert.ok(html.includes("Start from your own situation"));
      assert.ok(html.includes("Provider Agreement, Disagreement &amp; Uncertainty"));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
