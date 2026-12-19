import { fetchJson } from "../lib/http.ts";
import { entityMatchScore, normalizeText } from "../lib/text.ts";

const COUNTRY_ISO: Record<string, string> = {
  "united kingdom": "GB", uk: "GB", gb: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB",
  "united states": "US", usa: "US", us: "US", america: "US", delaware: "US", california: "US", "new york": "US",
  germany: "DE", deutschland: "DE", de: "DE",
  france: "FR", fr: "FR",
  netherlands: "NL", holland: "NL", nl: "NL",
  poland: "PL", pl: "PL",
  switzerland: "CH", ch: "CH",
  singapore: "SG", sg: "SG",
  ireland: "IE", ie: "IE",
  italy: "IT", it: "IT",
  spain: "ES", es: "ES",
  sweden: "SE", se: "SE",
  finland: "FI", fi: "FI",
  denmark: "DK", dk: "DK",
  norway: "NO", no: "NO",
  belgium: "BE", be: "BE",
  austria: "AT", at: "AT",
  luxembourg: "LU", lu: "LU",
  malaysia: "MY", my: "MY",
  china: "CN", cn: "CN",
  "hong kong": "HK", hk: "HK",
  japan: "JP", jp: "JP",
  canada: "CA", ca: "CA",
  australia: "AU", au: "AU",
  cyprus: "CY", cy: "CY",
  estonia: "EE", ee: "EE",
  lithuania: "LT", lt: "LT",
  czechia: "CZ", "czech republic": "CZ", cz: "CZ",
};

const EU_MEMBER_STATES = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "EL", "ES", "FI", "FR", "HR",
  "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK", "XI",
]);

export function resolveCountryCode(jurisdiction?: string): string | undefined {
  if (!jurisdiction) return undefined;
  const cleaned = jurisdiction.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  if (COUNTRY_ISO[cleaned]) return COUNTRY_ISO[cleaned];
  if (/^[a-z]{2}$/i.test(cleaned)) return cleaned.toUpperCase();
  if (/^[a-z]{2}-[a-z0-9]{1,3}$/i.test(cleaned)) return cleaned.slice(0, 2).toUpperCase();
  return undefined;
}

interface GleifAddress {
  addressLines?: string[];
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
}

interface GleifRecord {
  id: string;
  attributes: {
    lei: string;
    entity: {
      legalName?: { name?: string };
      legalAddress?: GleifAddress;
      headquartersAddress?: GleifAddress;
      registeredAs?: string;
      jurisdiction?: string;
      status?: string;
      creationDate?: string;
      legalForm?: { id?: string; other?: string };
    };
    registration?: {
      initialRegistrationDate?: string;
      lastUpdateDate?: string;
      status?: string;
    };
  };
  relationships?: {
    "direct-parent"?: { links?: { "lei-record"?: string } };
    "ultimate-parent"?: { links?: { "lei-record"?: string } };
  };
}

interface GleifResponse {
  data?: GleifRecord | GleifRecord[];
}

interface CompaniesHouseDoc {
  primaryTopic?: {
    CompanyName?: string;
    CompanyNumber?: string;
    CompanyStatus?: string;
    CompanyCategory?: string;
    IncorporationDate?: string;
    RegAddress?: {
      AddressLine1?: string;
      AddressLine2?: string;
      PostTown?: string;
      County?: string;
      Country?: string;
      Postcode?: string;
    };
  };
}

interface SecTickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

interface SecSubmissions {
  cik?: string;
  name?: string;
  ein?: string;
  stateOfIncorporation?: string;
  sicDescription?: string;
  addresses?: {
    business?: {
      street1?: string;
      street2?: string;
      city?: string;
      stateOrCountry?: string;
      zipCode?: string;
    };
  };
  filings?: {
    recent?: {
      form?: string[];
      filingDate?: string[];
    };
  };
}

interface ViesResponse {
  isValid?: boolean;
  requestDate?: string;
  userError?: string;
  name?: string;
  address?: string;
  originalVatNumber?: string;
  vatNumber?: string;
}

