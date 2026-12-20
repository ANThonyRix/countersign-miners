import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { validateMinerYaml } from "../src/scripts/yaml-hash.ts";
import { createMinerServer } from "../src/server.ts";
import { SanctionsScreener } from "../src/miners/sanctions.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const YAML_DIR = path.join(ROOT, "yamls");

describe("Telegraph V2 YAML validation", () => {
  it("validates every Wave 1 + Wave 2 YAML manifest with zero schema or intent_mapping errors", () => {
    const files = readdirSync(YAML_DIR).filter((f) => f.endsWith(".yaml")).sort();
    assert.ok(files.length >= 6, `Expected at least 6 YAML manifests, got ${files.length}`);
    for (const f of files) {
      const check = validateMinerYaml(path.join(YAML_DIR, f));
      assert.deepEqual(check.errors, [], `YAML errors in ${f}: ${check.errors.join("; ")}`);
      assert.match(check.sha256, /^0x[0-9a-f]{64}$/);
      assert.ok(check.intents.length >= 1);
    }
  });
});

describe("HTTP Miner server endpoints", () => {
  it("serves /healthz, /api/miners/catalog, raw YAML bytes, and deterministic miner routes", async () => {
    const screener = new SanctionsScreener({
      generated_at: "2026-12-19T14:00:00Z",
      lists_loaded: [{ list: "OFAC SDN", source_url: "ofac", license: "PD", record_count: 1, fetched_at: "2026-12-19T14:00:00Z" }],
      entries: [{ id: "OFAC-18782", list: "OFAC SDN", name: "ROSOBORONEKSPORT OAO", aliases: ["ROSOBORONEXPORT"], entity_type: "entity", programs: ["RUSSIA-EO14024"] }],
    });

    const { server } = createMinerServer(screener);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const health = await fetch(`${base}/healthz`).then((r) => r.json() as Promise<{ ok: boolean }>);
      assert.equal(health.ok, true);

      const uiRes = await fetch(`${base}/miners.html`);
      assert.equal(uiRes.status, 200);
      assert.ok((await uiRes.text()).includes("Countersign Miners for Telegraph V2"));

      const cssRes = await fetch(`${base}/miners/miners.css`);
      assert.equal(cssRes.status, 200);

      const jsRes = await fetch(`${base}/miners/miners.js`);
      assert.equal(jsRes.status, 200);

      const yamlRes = await fetch(`${base}/miners/countersign-reconcile.yaml`);
      assert.equal(yamlRes.status, 200);
      assert.ok((await yamlRes.text()).includes("slug: countersign-reconcile"));

      const recRes = await fetch(`${base}/api/miners/countersign-reconcile/three-way`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          invoice: "INV-2026-4410: 500x bearings @ $14.50 = $7,250.00 + $450.00 freight = $7,700.00 USD",
          ledger: "PO-2026-1102: 500x bearings @ $13.80 = $6,900.00 + $450.00 freight = $7,350.00 USD; GRN-2026-889: 480 units received intact, 20 damaged",
        }),
      });
      assert.equal(recRes.status, 200);
      const recJson = await recRes.json() as { reconciled: boolean; discrepancy: number };
      assert.equal(recJson.reconciled, false);
      assert.equal(recJson.discrepancy, 626);

      const sancRes = await fetch(`${base}/api/miners/countersign-sanctions/screen?name=Rosoboronexport`);
      assert.equal(sancRes.status, 200);
      const sancJson = await sancRes.json() as { matched: boolean; match_score: number };
      assert.equal(sancJson.matched, true);
      assert.ok(sancJson.match_score >= 0.95);

      const badRes = await fetch(`${base}/api/miners/countersign-sanctions/screen`);
      assert.equal(badRes.status, 400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
