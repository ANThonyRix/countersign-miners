import { getCached, setCached } from "./http.ts";

export interface ChainConfig {
  canonical: string;
  displayName: string;
  kind: "evm" | "solana";
  chainId?: number;
  llamaPrefix: string;
  goplusChainId: string;
  rpcs: string[];
  aliases: string[];
}

export const CHAINS: ChainConfig[] = [
  {
    canonical: "ethereum",
    displayName: "Ethereum",
    kind: "evm",
    chainId: 1,
    llamaPrefix: "ethereum",
    goplusChainId: "1",
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com", "https://rpc.ankr.com/eth"],
    aliases: ["eth", "ethereum", "mainnet", "erc20", "erc-20", "1", "0x1"],
  },
  {
    canonical: "base",
    displayName: "Base",
    kind: "evm",
    chainId: 8453,
    llamaPrefix: "base",
    goplusChainId: "8453",
    rpcs: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    aliases: ["base", "base-mainnet", "8453", "0x2105"],
  },
  {
    canonical: "arbitrum",
    displayName: "Arbitrum",
    kind: "evm",
    chainId: 42161,
    llamaPrefix: "arbitrum",
    goplusChainId: "42161",
    rpcs: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    aliases: ["arb", "arbitrum", "arbitrum-one", "arb1", "42161", "0xa4b1"],
  },
  {
    canonical: "optimism",
    displayName: "Optimism",
    kind: "evm",
    chainId: 10,
    llamaPrefix: "optimism",
    goplusChainId: "10",
    rpcs: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"],
    aliases: ["op", "optimism", "op-mainnet", "10", "0xa"],
  },
  {
    canonical: "polygon",
    displayName: "Polygon",
    kind: "evm",
    chainId: 137,
    llamaPrefix: "polygon",
    goplusChainId: "137",
    rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon-rpc.com"],
    aliases: ["matic", "pol", "polygon", "polygon-pos", "137", "0x89"],
  },
  {
    canonical: "bsc",
    displayName: "BNB Smart Chain",
    kind: "evm",
    chainId: 56,
    llamaPrefix: "bsc",
    goplusChainId: "56",
    rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.binance.org"],
    aliases: ["bsc", "bnb", "bnb-chain", "binance", "bep20", "56", "0x38"],
  },
  {
    canonical: "avalanche",
    displayName: "Avalanche C-Chain",
    kind: "evm",
    chainId: 43114,
    llamaPrefix: "avax",
    goplusChainId: "43114",
    rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"],
    aliases: ["avax", "avalanche", "avalanche-c", "43114", "0xa86a"],
  },
  {
    canonical: "solana",
    displayName: "Solana",
    kind: "solana",
    llamaPrefix: "solana",
    goplusChainId: "solana",
    rpcs: ["https://api.mainnet-beta.solana.com"],
    aliases: ["sol", "solana", "spl"],
  },
];

export function resolveChain(raw?: string): ChainConfig {
  const cleaned = (raw ?? "ethereum").trim().toLowerCase();
  for (const c of CHAINS) {
    if (c.canonical === cleaned || c.aliases.includes(cleaned)) return c;
  }
  for (const c of CHAINS) {
    if (cleaned.includes(c.canonical)) return c;
  }
  return CHAINS[0]; // default Ethereum
}

export function isEvmAddress(raw: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(raw.trim());
}

export function isSolanaAddress(raw: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw.trim());
}

export function extractEvmAddresses(text: string): string[] {
  const matches = text.match(/0x[0-9a-fA-F]{40}\b/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const low = m.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(low);
    }
  }
  return out;
}

