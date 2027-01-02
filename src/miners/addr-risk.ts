import { fetchJson } from "../lib/http.ts";
import {
  evmRpcCall,
  findCanonicalTokenByAddress,
  isEvmAddress,
  isSolanaAddress,
  KNOWN_EVM_ADDRESSES,
  resolveChain,
} from "../lib/chain.ts";
import type { SanctionsScreener } from "./sanctions.ts";

export type AddressRiskLevel = "low" | "medium" | "high" | "critical";

export interface BlockchainAddressRiskResult {
  address: string;
  chain: string;
  is_contract: boolean | null;
  tx_count: number | null;
  native_balance_wei: string | null;
  sanctioned: boolean;
  known_label: string | null;
  risk_score: number;
  risk_level: AddressRiskLevel;
  signals: string[];
  sources: string[];
  confidence: number;
  checked_at: string;
  summary: string;
  answer: string;
}

interface GoPlusAddressResponse {
  code?: number;
  result?: Record<string, string>;
}

const GOPLUS_CRITICAL_FLAGS: Array<[string, string, number]> = [
  ["sanctioned", "Flagged as sanctioned address by GoPlus Security", 0.95],
  ["stealing_attack", "Associated with wallet-draining or stealing attacks (GoPlus)", 0.92],
  ["phishing_activities", "Associated with phishing campaigns (GoPlus)", 0.9],
  ["cybercrime", "Linked to cybercrime / exploit activity (GoPlus)", 0.9],
  ["money_laundering", "Linked to money-laundering activity (GoPlus)", 0.85],
  ["blackmail_activities", "Linked to extortion / blackmail activity (GoPlus)", 0.85],
  ["financial_crime", "Linked to financial crime (GoPlus)", 0.82],
  ["darkweb_transactions", "Linked to darkweb market transactions (GoPlus)", 0.8],
  ["honeypot_related_address", "Associated with honeypot token deployment or rugpulls (GoPlus)", 0.78],
  ["mixer", "Associated with cryptocurrency mixer activity (GoPlus)", 0.75],
];

const GOPLUS_MEDIUM_FLAGS: Array<[string, string, number]> = [
  ["blacklist_doubt", "Suspected malicious / blacklist-doubt address (GoPlus)", 0.55],
  ["fake_token", "Associated with counterfeit token creation (GoPlus)", 0.65],
  ["malicious_mining_activities", "Linked to malicious cryptojacking/mining (GoPlus)", 0.6],
  ["fake_kyc", "Linked to fraudulent KYC/identity activity (GoPlus)", 0.55],
  ["gas_abuse", "Flagged for gas-abuse or spam behavior (GoPlus)", 0.35],
];

export function scoreToRiskLevel(score: number): AddressRiskLevel {
  if (score >= 0.8) return "critical";
  if (score >= 0.55) return "high";
  if (score >= 0.25) return "medium";
  return "low";
}

