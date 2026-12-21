import net from "node:net";
import { fetchJson, fetchText, getCached, setCached } from "../lib/http.ts";

export type IndicatorType = "ipv4" | "ipv6" | "domain" | "url" | "cve" | "hash" | "unknown";

export interface ThreatIndicatorResult {
  indicator: string;
  indicator_type: IndicatorType;
  malicious: boolean;
  risk_score: number;
  risk_level: "clean" | "low" | "medium" | "high" | "critical";
  matched_feeds: string[];
  is_tor_exit: boolean;
  spamhaus_listed: boolean;
  cisa_kev: boolean;
  details: string[];
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export interface UrlScanResult {
  url: string;
  domain: string;
  https: boolean;
  safe: boolean;
  verdict: "safe" | "suspicious" | "malicious";
  risk_score: number;
  matched_feeds: string[];
  risk_signals: string[];
  dns_resolves: boolean | null;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export interface IpReputationResult {
  ip: string;
  malicious: boolean;
  risk_score: number;
  risk_level: "clean" | "low" | "medium" | "high" | "critical";
  botnet_listed: boolean;
  compromised_listed: boolean;
  cins_listed: boolean;
  spamhaus_zen: boolean;
  tor_exit: boolean;
  matched_feeds: string[];
  rdap_org: string | null;
  rdap_country: string | null;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

interface ThreatFeedBundle {
  feodoIps: Set<string>;
  cinsIps: Set<string>;
  emergingIps: Set<string>;
  torExitIps: Set<string>;
  openphishUrls: Set<string>;
  openphishHosts: Set<string>;
  phishingArmyDomains: Set<string>;
  loadedFeeds: string[];
  fetchedAt: string;
}

interface DohAnswer {
  Status: number;
  Answer?: Array<{ data: string; type: number }>;
}

interface CisaKevCatalog {
  vulnerabilities?: Array<{ cveID?: string; vendorProject?: string; product?: string; dateAdded?: string }>;
}

interface RdapIpResponse {
  name?: string;
  country?: string;
  entities?: Array<{ vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>] }>;
}

const FEED_CACHE_KEY = "countersign:threat-feeds:v1";
const FEED_TTL_MS = 30 * 60 * 1000;

const TRUSTED_ROOT_DOMAINS = new Set([
  "google.com",
  "github.com",
  "wikipedia.org",
  "example.com",
  "example.org",
  "microsoft.com",
  "apple.com",
  "cloudflare.com",
  "amazon.com",
  "aws.amazon.com",
  "countersign.ink",
  "woolworths.com.au",
  "nab.com.au",
  "auspost.com.au",
  "bunnings.com.au",
  "homeaffairs.gov.au",
  "cyber.gov.au",
  "openai.com",
  "anthropic.com",
  "stripe.com",
]);

const SUSPICIOUS_TLDS = new Set([
  "zip", "mov", "tk", "ml", "ga", "cf", "gq", "top", "xyz", "click", "loan", "work", "support", "rest", "icu",
]);

const BRAND_KEYWORDS = [
  "paypal", "apple", "microsoft", "google", "amazon", "netflix", "chase", "wellsfargo",
  "binance", "coinbase", "metamask", "woolworths", "auspost", "commbank", "westpac", "nab", "mygov",
];

function parseIpList(text: string): Set<string> {
  const out = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const token = line.split(/[\s,#]+/)[0] ?? "";
    if (net.isIP(token)) out.add(token);
  }
  return out;
}

function parseUrlList(text: string): { urls: Set<string>; hosts: Set<string> } {
  const urls = new Set<string>();
  const hosts = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    urls.add(line.toLowerCase());
    try {
      const u = new URL(line);
      hosts.add(u.hostname.toLowerCase());
    } catch {
      // Ignore malformed lines
    }
  }
  return { urls, hosts };
}

function parseDomainList(text: string): Set<string> {
  const out = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim().toLowerCase();
    if (!line || line.startsWith("#")) continue;
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(line)) out.add(line);
  }
  return out;
}

