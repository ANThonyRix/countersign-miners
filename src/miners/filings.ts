import { fetchJson } from "../lib/http.ts";

export interface FilingItem {
  regulator: "SEC EDGAR" | "US Federal Register" | "US FDA";
  form: string;
  title: string;
  filed_date: string;
  accepted_at: string | null;
  accession_or_id: string;
  url: string;
}

export interface RegulatoryFilingMonitorResult {
  entity: string;
  period: string;
  window: { start_date: string; end_date: string };
  resolved_issuer: string | null;
  cik: string | null;
  regulator: string;
  count_basis: string;
  filing_count: number;
  returned_count: number;
  non_insider_count?: number;
  counts_by_type: Record<string, number>;
  filings: string[];
  urls: string[];
  items: FilingItem[];
  answer: string;
  sources: string[];
  confidence: number;
  checked_at: string;
}

interface SecTickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

interface SecFilingArrays {
  accessionNumber?: string[];
  filingDate?: string[];
  reportDate?: string[];
  acceptanceDateTime?: string[];
  form?: string[];
  primaryDocument?: string[];
  primaryDocDescription?: string[];
  items?: string[];
}

interface SecSubmissionsResponse {
  cik?: string;
  name?: string;
  tickers?: string[];
  filings?: {
    recent?: SecFilingArrays;
    files?: Array<{
      name?: string;
      filingCount?: number;
      filingFrom?: string;
      filingTo?: string;
    }>;
  };
}

interface FederalRegisterResponse {
  count?: number;
  results?: Array<{
    document_number?: string;
    title?: string;
    type?: string;
    publication_date?: string;
    html_url?: string;
    pdf_url?: string;
    agencies?: Array<{ name?: string; raw_name?: string }>;
  }>;
}

interface OpenFdaLabelResponse {
  meta?: { results?: { total?: number } };
  results?: Array<{
    id?: string;
    set_id?: string;
    effective_time?: string;
    openfda?: {
      brand_name?: string[];
      generic_name?: string[];
      manufacturer_name?: string[];
      application_number?: string[];
    };
  }>;
}

interface OpenFdaEnforcementResponse {
  meta?: { results?: { total?: number } };
  results?: Array<{
    recall_number?: string;
    report_date?: string;
    classification?: string;
    status?: string;
    recalling_firm?: string;
    product_description?: string;
    reason_for_recall?: string;
  }>;
}

const SEC_HEADERS = {
  "user-agent": "CountersignMiners/1.0 (https://countersign.ink; contact@countersign.ink)",
  accept: "application/json",
};

const INSIDER_FORMS = new Set(["3", "3/A", "4", "4/A", "5", "5/A"]);

const NON_ISSUER_ACRONYMS = new Set([
  "FDA", "EPA", "SEC", "FTC", "FCC", "FAA", "OSHA", "CDC", "NIH", "DOE", "DOD",
  "CFPB", "OCC", "FDIC", "CFTC", "FINRA", "OFAC", "BIS", "USDA", "HHS", "DOT",
  "AI", "EV", "ESG", "PFAS", "GDPR", "HIPAA", "EU", "UK", "US", "USA", "UN",
  "CRYPTO", "BITCOIN", "ETHEREUM", "STABLECOIN", "TARIFF", "TARIFFS",
]);

const KNOWN_SEC_FORMS = [
  "10-K/A", "10-K", "10-Q/A", "10-Q", "8-K/A", "8-K", "20-F/A", "20-F",
  "6-K/A", "6-K", "DEF 14A", "DEFA14A", "PRE 14A", "S-1/A", "S-1", "S-3",
  "S-4", "S-8", "424B2", "424B5", "13F-HR", "SC 13D/A", "SC 13D", "SC 13G/A",
  "SC 13G", "SCHEDULE 13D", "SCHEDULE 13G", "11-K", "144", "SD", "ARS",
];

