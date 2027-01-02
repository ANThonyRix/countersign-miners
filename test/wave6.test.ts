import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import { classifyPegStatus } from "../src/miners/peg.ts";
import { computeTokenRiskGrade } from "../src/miners/token-sec.ts";
import { assessBlockchainAddressRisk, scoreToRiskLevel } from "../src/miners/addr-risk.ts";
import { assessTransactionSigningRisk } from "../src/miners/txsign.ts";
import { validateMinerYaml } from "../src/scripts/yaml-hash.ts";
import { SanctionsScreener } from "../src/miners/sanctions.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const YAML_DIR = path.join(ROOT, "yamls");

test("Wave 6: all 19 miner YAML descriptors validate cleanly", () => {
  const files = readdirSync(YAML_DIR).filter((f) => f.endsWith(".yaml")).sort();
  assert.equal(files.length, 19);
  for (const f of files) {
    const res = validateMinerYaml(path.join(YAML_DIR, f));
    assert.deepEqual(res.errors, [], `YAML errors in ${f}: ${res.errors.join("; ")}`);
  }
});

test("Wave 6: classifyPegStatus thresholds (<=50 bps pegged, <=200 minor_deviation, >200 depegged)", () => {
  assert.deepEqual(classifyPegStatus(1.8), { peg_status: "pegged", depegged: false });
  assert.deepEqual(classifyPegStatus(50), { peg_status: "pegged", depegged: false });
  assert.deepEqual(classifyPegStatus(85), { peg_status: "minor_deviation", depegged: false });
  assert.deepEqual(classifyPegStatus(250), { peg_status: "depegged", depegged: true });
});

test("Wave 6: computeTokenRiskGrade grades canonical regulated stablecoins as medium, honeypots/fakes as critical", () => {
  // Base USDC: mint+freeze+proxy, canonical Circle contract -> medium (not critical)
  const usdcGrade = computeTokenRiskGrade({
    honeypot: false,
    fakeImpersonation: false,
    canMint: true,
    canFreeze: true,
    isProxy: true,
    isOpenSource: true,
    buyTaxPct: 0,
    sellTaxPct: 0,
    ownerChangeBalance: false,
    hiddenOwner: false,
    selfDestruct: false,
    trustListed: true,
    canonicalRegulated: true,
  });
  assert.equal(usdcGrade, "medium");

  // Fake USDC copy -> critical
  const fakeUsdc = computeTokenRiskGrade({
    honeypot: false,
    fakeImpersonation: true,
    canMint: false,
    canFreeze: false,
    isProxy: false,
    isOpenSource: true,
    buyTaxPct: 0,
    sellTaxPct: 0,
    ownerChangeBalance: false,
    hiddenOwner: false,
    selfDestruct: false,
    trustListed: false,
    canonicalRegulated: false,
  });
  assert.equal(fakeUsdc, "critical");

  // Honeypot -> critical
  const hp = computeTokenRiskGrade({
    honeypot: true,
    fakeImpersonation: false,
    canMint: false,
    canFreeze: false,
    isProxy: false,
    isOpenSource: true,
    buyTaxPct: 0,
    sellTaxPct: 100,
    ownerChangeBalance: false,
    hiddenOwner: false,
    selfDestruct: false,
    trustListed: false,
    canonicalRegulated: false,
  });
  assert.equal(hp, "critical");
});

test("Wave 6: scoreToRiskLevel maps 0..1 scores deterministically", () => {
  assert.equal(scoreToRiskLevel(0.05), "low");
  assert.equal(scoreToRiskLevel(0.35), "medium");
  assert.equal(scoreToRiskLevel(0.65), "high");
  assert.equal(scoreToRiskLevel(0.95), "critical");
});

test("Wave 6: assessBlockchainAddressRisk flags OFAC-sanctioned Tornado Cash router as critical", async () => {
  const screener = new SanctionsScreener();
  const res = await assessBlockchainAddressRisk("0x8589427373d6d84e98730d7795d8f6f8731fda16", "ethereum", screener);
  assert.equal(res.sanctioned, true);
  assert.equal(res.risk_level, "critical");
  assert.ok(res.risk_score >= 0.95);
  assert.ok(res.signals.some((s) => /tornado cash/i.test(s)));
});

test("Wave 6: assessTransactionSigningRisk blocks unlimited Permit + typosquatted origin + setApprovalForAll + zero-consideration Seaport", async () => {
  // 1. Plain-language unlimited USDC Permit + typosquatted Uniswap phishing domain
  const r1 = await assessTransactionSigningRisk(
    "A site asks me to sign an EIP-712 Permit for unlimited USDC approval to claim airdrop",
    "ethereum",
    "https://uniswap-airdrop-claim.xyz",
  );
  assert.equal(r1.recommendation, "do_not_sign");
  assert.equal(r1.risk_level, "critical");
  assert.ok(r1.signals.some((s) => /impersonates brand/i.test(s)));
  assert.ok(r1.signals.some((s) => /unlimited/i.test(s)));

  // 2. Raw hex calldata: setApprovalForAll(operator, true)
  const calldata =
    "0xa22cb46500000000000000000000000011111111111111111111111111111111111111110000000000000000000000000000000000000000000000000000000000000001";
  const r2 = await assessTransactionSigningRisk(calldata, "ethereum");
  assert.equal(r2.recommendation, "do_not_sign");
  assert.equal(r2.detected_action, "nft_set_approval_for_all");
  assert.equal(r2.risk_level, "critical");

  // 3. EIP-712 Seaport zero-consideration order
  const seaportDrainer = JSON.stringify({
    primaryType: "OrderComponents",
    domain: { name: "Seaport", chainId: 1 },
    message: {
      offer: [{ itemType: 2, token: "0xbc4ca0eda7647a8ab7c2061c2e118a18a936f13d", identifierOrCriteria: "1234" }],
      consideration: [],
    },
  });
  const r3 = await assessTransactionSigningRisk(seaportDrainer, "ethereum");
  assert.equal(r3.recommendation, "do_not_sign");
  assert.equal(r3.risk_level, "critical");
  assert.ok(r3.signals.some((s) => /ZERO consideration/i.test(s)));

  // 4. Benign SIWE login message
  const r4 = await assessTransactionSigningRisk(
    "app.uniswap.org wants you to sign in with your Ethereum account. Nonce: 8f3a21c9",
    "ethereum",
  );
  assert.equal(r4.recommendation, "safe_to_sign");
  assert.equal(r4.risk_level, "low");
});