export function classifyIndicator(raw: string): { value: string; type: IndicatorType } {
  const trimmed = raw.trim();
  if (/^CVE-\d{4}-\d{4,7}$/i.test(trimmed)) {
    return { value: trimmed.toUpperCase(), type: "cve" };
  }
  if (/^[a-fA-F0-9]{32}$|^[a-fA-F0-9]{40}$|^[a-fA-F0-9]{64}$/.test(trimmed)) {
    return { value: trimmed.toLowerCase(), type: "hash" };
  }
  const ipVer = net.isIP(trimmed);
  if (ipVer === 4) return { value: trimmed, type: "ipv4" };
  if (ipVer === 6) return { value: trimmed.toLowerCase(), type: "ipv6" };
  if (/^https?:\/\//i.test(trimmed)) {
    return { value: trimmed, type: "url" };
  }
  const cleanDomain = trimmed.replace(/\.+$/, "").toLowerCase();
  if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(cleanDomain)) {
    return { value: cleanDomain, type: "domain" };
  }
  return { value: trimmed, type: "unknown" };
}

export function domainMatchesSet(domain: string, set: Set<string>): boolean {
  const lower = domain.toLowerCase().replace(/^www\./, "");
  if (set.has(lower) || set.has(domain.toLowerCase())) return true;
  const parts = lower.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join(".");
    if (set.has(parent)) return true;
  }
  return false;
}

export async function prewarmThreatFeeds(): Promise<number> {
  const bundle = await loadThreatFeeds();
  return bundle.loadedFeeds.length;
}

async function loadThreatFeeds(): Promise<ThreatFeedBundle> {
  const cached = getCached<ThreatFeedBundle>(FEED_CACHE_KEY);
  if (cached) return cached;

  const [feodoRes, cinsRes, etRes, torRes, opRes, paRes] = await Promise.all([
    fetchText("https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.txt", { timeoutMs: 7_000 }),
    fetchText("https://cinsscore.com/list/ci-badguys.txt", { timeoutMs: 7_000 }),
    fetchText("https://rules.emergingthreats.net/blockrules/compromised-ips.txt", { timeoutMs: 7_000 }),
    fetchText("https://check.torproject.org/torbulkexitlist", { timeoutMs: 7_000 }),
    fetchText("https://openphish.com/feed.txt", { timeoutMs: 7_000 }),
    fetchText("https://phishing.army/download/phishing_army_blocklist.txt", { timeoutMs: 7_000 }),
  ]);

  const loadedFeeds: string[] = [];
  const feodoIps = feodoRes.ok && feodoRes.text ? (loadedFeeds.push("Abuse.ch Feodo Tracker"), parseIpList(feodoRes.text)) : new Set<string>();
  const cinsIps = cinsRes.ok && cinsRes.text ? (loadedFeeds.push("CINSscore Army Badguys"), parseIpList(cinsRes.text)) : new Set<string>();
  const emergingIps = etRes.ok && etRes.text ? (loadedFeeds.push("Emerging Threats Compromised IPs"), parseIpList(etRes.text)) : new Set<string>();
  const torExitIps = torRes.ok && torRes.text ? (loadedFeeds.push("Tor Project Bulk Exit List"), parseIpList(torRes.text)) : new Set<string>();
  const op = opRes.ok && opRes.text ? (loadedFeeds.push("OpenPhish Live Feed"), parseUrlList(opRes.text)) : { urls: new Set<string>(), hosts: new Set<string>() };
  const phishingArmyDomains = paRes.ok && paRes.text ? (loadedFeeds.push("Phishing Army Blocklist"), parseDomainList(paRes.text)) : new Set<string>();

  const bundle: ThreatFeedBundle = {
    feodoIps,
    cinsIps,
    emergingIps,
    torExitIps,
    openphishUrls: op.urls,
    openphishHosts: op.hosts,
    phishingArmyDomains,
    loadedFeeds,
    fetchedAt: new Date().toISOString(),
  };

  // Only cache if at least 2 feeds loaded successfully
  if (loadedFeeds.length >= 2) {
    setCached(FEED_CACHE_KEY, bundle, FEED_TTL_MS);
  }
  return bundle;
}

