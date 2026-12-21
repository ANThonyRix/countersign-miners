import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computePeriodCutoff, extractFormFilters } from "../src/miners/filings.ts";
import { resolveCountryIso3, resolveIndicatorSpec } from "../src/miners/macro.ts";
import { sanitizeDomain, sanitizeRecordType } from "../src/miners/dns.ts";
import { validateMinerYaml } from "../src/scripts/yaml-hash.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Wave 3 deterministic helpers & YAML contracts", () => {
  it("resolves country names and ISO codes to World Bank ISO-3 codes", () => {
    assert.equal(resolveCountryIso3("United States"), "USA");
    assert.equal(resolveCountryIso3("US"), "USA");
    assert.equal(resolveCountryIso3("Germany"), "DEU");
    assert.equal(resolveCountryIso3("United Kingdom"), "GBR");
    assert.equal(resolveCountryIso3("Japan"), "JPN");
    assert.equal(resolveCountryIso3("Euro Area"), "EMU");
  });

  it("maps macroeconomic indicators to official World Bank series codes", () => {
    assert.equal(resolveIndicatorSpec("unemployment rate").wbCode, "SL.UEM.TOTL.ZS");
    assert.equal(resolveIndicatorSpec("CPI inflation").wbCode, "FP.CPI.TOTL.ZG");
    assert.equal(resolveIndicatorSpec("GDP growth").wbCode, "NY.GDP.MKTP.KD.ZG");
    assert.equal(resolveIndicatorSpec("GDP").wbCode, "NY.GDP.MKTP.CD");
    assert.equal(resolveIndicatorSpec("policy rate").wbCode, "FR.INR.RINR");
  });

  it("parses regulatory filing lookback windows accurately", () => {
    const fixedNow = new Date("2026-12-20T12:00:00Z");
    assert.deepEqual(computePeriodCutoff("last 12 months", fixedNow), {
      startDate: "2025-12-20",
      endDate: "2026-12-20",
    });
    assert.deepEqual(computePeriodCutoff("last 90 days", fixedNow), {
      startDate: "2026-09-21",
      endDate: "2026-12-20",
    });
    assert.deepEqual(computePeriodCutoff("last 2 weeks", fixedNow), {
      startDate: "2026-12-06",
      endDate: "2026-12-20",
    });
    assert.deepEqual(computePeriodCutoff("2025", fixedNow), {
      startDate: "2025-01-01",
      endDate: "2025-12-31",
    });
    assert.deepEqual(computePeriodCutoff("Q3 2025", fixedNow), {
      startDate: "2025-07-01",
      endDate: "2025-09-30",
    });
    assert.deepEqual(computePeriodCutoff("2025-Q1", fixedNow), {
      startDate: "2025-01-01",
      endDate: "2025-03-31",
    });
    assert.deepEqual(computePeriodCutoff("November 2026", fixedNow), {
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    assert.deepEqual(computePeriodCutoff("2024-01-01 to 2024-12-31", fixedNow), {
      startDate: "2024-01-01",
      endDate: "2024-12-31",
    });
    assert.deepEqual(computePeriodCutoff("since 2024-06-01", fixedNow), {
      startDate: "2024-06-01",
      endDate: "2026-12-20",
    });
    assert.deepEqual(computePeriodCutoff("YTD", fixedNow), {
      startDate: "2026-01-01",
      endDate: "2026-12-20",
    });
  });

  it("extracts explicit SEC form filters from forms param and query text", () => {
    assert.deepEqual(extractFormFilters("10-K, 8-K"), ["10-K", "8-K"]);
    assert.deepEqual(extractFormFilters(undefined, "How many 10-Q and proxy statements did Apple file?"), ["10-Q", "DEF 14A"]);
    assert.deepEqual(extractFormFilters(undefined, "All filings for Boeing in Q3 2025"), []);
  });

  it("sanitizes domains and DNS record types strictly", () => {
    assert.equal(sanitizeDomain("https://Countersign.ink/miners.html"), "countersign.ink");
    assert.equal(sanitizeDomain("admin@GitHub.com."), "github.com");
    assert.equal(sanitizeRecordType("mx"), "MX");
    assert.equal(sanitizeRecordType("aaaa"), "AAAA");
    assert.equal(sanitizeRecordType("INVALID_TYPE", "A"), "A");
  });

  it("validates all 4 Wave 3 Telegraph V2 YAMLs cleanly", () => {
    for (const file of [
      "countersign-biomed.yaml",
      "countersign-filings.yaml",
      "countersign-macro.yaml",
      "countersign-dns.yaml",
    ]) {
      const res = validateMinerYaml(path.join(ROOT, "yamls", file));
      assert.deepEqual(res.errors, [], `${file} errors: ${res.errors.join("; ")}`);
      assert.match(res.sha256, /^0x[a-f0-9]{64}$/);
    }
  });
});
