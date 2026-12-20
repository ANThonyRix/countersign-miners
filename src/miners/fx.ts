import { fetchJson } from "../lib/http.ts";

interface FrankfurterResponse {
  amount?: number;
  base?: string;
  date?: string;
  rates?: Record<string, number>;
}

interface BoCResponse {
  observations?: Array<{
    d?: string;
    FXUSDCAD?: { v?: string };
  }>;
}

interface OpenErApiResponse {
  result?: string;
  time_last_update_utc?: string;
  base_code?: string;
  rates?: Record<string, number>;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round6(n: number): number {
  return Math.round((n + Number.EPSILON) * 1_000_000) / 1_000_000;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeCurrency(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  const aliases: Record<string, string> = {
    EURO: "EUR", EUROS: "EUR", "€": "EUR",
    DOLLAR: "USD", DOLLARS: "USD", "$": "USD",
    POUND: "GBP", POUNDS: "GBP", STERLING: "GBP", "£": "GBP",
    KRONA: "SEK", KRONOR: "SEK",
    LOONIE: "CAD", "CANADIAN DOLLAR": "CAD",
    YEN: "JPY", "¥": "JPY",
    FRANC: "CHF",
  };
  if (aliases[cleaned]) return aliases[cleaned];
  const m = cleaned.match(/\b([A-Z]{3})\b/);
  return m ? m[1] : cleaned;
}

export interface FxRateResult {
  base: string;
  currency: string;
  pair: string;
  rate: number;
  as_of: string;
  source_quotes: Array<{ source: string; rate: number; date: string }>;
  spread_bps: number;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export async function getUsdFxRate(targetCurrency: string): Promise<FxRateResult> {
  const checkedAt = new Date().toISOString();
  const quote = normalizeCurrency(targetCurrency);
  const quotes: Array<{ source: string; rate: number; date: string }> = [];

  const [ecbRes, erRes, bocRes] = await Promise.all([
    fetchJson<FrankfurterResponse>(
      `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${encodeURIComponent(quote)}`,
      { timeoutMs: 7_000, cacheTtlMs: 120_000 },
    ),
    fetchJson<OpenErApiResponse>(
      "https://open.er-api.com/v6/latest/USD",
      { timeoutMs: 7_000, cacheTtlMs: 120_000 },
    ),
    quote === "CAD"
      ? fetchJson<BoCResponse>(
          "https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1",
          { timeoutMs: 7_000, cacheTtlMs: 120_000 },
        )
      : Promise.resolve({ ok: false, status: 0, data: undefined }),
  ]);

  if (ecbRes.ok && ecbRes.data?.rates?.[quote] && Number.isFinite(ecbRes.data.rates[quote])) {
    quotes.push({
      source: "European Central Bank via Frankfurter (api.frankfurter.dev)",
      rate: ecbRes.data.rates[quote],
      date: ecbRes.data.date ?? checkedAt.slice(0, 10),
    });
  }

  if (bocRes.ok && bocRes.data?.observations?.[0]?.FXUSDCAD?.v) {
    const val = Number(bocRes.data.observations[0].FXUSDCAD.v);
    if (Number.isFinite(val) && val > 0) {
      quotes.push({
        source: "Bank of Canada Valet API (bankofcanada.ca)",
        rate: val,
        date: bocRes.data.observations[0].d ?? checkedAt.slice(0, 10),
      });
    }
  }

  if (erRes.ok && erRes.data?.rates?.[quote] && Number.isFinite(erRes.data.rates[quote])) {
    quotes.push({
      source: "Open ExchangeRate-API (open.er-api.com)",
      rate: erRes.data.rates[quote],
      date: erRes.data.time_last_update_utc ? new Date(erRes.data.time_last_update_utc).toISOString().slice(0, 10) : checkedAt.slice(0, 10),
    });
  }

  if (quotes.length === 0) {
    throw Object.assign(new Error(`Unable to fetch live USD/${quote} FX rate from ECB, Bank of Canada, or Open ER-API.`), { status: 502 });
  }

  const rateValues = quotes.map((q) => q.rate);
  const med = round6(median(rateValues));
  const minR = Math.min(...rateValues);
  const maxR = Math.max(...rateValues);
  const spreadBps = med > 0 ? round2(((maxR - minR) / med) * 10_000) : 0;
  const asOf = quotes[0].date;
  const sources = quotes.map((q) => q.source);

  return {
    base: "USD",
    currency: quote,
    pair: `USD/${quote}`,
    rate: med,
    as_of: asOf,
    source_quotes: quotes,
    spread_bps: spreadBps,
    sources,
    confidence: quotes.length >= 2 ? 0.98 : 0.92,
    checked_at: checkedAt,
    answer: `1 USD = ${med} ${quote} (median across ${quotes.length} official/public FX source(s) as of ${asOf}: ${quotes.map((q) => `${q.source} = ${q.rate}`).join("; ")}).`,
  };
}

export interface CurrencyConvertResult {
  from_currency: string;
  to_currency: string;
  amount: number;
  rate: number;
  converted_amount: number;
  as_of: string;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export async function convertCurrency(fromRaw: string, toRaw: string, amount: number): Promise<CurrencyConvertResult> {
  const checkedAt = new Date().toISOString();
  const from = normalizeCurrency(fromRaw);
  const to = normalizeCurrency(toRaw);

  if (!Number.isFinite(amount) || amount < 0) {
    throw Object.assign(new Error("amount must be a non-negative finite number"), { status: 400 });
  }

  if (from === to) {
    return {
      from_currency: from,
      to_currency: to,
      amount,
      rate: 1,
      converted_amount: round2(amount),
      as_of: checkedAt.slice(0, 10),
      sources: ["Identity conversion (same ISO 4217 currency)"],
      confidence: 1,
      checked_at: checkedAt,
      answer: `${amount} ${from} = ${round2(amount)} ${to} (rate 1.0).`,
    };
  }

  const [ecbRes, erRes] = await Promise.all([
    fetchJson<FrankfurterResponse>(
      `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
      { timeoutMs: 7_000, cacheTtlMs: 120_000 },
    ),
    fetchJson<OpenErApiResponse>(
      `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`,
      { timeoutMs: 7_000, cacheTtlMs: 120_000 },
    ),
  ]);

  const quotes: Array<{ source: string; rate: number; date: string }> = [];
  if (ecbRes.ok && ecbRes.data?.rates?.[to] && Number.isFinite(ecbRes.data.rates[to])) {
    quotes.push({
      source: "European Central Bank via Frankfurter (api.frankfurter.dev)",
      rate: ecbRes.data.rates[to],
      date: ecbRes.data.date ?? checkedAt.slice(0, 10),
    });
  }
  if (erRes.ok && erRes.data?.rates?.[to] && Number.isFinite(erRes.data.rates[to])) {
    quotes.push({
      source: "Open ExchangeRate-API (open.er-api.com)",
      rate: erRes.data.rates[to],
      date: erRes.data.time_last_update_utc ? new Date(erRes.data.time_last_update_utc).toISOString().slice(0, 10) : checkedAt.slice(0, 10),
    });
  }

  if (quotes.length === 0) {
    throw Object.assign(new Error(`Unable to resolve FX rate for ${from} -> ${to}. Verify ISO 4217 currency codes.`), { status: 400 });
  }

  const rate = round6(median(quotes.map((q) => q.rate)));
  const converted = round2(amount * rate);
  const asOf = quotes[0].date;

  return {
    from_currency: from,
    to_currency: to,
    amount,
    rate,
    converted_amount: converted,
    as_of: asOf,
    sources: quotes.map((q) => q.source),
    confidence: quotes.length >= 2 ? 0.98 : 0.93,
    checked_at: checkedAt,
    answer: `${amount} ${from} = ${converted} ${to} at mid-market rate 1 ${from} = ${rate} ${to} as of ${asOf} (${quotes.map((q) => q.source).join("; ")}).`,
  };
}