async function querySpamhausZen(ipv4: string): Promise<{ listed: boolean; codes: string[]; checked: boolean }> {
  const reversed = ipv4.split(".").reverse().join(".");
  const res = await fetchJson<DohAnswer>(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`${reversed}.zen.spamhaus.org`)}&type=A`,
    { headers: { accept: "application/dns-json" }, timeoutMs: 4_500, cacheTtlMs: 300_000 },
  );
  if (!res.ok || !res.data) return { listed: false, codes: [], checked: false };
  const answers = (res.data.Answer ?? []).map((a) => a.data.trim());
  // Ignore Spamhaus query-refused error codes 127.255.255.252/254/255
  const validHits = answers.filter((ip) => /^127\.0\.0\.(2|3|4|9|10|11)$/.test(ip));
  const queryRefused = answers.some((ip) => ip.startsWith("127.255.255."));
  return { listed: validHits.length > 0, codes: validHits, checked: !queryRefused };
}

async function querySpamhausDbl(domain: string): Promise<{ listed: boolean; codes: string[]; checked: boolean }> {
  const res = await fetchJson<DohAnswer>(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`${domain}.dbl.spamhaus.org`)}&type=A`,
    { headers: { accept: "application/dns-json" }, timeoutMs: 4_500, cacheTtlMs: 300_000 },
  );
  if (!res.ok || !res.data) return { listed: false, codes: [], checked: false };
  const answers = (res.data.Answer ?? []).map((a) => a.data.trim());
  const validHits = answers.filter((ip) => /^127\.0\.1\.([2-9]|[1-9]\d|10[0-6])$/.test(ip));
  const queryRefused = answers.some((ip) => ip.startsWith("127.255.255."));
  return { listed: validHits.length > 0, codes: validHits, checked: !queryRefused };
}

async function checkDomainResolves(domain: string): Promise<boolean | null> {
  const res = await fetchJson<DohAnswer>(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`,
    { headers: { accept: "application/dns-json" }, timeoutMs: 4_000, cacheTtlMs: 120_000 },
  );
  if (!res.ok || !res.data) return null;
  return res.data.Status === 0 && (res.data.Answer?.length ?? 0) > 0;
}

async function lookupRdapIp(ip: string): Promise<{ org: string | null; country: string | null }> {
  const res = await fetchJson<RdapIpResponse>(`https://rdap.org/ip/${encodeURIComponent(ip)}`, {
    timeoutMs: 4_500,
    cacheTtlMs: 3_600_000,
  });
  if (!res.ok || !res.data) return { org: null, country: null };
  let org = res.data.name ?? null;
  const vcard = res.data.entities?.[0]?.vcardArray?.[1];
  if (Array.isArray(vcard)) {
    const fn = vcard.find((row) => row[0] === "fn");
    if (fn && typeof fn[3] === "string" && fn[3].trim()) org = fn[3].trim();
  }
  return { org, country: res.data.country ?? null };
}

export function evaluateUrlHeuristics(parsed: URL): string[] {
  const signals: string[] = [];
  const host = parsed.hostname.toLowerCase();
  const full = parsed.toString().toLowerCase();
  const isTrusted = domainMatchesSet(host, TRUSTED_ROOT_DOMAINS);

  if (parsed.username || parsed.password || /@/.test(parsed.host)) {
    signals.push("URL contains embedded credentials / '@' host obfuscation");
  }
  if (net.isIP(host)) {
    signals.push("URL targets a raw IP address instead of a domain name");
  }
  if (host.includes("xn--")) {
    signals.push("Punycode (IDN homograph candidate) detected in hostname");
  }

  const labels = host.split(".");
  const tld = labels[labels.length - 1] ?? "";
  if (!isTrusted && labels.length >= 5) {
    signals.push(`Excessive subdomain depth (${labels.length} labels)`);
  }

  const hasLoginIntent = /(login|signin|verify|account|secure|update|wallet|banking|password|credential|confirm)/.test(full);
  if (!isTrusted && SUSPICIOUS_TLDS.has(tld) && hasLoginIntent) {
    signals.push(`High-abuse TLD (.${tld}) combined with credential/account path`);
  }

  if (!isTrusted) {
    for (const brand of BRAND_KEYWORDS) {
      if (host.includes(brand) && !host.endsWith(`.${brand}.com`) && host !== `${brand}.com` && !host.endsWith(`.${brand}.com.au`) && host !== `${brand}.com.au` && !host.endsWith(`.${brand}.gov.au`)) {
        if (hasLoginIntent || host.includes("-") || SUSPICIOUS_TLDS.has(tld)) {
          signals.push(`Potential brand impersonation of "${brand}" on lookalike domain "${host}"`);
          break;
        }
      }
    }
  }

  if (parsed.protocol === "http:" && hasLoginIntent && !isTrusted) {
    signals.push("Unencrypted HTTP used on credential/verification path");
  }

  return signals;
}

