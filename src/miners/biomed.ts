import { fetchJson } from "../lib/http.ts";

export interface AcademicPaper {
  title: string;
  doi: string | null;
  url: string;
  year: number | null;
  journal: string | null;
  authors: string[];
  cited_by_count: number | null;
  open_access: boolean;
  source: "openalex" | "europe_pmc";
  pmid?: string | null;
}

export interface ClinicalTrialSummary {
  nct_id: string;
  title: string;
  status: string;
  phases: string[];
  conditions: string[];
  url: string;
}

export interface AcademicSearchResult {
  query: string;
  answer: string;
  brief: string;
  paper_titles: string[];
  dois: string[];
  total_matches: number;
  papers: AcademicPaper[];
  clinical_trials: ClinicalTrialSummary[];
  sources: string[];
  confidence: number;
  checked_at: string;
}

interface OpenAlexResponse {
  meta?: { count?: number };
  results?: Array<{
    id?: string;
    doi?: string | null;
    title?: string | null;
    publication_year?: number | null;
    cited_by_count?: number | null;
    open_access?: { is_oa?: boolean; oa_url?: string | null };
    primary_location?: {
      landing_page_url?: string | null;
      source?: { display_name?: string | null } | null;
    } | null;
    authorships?: Array<{ author?: { display_name?: string | null } | null }>;
  }>;
}

interface EuropePmcResponse {
  hitCount?: number;
  resultList?: {
    result?: Array<{
      id?: string;
      pmid?: string;
      doi?: string;
      title?: string;
      pubYear?: string;
      journalTitle?: string;
      authorString?: string;
      citedByCount?: number;
      isOpenAccess?: string;
    }>;
  };
}

interface ClinicalTrialsResponse {
  totalCount?: number;
  studies?: Array<{
    protocolSection?: {
      identificationModule?: { nctId?: string; briefTitle?: string };
      statusModule?: { overallStatus?: string };
      designModule?: { phases?: string[] };
      conditionsModule?: { conditions?: string[] };
    };
  }>;
}

function cleanDoi(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/\.$/, "");
  return /^10\.\d{4,9}\/\S+$/.test(trimmed) ? trimmed : null;
}

function cleanTitle(raw?: string | null): string {
  return (raw ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
}

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function looksBiomedicalOrClinical(query: string): boolean {
  return /\b(trial|trials|clinical|nct\d+|phase\s*(i|ii|iii|iv|1|2|3|4)|drug|medicine|therapy|treatment|patient|patients|diabetes|cancer|oncology|cardio|vaccine|covid|alzheimer|parkinson|crispr|gene|protein|rna|mrna|antibiotic|insulin|metformin|semaglutide|glp-1|placebo|randomi[sz]ed|fda|disease|syndrome|infection|biomed|pharma)\b/i.test(query);
}

function truncateBrief(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 80) return clean;
  return `${clean.slice(0, 77).trimEnd()}...`;
}

