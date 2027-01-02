import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { corporateRegistryLookup, verifyVendor } from "./miners/registry.ts";
import { SanctionsScreener, syncOfficialSanctions } from "./miners/sanctions.ts";
import { auditContractObligations, reconcileInvoiceAndLedger } from "./miners/reconcile.ts";
import { convertCurrency, getUsdFxRate } from "./miners/fx.ts";
import { lookupCveCvss, verifySslCertificate } from "./miners/netsec.ts";
import { assessShipmentDelayRisk, checkPortCongestion, lookupVesselTelemetry } from "./miners/maritime.ts";
import { searchAcademicLiterature } from "./miners/biomed.ts";
import { monitorRegulatoryFilings } from "./miners/filings.ts";
import { getMacroEconomicIndicator } from "./miners/macro.ts";
import { auditEmailSecurity, lookupDnsRecord } from "./miners/dns.ts";
import { checkApiHealth, probeServerUptime } from "./miners/uptime.ts";
import { assessIpReputation, checkThreatIndicator, prewarmThreatFeeds, scanUrlVerdict } from "./miners/threat.ts";
import { getNewsHeadlines, searchNews } from "./miners/intel.ts";
import { enrichB2bEntity } from "./miners/enrich.ts";
import { propagateSupplyChainDisruption } from "./miners/supply-chain.ts";
import { analyzePlainLanguageSituation } from "./miners/situation.ts";
import { verifyStablecoinPeg } from "./miners/peg.ts";
import { verifyTokenSecurity } from "./miners/token-sec.ts";
import { assessBlockchainAddressRisk } from "./miners/addr-risk.ts";
import { assessTransactionSigningRisk } from "./miners/txsign.ts";
import { validateMinerYaml } from "./scripts/yaml-hash.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const YAML_DIR = path.join(ROOT, "yamls");
const WEB_DIR = path.join(ROOT, "web");
const DATA_DIR = process.env.MINERS_DATA_DIR ? path.resolve(process.env.MINERS_DATA_DIR) : path.join(ROOT, "data");
const SANCTIONS_FILE = path.join(DATA_DIR, "sanctions-index.json");
const PORT = Number(process.env.MINERS_PORT ?? process.env.PORT ?? 4403);
const HOST = process.env.MINERS_HOST ?? "127.0.0.1";
const MAX_BODY_BYTES = 256 * 1024;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export interface MinerServerRuntime {
  screener: SanctionsScreener;
  startedAt: string;
  requestCount: number;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let total = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error(`Request body exceeds ${MAX_BODY_BYTES} bytes`), { status: 413 });
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw Object.assign(new Error("Request JSON body must be an object"), { status: 400 });
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if ((err as { status?: number }).status) throw err;
    throw Object.assign(new Error("Invalid JSON body"), { status: 400 });
  }
}

function paramStr(url: URL, body: Record<string, unknown>, ...names: string[]): string {
  for (const n of names) {
    const bv = body[n];
    if (typeof bv === "string" && bv.trim()) return bv.trim();
    if (bv !== undefined && bv !== null && typeof bv === "object") return JSON.stringify(bv);
    const qv = url.searchParams.get(n);
    if (qv && qv.trim()) return qv.trim();
  }
  return "";
}

