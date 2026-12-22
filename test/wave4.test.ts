import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isPrivateIp, normalizePublicUrl } from "../src/miners/uptime.ts";
import { classifyIndicator, domainMatchesSet, evaluateUrlHeuristics } from "../src/miners/threat.ts";
import { filterArticlesAsOf, parseRssItems, rankArticles, tokenizeTopic, truncateBrief } from "../src/miners/intel.ts";
import { detectDependenciesFromEvidence, extractDomainHint, pickBestWikidataCandidate } from "../src/miners/enrich.ts";
import { validateMinerYaml } from "../src/scripts/yaml-hash.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Wave 4 Cascade miners — deterministic helpers, SSRF guards & YAML contracts", () => {
  it("blocks private, loopback, link-local, and non-HTTP URLs in uptime SSRF guards", () => {
    assert.equal(isPrivateIp("127.0.0.1"), true);
    assert.equal(isPrivateIp("10.0.0.5"), true);
    assert.equal(isPrivateIp("172.16.0.1"), true);
    assert.equal(isPrivateIp("192.168.1.10"), true);
    assert.equal(isPrivateIp("169.254.169.254"), true);
    assert.equal(isPrivateIp("::1"), true);
    assert.equal(isPrivateIp("::ffff:127.0.0.1"), true);
    assert.equal(isPrivateIp("1.1.1.1"), false);
    assert.equal(isPrivateIp("8.8.8.8"), false);

    assert.equal(normalizePublicUrl("countersign.ink").toString(), "https://countersign.ink/");
    assert.throws(() => normalizePublicUrl("http://127.0.0.1:4403/healthz"), /restricted|Non-public/);
    assert.throws(() => normalizePublicUrl("http://169.254.169.254/latest/meta-data/"), /restricted|Non-public/);
    assert.throws(() => normalizePublicUrl("http://localhost:8080"), /restricted|Non-public/);
    assert.throws(() => normalizePublicUrl("file:///etc/passwd"), /Unsupported protocol/);
  });

  it("classifies threat indicators and detects lookalike phishing URL heuristics accurately", () => {
    assert.deepEqual(classifyIndicator("185.220.101.4"), { value: "185.220.101.4", type: "ipv4" });
    assert.deepEqual(classifyIndicator("cve-2021-44228"), { value: "CVE-2021-44228", type: "cve" });
    assert.deepEqual(classifyIndicator("https://example.com/login"), { value: "https://example.com/login", type: "url" });
    assert.deepEqual(classifyIndicator("Evil-Site.example."), { value: "evil-site.example", type: "domain" });

    const blockSet = new Set(["bad-phish.example"]);
    assert.equal(domainMatchesSet("login.bad-phish.example", blockSet), true);
    assert.equal(domainMatchesSet("countersign.ink", blockSet), false);

    const safeSignals = evaluateUrlHeuristics(new URL("https://countersign.ink/miners.html"));
    assert.equal(safeSignals.length, 0);

    const phishSignals = evaluateUrlHeuristics(new URL("http://auspost-verify-parcel.top/login?confirm=1"));
    assert.ok(phishSignals.length >= 2, `Expected >=2 phishing signals, got ${phishSignals.length}`);
  });

  it("parses RSS feeds cleanly and enforces leak-free as_of Replay filtering and 80-char briefs", () => {
    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[Woolworths confirms warehouse IT disruption &amp; recovery plan]]></title>
          <link>https://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fwww.abc.net.au%2Fnews%2Fwow-it</link>
          <pubDate>Thu, 18 Dec 2026 08:12:00 GMT</pubDate>
          <description>&lt;p&gt;Direct-to-store bypass active.&lt;/p&gt;</description>
        </item>
        <item>
          <title>Future Dec 21 update</title>
          <link>https://www.abc.net.au/news/wow-dec21</link>
          <pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate>
          <description>Later update.</description>
        </item>
      </channel></rss>
    `;
    const parsed = parseRssItems(xml, "Test Feed");
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]!.url, "https://www.abc.net.au/news/wow-it");
    assert.equal(parsed[0]!.title, "Woolworths confirms warehouse IT disruption & recovery plan");

    const replayFiltered = filterArticlesAsOf(parsed, "2026-12-19T00:00:00Z");
    assert.equal(replayFiltered.length, 1);
    assert.equal(replayFiltered[0]!.url, "https://www.abc.net.au/news/wow-it");

    const brief = truncateBrief("A".repeat(120), 80);
    assert.ok(brief.length <= 80);

    // Ensure on-topic headlines ALWAYS outrank fresher unrelated publisher headlines
    const ranked = rankArticles(
      [
        { title: "Local football transfer rumor", url: "https://ex/1", source: "BBC", published_at: "2026-12-22T06:00:00Z", snippet: "", origin: "publisher" },
        { title: "Australia cybersecurity crisis hits retail supply chains", url: "https://ex/2", source: "ABC AU", published_at: "2026-12-21T10:00:00Z", snippet: "", origin: "search" },
      ],
      tokenizeTopic("cybersecurity Australia"),
    );
    assert.equal(ranked[0]!.url, "https://ex/2");
  });

  it("extracts domain hints and fingerprints shared SaaS/CDN dependencies from real evidence", () => {
    assert.equal(extractDomainHint("https://www.woolworths.com.au/shop"), "woolworths.com.au");
    assert.equal(extractDomainHint("secops@nab.com.au"), "nab.com.au");
    assert.equal(extractDomainHint("Woolworths Group"), null);

    const deps = detectDependenciesFromEvidence(
      ["NS ns-123.awsdns-45.org", "MX woolworths-com-au.mail.protection.outlook.com"],
      { server: "cloudflare", "cf-ray": "9abc1234-SYD" },
      '<script src="https://staticw2.yotpo.com/abc/widget.js"></script>',
    );
    const vendors = deps.map((d) => d.vendor);
    assert.ok(vendors.includes("Cloudflare"));
    assert.ok(vendors.includes("AWS (Route53 / CloudFront)"));
    assert.ok(vendors.includes("Microsoft 365 / Azure"));
    assert.ok(vendors.includes("Yotpo"));

    const best = pickBestWikidataCandidate("National Australia Bank", [
      { id: "Q1", label: "CBC Bank", description: "bank building in Gundagai, Australia" },
      { id: "Q2", label: "National Australia Bank", description: "Australian multinational banking and financial services company" },
    ]);
    assert.equal(best?.id, "Q2");
  });

  it("validates all 4 Wave 4 Telegraph V2 YAMLs cleanly (14 total miners)", () => {
    for (const file of [
      "countersign-uptime.yaml",
      "countersign-threat.yaml",
      "countersign-intel.yaml",
      "countersign-enrich.yaml",
    ]) {
      const res = validateMinerYaml(path.join(ROOT, "yamls", file));
      assert.deepEqual(res.errors, [], `${file} errors: ${res.errors.join("; ")}`);
      assert.match(res.sha256, /^0x[a-f0-9]{64}$/);
    }
  });
});