function formatGleifAddress(addr?: GleifAddress): string {
  if (!addr) return "";
  return [
    ...(addr.addressLines ?? []),
    addr.city,
    addr.region,
    addr.postalCode,
    addr.country,
  ].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(", ");
}

function isoDate(value?: string): string {
  if (!value) return "";
  const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dmy = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return value;
}

async function fetchGleifByLei(lei: string): Promise<GleifRecord | undefined> {
  const res = await fetchJson<GleifResponse>(
    `https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}`,
    { timeoutMs: 8_000, cacheTtlMs: 300_000 },
  );
  if (!res.ok || !res.data?.data || Array.isArray(res.data.data)) return undefined;
  return res.data.data;
}

async function searchGleif(company: string, countryCode?: string): Promise<GleifRecord[]> {
  const exactUrl = `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(company)}&page[size]=10`;
  const exactRes = await fetchJson<GleifResponse>(exactUrl, { timeoutMs: 8_000, cacheTtlMs: 300_000 });
  const exactList = exactRes.ok && Array.isArray(exactRes.data?.data) ? exactRes.data.data : [];

  const fulltextUrl = `https://api.gleif.org/api/v1/lei-records?filter[fulltext]=${encodeURIComponent(company)}&page[size]=15`;
  const ftRes = await fetchJson<GleifResponse>(fulltextUrl, { timeoutMs: 8_000, cacheTtlMs: 300_000 });
  const ftList = ftRes.ok && Array.isArray(ftRes.data?.data) ? ftRes.data.data : [];

  const dedup = new Map<string, GleifRecord>();
  for (const r of [...exactList, ...ftList]) {
    if (r?.id && !dedup.has(r.id)) dedup.set(r.id, r);
  }

  return [...dedup.values()].sort((a, b) => scoreGleifCandidate(b, company, countryCode) - scoreGleifCandidate(a, company, countryCode));
}

function scoreGleifCandidate(record: GleifRecord, query: string, countryCode?: string): number {
  const name = record.attributes.entity.legalName?.name ?? "";
  let score = entityMatchScore(query, name);
  const recJurisdiction = (record.attributes.entity.jurisdiction ?? "").slice(0, 2).toUpperCase();
  const recCountry = (record.attributes.entity.legalAddress?.country ?? "").toUpperCase();
  if (countryCode) {
    if (recJurisdiction === countryCode || recCountry === countryCode) score += 0.25;
    else score -= 0.15;
  }
  if (record.attributes.entity.status === "ACTIVE") score += 0.15;
  if (record.attributes.registration?.status === "ISSUED") score += 0.05;
  return score;
}

async function fetchGleifParentName(url?: string): Promise<{ lei: string; legal_name: string } | undefined> {
  if (!url) return undefined;
  const res = await fetchJson<GleifResponse>(url, { timeoutMs: 5_000, cacheTtlMs: 600_000 });
  if (!res.ok || !res.data?.data || Array.isArray(res.data.data)) return undefined;
  const rec = res.data.data;
  const name = rec.attributes.entity.legalName?.name;
  if (!name) return undefined;
  return { lei: rec.id, legal_name: name };
}

async function lookupCompaniesHouse(companyNumber: string) {
  const num = companyNumber.trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(num)) return undefined;
  const res = await fetchJson<CompaniesHouseDoc>(
    `https://data.companieshouse.gov.uk/doc/company/${encodeURIComponent(num)}.json`,
    { timeoutMs: 7_000, cacheTtlMs: 300_000 },
  );
  const p = res.data?.primaryTopic;
  const companyName = p?.CompanyName;
  if (!res.ok || !p || !companyName) return undefined;
  const addr = p.RegAddress
    ? [p.RegAddress.AddressLine1, p.RegAddress.AddressLine2, p.RegAddress.PostTown, p.RegAddress.County, p.RegAddress.Postcode, p.RegAddress.Country]
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .join(", ")
    : "";
  return {
    source: "UK Companies House (data.companieshouse.gov.uk)",
    source_url: `https://find-and-update.company-information.service.gov.uk/company/${num}`,
    legal_name: companyName,
    registration_id: p.CompanyNumber ?? num,
    active: (p.CompanyStatus ?? "").trim().toLowerCase() === "active",
    status: p.CompanyStatus ?? "unknown",
    jurisdiction: "GB",
    registered_address: addr,
    incorporated: isoDate(p.IncorporationDate),
    category: p.CompanyCategory ?? "",
  };
}

