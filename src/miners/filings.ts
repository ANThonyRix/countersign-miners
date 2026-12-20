import { fetchJson } from "../lib/http.ts";

export interface FilingItem {
  regulator: "SEC EDGAR" | "US FDA";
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
  resolved_issuer: string | null;
  cik: string | null;
  regulator: string;
  filing_count: number;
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

interface SecSubmissionsResponse {
  cik?: string;
  name?: string;
  tickers?: string[];
  filings?: {
    recent?: {
      accessionNumber?: string[];
      filingDate?: string[];
      acceptanceDateTime?: string[];
      form?: string[];
      primaryDocument?: string[];
      primaryDocDescription?: string[];
    };
  };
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

const PRIORITY_FORMS = new Set([
  "10-K",
  "10-K/A",
  "10-Q",
  "10-Q/A",
  "8-K",
  "8-K/A",
  "20-F",
  "6-K",
  "DEF 14A",
  "S-1",
  "S-3",
  "SC 13D",
  "SC 13G",
  "424B2",
]);

function normalizeEntity(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b(inc|corp|corporation|co|company|ltd|limited|plc|ag|se|nv|sa|llc|holdings|group|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function computePeriodCutoff(period: string, now = new Date()): { startDate: string; endDate: string } {
  const endDate = now.toISOString().slice(0, 10);
  const p = period.toLowerCase().trim();

  const yearMatch = p.match(/\b(20\d{2})\b/);
  if (yearMatch && !/last|past|month|day|week/.test(p)) {
    const y = Number(yearMatch[1]);
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }

  const daysMatch = p.match(/(\d+)\s*day/);
  if (daysMatch) {
    const d = new Date(now.getTime() - Number(daysMatch[1]) * 86_400_000);
    return { startDate: d.toISOString().slice(0, 10), endDate };
  }

  const monthsMatch = p.match(/(\d+)\s*month/);
  if (monthsMatch) {
    const d = new Date(now);
    d.setUTCMonth(d.getUTCMonth() - Number(monthsMatch[1]));
    return { startDate: d.toISOString().slice(0, 10), endDate };
  }

  const yearsMatch = p.match(/(\d+)\s*year/);
  if (yearsMatch) {
    const d = new Date(now);
    d.setUTCFullYear(d.getUTCFullYear() - Number(yearsMatch[1]));
    return { startDate: d.toISOString().slice(0, 10), endDate };
  }

  if (/\bytd\b|year to date/i.test(p)) {
    return { startDate: `${now.getUTCFullYear()}-01-01`, endDate };
  }

  // Default: last 12 months
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return { startDate: d.toISOString().slice(0, 10), endDate };
}

function formatFdaDate(raw?: string): string {
  if (!raw || !/^\d{8}$/.test(raw)) return raw ?? "unknown";
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

async function resolveSecCompany(entity: string): Promise<SecTickerEntry | null> {
  const res = await fetchJson<Record<string, SecTickerEntry>>(
    "https://www.sec.gov/files/company_tickers.json",
    { headers: SEC_HEADERS, timeoutMs: 10_000, cacheTtlMs: 12 * 60 * 60_000 },
  );
  if (!res.ok || !res.data) return null;

  const entries = Object.values(res.data);
  const rawUpper = entity.trim().toUpperCase();
  const norm = normalizeEntity(entity);

  // 1. Exact ticker match
  const tickerHit = entries.find((e) => e.ticker.toUpperCase() === rawUpper);
  if (tickerHit) return tickerHit;

  // 2. Exact normalized title match
  const exactHit = entries.find((e) => normalizeEntity(e.title) === norm);
  if (exactHit) return exactHit;

  // 3. Prefix or full token overlap match
  const queryTokens = norm.split(" ").filter((t) => t.length >= 2);
  let best: { entry: SecTickerEntry; score: number } | null = null;
  for (const e of entries) {
    const eNorm = normalizeEntity(e.title);
    if (!eNorm) continue;
    let score = 0;
    if (eNorm.startsWith(norm) && norm.length >= 3) {
      score = 0.92;
    } else if (queryTokens.length > 0) {
      const eTokens = new Set(eNorm.split(" "));
      const hits = queryTokens.filter((t) => eTokens.has(t)).length;
      if (hits === queryTokens.length) {
        score = 0.75 + (hits / Math.max(eTokens.size, 1)) * 0.2;
      }
    }
    if (score > (best?.score ?? 0.7)) {
      best = { entry: e, score };
    }
  }
  return best?.entry ?? null;
}

export async function monitorRegulatoryFilings(
  rawEntity: string,
  rawPeriod = "last 12 months",
): Promise<RegulatoryFilingMonitorResult> {
  const entity = rawEntity.trim();
  const period = rawPeriod.trim() || "last 12 months";
  const checkedAt = new Date().toISOString();
  const { startDate, endDate } = computePeriodCutoff(period);

  const items: FilingItem[] = [];
  const sources: string[] = [];
  let resolvedIssuer: string | null = null;
  let cikPadded: string | null = null;

  // 1. Try SEC EDGAR official company submissions
  const secMatch = await resolveSecCompany(entity);
  if (secMatch) {
    resolvedIssuer = `${secMatch.title} (${secMatch.ticker})`;
    cikPadded = String(secMatch.cik_str).padStart(10, "0");
    const subUrl = `https://data.sec.gov/submissions/CIK${cikPadded}.json`;
    const subRes = await fetchJson<SecSubmissionsResponse>(subUrl, {
      headers: SEC_HEADERS,
      timeoutMs: 10_000,
      cacheTtlMs: 10 * 60_000,
    });
    if (subRes.ok && subRes.data?.filings?.recent) {
      sources.push("US SEC EDGAR Submissions API (data.sec.gov)");
      const rec = subRes.data.filings.recent;
      const count = rec.accessionNumber?.length ?? 0;
      const priorityItems: FilingItem[] = [];
      const otherItems: FilingItem[] = [];

      for (let i = 0; i < count; i++) {
        const filedDate = rec.filingDate?.[i] ?? "";
        if (!filedDate || filedDate < startDate || filedDate > endDate) continue;
        const form = rec.form?.[i] ?? "FILING";
        const acc = rec.accessionNumber?.[i] ?? "";
        const doc = rec.primaryDocument?.[i] ?? "";
        const desc = rec.primaryDocDescription?.[i]?.trim() || form;
        const accNoDashes = acc.replace(/-/g, "");
        const url = acc && doc
          ? `https://www.sec.gov/Archives/edgar/data/${secMatch.cik_str}/${accNoDashes}/${doc}`
          : `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cikPadded}&type=${encodeURIComponent(form)}`;

        const item: FilingItem = {
          regulator: "SEC EDGAR",
          form,
          title: `${secMatch.title} Form ${form} (${desc}) — filed ${filedDate}, accession ${acc}`,
          filed_date: filedDate,
          accepted_at: rec.acceptanceDateTime?.[i] ?? null,
          accession_or_id: acc,
          url,
        };
        if (PRIORITY_FORMS.has(form)) {
          priorityItems.push(item);
        } else {
          otherItems.push(item);
        }
      }

      const chosen = priorityItems.length > 0 ? priorityItems : otherItems;
      items.push(...chosen.slice(0, 12));
    }
  }

  // 2. If no SEC issuer found (or query looks like a drug/medical product/recall), query OpenFDA
  const looksFda = !secMatch || /\b(fda|drug|recall|label|tablet|capsule|injection|vaccine|mg|pharm|medicine|insulin|metformin|ozempic|semaglutide|ibuprofen|aspirin)\b/i.test(entity);
  if (looksFda) {
    const cleanQ = entity.replace(/[^a-zA-Z0-9\s-]/g, " ").trim();
    const encodedQ = encodeURIComponent(cleanQ);
    const [labelRes, enfRes] = await Promise.all([
      fetchJson<OpenFdaLabelResponse>(
        `https://api.fda.gov/drug/label.json?search=openfda.brand_name:"${encodedQ}"+openfda.generic_name:"${encodedQ}"&limit=5`,
        { timeoutMs: 8_000, cacheTtlMs: 15 * 60_000 },
      ),
      fetchJson<OpenFdaEnforcementResponse>(
        `https://api.fda.gov/drug/enforcement.json?search=product_description:"${encodedQ}"+recalling_firm:"${encodedQ}"&limit=5`,
        { timeoutMs: 8_000, cacheTtlMs: 15 * 60_000 },
      ),
    ]);

    if (labelRes.ok && labelRes.data?.results?.length) {
      sources.push("US FDA OpenFDA Drug Labeling API (api.fda.gov)");
      for (const r of labelRes.data.results) {
        const brand = r.openfda?.brand_name?.[0] ?? entity;
        const generic = r.openfda?.generic_name?.[0];
        const mfr = r.openfda?.manufacturer_name?.[0];
        const appNo = r.openfda?.application_number?.[0] ?? r.set_id ?? r.id ?? "FDA-LABEL";
        const effDate = formatFdaDate(r.effective_time);
        const setId = r.set_id ?? r.id ?? "";
        items.push({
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
        const recallNo = r.recall_number ?? "FDA-RECALL";
        items.push({
          regulator: "US FDA",
          form: `FDA Recall (${r.classification ?? "Enforcement"})`,
          title: `US FDA Recall ${recallNo} (${r.classification ?? "Class N/A"}, ${r.status ?? "Active"}) — ${r.recalling_firm ?? entity}, reported ${date}: ${(r.reason_for_recall ?? "").slice(0, 110)}`,
          filed_date: date,
          accepted_at: null,
          accession_or_id: recallNo,
          url: `https://api.fda.gov/drug/enforcement.json?search=recall_number:"${encodeURIComponent(recallNo)}"`,
        });
      }
    }
  }

  // Sort newest first
  items.sort((a, b) => b.filed_date.localeCompare(a.filed_date));

  const filings = items.map((i) => i.title);
  const urls = items.map((i) => i.url);
  const regulator = [...new Set(items.map((i) => i.regulator))].join(" + ") || (secMatch ? "SEC EDGAR" : "SEC EDGAR / US FDA");

  let answer: string;
  if (items.length === 0) {
    answer = `No matching statutory filings were found for "${entity}" in period "${period}" (${startDate} to ${endDate}) across SEC EDGAR and US OpenFDA.${resolvedIssuer ? ` Resolved issuer: ${resolvedIssuer} (CIK ${cikPadded}).` : " Issuer was not matched in SEC EDGAR company_tickers.json or OpenFDA."}`;
  } else {
    const topPreview = items
      .slice(0, 5)
      .map((i) => `${i.form} on ${i.filed_date} (${i.accession_or_id}, ${i.url})`)
      .join("; ");
    answer = `Found ${items.length} official regulatory filing(s) for ${resolvedIssuer ?? entity}${cikPadded ? ` (CIK ${cikPadded})` : ""} covering ${period} (${startDate} to ${endDate}) via ${regulator}. Newest filings: ${topPreview}.`;
  }

  return {
    entity,
    period,
    resolved_issuer: resolvedIssuer,
    cik: cikPadded,
    regulator,
    filing_count: items.length,
    filings,
    urls,
    items,
    answer,
    sources,
    confidence: items.length > 0 ? 0.96 : 0.55,
    checked_at: checkedAt,
  };
}
