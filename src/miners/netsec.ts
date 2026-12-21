import tls from "node:tls";
import net from "node:net";
import { fetchJson } from "../lib/http.ts";

export interface SslCertResult {
  host: string;
  port: number;
  certificate_valid: boolean;
  authorization_error: string | null;
  protocol: string | null;
  subject_cn: string;
  issuer: string;
  valid_from: string;
  valid_to: string;
  days_remaining: number | null;
  san_count: number;
  fingerprint256: string;
  checked_at: string;
  confidence: number;
  answer: string;
}

function cleanHostname(raw: string): { host: string; port: number } {
  let s = raw.trim();
  if (/^https?:\/\//i.test(s)) {
    const u = new URL(s);
    return { host: u.hostname, port: u.port ? Number(u.port) : 443 };
  }
  s = s.replace(/\/.*$/, "");
  const m = s.match(/^([^:]+):(\d+)$/);
  if (m) return { host: m[1], port: Number(m[2]) };
  return { host: s, port: 443 };
}

function isPrivateOrLocalHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) return true;
  if (net.isIP(lower)) {
    if (lower.startsWith("127.") || lower.startsWith("10.") || lower.startsWith("192.168.") || lower === "::1") return true;
    const octets = lower.split(".").map(Number);
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 169 && octets[1] === 254) return true;
  }
  return false;
}

export async function verifySslCertificate(rawHost: string, timeoutMs = 8_000): Promise<SslCertResult> {
  const checkedAt = new Date().toISOString();
  const { host, port } = cleanHostname(rawHost);

  if (!host || !/^[a-zA-Z0-9.-]+$/.test(host) || isPrivateOrLocalHost(host)) {
    throw Object.assign(new Error(`Invalid or non-public hostname "${rawHost}"`), { status: 400 });
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw Object.assign(new Error(`Invalid port ${port}`), { status: 400 });
  }

  return await new Promise<SslCertResult>((resolve) => {
    let settled = false;
    const finish = (res: SslCertResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const socket = tls.connect({
      host,
      port,
      servername: net.isIP(host) ? undefined : host,
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });

    socket.setTimeout(timeoutMs);

    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate(false);
      const protocol = socket.getProtocol();
      const authorized = socket.authorized;
      const authError = socket.authorizationError ? String(socket.authorizationError) : null;
      socket.end();

      const validFrom = cert?.valid_from ? new Date(cert.valid_from).toISOString() : "";
      const validTo = cert?.valid_to ? new Date(cert.valid_to).toISOString() : "";
      const daysRemaining = validTo
        ? Math.floor((Date.parse(validTo) - Date.now()) / (24 * 60 * 60 * 1000))
        : null;
      const notExpired = daysRemaining !== null && daysRemaining >= 0;
      const certValid = Boolean(authorized && cert && Object.keys(cert).length > 0 && notExpired);

      const subjectCn = typeof cert?.subject?.CN === "string"
        ? cert.subject.CN
        : Array.isArray(cert?.subject?.CN)
          ? cert.subject.CN[0] ?? ""
          : "";
      const issuerO = typeof cert?.issuer?.O === "string" ? cert.issuer.O : "";
      const issuerCn = typeof cert?.issuer?.CN === "string" ? cert.issuer.CN : "";
      const issuer = [issuerO, issuerCn].filter(Boolean).join(" / ");
      const sanCount = typeof cert?.subjectaltname === "string"
        ? cert.subjectaltname.split(",").map((x) => x.trim()).filter(Boolean).length
        : 0;

      const answer = certValid
        ? `TLS certificate for ${host}:${port} is VALID and trusted (${protocol ?? "TLS"}, issued by ${issuer || "CA"}, expires ${validTo.slice(0, 10)}, ${daysRemaining} days remaining).`
        : `TLS certificate for ${host}:${port} is INVALID (${authError ?? "untrusted or expired"}; issued by ${issuer || "unknown"}, expires ${validTo ? validTo.slice(0, 10) : "unknown"}).`;

      finish({
        host,
        port,
        certificate_valid: certValid,
        authorization_error: authError,
        protocol,
        subject_cn: subjectCn,
        issuer,
        valid_from: validFrom,
        valid_to: validTo,
        days_remaining: daysRemaining,
        san_count: sanCount,
        fingerprint256: cert?.fingerprint256 ?? "",
        checked_at: checkedAt,
        confidence: 0.99,
        answer,
      });
    });

    socket.once("timeout", () => {
      socket.destroy();
      finish({
        host,
        port,
        certificate_valid: false,
        authorization_error: "TLS_HANDSHAKE_TIMEOUT",
        protocol: null,
        subject_cn: "",
        issuer: "",
        valid_from: "",
        valid_to: "",
        days_remaining: null,
        san_count: 0,
        fingerprint256: "",
        checked_at: checkedAt,
        confidence: 0.9,
        answer: `TLS handshake to ${host}:${port} timed out after ${timeoutMs} ms; certificate could not be verified.`,
      });
    });

    socket.once("error", (err: NodeJS.ErrnoException) => {
      socket.destroy();
      finish({
        host,
        port,
        certificate_valid: false,
        authorization_error: err.code ?? err.message,
        protocol: null,
        subject_cn: "",
        issuer: "",
        valid_from: "",
        valid_to: "",
        days_remaining: null,
        san_count: 0,
        fingerprint256: "",
        checked_at: checkedAt,
        confidence: 0.92,
        answer: `TLS verification for ${host}:${port} failed (${err.code ?? err.message}); certificate is not valid or reachable.`,
      });
    });
  });
}

