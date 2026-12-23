import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { extractTargetAndDuration } from "../src/miners/supply-chain.ts";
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