export async function assessBlockchainAddressRisk(
  rawAddress: string,
  rawChain = "ethereum",
  screener?: SanctionsScreener,
): Promise<BlockchainAddressRiskResult> {
  const checkedAt = new Date().toISOString();
  const chainCfg = resolveChain(rawChain);
  const trimmed = rawAddress.trim();
  const isEvm = isEvmAddress(trimmed);
  const isSol = isSolanaAddress(trimmed);

  if (!isEvm && !isSol) {
    throw Object.assign(
      new Error(`Invalid blockchain address format "${trimmed}" for chain ${chainCfg.canonical}.`),
      { status: 400 },
    );
  }

  const addr = isEvm ? trimmed.toLowerCase() : trimmed;
  const signals: string[] = [];
  const sources = new Set<string>();
  let score = 0.05;
  let sanctioned = false;
  let knownLabel: string | null = null;

  // 1. Local official sanctions index (OFAC SDN/Non-SDN, UK FCDO, UN SC)
  if (screener?.isReady()) {
    sources.add("Countersign Official Sanctions Index (OFAC/UK/UN)");
    const sRes = screener.screen(addr);
    if (sRes.matched) {
      sanctioned = true;
      score = Math.max(score, 0.99);
      const top = sRes.matches[0];
      knownLabel = top?.name ?? "Sanctioned Address";
      signals.push(
        `CRITICAL: Explicitly listed on ${sRes.lists_matched.join(", ")} (${top?.name ?? "sanctioned entity"}, ${top?.id ?? "n/a"}, programs: ${top?.programs.join(", ") || "n/a"}).`,
      );
    }
  }

  // 2. Curated verified high-signal registry (Tornado Cash, Lazarus, Burn, Canonical Tokens/Routers)
  if (isEvm) {
    const known = KNOWN_EVM_ADDRESSES[addr];
    if (known) {
      knownLabel = knownLabel ?? known.name;
      sources.add("Countersign Verified Address Registry");
      if (known.category === "sanctioned_mixer" || known.category === "exploit" || known.category === "drainer") {
        if (known.category === "sanctioned_mixer") sanctioned = true;
        score = Math.max(score, 0.98);
        signals.push(`CRITICAL: ${known.name} — ${known.note}`);
      } else if (known.category === "burn") {
        score = Math.max(score, 0.72);
        signals.push(`HIGH: ${known.name} — ${known.note}`);
      } else if (known.category === "trusted_router") {
        signals.push(`Verified protocol contract: ${known.name}. ${known.note}`);
      }
    }

    const canonToken = findCanonicalTokenByAddress(chainCfg.canonical, addr);
    if (canonToken) {
      knownLabel = knownLabel ?? `${canonToken.issuer} ${canonToken.symbol} Canonical Contract`;
      sources.add("Countersign Canonical Token Registry");
      signals.push(`Verified canonical ${canonToken.issuer} ${canonToken.symbol} contract on ${chainCfg.displayName}.`);
    }
  }

  // 3. Parallel live checks: GoPlus Address Security API + Direct EVM RPC (code, nonce, balance)
  const gpUrl =
    chainCfg.kind === "evm"
      ? `https://api.gopluslabs.io/api/v1/address_security/${addr}?chain_id=${chainCfg.goplusChainId}`
      : `https://api.gopluslabs.io/api/v1/address_security/${addr}`;

  const [gpRes, codeRes, nonceRes, balRes] = await Promise.all([
    fetchJson<GoPlusAddressResponse>(gpUrl, { timeoutMs: 5_500, cacheTtlMs: 120_000 }),
    chainCfg.kind === "evm"
      ? evmRpcCall<string>(chainCfg, "eth_getCode", [addr, "latest"], 4_500)
      : Promise.resolve({ ok: false } as { ok: boolean; result?: string }),
    chainCfg.kind === "evm"
      ? evmRpcCall<string>(chainCfg, "eth_getTransactionCount", [addr, "latest"], 4_500)
      : Promise.resolve({ ok: false } as { ok: boolean; result?: string }),
    chainCfg.kind === "evm"
      ? evmRpcCall<string>(chainCfg, "eth_getBalance", [addr, "latest"], 4_500)
      : Promise.resolve({ ok: false } as { ok: boolean; result?: string }),
  ]);

  let goplusChecked = false;
  if (gpRes.ok && gpRes.data?.result && typeof gpRes.data.result === "object") {
    goplusChecked = true;
    sources.add("GoPlus Address Security API");
    const r = gpRes.data.result;
    for (const [key, msg, weight] of GOPLUS_CRITICAL_FLAGS) {
      if (r[key] === "1") {
        if (key === "sanctioned") sanctioned = true;
        score = Math.max(score, weight);
        signals.push(msg);
      }
    }
    for (const [key, msg, weight] of GOPLUS_MEDIUM_FLAGS) {
      if (r[key] === "1") {
        score = Math.max(score, weight);
        signals.push(msg);
      }
    }
    const malContracts = Number(r.number_of_malicious_contracts_created ?? 0);
    if (Number.isFinite(malContracts) && malContracts > 0) {
      score = Math.max(score, 0.88);
      signals.push(`Address deployed ${malContracts} known malicious contract(s) (GoPlus).`);
    }
  }

  let isContract: boolean | null = null;
  let txCount: number | null = null;
  let nativeBalanceWei: string | null = null;

  if (codeRes.ok && typeof codeRes.result === "string") {
    sources.add(`${chainCfg.displayName} Public EVM RPC`);
    isContract = codeRes.result.length > 2;
  }
  if (nonceRes.ok && typeof nonceRes.result === "string") {
    txCount = parseInt(nonceRes.result, 16);
  }
  if (balRes.ok && typeof balRes.result === "string") {
    try {
      nativeBalanceWei = BigInt(balRes.result).toString();
    } catch {
      nativeBalanceWei = null;
    }
  }

  // Fresh/empty EOA note (never marks as critical on its own, just adds light context if completely empty)
  if (isContract === false && txCount === 0 && nativeBalanceWei === "0" && score < 0.25) {
    score = Math.max(score, 0.18);
    signals.push(`Fresh/inactive address on ${chainCfg.displayName}: 0 outgoing transactions and 0 native balance.`);
  } else if (isContract === true && score < 0.25) {
    signals.push(`Deployed smart contract on ${chainCfg.displayName}.`);
  } else if (isContract === false && txCount !== null && txCount > 0 && score < 0.25) {
    signals.push(`Active externally owned account (EOA) on ${chainCfg.displayName} with ${txCount} outgoing transaction(s).`);
  }

  if (signals.length === 0) {
    signals.push(`No sanctions, phishing, exploit, mixer, or drainer signals found on ${chainCfg.displayName}.`);
  }

  const riskScore = Number(Math.min(1, Math.max(0, score)).toFixed(2));
  const riskLevel = scoreToRiskLevel(riskScore);
  const confidence = sanctioned || knownLabel ? 0.98 : goplusChecked && codeRes.ok ? 0.91 : goplusChecked ? 0.85 : 0.72;

  const summary =
    riskLevel === "critical" || riskLevel === "high"
      ? `Address ${addr} on ${chainCfg.displayName} is ${riskLevel.toUpperCase()} risk (score ${riskScore.toFixed(2)}${knownLabel ? `, ${knownLabel}` : ""}). ${signals[0]}`
      : `Address ${addr} on ${chainCfg.displayName} is ${riskLevel} risk (score ${riskScore.toFixed(2)}${knownLabel ? `, ${knownLabel}` : ""}). No sanctions, phishing, exploit, or mixer flags detected across ${sources.size} source(s).`;

  return {
    address: addr,
    chain: chainCfg.canonical,
    is_contract: isContract,
    tx_count: txCount,
    native_balance_wei: nativeBalanceWei,
    sanctioned,
    known_label: knownLabel,
    risk_score: riskScore,
    risk_level: riskLevel,
    signals,
    sources: [...sources],
    confidence,
    checked_at: checkedAt,
    summary,
    answer: summary,
  };
}
