import {
  extractEvmAddresses,
  KNOWN_EVM_ADDRESSES,
  resolveChain,
} from "../lib/chain.ts";
import { assessBlockchainAddressRisk } from "./addr-risk.ts";
import type { SanctionsScreener } from "./sanctions.ts";
import { scanUrlVerdict } from "./threat.ts";

export type SigningRecommendation = "do_not_sign" | "caution" | "safe_to_sign";
export type SigningRiskLevel = "low" | "medium" | "high" | "critical";

export interface TransactionSigningRiskResult {
  chain: string;
  origin: string | null;
  detected_action: string;
  recommendation: SigningRecommendation;
  risk_level: SigningRiskLevel;
  risk_score: number;
  extracted_addresses: string[];
  signals: string[];
  sources: string[];
  confidence: number;
  checked_at: string;
  summary: string;
  answer: string;
}

const MAX_UINT256_PREFIX = "ffffffffffffffffffffffffffffffff";
const MAX_UINT160_PREFIX = "ffffffffffffffffffffffffffff";

const KNOWN_DAPP_BRANDS: Array<{ brand: string; officialHosts: string[] }> = [
  { brand: "uniswap", officialHosts: ["uniswap.org", "app.uniswap.org"] },
  { brand: "opensea", officialHosts: ["opensea.io"] },
  { brand: "metamask", officialHosts: ["metamask.io", "portfolio.metamask.io"] },
  { brand: "aave", officialHosts: ["aave.com", "app.aave.com"] },
  { brand: "lido", officialHosts: ["lido.fi", "stake.lido.fi"] },
  { brand: "coinbase", officialHosts: ["coinbase.com", "wallet.coinbase.com"] },
  { brand: "polymarket", officialHosts: ["polymarket.com"] },
  { brand: "eigenlayer", officialHosts: ["eigenlayer.xyz", "app.eigenlayer.xyz"] },
  { brand: "jupiter", officialHosts: ["jup.ag"] },
  { brand: "phantom", officialHosts: ["phantom.app", "phantom.com"] },
  { brand: "blur", officialHosts: ["blur.io"] },
  { brand: "1inch", officialHosts: ["1inch.io", "app.1inch.io"] },
];

function isUnlimitedNumericString(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  const s = String(val).trim().toLowerCase();
  if (s.includes("unlimited") || s.includes("max_uint") || s.includes("type(uint256).max")) return true;
  if (/^0xf{16,}/.test(s)) return true;
  if (/^\d{30,}$/.test(s)) {
    try {
      const n = BigInt(s);
      // >= 2^128 is effectively unlimited for ERC-20 token allowances
      return n >= 1n << 128n;
    } catch {
      return false;
    }
  }
  return false;
}

