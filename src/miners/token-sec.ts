import { fetchJson } from "../lib/http.ts";
import {
  decodeAbiString,
  evmRpcCall,
  findCanonicalTokenByAddress,
  findCanonicalTokenBySymbol,
  isEvmAddress,
  isSolanaAddress,
  resolveChain,
  resolveEvmProxyImplementation,
} from "../lib/chain.ts";

export type TokenRiskLevel = "low" | "medium" | "high" | "critical";

export interface TokenSecurityResult {
  token: string;
  chain: string;
  symbol: string | null;
  name: string | null;
  is_contract: boolean;
  is_proxy: boolean;
  implementation_address: string | null;
  is_open_source: boolean | null;
  honeypot: boolean;
  can_mint: boolean;
  can_freeze: boolean;
  buy_tax_percent: number | null;
  sell_tax_percent: number | null;
  fake_impersonation: boolean;
  risk_level: TokenRiskLevel;
  findings: string[];
  sources: string[];
  confidence: number;
  checked_at: string;
  summary: string;
  answer: string;
}

interface GoPlusEvmTokenEntry {
  token_name?: string;
  token_symbol?: string;
  is_honeypot?: string;
  is_mintable?: string;
  is_blacklisted?: string;
  transfer_pausable?: string;
  is_proxy?: string;
  is_open_source?: string;
  buy_tax?: string;
  sell_tax?: string;
  cannot_sell_all?: string;
  cannot_buy?: string;
  owner_change_balance?: string;
  hidden_owner?: string;
  selfdestruct?: string;
  slippage_modifiable?: string;
  trust_list?: string;
  is_in_cex?: { listed?: string; cex_list?: string[] };
}

interface GoPlusEvmResponse {
  code?: number;
  result?: Record<string, GoPlusEvmTokenEntry>;
}

interface GoPlusSolanaEntry {
  metadata?: { name?: string; symbol?: string };
  mintable?: { status?: string };
  freezable?: { status?: string };
  balance_mutable_authority?: { status?: string };
  closable?: { status?: string };
  non_transferable?: string;
  trusted_token?: number;
}

interface GoPlusSolanaResponse {
  code?: number;
  result?: Record<string, GoPlusSolanaEntry>;
}

interface HoneypotIsResponse {
  token?: { name?: string; symbol?: string };
  summary?: { risk?: string; riskLevel?: number; flags?: Array<{ flag?: string; description?: string }> };
  simulationSuccess?: boolean;
  honeypotResult?: { isHoneypot?: boolean; honeypotReason?: string };
  simulationResult?: { buyTax?: number; sellTax?: number; transferTax?: number };
  contractCode?: { openSource?: boolean; isProxy?: boolean };
}

// 4-byte EVM function selectors scanned in bytecode (direct or proxy implementation)
const MINT_SELECTORS = ["40c10f19", "a0712d68", "6a627842", "4e6ec247"]; // mint(address,uint256), mint(uint256), mint(address), issue(uint256)
const FREEZE_SELECTORS = [
  "f9f92be4", // blacklist(address) - Circle USDC
  "0ecb93c0", // addBlackList(address) - Tether USDT
  "44337ea1", // blacklist(address) variant
  "8d1fdf2f", // freeze(address)
  "e724529c", // freezeAccount(address,bool)
  "8456cb59", // pause()
];

function bytecodeHasAnySelector(bytecodeHex: string, selectors: string[]): boolean {
  const lower = bytecodeHex.toLowerCase();
  return selectors.some((sel) => lower.includes(`63${sel}`) || lower.includes(sel));
}

function parseTaxPercent(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  // GoPlus returns fraction (e.g. "0.05" = 5%), Honeypot.is returns percent (e.g. 5)
  return n;
}

