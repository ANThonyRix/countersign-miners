import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { fetchJson } from "../lib/http.ts";

export interface UptimeProbeResult {
  url: string;
  host: string;
  resolved_ip: string | null;
  up: boolean;
  reachable: boolean;
  status_class: "up" | "degraded" | "down";
  http_status: number | null;
  status_text: string;
  dns_ms: number | null;
  tls_ms: number | null;
  tls_protocol: string | null;
  ttfb_ms: number | null;
  total_ms: number;
  redirect_count: number;
  final_url: string;
  server_header: string | null;
  content_type: string | null;
  error: string | null;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export interface ApiHealthResult {
  url: string;
  host: string;
  healthy: boolean;
  http_status: number | null;
  status_text: string;
  response_ms: number;
  content_type: string | null;
  valid_json: boolean;
  json_root_type: "object" | "array" | "primitive" | "none";
  top_level_keys: string[];
  item_count: number | null;
  payload_bytes: number;
  error: string | null;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

const PROBE_USER_AGENT = "CountersignUptime/0.1 (+https://countersign.ink/miners.html)";
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 64 * 1024;

export function isPrivateIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (clean.startsWith("::ffff:")) {
    return isPrivateIp(clean.slice(7));
  }
  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(clean)) return true;
    if (clean.startsWith("ff")) return true;
    return false;
  }
  return false;
}

export function normalizePublicUrl(raw: string): URL {
  let trimmed = raw.trim();
  if (!trimmed) {
    throw Object.assign(new Error("Missing required parameter: url"), { status: 400 });
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error(`Invalid URL "${raw}"`), { status: 400 });
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw Object.assign(new Error(`Unsupported protocol "${parsed.protocol}"`), { status: 400 });
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    (net.isIP(host) && isPrivateIp(host))
  ) {
    throw Object.assign(new Error(`Non-public or restricted target host "${host}"`), { status: 400 });
  }
  return parsed;
}

export async function resolveAndGuardPublicHost(host: string): Promise<{ ip: string; dnsMs: number }> {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(clean)) {
    if (isPrivateIp(clean)) {
      throw Object.assign(new Error(`Blocked private IP target "${clean}"`), { status: 400 });
    }
    return { ip: clean, dnsMs: 0 };
  }
  const t0 = performance.now();
  let addresses: string[] = [];
  const [cfDoh, gDoh] = await Promise.all([
    fetchJson<{ Status: number; Answer?: Array<{ type: number; data: string }> }>(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(clean)}&type=A`,
      { headers: { accept: "application/dns-json" }, timeoutMs: 6_000, cacheTtlMs: 60_000 },
    ),
    fetchJson<{ Status: number; Answer?: Array<{ type: number; data: string }> }>(
      `https://dns.google/resolve?name=${encodeURIComponent(clean)}&type=A`,
      { timeoutMs: 6_000, cacheTtlMs: 60_000 },
    ),
  ]);
  const dohRes = cfDoh.ok && cfDoh.data?.Status === 0 ? cfDoh.data : gDoh.ok && gDoh.data?.Status === 0 ? gDoh.data : null;
  if (dohRes?.Answer) {
    addresses = dohRes.Answer.filter((a) => a.type === 1 && net.isIP(a.data)).map((a) => a.data);
  }
  if (!addresses.length) {
    try {
      addresses = await dns.resolve4(clean);
    } catch {
      const records = await dns.lookup(clean, { all: true });
      addresses = records.map((r) => r.address);
    }
  }
  const dnsMs = Math.round(performance.now() - t0);
  if (!addresses.length) {
    throw Object.assign(new Error(`DNS resolution returned no addresses for "${clean}"`), { status: 502 });
  }
  for (const addr of addresses) {
    if (isPrivateIp(addr)) {
      throw Object.assign(new Error(`DNS resolved "${clean}" to restricted address ${addr}`), { status: 400 });
    }
  }
  return { ip: addresses[0]!, dnsMs };
}

async function measureTlsHandshake(host: string, port: number, timeoutMs: number): Promise<{ tlsMs: number | null; protocol: string | null }> {
  return await new Promise((resolve) => {
    const t0 = performance.now();
    let done = false;
    const finish = (tlsMs: number | null, protocol: string | null) => {
      if (done) return;
      done = true;
      resolve({ tlsMs, protocol });
    };
    const sock = tls.connect({
      host,
      port,
      servername: net.isIP(host) ? undefined : host,
      rejectUnauthorized: true,
      timeout: timeoutMs,
    });
    sock.setTimeout(timeoutMs);
    sock.once("secureConnect", () => {
      const tlsMs = Math.round(performance.now() - t0);
      const protocol = sock.getProtocol();
      sock.end();
      finish(tlsMs, protocol);
    });
    sock.once("timeout", () => {
      sock.destroy();
      finish(null, null);
    });
    sock.once("error", () => {
      sock.destroy();
      finish(null, null);
    });
  });
}

