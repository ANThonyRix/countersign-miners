import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fetchText } from "../lib/http.ts";
import { decodeXmlEntities, entityMatchScore, normalizeText, parseCsv, phoneticSkeleton, tokenize } from "../lib/text.ts";

export interface SanctionsEntry {
  id: string;
  list: "OFAC SDN" | "OFAC Non-SDN" | "UK FCDO" | "UN SC" | "EU FSF";
  name: string;
  aliases: string[];
  entity_type: "entity" | "individual" | "vessel" | "aircraft" | "unknown";
  programs: string[];
  remarks?: string;
}

export interface SanctionsIndexData {
  generated_at: string;
  lists_loaded: Array<{
    list: SanctionsEntry["list"];
    source_url: string;
    license: string;
    record_count: number;
    fetched_at: string;
    error?: string;
  }>;
  entries: SanctionsEntry[];
}

const OFAC_SDN_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV";
const OFAC_ALT_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ALT.CSV";
const OFAC_CONS_PRIM_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_PRIM.CSV";
const OFAC_CONS_ALT_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_ALT.CSV";
const UK_FCDO_CSV_URL = "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv";
const UN_SC_XML_URL = "https://scsanctions.un.org/resources/xml/en/consolidated.xml";
const EU_FSF_RSS_URL = "https://webgate.ec.europa.eu/fsd/fsf/public/rss";
const EU_FSF_CSV_FALLBACK = "https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw";

function cleanField(raw?: string): string {
  if (!raw) return "";
  const t = raw.trim();
  return t === "-0-" || t === "-" ? "" : t;
}

function parseOfacPrograms(raw: string): string[] {
  const cleaned = cleanField(raw);
  if (!cleaned) return [];
  return cleaned
    .split(/\]\s*\[|;/)
    .map((p) => p.replace(/^\[+|\]+$/g, "").trim())
    .filter(Boolean);
}

function mapEntityType(raw: string): SanctionsEntry["entity_type"] {
  const v = raw.toLowerCase();
  if (v.includes("individual") || v.includes("person")) return "individual";
  if (v.includes("vessel") || v.includes("ship")) return "vessel";
  if (v.includes("aircraft")) return "aircraft";
  if (v.includes("entity") || v.includes("enterprise") || v.includes("organization") || v === "") return "entity";
  return "unknown";
}

export function parseOfacCsv(
  sdnCsv: string,
  altCsv: string,
  listName: "OFAC SDN" | "OFAC Non-SDN" = "OFAC SDN",
  idPrefix = "OFAC",
): SanctionsEntry[] {
  const altByEnt = new Map<string, Set<string>>();
  for (const row of parseCsv(altCsv)) {
    const entNum = cleanField(row[0]);
    const altName = cleanField(row[3]);
    if (!entNum || !altName) continue;
    let set = altByEnt.get(entNum);
    if (!set) {
      set = new Set<string>();
      altByEnt.set(entNum, set);
    }
    set.add(altName);
  }

  const entries: SanctionsEntry[] = [];
  for (const row of parseCsv(sdnCsv)) {
    const entNum = cleanField(row[0]);
    const name = cleanField(row[1]);
    if (!entNum || !name) continue;
    const rawType = cleanField(row[2]);
    const programs = parseOfacPrograms(row[3] ?? "");
    const remarks = cleanField(row[11]);
    const aliases = [...(altByEnt.get(entNum) ?? [])].filter((a) => a.toLowerCase() !== name.toLowerCase());
    entries.push({
      id: `${idPrefix}-${entNum}`,
      list: listName,
      name,
      aliases,
      entity_type: mapEntityType(rawType),
      programs,
      remarks: remarks || undefined,
    });
  }
  return entries;
}

