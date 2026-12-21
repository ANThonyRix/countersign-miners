import { fetchJson } from "../lib/http.ts";
import { normalizePublicUrl, resolveAndGuardPublicHost } from "./uptime.ts";

export interface InfrastructureDependency {
  vendor: string;
  category: "cdn" | "cloud" | "dns" | "email" | "saas" | "security";
  evidence: string;
}

export interface B2bEnrichmentResult {
  company: string;
  legal_name: string | null;
  domain: string;
  lei: string | null;
  employee_count: number | null;
  industry: string;
  headquarters: string;
  country: string | null;
  ticker: string | null;
  website: string | null;
  shared_infrastructure: InfrastructureDependency[];
  detected_saas_vendors: string[];
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

interface WikidataSearchRes {
  search?: Array<{ id?: string; label?: string; description?: string }>;
}

interface WikidataClaimValue {
  mainsnak?: {
    datavalue?: {
      value?: string | { amount?: string; id?: string; text?: string };
    };
  };
}

interface WikidataEntity {
  id?: string;
  labels?: Record<string, { value?: string }>;
  descriptions?: Record<string, { value?: string }>;
  claims?: Record<string, WikidataClaimValue[]>;
}

interface WikidataEntitiesRes {
  entities?: Record<string, WikidataEntity>;
}

interface GleifSearchRes {
  data?: Array<{
    id?: string;
    attributes?: {
      entity?: {
        legalName?: { name?: string };
        status?: string;
        headquartersAddress?: { city?: string; region?: string; country?: string };
      };
    };
  }>;
}

interface DohRes {
  Status: number;
  Answer?: Array<{ data: string }>;
}

interface WikiSummaryRes {
  title?: string;
  description?: string;
  extract?: string;
}

const FINGERPRINT_RULES: Array<{
  vendor: string;
  category: InfrastructureDependency["category"];
  dnsPatterns?: RegExp[];
  headerPatterns?: Array<{ header: string; pattern: RegExp }>;
  htmlPatterns?: RegExp[];
}> = [
  {
    vendor: "Cloudflare",
    category: "cdn",
    dnsPatterns: [/cloudflare\.com/i, /cloudflare-dns/i],
    headerPatterns: [{ header: "server", pattern: /cloudflare/i }, { header: "cf-ray", pattern: /.+/ }],
  },
  {
    vendor: "Akamai",
    category: "cdn",
    dnsPatterns: [/akam\.net/i, /akamai/i, /edgekey\.net/i],
    headerPatterns: [{ header: "server", pattern: /akamai|akamaighost/i }, { header: "x-akamai-transformed", pattern: /.+/ }],
  },
  {
    vendor: "Fastly",
    category: "cdn",
    dnsPatterns: [/fastly\.net/i],
    headerPatterns: [{ header: "x-served-by", pattern: /cache-/i }, { header: "via", pattern: /varnish/i }],
  },
  {
    vendor: "AWS (Route53 / CloudFront)",
    category: "cloud",
    dnsPatterns: [/awsdns-\d+/i, /cloudfront\.net/i, /amazonaws\.com/i],
    headerPatterns: [{ header: "x-amz-cf-id", pattern: /.+/ }, { header: "server", pattern: /cloudfront|amazons3/i }],
  },
  {
    vendor: "Microsoft 365 / Azure",
    category: "cloud",
    dnsPatterns: [/protection\.outlook\.com/i, /spf\.protection\.outlook\.com/i, /azure-dns/i, /ms=/i],
    headerPatterns: [{ header: "x-azure-ref", pattern: /.+/ }],
  },
  {
    vendor: "Google Workspace / Cloud",
    category: "cloud",
    dnsPatterns: [/aspmx\.l\.google\.com/i, /googlemail\.com/i, /_spf\.google\.com/i, /google-site-verification/i],
    headerPatterns: [{ header: "server", pattern: /\bgws\b|\bgfe\b/i }],
  },
  {
    vendor: "Yotpo",
    category: "saas",
    dnsPatterns: [/yotpo/i],
    htmlPatterns: [/staticw2\.yotpo\.com/i, /cdn-widgetsrepository\.yotpo\.com/i, /api\.yotpo\.com/i],
  },
  {
    vendor: "Shopify",
    category: "saas",
    dnsPatterns: [/shops\.myshopify\.com/i],
    headerPatterns: [{ header: "x-shopid", pattern: /.+/ }, { header: "powered-by", pattern: /shopify/i }],
    htmlPatterns: [/cdn\.shopify\.com/i],
  },
  {
    vendor: "Salesforce",
    category: "saas",
    dnsPatterns: [/salesforce\.com/i, /exacttarget\.com/i, /pardot/i],
    htmlPatterns: [/force\.com/i, /salesforce\.com/i],
  },
  {
    vendor: "Proofpoint",
    category: "security",
    dnsPatterns: [/pphosted\.com/i, /proofpoint/i],
  },
  {
    vendor: "Mimecast",
    category: "security",
    dnsPatterns: [/mimecast\.com/i],
  },
  {
    vendor: "Okta",
    category: "security",
    dnsPatterns: [/okta\.com/i],
    htmlPatterns: [/oktacdn\.com/i],
  },
  {
    vendor: "Zendesk",
    category: "saas",
    dnsPatterns: [/zendesk\.com/i],
    htmlPatterns: [/static\.zdassets\.com/i],
  },
  {
    vendor: "Segment",
    category: "saas",
    htmlPatterns: [/cdn\.segment\.com/i],
  },
];

export function pickBestWikidataCandidate(
  searchTerm: string,
  candidates: Array<{ id?: string; label?: string; description?: string }>,
): { id?: string; label?: string; description?: string } | undefined {
  if (!candidates.length) return undefined;
  const qNorm = searchTerm.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);
  let best = candidates[0];
  let bestScore = -1_000;