export function createMinerServer(screener = SanctionsScreener.fromFile(SANCTIONS_FILE)) {
  const runtime: MinerServerRuntime = {
    screener,
    startedAt: new Date().toISOString(),
    requestCount: 0,
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    const method = req.method ?? "GET";

    if (method === "OPTIONS") {
      res.writeHead(204, SECURITY_HEADERS);
      return res.end();
    }

    if (p.startsWith("/api/miners/") && p !== "/api/miners/healthz" && p !== "/api/miners/catalog") {
      const qs = url.search ? url.search.slice(0, 140) : "";
      console.log(`[req] ${method} ${p}${qs}`);
    }

    try {
      // Health check
      if ((method === "GET" || method === "HEAD") && (p === "/healthz" || p === "/api/miners/healthz")) {
        const body = {
          ok: true,
          service: "countersign-miners",
          started_at: runtime.startedAt,
          requests_served: runtime.requestCount,
          sanctions_index: runtime.screener.stats(),
        };
        if (method === "HEAD") {
          res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/json" });
          return res.end();
        }
        return sendJson(res, 200, body);
      }

      // Public catalog of hosted miners with YAML SHA-256 and health metadata
      if (method === "GET" && p === "/api/miners/catalog") {
        const files = existsSync(YAML_DIR) ? readdirSync(YAML_DIR).filter((f) => f.endsWith(".yaml")).sort() : [];
        const miners = files.map((f) => validateMinerYaml(path.join(YAML_DIR, f)));
        return sendJson(res, 200, {
          ok: true,
          started_at: runtime.startedAt,
          sanctions_index: runtime.screener.stats(),
          miners,
        });
      }

      // Serve the public Miners workbench UI at /miners.html, /miners/, and /
      if ((method === "GET" || method === "HEAD") && (p === "/" || p === "/miners" || p === "/miners/" || p === "/miners.html")) {
        const htmlFile = path.join(WEB_DIR, "miners.html");
        const bytes = readFileSync(htmlFile);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "content-type": "text/html; charset=utf-8",
          "content-length": bytes.length,
          "cache-control": "no-cache",
        });
        return method === "HEAD" ? res.end() : res.end(bytes);
      }

      // Serve the Telegraph Cascade Propagation Desk UI at /cascade.html, /cascade, and /cascade/
      if ((method === "GET" || method === "HEAD") && (p === "/cascade" || p === "/cascade/" || p === "/cascade.html")) {
        const htmlFile = path.join(WEB_DIR, "cascade.html");
        const bytes = readFileSync(htmlFile);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "content-type": "text/html; charset=utf-8",
          "content-length": bytes.length,
          "cache-control": "no-cache",
        });
        return method === "HEAD" ? res.end() : res.end(bytes);
      }

      if (
        (method === "GET" || method === "HEAD") &&
        (p === "/miners/miners.css" || p === "/miners/miners.js" || p === "/miners/cascade.css" || p === "/miners/cascade.js")
      ) {
        const assetName = path.basename(p);
        const assetFile = path.join(WEB_DIR, assetName);
        const bytes = readFileSync(assetFile);
        const contentType = assetName.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8";
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "content-type": contentType,
          "content-length": bytes.length,
          "cache-control": "no-cache",
        });
        return method === "HEAD" ? res.end() : res.end(bytes);
      }

      // Serve static walkthrough media at /miners/media/<file> with HTTP Range support for MP4 seeking
      const mediaMatch = p.match(/^\/miners\/media\/([a-z0-9-]+\.(mp4|jpg))$/);
      if ((method === "GET" || method === "HEAD") && mediaMatch) {
        const mediaFile = path.join(WEB_DIR, "media", mediaMatch[1]);
        if (!existsSync(mediaFile)) {
          res.writeHead(404, { ...SECURITY_HEADERS, "content-type": "text/plain" });
          return res.end("media file not found");
        }
        const stat = statSync(mediaFile);
        const ext = mediaMatch[2];
        const contentType = ext === "mp4" ? "video/mp4" : "image/jpeg";
        const range = req.headers.range;
        if (range && ext === "mp4") {
          const m = range.match(/^bytes=(\d*)-(\d*)$/);
          if (!m) {
            res.writeHead(416, { ...SECURITY_HEADERS, "content-range": `bytes */${stat.size}` });
            return res.end();
          }
          const start = m[1] ? Number(m[1]) : Math.max(0, stat.size - Number(m[2]));
          const end = m[2] && m[1] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
            res.writeHead(416, { ...SECURITY_HEADERS, "content-range": `bytes */${stat.size}` });
            return res.end();
          }
          res.writeHead(206, {
            ...SECURITY_HEADERS,
            "content-type": contentType,
            "accept-ranges": "bytes",
            "content-range": `bytes ${start}-${end}/${stat.size}`,
            "content-length": end - start + 1,
            "cache-control": "public, max-age=3600",
          });
          if (method === "HEAD") return res.end();
          createReadStream(mediaFile, { start, end }).pipe(res);
          return;
        }
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "content-type": contentType,
          "accept-ranges": "bytes",
          "content-length": stat.size,
          "cache-control": "public, max-age=3600",
        });
        if (method === "HEAD") return res.end();
        createReadStream(mediaFile).pipe(res);
        return;
      }

      // Serve raw YAML bytes at /miners/<slug>.yaml (exact bytes hashed on-chain)
      const yamlMatch = p.match(/^\/miners\/([a-z0-9-]+)\.yaml$/);
      if ((method === "GET" || method === "HEAD") && yamlMatch) {
        const file = path.join(YAML_DIR, `${yamlMatch[1]}.yaml`);
        if (!existsSync(file)) {
          res.writeHead(404, { ...SECURITY_HEADERS, "content-type": "text/plain" });
          return res.end("miner yaml not found");
        }
        const bytes = readFileSync(file);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "content-type": "text/yaml; charset=utf-8",
          "content-length": bytes.length,
          "cache-control": "public, max-age=60",
        });
        return method === "HEAD" ? res.end() : res.end(bytes);
      }

      // ── Miner 1: countersign-registry ──────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-registry/lookup") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const company = paramStr(url, body, "company", "name", "entity", "query");
        const jurisdiction = paramStr(url, body, "jurisdiction", "country");
        if (!company) return sendJson(res, 400, { error: "Missing required parameter: company" });
        const result = await corporateRegistryLookup(company, jurisdiction || undefined);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-registry/vendor-verify") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const vendor = paramStr(url, body, "vendor", "company", "name");
        const vatNumber = paramStr(url, body, "vat_number", "vat", "tax_id");
        if (!vendor || !vatNumber) {
          return sendJson(res, 400, { error: "Missing required parameters: vendor and vat_number" });
        }
        const result = await verifyVendor(vendor, vatNumber);
        return sendJson(res, 200, result);
      }

      // ── Miner 2: countersign-sanctions ─────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-sanctions/screen") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const name = paramStr(url, body, "name", "entity", "company", "query");
        if (!name) return sendJson(res, 400, { error: "Missing required parameter: name" });
        if (!runtime.screener.isReady()) {
          return sendJson(res, 503, { error: "Official sanctions index is syncing; retry shortly." });
        }
        const result = runtime.screener.screen(name);
        return sendJson(res, 200, result);
      }

      // ── Miner 3: countersign-reconcile ─────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-reconcile/three-way") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const invoice = paramStr(url, body, "invoice", "invoice_text");
        const ledger = paramStr(url, body, "ledger", "po", "purchase_order");
        if (!invoice || !ledger) {
          return sendJson(res, 400, { error: "Missing required parameters: invoice and ledger" });
        }
        const result = reconcileInvoiceAndLedger(invoice, ledger);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-reconcile/contract-audit") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const contract = paramStr(url, body, "contract", "text", "clauses");
        const asOf = paramStr(url, body, "as_of");
        if (!contract) return sendJson(res, 400, { error: "Missing required parameter: contract" });
        const result = auditContractObligations(contract, asOf || undefined);
        return sendJson(res, 200, result);
      }

      // ── Miner 4: countersign-fx ────────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-fx/rate") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const currency = paramStr(url, body, "currency", "quote", "to_currency");
        if (!currency) return sendJson(res, 400, { error: "Missing required parameter: currency" });
        const result = await getUsdFxRate(currency);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-fx/convert") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const from = paramStr(url, body, "from_currency", "from", "base");
        const to = paramStr(url, body, "to_currency", "to", "quote");
        const rawAmount = paramStr(url, body, "amount", "value") || (typeof body.amount === "number" ? String(body.amount) : "");
        const amount = Number(rawAmount);
        if (!from || !to || !rawAmount || !Number.isFinite(amount)) {
          return sendJson(res, 400, { error: "Missing or invalid required parameters: from_currency, to_currency, amount" });
        }
        const result = await convertCurrency(from, to, amount);
        return sendJson(res, 200, result);
      }

      // ── Miner 5: countersign-netsec ────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-netsec/ssl") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const host = paramStr(url, body, "host", "hostname", "domain", "url");
        if (!host) return sendJson(res, 400, { error: "Missing required parameter: host" });
        const result = await verifySslCertificate(host);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-netsec/cve") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const cveId = paramStr(url, body, "cve_id", "cve", "id");
        if (!cveId) return sendJson(res, 400, { error: "Missing required parameter: cve_id" });
        const result = await lookupCveCvss(cveId);
        return sendJson(res, 200, result);
      }

      // ── Miner 6: countersign-maritime ──────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-maritime/vessel") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const vessel = paramStr(url, body, "vessel", "name", "imo", "mmsi");
        if (!vessel) return sendJson(res, 400, { error: "Missing required parameter: vessel" });
        const result = await lookupVesselTelemetry(vessel);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-maritime/port") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const port = paramStr(url, body, "port", "locode", "name");
        if (!port) return sendJson(res, 400, { error: "Missing required parameter: port" });
        const result = await checkPortCongestion(port);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-maritime/delay-risk") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const shipment = paramStr(url, body, "shipment", "route", "description");
        if (!shipment) return sendJson(res, 400, { error: "Missing required parameter: shipment" });
        const result = await assessShipmentDelayRisk(shipment);
        return sendJson(res, 200, result);
      }

      // ── Miner 7: countersign-biomed ────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-biomed/search") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const query = paramStr(url, body, "query", "topic", "question", "q");
        if (!query) return sendJson(res, 400, { error: "Missing required parameter: query" });
        const result = await searchAcademicLiterature(query);
        return sendJson(res, 200, result);
      }

      // ── Miner 8: countersign-filings ───────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-filings/monitor") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const entity = paramStr(url, body, "entity", "company", "ticker", "issuer", "query");
        const period = paramStr(url, body, "period", "window", "range") || "last 12 months";
        const query = paramStr(url, body, "query", "question", "prompt");
        const forms = paramStr(url, body, "forms", "form", "form_types");
        if (!entity) return sendJson(res, 400, { error: "Missing required parameter: entity" });
        const result = await monitorRegulatoryFilings(entity, period, {
          query: query || undefined,
          forms: forms || undefined,
        });
        return sendJson(res, 200, result);
      }

      // ── Miner 9: countersign-macro ─────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-macro/indicator") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const indicator = paramStr(url, body, "indicator", "metric", "series") || "unemployment rate";
        const country = paramStr(url, body, "country", "region", "iso");
        const rawYear = paramStr(url, body, "year") || (typeof body.year === "number" ? String(body.year) : "");
        const year = rawYear ? Number(rawYear) : null;
        if (!country) return sendJson(res, 400, { error: "Missing required parameter: country" });
        if (rawYear && (!Number.isFinite(year) || (year as number) < 1960 || (year as number) > 2035)) {
          return sendJson(res, 400, { error: "Invalid year parameter" });
        }
        const result = await getMacroEconomicIndicator(indicator, country, year);
        return sendJson(res, 200, result);
      }

      // ── Miner 10: countersign-dns ──────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-dns/lookup") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const name = paramStr(url, body, "name", "domain", "host");
        const recordType = paramStr(url, body, "record_type", "type") || "A";
        if (!name) return sendJson(res, 400, { error: "Missing required parameter: name" });
        const result = await lookupDnsRecord(name, recordType);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-dns/email-security") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const domain = paramStr(url, body, "domain", "name", "host");
        const recordType = paramStr(url, body, "record_type", "type") || "MX";
        if (!domain) return sendJson(res, 400, { error: "Missing required parameter: domain" });
        const result = await auditEmailSecurity(domain, recordType);
        return sendJson(res, 200, result);
      }

      // ── Miner 11: countersign-uptime ───────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-uptime/probe") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const target = paramStr(url, body, "url", "host", "endpoint", "domain");
        if (!target) return sendJson(res, 400, { error: "Missing required parameter: url" });
        const result = await probeServerUptime(target);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-uptime/api-health") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const target = paramStr(url, body, "url", "endpoint", "api_url");
        if (!target) return sendJson(res, 400, { error: "Missing required parameter: url" });
        const result = await checkApiHealth(target);
        return sendJson(res, 200, result);
      }

      // ── Miner 12: countersign-threat ───────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-threat/indicator") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const indicator = paramStr(url, body, "indicator", "ip", "domain", "url", "ioc");
        if (!indicator) return sendJson(res, 400, { error: "Missing required parameter: indicator" });
        const result = await checkThreatIndicator(indicator);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-threat/url-scan") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const target = paramStr(url, body, "url", "link", "target");
        if (!target) return sendJson(res, 400, { error: "Missing required parameter: url" });
        const result = await scanUrlVerdict(target);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-threat/ip-reputation") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const ip = paramStr(url, body, "ip", "indicator", "address");
        if (!ip) return sendJson(res, 400, { error: "Missing required parameter: ip" });
        const result = await assessIpReputation(ip);
        return sendJson(res, 200, result);
      }

      // ── Miner 13: countersign-intel ────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-intel/search") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const query = paramStr(url, body, "query", "topic", "q");
        const asOf = paramStr(url, body, "as_of", "before");
        if (!query) return sendJson(res, 400, { error: "Missing required parameter: query" });
        const result = await searchNews(query, asOf || undefined);
        return sendJson(res, 200, result);
      }

      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-intel/headlines") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const topic = paramStr(url, body, "topic", "query", "region", "q");
        const asOf = paramStr(url, body, "as_of", "before");
        if (!topic) return sendJson(res, 400, { error: "Missing required parameter: topic" });
        const result = await getNewsHeadlines(topic, asOf || undefined);
        return sendJson(res, 200, result);
      }

      // ── Miner 14: countersign-enrich ───────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-enrich/enrich") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const company = paramStr(url, body, "company", "domain", "name", "query");
        if (!company) return sendJson(res, 400, { error: "Missing required parameter: company" });
        const result = await enrichB2bEntity(company);
        return sendJson(res, 200, result);
      }

      // ── Miner 15: countersign-supply-chain ─────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-supply-chain/propagate") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const target = paramStr(url, body, "shipment", "organisation", "organization", "target", "port", "company", "query");
        if (!target) {
          return sendJson(res, 400, { error: "Missing required parameter: shipment or organisation (e.g. Woolworths Group, Port of Melbourne, DP World Australia)" });
        }
        const durationRaw = paramStr(url, body, "duration", "horizon");
        const modeRaw = paramStr(url, body, "mode");
        const scenarioRaw = paramStr(url, body, "scenario", "case");
        const asOf = paramStr(url, body, "as_of", "before");
        const contractTerms = paramStr(url, body, "contract_terms", "contract");
        const depthRaw = paramStr(url, body, "depth");
        const footprintState = paramStr(url, body, "footprint_state", "state");
        const footprintSector = paramStr(url, body, "footprint_sector", "sector");
        const result = await propagateSupplyChainDisruption({
          target,
          duration: (durationRaw as "24h" | "7d" | "30d") || undefined,
          mode: (modeRaw as "live" | "detonate" | "replay") || undefined,
          scenario: (scenarioRaw as "best" | "baseline" | "worst") || undefined,
          as_of: asOf || undefined,
          contract_terms: contractTerms || undefined,
          depth: depthRaw ? Number(depthRaw) : undefined,
          footprint_state: footprintState || undefined,
          footprint_sector: footprintSector || undefined,
        });
        return sendJson(res, 200, result);
      }

      // ── Bidirectional Reverse Discovery: Start from any plain-language user situation ──
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-supply-chain/situation") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const description = paramStr(url, body, "description", "situation", "query", "text");
        if (!description) {
          return sendJson(res, 400, {
            error: "Missing required parameter: description (describe what you do, sell, move, or host in plain words)",
          });
        }
        const stateRaw = paramStr(url, body, "state", "region");
        const domainRaw = paramStr(url, body, "domain", "website");
        const durationRaw = paramStr(url, body, "duration", "horizon");
        const scenarioRaw = paramStr(url, body, "scenario", "case");
        const backupRaw = body.has_backup_provider ?? url.searchParams.get("has_backup_provider");
        const hasBackup = backupRaw === true || backupRaw === "true" || backupRaw === "1";
        const bufferRaw = body.buffer_days ?? url.searchParams.get("buffer_days");
        const bufferDays = bufferRaw !== undefined && bufferRaw !== null && String(bufferRaw).trim() !== "" ? Number(bufferRaw) : undefined;
        const result = await analyzePlainLanguageSituation({
          description,
          state: stateRaw || undefined,
          domain: domainRaw || undefined,
          duration: (durationRaw as "24h" | "7d" | "30d") || undefined,
          scenario: (scenarioRaw as "best" | "baseline" | "worst") || undefined,
          has_backup_provider: hasBackup,
          buffer_days: bufferDays,
        });
        return sendJson(res, 200, result);
      }

      // ── Miner 16: countersign-peg ──────────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-peg/verify") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const stablecoin = paramStr(url, body, "stablecoin", "token", "symbol", "asset", "coin");
        const chain = paramStr(url, body, "chain", "network");
        if (!stablecoin) return sendJson(res, 400, { error: "Missing required parameter: stablecoin" });
        const result = await verifyStablecoinPeg(stablecoin, chain || undefined);
        return sendJson(res, 200, result);
      }

      // ── Miner 17: countersign-token-sec ────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-token-sec/verify") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const token = paramStr(url, body, "token", "address", "contract", "symbol");
        const chain = paramStr(url, body, "chain", "network") || "ethereum";
        if (!token) return sendJson(res, 400, { error: "Missing required parameter: token" });
        const result = await verifyTokenSecurity(token, chain);
        return sendJson(res, 200, result);
      }

      // ── Miner 18: countersign-txsign ───────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-txsign/signing-risk") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const payload = paramStr(url, body, "payload", "transaction", "tx", "data", "message", "typed_data");
        const chain = paramStr(url, body, "chain", "network") || "ethereum";
        const origin = paramStr(url, body, "origin", "site", "url", "domain");
        if (!payload) return sendJson(res, 400, { error: "Missing required parameter: payload" });
        const result = await assessTransactionSigningRisk(payload, chain, origin || undefined, runtime.screener);
        return sendJson(res, 200, result);
      }

      // ── Miner 19: countersign-addr-risk ────────────────────────────────────
      if ((method === "GET" || method === "POST") && p === "/api/miners/countersign-addr-risk/assess") {
        runtime.requestCount++;
        const body = method === "POST" ? await readBody(req) : {};
        const address = paramStr(url, body, "address", "wallet", "account", "contract");
        const chain = paramStr(url, body, "chain", "network") || "ethereum";
        if (!address) return sendJson(res, 400, { error: "Missing required parameter: address" });
        const result = await assessBlockchainAddressRisk(address, chain, runtime.screener);
        return sendJson(res, 200, result);
      }

      return sendJson(res, 404, { error: "not found" });
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      return sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  return { server, runtime };
}

