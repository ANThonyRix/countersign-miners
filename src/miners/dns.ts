import { fetchJson } from "../lib/http.ts";

export interface DnsRecordEntry {
  name: string;
  type: number;
  type_name: string;
  ttl: number;
  data: string;
}

export interface DnsLookupResult {
  name: string;
  record_type: string;
  has_record: boolean;
  dns_status: number;
  dns_status_name: string;
  records: DnsRecordEntry[];
  resolvers_agreed: boolean;
  answer: string;
  sources: string[];
  confidence: number;
  checked_at: string;
}

export interface EmailSecurityResult {
  domain: string;
  record_type: string;
  lookup_ok: boolean;
  dns_status: number;
  dns_status_name: string;
  records: string[];
  mx_records: string[];
  spf: { present: boolean; record: string | null; policy: string | null };
  dmarc: { present: boolean; record: string | null; policy: string | null };
  posture: "strong" | "moderate" | "weak" | "unverified";
  answer: string;
  sources: string[];
  confidence: number;
  checked_at: string;
}

interface DohResponse {
  Status: number;
  TC?: boolean;
  RD?: boolean;
  RA?: boolean;
  AD?: boolean;
  Answer?: Array<{ name: string; type: number; TTL: number; data: string }>;
}

const DNS_TYPE_TO_NUM: Record<string, number> = {
  A: 1,
  NS: 2,
  CNAME: 5,
  SOA: 6,
  PTR: 12,
  MX: 15,
  TXT: 16,
  AAAA: 28,
  SRV: 33,
  CAA: 257,
};

const DNS_NUM_TO_TYPE: Record<number, string> = Object.fromEntries(
  Object.entries(DNS_TYPE_TO_NUM).map(([k, v]) => [v, k]),
);

const DNS_RCODE_NAMES: Record<number, string> = {
  0: "NOERROR",
  1: "FORMERR",
  2: "SERVFAIL",
  3: "NXDOMAIN",
  4: "NOTIMP",
  5: "REFUSED",
};

export function sanitizeDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^mailto:/i, "")
    .replace(/^[^@\s]+@/, "")
    .split(/[/?#\s]/)[0]!
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "")
    .toLowerCase();
}

export function sanitizeRecordType(raw: string, fallback = "A"): string {
  const upper = raw.trim().toUpperCase();
  return DNS_TYPE_TO_NUM[upper] ? upper : fallback;
}

async function queryDoh(domain: string, recordType: string): Promise<{
  primary: DohResponse | null;
  secondary: DohResponse | null;
  sources: string[];
}> {
  const qName = encodeURIComponent(domain);
  const qType = encodeURIComponent(recordType);

  const [cfRes, googleRes] = await Promise.all([
    fetchJson<DohResponse>(`https://cloudflare-dns.com/dns-query?name=${qName}&type=${qType}`, {
      headers: { accept: "application/dns-json" },
      timeoutMs: 6_000,
      cacheTtlMs: 60_000,
    }),
    fetchJson<DohResponse>(`https://dns.google/resolve?name=${qName}&type=${qType}`, {
      timeoutMs: 6_000,
      cacheTtlMs: 60_000,
    }),
  ]);

  const sources: string[] = [];
  if (cfRes.ok && cfRes.data) sources.push("Cloudflare DoH (1.1.1.1)");
  if (googleRes.ok && googleRes.data) sources.push("Google Public DNS DoH (8.8.8.8)");

  const primary = cfRes.ok && cfRes.data ? cfRes.data : googleRes.ok && googleRes.data ? googleRes.data : null;
  const secondary = cfRes.ok && cfRes.data && googleRes.ok && googleRes.data ? googleRes.data : null;

  return { primary, secondary, sources };
}

function extractMatchingRecords(res: DohResponse | null, recordType: string): DnsRecordEntry[] {
  if (!res || res.Status !== 0 || !Array.isArray(res.Answer)) return [];
  const wantedNum = DNS_TYPE_TO_NUM[recordType];
  const exact = res.Answer.filter((a) => !wantedNum || a.type === wantedNum);
  const chosen = exact.length > 0 ? exact : recordType === "CNAME" ? [] : res.Answer;
  return chosen.map((a) => ({
    name: a.name.replace(/\.$/, ""),
    type: a.type,
    type_name: DNS_NUM_TO_TYPE[a.type] ?? String(a.type),
    ttl: a.TTL,
    data: a.data.replace(/^"|"$/g, ""),
  }));
}

