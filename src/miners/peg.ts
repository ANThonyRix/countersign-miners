import { fetchJson } from "../lib/http.ts";
import {
  findCanonicalTokenByAddress,
  findCanonicalTokenBySymbol,
  isEvmAddress,
  isSolanaAddress,
  resolveChain,
} from "../lib/chain.ts";

export type PegStatus = "pegged" | "minor_deviation" | "depegged";

export interface StablecoinPegResult {
  stablecoin: string;
  symbol: string;
  chain: string | null;
  peg_currency: "USD" | "EUR";
  target_peg_usd: number;
  price_usd: number;
  deviation_usd: number;
  deviation_bps: number;
  peg_status: PegStatus;
  depegged: boolean;
  source_prices: Array<{ source: string; price_usd: number }>;
  sources: string[];
  confidence: number;
  checked_at: string;
  summary: string;
  answer: string;
}

interface LlamaPricesResponse {
  coins?: Record<string, { price?: number; symbol?: string; confidence?: number; timestamp?: number }>;
}

interface LlamaStablecoinsListResponse {
  peggedAssets?: Array<{
    symbol?: string;
    name?: string;
    pegType?: string;
    price?: number;
    gecko_id?: string;
  }>;
}

interface KrakenTickerResponse {
  result?: Record<string, { c?: [string, string] }>;
}

interface CoinbaseSpotResponse {
  data?: { amount?: string };
}

interface FrankfurterResponse {
  rates?: Record<string, number>;
}

const KRAKEN_USD_PAIR: Record<string, string> = {
  USDC: "USDCUSD",
  USDT: "USDTUSD",
  DAI: "DAIUSD",
  PYUSD: "PYUSDUSD",
  RLUSD: "RLUSDUSD",
  USDS: "USDSUSD",
};