export function computeTokenRiskGrade(params: {
  honeypot: boolean;
  fakeImpersonation: boolean;
  canMint: boolean;
  canFreeze: boolean;
  isProxy: boolean;
  isOpenSource: boolean | null;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  ownerChangeBalance: boolean;
  hiddenOwner: boolean;
  selfDestruct: boolean;
  trustListed: boolean;
  canonicalRegulated: boolean;
}): TokenRiskLevel {
  if (params.honeypot || params.fakeImpersonation || params.selfDestruct) return "critical";
  if ((params.sellTaxPct ?? 0) >= 25 || (params.buyTaxPct ?? 0) >= 25) return "critical";
  if (!params.canonicalRegulated && !params.trustListed && (params.ownerChangeBalance || params.hiddenOwner)) {
    return "high";
  }
  if ((params.sellTaxPct ?? 0) >= 10 || (params.buyTaxPct ?? 0) >= 10 || params.isOpenSource === false) {
    return "high";
  }
  // Canonical regulated issuers (USDC, USDT, PYUSD, EURC) have admin mint/freeze by design -> medium (not critical/high)
  if (params.canonicalRegulated) {
    return params.canFreeze || params.canMint ? "medium" : "low";
  }
  if (params.trustListed) {
    return params.canFreeze || params.canMint || params.isProxy ? "low" : "low";
  }
  let score = 0;
  if (params.canMint) score += 2;
  if (params.canFreeze) score += 2;
  if (params.isProxy) score += 1;
  if ((params.sellTaxPct ?? 0) >= 3 || (params.buyTaxPct ?? 0) >= 3) score += 2;
  if (score >= 4) return "high";
  if (score >= 2) return "medium";
  return "low";
}