interface NvdResponse {
  vulnerabilities?: Array<{
    cve?: {
      id?: string;
      published?: string;
      lastModified?: string;
      descriptions?: Array<{ lang?: string; value?: string }>;
      metrics?: {
        cvssMetricV40?: Array<{ cvssData?: { baseScore?: number; baseSeverity?: string; vectorString?: string } }>;
        cvssMetricV31?: Array<{ cvssData?: { baseScore?: number; baseSeverity?: string; vectorString?: string } }>;
        cvssMetricV30?: Array<{ cvssData?: { baseScore?: number; baseSeverity?: string; vectorString?: string } }>;
        cvssMetricV2?: Array<{ baseSeverity?: string; cvssData?: { baseScore?: number; vectorString?: string } }>;
      };
      references?: Array<{ url?: string }>;
    };
  }>;
}

interface OsvResponse {
  id?: string;
  summary?: string;
  details?: string;
  published?: string;
  severity?: Array<{ type?: string; score?: string }>;
  references?: Array<{ url?: string }>;
}

interface EpssResponse {
  data?: Array<{ epss?: string; percentile?: string; date?: string }>;
}

interface CisaKevResponse {
  vulnerabilities?: Array<{
    cveID?: string;
    dateAdded?: string;
    dueDate?: string;
    knownRansomwareCampaignUse?: string;
  }>;
}

function severityFromScore(score: number): "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "NONE" {
  if (score >= 9.0) return "CRITICAL";
  if (score >= 7.0) return "HIGH";
  if (score >= 4.0) return "MEDIUM";
  if (score > 0) return "LOW";
  return "NONE";
}

