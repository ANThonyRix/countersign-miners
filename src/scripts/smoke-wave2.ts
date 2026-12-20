import { convertCurrency, getUsdFxRate } from "../miners/fx.ts";
import { lookupCveCvss, verifySslCertificate } from "../miners/netsec.ts";
import { assessShipmentDelayRisk, checkPortCongestion, lookupVesselTelemetry } from "../miners/maritime.ts";

console.log("=== 1. FX: USD/EUR, USD/CAD, 18400 EUR -> USD ===");
const fxEur = await getUsdFxRate("EUR");
const fxCad = await getUsdFxRate("CAD");
const conv = await convertCurrency("EUR", "USD", 18400);
console.log({ eur: fxEur.rate, eur_sources: fxEur.sources.length, cad: fxCad.rate, cad_sources: fxCad.sources.length, eur18400_to_usd: conv.converted_amount });

console.log("\n=== 2. NETSEC: SSL valid + expired + CVE-2021-44228 ===");
const sslOk = await verifySslCertificate("countersign.ink");
const sslExp = await verifySslCertificate("expired.badssl.com");
const cve = await lookupCveCvss("CVE-2021-44228");
console.log({
  countersign_ssl: sslOk.certificate_valid,
  countersign_days: sslOk.days_remaining,
  expired_badssl: sslExp.certificate_valid,
  expired_err: sslExp.authorization_error,
  cve_score: cve.cvss_score,
  cve_sev: cve.severity,
  in_kev: cve.cisa_kev.in_kev,
  epss: cve.epss?.score,
});

console.log("\n=== 3. MARITIME: Rotterdam + Helsinki + FINLANDIA + Suez Risk ===");
const rot = await checkPortCongestion("Rotterdam");
const hel = await checkPortCongestion("Helsinki");
const ves = await lookupVesselTelemetry("FINLANDIA");
const risk = await assessShipmentDelayRisk("Container shipment from Shanghai to Rotterdam via Suez Canal, tight deadline");
console.log({
  rotterdam: { level: rot.congestion_level, wait_h: rot.wait_hours, wave_m: rot.marine_conditions.wave_height_m },
  helsinki: { level: hel.congestion_level, calls_24h: hel.active_port_calls_24h, waiting: hel.vessels_waiting },
  finlandia: { found: ves.found, speed: ves.speed_knots, lat: ves.latitude, lon: ves.longitude },
  suez_risk: { level: risk.risk_level, prob: risk.delay_probability, ports: risk.ports_assessed.length },
});