  for (const c of candidates) {
    const label = (c.label ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const desc = (c.description ?? "").toLowerCase();
    let score = 0;

    if (label === qNorm) score += 100;
    else if (label.includes(qNorm) || qNorm.includes(label)) score += 45;
    for (const t of qTokens) {
      if (label.includes(t)) score += 15;
    }

    if (/(company|corporation|multinational|financial services|retailer|enterprise|supermarket|software|conglomerate|bank\b|banking|telecommunications|manufacturer|airline|insurer|group|provider|inc|ltd)/.test(desc)) {
      score += 25;
    }
    if (/(building|branch|tower|skyscraper|station|street|road|album|song|film|disambiguation|wikimedia|category|template|list of|episode)/.test(desc)) {
      score -= 80;
    }

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function extractDomainHint(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (/^https?:\/\//.test(trimmed)) {
    try {
      return new URL(trimmed).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  }
  if (/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(trimmed)) {
    return trimmed.split("@")[1]!;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(trimmed) && !/\s/.test(trimmed)) {
    return trimmed.replace(/^www\./, "");
  }
  return null;
}

function claimString(entity: WikidataEntity | undefined, prop: string): string | null {
  const claims = entity?.claims?.[prop];
  if (!claims?.length) return null;
  for (const c of claims) {
    const val = c.mainsnak?.datavalue?.value;
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

function claimNumber(entity: WikidataEntity | undefined, prop: string): number | null {
  const claims = entity?.claims?.[prop];
  if (!claims?.length) return null;
  // Prefer the last/most recent claim when multiple employee counts exist
  for (let i = claims.length - 1; i >= 0; i--) {
    const val = claims[i]?.mainsnak?.datavalue?.value;
    if (val && typeof val === "object" && typeof val.amount === "string") {
      const n = Number(val.amount.replace(/^\+/, ""));
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
  }
  return null;
}

function claimEntityId(entity: WikidataEntity | undefined, prop: string): string | null {
  const claims = entity?.claims?.[prop];
  if (!claims?.length) return null;
  const val = claims[0]?.mainsnak?.datavalue?.value;
  if (val && typeof val === "object" && typeof val.id === "string") return val.id;
  return null;
}

async function queryDohStrings(domain: string, type: string): Promise<string[]> {
  const res = await fetchJson<DohRes>(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${encodeURIComponent(type)}`,
    { headers: { accept: "application/dns-json" }, timeoutMs: 4_500, cacheTtlMs: 300_000 },
  );
  if (!res.ok || !res.data || res.data.Status !== 0 || !res.data.Answer) return [];
  return res.data.Answer.map((a) => a.data.replace(/^"|"$/g, ""));
}

export function detectDependenciesFromEvidence(
  dnsRecords: string[],
  headers: Record<string, string>,
  htmlSnippet: string,
): InfrastructureDependency[] {
  const found: InfrastructureDependency[] = [];
  const lowerHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));

  for (const rule of FINGERPRINT_RULES) {
    let evidence: string | null = null;

    if (rule.dnsPatterns) {
      for (const rec of dnsRecords) {
        if (rule.dnsPatterns.some((rx) => rx.test(rec))) {
          evidence = `DNS record: ${rec.slice(0, 90)}`;
          break;
        }
      }
    }
    if (!evidence && rule.headerPatterns) {
      for (const hp of rule.headerPatterns) {
        const hv = lowerHeaders[hp.header];
        if (hv && hp.pattern.test(hv)) {
          evidence = `HTTP header ${hp.header}: ${hv.slice(0, 80)}`;
          break;
        }
      }
    }
    if (!evidence && rule.htmlPatterns && htmlSnippet) {
      for (const rx of rule.htmlPatterns) {
        const m = htmlSnippet.match(rx);
        if (m) {
          evidence = `Public HTML asset reference: ${m[0]}`;
          break;
        }
      }
    }

    if (evidence) {
      found.push({ vendor: rule.vendor, category: rule.category, evidence });
    }
  }

  return found;
}

async function fingerprintDomainDependencies(domain: string): Promise<InfrastructureDependency[]> {
  const [ns, mx, txt] = await Promise.all([
    queryDohStrings(domain, "NS"),
    queryDohStrings(domain, "MX"),
    queryDohStrings(domain, "TXT"),
  ]);
  const allDns = [...ns.map((x) => `NS ${x}`), ...mx.map((x) => `MX ${x}`), ...txt.map((x) => `TXT ${x}`)];

  let headers: Record<string, string> = {};
  let htmlSnippet = "";
  try {
    const parsed = normalizePublicUrl(`https://${domain}`);
    await resolveAndGuardPublicHost(parsed.hostname);
    const res = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      headers: {
        "user-agent": "CountersignEnrich/0.1 (+https://countersign.ink/miners.html)",
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      },
      signal: AbortSignal.timeout(5_000),
    });
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      const cap = 48 * 1024;
      while (total < cap) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const slice = value.byteLength > cap - total ? value.subarray(0, cap - total) : value;
        chunks.push(slice);
        total += slice.byteLength;
        if (total >= cap) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      htmlSnippet = Buffer.concat(chunks).toString("utf8");
    }
  } catch {
    // Non-fatal: DNS evidence alone is still authoritative
  }

  return detectDependenciesFromEvidence(allDns, headers, htmlSnippet);
}

export async function enrichB2bEntity(rawCompany: string): Promise<B2bEnrichmentResult> {
  const checkedAt = new Date().toISOString();
  const input = rawCompany.trim();
  if (!input) {
    throw Object.assign(new Error("Missing required parameter: company"), { status: 400 });
  }

  const domainHint = extractDomainHint(input);
  const searchTerm = domainHint
    ? domainHint.replace(/\.(com|org|net|io|co|gov|edu)(\.[a-z]{2})?$/i, "").replace(/[-_]+/g, " ")
    : input;

  const sources: string[] = [];

  const [wdSearchRes, gleifRes] = await Promise.all([
    fetchJson<WikidataSearchRes>(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(searchTerm)}&language=en&format=json&limit=5`,
      { timeoutMs: 6_000, cacheTtlMs: 3_600_000 },
    ),
    fetchJson<GleifSearchRes>(
      `https://api.gleif.org/api/v1/lei-records?filter[fulltext]=${encodeURIComponent(searchTerm)}&page[size]=5`,
      { timeoutMs: 6_000, cacheTtlMs: 3_600_000 },
    ),
  ]);

  let companyName = input;
  let wdDesc = "";
  let website: string | null = domainHint ? `https://${domainHint}` : null;
  let employeeCount: number | null = null;
  let industry = "";
  let headquarters = "";
  let country: string | null = null;
  let ticker: string | null = null;
  let lei: string | null = null;

  const topCandidate = wdSearchRes.ok
    ? pickBestWikidataCandidate(searchTerm, wdSearchRes.data?.search ?? [])
    : undefined;

  if (topCandidate?.id) {
    sources.push("Wikidata Structured Knowledge Base (wikidata.org)");
    const wdEntityRes = await fetchJson<WikidataEntitiesRes>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(topCandidate.id)}&props=labels|descriptions|claims&languages=en&format=json`,
      { timeoutMs: 6_000, cacheTtlMs: 3_600_000 },
    );
    const ent = wdEntityRes.data?.entities?.[topCandidate.id];
    if (ent) {
      companyName = ent.labels?.en?.value ?? topCandidate.label ?? companyName;
      wdDesc = ent.descriptions?.en?.value ?? topCandidate.description ?? "";
      const officialUrl = claimString(ent, "P856");
      if (officialUrl) website = officialUrl;
      employeeCount = claimNumber(ent, "P1128");
      lei = claimString(ent, "P1278");
      ticker = claimString(ent, "P249");

      const hqId = claimEntityId(ent, "P159");
      const indId = claimEntityId(ent, "P452");
      const countryId = claimEntityId(ent, "P17");
      const linkedIds = [hqId, indId, countryId].filter((x): x is string => Boolean(x));

      if (linkedIds.length > 0) {
        const linkedRes = await fetchJson<WikidataEntitiesRes>(
          `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(linkedIds.join("|"))}&props=labels&languages=en&format=json`,
          { timeoutMs: 5_000, cacheTtlMs: 3_600_000 },
        );
        const ents = linkedRes.data?.entities ?? {};
        const hqLabel = hqId ? ents[hqId]?.labels?.en?.value ?? "" : "";
        const countryLabel = countryId ? ents[countryId]?.labels?.en?.value ?? "" : "";
        const indLabel = indId ? ents[indId]?.labels?.en?.value ?? "" : "";
        if (countryLabel) country = countryLabel;
        if (hqLabel && countryLabel && !hqLabel.toLowerCase().includes(countryLabel.toLowerCase())) {
          headquarters = `${hqLabel}, ${countryLabel}`;
        } else {
          headquarters = hqLabel || countryLabel;
        }
        if (indLabel) industry = indLabel;
      }
    }
  }

  let legalName: string | null = null;
  if (gleifRes.ok && gleifRes.data?.data?.length) {
    const qTokens = searchTerm.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((t) => t.length >= 2);
    const ranked = gleifRes.data.data
      .map((d) => {
        const name = (d.attributes?.entity?.legalName?.name ?? "").toLowerCase();
        const overlap = qTokens.filter((t) => name.includes(t)).length;
        const activeBonus = d.attributes?.entity?.status === "ACTIVE" ? 1 : 0;
        return { d, score: overlap * 10 + activeBonus };
      })
      .sort((a, b) => b.score - a.score);
    const bestGleif = ranked[0];
    if (bestGleif && bestGleif.score >= Math.max(10, Math.ceil(qTokens.length * 0.6) * 10)) {
      sources.push("GLEIF Global LEI Index (api.gleif.org)");
      const active = bestGleif.d;
      lei = lei ?? active.id ?? null;
      legalName = active.attributes?.entity?.legalName?.name ?? null;
      const hqAddr = active.attributes?.entity?.headquartersAddress;
      if (!headquarters && hqAddr) {
        headquarters = [hqAddr.city, hqAddr.region, hqAddr.country].filter(Boolean).join(", ");
      }
      if (!country && hqAddr?.country) country = hqAddr.country;
    }
  }

  if (!industry && wdDesc) {
    industry = wdDesc;
  }

  // Fallback to Wikipedia REST summary if industry or description still sparse
  if (!industry) {
    const wikiRes = await fetchJson<WikiSummaryRes>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(companyName.replace(/\s+/g, "_"))}`,
      { timeoutMs: 5_000, cacheTtlMs: 3_600_000 },
    );
    if (wikiRes.ok && wikiRes.data?.description) {
      sources.push("Wikipedia REST Summary");
      industry = wikiRes.data.description;
    }
  }