export async function lookupDnsRecord(rawName: string, rawType = "A"): Promise<DnsLookupResult> {
  const name = sanitizeDomain(rawName);
  const recordType = sanitizeRecordType(rawType, "A");
  const checkedAt = new Date().toISOString();

  const { primary, secondary, sources } = await queryDoh(name, recordType);
  if (!primary) {
    return {
      name,
      record_type: recordType,
      has_record: false,
      dns_status: 2,
      dns_status_name: "SERVFAIL",
      records: [],
      resolvers_agreed: false,
      answer: `Authoritative DNS lookup for ${name} (${recordType}) failed across Cloudflare and Google DoH resolvers.`,
      sources,
      confidence: 0.2,
      checked_at: checkedAt,
    };
  }

  const records = extractMatchingRecords(primary, recordType);
  const hasRecord = primary.Status === 0 && records.length > 0;
  const secHasRecord = secondary ? secondary.Status === 0 && extractMatchingRecords(secondary, recordType).length > 0 : hasRecord;
  const resolversAgreed = primary.Status === (secondary?.Status ?? primary.Status) && hasRecord === secHasRecord;
  const statusName = DNS_RCODE_NAMES[primary.Status] ?? `RCODE_${primary.Status}`;

  const preview = records.slice(0, 5).map((r) => `${r.data} (TTL ${r.ttl}s)`).join("; ");
  const answer = hasRecord
    ? `DNS ${recordType} lookup for ${name} returned ${records.length} record(s) (status ${statusName}, has_record: true): ${preview}. Verified via ${sources.join(" & ")}.`
    : `DNS ${recordType} lookup for ${name} returned no ${recordType} records (status ${statusName}, has_record: false). Verified via ${sources.join(" & ")}.`;

  return {
    name,
    record_type: recordType,
    has_record: hasRecord,
    dns_status: primary.Status,
    dns_status_name: statusName,
    records,
    resolvers_agreed: resolversAgreed,
    answer,
    sources,
    confidence: resolversAgreed ? 0.99 : 0.85,
    checked_at: checkedAt,
  };
}

export async function auditEmailSecurity(rawDomain: string, rawRecordType = "MX"): Promise<EmailSecurityResult> {
  const domain = sanitizeDomain(rawDomain);
  const recordType = sanitizeRecordType(rawRecordType, "MX");
  const checkedAt = new Date().toISOString();

  const [requested, mxQ, txtQ, dmarcQ] = await Promise.all([
    queryDoh(domain, recordType),
    recordType === "MX" ? Promise.resolve(null) : queryDoh(domain, "MX"),
    recordType === "TXT" ? Promise.resolve(null) : queryDoh(domain, "TXT"),
    queryDoh(`_dmarc.${domain}`, "TXT"),
  ]);

  const effectiveMx = mxQ ?? requested;
  const effectiveTxt = txtQ ?? requested;
  const sources = [...new Set([...requested.sources, ...dmarcQ.sources])];

  const dnsStatus = requested.primary?.Status ?? 2;
  const statusName = DNS_RCODE_NAMES[dnsStatus] ?? `RCODE_${dnsStatus}`;
  const lookupOk = dnsStatus === 0;

  const requestedRecords = extractMatchingRecords(requested.primary, recordType).map((r) => r.data);
  const mxRecords = extractMatchingRecords(effectiveMx.primary, "MX").map((r) => r.data);
  const txtRecords = extractMatchingRecords(effectiveTxt.primary, "TXT").map((r) => r.data);
  const dmarcRecords = extractMatchingRecords(dmarcQ.primary, "TXT").map((r) => r.data);

  const spfRaw = txtRecords.find((t) => /^v=spf1\b/i.test(t.trim())) ?? null;
  const spfPolicyMatch = spfRaw?.match(/([~+\-?])all\b/i);
  const spfPolicy = spfPolicyMatch ? `${spfPolicyMatch[1]}all` : spfRaw ? "custom" : null;

  const dmarcRaw = dmarcRecords.find((t) => /^v=DMARC1\b/i.test(t.trim())) ?? null;
  const dmarcPolicyMatch = dmarcRaw?.match(/\bp=(reject|quarantine|none)\b/i);
  const dmarcPolicy = dmarcPolicyMatch ? dmarcPolicyMatch[1]!.toLowerCase() : null;

  let posture: EmailSecurityResult["posture"] = "unverified";
  if (lookupOk) {
    if (spfRaw && (dmarcPolicy === "reject" || dmarcPolicy === "quarantine")) {
      posture = "strong";
    } else if (spfRaw || dmarcRaw) {
      posture = "moderate";
    } else {
      posture = "weak";
    }
  }

  const answer =
    `DNS ${recordType} lookup for ${domain}: ${lookupOk ? "succeeded (NOERROR, lookup_ok: true)" : `failed (${statusName}, lookup_ok: false)`}` +
    `${requestedRecords.length > 0 ? ` with ${requestedRecords.length} ${recordType} record(s)` : ""}. ` +
    `Mail authentication audit — MX: ${mxRecords.length > 0 ? mxRecords.slice(0, 3).join(", ") : "none"}; ` +
    `SPF: ${spfRaw ? `present (${spfPolicy})` : "missing"}; ` +
    `DMARC: ${dmarcRaw ? `present (p=${dmarcPolicy ?? "unknown"})` : "missing"}; ` +
    `overall posture: ${posture}. Verified via ${sources.join(" & ") || "DoH"}.`;

  return {
    domain,
    record_type: recordType,
    lookup_ok: lookupOk,
    dns_status: dnsStatus,
    dns_status_name: statusName,
    records: requestedRecords,
    mx_records: mxRecords,
    spf: { present: Boolean(spfRaw), record: spfRaw, policy: spfPolicy },
    dmarc: { present: Boolean(dmarcRaw), record: dmarcRaw, policy: dmarcPolicy },
    posture,
    answer,
    sources,
    confidence: requested.primary ? 0.98 : 0.25,
    checked_at: checkedAt,
  };
}