async function ensureSanctionsIndex(screener: SanctionsScreener): Promise<void> {
  if (screener.isReady()) return;
  try {
    const data = await syncOfficialSanctions(SANCTIONS_FILE);
    screener.loadData(data);
    console.log(`[countersign-miners] synced ${data.entries.length} official sanctions records`);
  } catch (err) {
    console.error(`[countersign-miners] initial sanctions sync failed:`, err);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const screener = SanctionsScreener.fromFile(SANCTIONS_FILE);
  const { server } = createMinerServer(screener);

  server.listen(PORT, HOST, () => {
    console.log(`Countersign Miners listening on http://${HOST}:${PORT}`);
    console.log(`Sanctions index ready: ${screener.isReady()} (${screener.stats().total_records} records)`);
    void ensureSanctionsIndex(screener);
    void prewarmThreatFeeds().then((n) => console.log(`[countersign-miners] prewarmed ${n} threat-intelligence feeds`)).catch(() => {});
    // Refresh official government sanctions lists every 24 hours.
    setInterval(() => {
      syncOfficialSanctions(SANCTIONS_FILE)
        .then((data) => screener.loadData(data))
        .catch((err) => console.error("[countersign-miners] periodic sanctions refresh failed:", err));
    }, 24 * 60 * 60 * 1000).unref();
  });
}