export async function evmRpcCall<T = string>(
  chain: ChainConfig,
  method: string,
  params: unknown[],
  timeoutMs = 5_000,
): Promise<{ ok: boolean; result?: T; rpc?: string; error?: string }> {
  if (chain.kind !== "evm" || chain.rpcs.length === 0) {
    return { ok: false, error: `No EVM RPC configured for ${chain.canonical}` };
  }
  const cacheKey = `rpc:${chain.canonical}:${method}:${JSON.stringify(params)}`;
  const cached = getCached<{ ok: boolean; result?: T; rpc?: string; error?: string }>(cacheKey);
  if (cached) return cached;

  let lastError = "RPC request failed";
  for (const rpc of chain.rpcs) {
    try {
      const res = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status} from ${rpc}`;
        continue;
      }
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error) {
        lastError = json.error.message ?? "RPC error";
        continue;
      }
      const out = { ok: true, result: json.result, rpc };
      setCached(cacheKey, out, 90_000);
      return out;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastError };
}

// EIP-1967 implementation slot + ZeppelinOS (Circle FiatTokenProxy) implementation slot + EIP-1967 beacon slot
const EIP1967_IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const ZEPPELINOS_IMPL_SLOT = "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function parseSlotAddress(slotHex?: string): string | null {
  if (!slotHex || !slotHex.startsWith("0x") || slotHex.length < 42) return null;
  const addr = "0x" + slotHex.slice(-40).toLowerCase();
  return addr === ZERO_ADDRESS ? null : addr;
}

export async function resolveEvmProxyImplementation(
  chain: ChainConfig,
  address: string,
): Promise<{ isProxy: boolean; implementation: string | null }> {
  const [eip1967, zos] = await Promise.all([
    evmRpcCall<string>(chain, "eth_getStorageAt", [address, EIP1967_IMPL_SLOT, "latest"], 4_500),
    evmRpcCall<string>(chain, "eth_getStorageAt", [address, ZEPPELINOS_IMPL_SLOT, "latest"], 4_500),
  ]);
  const impl = parseSlotAddress(eip1967.result) ?? parseSlotAddress(zos.result);
  return { isProxy: impl !== null, implementation: impl };
}

export function decodeAbiString(hex?: string): string | null {
  if (!hex || hex === "0x" || hex.length < 66) return null;
  const clean = hex.slice(2);
  try {
    // Dynamic ABI string: offset (32B) + length (32B) + data
    if (clean.length >= 128) {
      const offset = parseInt(clean.slice(0, 64), 16) * 2;
      if (offset === 64 && clean.length >= 128) {
        const len = parseInt(clean.slice(64, 128), 16);
        if (len > 0 && len <= 128 && clean.length >= 128 + len * 2) {
          const bytes = Buffer.from(clean.slice(128, 128 + len * 2), "hex");
          const s = bytes.toString("utf8").replace(/\0/g, "").trim();
          if (s) return s;
        }
      }
    }
    // Fallback bytes32 string (e.g. MKR / older ERC-20)
    const bytes = Buffer.from(clean.slice(0, 64), "hex");
    const s = bytes.toString("utf8").replace(/\0/g, "").trim();
    return s && /^[\x20-\x7E]+$/.test(s) ? s : null;
  } catch {
    return null;
  }
}

export interface KnownAddressLabel {
  name: string;
  category: "sanctioned_mixer" | "exploit" | "drainer" | "trusted_router" | "canonical_token" | "burn";
  risk: "critical" | "high" | "low";
  note: string;
}

// High-signal verified Ethereum/EVM addresses (OFAC-sanctioned mixers, major exploiters, canonical routers)
export const KNOWN_EVM_ADDRESSES: Record<string, KnownAddressLabel> = {
  // Burn & Zero
  "0x0000000000000000000000000000000000000000": {
    name: "Zero Address",
    category: "burn",
    risk: "high",
    note: "Null/zero address (0x000...000); assets sent here are permanently unrecoverable.",
  },
  "0x000000000000000000000000000000000000dead": {
    name: "Burn Address (0x...dEaD)",
    category: "burn",
    risk: "high",
    note: "Common burn address; funds transferred here cannot be recovered.",
  },
  // Tornado Cash OFAC SDN designated contracts
  "0x8589427373d6d84e98730d7795d8f6f8731fda16": {
    name: "Tornado Cash: Router",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash Router contract (crypto mixer).",
  },
  "0xd90e2f925da726b50c4ed8d0fb90ad053324f31b": {
    name: "Tornado Cash: Router (Proxy)",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash proxy router.",
  },
  "0x722122df12d4e14e13ac3b6895a86e84145b6967": {
    name: "Tornado Cash: Proxy",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash proxy contract.",
  },
  "0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc": {
    name: "Tornado Cash: 0.1 ETH Pool",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash 0.1 ETH mixer pool.",
  },
  "0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936": {
    name: "Tornado Cash: 1 ETH Pool",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash 1 ETH mixer pool.",
  },
  "0x910cbd523d972eb0a6f4cae4618ad62622b39dbf": {
    name: "Tornado Cash: 10 ETH Pool",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash 10 ETH mixer pool.",
  },
  "0xa160cdab225685da1d56aa342ad8841c3b53f291": {
    name: "Tornado Cash: 100 ETH Pool",
    category: "sanctioned_mixer",
    risk: "critical",
    note: "OFAC SDN-designated Tornado Cash 100 ETH mixer pool.",
  },
  // High-profile OFAC-designated exploiters (Lazarus / Ronin Bridge)
  "0x098b716b8aaf21512996dc57eb0615e2383e2f96": {
    name: "Ronin Bridge Exploiter (Lazarus Group)",
    category: "exploit",
    risk: "critical",
    note: "OFAC SDN-designated Lazarus Group / Ronin Bridge exploit address.",
  },
  // Canonical trusted protocol routers / Permit2
  "0x000000000022d473030f116ddee9f6b43ac78ba3": {
    name: "Uniswap Permit2 Canonical Contract",
    category: "trusted_router",
    risk: "low",
    note: "Canonical Permit2 contract; safe as verifyingContract, but always inspect the inner spender address.",
  },
  "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad": {
    name: "Uniswap Universal Router",
    category: "trusted_router",
    risk: "low",
    note: "Canonical Uniswap Universal Router contract.",
  },
  "0x1111111254eeb25477b68fb85ed929f73a960582": {
    name: "1inch Aggregation Router v5",
    category: "trusted_router",
    risk: "low",
    note: "Canonical 1inch v5 aggregation router.",
  },
  "0x111111125421ca6dc452d289314280a0f8842a65": {
    name: "1inch Aggregation Router v6",
    category: "trusted_router",
    risk: "low",
    note: "Canonical 1inch v6 aggregation router.",
  },
  "0x00000000000000adc04c56bf30ac9d3c0aaf14dc": {
    name: "OpenSea Seaport 1.5",
    category: "trusted_router",
    risk: "low",
    note: "Canonical OpenSea Seaport 1.5 exchange contract; inspect consideration items to verify non-zero payment.",
  },
  "0x0000000000000068f116a894984e2db1123eb395": {
    name: "OpenSea Seaport 1.6",
    category: "trusted_router",
    risk: "low",
    note: "Canonical OpenSea Seaport 1.6 exchange contract; inspect consideration items to verify non-zero payment.",
  },
};

export interface CanonicalTokenInfo {
  symbol: string;
  name: string;
  issuer: string;
  regulatedStablecoin?: boolean;
  coingeckoId: string;
  pegCurrency?: "USD" | "EUR";
  addresses: Record<string, string>; // canonical chain -> lowercase (or base58 for solana) address
}

export const CANONICAL_TOKENS: CanonicalTokenInfo[] = [
  {
    symbol: "USDC",
    name: "USD Coin",
    issuer: "Circle",
    regulatedStablecoin: true,
    coingeckoId: "usd-coin",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      base: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      arbitrum: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
      optimism: "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
      polygon: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
      avalanche: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
      bsc: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
      solana: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    },
  },
  {
    symbol: "USDT",
    name: "Tether USD",
    issuer: "Tether",
    regulatedStablecoin: true,
    coingeckoId: "tether",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0xdac17f958d2ee523a2206206994597c13d831ec7",
      arbitrum: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
      optimism: "0x94b008aa00579c1307b0ef2c499ad98a8ce58e58",
      polygon: "0xc2132d05d31c914a87c6611c10748aeb04b58e8f",
      avalanche: "0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7",
      bsc: "0x55d398326f99059ff775485246999027b3197955",
      solana: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    },
  },
  {
    symbol: "DAI",
    name: "Dai Stablecoin",
    issuer: "MakerDAO / Sky",
    regulatedStablecoin: false,
    coingeckoId: "dai",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x6b175474e89094c44da98b954eedeac495271d0f",
      base: "0x50c5725949a6f0c72e6c4a641f24049a917db0cb",
      arbitrum: "0xda10009cbd5d07dd0cecc66161fc93d7c9000da1",
      optimism: "0xda10009cbd5d07dd0cecc66161fc93d7c9000da1",
      polygon: "0x8f3cf7ad23cd3cadbd9735aff958023239c6a063",
    },
  },
  {
    symbol: "USDS",
    name: "Sky Dollar",
    issuer: "Sky",
    regulatedStablecoin: false,
    coingeckoId: "usds",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0xdc035d45d973e3ec169d2276ddab16f1e407384f",
      base: "0x820c137fa70c8691f0e44dc420a5e53c168921dc",
    },
  },
  {
    symbol: "USDE",
    name: "Ethena USDe",
    issuer: "Ethena",
    regulatedStablecoin: false,
    coingeckoId: "ethena-usde",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x4c9edd5852cd905f086c759e8383e09bff1e68b3",
    },
  },
  {
    symbol: "PYUSD",
    name: "PayPal USD",
    issuer: "Paxos / PayPal",
    regulatedStablecoin: true,
    coingeckoId: "paypal-usd",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x6c3ea9036406852006290770bedfcaba0e23a0e8",
      solana: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
    },
  },
  {
    symbol: "FDUSD",
    name: "First Digital USD",
    issuer: "First Digital",
    regulatedStablecoin: true,
    coingeckoId: "first-digital-usd",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409",
      bsc: "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409",
    },
  },
  {
    symbol: "FRAX",
    name: "Frax",
    issuer: "Frax Finance",
    regulatedStablecoin: false,
    coingeckoId: "frax",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x853d955acef822db058eb8505911ed77f175b99e",
    },
  },
  {
    symbol: "TUSD",
    name: "TrueUSD",
    issuer: "Techteryx",
    regulatedStablecoin: true,
    coingeckoId: "true-usd",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x0000000000085d4780b73119b644ae5ecd22b376",
    },
  },
  {
    symbol: "CRVUSD",
    name: "crvUSD",
    issuer: "Curve Finance",
    regulatedStablecoin: false,
    coingeckoId: "crvusd",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e",
    },
  },
  {
    symbol: "GHO",
    name: "GHO",
    issuer: "Aave DAO",
    regulatedStablecoin: false,
    coingeckoId: "gho",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f",
    },
  },
  {
    symbol: "RLUSD",
    name: "Ripple USD",
    issuer: "Ripple",
    regulatedStablecoin: true,
    coingeckoId: "ripple-usd",
    pegCurrency: "USD",
    addresses: {
      ethereum: "0x8292bb45bf1ee4d140127049757c2e0ff06317ed",
    },
  },
  {
    symbol: "EURC",
    name: "EURC",
    issuer: "Circle",
    regulatedStablecoin: true,
    coingeckoId: "euro-coin",
    pegCurrency: "EUR",
    addresses: {
      ethereum: "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c",
      base: "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42",
      avalanche: "0xc891eb4cbdeff6e073e859e987815ed1505c2acd",
    },
  },
  {
    symbol: "WETH",
    name: "Wrapped Ether",
    issuer: "Canonical WETH9",
    coingeckoId: "weth",
    addresses: {
      ethereum: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      base: "0x4200000000000000000000000000000000000006",
      optimism: "0x4200000000000000000000000000000000000006",
      arbitrum: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
    },
  },
  {
    symbol: "WBTC",
    name: "Wrapped BTC",
    issuer: "BitGo",
    coingeckoId: "wrapped-bitcoin",
    addresses: {
      ethereum: "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
      arbitrum: "0x2f2a2543b76a4166549f7aaab2e75bef0aefc5b0",
    },
  },
  {
    symbol: "CBBTC",
    name: "Coinbase Wrapped BTC",
    issuer: "Coinbase",
    coingeckoId: "coinbase-wrapped-btc",
    addresses: {
      ethereum: "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
      base: "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
    },
  },
];

export function findCanonicalTokenByAddress(chain: string, address: string): CanonicalTokenInfo | undefined {
  const norm = chain === "solana" ? address.trim() : address.trim().toLowerCase();
  return CANONICAL_TOKENS.find((t) => {
    const expected = t.addresses[chain];
    if (!expected) return false;
    return chain === "solana" ? expected === norm : expected.toLowerCase() === norm;
  });
}

export function findCanonicalTokenBySymbol(symbol: string): CanonicalTokenInfo | undefined {
  const norm = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CANONICAL_TOKENS.find((t) => t.symbol === norm || t.name.toUpperCase().replace(/[^A-Z0-9]/g, "") === norm);
}