function levelFromScore(score: number): "clean" | "low" | "medium" | "high" | "critical" {
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 35) return "medium";
  if (score >= 15) return "low";
  return "clean";
}

export async function checkThreatIndicator(rawIndicator: string): Promise<ThreatIndicatorResult> {
  const checkedAt = new Date().toISOString();
  const { value, type } = classifyIndicator(rawIndicator);
  if (!value) {
    throw Object.assign(new Error("Missing required parameter: indicator"), { status: 400 });
  }

  const feeds = await loadThreatFeeds();
  const matchedFeeds: string[] = [];
  const details: string[] = [];
  const sources = [...feeds.loadedFeeds];
  let riskScore = 0;
  let isTorExit = false;
  let spamhausListed = false;
  let cisaKev = false;

  if (type === "ipv4") {
    if (feeds.feodoIps.has(value)) {
      matchedFeeds.push("Abuse.ch Feodo Tracker (Botnet C2)");
      details.push("IP is listed in Abuse.ch Feodo Tracker active botnet C2 blocklist.");
      riskScore += 85;
    }
    if (feeds.emergingIps.has(value)) {
      matchedFeeds.push("Emerging Threats Compromised IPs");
      details.push("IP appears in Proofpoint Emerging Threats compromised-hosts blocklist.");
      riskScore += 70;
    }
    if (feeds.cinsIps.has(value)) {
      matchedFeeds.push("CINSscore Army Badguys");
      details.push("IP is listed in CINSscore active malicious scanner/attacker feed.");
      riskScore += 65;
    }
    if (feeds.torExitIps.has(value)) {
      isTorExit = true;
      details.push("IP is an active Tor Project exit node (commonly flagged for anonymous abuse traffic).");
      riskScore += 45;
    }
    const zen = await querySpamhausZen(value);
    if (zen.checked) sources.push("Spamhaus ZEN DNSBL (via Cloudflare DoH)");
    if (zen.listed) {
      spamhausListed = true;
      matchedFeeds.push(`Spamhaus ZEN (${zen.codes.join(", ")})`);
      details.push(`IP is listed in Spamhaus ZEN DNSBL (${zen.codes.join(", ")}).`);
      riskScore += 75;
    }
  } else if (type === "domain") {
    if (domainMatchesSet(value, feeds.openphishHosts)) {
      matchedFeeds.push("OpenPhish Live Feed");
      details.push("Domain hosts active phishing URLs in OpenPhish.");
      riskScore += 90;
    }
    if (domainMatchesSet(value, feeds.phishingArmyDomains)) {
      matchedFeeds.push("Phishing Army Blocklist");
      details.push("Domain is listed in Phishing Army active phishing blocklist.");
      riskScore += 85;
    }
    const dbl = await querySpamhausDbl(value);
    if (dbl.checked) sources.push("Spamhaus DBL (via Cloudflare DoH)");
    if (dbl.listed) {
      spamhausListed = true;
      matchedFeeds.push(`Spamhaus DBL (${dbl.codes.join(", ")})`);
      details.push(`Domain is listed in Spamhaus DBL (${dbl.codes.join(", ")}).`);
      riskScore += 85;
    }
  } else if (type === "url") {
    const scan = await scanUrlVerdict(value);
    return {
      indicator: value,
      indicator_type: "url",
      malicious: !scan.safe,
      risk_score: scan.risk_score,
      risk_level: levelFromScore(scan.risk_score),
      matched_feeds: scan.matched_feeds,
      is_tor_exit: false,
      spamhaus_listed: scan.matched_feeds.some((f) => f.includes("Spamhaus")),
      cisa_kev: false,
      details: scan.risk_signals,
      sources: scan.sources,
      confidence: scan.confidence,
      checked_at: checkedAt,
      answer: scan.answer,
    };
  } else if (type === "cve") {
    const kevRes = await fetchJson<CisaKevCatalog>(
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
      { timeoutMs: 8_000, cacheTtlMs: 3_600_000 },
    );
    if (kevRes.ok) sources.push("CISA Known Exploited Vulnerabilities (cisa.gov)");
    const hit = kevRes.data?.vulnerabilities?.find((v) => v.cveID?.toUpperCase() === value);
    if (hit) {
      cisaKev = true;
      matchedFeeds.push("CISA Known Exploited Vulnerabilities");
      details.push(`${value} (${hit.vendorProject ?? ""} ${hit.product ?? ""}) is confirmed actively exploited in CISA KEV (added ${hit.dateAdded ?? "unknown"}).`);
      riskScore = 95;
    }
  }

  riskScore = Math.min(100, riskScore);
  // Malicious if matched in any primary threat blocklist OR active Tor exit node with abuse/reputation risk
  const malicious = matchedFeeds.length > 0 || (isTorExit && riskScore >= 45);
  const riskLevel = levelFromScore(riskScore);

  const answer = malicious
    ? `Indicator ${value} (${type}) is FLAGGED AS MALICIOUS / HIGH-RISK (malicious: true, score ${riskScore}/100). Matched feeds: ${matchedFeeds.length ? matchedFeeds.join("; ") : "Tor Exit Node / Abuse Risk"}. ${details[0] ?? ""}`.trim()
    : `Indicator ${value} (${type}) was NOT found in checked malicious threat-intelligence feeds (malicious: false, score ${riskScore}/100). Checked: ${sources.join(", ")}.`;

  return {
    indicator: value,
    indicator_type: type,
    malicious,
    risk_score: riskScore,
    risk_level: riskLevel,
    matched_feeds: matchedFeeds,
    is_tor_exit: isTorExit,
    spamhaus_listed: spamhausListed,
    cisa_kev: cisaKev,
    details,
    sources,
    confidence: sources.length >= 3 ? 0.96 : 0.75,
    checked_at: checkedAt,
    answer,
  };
}