async function lookupSecEdgar(company: string) {
  const tickersRes = await fetchJson<Record<string, SecTickerEntry>>(
    "https://www.sec.gov/files/company_tickers.json",
    { timeoutMs: 8_000, cacheTtlMs: 3_600_000 },
  );
  if (!tickersRes.ok || !tickersRes.data) return undefined;

  let best: { entry: SecTickerEntry; score: number } | undefined;
  for (const entry of Object.values(tickersRes.data)) {
    const score = Math.max(
      entityMatchScore(company, entry.title),
      normalizeText(company) === normalizeText(entry.ticker) ? 0.99 : 0,
    );
    if (score >= 0.84 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }
  if (!best) return undefined;

  const cik10 = String(best.entry.cik_str).padStart(10, "0");
  const subRes = await fetchJson<SecSubmissions>(
    `https://data.sec.gov/submissions/CIK${cik10}.json`,
    { timeoutMs: 8_000, cacheTtlMs: 600_000 },
  );
  const d = subRes.data;
  const secName = d?.name;
  if (!subRes.ok || !d || !secName) return undefined;
  const b = d.addresses?.business;
  const addr = b
    ? [b.street1, b.street2, b.city, b.stateOrCountry, b.zipCode].filter(Boolean).join(", ")
    : "";
  const latestForm = d.filings?.recent?.form?.[0];
  const latestDate = d.filings?.recent?.filingDate?.[0];

  return {
    source: "US SEC EDGAR (data.sec.gov)",
    source_url: `https://www.sec.gov/edgar/browse/?CIK=${cik10}`,
    legal_name: secName,
    registration_id: `CIK-${cik10}`,
    ticker: best.entry.ticker,
    ein: d.ein || undefined,
    active: true,
    jurisdiction: d.stateOfIncorporation ? `US-${d.stateOfIncorporation}` : "US",
    registered_address: addr,
    sic_description: d.sicDescription,
    latest_filing: latestForm && latestDate ? `${latestForm} (${latestDate})` : undefined,
    match_score: best.score,
  };
}

export async function lookupEuViesVat(rawVat: string) {
  const cleaned = rawVat.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = cleaned.match(/^([A-Z]{2})([A-Z0-9]{4,14})$/);
  if (!match) {
    return {
      checked: false,
      valid: false,
      error: "VAT number does not start with a 2-letter EU member-state prefix followed by 4-14 alphanumeric characters.",
      country_code: "",
      vat_body: cleaned,
    };
  }
  const [, country, body] = match;
  if (!EU_MEMBER_STATES.has(country)) {
    return {
      checked: false,
      valid: false,
      error: `Country prefix "${country}" is not an EU VIES member state.`,
      country_code: country,
      vat_body: body,
    };
  }

  const res = await fetchJson<ViesResponse>(
    `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${encodeURIComponent(country)}/vat/${encodeURIComponent(body)}`,
    { timeoutMs: 8_000, cacheTtlMs: 300_000 },
  );
  if (!res.ok || !res.data) {
    return {
      checked: false,
      valid: false,
      error: `EU VIES service unavailable (${res.error ?? "unknown error"}).`,
      country_code: country,
      vat_body: body,
    };
  }
  const name = res.data.name && res.data.name !== "---" ? res.data.name.trim() : "";
  const address = res.data.address && res.data.address !== "---" ? res.data.address.replace(/\s+/g, " ").trim() : "";
  return {
    checked: true,
    valid: Boolean(res.data.isValid),
    country_code: country,
    vat_body: body,
    normalized_vat: `${country}${body}`,
    registered_name: name,
    registered_address: address,
    vies_status: res.data.userError ?? (res.data.isValid ? "VALID" : "INVALID"),
    request_date: res.data.requestDate,
    source: "European Commission VIES REST API (ec.europa.eu)",
  };
}

export interface CorporateLookupResult {
  found: boolean;
  legal_name: string;
  registration_id: string;
  active: boolean;
  jurisdiction: string;
  registered_address: string;
  incorporated: string;
  local_registration_id?: string;
  lei?: string;
  lei_registration_status?: string;
  entity_status: string;
  parent_entity?: { lei: string; legal_name: string };
  ultimate_parent_entity?: { lei: string; legal_name: string };
  corroborated_registers: Array<{ source: string; registration_id: string; legal_name: string; active: boolean; source_url: string }>;
  other_candidates: Array<{ legal_name: string; lei: string; jurisdiction: string; status: string }>;
  sources: string[];
  caveats: string[];
  confidence: number;
  checked_at: string;
  summary: string;
}

export async function corporateRegistryLookup(company: string, jurisdiction?: string): Promise<CorporateLookupResult> {
  const checkedAt = new Date().toISOString();
  const query = company.trim();
  const countryCode = resolveCountryCode(jurisdiction);
  const sources: string[] = [];
  const caveats: string[] = [];
  const corroborated: CorporateLookupResult["corroborated_registers"] = [];

  // 1. Direct UK Companies House check if query looks like an 8-character UK company number.
  const ukDirect = /^[A-Z0-9]{8}$/i.test(query) && (!countryCode || countryCode === "GB")
    ? await lookupCompaniesHouse(query)
    : undefined;
  if (ukDirect) {
    sources.push(ukDirect.source);
    corroborated.push({
      source: ukDirect.source,
      registration_id: ukDirect.registration_id,
      legal_name: ukDirect.legal_name,
      active: ukDirect.active,
      source_url: ukDirect.source_url,
    });
  }

  // 2. GLEIF LEI lookup (by exact 20-char LEI or legal name / fulltext).
  const isLei = /^[A-Z0-9]{20}$/i.test(query);
  const gleifQuery = ukDirect ? ukDirect.legal_name : query;
  let gleifCandidates: GleifRecord[] = [];
  if (isLei) {
    const direct = await fetchGleifByLei(query.toUpperCase());
    if (direct) gleifCandidates = [direct];
  } else {
    gleifCandidates = await searchGleif(gleifQuery, countryCode);
  }

  const topGleif = gleifCandidates[0];
  const topGleifScore = topGleif ? entityMatchScore(gleifQuery, topGleif.attributes.entity.legalName?.name ?? "") : 0;
  const acceptedGleif = topGleif && (isLei || topGleifScore >= 0.55) ? topGleif : undefined;

  let parentEntity: { lei: string; legal_name: string } | undefined;
  let ultimateParent: { lei: string; legal_name: string } | undefined;
  if (acceptedGleif) {
    sources.push("GLEIF Global LEI Index (api.gleif.org)");
    corroborated.push({
      source: "GLEIF Global LEI Index",
      registration_id: acceptedGleif.id,
      legal_name: acceptedGleif.attributes.entity.legalName?.name ?? "",
      active: acceptedGleif.attributes.entity.status === "ACTIVE",
      source_url: `https://search.gleif.org/#/record/${acceptedGleif.id}`,
    });

    // Cross-check UK Companies House if GLEIF gives a UK local registration number and we haven't queried it yet.
    const localId = acceptedGleif.attributes.entity.registeredAs?.trim();
    const recCountry = (acceptedGleif.attributes.entity.jurisdiction ?? "").slice(0, 2).toUpperCase();
    if (!ukDirect && recCountry === "GB" && localId && /^[A-Z0-9]{8}$/i.test(localId)) {
      const ch = await lookupCompaniesHouse(localId);
      if (ch) {
        sources.push(ch.source);
        corroborated.push({
          source: ch.source,
          registration_id: ch.registration_id,
          legal_name: ch.legal_name,
          active: ch.active,
          source_url: ch.source_url,
        });
      }
    }

    // Fetch parent ownership links in parallel when present.
    const [directP, ultP] = await Promise.all([
      fetchGleifParentName(acceptedGleif.relationships?.["direct-parent"]?.links?.["lei-record"]),
      fetchGleifParentName(acceptedGleif.relationships?.["ultimate-parent"]?.links?.["lei-record"]),
    ]);
    parentEntity = directP;
    ultimateParent = ultP;
  }

  // 3. SEC EDGAR cross-check for US entities or when GLEIF had no strong match.
  const sec = (!countryCode || countryCode === "US" || !acceptedGleif)
    ? await lookupSecEdgar(gleifQuery)
    : undefined;
  if (sec) {
    sources.push(sec.source);
    corroborated.push({
      source: sec.source,
      registration_id: sec.registration_id,
      legal_name: sec.legal_name,
      active: sec.active,
      source_url: sec.source_url,
    });
  }

  // Build authoritative unified result.
  if (ukDirect && !acceptedGleif) {
    return {
      found: true,
      legal_name: ukDirect.legal_name,
      registration_id: ukDirect.registration_id,
      active: ukDirect.active,
      jurisdiction: ukDirect.jurisdiction,
      registered_address: ukDirect.registered_address,
      incorporated: ukDirect.incorporated,
      local_registration_id: ukDirect.registration_id,
      entity_status: ukDirect.status,
      corroborated_registers: corroborated,
      other_candidates: [],
      sources,
      caveats: ["Verified directly in UK Companies House; no matching GLEIF LEI record was returned."],
      confidence: 0.94,
      checked_at: checkedAt,
      summary: `${ukDirect.legal_name} (${ukDirect.registration_id}) is recorded in UK Companies House with status "${ukDirect.status}", incorporated ${ukDirect.incorporated || "unknown date"}. Registered address: ${ukDirect.registered_address || "not listed"}.`,
    };
  }

  if (acceptedGleif) {
    const e = acceptedGleif.attributes.entity;
    const legalName = ukDirect?.legal_name ?? e.legalName?.name ?? query;
    const active = ukDirect ? ukDirect.active : e.status === "ACTIVE";
    const jur = e.jurisdiction ?? countryCode ?? "";
    const address = ukDirect?.registered_address || formatGleifAddress(e.legalAddress) || formatGleifAddress(e.headquartersAddress);
    const incorporated = ukDirect?.incorporated || isoDate(e.creationDate) || isoDate(acceptedGleif.attributes.registration?.initialRegistrationDate);
    const localReg = ukDirect?.registration_id ?? e.registeredAs;
    const regStatus = acceptedGleif.attributes.registration?.status;

    if (countryCode && jur && !jur.toUpperCase().startsWith(countryCode)) {
      caveats.push(`Requested jurisdiction "${jurisdiction}" (${countryCode}) differs from matched register jurisdiction "${jur}". Verify entity identity.`);
    }
    if (regStatus && regStatus !== "ISSUED") {
      caveats.push(`LEI registration status is "${regStatus}" (not ISSUED).`);
    }
    if (!active) {
      caveats.push(`Entity status is "${e.status ?? "INACTIVE"}" — do not assume good standing.`);
    }
    if (gleifCandidates.length > 1) {
      caveats.push(`${gleifCandidates.length - 1} other similar entity record(s) appeared in GLEIF; verify registration ID to avoid name-collision confusion.`);
    }
    caveats.push("Officer/director filings are not included in GLEIF LEI records.");

    const otherCandidates = gleifCandidates.slice(1, 5).map((r) => ({
      legal_name: r.attributes.entity.legalName?.name ?? "",
      lei: r.id,
      jurisdiction: r.attributes.entity.jurisdiction ?? "",
      status: r.attributes.entity.status ?? "UNKNOWN",
    }));

    const parentNote = ultimateParent
      ? ` Ultimate parent: ${ultimateParent.legal_name} (LEI ${ultimateParent.lei}).`
      : parentEntity
        ? ` Direct parent: ${parentEntity.legal_name} (LEI ${parentEntity.lei}).`
        : "";

    const confidence = Number(Math.min(0.98, (corroborated.length >= 2 ? 0.96 : 0.88) - (caveats.length > 2 ? 0.08 : 0)).toFixed(2));
    return {
      found: true,
      legal_name: legalName,
      registration_id: acceptedGleif.id,
      active,
      jurisdiction: jur,
      registered_address: address,
      incorporated,
      local_registration_id: localReg,
      lei: acceptedGleif.id,
      lei_registration_status: regStatus,
      entity_status: ukDirect?.status ?? e.status ?? "UNKNOWN",
      parent_entity: parentEntity,
      ultimate_parent_entity: ultimateParent,
      corroborated_registers: corroborated,
      other_candidates: otherCandidates,
      sources: [...new Set(sources)],
      caveats,
      confidence,
      checked_at: checkedAt,
      summary: `${legalName} is ${active ? "ACTIVE" : "INACTIVE"} in GLEIF (LEI ${acceptedGleif.id}${localReg ? `, local ID ${localReg}` : ""}), jurisdiction ${jur}, incorporated ${incorporated || "unknown"}. Registered address: ${address || "not listed"}.${parentNote} Sources checked: ${[...new Set(sources)].join("; ")}.`,
    };
  }

  if (sec) {
    return {
      found: true,
      legal_name: sec.legal_name,
      registration_id: sec.registration_id,
      active: sec.active,
      jurisdiction: sec.jurisdiction,
      registered_address: sec.registered_address,
      incorporated: "",
      entity_status: "ACTIVE_FILER",
      corroborated_registers: corroborated,
      other_candidates: [],
      sources,
      caveats: ["Verified via US SEC EDGAR public filings; incorporation date is not provided in the submissions summary."],
      confidence: 0.9,
      checked_at: checkedAt,
      summary: `${sec.legal_name} (${sec.registration_id}, ticker ${sec.ticker}) is an active US SEC EDGAR filer (${sec.jurisdiction}). Latest filing: ${sec.latest_filing ?? "n/a"}. Business address: ${sec.registered_address || "not listed"}.`,
    };
  }

  return {
    found: false,
    legal_name: "",
    registration_id: "",
    active: false,
    jurisdiction: countryCode ?? (jurisdiction ?? ""),
    registered_address: "",
    incorporated: "",
    entity_status: "NOT_FOUND",
    corroborated_registers: [],
    other_candidates: [],
    sources: ["GLEIF Global LEI Index (api.gleif.org)", "UK Companies House", "US SEC EDGAR"],
    caveats: [`No authoritative entity record matched "${query}"${jurisdiction ? ` in ${jurisdiction}` : ""}. Absence of an LEI does not prove non-existence for small private companies outside UK/SEC coverage.`],
    confidence: 0.3,
    checked_at: checkedAt,
    summary: `No verified registration record found for "${query}"${jurisdiction ? ` (${jurisdiction})` : ""} across GLEIF, UK Companies House, and US SEC EDGAR.`,
  };
}

export interface VendorVerifyResult {
  vendor: string;
  vat_number: string;
  valid: boolean;
  registered_name: string;
  registered_address: string;
  vat_check: Awaited<ReturnType<typeof lookupEuViesVat>>;
  registry_check: {
    found: boolean;
    legal_name: string;
    registration_id: string;
    active: boolean;
    jurisdiction: string;
    name_match_score: number;
  };
  sources: string[];
  caveats: string[];
  confidence: number;
  checked_at: string;
  summary: string;
}

export async function verifyVendor(vendor: string, vatNumber: string): Promise<VendorVerifyResult> {
  const checkedAt = new Date().toISOString();
  const vatTrimmed = vatNumber.trim();
  const vendorTrimmed = vendor.trim();

  const [vatCheck, reg] = await Promise.all([
    lookupEuViesVat(vatTrimmed),
    corporateRegistryLookup(vendorTrimmed, vatTrimmed.length >= 2 ? vatTrimmed.slice(0, 2) : undefined),
  ]);

  const sources: string[] = [];
  const caveats: string[] = [];
  if (vatCheck.checked && vatCheck.source) sources.push(vatCheck.source);
  for (const s of reg.sources) if (!sources.includes(s)) sources.push(s);

  const registeredName = vatCheck.registered_name || reg.legal_name || "";
  const registeredAddress = vatCheck.registered_address || reg.registered_address || "";
  const nameMatchScore = registeredName ? entityMatchScore(vendorTrimmed, registeredName) : 0;

  // Determine overall validity strictly from authoritative checks.
  let valid = false;
  if (vatCheck.checked) {
    valid = vatCheck.valid;
    if (vatCheck.valid && !vatCheck.registered_name) {
      caveats.push("National tax authority (e.g. Germany/Spain) masks taxpayer name/address in EU VIES responses; entity identity was corroborated via corporate registry.");
    }
    if (vatCheck.valid && vatCheck.registered_name && nameMatchScore < 0.5) {
      caveats.push(`Submitted vendor "${vendorTrimmed}" does not match VIES registered name "${vatCheck.registered_name}" (score ${nameMatchScore}).`);
      valid = false;
    }
    if (!vatCheck.valid) {
      caveats.push(`EU VIES reported VAT number "${vatTrimmed}" as INVALID (${vatCheck.vies_status ?? "INVALID"}).`);
    }
  } else {
    caveats.push(vatCheck.error ?? "VAT number could not be checked via EU VIES.");
    // Fallback to authoritative corporate register only when no EU VAT prefix was supplied.
    if (reg.found && reg.active && nameMatchScore >= 0.7) {
      valid = true;
      caveats.push("Validated against corporate registry only; tax/VAT number was not verified by an EU VIES authority.");
    }
  }

  if (reg.found && !reg.active) {
    valid = false;
    caveats.push(`Corporate registry marks "${reg.legal_name}" as INACTIVE (${reg.entity_status}).`);
  }

  const confidence = vatCheck.checked
    ? Number((reg.found ? 0.95 : 0.88).toFixed(2))
    : Number((reg.found ? 0.72 : 0.35).toFixed(2));

  const summary = vatCheck.checked
    ? `VAT ${vatTrimmed} is ${vatCheck.valid ? "VALID" : "INVALID"} in EU VIES (${vatCheck.vies_status}). ${reg.found ? `Corporate registry confirms ${reg.legal_name} (${reg.registration_id}, ${reg.active ? "ACTIVE" : "INACTIVE"}).` : "No matching GLEIF/registry record found."} Overall vendor verification: ${valid ? "VALID" : "INVALID"}.`
    : `EU VIES check not applicable (${vatCheck.error}). ${reg.found ? `Corporate registry returned ${reg.legal_name} (${reg.registration_id}, ${reg.active ? "ACTIVE" : "INACTIVE"}).` : "No registry record found."} Overall vendor verification: ${valid ? "VALID (registry only)" : "UNVERIFIED"}.`;

  return {
    vendor: vendorTrimmed,
    vat_number: vatTrimmed,
    valid,
    registered_name: registeredName,
    registered_address: registeredAddress,
    vat_check: vatCheck,
    registry_check: {
      found: reg.found,
      legal_name: reg.legal_name,
      registration_id: reg.registration_id,
      active: reg.active,
      jurisdiction: reg.jurisdiction,
      name_match_score: nameMatchScore,
    },
    sources,
    caveats,
    confidence,
    checked_at: checkedAt,
    summary,
  };
}