function decodeHexCalldata(hexRaw: string): {
  action: string;
  severity: "none" | "medium" | "high" | "critical";
  signals: string[];
  spender?: string;
} {
  const hex = hexRaw.trim().toLowerCase();
  if (!hex.startsWith("0x") || hex.length < 10) {
    return { action: "unknown", severity: "none", signals: [] };
  }
  const selector = hex.slice(0, 10);
  const body = hex.slice(10);

  // approve(address spender, uint256 amount)
  if (selector === "0x095ea7b3" && body.length >= 128) {
    const spender = "0x" + body.slice(24, 64);
    const amountHex = body.slice(64, 128);
    const unlimited = amountHex.includes(MAX_UINT256_PREFIX) || BigInt("0x" + amountHex) >= 1n << 128n;
    if (unlimited) {
      return {
        action: "erc20_unlimited_approve",
        severity: "high",
        spender,
        signals: [`ERC-20 approve() grants UNLIMITED token allowance to spender ${spender}.`],
      };
    }
    return {
      action: "erc20_approve",
      severity: "medium",
      spender,
      signals: [`ERC-20 approve() grants bounded allowance to spender ${spender}.`],
    };
  }

  // increaseAllowance(address spender, uint256 addedValue)
  if (selector === "0x39509351" && body.length >= 128) {
    const spender = "0x" + body.slice(24, 64);
    const amountHex = body.slice(64, 128);
    const unlimited = amountHex.includes(MAX_UINT256_PREFIX) || BigInt("0x" + amountHex) >= 1n << 128n;
    return {
      action: unlimited ? "erc20_unlimited_increase_allowance" : "erc20_increase_allowance",
      severity: unlimited ? "high" : "medium",
      spender,
      signals: [
        unlimited
          ? `ERC-20 increaseAllowance() grants UNLIMITED allowance to ${spender}.`
          : `ERC-20 increaseAllowance() increases token allowance for ${spender}.`,
      ],
    };
  }

  // setApprovalForAll(address operator, bool approved)
  if (selector === "0xa22cb465" && body.length >= 128) {
    const operator = "0x" + body.slice(24, 64);
    const approved = BigInt("0x" + body.slice(64, 128)) !== 0n;
    if (approved) {
      return {
        action: "nft_set_approval_for_all",
        severity: "critical",
        spender: operator,
        signals: [
          `CRITICAL: setApprovalForAll(${operator}, true) grants full transfer rights over ALL NFTs/tokens in the collection to operator ${operator}.`,
        ],
      };
    }
    return {
      action: "nft_revoke_approval_for_all",
      severity: "none",
      spender: operator,
      signals: [`Revoking setApprovalForAll for operator ${operator} (approved = false).`],
    };
  }

  // transferOwnership(address newOwner)
  if (selector === "0xf2fde38b" && body.length >= 64) {
    const newOwner = "0x" + body.slice(24, 64);
    return {
      action: "transfer_ownership",
      severity: "critical",
      spender: newOwner,
      signals: [`CRITICAL: transferOwnership(${newOwner}) permanently transfers contract ownership.`],
    };
  }

  // transfer(address to, uint256 value)
  if (selector === "0xa9059cbb" && body.length >= 128) {
    const recipient = "0x" + body.slice(24, 64);
    return {
      action: "erc20_transfer",
      severity: "none",
      spender: recipient,
      signals: [`Standard ERC-20 transfer() to recipient ${recipient}.`],
    };
  }

  // Permit2 approve(address token, address spender, uint160 amount, uint48 expiration) -> 0x87517c45
  if (selector === "0x87517c45" && body.length >= 256) {
    const spender = "0x" + body.slice(88, 128);
    const amountHex = body.slice(128, 192);
    const unlimited = amountHex.includes(MAX_UINT160_PREFIX);
    return {
      action: unlimited ? "permit2_unlimited_approve" : "permit2_approve",
      severity: unlimited ? "high" : "medium",
      spender,
      signals: [
        unlimited
          ? `Permit2 approve() grants UNLIMITED allowance to spender ${spender}.`
          : `Permit2 approve() grants allowance to spender ${spender}.`,
      ],
    };
  }

  return { action: `contract_call_${selector}`, severity: "none", signals: [`Contract call with 4-byte selector ${selector}.`] };
}

function checkOriginTyposquatting(origin: string): string | null {
  try {
    const normalized = /^https?:\/\//i.test(origin) ? origin : `https://${origin}`;
    const host = new URL(normalized).hostname.toLowerCase();
    for (const { brand, officialHosts } of KNOWN_DAPP_BRANDS) {
      const isOfficial = officialHosts.some((oh) => host === oh || host.endsWith(`.${oh}`));
      if (!isOfficial && host.includes(brand)) {
        return `Origin host "${host}" impersonates brand "${brand}" (official domain(s): ${officialHosts.join(", ")}).`;
      }
    }
  } catch {
    // ignore malformed URL; handled by scanUrlVerdict
  }
  return null;
}