export function parseUkFcdoCsv(csvText: string): SanctionsEntry[] {
  // UK FCDO CSV starts with a metadata line ("Report Date: ...") followed by header row.
  const lines = csvText.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => l.includes("Unique ID") && l.includes("Regime Name"));
  if (headerIdx < 0) return [];
  const rows = parseCsv(lines.slice(headerIdx).join("\n"));
  const header = rows[0] ?? [];
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());

  const idxId = col("Unique ID");
  const idxName6 = col("Name 6");
  const idxName1 = col("Name 1");
  const idxName2 = col("Name 2");
  const idxName3 = col("Name 3");
  const idxName4 = col("Name 4");
  const idxName5 = col("Name 5");
  const idxNameType = col("Name type");
  const idxRegime = col("Regime Name");
  const idxType = col("Group Type");
  const idxFallbackType = col("Individual, Entity, Ship");
  const idxUnRef = col("UN Reference Number");

  const byId = new Map<string, SanctionsEntry>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const uid = cleanField(r[idxId]);
    if (!uid) continue;
    const parts = [idxName1, idxName2, idxName3, idxName4, idxName5, idxName6]
      .filter((idx) => idx >= 0)
      .map((idx) => cleanField(r[idx]))
      .filter(Boolean);
    const fullName = parts.join(" ").replace(/\s+/g, " ").trim();
    if (!fullName) continue;

    const regime = idxRegime >= 0 ? cleanField(r[idxRegime]) : "";
    const nameType = idxNameType >= 0 ? cleanField(r[idxNameType]).toLowerCase() : "";
    const rawKind = cleanField(r[idxType >= 0 ? idxType : idxFallbackType]);
    const unRef = idxUnRef >= 0 ? cleanField(r[idxUnRef]) : "";

    let existing = byId.get(uid);
    if (!existing) {
      existing = {
        id: `UK-${uid}`,
        list: "UK FCDO",
        name: fullName,
        aliases: [],
        entity_type: mapEntityType(rawKind),
        programs: regime ? [regime] : [],
        remarks: unRef ? `UN Reference: ${unRef}` : undefined,
      };
      byId.set(uid, existing);
    } else {
      if (nameType.includes("primary") && existing.name !== fullName) {
        if (!existing.aliases.includes(existing.name)) existing.aliases.push(existing.name);
        existing.name = fullName;
      } else if (fullName.toLowerCase() !== existing.name.toLowerCase() && !existing.aliases.includes(fullName)) {
        existing.aliases.push(fullName);
      }
      if (regime && !existing.programs.includes(regime)) existing.programs.push(regime);
    }
  }
  return [...byId.values()];
}

function xmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeXmlEntities(m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : "";
}

function xmlAllBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}[^>]*>[\\s\\S]*?</${tag}>`, "gi");
  return xml.match(re) ?? [];
}

export function parseUnScXml(xmlText: string): SanctionsEntry[] {
  const entries: SanctionsEntry[] = [];

  for (const block of xmlAllBlocks(xmlText, "INDIVIDUAL")) {
    const dataId = xmlTag(block, "DATAID");
    const ref = xmlTag(block, "REFERENCE_NUMBER") || dataId;
    const name = [xmlTag(block, "FIRST_NAME"), xmlTag(block, "SECOND_NAME"), xmlTag(block, "THIRD_NAME"), xmlTag(block, "FOURTH_NAME")]
      .filter(Boolean)
      .join(" ");
    if (!ref || !name) continue;
    const aliases = xmlAllBlocks(block, "INDIVIDUAL_ALIAS")
      .map((a) => xmlTag(a, "ALIAS_NAME"))
      .filter((a) => a && a.toLowerCase() !== name.toLowerCase());
    const listType = xmlTag(block, "UN_LIST_TYPE");
    const comments = xmlTag(block, "COMMENTS1");
    entries.push({
      id: `UN-${ref}`,
      list: "UN SC",
      name,
      aliases: [...new Set(aliases)],
      entity_type: "individual",
      programs: listType ? [listType] : ["UN-SC"],
      remarks: comments || undefined,
    });
  }

  for (const block of xmlAllBlocks(xmlText, "ENTITY")) {
    const dataId = xmlTag(block, "DATAID");
    const ref = xmlTag(block, "REFERENCE_NUMBER") || dataId;
    const name = xmlTag(block, "FIRST_NAME");
    if (!ref || !name) continue;
    const aliases = xmlAllBlocks(block, "ENTITY_ALIAS")
      .map((a) => xmlTag(a, "ALIAS_NAME"))
      .filter((a) => a && a.toLowerCase() !== name.toLowerCase());
    const listType = xmlTag(block, "UN_LIST_TYPE");
    const comments = xmlTag(block, "COMMENTS1");
    entries.push({
      id: `UN-${ref}`,
      list: "UN SC",
      name,
      aliases: [...new Set(aliases)],
      entity_type: "entity",
      programs: listType ? [listType] : ["UN-SC"],
      remarks: comments || undefined,
    });
  }
  return entries;
}

export function parseEuFsfCsv(csvText: string): SanctionsEntry[] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const rows = parseCsv(cleaned, ";");
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.findIndex((h) => h === name.toLowerCase());

  const idxLogicalId = col("entity_logicalid");
  const idxRef = col("entity_eureferencenumber");
  const idxSubjectType = col("entity_subjecttype");
  const idxProg = col("entity_regulation_programme");
  const idxRemark = col("entity_remark");
  const idxWholeName = col("namealias_wholename");

  const byId = new Map<string, SanctionsEntry>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const lid = cleanField(r[idxLogicalId]);
    const whole = cleanField(r[idxWholeName]);
    if (!lid || !whole) continue;
    const ref = idxRef >= 0 ? cleanField(r[idxRef]) : lid;
    const prog = idxProg >= 0 ? cleanField(r[idxProg]) : "";
    const subjectType = idxSubjectType >= 0 ? cleanField(r[idxSubjectType]) : "";
    const remark = idxRemark >= 0 ? cleanField(r[idxRemark]) : "";

    let existing = byId.get(lid);
    if (!existing) {
      existing = {
        id: `EU-${ref || lid}`,
        list: "EU FSF",
        name: whole,
        aliases: [],
        entity_type: subjectType === "P" ? "individual" : mapEntityType(subjectType),
        programs: prog ? [prog] : ["EU-FSF"],
        remarks: remark || undefined,
      };
      byId.set(lid, existing);
    } else {
      if (whole.toLowerCase() !== existing.name.toLowerCase() && !existing.aliases.includes(whole)) {
        existing.aliases.push(whole);
      }
      if (prog && !existing.programs.includes(prog)) existing.programs.push(prog);
    }
  }
  return [...byId.values()];
}

async function resolveEuCsvUrl(): Promise<string> {
  const rss = await fetchText(EU_FSF_RSS_URL, { timeoutMs: 12_000 });
  if (rss.ok && rss.text) {
    const m = rss.text.match(/https:\/\/webgate\.ec\.europa\.eu\/fsd\/fsf\/public\/files\/csvFullSanctionsList[^"<\s]+/i);
    if (m) return decodeXmlEntities(m[0]);
  }
  return EU_FSF_CSV_FALLBACK;
}

export async function syncOfficialSanctions(outputPath: string): Promise<SanctionsIndexData> {
  const now = new Date().toISOString();
  const listsLoaded: SanctionsIndexData["lists_loaded"] = [];
  const entries: SanctionsEntry[] = [];

  // 1. US OFAC SDN + ALT
  const [sdnRes, altRes] = await Promise.all([
    fetchText(OFAC_SDN_URL, { timeoutMs: 45_000 }),
    fetchText(OFAC_ALT_URL, { timeoutMs: 45_000 }),
  ]);
  if (sdnRes.ok && sdnRes.text) {
    const parsed = parseOfacCsv(sdnRes.text, altRes.ok && altRes.text ? altRes.text : "");
    entries.push(...parsed);
    listsLoaded.push({
      list: "OFAC SDN",
      source_url: OFAC_SDN_URL,
      license: "US Government Public Domain",
      record_count: parsed.length,
      fetched_at: now,
    });
  } else {
    listsLoaded.push({
      list: "OFAC SDN",
      source_url: OFAC_SDN_URL,
      license: "US Government Public Domain",
      record_count: 0,
      fetched_at: now,
      error: sdnRes.error ?? "download failed",
    });
  }

  // 1b. US OFAC Consolidated Non-SDN List (SSI, FSE, NS-MBS, CAPTA, etc.)
  const [consRes, consAltRes] = await Promise.all([
    fetchText(OFAC_CONS_PRIM_URL, { timeoutMs: 45_000 }),
    fetchText(OFAC_CONS_ALT_URL, { timeoutMs: 45_000 }),
  ]);
  if (consRes.ok && consRes.text) {
    const parsed = parseOfacCsv(consRes.text, consAltRes.ok && consAltRes.text ? consAltRes.text : "", "OFAC Non-SDN", "OFAC-CONS");
    entries.push(...parsed);
    listsLoaded.push({
      list: "OFAC Non-SDN",
      source_url: OFAC_CONS_PRIM_URL,
      license: "US Government Public Domain",
      record_count: parsed.length,
      fetched_at: now,
    });
  } else {
    listsLoaded.push({
      list: "OFAC Non-SDN",
      source_url: OFAC_CONS_PRIM_URL,
      license: "US Government Public Domain",
      record_count: 0,
      fetched_at: now,
      error: consRes.error ?? "download failed",
    });
  }

  // 2. UK FCDO Sanctions List
  const ukRes = await fetchText(UK_FCDO_CSV_URL, { timeoutMs: 45_000 });
  if (ukRes.ok && ukRes.text) {
    const parsed = parseUkFcdoCsv(ukRes.text);
    entries.push(...parsed);
    listsLoaded.push({
      list: "UK FCDO",
      source_url: UK_FCDO_CSV_URL,
      license: "UK Open Government Licence v3.0",
      record_count: parsed.length,
      fetched_at: now,
    });
  } else {
    listsLoaded.push({
      list: "UK FCDO",
      source_url: UK_FCDO_CSV_URL,
      license: "UK Open Government Licence v3.0",
      record_count: 0,
      fetched_at: now,
      error: ukRes.error ?? "download failed",
    });
  }

  // 3. UN Security Council Consolidated List
  const unRes = await fetchText(UN_SC_XML_URL, { timeoutMs: 45_000 });
  if (unRes.ok && unRes.text) {
    const parsed = parseUnScXml(unRes.text);
    entries.push(...parsed);
    listsLoaded.push({
      list: "UN SC",
      source_url: UN_SC_XML_URL,
      license: "UN Public Consolidated List",
      record_count: parsed.length,
      fetched_at: now,
    });
  } else {
    listsLoaded.push({
      list: "UN SC",
      source_url: UN_SC_XML_URL,
      license: "UN Public Consolidated List",
      record_count: 0,
      fetched_at: now,
      error: unRes.error ?? "download failed",
    });
  }

  // 4. EU Financial Sanctions (FSF)
  const euUrl = await resolveEuCsvUrl();
  const euRes = await fetchText(euUrl, { timeoutMs: 45_000 });
  if (euRes.ok && euRes.text && euRes.text.includes("Entity_LogicalId")) {
    const parsed = parseEuFsfCsv(euRes.text);
    entries.push(...parsed);
    listsLoaded.push({
      list: "EU FSF",
      source_url: euUrl,
      license: "European Union Open Data (CC BY 4.0)",
      record_count: parsed.length,
      fetched_at: now,
    });
  } else {
    listsLoaded.push({
      list: "EU FSF",
      source_url: euUrl,
      license: "European Union Open Data (CC BY 4.0)",
      record_count: 0,
      fetched_at: now,
      error: euRes.error ?? "EU FSF feed unavailable or unexpected format",
    });
  }

  const indexData: SanctionsIndexData = {
    generated_at: now,
    lists_loaded: listsLoaded,
    entries,
  };

  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(indexData), "utf8");
  return indexData;
}

export interface SanctionsMatch {
  id: string;
  list: SanctionsEntry["list"];
  name: string;
  matched_alias?: string;
  entity_type: SanctionsEntry["entity_type"];
  programs: string[];
  match_score: number;
  remarks?: string;
}

export interface SanctionsScreenResult {
  name: string;
  matched: boolean;
  matches: SanctionsMatch[];
  lists: string[];
  lists_checked: string[];
  lists_matched: string[];
  match_score: number;
  total_records_screened: number;
  index_generated_at: string;
  caveats: string[];
  confidence: number;
  checked_at: string;
  summary: string;
  answer: string;
}

interface IndexedEntry {
  entry: SanctionsEntry;
  allNames: string[];
}

function extractWalletAddresses(text?: string): string[] {
  if (!text) return [];
  const hits = new Set<string>();
  for (const m of text.matchAll(/\b(0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|T[A-Za-z1-9]{33})\b/g)) {
    hits.add(m[1].toLowerCase());
  }
  return [...hits];
}

function extractPrimaryQueryName(raw: string): string {
  const trimmed = raw.trim();
  // Strip trailing attribute clauses like ", DOB 1974, Cyprus" or "(Iran)" that dilute entity-name matching.
  const beforeMeta = trimmed
    .split(/\s*,\s*(?:dob|born|date of birth|nationality|country|passport|id|address|cyprus|russia|iran|china|syria|belarus|north korea)\b/i)[0]
    .replace(/\s*\([^)]{2,40}\)\s*$/g, "")
    .trim();
  return beforeMeta.length >= 2 ? beforeMeta : trimmed;
}

export class SanctionsScreener {
  private entries: IndexedEntry[] = [];
  private tokenIndex = new Map<string, number[]>();
  private prefixIndex = new Map<string, number[]>();
  private walletIndex = new Map<string, number[]>();
  private listsChecked: string[] = [];
  private totalRecords = 0;
  private generatedAt = "";

  constructor(data?: SanctionsIndexData) {
    if (data) this.loadData(data);
  }

  static fromFile(filePath: string): SanctionsScreener {
    if (!existsSync(filePath)) return new SanctionsScreener();
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as SanctionsIndexData;
    return new SanctionsScreener(raw);
  }

  loadData(data: SanctionsIndexData): void {
    this.entries = [];
    this.tokenIndex.clear();
    this.prefixIndex.clear();
    this.walletIndex.clear();
    this.listsChecked = data.lists_loaded.filter((l) => l.record_count > 0).map((l) => l.list);
    this.totalRecords = data.entries.length;
    this.generatedAt = data.generated_at;

    for (let i = 0; i < data.entries.length; i++) {
      const entry = data.entries[i];
      const allNames = [entry.name, ...entry.aliases];
      this.entries.push({ entry, allNames });

      for (const wallet of extractWalletAddresses(entry.remarks)) {
        let wlist = this.walletIndex.get(wallet);
        if (!wlist) {
          wlist = [];
          this.walletIndex.set(wallet, wlist);
        }
        wlist.push(i);
      }

      const seenTokens = new Set<string>();
      const seenPrefixes = new Set<string>();
      for (const n of allNames) {
        for (const tok of tokenize(n, true)) {
          if (tok.length < 2) continue;
          const skel = phoneticSkeleton(tok);
          for (const key of [tok, skel]) {
            if (!key || seenTokens.has(key)) continue;
            seenTokens.add(key);
            let list = this.tokenIndex.get(key);
            if (!list) {
              list = [];
              this.tokenIndex.set(key, list);
            }
            list.push(i);
            if (key.length >= 4) {
              const pref = key.slice(0, 4);
              if (!seenPrefixes.has(pref)) {
                seenPrefixes.add(pref);
                let plist = this.prefixIndex.get(pref);
                if (!plist) {
                  plist = [];
                  this.prefixIndex.set(pref, plist);
                }
                plist.push(i);
              }
            }
          }
        }
      }
    }
  }

  isReady(): boolean {
    return this.totalRecords > 0;
  }

  stats() {
    return {
      ready: this.isReady(),
      total_records: this.totalRecords,
      lists_checked: this.listsChecked,
      generated_at: this.generatedAt,
    };
  }

  screen(name: string, options: { threshold?: number; limit?: number } = {}): SanctionsScreenResult {
    const checkedAt = new Date().toISOString();
    const query = name.trim();
    const threshold = options.threshold ?? 0.78;
    const limit = options.limit ?? 10;

    if (!this.isReady()) {
      const msg = "Sanctions screening could not run because the local official sanctions index is not loaded.";
      return {
        name: query,
        matched: false,
        matches: [],
        lists: [],
        lists_checked: [],
        lists_matched: [],
        match_score: 0,
        total_records_screened: 0,
        index_generated_at: "",
        caveats: ["Sanctions index is not loaded yet. Run `npm run sync:sanctions` before screening."],
        confidence: 0,
        checked_at: checkedAt,
        summary: msg,
        answer: msg,
      };
    }

    // 1. Exact crypto wallet address screening (EVM/BTC/TRON addresses listed in OFAC remarks).
    const queryWallets = extractWalletAddresses(query);
    if (queryWallets.length > 0) {
      const walletHits: SanctionsMatch[] = [];
      for (const w of queryWallets) {
        for (const idx of this.walletIndex.get(w) ?? []) {
          const { entry } = this.entries[idx];
          walletHits.push({
            id: entry.id,
            list: entry.list,
            name: entry.name,
            matched_alias: w,
            entity_type: entry.entity_type,
            programs: entry.programs,
            match_score: 1,
            remarks: entry.remarks,
          });
        }
      }
      const matched = walletHits.length > 0;
      const listsMatched = [...new Set(walletHits.map((m) => m.list))];
      const summary = matched
        ? `Yes. Wallet ${queryWallets[0]} is explicitly sanctioned on ${listsMatched.join(", ")}: ${walletHits[0].name} (${walletHits[0].id}, programs: ${walletHits[0].programs.join(", ") || "n/a"}). Screened ${this.totalRecords} official records across ${this.listsChecked.join(", ")}.`
        : `No. Wallet ${queryWallets[0]} did not match any sanctioned digital-currency address across ${this.totalRecords} official records (${this.listsChecked.join(", ")}).`;
      return {
        name: query,
        matched,
        matches: walletHits.slice(0, limit),
        lists: matched ? listsMatched : this.listsChecked,
        lists_checked: this.listsChecked,
        lists_matched: listsMatched,
        match_score: matched ? 1 : 0,
        total_records_screened: this.totalRecords,
        index_generated_at: this.generatedAt,
        caveats: [],
        confidence: matched ? 1 : 0.94,
        checked_at: checkedAt,
        summary,
        answer: summary,
      };
    }

    const screenQuery = extractPrimaryQueryName(query);
    const qTokens = tokenize(screenQuery, true);
    const candidateIds = new Set<number>();
    for (const tok of qTokens) {
      const skel = phoneticSkeleton(tok);
      for (const key of [tok, skel]) {
        const exactHits = this.tokenIndex.get(key);
        if (exactHits) for (const idx of exactHits) candidateIds.add(idx);
      }
      if (skel.length >= 4) {
        const prefHits = this.prefixIndex.get(skel.slice(0, 4));
        if (prefHits && prefHits.length <= 2500) {
          for (const idx of prefHits) candidateIds.add(idx);
        }
      }
    }

    const scored: SanctionsMatch[] = [];
    for (const idx of candidateIds) {
      const { entry, allNames } = this.entries[idx];
      let bestScore = 0;
      let bestAlias: string | undefined;

      for (let i = 0; i < allNames.length; i++) {
        const candidateName = allNames[i];
        const s = entityMatchScore(screenQuery, candidateName);
        if (s > bestScore) {
          bestScore = s;
          bestAlias = i === 0 ? undefined : candidateName;
        }
      }

      if (bestScore >= threshold) {
        scored.push({
          id: entry.id,
          list: entry.list,
          name: entry.name,
          matched_alias: bestAlias,
          entity_type: entry.entity_type,
          programs: entry.programs,
          match_score: bestScore,
          remarks: entry.remarks,
        });
      }
    }

    scored.sort((a, b) => b.match_score - a.match_score || a.list.localeCompare(b.list));

    // Keep top matches with representation across distinct matched lists.
    const topMatches: SanctionsMatch[] = [];
    const perListCount = new Map<string, number>();
    for (const m of scored) {
      const count = perListCount.get(m.list) ?? 0;
      if (count >= 4) continue;
      topMatches.push(m);
      perListCount.set(m.list, count + 1);
      if (topMatches.length >= limit) break;
    }

    const matched = topMatches.length > 0;
    const bestScore = topMatches[0]?.match_score ?? 0;
    const listsMatched = [...new Set(topMatches.map((m) => m.list))];
    const caveats: string[] = [];

    if (normalizeText(query).length < 4) {
      caveats.push("Short query name increases false-positive risk; supply full legal name or date of birth.");
    }
    if (matched && bestScore < 0.92) {
      caveats.push("Best match is a fuzzy/near-match (< 0.92). Confirm jurisdiction, registration ID, or date of birth before blocking.");
    }
    if (!this.listsChecked.includes("EU FSF")) {
      caveats.push("EU FSF feed was not present in the latest sync snapshot; lists checked are stated explicitly in lists_checked.");
    }

    const summary = matched
      ? `Yes. "${query}" matched ${topMatches.length} entry/entries across ${listsMatched.join(", ")}. Top match: ${topMatches[0].name} (${topMatches[0].id}, type: ${topMatches[0].entity_type}, match score: ${bestScore.toFixed(2)}, programs: ${topMatches[0].programs.join(", ") || "n/a"}${topMatches[0].matched_alias ? `, matched alias: ${topMatches[0].matched_alias}` : ""}). Screened ${this.totalRecords} official records across ${this.listsChecked.join(", ")}.`
      : `No. "${query}" did not match any designated person, entity, vessel, or wallet (threshold ${threshold}) across ${this.totalRecords} official records (${this.listsChecked.join(", ")}).`;

    return {
      name: query,
      matched,
      matches: topMatches,
      lists: matched ? listsMatched : this.listsChecked,
      lists_checked: this.listsChecked,
      lists_matched: listsMatched,
      match_score: bestScore,
      total_records_screened: this.totalRecords,
      index_generated_at: this.generatedAt,
      caveats,
      confidence: matched ? Number(Math.min(0.99, bestScore).toFixed(2)) : 0.92,
      checked_at: checkedAt,
      summary,
      answer: summary,
    };
  }
}