export async function verifyTokenSecurity(rawToken: string, rawChain = "ethereum"): Promise<TokenSecurityResult> {
  const checkedAt = new Date().toISOString();
  const chainCfg = resolveChain(rawChain);
  const trimmed = rawToken.trim();

  // Resolve symbol to canonical address on target chain when a ticker like "USDC" is supplied
  let address = trimmed;
  if (!isEvmAddress(trimmed) && !isSolanaAddress(trimmed)) {
    const bySym = findCanonicalTokenBySymbol(trimmed);
    const mapped = bySym?.addresses[chainCfg.canonical];
    if (!mapped) {
      throw Object.assign(
        new Error(`Could not resolve token symbol "${trimmed}" on ${chainCfg.canonical}. Supply a contract address.`),
        { status: 400 },
      );
    }
    address = mapped;
  }

  const normalizedAddr = chainCfg.kind === "evm" ? address.toLowerCase() : address;
  const canonical = findCanonicalTokenByAddress(chainCfg.canonical, normalizedAddr);
  const findings: string[] = [];
  const sources = new Set<string>();

  // ── Solana path ───────────────────────────────────────────────────────────
  if (chainCfg.kind === "solana") {
    const gp = await fetchJson<GoPlusSolanaResponse>(
      `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(normalizedAddr)}`,
      { timeoutMs: 6_000, cacheTtlMs: 120_000 },
    );
    const entry = gp.data?.result?.[normalizedAddr];
    if (gp.ok && entry) sources.add("GoPlus Solana Token Security API");

    const symbol = entry?.metadata?.symbol ?? canonical?.symbol ?? null;
    const name = entry?.metadata?.name ?? canonical?.name ?? null;
    const canMint = entry?.mintable?.status === "1";
    const canFreeze = entry?.freezable?.status === "1" || entry?.balance_mutable_authority?.status === "1";
    const honeypot = entry?.non_transferable === "1";
    const trustListed = entry?.trusted_token === 1 || Boolean(canonical);

    let fakeImpersonation = false;
    if (symbol && !canonical) {
      const realToken = findCanonicalTokenBySymbol(symbol);
      if (realToken?.addresses.solana && realToken.addresses.solana !== normalizedAddr) {
        fakeImpersonation = true;
        findings.push(`Potential fake copy of ${symbol}: address does not match canonical ${realToken.issuer} Solana mint (${realToken.addresses.solana}).`);
      }
    }
    if (honeypot) findings.push("Token is marked non-transferable (holders cannot sell or transfer).");
    if (canMint) findings.push("Active SPL mint authority: issuer can mint additional token supply.");
    if (canFreeze) findings.push("Active SPL freeze/balance-mutable authority: issuer can freeze holder token accounts.");
    if (entry?.closable?.status === "1") findings.push("Token accounts or mint marked closable by authority.");
    if (canonical?.regulatedStablecoin) findings.push(`Verified canonical ${canonical.issuer} ${canonical.symbol} contract; admin mint/freeze controls exist by regulatory design.`);
    if (findings.length === 0) findings.push("No honeypot, mint authority, freeze authority, or impersonation flags detected.");

    const riskLevel = computeTokenRiskGrade({
      honeypot,
      fakeImpersonation,
      canMint,
      canFreeze,
      isProxy: false,
      isOpenSource: true,
      buyTaxPct: 0,
      sellTaxPct: 0,
      ownerChangeBalance: entry?.balance_mutable_authority?.status === "1",
      hiddenOwner: false,
      selfDestruct: false,
      trustListed,
      canonicalRegulated: Boolean(canonical?.regulatedStablecoin),
    });

    const summary = `${symbol ?? normalizedAddr} on Solana is ${honeypot ? "a HONEYPOT (non-transferable)" : "not a honeypot"} (risk: ${riskLevel}). Mint authority: ${canMint ? "yes" : "no"}; freeze authority: ${canFreeze ? "yes" : "no"}.`;
    return {
      token: normalizedAddr,
      chain: chainCfg.canonical,
      symbol,
      name,
      is_contract: true,
      is_proxy: false,
      implementation_address: null,
      is_open_source: true,
      honeypot,
      can_mint: canMint,
      can_freeze: canFreeze,
      buy_tax_percent: 0,
      sell_tax_percent: 0,
      fake_impersonation: fakeImpersonation,
      risk_level: riskLevel,
      findings,
      sources: [...sources],
      confidence: entry ? 0.94 : 0.65,
      checked_at: checkedAt,
      summary,
      answer: summary,
    };
  }

  // ── EVM path: parallel GoPlus + Honeypot.is + Direct EVM RPC & Proxy Inspection ──
  const gpUrl = `https://api.gopluslabs.io/api/v1/token_security/${chainCfg.goplusChainId}?contract_addresses=${normalizedAddr}`;
  const hpUrl = `https://api.honeypot.is/v2/IsHoneypot?address=${normalizedAddr}&chainID=${chainCfg.chainId ?? 1}`;

  const [gpRes, hpRes, codeRes, proxyInfo, symCallRes, nameCallRes] = await Promise.all([
    fetchJson<GoPlusEvmResponse>(gpUrl, { timeoutMs: 6_000, cacheTtlMs: 120_000 }),
    fetchJson<HoneypotIsResponse>(hpUrl, { timeoutMs: 5_500, cacheTtlMs: 120_000 }),
    evmRpcCall<string>(chainCfg, "eth_getCode", [normalizedAddr, "latest"], 5_000),
    resolveEvmProxyImplementation(chainCfg, normalizedAddr),
    evmRpcCall<string>(chainCfg, "eth_call", [{ to: normalizedAddr, data: "0x95d89b41" }, "latest"], 4_500), // symbol()
    evmRpcCall<string>(chainCfg, "eth_call", [{ to: normalizedAddr, data: "0x06fdde03" }, "latest"], 4_500), // name()
  ]);

  const gpEntry = gpRes.ok ? gpRes.data?.result?.[normalizedAddr] : undefined;
  if (gpEntry) sources.add("GoPlus EVM Token Security API");
  if (hpRes.ok && hpRes.data?.honeypotResult) sources.add("Honeypot.is v2 Simulator");
  if (codeRes.ok) sources.add(`${chainCfg.displayName} Public EVM RPC`);

  const bytecode = codeRes.result ?? "0x";
  const isContract = codeRes.ok ? bytecode.length > 2 : Boolean(gpEntry || hpRes.data?.token);

  // If proxy detected, fetch implementation bytecode to inspect hidden mint/blacklist/pause selectors
  let implBytecode = "0x";
  const isProxy = proxyInfo.isProxy || gpEntry?.is_proxy === "1" || hpRes.data?.contractCode?.isProxy === true;
  if (proxyInfo.implementation) {
    const implCodeRes = await evmRpcCall<string>(chainCfg, "eth_getCode", [proxyInfo.implementation, "latest"], 5_000);
    if (implCodeRes.ok && implCodeRes.result) {
      implBytecode = implCodeRes.result;
      sources.add("On-Chain Proxy Implementation Bytecode Inspection");
    }
  }

  const combinedBytecode = (bytecode.length > 2 ? bytecode : "") + (implBytecode.length > 2 ? implBytecode : "");
  const rpcHasMint = combinedBytecode.length > 10 && bytecodeHasAnySelector(combinedBytecode, MINT_SELECTORS);
  const rpcHasFreeze = combinedBytecode.length > 10 && bytecodeHasAnySelector(combinedBytecode, FREEZE_SELECTORS);

  const symbol = gpEntry?.token_symbol || hpRes.data?.token?.symbol || decodeAbiString(symCallRes.result) || canonical?.symbol || null;
  const name = gpEntry?.token_name || hpRes.data?.token?.name || decodeAbiString(nameCallRes.result) || canonical?.name || null;

  const gpBuyFrac = parseTaxPercent(gpEntry?.buy_tax);
  const gpSellFrac = parseTaxPercent(gpEntry?.sell_tax);
  const hpBuyPct = parseTaxPercent(hpRes.data?.simulationResult?.buyTax);
  const hpSellPct = parseTaxPercent(hpRes.data?.simulationResult?.sellTax);

  const buyTaxPct = hpBuyPct !== null ? Number(hpBuyPct.toFixed(2)) : gpBuyFrac !== null ? Number((gpBuyFrac * 100).toFixed(2)) : null;
  const sellTaxPct = hpSellPct !== null ? Number(hpSellPct.toFixed(2)) : gpSellFrac !== null ? Number((gpSellFrac * 100).toFixed(2)) : null;

  const honeypot =
    gpEntry?.is_honeypot === "1" ||
    gpEntry?.cannot_sell_all === "1" ||
    hpRes.data?.honeypotResult?.isHoneypot === true;

  const canMint = gpEntry?.is_mintable === "1" || rpcHasMint;
  const canFreeze = gpEntry?.is_blacklisted === "1" || gpEntry?.transfer_pausable === "1" || rpcHasFreeze;
  const isOpenSource =
    gpEntry?.is_open_source === "1"
      ? true
      : gpEntry?.is_open_source === "0"
        ? false
        : hpRes.data?.contractCode?.openSource ?? null;

  const ownerChangeBalance = gpEntry?.owner_change_balance === "1";
  const hiddenOwner = gpEntry?.hidden_owner === "1";
  const selfDestruct = gpEntry?.selfdestruct === "1";
  const trustListed = gpEntry?.trust_list === "1" || gpEntry?.is_in_cex?.listed === "1" || Boolean(canonical);

  let fakeImpersonation = false;
  if (symbol && !canonical) {
    const knownReal = findCanonicalTokenBySymbol(symbol);
    const officialAddr = knownReal?.addresses[chainCfg.canonical];
    if (knownReal && officialAddr && officialAddr.toLowerCase() !== normalizedAddr) {
      fakeImpersonation = true;
      findings.push(
        `Impersonation alert: token claims symbol ${symbol}, but ${normalizedAddr} does not match canonical ${knownReal.issuer} contract ${officialAddr} on ${chainCfg.displayName}.`,
      );
    }
  }

  if (!isContract) findings.push(`Address ${normalizedAddr} has no deployed contract bytecode on ${chainCfg.displayName}.`);
  if (honeypot) findings.push("Honeypot detected: holders may be blocked from selling or transferring tokens.");
  if (canMint) {
    findings.push(
      gpEntry?.is_mintable === "1"
        ? "Mintable: owner/admin can mint new tokens (confirmed by GoPlus)."
        : "Mintable: mint selector detected in on-chain contract/implementation bytecode.",
    );
  }
  if (canFreeze) {
    findings.push(
      gpEntry?.is_blacklisted === "1" || gpEntry?.transfer_pausable === "1"
        ? "Freeze/blacklist capability: admin can blacklist addresses or pause transfers (confirmed by GoPlus)."
        : "Freeze/blacklist capability: blacklist or pause selector detected in on-chain contract/implementation bytecode.",
    );
  }
  if (isProxy) {
    findings.push(
      proxyInfo.implementation
        ? `Upgradeable proxy contract (implementation: ${proxyInfo.implementation}).`
        : "Upgradeable proxy contract: logic can be upgraded by proxy admin.",
    );
  }
  if (isOpenSource === false) findings.push("Contract source code is not verified/open-source.");
  if ((buyTaxPct ?? 0) > 0 || (sellTaxPct ?? 0) > 0) {
    findings.push(`Transfer/trade taxes detected: buy tax ${buyTaxPct ?? 0}%, sell tax ${sellTaxPct ?? 0}%.`);
  }
  if (ownerChangeBalance && !canonical?.regulatedStablecoin) {
    findings.push("Owner/admin can directly modify holder balances.");
  }
  if (hiddenOwner) findings.push("Hidden owner pattern detected.");
  if (selfDestruct) findings.push("Contract contains selfdestruct capability.");
  if (canonical?.regulatedStablecoin) {
    findings.push(`Verified canonical ${canonical.issuer} ${canonical.symbol} contract; admin mint/freeze/upgrade controls exist by regulatory design.`);
  }
  if (findings.length === 0) {
    findings.push("No honeypot, mint, freeze/blacklist, hidden-owner, or transfer-tax risks detected.");
  }

  const riskLevel = !isContract
    ? "high"
    : computeTokenRiskGrade({
        honeypot,
        fakeImpersonation,
        canMint,
        canFreeze,
        isProxy,
        isOpenSource,
        buyTaxPct,
        sellTaxPct,
        ownerChangeBalance,
        hiddenOwner,
        selfDestruct,
        trustListed,
        canonicalRegulated: Boolean(canonical?.regulatedStablecoin),
      });

  const label = symbol ? `${symbol} (${normalizedAddr.slice(0, 10)}...)` : normalizedAddr;
  const summary = !isContract
    ? `${normalizedAddr} is not a deployed token contract on ${chainCfg.displayName} (risk: high).`
    : `${label} on ${chainCfg.displayName} is ${honeypot ? "a HONEYPOT" : "not a honeypot"} (risk: ${riskLevel}). Owner/admin can mint: ${canMint ? "yes" : "no"}; can freeze/blacklist: ${canFreeze ? "yes" : "no"}; proxy: ${isProxy ? "yes" : "no"}; buy/sell tax: ${buyTaxPct ?? 0}%/${sellTaxPct ?? 0}%.`;

  const confidence = gpEntry && hpRes.ok && codeRes.ok ? 0.97 : gpEntry || hpRes.ok ? 0.9 : 0.78;

  return {
    token: normalizedAddr,
    chain: chainCfg.canonical,
    symbol,
    name,
    is_contract: isContract,
    is_proxy: isProxy,
    implementation_address: proxyInfo.implementation,
    is_open_source: isOpenSource,
    honeypot,
    can_mint: canMint,
    can_freeze: canFreeze,
    buy_tax_percent: buyTaxPct,
    sell_tax_percent: sellTaxPct,
    fake_impersonation: fakeImpersonation,
    risk_level: riskLevel,
    findings,
    sources: [...sources],
    confidence,
    checked_at: checkedAt,
    summary,
    answer: summary,
  };
}