async function safeFetchWithRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  timeoutMs: number,
  readBody: boolean,
): Promise<{
  finalUrl: string;
  redirectCount: number;
  status: number;
  statusText: string;
  ttfbMs: number;
  headers: Headers;
  bodyText: string;
  bodyBytes: number;
}> {
  let current = initialUrl;
  let redirects = 0;

  while (true) {
    await resolveAndGuardPublicHost(current.hostname);
    const t0 = performance.now();
    const res = await fetch(current.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "user-agent": PROBE_USER_AGENT,
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ttfbMs = Math.round(performance.now() - t0);

    if (res.status >= 300 && res.status < 400 && res.headers.get("location") && redirects < MAX_REDIRECTS) {
      await res.body?.cancel().catch(() => {});
      const nextRaw = new URL(res.headers.get("location")!, current).toString();
      current = normalizePublicUrl(nextRaw);
      redirects++;
      continue;
    }

    let bodyText = "";
    let bodyBytes = 0;
    if (readBody && res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      try {
        while (bodyBytes < MAX_BODY_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          const remaining = MAX_BODY_BYTES - bodyBytes;
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          bodyBytes += slice.byteLength;
          if (bodyBytes >= MAX_BODY_BYTES) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      } catch {
        // Ignore stream cancellation errors after byte cap.
      }
      bodyText = Buffer.concat(chunks).toString("utf8");
    } else {
      await res.body?.cancel().catch(() => {});
    }

    return {
      finalUrl: current.toString(),
      redirectCount: redirects,
      status: res.status,
      statusText: res.statusText || "",
      ttfbMs,
      headers: res.headers,
      bodyText,
      bodyBytes,
    };
  }
}

export async function probeServerUptime(rawUrl: string, timeoutMs = 8_000): Promise<UptimeProbeResult> {
  const checkedAt = new Date().toISOString();
  const parsed = normalizePublicUrl(rawUrl);
  const totalStart = performance.now();
  const sources = ["Direct DNS Resolution", "Direct HTTP/HTTPS Edge Probe"];

  let resolvedIp: string | null = null;
  let dnsMs: number | null = null;
  try {
    const dnsInfo = await resolveAndGuardPublicHost(parsed.hostname);
    resolvedIp = dnsInfo.ip;
    dnsMs = dnsInfo.dnsMs;
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      url: parsed.toString(),
      host: parsed.hostname,
      resolved_ip: null,
      up: false,
      reachable: false,
      status_class: "down",
      http_status: null,
      status_text: "DNS_ERROR",
      dns_ms: null,
      tls_ms: null,
      tls_protocol: null,
      ttfb_ms: null,
      total_ms: Math.round(performance.now() - totalStart),
      redirect_count: 0,
      final_url: parsed.toString(),
      server_header: null,
      content_type: null,
      error: msg,
      sources,
      confidence: 0.94,
      checked_at: checkedAt,
      answer: `${parsed.toString()} is DOWN / unreachable: DNS resolution failed (${msg}).`,
    };
  }

  const tlsInfo = parsed.protocol === "https:"
    ? await measureTlsHandshake(parsed.hostname, parsed.port ? Number(parsed.port) : 443, Math.min(timeoutMs, 5_000))
    : { tlsMs: null, protocol: null };
  if (tlsInfo.protocol) sources.push("Direct Node TLS Handshake");

  try {
    const res = await safeFetchWithRedirects(parsed, { accept: "*/*" }, timeoutMs, false);
    const totalMs = Math.round(performance.now() - totalStart);
    const reachable = res.status > 0;
    const up = res.status >= 200 && res.status < 400;
    const statusClass: UptimeProbeResult["status_class"] = up
      ? "up"
      : res.status >= 400 && res.status < 500
        ? "degraded"
        : "down";
    const serverHeader = res.headers.get("server");
    const contentType = res.headers.get("content-type");

    const answer = up
      ? `${parsed.toString()} is UP (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}). Resolved to ${resolvedIp} (DNS ${dnsMs} ms${tlsInfo.tlsMs !== null ? `, ${tlsInfo.protocol} handshake ${tlsInfo.tlsMs} ms` : ""}, TTFB ${res.ttfbMs} ms, total ${totalMs} ms${res.redirectCount ? `, ${res.redirectCount} redirect(s)` : ""}).`
      : `${parsed.toString()} returned HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""} (${statusClass.toUpperCase()}). Resolved to ${resolvedIp} (DNS ${dnsMs} ms, TTFB ${res.ttfbMs} ms).`;

    return {
      url: parsed.toString(),
      host: parsed.hostname,
      resolved_ip: resolvedIp,
      up,
      reachable,
      status_class: statusClass,
      http_status: res.status,
      status_text: res.statusText,
      dns_ms: dnsMs,
      tls_ms: tlsInfo.tlsMs,
      tls_protocol: tlsInfo.protocol,
      ttfb_ms: res.ttfbMs,
      total_ms: totalMs,
      redirect_count: res.redirectCount,
      final_url: res.finalUrl,
      server_header: serverHeader,
      content_type: contentType,
      error: null,
      sources,
      confidence: 0.99,
      checked_at: checkedAt,
      answer,
    };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      url: parsed.toString(),
      host: parsed.hostname,
      resolved_ip: resolvedIp,
      up: false,
      reachable: false,
      status_class: "down",
      http_status: null,
      status_text: "CONNECTION_ERROR",
      dns_ms: dnsMs,
      tls_ms: tlsInfo.tlsMs,
      tls_protocol: tlsInfo.protocol,
      ttfb_ms: null,
      total_ms: Math.round(performance.now() - totalStart),
      redirect_count: 0,
      final_url: parsed.toString(),
      server_header: null,
      content_type: null,
      error: msg,
      sources,
      confidence: 0.95,
      checked_at: checkedAt,
      answer: `${parsed.toString()} is DOWN / unreachable after resolving ${resolvedIp}: ${msg}.`,
    };
  }
}

