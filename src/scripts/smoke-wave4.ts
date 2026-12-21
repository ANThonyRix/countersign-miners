import { checkApiHealth, probeServerUptime } from "../miners/uptime.ts";
import { assessIpReputation, checkThreatIndicator, scanUrlVerdict } from "../miners/threat.ts";
import { getNewsHeadlines, searchNews } from "../miners/intel.ts";
import { enrichB2bEntity } from "../miners/enrich.ts";

async function main() {
  console.log("1. UPTIME PROBE:", (await probeServerUptime("https://example.com")).answer);
  console.log("2. API HEALTH:", (await checkApiHealth("https://api.github.com")).answer);

  const t1 = await checkThreatIndicator("185.220.101.4");
  console.log("3a. THREAT 185.220.101.4:", { malicious: t1.malicious, score: t1.risk_score, feeds: t1.matched_feeds, tor: t1.is_tor_exit });
  const t2 = await checkThreatIndicator("1.1.1.1");
  console.log("3b. THREAT 1.1.1.1:", { malicious: t2.malicious, score: t2.risk_score });

  const u1 = await scanUrlVerdict("https://countersign.ink/miners.html");
  console.log("4a. URL SAFE:", { safe: u1.safe, verdict: u1.verdict, score: u1.risk_score });
  const u2 = await scanUrlVerdict("http://auspost-verify-parcel.top/login?confirm=1");
  console.log("4b. URL PHISH:", { safe: u2.safe, verdict: u2.verdict, score: u2.risk_score, signals: u2.risk_signals });

  const ip1 = await assessIpReputation("185.220.101.4");
  console.log("5. IP REP 185.220.101.4:", { malicious: ip1.malicious, score: ip1.risk_score, org: ip1.rdap_org, country: ip1.rdap_country });

  const ns = await searchNews("Australia cybersecurity");
  console.log("6. NEWS SEARCH:", { count: ns.result_count, brief: ns.brief, first: ns.articles[0]?.title });

  const nh = await getNewsHeadlines("cybersecurity Australia");
  console.log("7. NEWS HEADLINES:", { count: nh.headlines.length, top: nh.top_headline });

  const en1 = await enrichB2bEntity("Woolworths Group");
  console.log("8a. ENRICH WOOLWORTHS:", {
    company: en1.company,
    domain: en1.domain,
    hq: en1.headquarters,
    industry: en1.industry,
    employees: en1.employee_count,
    infra: en1.detected_saas_vendors,
  });

  const en2 = await enrichB2bEntity("National Australia Bank");
  console.log("8b. ENRICH NAB:", {
    company: en2.company,
    domain: en2.domain,
    hq: en2.headquarters,
    industry: en2.industry,
    employees: en2.employee_count,
    infra: en2.detected_saas_vendors,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