export async function scanUrlVerdict(rawUrl: string): Promise<UrlScanResult> {
  const checkedAt = new Date().toISOString();
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    throw Object.assign(new Error("Missing required parameter: url"), { status: 400 });
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error(`Invalid URL "${rawUrl}"`), { status: 400 });
  }

  const domain = parsed.hostname.toLowerCase();
  const https = parsed.protocol === "https:";
  const feeds = await loadThreatFeeds();
  const sources = [...feeds.loadedFeeds];
  const matchedFeeds: string[] = [];
  const riskSignals = evaluateUrlHeuristics(parsed);
  let riskScore = riskSignals.length * 30;

  if (feeds.openphishUrls.has(parsed.toString().toLowerCase()) || domainMatchesSet(domain, feeds.openphishHosts)) {
    matchedFeeds.push("OpenPhish Live Feed");
    riskScore += 90;
  }
  if (domainMatchesSet(domain, feeds.phishingArmyDomains)) {
    matchedFeeds.push("Phishing Army Blocklist");
    riskScore += 85;
  }
  if (net.isIP(domain) === 4) {
    if (feeds.feodoIps.has(domain)) {
      matchedFeeds.push("Abuse.ch Feodo Tracker");
      riskScore += 85;
    }
    if (feeds.cinsIps.has(domain)) {
      matchedFeeds.push("CINSscore Army Badguys");
      riskScore += 65;
    }
  }

  const [dbl, dnsResolves] = await Promise.all([
    net.isIP(domain) ? Promise.resolve({ listed: false, codes: [], checked: false }) : querySpamhausDbl(domain),
    net.isIP(domain) ? Promise.resolve(true) : checkDomainResolves(domain),
  ]);

  if (dbl.checked) sources.push("Spamhaus DBL (via Cloudflare DoH)");
  if (dbl.listed) {
    matchedFeeds.push(`Spamhaus DBL (${dbl.codes.join(", ")})`);
    riskScore += 85;
  }

  riskScore = Math.min(100, riskScore);
  const safe = matchedFeeds.length === 0 && riskScore < 50;
  const verdict: UrlScanResult["verdict"] = matchedFeeds.length > 0 || riskScore >= 70
    ? "malicious"
    : !safe
      ? "suspicious"
      : "safe";

  const answer = safe
    ? `URL ${parsed.toString()} appears SAFE (safe: true, verdict: safe, risk ${riskScore}/100). No matches in OpenPhish, Phishing Army, or Spamhaus DBL${dnsResolves === false ? " (note: domain currently does not resolve in DNS)" : ""}.`
    : `URL ${parsed.toString()} is UNSAFE / ${verdict.toUpperCase()} (safe: false, risk ${riskScore}/100).${matchedFeeds.length ? ` Matched feeds: ${matchedFeeds.join("; ")}.` : ""}${riskSignals.length ? ` Risk signals: ${riskSignals.join("; ")}.` : ""}`;

  return {
    url: parsed.toString(),
    domain,
    https,
    safe,
    verdict,
    risk_score: riskScore,
    matched_feeds: matchedFeeds,
    risk_signals: riskSignals,
    dns_resolves: dnsResolves,
    sources,
    confidence: sources.length >= 3 ? 0.96 : 0.78,
    checked_at: checkedAt,
    answer,
  };
}