export interface CveLookupResult {
  found: boolean;
  cve_id: string;
  cvss_score: number | null;
  cvss_version: string;
  cvss_vector: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "NONE" | "UNKNOWN";
  description: string;
  published: string;
  references: string[];
  cisa_kev: {
    in_kev: boolean;
    date_added?: string;
    due_date?: string;
    ransomware_use?: string;
  };
  epss?: {
    score: number;
    percentile: number;
    date: string;
  };
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

interface MitreCveMetric {
  cvssV4_0?: { baseScore?: number; baseSeverity?: string; vectorString?: string };
  cvssV3_1?: { baseScore?: number; baseSeverity?: string; vectorString?: string };
  cvssV3_0?: { baseScore?: number; baseSeverity?: string; vectorString?: string };
  cvssV2_0?: { baseScore?: number; vectorString?: string };
}

interface MitreCveResponse {
  cveMetadata?: { cveId?: string; datePublished?: string };
  containers?: {
    cna?: {
      descriptions?: Array<{ lang?: string; value?: string }>;
      metrics?: MitreCveMetric[];
      references?: Array<{ url?: string }>;
    };
    adp?: Array<{
      metrics?: MitreCveMetric[];
      references?: Array<{ url?: string }>;
    }>;
  };
}

function extractMitreCvss(mitre?: MitreCveResponse): { score: number; version: string; vector: string; severity: CveLookupResult["severity"] } | null {
  if (!mitre?.containers) return null;
  const allMetrics: MitreCveMetric[] = [
    ...(mitre.containers.cna?.metrics ?? []),
    ...(mitre.containers.adp ?? []).flatMap((a) => a.metrics ?? []),
  ];
  for (const m of allMetrics) {
    if (m.cvssV3_1 && typeof m.cvssV3_1.baseScore === "number") {
      return {
        score: m.cvssV3_1.baseScore,
        version: "3.1",
        vector: m.cvssV3_1.vectorString ?? "",
        severity: (m.cvssV3_1.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(m.cvssV3_1.baseScore),
      };
    }
  }
  for (const m of allMetrics) {
    if (m.cvssV4_0 && typeof m.cvssV4_0.baseScore === "number") {
      return {
        score: m.cvssV4_0.baseScore,
        version: "4.0",
        vector: m.cvssV4_0.vectorString ?? "",
        severity: (m.cvssV4_0.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(m.cvssV4_0.baseScore),
      };
    }
    if (m.cvssV3_0 && typeof m.cvssV3_0.baseScore === "number") {
      return {
        score: m.cvssV3_0.baseScore,
        version: "3.0",
        vector: m.cvssV3_0.vectorString ?? "",
        severity: (m.cvssV3_0.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(m.cvssV3_0.baseScore),
      };
    }
    if (m.cvssV2_0 && typeof m.cvssV2_0.baseScore === "number") {
      return {
        score: m.cvssV2_0.baseScore,
        version: "2.0",
        vector: m.cvssV2_0.vectorString ?? "",
        severity: severityFromScore(m.cvssV2_0.baseScore),
      };
    }
  }
  return null;
}

export async function lookupCveCvss(rawCve: string): Promise<CveLookupResult> {
  const checkedAt = new Date().toISOString();
  const match = rawCve.toUpperCase().match(/CVE-\d{4}-\d{4,7}/);
  if (!match) {
    throw Object.assign(new Error(`Invalid CVE identifier "${rawCve}". Expected format CVE-YYYY-NNNN.`), { status: 400 });
  }
  const cveId = match[0];

  const [nvdRes, mitreRes, osvRes, epssRes, kevRes] = await Promise.all([
    fetchJson<NvdResponse>(
      `https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(cveId)}`,
      { timeoutMs: 8_000, cacheTtlMs: 600_000 },
    ),
    fetchJson<MitreCveResponse>(
      `https://cveawg.mitre.org/api/cve/${encodeURIComponent(cveId)}`,
      { timeoutMs: 6_000, cacheTtlMs: 600_000 },
    ),
    fetchJson<OsvResponse>(
      `https://api.osv.dev/v1/vulns/${encodeURIComponent(cveId)}`,
      { timeoutMs: 6_000, cacheTtlMs: 600_000 },
    ),
    fetchJson<EpssResponse>(
      `https://api.first.org/data/v1/epss?cve=${encodeURIComponent(cveId)}`,
      { timeoutMs: 6_000, cacheTtlMs: 600_000 },
    ),
    fetchJson<CisaKevResponse>(
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
      { timeoutMs: 8_000, cacheTtlMs: 3_600_000 },
    ),
  ]);

  const sources: string[] = [];
  const nvdCve = nvdRes.ok ? nvdRes.data?.vulnerabilities?.[0]?.cve : undefined;
  const mitre = mitreRes.ok ? mitreRes.data : undefined;
  const osv = osvRes.ok ? osvRes.data : undefined;

  if (nvdCve) sources.push("NIST NVD API v2 (services.nvd.nist.gov)");
  if (mitre?.cveMetadata?.cveId) sources.push("MITRE CVE Services API (cveawg.mitre.org)");
  if (osv?.id) sources.push("OSV.dev Vulnerability Database (api.osv.dev)");

  let cvssScore: number | null = null;
  let cvssVersion = "";
  let cvssVector = "";
  let severity: CveLookupResult["severity"] = "UNKNOWN";

  if (nvdCve?.metrics) {
    const m31 = nvdCve.metrics.cvssMetricV31?.[0]?.cvssData;
    const m40 = nvdCve.metrics.cvssMetricV40?.[0]?.cvssData;
    const m30 = nvdCve.metrics.cvssMetricV30?.[0]?.cvssData;
    const m2 = nvdCve.metrics.cvssMetricV2?.[0];

    if (m31 && typeof m31.baseScore === "number") {
      cvssScore = m31.baseScore;
      cvssVersion = "3.1";
      cvssVector = m31.vectorString ?? "";
      severity = (m31.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(cvssScore);
    } else if (m40 && typeof m40.baseScore === "number") {
      cvssScore = m40.baseScore;
      cvssVersion = "4.0";
      cvssVector = m40.vectorString ?? "";
      severity = (m40.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(cvssScore);
    } else if (m30 && typeof m30.baseScore === "number") {
      cvssScore = m30.baseScore;
      cvssVersion = "3.0";
      cvssVector = m30.vectorString ?? "";
      severity = (m30.baseSeverity?.toUpperCase() as CveLookupResult["severity"]) || severityFromScore(cvssScore);
    } else if (m2?.cvssData && typeof m2.cvssData.baseScore === "number") {
      cvssScore = m2.cvssData.baseScore;
      cvssVersion = "2.0";
      cvssVector = m2.cvssData.vectorString ?? "";
      severity = severityFromScore(cvssScore);
    }
  }

  if (cvssScore === null) {
    const mitreCvss = extractMitreCvss(mitre);
    if (mitreCvss) {
      cvssScore = mitreCvss.score;
      cvssVersion = mitreCvss.version;
      cvssVector = mitreCvss.vector;
      severity = mitreCvss.severity;
    }
  }

  const description =
    nvdCve?.descriptions?.find((d) => d.lang === "en")?.value ??
    nvdCve?.descriptions?.[0]?.value ??
    mitre?.containers?.cna?.descriptions?.find((d) => d.lang?.startsWith("en"))?.value ??
    mitre?.containers?.cna?.descriptions?.[0]?.value ??
    osv?.summary ??
    osv?.details?.slice(0, 600) ??
    "";

  const publishedRaw = nvdCve?.published ?? mitre?.cveMetadata?.datePublished ?? osv?.published ?? "";
  const published = publishedRaw ? publishedRaw.slice(0, 10) : "";

  const refs = [
    ...(nvdCve?.references ?? []).map((r) => r.url).filter((u): u is string => Boolean(u)),
    ...(mitre?.containers?.cna?.references ?? []).map((r) => r.url).filter((u): u is string => Boolean(u)),
    ...(osv?.references ?? []).map((r) => r.url).filter((u): u is string => Boolean(u)),
  ];
  const uniqueRefs = [...new Set(refs)].slice(0, 8);

  const kevHit = kevRes.ok
    ? kevRes.data?.vulnerabilities?.find((v) => v.cveID?.toUpperCase() === cveId)
    : undefined;
  if (kevRes.ok) sources.push("CISA Known Exploited Vulnerabilities (cisa.gov)");

  const epssEntry = epssRes.ok ? epssRes.data?.data?.[0] : undefined;
  const epss = epssEntry?.epss
    ? {
        score: Number(Number(epssEntry.epss).toFixed(5)),
        percentile: Number(Number(epssEntry.percentile ?? 0).toFixed(4)),
        date: epssEntry.date ?? "",
      }
    : undefined;
  if (epss) sources.push("FIRST EPSS API (api.first.org)");

  const found = Boolean(nvdCve || mitre?.cveMetadata?.cveId || osv?.id);
  const kevNote = kevHit
    ? ` Confirmed exploited in CISA KEV (added ${kevHit.dateAdded ?? "unknown"}).`
    : "";
  const epssNote = epss ? ` EPSS 30-day probability: ${(epss.score * 100).toFixed(2)}%.` : "";

  const answer = found
    ? `${cveId}. Severity: ${severity}. CVSS v${cvssVersion || "n/a"} base score: ${cvssScore !== null ? cvssScore.toFixed(1) : "n/a"}. Published: ${published || "unknown"}. ${description.slice(0, 260)}${description.length > 260 ? "..." : ""}${kevNote}${epssNote}`
    : `${cveId} was not found in NIST NVD, MITRE CVE Services, or OSV.dev.`;

  return {
    found,
    cve_id: cveId,
    cvss_score: cvssScore,
    cvss_version: cvssVersion,
    cvss_vector: cvssVector,
    severity,
    description,
    published,
    references: uniqueRefs,
    cisa_kev: {
      in_kev: Boolean(kevHit),
      date_added: kevHit?.dateAdded,
      due_date: kevHit?.dueDate,
      ransomware_use: kevHit?.knownRansomwareCampaignUse,
    },
    epss,
    sources,
    confidence: found && cvssScore !== null ? 0.98 : found ? 0.85 : 0.4,
    checked_at: checkedAt,
    answer,
  };
}
