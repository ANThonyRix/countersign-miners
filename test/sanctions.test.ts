import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseEuFsfCsv,
  parseOfacCsv,
  parseUkFcdoCsv,
  parseUnScXml,
  SanctionsScreener,
  type SanctionsIndexData,
} from "../src/miners/sanctions.ts";

describe("countersign-sanctions: official list parsers & multi-list screening", () => {
  it("parses OFAC SDN + ALT cleanly without bracket artifacts", () => {
    const sdn = `18782,"ROSOBORONEKSPORT OAO",-0- ,"UKRAINE-EO13662] [IRAN-CON-ARMS-EO] [RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"Website www.roe.ru; Tax ID No. 7718852163."`;
    const alt = `18782,999,"aka","RUSSIAN DEFENSE EXPORT ROSOBORONEXPORT",-0-`;
    const parsed = parseOfacCsv(sdn, alt);
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0].programs, ["UKRAINE-EO13662", "IRAN-CON-ARMS-EO", "RUSSIA-EO14024"]);
    assert.deepEqual(parsed[0].aliases, ["RUSSIAN DEFENSE EXPORT ROSOBORONEXPORT"]);
  });

  it("parses UK FCDO CSV, UN SC XML, and EU FSF CSV and matches across all lists including Cyrillic", () => {
    const ukCsv = [
      "Report Date: 17-Dec-2026",
      "Last Updated,Unique ID,OFSI Group ID,UN Reference Number,Name 6,Name 1,Name 2,Name 3,Name 4,Name 5,Name type,Alias strength,Title,Name non-latin script,Non-latin script type,Non-latin script language,Regime Name,Group Type",
      `17/12/2026,RUS0123,14100,,ROSOBORONEXPORT,,,,,,Primary Name,,,,,,The Russia (Sanctions) (EU Exit) Regulations 2019,Entity`,
    ].join("\n");
    const unXml = `<?xml version="1.0"?><CONSOLIDATED_LIST><ENTITIES><ENTITY><DATAID>99</DATAID><REFERENCE_NUMBER>QDe.001</REFERENCE_NUMBER><FIRST_NAME>AL-QAIDA</FIRST_NAME><UN_LIST_TYPE>Al-Qaida</UN_LIST_TYPE><ENTITY_ALIAS><ALIAS_NAME>THE BASE</ALIAS_NAME></ENTITY_ALIAS></ENTITY></ENTITIES></CONSOLIDATED_LIST>`;
    const euCsv = [
      "Entity_LogicalId;Entity_EUReferenceNumber;Entity_SubjectType;Entity_Regulation_Programme;Entity_Remark;NameAlias_WholeName",
      "5001;EU.1234.56;E;UKR;State defense exporter;JSC Rosoboronexport",
    ].join("\n");

    const ofac = parseOfacCsv(
      `18782,"ROSOBORONEKSPORT OAO",-0- ,"RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"Tax ID 7718852163"`,
      `18782,999,"aka","ROSOBORONEXPORT",-0-`,
    );
    const uk = parseUkFcdoCsv(ukCsv);
    const un = parseUnScXml(unXml);
    const eu = parseEuFsfCsv(euCsv);

    const data: SanctionsIndexData = {
      generated_at: "2026-12-19T14:00:00Z",
      lists_loaded: [
        { list: "OFAC SDN", source_url: "ofac", license: "PD", record_count: ofac.length, fetched_at: "2026-12-19T14:00:00Z" },
        { list: "UK FCDO", source_url: "uk", license: "OGL", record_count: uk.length, fetched_at: "2026-12-19T14:00:00Z" },
        { list: "UN SC", source_url: "un", license: "UN", record_count: un.length, fetched_at: "2026-12-19T14:00:00Z" },
        { list: "EU FSF", source_url: "eu", license: "EU", record_count: eu.length, fetched_at: "2026-12-19T14:00:00Z" },
      ],
      entries: [...ofac, ...uk, ...un, ...eu],
    };

    const screener = new SanctionsScreener(data);

    // Match across OFAC + UK + EU simultaneously
    const hit = screener.screen("Rosoboronexport");
    assert.equal(hit.matched, true);
    assert.ok(hit.lists_matched.includes("OFAC SDN"));
    assert.ok(hit.lists_matched.includes("UK FCDO"));
    assert.ok(hit.lists_matched.includes("EU FSF"));
    assert.deepEqual(hit.lists_checked, ["OFAC SDN", "UK FCDO", "UN SC", "EU FSF"]);
    assert.ok(hit.match_score >= 0.95);

    // Cyrillic transliteration match
    const cyrillicHit = screener.screen("Рособоронэкспорт");
    assert.equal(cyrillicHit.matched, true);
    assert.ok(cyrillicHit.match_score >= 0.9);

    // Clean entity should not false-positive
    const clean = screener.screen("Schaeffler AG");
    assert.equal(clean.matched, false);
    assert.equal(clean.matches.length, 0);
    assert.deepEqual(clean.lists_checked, ["OFAC SDN", "UK FCDO", "UN SC", "EU FSF"]);
  });
});