export async function assessTransactionSigningRisk(
  rawPayload: string,
  rawChain = "ethereum",
  rawOrigin?: string,
  screener?: SanctionsScreener,
): Promise<TransactionSigningRiskResult> {
  const checkedAt = new Date().toISOString();
  const chainCfg = resolveChain(rawChain);
  const payload = rawPayload.trim();
  const origin = rawOrigin?.trim() || null;

  const signals: string[] = [];
  const sources = new Set<string>(["Countersign Deterministic ABI & EIP-712 Analyzer"]);
  let score = 0.08;
  let detectedAction = "unknown_signature_request";
  const spendersToCheck = new Set<string>();

  // 1. Try parsing structured JSON payload (tx object or EIP-712 typed data)
  let parsedObj: Record<string, unknown> | null = null;
  if (payload.startsWith("{")) {
    try {
      const j = JSON.parse(payload);
      if (j && typeof j === "object" && !Array.isArray(j)) parsedObj = j as Record<string, unknown>;
    } catch {
      // fall through to text/hex inspection
    }
  }

  // 2. Inspect JSON EIP-712 or Transaction Object
  if (parsedObj) {
    const methodField = typeof parsedObj.method === "string" ? parsedObj.method.toLowerCase() : "";
    if (methodField === "eth_sign") {
      detectedAction = "eth_sign_blind_hash";
      score = Math.max(score, 0.96);
      signals.push("CRITICAL: Legacy eth_sign requests a blind raw hash signature that can sign arbitrary transactions and drain wallets.");
    }

    const primaryType = typeof parsedObj.primaryType === "string" ? parsedObj.primaryType : "";
    const message = (parsedObj.message && typeof parsedObj.message === "object"
      ? (parsedObj.message as Record<string, unknown>)
      : null);
    const domain = (parsedObj.domain && typeof parsedObj.domain === "object"
      ? (parsedObj.domain as Record<string, unknown>)
      : null);

    if (primaryType) {
      detectedAction = `eip712_${primaryType.toLowerCase()}`;
      const ptLow = primaryType.toLowerCase();

      // Permit / Permit2
      if (ptLow.includes("permit")) {
        const spender =
          (typeof message?.spender === "string" ? message.spender : undefined) ??
          (typeof (message?.details as Record<string, unknown> | undefined)?.spender === "string"
            ? String((message?.details as Record<string, unknown>).spender)
            : undefined);
        const amountVal =
          message?.value ??
          message?.amount ??
          (message?.details as Record<string, unknown> | undefined)?.amount;

        if (spender) spendersToCheck.add(spender.toLowerCase());
        const unlimited = isUnlimitedNumericString(amountVal);
        if (unlimited) {
          score = Math.max(score, 0.85);
          signals.push(
            `HIGH: Off-chain EIP-712 ${primaryType} grants UNLIMITED token spending power${spender ? ` to ${spender}` : ""} without a gas fee.`,
          );
        } else {
          score = Math.max(score, 0.45);
          signals.push(
            `EIP-712 ${primaryType} authorizes off-chain token allowance${spender ? ` for spender ${spender}` : ""}.`,
          );
        }
      }

      // Seaport / Blur NFT zero-consideration drainer check
      if (ptLow.includes("order") || message?.offer || message?.consideration) {
        detectedAction = "eip712_marketplace_order";
        const offer = Array.isArray(message?.offer) ? message.offer : [];
        const consideration = Array.isArray(message?.consideration) ? message.consideration : [];
        if (offer.length > 0 && consideration.length === 0) {
          score = Math.max(score, 0.96);
          signals.push("CRITICAL: Marketplace order offers user assets with ZERO consideration in return (classic NFT drainer pattern).");
        } else if (offer.length > 0 && consideration.length > 0) {
          const allZero = consideration.every((c) => {
            const obj = c as Record<string, unknown>;
            return String(obj?.startAmount ?? "0") === "0" && String(obj?.endAmount ?? "0") === "0";
          });
          if (allZero) {
            score = Math.max(score, 0.95);
            signals.push("CRITICAL: Marketplace order consideration amounts are all 0 (assets leave wallet for nothing).");
          }
        }
      }

      // ChainId mismatch in EIP-712 domain
      if (domain?.chainId !== undefined && chainCfg.chainId !== undefined) {
        const domainChain = Number(domain.chainId);
        if (Number.isFinite(domainChain) && domainChain !== chainCfg.chainId) {
          score = Math.max(score, 0.65);
          signals.push(`EIP-712 domain chainId (${domainChain}) does not match requested chain ${chainCfg.displayName} (${chainCfg.chainId}).`);
        }
      }
    }

    // Raw transaction JSON `{ to, data, value }`
    const txData = typeof parsedObj.data === "string" ? parsedObj.data : typeof parsedObj.input === "string" ? parsedObj.input : "";
    if (txData.startsWith("0x") && txData.length >= 10) {
      const dec = decodeHexCalldata(txData);
      detectedAction = dec.action;
      signals.push(...dec.signals);
      if (dec.spender) spendersToCheck.add(dec.spender.toLowerCase());
      if (dec.severity === "critical") score = Math.max(score, 0.9);
      else if (dec.severity === "high") score = Math.max(score, 0.8);
      else if (dec.severity === "medium") score = Math.max(score, 0.4);
    }
    if (typeof parsedObj.to === "string" && /^0x[0-9a-fA-F]{40}$/.test(parsedObj.to)) {
      spendersToCheck.add(parsedObj.to.toLowerCase());
    }
  }

  // 3. Raw hex calldata passed directly as payload
  if (!parsedObj && /^0x[0-9a-fA-F]{10,}$/.test(payload)) {
    const dec = decodeHexCalldata(payload);
    detectedAction = dec.action;
    signals.push(...dec.signals);
    if (dec.spender) spendersToCheck.add(dec.spender.toLowerCase());
    if (dec.severity === "critical") score = Math.max(score, 0.9);
    else if (dec.severity === "high") score = Math.max(score, 0.8);
    else if (dec.severity === "medium") score = Math.max(score, 0.4);
  }

  // 4. Plain-language / mixed-text pattern detection (critical for natural-language prompts like "sign this permit for unlimited USDC")
  const low = payload.toLowerCase();
  if (/\beth_sign\b/.test(low) || /\bblind sign/.test(low)) {
    if (detectedAction === "unknown_signature_request") detectedAction = "eth_sign_blind_hash";
    score = Math.max(score, 0.95);
    signals.push("CRITICAL: eth_sign / blind hash signature requested; can authorize arbitrary wallet-draining transactions.");
  }
  if (/\bsetapprovalforall\b/i.test(payload) && !/\bfalse\b/i.test(payload)) {
    if (detectedAction === "unknown_signature_request") detectedAction = "nft_set_approval_for_all";
    score = Math.max(score, 0.88);
    signals.push("CRITICAL: setApprovalForAll grants unrestricted control over an entire NFT/ERC-1155 collection.");
  }
  if (
    (/\bpermit2?\b/.test(low) || /\bapprov(?:e|al)\b/.test(low) || /\ballowance\b/.test(low)) &&
    (/\bunlimited\b/.test(low) || /\bmax[_ ]?uint/i.test(payload) || /\binfinite\b/.test(low) || /0xf{16,}/i.test(payload))
  ) {
    if (detectedAction === "unknown_signature_request") {
      detectedAction = /\bpermit2?\b/.test(low) ? "eip712_unlimited_permit" : "erc20_unlimited_approve";
    }
    score = Math.max(score, 0.82);
    signals.push("HIGH: Request asks for an UNLIMITED token approval or off-chain Permit, allowing the spender to drain the full token balance.");
  }
  if (/\bclaim\b.*\bairdrop\b|\bairdrop\b.*\bclaim\b|\bfree mint\b|\bsecurity update\b|\bsync wallet\b/.test(low) && /\bpermit\b|\bapprov|\bsetapprovalforall\b|\beth_sign\b/.test(low)) {
    score = Math.max(score, 0.92);
    signals.push("CRITICAL: Lure-to-approval mismatch — claiming an airdrop/reward should never require signing a Permit, approval, or eth_sign.");
  }
  if (/\bsiwe\b|wants you to sign in with your ethereum account/i.test(payload) && score < 0.25) {
    detectedAction = "siwe_login_message";
    signals.push("Standard Sign-In with Ethereum (EIP-4361) authentication message; moves no funds and grants no approvals.");
  }

  // Extract all EVM addresses referenced in payload
  const extractedAddresses = extractEvmAddresses(payload);
  for (const a of extractedAddresses) spendersToCheck.add(a);

  // 5. Check origin URL/domain via threat feeds + dApp typosquatting
  if (origin) {
    const typo = checkOriginTyposquatting(origin);
    if (typo) {
      score = Math.max(score, 0.94);
      signals.push(`CRITICAL: ${typo}`);
    }
    const urlRes = await scanUrlVerdict(origin);
    sources.add("Countersign Phishing & Threat Feed Scanner");
    if (!urlRes.safe) {
      score = Math.max(score, urlRes.verdict === "malicious" ? 0.97 : 0.78);
      signals.push(
        `Origin "${origin}" flagged as ${urlRes.verdict.toUpperCase()} (${urlRes.matched_feeds.join(", ") || urlRes.risk_signals[0] || "phishing heuristics"}).`,
      );
    } else if (!urlRes.https) {
      score = Math.max(score, 0.55);
      signals.push(`Origin "${origin}" uses unencrypted HTTP instead of HTTPS.`);
    }
  }

  // 6. Screen up to 3 extracted target/spender addresses (skipping known canonical routers/tokens for malicious penalty)
  const addrsToScreen = [...spendersToCheck].slice(0, 3);
  if (addrsToScreen.length > 0) {
    const addrResults = await Promise.all(
      addrsToScreen.map((a) => assessBlockchainAddressRisk(a, chainCfg.canonical, screener).catch(() => null)),
    );
    let trustedSpenderFound = false;
    for (const ar of addrResults) {
      if (!ar) continue;
      for (const s of ar.sources) sources.add(s);
      const known = KNOWN_EVM_ADDRESSES[ar.address];
      if (known?.category === "trusted_router") {
        trustedSpenderFound = true;
        signals.push(`Referenced address ${ar.address} is verified ${known.name}.`);
      } else if (ar.sanctioned || ar.risk_level === "critical" || ar.risk_level === "high") {
        score = Math.max(score, ar.sanctioned ? 0.99 : Math.max(0.88, ar.risk_score));
        signals.push(`CRITICAL: Referenced address ${ar.address} is ${ar.risk_level.toUpperCase()} risk (${ar.signals[0] ?? "malicious/sanctioned"}).`);
      }
    }
    // If the ONLY high signal was a bounded approve to a verified router with safe origin, reduce score
    if (trustedSpenderFound && detectedAction === "erc20_approve" && score <= 0.45) {
      score = 0.2;
    }
  }

  // Dedup signals cleanly
  const uniqueSignals = [...new Set(signals)];
  if (uniqueSignals.length === 0) {
    uniqueSignals.push("No unlimited approval, setApprovalForAll, blind eth_sign, zero-consideration order, phishing origin, or sanctioned spender detected.");
  }

  const riskScore = Number(Math.min(1, Math.max(0, score)).toFixed(2));
  const riskLevel: SigningRiskLevel =
    riskScore >= 0.8 ? "critical" : riskScore >= 0.55 ? "high" : riskScore >= 0.25 ? "medium" : "low";
  const recommendation: SigningRecommendation =
    riskLevel === "critical" || riskLevel === "high"
      ? "do_not_sign"
      : riskLevel === "medium"
        ? "caution"
        : "safe_to_sign";

  const confidence = riskLevel === "critical" || riskLevel === "high" ? 0.94 : 0.84;
  const summary =
    recommendation === "do_not_sign"
      ? `DO NOT SIGN (${riskLevel} risk, score ${riskScore.toFixed(2)} on ${chainCfg.displayName}). ${uniqueSignals[0]}`
      : recommendation === "caution"
        ? `CAUTION before signing (${riskLevel} risk, score ${riskScore.toFixed(2)} on ${chainCfg.displayName}). ${uniqueSignals[0]}`
        : `Appears safe to sign (${riskLevel} risk, score ${riskScore.toFixed(2)} on ${chainCfg.displayName}). ${uniqueSignals[0]}`;

  return {
    chain: chainCfg.canonical,
    origin,
    detected_action: detectedAction,
    recommendation,
    risk_level: riskLevel,
    risk_score: riskScore,
    extracted_addresses: extractedAddresses,
    signals: uniqueSignals,
    sources: [...sources],
    confidence,
    checked_at: checkedAt,
    summary,
    answer: summary,
  };
}