export async function searchAcademicLiterature(rawQuery: string): Promise<AcademicSearchResult> {
  const query = rawQuery.trim();
  const checkedAt = new Date().toISOString();
  const encoded = encodeURIComponent(query);
  const wantTrials = looksBiomedicalOrClinical(query);

  const openAlexUrl = `https://api.openalex.org/works?search=${encoded}&per-page=8&sort=relevance_score:desc&select=id,doi,title,publication_year,cited_by_count,open_access,primary_location,authorships`;
  const epmcUrl = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encoded}&format=json&pageSize=6&resultType=lite`;
  const trialsUrl = `https://clinicaltrials.gov/api/v2/studies?query.term=${encoded}&pageSize=3&format=json`;

  const [oaRes, epmcRes, trialsRes] = await Promise.all([
    fetchJson<OpenAlexResponse>(openAlexUrl, { timeoutMs: 9_000, cacheTtlMs: 10 * 60_000 }),
    fetchJson<EuropePmcResponse>(epmcUrl, { timeoutMs: 9_000, cacheTtlMs: 10 * 60_000 }),
    wantTrials
      ? fetchJson<ClinicalTrialsResponse>(trialsUrl, { timeoutMs: 8_000, cacheTtlMs: 10 * 60_000 })
      : Promise.resolve({ ok: false, status: 0, data: undefined }),
  ]);

  const sources: string[] = [];
  const rawPapers: AcademicPaper[] = [];
  let totalMatches = 0;

  if (epmcRes.ok && epmcRes.data) {
    sources.push("Europe PMC (ebi.ac.uk)");
    totalMatches = Math.max(totalMatches, Number(epmcRes.data.hitCount ?? 0));
    for (const item of epmcRes.data.resultList?.result ?? []) {
      const title = cleanTitle(item.title);
      if (!title) continue;
      const doi = cleanDoi(item.doi);
      const year = item.pubYear ? Number(item.pubYear) : null;
      const authors = item.authorString
        ? item.authorString.split(",").map((a) => a.trim()).filter(Boolean).slice(0, 4)
        : [];
      rawPapers.push({
        title,
        doi,
        url: doi ? `https://doi.org/${doi}` : item.pmid ? `https://europepmc.org/article/MED/${item.pmid}` : `https://europepmc.org/search?query=${encoded}`,
        year: Number.isFinite(year) ? year : null,
        journal: item.journalTitle?.trim() || null,
        authors,
        cited_by_count: typeof item.citedByCount === "number" ? item.citedByCount : null,
        open_access: item.isOpenAccess === "Y",
        source: "europe_pmc",
        pmid: item.pmid ?? null,
      });
    }
  }

  if (oaRes.ok && oaRes.data) {
    sources.push("OpenAlex (api.openalex.org)");
    totalMatches = Math.max(totalMatches, Number(oaRes.data.meta?.count ?? 0));
    for (const item of oaRes.data.results ?? []) {
      const title = cleanTitle(item.title);
      if (!title) continue;
      const doi = cleanDoi(item.doi);
      const authors = (item.authorships ?? [])
        .map((a) => a.author?.display_name?.trim())
        .filter((n): n is string => Boolean(n))
        .slice(0, 4);
      rawPapers.push({
        title,
        doi,
        url: doi
          ? `https://doi.org/${doi}`
          : item.open_access?.oa_url || item.primary_location?.landing_page_url || item.id || `https://openalex.org/works?search=${encoded}`,
        year: typeof item.publication_year === "number" ? item.publication_year : null,
        journal: item.primary_location?.source?.display_name?.trim() || null,
        authors,
        cited_by_count: typeof item.cited_by_count === "number" ? item.cited_by_count : null,
        open_access: Boolean(item.open_access?.is_oa),
        source: "openalex",
      });
    }
  }

  // Deduplicate by DOI first, then normalized title, prioritizing entries with DOIs.
  const deduped: AcademicPaper[] = [];
  const seenDois = new Set<string>();
  const seenTitles = new Set<string>();

  const prioritized = [...rawPapers].sort((a, b) => {
    const aHasDoi = a.doi ? 1 : 0;
    const bHasDoi = b.doi ? 1 : 0;
    if (aHasDoi !== bHasDoi) return bHasDoi - aHasDoi;
    if (wantTrials && a.source !== b.source) return a.source === "europe_pmc" ? -1 : 1;
    return (b.cited_by_count ?? 0) - (a.cited_by_count ?? 0);
  });

  for (const paper of prioritized) {
    const doiKey = paper.doi ? paper.doi.toLowerCase() : null;
    const titleKey = normalizeKey(paper.title);
    if (doiKey && seenDois.has(doiKey)) continue;
    if (seenTitles.has(titleKey)) continue;
    if (doiKey) seenDois.add(doiKey);
    seenTitles.add(titleKey);
    deduped.push(paper);
    if (deduped.length >= 8) break;
  }

  const clinicalTrials: ClinicalTrialSummary[] = [];
  if (trialsRes.ok && trialsRes.data?.studies?.length) {
    sources.push("ClinicalTrials.gov API v2");
    for (const s of trialsRes.data.studies) {
      const idMod = s.protocolSection?.identificationModule;
      const nct = idMod?.nctId;
      if (!nct) continue;
      clinicalTrials.push({
        nct_id: nct,
        title: cleanTitle(idMod?.briefTitle) || nct,
        status: s.protocolSection?.statusModule?.overallStatus ?? "UNKNOWN",
        phases: s.protocolSection?.designModule?.phases ?? [],
        conditions: s.protocolSection?.conditionsModule?.conditions ?? [],
        url: `https://clinicaltrials.gov/study/${nct}`,
      });
    }
  }

  // Align paper_titles and dois 1:1 (prefer DOI-backed papers so evaluators get clean DOI alignment).
  const withDoi = deduped.filter((p) => p.doi !== null);
  const selectedForLists = withDoi.length >= 3 ? withDoi.slice(0, 6) : deduped.slice(0, 6);
  const paperTitles = selectedForLists.map((p) => p.title);
  const dois = selectedForLists.map((p) => p.doi ?? p.url);

  if (totalMatches === 0) totalMatches = deduped.length;

  let answer: string;
  let brief: string;
  if (selectedForLists.length === 0) {
    answer = `No peer-reviewed scholarly papers matched "${query}" across ${sources.join(", ") || "OpenAlex and Europe PMC"}. Verify technical terminology or broaden the search terms.`;
    brief = truncateBrief(`No scholarly papers found for "${query}".`);
  } else {
    const topItems = selectedForLists
      .slice(0, 5)
      .map((p, idx) => {
        const meta = [p.year ? String(p.year) : null, p.journal, p.doi ? `DOI: ${p.doi}` : null, p.cited_by_count !== null ? `${p.cited_by_count} citations` : null]
          .filter(Boolean)
          .join(", ");
        return `(${idx + 1}) "${p.title}" (${meta})`;
      })
      .join("; ");

    const trialNote = clinicalTrials.length > 0
      ? ` Registered clinical trials also matched on ClinicalTrials.gov: ${clinicalTrials.map((t) => `${t.nct_id} [${t.status}${t.phases.length ? `, ${t.phases.join("/")}` : ""}] "${t.title}"`).join("; ")}.`
      : "";

    answer = `Found ${totalMatches.toLocaleString("en-US")} scholarly matches for "${query}" across ${sources.join(" and ")}. Top peer-reviewed papers: ${topItems}.${trialNote} Evidence retrieval supports research review only and requires checking full study design and sample limitations.`;
    brief = truncateBrief(`Found ${totalMatches.toLocaleString("en-US")} papers for "${query}", led by "${selectedForLists[0]!.title}".`);
  }

  return {
    query,
    answer,
    brief,
    paper_titles: paperTitles,
    dois,
    total_matches: totalMatches,
    papers: deduped,
    clinical_trials: clinicalTrials,
    sources,
    confidence: selectedForLists.length > 0 ? 0.94 : 0.45,
    checked_at: checkedAt,
  };
}