  let domain = domainHint ?? "";
  if (!domain && website) {
    try {
      domain = new URL(website).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      domain = "";
    }
  }

  let sharedInfra: InfrastructureDependency[] = [];
  if (domain) {
    sharedInfra = await fingerprintDomainDependencies(domain);
    sources.push("Live DoH DNS & Public HTTP Infrastructure Fingerprint");
  }

  const detectedVendors = sharedInfra.map((d) => d.vendor);
  const answer =
    `${companyName}${legalName && legalName.toLowerCase() !== companyName.toLowerCase() ? ` (legal: ${legalName})` : ""}` +
    `${domain ? ` | Domain: ${domain}` : ""}` +
    `${headquarters ? ` | HQ: ${headquarters}` : ""}` +
    `${industry ? ` | Industry: ${industry}` : ""}` +
    `${employeeCount !== null ? ` | Employees: ${employeeCount.toLocaleString("en-US")}` : ""}` +
    `${lei ? ` | LEI: ${lei}` : ""}` +
    `${detectedVendors.length ? ` | Detected infrastructure/SaaS: ${detectedVendors.join(", ")}` : ""}. ` +
    `Sources: ${sources.join("; ")}.`;

  return {
    company: companyName,
    legal_name: legalName,
    domain,
    lei,
    employee_count: employeeCount,
    industry: industry || "Unverified",
    headquarters: headquarters || "Unverified",
    country,
    ticker,
    website,
    shared_infrastructure: sharedInfra,
    detected_saas_vendors: detectedVendors,
    sources,
    confidence: sources.length >= 2 && (domain || headquarters) ? 0.94 : 0.65,
    checked_at: checkedAt,
    answer,
  };
}