export async function checkApiHealth(rawUrl: string, timeoutMs = 8_000): Promise<ApiHealthResult> {
  const checkedAt = new Date().toISOString();
  const parsed = normalizePublicUrl(rawUrl);
  const t0 = performance.now();
  const sources = ["Direct REST/JSON Endpoint Health Probe"];

  try {
    const res = await safeFetchWithRedirects(
      parsed,
      { accept: "application/json, text/plain;q=0.8, */*;q=0.5" },
      timeoutMs,
      true,
    );
    const responseMs = Math.round(performance.now() - t0);
    const contentType = res.headers.get("content-type");

    let validJson = false;
    let rootType: ApiHealthResult["json_root_type"] = "none";
    let topKeys: string[] = [];
    let itemCount: number | null = null;

    if (res.bodyText.trim()) {
      try {
        const parsedBody = JSON.parse(res.bodyText);
        validJson = true;
        if (Array.isArray(parsedBody)) {
          rootType = "array";
          itemCount = parsedBody.length;
        } else if (parsedBody && typeof parsedBody === "object") {
          rootType = "object";
          topKeys = Object.keys(parsedBody as Record<string, unknown>).slice(0, 20);
          itemCount = topKeys.length;
        } else {
          rootType = "primitive";
        }
      } catch {
        validJson = false;
      }
    }

    const healthy = res.status >= 200 && res.status < 300;
    const schemaNote = validJson
      ? rootType === "object"
        ? `valid JSON object (${topKeys.length} top-level keys: ${topKeys.slice(0, 6).join(", ")})`
        : rootType === "array"
          ? `valid JSON array (${itemCount} items)`
          : "valid JSON primitive"
      : `non-JSON payload (${contentType ?? "unknown content-type"})`;

    const answer = healthy
      ? `API endpoint ${parsed.toString()} is HEALTHY (HTTP ${res.status}, ${responseMs} ms, ${schemaNote}, ${res.bodyBytes} bytes read).`
      : `API endpoint ${parsed.toString()} returned HTTP ${res.status} (${responseMs} ms, ${schemaNote}).`;

    return {
      url: parsed.toString(),
      host: parsed.hostname,
      healthy,
      http_status: res.status,
      status_text: res.statusText,
      response_ms: responseMs,
      content_type: contentType,
      valid_json: validJson,
      json_root_type: rootType,
      top_level_keys: topKeys,
      item_count: itemCount,
      payload_bytes: res.bodyBytes,
      error: null,
      sources,
      confidence: 0.99,
      checked_at: checkedAt,
      answer,
    };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      url: parsed.toString(),
      host: parsed.hostname,
      healthy: false,
      http_status: null,
      status_text: "CONNECTION_ERROR",
      response_ms: Math.round(performance.now() - t0),
      content_type: null,
      valid_json: false,
      json_root_type: "none",
      top_level_keys: [],
      item_count: null,
      payload_bytes: 0,
      error: msg,
      sources,
      confidence: 0.95,
      checked_at: checkedAt,
      answer: `API health check for ${parsed.toString()} FAILED: ${msg}.`,
    };
  }
}
