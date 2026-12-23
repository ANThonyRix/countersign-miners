import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SanctionsScreener, type SanctionsIndexData } from "../src/miners/sanctions.ts";
import { matchPort } from "../src/miners/maritime.ts";
import { convertCurrency } from "../src/miners/fx.ts";
import { lookupCveCvss, verifySslCertificate } from "../src/miners/netsec.ts";

describe("Wave 1 hardening: sanctions wallet screening & attribute stripping", () => {
  const sampleData: SanctionsIndexData = {
    generated_at: "2026-12-20T09:00:00Z",
    lists_loaded: [
      { list: "OFAC SDN", source_url: "ofac", license: "PD", record_count: 2, fetched_at: "2026-12-20T09:00:00Z" },
    ],
    entries: [
      {
        id: "OFAC-36000",
        list: "OFAC SDN",
        name: "TORNADO CASH",
        aliases: [],
        entity_type: "entity",
        programs: ["CYBER2"],
        remarks: "Digital Currency Address - ETH 0x8589427373D6D84E98730D7795D8f6f8731FDA16; Website tornadocash.eth",
      },
      {
        id: "OFAC-40001",
        list: "OFAC SDN",
        name: "PETROV, Ivan",
        aliases: ["IVAN PETROV"],
        entity_type: "individual",
        programs: ["RUSSIA-EO14024"],
      },
    ],
  };

  it("matches sanctioned EVM wallet addresses from OFAC remarks with score 1.0", () => {
    const sc = new SanctionsScreener(sampleData);
    const hit = sc.screen("0x8589427373D6D84E98730D7795D8f6f8731FDA16");
    assert.equal(hit.matched, true);
    assert.equal(hit.match_score, 1);
    assert.equal(hit.matches[0].name, "TORNADO CASH");
    assert.ok(hit.answer.startsWith("Yes."));
  });

  it("strips DOB and country suffixes before entity name matching", () => {
    const sc = new SanctionsScreener(sampleData);
    const hit = sc.screen("Ivan Petrov, DOB 1974, Cyprus");
    assert.equal(hit.matched, true);
    assert.ok(hit.match_score >= 0.95);
    assert.equal(hit.matches[0].id, "OFAC-40001");
  });
});

describe("Wave 2: deterministic input guards & port registry", () => {
  it("resolves major global and Australian ports by name, alias, and UN/LOCODE", () => {
    assert.equal(matchPort("Rotterdam")?.locode, "NLRTM");
    assert.equal(matchPort("FIHEL")?.name, "Helsinki");
    assert.equal(matchPort("Port of Singapore")?.locode, "SGSIN");
    assert.equal(matchPort("Port of Melbourne")?.locode, "AUMEL");
    assert.equal(matchPort("AUMEL")?.country, "AU");
    assert.equal(matchPort("Port Botany")?.locode, "AUSYD");
    assert.equal(matchPort("Brisbane")?.locode, "AUBNE");
    assert.equal(matchPort("Fremantle")?.locode, "AUFRE");
    assert.equal(matchPort("Port Adelaide")?.locode, "AUADL");
    assert.equal(matchPort("Port Hedland")?.locode, "AUPHE");
    assert.equal(matchPort("Newcastle")?.locode, "AUNTL");
    assert.equal(matchPort("Gladstone")?.locode, "AUGLT");
    assert.equal(matchPort("Port of Darwin")?.locode, "AUDRW");
    assert.equal(matchPort("Nonexistent Inland City"), undefined);
  });

  it("handles identity currency conversion deterministically without external calls", async () => {
    const res = await convertCurrency("EUR", "EUR", 250);
    assert.equal(res.rate, 1);
    assert.equal(res.converted_amount, 250);
  });

  it("rejects private/loopback hostnames in SSL verifier and malformed CVE IDs", async () => {
    await assert.rejects(() => verifySslCertificate("127.0.0.1"), /Invalid or non-public hostname/);
    await assert.rejects(() => verifySslCertificate("localhost"), /Invalid or non-public hostname/);
    await assert.rejects(() => lookupCveCvss("NOT-A-CVE"), /Invalid CVE identifier/);
  });
});