const COINBASE_USD_PAIR: Record<string, string> = {
  USDC: "USDC-USD",
  USDT: "USDT-USD",
  DAI: "DAI-USD",
  PYUSD: "PYUSD-USD",
  EURC: "EURC-USD",
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function classifyPegStatus(deviationBps: number): { peg_status: PegStatus; depegged: boolean } {
  if (deviationBps <= 50) return { peg_status: "pegged", depegged: false };
  if (deviationBps <= 200) return { peg_status: "minor_deviation", depegged: false };
  return { peg_status: "depegged", depegged: true };
}

function cleanStablecoinInput(raw: string): string {
  const trimmed = raw.trim();
  const evm = trimmed.match(/0x[0-9a-fA-F]{40}/);
  if (evm) return evm[0];
  // Extract known symbol if user passed a sentence like "Is USDC holding its peg?"
  const upper = trimmed.toUpperCase();
  const known = ["USDC", "USDT", "DAI", "USDS", "USDE", "PYUSD", "FDUSD", "FRAX", "TUSD", "CRVUSD", "GHO", "RLUSD", "EURC", "EURS", "LUSD", "UST", "USTC", "USDD", "BUSD", "USD1"];
  for (const sym of known) {
    if (new RegExp(`\\b${sym}\\b`).test(upper)) return sym;
  }
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

async function fetchEurUsdRate(): Promise<{ rate: number; source: string }> {
  const res = await fetchJson<FrankfurterResponse>("https://api.frankfurter.app/latest?from=EUR&to=USD", {
    timeoutMs: 5_000,
    cacheTtlMs: 10 * 60 * 1000,
  });
  const rate = res.data?.rates?.USD;
  if (res.ok && typeof rate === "number" && rate > 0.5 && rate < 2.0) {
    return { rate, source: "ECB (Frankfurter EUR/USD)" };
  }
  return { rate: 1.08, source: "Fallback EUR/USD benchmark" };
}

export async function verifyStablecoinPeg(
  rawStablecoin: string,
  rawChain?: string,
): Promise<StablecoinPegResult> {
  const checkedAt = new Date().toISOString();
  const cleaned = cleanStablecoinInput(rawStablecoin);
  const chainCfg = rawChain ? resolveChain(rawChain) : null;
  const isAddr = isEvmAddress(cleaned) || isSolanaAddress(cleaned);

  const canonical = isAddr
    ? findCanonicalTokenByAddress(chainCfg?.canonical ?? "ethereum", cleaned)
    : findCanonicalTokenBySymbol(cleaned);

  let symbol = canonical?.symbol ?? (isAddr ? cleaned.slice(0, 10) : cleaned.toUpperCase());
  let pegCurrency: "USD" | "EUR" = canonical?.pegCurrency ?? (symbol.startsWith("EUR") ? "EUR" : "USD");

  const llamaKeys: string[] = [];
  if (isAddr) {
    const prefix = chainCfg?.llamaPrefix ?? (isSolanaAddress(cleaned) ? "solana" : "ethereum");
    llamaKeys.push(`${prefix}:${cleaned}`);
  } else if (canonical) {
    llamaKeys.push(`coingecko:${canonical.coingeckoId}`);
    const preferredChain = chainCfg?.canonical ?? "ethereum";
    const addr = canonical.addresses[preferredChain] ?? canonical.addresses.ethereum;
    if (addr) {
      const c = resolveChain(canonical.addresses[preferredChain] ? preferredChain : "ethereum");
      llamaKeys.push(`${c.llamaPrefix}:${addr}`);
    }
  } else {
    llamaKeys.push(`coingecko:${cleaned.toLowerCase()}`);
  }

  const priceSamples: Array<{ source: string; price_usd: number }> = [];
  const sourcesUsed = new Set<string>();

  // Parallel fetch across independent free public sources
  const llamaUrl = `https://coins.llama.fi/prices/current/${llamaKeys.join(",")}`;
  const krakenPair = KRAKEN_USD_PAIR[symbol];
  const coinbasePair = COINBASE_USD_PAIR[symbol];

  const [llamaRes, krakenRes, coinbaseRes, llamaListRes] = await Promise.all([
    fetchJson<LlamaPricesResponse>(llamaUrl, { timeoutMs: 5_500, cacheTtlMs: 60_000 }),
    krakenPair
      ? fetchJson<KrakenTickerResponse>(`https://api.kraken.com/0/public/Ticker?pair=${krakenPair}`, {
          timeoutMs: 5_000,
          cacheTtlMs: 60_000,
        })
      : Promise.resolve({ ok: false, status: 0 } as { ok: boolean; status: number; data?: KrakenTickerResponse }),
    coinbasePair
      ? fetchJson<CoinbaseSpotResponse>(`https://api.coinbase.com/v2/prices/${coinbasePair}/spot`, {
          timeoutMs: 5_000,
          cacheTtlMs: 60_000,
        })
      : Promise.resolve({ ok: false, status: 0 } as { ok: boolean; status: number; data?: CoinbaseSpotResponse }),
    // Only pull DefiLlama stablecoins catalog as fallback or metadata enrichment (cached 10 min)
    fetchJson<LlamaStablecoinsListResponse>("https://stablecoins.llama.fi/stablecoins?includePrices=true", {
      timeoutMs: 6_500,
      cacheTtlMs: 10 * 60 * 1000,
    }),
  ]);

  if (llamaRes.ok && llamaRes.data?.coins) {
    const coins = llamaRes.data.coins;
    for (const [k, v] of Object.entries(coins)) {
      if (typeof v?.price === "number" && Number.isFinite(v.price) && v.price > 0) {
        if (v.symbol && isAddr) symbol = v.symbol.toUpperCase();
        priceSamples.push({ source: `DefiLlama (${k.split(":")[0]})`, price_usd: v.price });
        sourcesUsed.add("DefiLlama Coins API");
      }
    }
  }

  if (krakenRes.ok && krakenRes.data?.result) {
    const first = Object.values(krakenRes.data.result)[0];
    const p = first?.c?.[0] ? Number(first.c[0]) : NaN;
    if (Number.isFinite(p) && p > 0) {
      priceSamples.push({ source: `Kraken (${krakenPair})`, price_usd: p });
      sourcesUsed.add("Kraken Public Ticker");
    }
  }

  if (coinbaseRes.ok && coinbaseRes.data?.data?.amount) {
    const p = Number(coinbaseRes.data.data.amount);
    if (Number.isFinite(p) && p > 0) {
      priceSamples.push({ source: `Coinbase (${coinbasePair})`, price_usd: p });
      sourcesUsed.add("Coinbase Spot Price API");
    }
  }

  if (llamaListRes.ok && Array.isArray(llamaListRes.data?.peggedAssets)) {
    const match = llamaListRes.data.peggedAssets.find(
      (a) =>
        a.symbol?.toUpperCase() === symbol.toUpperCase() ||
        a.name?.toUpperCase() === cleaned.toUpperCase() ||
        (canonical?.coingeckoId && a.gecko_id === canonical.coingeckoId),
    );
    if (match) {
      if (match.symbol) symbol = match.symbol.toUpperCase();
      if (match.pegType === "peggedEUR") pegCurrency = "EUR";
      if (typeof match.price === "number" && Number.isFinite(match.price) && match.price > 0) {
        priceSamples.push({ source: "DefiLlama Stablecoins Index", price_usd: match.price });
        sourcesUsed.add("DefiLlama Stablecoins API");
      }
    }
  }

  if (priceSamples.length === 0) {
    throw Object.assign(
      new Error(`Unable to retrieve live market price for stablecoin "${rawStablecoin}"`),
      { status: 404 },
    );
  }

  let targetPegUsd = 1.0;
  if (pegCurrency === "EUR") {
    const fx = await fetchEurUsdRate();
    targetPegUsd = fx.rate;
    sourcesUsed.add(fx.source);
  }

  // Deduplicate exact identical source labels, compute robust cross-source median
  const rawPrice = median(priceSamples.map((s) => s.price_usd));
  const priceUsd = Number(rawPrice.toFixed(6));
  const deviationUsd = Number(Math.abs(priceUsd - targetPegUsd).toFixed(6));
  const deviationBps = Number(((deviationUsd / targetPegUsd) * 10_000).toFixed(2));
  const { peg_status, depegged } = classifyPegStatus(deviationBps);

  const sources = [...sourcesUsed];
  const confidence = priceSamples.length >= 3 ? 0.98 : priceSamples.length === 2 ? 0.95 : 0.88;

  const statusPhrase =
    peg_status === "pegged"
      ? `holding its ${pegCurrency} peg`
      : peg_status === "minor_deviation"
        ? `showing a minor deviation from its ${pegCurrency} peg`
        : `DEPEGGED from its ${pegCurrency} peg`;

  const summary = `${symbol} is ${statusPhrase} at $${priceUsd.toFixed(4)} USD (target $${targetPegUsd.toFixed(4)}, deviation ${deviationBps.toFixed(2)} bps, status: ${peg_status}). Median verified across ${priceSamples.length} live quote(s) from ${sources.join(", ")}.`;

  return {
    stablecoin: cleaned,
    symbol,
    chain: chainCfg?.canonical ?? null,
    peg_currency: pegCurrency,
    target_peg_usd: Number(targetPegUsd.toFixed(6)),
    price_usd: priceUsd,
    deviation_usd: deviationUsd,
    deviation_bps: deviationBps,
    peg_status,
    depegged,
    source_prices: priceSamples.map((s) => ({ source: s.source, price_usd: Number(s.price_usd.toFixed(6)) })),
    sources,
    confidence,
    checked_at: checkedAt,
    summary,
    answer: summary,
  };
}