export async function assessIpReputation(rawIp: string): Promise<IpReputationResult> {
  const checkedAt = new Date().toISOString();
  const ip = rawIp.trim();
  if (!net.isIP(ip)) {
    throw Object.assign(new Error(`Invalid IP address "${rawIp}"`), { status: 400 });
  }

  const [feeds, zen, rdap] = await Promise.all([
    loadThreatFeeds(),
    net.isIP(ip) === 4 ? querySpamhausZen(ip) : Promise.resolve({ listed: false, codes: [], checked: false }),
    lookupRdapIp(ip),
  ]);

  const botnetListed = feeds.feodoIps.has(ip);
  const compromisedListed = feeds.emergingIps.has(ip);
  const cinsListed = feeds.cinsIps.has(ip);
  const torExit = feeds.torExitIps.has(ip);
  const spamhausZen = zen.listed;

  const matchedFeeds: string[] = [];
  let riskScore = 0;
  if (botnetListed) { matchedFeeds.push("Abuse.ch Feodo Tracker (Botnet C2)"); riskScore += 85; }
  if (compromisedListed) { matchedFeeds.push("Emerging Threats Compromised IPs"); riskScore += 70; }
  if (cinsListed) { matchedFeeds.push("CINSscore Army Badguys"); riskScore += 65; }
  if (spamhausZen) { matchedFeeds.push(`Spamhaus ZEN (${zen.codes.join(", ")})`); riskScore += 75; }
  if (torExit) { matchedFeeds.push("Tor Project Bulk Exit List"); riskScore += 45; }
  riskScore = Math.min(100, riskScore);

  const malicious = botnetListed || compromisedListed || cinsListed || spamhausZen || torExit;
  const riskLevel = levelFromScore(riskScore);
  const sources = [...feeds.loadedFeeds];
  if (zen.checked) sources.push("Spamhaus ZEN DNSBL (via Cloudflare DoH)");
  if (rdap.org || rdap.country) sources.push("RDAP IP Registry (rdap.org)");

  const rdapNote = rdap.org || rdap.country
    ? ` RDAP owner: ${rdap.org ?? "unknown"}${rdap.country ? ` (${rdap.country})` : ""}.`
    : "";

  const answer = malicious
    ? `IP ${ip} has ${riskLevel.toUpperCase()} threat risk (${riskScore}/100, malicious: true). Listed in: ${matchedFeeds.join("; ")}.${rdapNote}`
    : `IP ${ip} is CLEAN across checked threat-intelligence blocklists (${riskScore}/100, malicious: false).${rdapNote} Checked: ${sources.join(", ")}.`;

  return {
    ip,
    malicious,
    risk_score: riskScore,
    risk_level: riskLevel,
    botnet_listed: botnetListed,
    compromised_listed: compromisedListed,
    cins_listed: cinsListed,
    spamhaus_zen: spamhausZen,
    tor_exit: torExit,
    matched_feeds: matchedFeeds,
    rdap_org: rdap.org,
    rdap_country: rdap.country,
    sources,
    confidence: sources.length >= 3 ? 0.96 : 0.78,
    checked_at: checkedAt,
    answer,
  };
}