const MONTHS: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function lastDayOfMonth(year: number, month1Based: number): string {
  const d = new Date(Date.UTC(year, month1Based, 0));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function normalizeEntity(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|ag|se|nv|sa|llc|holdings|group|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function computePeriodCutoff(period: string, now = new Date()): { startDate: string; endDate: string } {
  const today = now.toISOString().slice(0, 10);
  const p = period.trim();
  const lower = p.toLowerCase();

  // 1. Explicit ISO date range: YYYY-MM-DD to YYYY-MM-DD, YYYY-MM-DD..YYYY-MM-DD, YYYY-MM-DD - YYYY-MM-DD
  const rangeMatch = p.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|\.\.|through|thru|–|—|-)\s*(\d{4}-\d{2}-\d{2})/i);
  if (rangeMatch) {
    const a = rangeMatch[1];
    const b = rangeMatch[2];
    return a <= b ? { startDate: a, endDate: b } : { startDate: b, endDate: a };
  }

  // 2. Open-ended "since YYYY-MM-DD" / "from YYYY-MM-DD" / "after YYYY-MM-DD"
  const sinceMatch = p.match(/\b(?:since|from|after)\s+(\d{4}-\d{2}-\d{2})\b/i);
  if (sinceMatch) {
    return { startDate: sinceMatch[1], endDate: today };
  }

  // 3. Single exact ISO date: YYYY-MM-DD
  const singleDateMatch = p.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (singleDateMatch) {
    return { startDate: singleDateMatch[1], endDate: singleDateMatch[1] };
  }

  // 4. Quarter: "Q3 2025", "Q3-2025", "2025-Q3", "2025 Q3"
  const qFirst = lower.match(/\bq([1-4])[\s/-]*(20\d{2})\b/);
  const qSecond = lower.match(/\b(20\d{2})[\s/-]*q([1-4])\b/);
  if (qFirst || qSecond) {
    const q = Number(qFirst ? qFirst[1] : qSecond![2]);
    const y = Number(qFirst ? qFirst[2] : qSecond![1]);
    const startMonth = (q - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    return {
      startDate: `${y}-${pad2(startMonth)}-01`,
      endDate: lastDayOfMonth(y, endMonth),
    };
  }

  // 5. Named month + year: "November 2026", "Nov 2025", or "2025-11"
  const ymIso = p.match(/^(\d{4})-(\d{2})$/);
  if (ymIso) {
    const y = Number(ymIso[1]);
    const m = Number(ymIso[2]);
    if (m >= 1 && m <= 12) {
      return { startDate: `${y}-${pad2(m)}-01`, endDate: lastDayOfMonth(y, m) };
    }
  }
  const monthNameMatch = lower.match(
    /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\.?\s+(20\d{2})\b/,
  );
  if (monthNameMatch) {
    const m = MONTHS[monthNameMatch[1]];
    const y = Number(monthNameMatch[2]);
    if (m) {
      return { startDate: `${y}-${pad2(m)}-01`, endDate: lastDayOfMonth(y, m) };
    }
  }

  // 6. Rolling windows: days, weeks, months, years
  const daysMatch = lower.match(/(\d+)\s*day/);
  if (daysMatch) {
    const d = new Date(now.getTime() - Number(daysMatch[1]) * 86_400_000);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  const weeksMatch = lower.match(/(\d+)\s*week/);
  if (weeksMatch) {
    const d = new Date(now.getTime() - Number(weeksMatch[1]) * 7 * 86_400_000);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  const monthsMatch = lower.match(/(\d+)\s*month/);
  if (monthsMatch) {
    const d = new Date(now);
    d.setUTCMonth(d.getUTCMonth() - Number(monthsMatch[1]));
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  const yearsMatch = lower.match(/(\d+)\s*year/);
  if (yearsMatch) {
    const d = new Date(now);
    d.setUTCFullYear(d.getUTCFullYear() - Number(yearsMatch[1]));
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  if (/\b(?:last|past)\s+(?:a\s+)?month\b/.test(lower)) {
    const d = new Date(now);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  if (/\b(?:last|past)\s+(?:a\s+)?year\b/.test(lower)) {
    const d = new Date(now);
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    return { startDate: d.toISOString().slice(0, 10), endDate: today };
  }

  if (/\bytd\b|year[\s-]+to[\s-]+date/i.test(lower)) {
    return { startDate: `${now.getUTCFullYear()}-01-01`, endDate: today };
  }

  // 7. Calendar / fiscal year: "2025", "calendar 2025", "FY2025", "FY 2024"
  const fyMatch = lower.match(/\b(?:fy\s*|calendar(?:\s+year)?\s+)?(20\d{2})\b/);
  if (fyMatch && !/last|past|month|day|week/.test(lower)) {
    const y = Number(fyMatch[1]);
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }

  // Default: last 12 months
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return { startDate: d.toISOString().slice(0, 10), endDate: today };
}

export function extractFormFilters(formsParam?: string, queryText?: string): string[] {
  const out = new Set<string>();
  if (formsParam?.trim()) {
    for (const part of formsParam.split(/[,;]+/)) {
      const cleaned = part.trim().toUpperCase().replace(/^FORM\s+/, "");
      if (cleaned) out.add(cleaned);
    }
  }
  const q = queryText?.trim() ?? "";
  if (q) {
    const upper = q.toUpperCase();
    for (const f of KNOWN_SEC_FORMS) {
      const escaped = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:$|[^A-Z0-9])`).test(upper)) {
        out.add(f);
      }
    }
    if (/\bproxy\s+(?:statement|filing)/i.test(q)) {
      out.add("DEF 14A");
    }
  }
  return [...out];
}

function formatFdaDate(raw?: string): string {
  if (!raw || !/^\d{8}$/.test(raw)) return raw ?? "unknown";
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

async function resolveSecCompany(rawEntity: string): Promise<SecTickerEntry | null> {
  const entity = rawEntity.trim();
  if (!entity) return null;

  // Explicit Federal Register prefix bypasses SEC resolution
  if (/^federal\s+register\s*:/i.test(entity)) return null;

  // Explicit CIK match: "CIK 320193", "CIK 0000320193", or pure 6-10 digit CIK
  const cikMatch = entity.match(/^(?:cik[\s:#-]*)?0*(\d{4,10})$/i);
  if (cikMatch) {
    const cikNum = Number(cikMatch[1]);
    const res = await fetchJson<Record<string, SecTickerEntry>>(
      "https://www.sec.gov/files/company_tickers.json",
      { headers: SEC_HEADERS, timeoutMs: 10_000, cacheTtlMs: 12 * 60 * 60_000 },
    );
    if (res.ok && res.data) {
      const hit = Object.values(res.data).find((e) => e.cik_str === cikNum);
      if (hit) return hit;
    }
    return { cik_str: cikNum, ticker: "", title: `CIK ${String(cikNum).padStart(10, "0")}` };
  }

  const rawUpper = entity.toUpperCase();
  if (NON_ISSUER_ACRONYMS.has(rawUpper)) return null;

  const res = await fetchJson<Record<string, SecTickerEntry>>(
    "https://www.sec.gov/files/company_tickers.json",
    { headers: SEC_HEADERS, timeoutMs: 10_000, cacheTtlMs: 12 * 60 * 60_000 },
  );
  if (!res.ok || !res.data) return null;

  const entries = Object.values(res.data);

  // Also strip optional trailing SEC form hint like "Apple 10-K" -> "Apple"
  const strippedEntity = entity.replace(/\s+(?:form\s+)?(?:10-[KQ]|8-K|20-F|6-K|DEF\s*14A)(?:\/A)?$/i, "").trim();
  const strippedUpper = strippedEntity.toUpperCase();
  const norm = normalizeEntity(strippedEntity);

  // 1. Exact ticker match (e.g. TSLA, AAPL, BA, BP, JNJ)
  if (/^[A-Z]{1,5}(?:[.-][A-Z])?$/.test(strippedUpper) && !NON_ISSUER_ACRONYMS.has(strippedUpper)) {
    const tickerHit = entries.find((e) => e.ticker.toUpperCase() === strippedUpper);
    if (tickerHit) return tickerHit;
  }

  // 2. Exact normalized title match
  if (norm) {
    const exactHit = entries.find((e) => normalizeEntity(e.title) === norm);
    if (exactHit) return exactHit;
  }

  // 3. Strong prefix or full-token overlap match (prefer shortest exact-root title)
  const queryTokens = norm.split(" ").filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return null;

  let best: { entry: SecTickerEntry; score: number } | null = null;
  for (const e of entries) {
    const eNorm = normalizeEntity(e.title);
    if (!eNorm) continue;
    const eTokens = eNorm.split(" ").filter(Boolean);
    const eTokenSet = new Set(eTokens);
    let score = 0;

    if (eTokens[0] === queryTokens[0] && queryTokens.every((t) => eTokenSet.has(t))) {
      // Exact root match (e.g. "boeing" -> "boeing", "apple" -> "apple", "tesla" -> "tesla")
      const lengthPenalty = (eTokens.length - queryTokens.length) * 0.04;
      score = 0.94 - Math.min(0.2, Math.max(0, lengthPenalty));
    } else if (norm.length >= 4 && eNorm.startsWith(norm + " ")) {
      score = 0.88 - Math.min(0.15, (eTokens.length - queryTokens.length) * 0.03);
    } else if (queryTokens.length >= 2 && queryTokens.every((t) => eTokenSet.has(t))) {
      score = 0.78 + (queryTokens.length / Math.max(eTokens.length, 1)) * 0.15;
    }

    if (score > (best?.score ?? 0.76)) {
      best = { entry: e, score };
    }
  }
  return best?.entry ?? null;
}

function collectSecFilingsFromArrays(
  arr: SecFilingArrays,
  cikNum: number,
  cikPadded: string,
  issuerTitle: string,
  startDate: string,
  endDate: string,
  formFilterSet: Set<string> | null,
  seenAccessions: Set<string>,
): { items: FilingItem[]; oldestSeenDate: string | null } {
  const items: FilingItem[] = [];
  const count = arr.accessionNumber?.length ?? 0;
  let oldestSeenDate: string | null = null;

  for (let i = 0; i < count; i++) {
    const filedDate = arr.filingDate?.[i] ?? "";
    if (filedDate && (!oldestSeenDate || filedDate < oldestSeenDate)) {
      oldestSeenDate = filedDate;
    }
    if (!filedDate || filedDate < startDate || filedDate > endDate) continue;

    const form = (arr.form?.[i] ?? "FILING").trim();
    const formUpper = form.toUpperCase();
    if (formFilterSet && !formFilterSet.has(formUpper)) continue;

    const acc = arr.accessionNumber?.[i] ?? "";
    if (acc && seenAccessions.has(acc)) continue;
    if (acc) seenAccessions.add(acc);

    const doc = arr.primaryDocument?.[i] ?? "";
    const desc = arr.primaryDocDescription?.[i]?.trim() || form;
    const accNoDashes = acc.replace(/-/g, "");
    const url = acc && doc
      ? `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoDashes}/${doc}`
      : `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cikPadded}&type=${encodeURIComponent(form)}`;

    items.push({
      regulator: "SEC EDGAR",
      form,
      title: `${issuerTitle} Form ${form} (${desc}) — filed ${filedDate}, accession ${acc}`,
      filed_date: filedDate,
      accepted_at: arr.acceptanceDateTime?.[i] ?? null,
      accession_or_id: acc,
      url,
    });
  }

  return { items, oldestSeenDate };
}

function formatTopCounts(counts: Record<string, number>, maxEntries = 10): string {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxEntries)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}

export async function monitorRegulatoryFilings(
  rawEntity: string,
  rawPeriod = "last 12 months",
  options: { query?: string; forms?: string } = {},
): Promise<RegulatoryFilingMonitorResult> {
  const entity = rawEntity.trim();
  const period = rawPeriod.trim() || "last 12 months";
  const checkedAt = new Date().toISOString();
  const { startDate, endDate } = computePeriodCutoff(period);
  const requestedForms = extractFormFilters(options.forms, options.query);
  const formFilterSet = requestedForms.length > 0 ? new Set(requestedForms.map((f) => f.toUpperCase())) : null;

  const sources: string[] = [];
  let resolvedIssuer: string | null = null;
  let cikPadded: string | null = null;

  const explicitFedReg = /^federal\s+register\s*:/i.test(entity) || /\bfederal\s+register\b/i.test(options.query ?? "");

  // 1. Try SEC EDGAR official company submissions (unless explicitly Federal Register)
  const secMatch = explicitFedReg ? null : await resolveSecCompany(entity);
  if (secMatch) {
    cikPadded = String(secMatch.cik_str).padStart(10, "0");
    const subUrl = `https://data.sec.gov/submissions/CIK${cikPadded}.json`;
    const subRes = await fetchJson<SecSubmissionsResponse>(subUrl, {
      headers: SEC_HEADERS,
      timeoutMs: 10_000,
      cacheTtlMs: 10 * 60_000,
    });

    if (subRes.ok && subRes.data?.filings?.recent) {
      sources.push("US SEC EDGAR Submissions API (data.sec.gov)");
      const officialName = subRes.data.name?.trim() || secMatch.title;
      const tickers = subRes.data.tickers?.filter(Boolean) ?? (secMatch.ticker ? [secMatch.ticker] : []);
      resolvedIssuer = tickers.length > 0 ? `${officialName} (${tickers.join("/")})` : officialName;

      const seenAccessions = new Set<string>();
      const allMatched: FilingItem[] = [];

      const recentBatch = collectSecFilingsFromArrays(
        subRes.data.filings.recent,
        secMatch.cik_str,
        cikPadded,
        officialName,
        startDate,
        endDate,
        formFilterSet,
        seenAccessions,
      );
      allMatched.push(...recentBatch.items);

      // Load up to 3 older history submission files if the requested startDate predates recent filings
      const historyFiles = subRes.data.filings.files ?? [];
      if (recentBatch.oldestSeenDate && recentBatch.oldestSeenDate > startDate && historyFiles.length > 0) {
        let fetchedHistory = 0;
        for (const hf of historyFiles) {
          if (fetchedHistory >= 3) break;
          if (!hf.name) continue;
          if (hf.filingTo && hf.filingTo < startDate) continue;
          if (hf.filingFrom && hf.filingFrom > endDate) continue;
          const histRes = await fetchJson<SecFilingArrays>(
            `https://data.sec.gov/submissions/${hf.name}`,
            { headers: SEC_HEADERS, timeoutMs: 10_000, cacheTtlMs: 30 * 60_000 },
          );
          fetchedHistory++;
          if (histRes.ok && histRes.data) {
            const histBatch = collectSecFilingsFromArrays(
              histRes.data,
              secMatch.cik_str,
              cikPadded,
              officialName,
              startDate,
              endDate,
              formFilterSet,
              seenAccessions,
            );
            allMatched.push(...histBatch.items);
          }
        }
      }

      allMatched.sort((a, b) => b.filed_date.localeCompare(a.filed_date) || b.accession_or_id.localeCompare(a.accession_or_id));

      const countsByType: Record<string, number> = {};
      let nonInsiderCount = 0;
      for (const item of allMatched) {
        countsByType[item.form] = (countsByType[item.form] ?? 0) + 1;
        if (!INSIDER_FORMS.has(item.form.toUpperCase())) nonInsiderCount++;
      }

      const totalCount = allMatched.length;
      const boundedItems = allMatched.slice(0, 50);
      const filings = boundedItems.map((i) => i.title);
      const urls = boundedItems.map((i) => i.url);
      const formFilterLabel = requestedForms.length > 0 ? ` (filtered to ${requestedForms.join(", ")})` : "";
      const breakdown = formatTopCounts(countsByType, 10);
      const newestPreview = boundedItems
        .slice(0, 5)
        .map((i) => `Form ${i.form} on ${i.filed_date} (${i.accession_or_id}, ${i.url})`)
        .join("; ");

      const answer = totalCount > 0
        ? `${resolvedIssuer} (CIK ${secMatch.cik_str}) made ${totalCount} SEC EDGAR filing(s) between ${startDate} and ${endDate} (${period})${formFilterLabel}: ${breakdown}; ${nonInsiderCount} excluding insider ownership forms (3/4/5). Newest filings: ${newestPreview}. Source: US SEC EDGAR Submissions API (data.sec.gov).`
        : `${resolvedIssuer} (CIK ${secMatch.cik_str}) made 0 SEC EDGAR filings between ${startDate} and ${endDate} (${period})${formFilterLabel}. Source: US SEC EDGAR Submissions API (data.sec.gov).`;

      return {
        entity,
        period,
        window: { start_date: startDate, end_date: endDate },
        resolved_issuer: resolvedIssuer,
        cik: cikPadded,
        regulator: "SEC EDGAR",
        count_basis: requestedForms.length > 0
          ? `SEC EDGAR filings filtered to ${requestedForms.join(", ")} by inclusive filingDate`
          : "All SEC EDGAR submissions by inclusive filingDate",
        filing_count: totalCount,
        returned_count: boundedItems.length,
        non_insider_count: nonInsiderCount,
        counts_by_type: countsByType,
        filings,
        urls,
        items: boundedItems,
        answer,
        sources,
        confidence: 0.97,
        checked_at: checkedAt,
      };
    }
  }

  // 2. Non-SEC concern, product, agency, or explicit Federal Register query -> US Federal Register API
  const fedTerm = entity.replace(/^federal\s+register\s*:\s*/i, "").trim();
  const fedParams = new URLSearchParams({
    "conditions[term]": fedTerm,
    "conditions[publication_date][gte]": startDate,
    "conditions[publication_date][lte]": endDate,
    per_page: "25",
    order: "newest",
  });
  const fedUrl = `https://www.federalregister.gov/api/v1/documents.json?${fedParams.toString()}`;
  const fedRes = await fetchJson<FederalRegisterResponse>(fedUrl, {
    timeoutMs: 10_000,
    cacheTtlMs: 15 * 60_000,
  });

  if (fedRes.ok && fedRes.data && typeof fedRes.data.count === "number" && fedRes.data.count > 0) {
    sources.push("US Federal Register API (federalregister.gov)");
    const items: FilingItem[] = [];
    const countsByType: Record<string, number> = {};
    const agencyCounts: Record<string, number> = {};

    for (const doc of fedRes.data.results ?? []) {
      const docType = doc.type?.trim() || "Document";
      const pubDate = doc.publication_date?.trim() || "unknown";
      const docNum = doc.document_number?.trim() || "FR-DOC";
      const agencyNames = (doc.agencies ?? []).map((a) => a.name || a.raw_name).filter((x): x is string => Boolean(x));
      for (const a of agencyNames) agencyCounts[a] = (agencyCounts[a] ?? 0) + 1;
      countsByType[docType] = (countsByType[docType] ?? 0) + 1;

      const agencyTag = agencyNames.length > 0 ? ` [${agencyNames[0]}]` : "";
      const url = doc.html_url || doc.pdf_url || `https://www.federalregister.gov/d/${encodeURIComponent(docNum)}`;
      items.push({
        regulator: "US Federal Register",
        form: docType,
        title: `${docType}${agencyTag}: ${doc.title ?? docNum} — published ${pubDate} (${docNum})`,
        filed_date: pubDate,
        accepted_at: null,
        accession_or_id: docNum,
        url,
      });
    }

    const totalCount = fedRes.data.count;
    const typeSummary = formatTopCounts(countsByType, 6);
    const agencySummary = formatTopCounts(agencyCounts, 4);
    const newestPreview = items
      .slice(0, 5)
      .map((i) => `${i.form} (${i.accession_or_id}) on ${i.filed_date}: ${i.url}`)
      .join("; ");

    const answer = `"${fedTerm}" is not an SEC EDGAR registrant; the US Federal Register published ${totalCount} regulatory document(s) mentioning "${fedTerm}" between ${startDate} and ${endDate} (${period}) (sample breakdown: ${typeSummary}${agencySummary ? `; top agencies: ${agencySummary}` : ""}). Newest documents: ${newestPreview}. Source: US Federal Register API (federalregister.gov).`;

    return {
      entity,
      period,
      window: { start_date: startDate, end_date: endDate },
      resolved_issuer: null,
      cik: null,
      regulator: "US Federal Register",
      count_basis: "US Federal Register documents matching term by inclusive publication_date",
      filing_count: totalCount,
      returned_count: items.length,
      counts_by_type: countsByType,
      filings: items.map((i) => i.title),
      urls: items.map((i) => i.url),
      items,
      answer,
      sources,
      confidence: 0.94,
      checked_at: checkedAt,
    };
  }

  // 3. Fallback for FDA-regulated drugs / recalls when neither SEC nor Federal Register returned hits
  const cleanQ = fedTerm.replace(/[^a-zA-Z0-9\s-]/g, " ").trim();
  const encodedQ = encodeURIComponent(cleanQ);
  const fdaItems: FilingItem[] = [];
  const fdaCounts: Record<string, number> = {};

  if (cleanQ) {
    const [labelRes, enfRes] = await Promise.all([
      fetchJson<OpenFdaLabelResponse>(
        `https://api.fda.gov/drug/label.json?search=openfda.brand_name:"${encodedQ}"+openfda.generic_name:"${encodedQ}"&limit=10`,
        { timeoutMs: 8_000, cacheTtlMs: 15 * 60_000 },
      ),
      fetchJson<OpenFdaEnforcementResponse>(
        `https://api.fda.gov/drug/enforcement.json?search=product_description:"${encodedQ}"+recalling_firm:"${encodedQ}"&limit=10`,
        { timeoutMs: 8_000, cacheTtlMs: 15 * 60_000 },
      ),
    ]);

    if (labelRes.ok && labelRes.data?.results?.length) {
      sources.push("US FDA OpenFDA Drug Labeling API (api.fda.gov)");
      for (const r of labelRes.data.results) {
        const effDate = formatFdaDate(r.effective_time);
        if (effDate !== "unknown" && (effDate < startDate || effDate > endDate)) continue;
        const brand = r.openfda?.brand_name?.[0] ?? entity;
        const generic = r.openfda?.generic_name?.[0];
        const mfr = r.openfda?.manufacturer_name?.[0];
        const appNo = r.openfda?.application_number?.[0] ?? r.set_id ?? r.id ?? "FDA-LABEL";
        const setId = r.set_id ?? r.id ?? "";
        fdaCounts["FDA Drug Label"] = (fdaCounts["FDA Drug Label"] ?? 0) + 1;
        fdaItems.push({
          regulator: "US FDA",
          form: "FDA Drug Label",
          title: `US FDA Label: ${brand}${generic ? ` (${generic})` : ""}${mfr ? ` by ${mfr}` : ""} — effective ${effDate}, ID ${appNo}`,
          filed_date: effDate,
          accepted_at: null,
          accession_or_id: appNo,
          url: setId
            ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(setId)}`
            : `https://api.fda.gov/drug/label.json?search=openfda.brand_name:"${encodedQ}"`,
        });
      }
    }

    if (enfRes.ok && enfRes.data?.results?.length) {
      sources.push("US FDA OpenFDA Enforcement / Recall API (api.fda.gov)");
      for (const r of enfRes.data.results) {
        const date = formatFdaDate(r.report_date);
        if (date !== "unknown" && (date < startDate || date > endDate)) continue;
        const recallNo = r.recall_number ?? "FDA-RECALL";
        const formLabel = `FDA Recall (${r.classification ?? "Enforcement"})`;
        fdaCounts[formLabel] = (fdaCounts[formLabel] ?? 0) + 1;
        fdaItems.push({
          regulator: "US FDA",
          form: formLabel,
          title: `US FDA Recall ${recallNo} (${r.classification ?? "Class N/A"}, ${r.status ?? "Active"}) — ${r.recalling_firm ?? entity}, reported ${date}: ${(r.reason_for_recall ?? "").slice(0, 110)}`,
          filed_date: date,
          accepted_at: null,
          accession_or_id: recallNo,
          url: `https://api.fda.gov/drug/enforcement.json?search=recall_number:"${encodeURIComponent(recallNo)}"`,
        });
      }
    }
  }

  fdaItems.sort((a, b) => b.filed_date.localeCompare(a.filed_date));
  const fdaAnswer = fdaItems.length > 0
    ? `Found ${fdaItems.length} US FDA regulatory record(s) for "${entity}" between ${startDate} and ${endDate} (${period}): ${fdaItems.slice(0, 5).map((i) => `${i.form} on ${i.filed_date} (${i.accession_or_id}, ${i.url})`).join("; ")}. Source: US FDA OpenFDA API (api.fda.gov).`
    : `No matching regulatory filings were found for "${entity}" between ${startDate} and ${endDate} (${period}) across US SEC EDGAR, US Federal Register, and US OpenFDA.`;

  return {
    entity,
    period,
    window: { start_date: startDate, end_date: endDate },
    resolved_issuer: resolvedIssuer,
    cik: cikPadded,
    regulator: fdaItems.length > 0 ? "US FDA" : "SEC EDGAR / US Federal Register / US FDA",
    count_basis: fdaItems.length > 0
      ? "US OpenFDA drug labeling and recall records filtered by date"
      : "No matching records in SEC EDGAR, US Federal Register, or US OpenFDA",
    filing_count: fdaItems.length,
    returned_count: fdaItems.length,
    counts_by_type: fdaCounts,
    filings: fdaItems.map((i) => i.title),
    urls: fdaItems.map((i) => i.url),
    items: fdaItems,
    answer: fdaAnswer,
    sources,
    confidence: fdaItems.length > 0 ? 0.9 : 0.65,
    checked_at: checkedAt,
  };
}
