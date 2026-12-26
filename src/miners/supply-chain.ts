import { fetchJson } from "../lib/http.ts";
import { assessShipmentDelayRisk, checkPortCongestion, matchPort, type PortCongestionResult } from "./maritime.ts";
import { corporateRegistryLookup } from "./registry.ts";

export type DisruptionDuration = "24h" | "7d" | "30d";
export type CascadeMode = "live" | "detonate" | "replay";

export interface SupplyChainQuery {
  target: string;
  duration?: DisruptionDuration;
  mode?: CascadeMode;
  as_of?: string;
  contract_terms?: string;
  depth?: number;
}

export interface MapNode {
  id: string;
  type: "organisation" | "port" | "grid" | "stevedore" | "industry" | "supplier" | "customer";
  name: string;
  evidence_class: "confirmed_public_link" | "live_telemetry" | "scenario_projection";
  source: string;
  metadata?: Record<string, unknown>;
}

export interface MapLink {
  from: string;
  to: string;
  relation: string;
  order: 1 | 2 | 3;
  evidence_class: "confirmed_public_link" | "live_telemetry" | "scenario_projection";
  source: string;
  source_url?: string;
  source_date?: string;
}

export interface PartnerIntegrationStatus {
  builder: string;
  service: string;
  endpoint: string;
  status: "live_ok" | "skipped" | "unavailable";
  elapsed_ms?: number;
  items_contributed: number;
  note?: string;
}

export interface HorizonProjection {
  duration: DisruptionDuration;
  evidence_class: "scenario_projection";
  estimated_delay_risk: "low" | "moderate" | "high" | "severe";
  operational_impact: string;
  affected_industries: string[];
  assumptions: string[];
  invalidation_conditions: string[];
}

export interface SupplyChainPropagationResult {
  // Standard SHIPMENT_DELAY_RISK_GENERAL fields (Telegraph intent_mapping compatible)
  target: string;
  mode: CascadeMode;
  simulated: boolean;
  duration: DisruptionDuration;
  as_of: string | null;
  risk_level: "low" | "moderate" | "high" | "severe";
  delay_probability: number;
  factors: string[];
  summary: string;
  answer: string;
  confidence: number;

  // Cross-organisation & cross-industry Cascade intelligence
  shared_infra_is_causal: false;
  attribution_separation: {
    delay_probability_and_scenario_source: string;
    bilateral_links_source: string;
    port_telemetry_source: string;
    grid_exposure_source: string;
    replay_timeline_source?: string;
  };
  corporate_identity: {
    legal_name: string | null;
    lei: string | null;
    jurisdiction: string | null;
    parent_entity: { legal_name: string; lei: string } | null;
    ultimate_parent_entity: { legal_name: string; lei: string } | null;
    source: string;
  } | null;
  ports_assessed: Array<{
    port: string;
    locode: string;
    country: string;
    state?: string;
    congestion_level: string;
    wait_hours: number;
    stevedores?: string[];
    soci_critical_infrastructure?: boolean;
    exposed_industries?: string[];
    marine_conditions?: PortCongestionResult["marine_conditions"];
  }>;
  grid_exposure: Array<{
    region: string;
    state: string;
    window_start_utc: string;
    window_hours: number;
    window_average_aud_mwh: number | null;
    window_peak_aud_mwh: number | null;
    normal_aud_mwh: number | null;
    change_vs_normal_aud_mwh: number | null;
    change_vs_normal_pct: number | null;
    intervals_above_300: number | null;
    total_spot_cost_change_aud: number | null;
    top_sectors: Array<{
      sector: string;
      anzsic: string;
      share_of_state_pct: number;
      spot_cost_change_aud: number;
    }>;
    supply_lost: null;
    outage_hours: null;
    outage_note: string;
    source: string;
  }>;
  propagation_orders: {
    order_1_direct: string[];
    order_2_dependent_organisations: Array<{
      organisation: string;
      direction: "relies_on_target" | "supplies_target";
      supplier?: string;
      customer?: string;
      supplies?: string;
      service?: string;
      relation: string;
      effect: string;
      status?: string;
      quote?: string;
      question?: string;
      port_linkage: "unverified_not_in_source";
      evidence_class: "confirmed_public_link";
      source: string;
      source_type?: string;
      source_url?: string;
      source_date?: string;
    }>;
    order_3_industries_and_regions: Array<{
      industry: string;
      regions: string[];
      mechanism: string;
      evidence_class: "confirmed_public_link" | "scenario_projection";
      reference_source: string;
    }>;
  };
  terminal_operations: Array<{
    operator: string;
    port: string;
    city?: string;
    relation: "operates a terminal at";
    as_of: string;
    as_of_label: string;
    quote: string;
    source_url: string;
    source: string;
    evidence_class: "confirmed_public_link";
  }>;
  horizons: Record<DisruptionDuration, HorizonProjection>;
  historical_precedent: {
    event: string;
    date: string;
    confirmed_facts: string;
    source_url: string;
    note: string;
  } | null;
  replay_timeline: {
    provider: string;
    source_url: string;
    about: string;
    cutoff_as_of: string | null;
    total_events_in_feed: number;
    shown_events: number;
    filtered_post_cutoff_events: number;
    events: Array<{
      date: string;
      day: number;
      who: string;
      case_relation: "woolworths_incident" | "separate_dec_2026_incident";
      what: string;
      quote: string | null;
      source_name: string;
      source_url: string;
    }>;
    latest_shelves: {
      date: string;
      day: number;
      states: Record<string, number>;
      source_name: string;
      source_url: string;
    } | null;
  } | null;
  contractual_exposure: {
    provider: string;
    verdict?: string;
    summary?: string;
    obligations?: unknown;
    missing?: unknown;
    disruption_cost?: {
      endpoint: string;
      summary?: string;
      providers?: Array<{
        provider: string;
        by_length?: Array<{
          hours: number;
          length: string;
          currency?: string | null;
          amount_owed?: number | null;
          cap_reached?: boolean | null;
          can_terminate?: boolean | null;
        }>;
        caps?: unknown[];
        exclusions?: unknown[];
        missing?: string[];
      }>;
      totals?: unknown[];
      assumptions?: string[];
      simulated?: boolean;
    };
    disclaimer?: string;
    error?: string;
  } | null;
  map: {
    nodes: MapNode[];
    links: MapLink[];
  };
  partner_integrations: PartnerIntegrationStatus[];
  unknowns: string[];
  sources: string[];
  checked_at: string;
}

interface AceFootingSource {
  name?: string;
  url?: string;
  date?: string;
}

interface AceFootingLink {
  from?: string;
  to?: string;
  relation?: string;
  strength?: string;
  group?: string;
}

interface AceFootingNode {
  id?: string;
  type?: string;
  name?: string;
}

interface AceFootingHop {
  supplier?: string;
  customer?: string;
  supplies?: string;
  service?: string;
  quote?: string;
  source_url?: string;
  source_type?: string;
  document_date?: string;
  checked?: string;
  status?: string;
  reads?: string;
}

interface AceFootingRelationItem {
  order?: number;
  organisation?: string;
  name?: string;
  path?: AceFootingHop[];
  supplies?: string;
  relation?: string;
  effect?: string;
  question?: string;
  source?: string;
  url?: string;
  date?: string;
}

interface AceOperatesAtItem {
  operator?: string;
  port?: string;
  city?: string;
  quote?: string;
  as_of?: string;
  source_url?: string;
}

interface AceFootingResponse {
  miner?: string;
  sources?: AceFootingSource[];
  result?: {
    recognised?: boolean;
    name?: string;
    relies_on_it?: AceFootingRelationItem[];
    sells_to_it?: AceFootingRelationItem[];
    operates_at?: AceOperatesAtItem[];
    map?: {
      nodes?: AceFootingNode[];
      links?: AceFootingLink[];
    };
  };
}

interface ChrysoliteAemoResponse {
  region?: string;
  node_or_zone?: string;
  start_utc?: string;
  supply_lost?: null;
  outage_hours?: null;
  outage_note?: string;
  window?: {
    start?: string;
    end?: string;
    hours?: number;
  };
  price_aud_per_mwh?: {
    window_average?: number;
    window_peak?: number;
    normal_same_times_of_day?: number;
    change_vs_normal?: number;
    change_vs_normal_pct?: number;
    intervals_above_300?: number;
  };
  exposure?: {
    state?: string;
    total_spot_cost_change_aud?: number;
    sectors?: Array<{
      sector?: string;
      anzsic?: string;
      share_of_state_pct?: number;
      spot_cost_change_aud?: number;
    }>;
  };
  map?: {
    nodes?: MapNode[];
    links?: MapLink[];
  };
}

interface SenseiContractResponse {
  verdict?: string;
  summary?: string;
  obligations?: unknown;
  missing?: unknown;
  answer?: string;
}

interface SenseiDisruptionCostResponse {
  verdict?: string;
  summary?: string;
  providers?: Array<{
    provider: string;
    by_length?: Array<{
      hours: number;
      length: string;
      currency?: string | null;
      amount_owed?: number | null;
      cap_reached?: boolean | null;
      can_terminate?: boolean | null;
    }>;
    caps?: unknown[];
    exclusions?: unknown[];
    missing?: string[];
  }>;
  totals?: unknown[];
  missing?: string[];
  assumptions?: string[];
  simulated?: boolean;
}

export interface KnockOnIncidentFeed {
  about?: string;
  events?: Array<{
    day: number;
    case: number;
    who: string;
    what: string;
    quote?: string | null;
    source: string;
  }>;
  shelves?: Array<{
    day: number;
    source: string;
    states: Record<string, number>;
  }>;
  sources?: Record<string, { name?: string; url?: string }>;
}

interface SupplyChainProfile {
  key: string;
  canonicalName: string;
  aliases: string[];
  aceQueryName: string | null;
  registryQuery: string | null;
  linkedPorts: string[];
  regions: string[];
  order1Services: string[];
  industryLinks: Array<{
    industry: string;
    regions: string[];
    mechanism: string;
    reference_source: string;
  }>;
  horizons: Record<DisruptionDuration, { risk: "low" | "moderate" | "high" | "severe"; impact: string; assumptions: string[] }>;
  precedent?: {
    event: string;
    date: string;
    confirmed_facts: string;
    source_url: string;
  };
}

const AU_SUPPLY_CHAIN_PROFILES: SupplyChainProfile[] = [
  {
    key: "woolworths",
    canonicalName: "Woolworths Group",
    aliases: ["woolworths", "woolworths group", "wow.ax", "woolies", "primary connect", "big w"],
    aceQueryName: "Woolworths Group",
    registryQuery: "Woolworths Group",
    linkedPorts: ["AUMEL", "AUSYD", "AUBNE"],
    regions: ["NSW", "VIC", "QLD", "WA", "SA", "National AU"],
    order1Services: [
      "Supermarket replenishment, ordering & Primary Connect distribution centres",
      "Cold-chain fresh produce & meat logistics",
      "Online grocery fulfilment & retail POS",
    ],
    industryLinks: [
      {
        industry: "Agriculture, Poultry & Fresh Produce Suppliers",
        regions: ["VIC", "NSW", "QLD", "SA"],
        mechanism: "Perishable food suppliers (e.g. poultry, horticulture, dairy) face immediate cold-storage bottlenecks and spoilt stock if DC receiving slots halt.",
        reference_source: "ABS Australian National Accounts Input-Output Tables (Food Product Manufacturing -> Retail Trade) & public supplier annual reports",
      },
      {
        industry: "Hospitality & Liquor Distribution (Endeavour Group)",
        regions: ["National AU"],
        mechanism: "Shared technology and supply-chain services disclosed in Endeavour Group FY2026 Appendix 4E create operational coupling.",
        reference_source: "Endeavour Group Appendix 4E (public ASX filing, via Osuwon Footing)",
      },
      {
        industry: "Refrigerated Road Freight & Automated Warehousing",
        regions: ["NSW", "VIC", "QLD"],
        mechanism: "Linehaul carriers and automated fulfilment operators experience trailer queuing, missed dock slots, and backhaul capacity loss.",
        reference_source: "BITRE Australian Freight & Supply Chain Strategy indicators",
      },
      {
        industry: "Consumer Retail & Household Spending",
        regions: ["National AU"],
        mechanism: "Store-level stockouts in fresh and staple lines shift short-term demand toward competing supermarket chains and local grocers (unquantified without store telemetry).",
        reference_source: "ACCC Supermarkets Inquiry public reports",
      },
    ],
    horizons: {
      "24h": {
        risk: "moderate",
        impact: "DC slot delays and manual ordering fallbacks; perishable intake slowed at metropolitan depots while store shelves absorb day-1 buffer stock.",
        assumptions: ["Stores carry 24–48h fresh buffer and 3–7d ambient stock.", "Primary Connect EDI/WMS systems are degraded rather than physically destroyed."],
      },
      "7d": {
        risk: "high",
        impact: "Fresh produce, poultry, and dairy cold-chain backlogs force supplier rerouting or discounting; regional store gaps emerge across east-coast corridors and Tasmania.",
        assumptions: ["Sustained WMS/ordering outage across multiple DCs without full failover.", "Alternative grocery channels cannot immediately absorb 100% of displaced perishable volume."],
      },
      "30d": {
        risk: "severe",
        impact: "Material working-capital stress for single-buyer agricultural suppliers, contract SLA breaches with transport/automation vendors, and measurable quarterly retail margin compression.",
        assumptions: ["No full system restoration within 14 days.", "Force-majeure / cyber-exclusion clauses in vendor contracts remain contested."],
      },
    },
  },
  {
    key: "dpworld-ports",
    canonicalName: "DP World Australia / Australian Container Ports",
    aliases: ["dp world", "dp world australia", "port of melbourne", "aumel", "port botany", "ausyd", "port of brisbane", "aubne", "fremantle", "aufre"],
    aceQueryName: "DP World Australia",
    registryQuery: "DP World",
    linkedPorts: ["AUMEL", "AUSYD", "AUBNE", "AUFRE"],
    regions: ["VIC", "NSW", "QLD", "WA"],
    order1Services: [
      "Container stevedoring, vessel discharge & loading across 4 capital-city terminals (Melbourne, Sydney/Botany, Brisbane, Fremantle)",
      "Landside truck gate-in/gate-out & container release EDI",
      "Intermodal rail shuttle transfer to metropolitan freight hubs",
    ],
    industryLinks: [
      {
        industry: "Retail, FMCG & Imported Consumer Goods",
        regions: ["VIC", "NSW", "QLD", "WA"],
        mechanism: "Container terminals handle the vast majority of Australia's non-bulk retail imports; terminal gate halts freeze stock-in-transit and trigger demurrage/detention accumulation.",
        reference_source: "BITRE Waterline Container Stevedoring Monitoring Reports",
      },
      {
        industry: "Cold-Chain Pharmaceuticals, Fresh Food & Agricultural Exports",
        regions: ["VIC", "NSW", "QLD", "WA"],
        mechanism: "Reefer containers carrying medicines, meat, dairy, and horticulture require continuous terminal power and timed customs release.",
        reference_source: "BITRE Australian Sea Freight & Home Affairs SOCI Act 2018 (Critical Port Sector)",
      },
      {
        industry: "Construction Materials, Machinery & Automotive Parts",
        regions: ["VIC", "NSW", "QLD", "WA"],
        mechanism: "Just-in-time hardware, timber, and parts importers face project-site delays when terminal backlogs extend vessel turnarounds.",
        reference_source: "ABS Input-Output Tables (Water Transport -> Construction & Wholesale Trade)",
      },
      {
        industry: "Road Transport, Customs Brokers & Intermodal Rail",
        regions: ["VIC", "NSW", "QLD", "WA"],
        mechanism: "Cancelled Vehicle Booking System (VBS) slots leave prime movers idle and create multi-week yard congestion even after IT restoration.",
        reference_source: "ACCC Container Stevedoring Monitoring Report",
      },
    ],
    horizons: {
      "24h": {
        risk: "high",
        impact: "Immediate halt of landside truck gates and VBS slots; vessels hold at anchorage or berth without container release; urgent medical/reefer cargo requires manual priority triage.",
        assumptions: ["IT isolation disconnects internet-facing EDI/gate systems (as in DP World Nov 2023).", "Competing stevedores (Patrick, VICT, Hutchison) remain operational but cannot immediately re-berth already-discharged boxes."],
      },
      "7d": {
        risk: "severe",
        impact: "Tens of thousands of containers accumulate on quayside; importers incur detention/storage disputes, regional retail replenishment slips, and vessel schedules skip secondary ports.",
        assumptions: ["Multi-day terminal outage across 2+ capital-city gateways.", "Yard density exceeds 85% working capacity, slowing recovery throughput."],
      },
      "30d": {
        risk: "severe",
        impact: "Extended vessel-rotation disruption across Asia-Oceania shipping lines, acute manufacturing/construction input shortages, and formal regulatory/insurance claims across importers.",
        assumptions: ["Sustained stevedore incapacity or prolonged manual-only clearance.", "No emergency diversion of entire shipping alliances within 14 days."],
      },
    },
    precedent: {
      event: "DP World Australia Cyber Incident (November 2023)",
      date: "2023-11-13",
      confirmed_facts: "Publicly confirmed cyber incident forced DP World Australia to close Sydney (Port Botany), Melbourne, Brisbane, and Fremantle container port operations (~40% of AU container trade), halting landside container movements for ~3 days and creating a backlog of ~30,000 containers.",
      source_url: "https://www.theguardian.com/australia-news/2023/nov/13/australian-port-operator-hit-by-cyber-attack-says-cargo-may-be-stranded-for-days",
    },
  },
  {
    key: "auspost",
    canonicalName: "Australia Post",
    aliases: ["australia post", "auspost", "startrack", "auspost.com.au"],
    aceQueryName: "Australia Post",
    registryQuery: "Australian Postal Corporation",
    linkedPorts: ["AUMEL", "AUSYD", "AUBNE", "AUFRE"],
    regions: ["National AU", "Regional & Remote AU"],
    order1Services: [
      "Domestic parcel delivery & StarTrack express road/air freight",
      "E-commerce last-mile fulfilment & Post Office retail/Bank@Post counter services",
      "Government correspondence, identity & passport logistics",
    ],
    industryLinks: [
      {
        industry: "E-Commerce Retailers & SME Merchants",
        regions: ["National AU"],
        mechanism: "Disrupted parcel induction, tracking, or manifest APIs stall order fulfilment and increase customer refund/chargeback rates.",
        reference_source: "Australia Post Annual Report & ACCC Postal Services Monitoring",
      },
      {
        industry: "Regional Banking & Government Identity Services (Bank@Post)",
        regions: ["Regional & Remote AU"],
        mechanism: "Regional towns with closed bank branches depend on Post Office outlets for cash deposits, bill payments, and passport processing.",
        reference_source: "Australian Parliament Regional Banking Inquiry public reports",
      },
      {
        industry: "Healthcare & Mail-Order Pharmacy Distribution",
        regions: ["Regional & Remote AU", "VIC", "NSW", "QLD", "WA"],
        mechanism: "Express StarTrack corridors move clinical supplies and time-sensitive medicines to regional clinics and pharmacies.",
        reference_source: "Home Affairs SOCI Act critical transport & logistics context",
      },
    ],
    horizons: {
      "24h": {
        risk: "moderate",
        impact: "Delayed parcel scanning/label generation and express cut-off misses across Sydney/Melbourne sorting hubs.",
        assumptions: ["Sorting IT/manifest outage rather than physical fleet immobilisation."],
      },
      "7d": {
        risk: "high",
        impact: "Multi-million parcel backlog across SME e-commerce; merchants shift overflow to private couriers at higher unit cost; regional deliveries slip by 3–7 business days.",
        assumptions: ["Competing couriers hit capacity ceilings quickly in regional postcodes."],
      },
      "30d": {
        risk: "severe",
        impact: "Severe cash-flow impact on online-only SMEs, delayed statutory/government mail, and material SLA penalties on StarTrack B2B logistics contracts.",
        assumptions: ["Prolonged sorting or customs-clearance outage exceeding 2 weeks."],
      },
    },
  },
  {
    key: "bunnings",
    canonicalName: "Bunnings Group",
    aliases: ["bunnings", "bunnings group", "wesfarmers", "bunnings.com.au", "wes.ax"],
    aceQueryName: "Bunnings",
    registryQuery: "Wesfarmers",
    linkedPorts: ["AUMEL", "AUSYD", "AUFRE"],
    regions: ["VIC", "NSW", "QLD", "WA", "SA", "National AU"],
    order1Services: [
      "Trade & retail hardware store POS, PowerPass commercial accounts, and warehouse replenishment",
      "Imported building-materials & timber supply chain",
    ],
    industryLinks: [
      {
        industry: "Residential & Commercial Construction Contractors",
        regions: ["National AU"],
        mechanism: "Trade account (PowerPass) and job-site delivery disruptions stall small builders and sub-contractors operating on tight completion schedules.",
        reference_source: "Wesfarmers Annual Report (Bunnings Trade segment) & ABS Construction Work Done",
      },
      {
        industry: "Hardware, Timber & Building-Product Importers",
        regions: ["VIC", "NSW", "WA"],
        mechanism: "Import-heavy building lines rely on Melbourne, Port Botany, and Fremantle container flows and EDI replenishment.",
        reference_source: "BITRE Container Trade & Wesfarmers public disclosures",
      },
    ],
    horizons: {
      "24h": {
        risk: "low",
        impact: "Online click-and-collect or PowerPass invoicing delays; walk-in store inventory buffers immediate trade demand.",
        assumptions: ["Physical stores remain open with offline POS fallback."],
      },
      "7d": {
        risk: "moderate",
        impact: "High-turnover timber, fasteners, and plumbing SKU stockouts; commercial builders shift urgent orders to independent trade merchants.",
        assumptions: ["Replenishment EDI or warehouse dispatch remains degraded."],
      },
      "30d": {
        risk: "high",
        impact: "Cascading residential build delays, importer invoice disputes, and working-capital drag on domestic hardware wholesalers.",
        assumptions: ["Multi-week disruption affecting both IT replenishment and port container clearance."],
      },
    },
  },
  {
    key: "nab",
    canonicalName: "National Australia Bank",
    aliases: ["nab", "national australia bank", "nab.com.au", "nab.ax"],
    aceQueryName: "National Australia Bank",
    registryQuery: "National Australia Bank",
    linkedPorts: ["AUMEL", "AUSYD"],
    regions: ["VIC", "NSW", "National AU"],
    order1Services: [
      "Business banking, NPP/BECS supplier payment rails & trade finance letters of credit",
      "Merchant acquiring (HICAPS / POS terminals) across retail & healthcare",
    ],
    industryLinks: [
      {
        industry: "SME Supply-Chain Settlement & Trade Finance",
        regions: ["National AU"],
        mechanism: "Delayed corporate payment batches, payroll runs, and trade-finance credit releases halt downstream goods release when suppliers require cleared funds before dispatch.",
        reference_source: "APRA CPS 230 Operational Risk Management & RBA Payments System Board reports",
      },
      {
        industry: "Agribusiness & Regional Export Financing",
        regions: ["VIC", "NSW", "QLD", "WA"],
        mechanism: "NAB is Australia's largest agribusiness lender; settlement and FX hedging outages directly delay agricultural export documentation and farm input purchases.",
        reference_source: "NAB Annual Report (Business & Private Banking / Agribusiness)",
      },
    ],
    horizons: {
      "24h": {
        risk: "high",
        impact: "Merchant POS / HICAPS interruptions and missed same-day B2B supplier settlement cut-offs; immediate APRA CPS 234 notification clock starts if cyber-related.",
        assumptions: ["Core payment gateway or corporate banking portal degraded."],
      },
      "7d": {
        risk: "severe",
        impact: "Liquidity squeeze on SME suppliers waiting on receivables; delayed port/customs duty payments and letters of credit hold physical shipments.",
        assumptions: ["Corporate payment rails remain unavailable across a weekly payroll/settlement cycle."],
      },
      "30d": {
        risk: "severe",
        impact: "Systemic working-capital contagion across agribusiness and SME logistics chains; regulatory intervention by APRA/RBA and large-scale client migration.",
        assumptions: ["Unresolved core banking outage exceeding regulatory tolerance limits."],
      },
    },
  },
];

function normalizeDuration(raw?: string): DisruptionDuration {
  const s = (raw ?? "7d").toLowerCase().trim();
  if (/^24\s*h|1\s*d|day/.test(s)) return "24h";
  if (/^30\s*d|month/.test(s)) return "30d";
  return "7d";
}

function normalizeMode(raw?: string): CascadeMode {
  const s = (raw ?? "detonate").toLowerCase().trim();
  if (s === "live") return "live";
  if (s === "replay") return "replay";
  return "detonate";
}

function matchProfile(input: string): SupplyChainProfile | undefined {
  const lower = input.toLowerCase();
  for (const profile of AU_SUPPLY_CHAIN_PROFILES) {
    if (profile.aliases.some((a) => lower.includes(a))) {
      return profile;
    }
  }
  return undefined;
}

export function extractTargetAndDuration(rawInput: string, explicitDuration?: string): { target: string; duration: DisruptionDuration } {
  const text = rawInput.trim();
  let duration: DisruptionDuration = normalizeDuration(explicitDuration);
  if (!explicitDuration) {
    if (/\b(24[\s-]*h|24[\s-]*hours?|1[\s-]*day)\b/i.test(text)) duration = "24h";
    else if (/\b(30[\s-]*d|30[\s-]*days?|1[\s-]*month)\b/i.test(text)) duration = "30d";
    else if (/\b(7[\s-]*d|7[\s-]*days?|1[\s-]*week|week)\b/i.test(text)) duration = "7d";
  }
  return { target: text, duration };
}

function riskToProbability(risk: "low" | "moderate" | "high" | "severe"): number {
  if (risk === "severe") return 0.86;
  if (risk === "high") return 0.68;
  if (risk === "moderate") return 0.42;
  return 0.18;
}

export interface ReplayAemoWindowResult {
  eligible: boolean;
  intervalStartIso?: string;
  cutoffIso?: string;
  reason?: string;
}

/**
 * Returns the exact UTC epoch ms for the end of a calendar date (next-day 00:00:00)
 * in Australia/Sydney (handling both AEDT UTC+11 and AEST UTC+10 automatically).
 */
export function endOfSydneyDayUtcMs(yyyyMmDd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const nextUtcMidnight = Date.UTC(year, month - 1, day + 1, 0, 0, 0);
  // Probe around Sydney midnight (UTC+11) to read the active Australia/Sydney offset (+10 or +11)
  const probe = new Date(nextUtcMidnight - 11 * 3600 * 1000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Australia/Sydney",
    timeZoneName: "shortOffset",
  }).formatToParts(probe);
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+10";
  const offMatch = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(tzName);
  const sign = offMatch?.[1] === "-" ? -1 : 1;
  const hours = offMatch ? Number(offMatch[2]) : 10;
  const mins = offMatch?.[3] ? Number(offMatch[3]) : 0;
  const offsetMs = sign * (hours * 60 + mins) * 60 * 1000;
  return nextUtcMidnight - offsetMs;
}

/**
 * Computes a leak-free historical 3-hour AEMO NEM window ending at `as_of`
 * (interval_start = as_of - 3h, window_hours = 3), respecting AEMO's ~13-month archive horizon.
 * Date-only `YYYY-MM-DD` cutoffs are aligned to the end of that day in Australia/Sydney
 * (e.g. 2026-12-15 -> 2026-12-15T13:00:00Z, 24:00 AEDT) so they line up with date-stamped
 * Australian public statements in Knock-on's Replay timeline.
 * Guidance provided directly by Chrysolite494 (author of AEMO Grid Exposure).
 */
export function computeReplayAemoWindow(asOfRaw: string | null, nowMs: number = Date.now()): ReplayAemoWindowResult {
  if (!asOfRaw) return { eligible: false, reason: "Replay cutoff (as_of) not provided." };
  const trimmed = asOfRaw.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsedMs = isDateOnly ? endOfSydneyDayUtcMs(trimmed) : Date.parse(trimmed);
  if (parsedMs === null || Number.isNaN(parsedMs)) {
    return { eligible: false, reason: `Could not parse as_of "${trimmed}" as an ISO date/timestamp.` };
  }
  const thirteenMonthsMs = 395 * 24 * 3600 * 1000;
  if (nowMs - parsedMs > thirteenMonthsMs) {
    return {
      eligible: false,
      reason: `AEMO keeps ~13 months of 5-minute NEM price history; as_of ${trimmed} is outside the archive window.`,
    };
  }
  if (parsedMs > nowMs + 60_000) {
    return {
      eligible: false,
      reason: `as_of ${trimmed} (${new Date(parsedMs).toISOString().replace(/\.\d{3}Z$/, "Z")} end-of-day Sydney) is in the future; historical AEMO Replay requires a past cutoff.`,
    };
  }
  const intervalStartMs = parsedMs - 3 * 3600 * 1000;
  return {
    eligible: true,
    intervalStartIso: new Date(intervalStartMs).toISOString().replace(/\.\d{3}Z$/, "Z"),
    cutoffIso: new Date(parsedMs).toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
}

/**
 * Filters Go Hard Sensei's Knock-on `incident.json` timeline strictly to events on or before `as_of`
 * so Replay mode has zero look-ahead leakage while preserving primary ASX/public statement URLs.
 * Date-only `YYYY-MM-DD` cutoffs map to end-of-day Australia/Sydney (matching the AEMO Replay window).
 * Full UTC timestamps conservatively include only dates whose Sydney day ended at or before `as_of`.
 */
export function filterKnockOnTimeline(
  feed: KnockOnIncidentFeed,
  asOfRaw: string | null,
): NonNullable<SupplyChainPropagationResult["replay_timeline"]> {
  const sourcesMap = feed.sources ?? {};
  const trimmedAsOf = asOfRaw?.trim() || null;
  const isDateOnly = Boolean(trimmedAsOf && /^\d{4}-\d{2}-\d{2}$/.test(trimmedAsOf));
  const cutoffMs = trimmedAsOf
    ? isDateOnly
      ? endOfSydneyDayUtcMs(trimmedAsOf)
      : Date.parse(trimmedAsOf)
    : null;
  const hasValidCutoff = cutoffMs !== null && !Number.isNaN(cutoffMs);
  const rawEvents = feed.events ?? [];

  const isDateOnOrBeforeCutoff = (yyyyMmDd: string): boolean => {
    if (!hasValidCutoff || !trimmedAsOf) return true;
    if (isDateOnly) return yyyyMmDd <= trimmedAsOf;
    const evEndMs = endOfSydneyDayUtcMs(yyyyMmDd);
    return evEndMs !== null && evEndMs <= cutoffMs!;
  };

  const allNormalized = rawEvents
    .map((ev) => {
      const date = `2026-12-${String(ev.day).padStart(2, "0")}`;
      const src = sourcesMap[ev.source];
      return {
        date,
        day: ev.day,
        who: ev.who,
        case_relation: (ev.case === 1 ? "woolworths_incident" : "separate_dec_2026_incident") as
          | "woolworths_incident"
          | "separate_dec_2026_incident",
        what: ev.what,
        quote: ev.quote ?? null,
        source_name: src?.name ?? ev.source,
        source_url: src?.url ?? "https://34-153-169-35.sslip.io/",
      };
    })
    .sort((a, b) => a.day - b.day);

  const visibleEvents = allNormalized.filter((e) => isDateOnOrBeforeCutoff(e.date));
  const filteredCount = allNormalized.length - visibleEvents.length;

  const visibleShelves = (feed.shelves ?? [])
    .map((s) => {
      const date = `2026-12-${String(s.day).padStart(2, "0")}`;
      const src = sourcesMap[s.source];
      return {
        date,
        day: s.day,
        states: s.states,
        source_name: src?.name ?? s.source,
        source_url: src?.url ?? "https://34-153-169-35.sslip.io/",
      };
    })
    .filter((s) => isDateOnOrBeforeCutoff(s.date))
    .sort((a, b) => a.day - b.day);

  return {
    provider: "Go Hard Sensei / Knock-on (https://34-153-169-35.sslip.io/)",
    source_url: "https://34-153-169-35.sslip.io/incident.json",
    about: feed.about ?? "The December 2026 Woolworths Group cyber incident, day by day, from public statements.",
    cutoff_as_of: asOfRaw,
    total_events_in_feed: allNormalized.length,
    shown_events: visibleEvents.length,
    filtered_post_cutoff_events: filteredCount,
    events: visibleEvents,
    latest_shelves: visibleShelves.length > 0 ? visibleShelves[visibleShelves.length - 1] : null,
  };
}

export async function propagateSupplyChainDisruption(query: SupplyChainQuery): Promise<SupplyChainPropagationResult> {
  const checkedAt = new Date().toISOString();
  const { target, duration } = extractTargetAndDuration(query.target, query.duration);
  const mode = normalizeMode(query.mode);
  const asOf = query.as_of?.trim() || null;
  const depth = Math.min(2, Math.max(1, Number(query.depth ?? 2) || 2));

  const profile = matchProfile(target);
  const matchedDirectPort = matchPort(target);

  // Use Cascade org-propagation mode ONLY when an Australian enterprise profile matches,
  // explicit Cascade-only params (as_of / contract_terms) are provided, or a clean company name
  // yields real osuwon-footing links. Standard SHIPMENT_DELAY_RISK_GENERAL route/cargo queries
  // (even if a request builder sends mode/duration) must never get Cascade simulation boilerplate.
  const isLikelyRouteOrCargo =
    !profile &&
    !query.as_of &&
    !query.contract_terms &&
    (Boolean(matchedDirectPort) ||
      /\b(shipment|container|vessel|cargo|freight|transit|corridor|customs|teu|bill of lading|rerout|eta|etd|delay|canal|strait|typhoon|hurricane|storm|congestion|backlog|strike|port|airport|airfreight|dhl|fedex|ups|maersk|msc|cma|hapag|evergreen|cosco|from\s+.+\s+to\s+|via\s+)\b/i.test(
        target,
      ) ||
      target.split(/\s+/).length >= 5);

  const canonicalLabel = profile?.canonicalName ?? matchedDirectPort?.name ?? target;
  const aceOrgQuery = isLikelyRouteOrCargo ? null : (profile?.aceQueryName ?? target);
  const registryQuery = isLikelyRouteOrCargo ? null : (profile?.registryQuery ?? target);

  // Determine ports to check live via Countersign Maritime (#6596)
  const portCodesToCheck: string[] = [];
  if (matchedDirectPort) portCodesToCheck.push(matchedDirectPort.locode);
  if (profile) {
    for (const p of profile.linkedPorts) {
      if (!portCodesToCheck.includes(p)) portCodesToCheck.push(p);
    }
  }
  const uniquePorts = portCodesToCheck.slice(0, 4);

  const partnerIntegrations: PartnerIntegrationStatus[] = [];

  // 1. Live cross-builder calls in parallel:
  //    - ace (Osuwon Footing #7039) for verified supplier/customer graph
  //    - Countersign Maritime (#6596) for live port telemetry (skipped in replay mode to stay leak-free)
  //    - Countersign Registry (#6515) for live GLEIF corporate parent chain
  //    - Go Hard Sensei (#6893/#7040) when contract_terms are provided
  const tAce = Date.now();
  const aceUrl = aceOrgQuery
    ? `https://osuwon-footing.ace-won.workers.dev/footing?organisation=${encodeURIComponent(aceOrgQuery)}&depth=${depth}`
    : null;
  const acePromise = aceUrl
    ? (async () => {
        let res = await fetchJson<AceFootingResponse>(aceUrl, { timeoutMs: 12_000, cacheTtlMs: 10 * 60_000 });
        if (!res.ok && res.status === 0) {
          res = await fetchJson<AceFootingResponse>(aceUrl, { timeoutMs: 12_000, cacheTtlMs: 10 * 60_000 });
        }
        return { res, elapsed: Date.now() - tAce };
      })()
    : Promise.resolve(null);

  const tMaritime = Date.now();
  const maritimePromise = mode !== "replay" && uniquePorts.length > 0
    ? Promise.all(uniquePorts.map((p) => checkPortCongestion(p).catch(() => null))).then((arr) => ({
        ports: arr.filter((x): x is PortCongestionResult => Boolean(x)),
        elapsed: Date.now() - tMaritime,
      }))
    : Promise.resolve({ ports: [] as PortCongestionResult[], elapsed: 0 });

  const tReg = Date.now();
  const registryPromise = registryQuery
    ? corporateRegistryLookup(registryQuery, "AU").catch(() => null).then((res) => ({ res, elapsed: Date.now() - tReg }))
    : Promise.resolve(null);

  const tSensei = Date.now();
  const trimmedContract = query.contract_terms?.trim();
  const senseiPromise = trimmedContract
    ? fetch("https://34-153-169-35.sslip.io/contract-triggers", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ contract: trimmedContract }),
        signal: AbortSignal.timeout(7_000),
      })
        .then(async (r) => ({
          ok: r.ok,
          status: r.status,
          data: r.ok ? ((await r.json()) as SenseiContractResponse) : undefined,
          elapsed: Date.now() - tSensei,
        }))
        .catch((err) => ({
          ok: false,
          status: 0,
          data: undefined,
          error: err instanceof Error ? err.message : String(err),
          elapsed: Date.now() - tSensei,
        }))
    : Promise.resolve(null);

  const tSenseiCost = Date.now();
  const senseiCostPromise = trimmedContract
    ? fetch("https://34-153-169-35.sslip.io/disruption-cost", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          contracts: [{ supplier: canonicalLabel, terms: trimmedContract }],
          lasts_hours: [24, 168, 720],
        }),
        signal: AbortSignal.timeout(7_000),
      })
        .then(async (r) => ({
          ok: r.ok,
          status: r.status,
          data: r.ok ? ((await r.json()) as SenseiDisruptionCostResponse) : undefined,
          elapsed: Date.now() - tSenseiCost,
        }))
        .catch((err) => ({
          ok: false,
          status: 0,
          data: undefined,
          error: err instanceof Error ? err.message : String(err),
          elapsed: Date.now() - tSenseiCost,
        }))
    : Promise.resolve(null);

  // Determine NEM electricity grid zones to check via Chrysolite494 / AEMO Grid Exposure
  const STATE_TO_NEM: Record<string, string> = {
    VIC: "VIC1",
    NSW: "NSW1",
    QLD: "QLD1",
    SA: "SA1",
    TAS: "TAS1",
  };
  const nemZonesToCheck: string[] = [];
  if (matchedDirectPort?.state && STATE_TO_NEM[matchedDirectPort.state]) {
    nemZonesToCheck.push(STATE_TO_NEM[matchedDirectPort.state]);
  }
  if (profile) {
    for (const reg of profile.regions) {
      const zone = STATE_TO_NEM[reg];
      if (zone && !nemZonesToCheck.includes(zone)) nemZonesToCheck.push(zone);
    }
  }
  const uniqueNemZones = nemZonesToCheck.slice(0, 2);

  const tAemo = Date.now();
  const replayAemoWindow = mode === "replay" ? computeReplayAemoWindow(asOf) : null;
  const shouldQueryAemo =
    uniqueNemZones.length > 0 && (mode !== "replay" || Boolean(replayAemoWindow?.eligible));
  const aemoIntervalStart = mode === "replay" ? (replayAemoWindow?.intervalStartIso ?? "latest") : "latest";
  const aemoTimeoutMs = mode === "replay" ? 20_000 : 9_000;

  const aemoPromise = shouldQueryAemo
    ? Promise.all(
        uniqueNemZones.map(async (zone) => {
          const url = `https://telegraph-provider.vercel.app/api/aemo-exposure?node_or_zone=${encodeURIComponent(zone)}&interval_start=${encodeURIComponent(aemoIntervalStart)}&window_hours=3`;
          const res = await fetchJson<ChrysoliteAemoResponse>(url, {
            timeoutMs: aemoTimeoutMs,
            cacheTtlMs: mode === "replay" ? 30 * 60_000 : 5 * 60_000,
          });
          return res.ok && res.data?.exposure ? { zone, data: res.data } : null;
        }),
      ).then((arr) => ({
        items: arr.filter((x): x is { zone: string; data: ChrysoliteAemoResponse } => Boolean(x)),
        elapsed: Date.now() - tAemo,
      }))
    : Promise.resolve({ items: [] as Array<{ zone: string; data: ChrysoliteAemoResponse }>, elapsed: 0 });

  // Fetch Go Hard Sensei's open Knock-on incident.json timeline in Replay mode for Australian targets
  const tKnockOn = Date.now();
  const shouldQueryKnockOn = mode === "replay" && !isLikelyRouteOrCargo;
  const knockOnPromise = shouldQueryKnockOn
    ? fetchJson<KnockOnIncidentFeed>("https://34-153-169-35.sslip.io/incident.json", {
        timeoutMs: 8_000,
        cacheTtlMs: 10 * 60_000,
      }).then((res) => ({ res, elapsed: Date.now() - tKnockOn }))
    : Promise.resolve(null);

  // Also run baseline shipment delay model when input looks like a free-text shipment/route
  const baseDelayPromise = !profile
    ? assessShipmentDelayRisk(target).catch(() => null)
    : Promise.resolve(null);

  const [aceOut, maritimeOut, regOut, senseiOut, senseiCostOut, aemoOut, knockOnOut, baseDelay] = await Promise.all([
    acePromise,
    maritimePromise,
    registryPromise,
    senseiPromise,
    senseiCostPromise,
    aemoPromise,
    knockOnPromise,
    baseDelayPromise,
  ]);

  const sources = new Set<string>();
  const factors: string[] = [];
  const nodes: MapNode[] = [];
  const links: MapLink[] = [];
  const nodeIds = new Set<string>();

  const addNode = (node: MapNode) => {
    if (nodeIds.has(node.id)) return;
    nodeIds.add(node.id);
    nodes.push(node);
  };

  const rootId = matchedDirectPort ? `port:${matchedDirectPort.locode}` : `org:${canonicalLabel.toLowerCase()}`;
  addNode({
    id: rootId,
    type: matchedDirectPort ? "port" : "organisation",
    name: canonicalLabel,
    evidence_class: "confirmed_public_link",
    source: "Query target",
  });

  // Process ace (Osuwon Footing #7039) live supplier/customer graph + separate result.operates_at terminal links.
  // Per ace's integration guidance: read result.relies_on_it and result.sells_to_it directly,
  // carry source_url/document_date/quote/status through verbatim, preserve effect: "unknown"
  // wherever osuwon-footing marks it unknown, keep result.operates_at strictly separate from supplier links
  // labelled "as of <year>", and never assert unverified supplier-to-port routing.
  const order2Orgs: SupplyChainPropagationResult["propagation_orders"]["order_2_dependent_organisations"] = [];
  const terminalOperations: SupplyChainPropagationResult["terminal_operations"] = [];
  if (aceOut && aceOut.res.ok && aceOut.res.data?.result) {
    const aceData = aceOut.res.data;
    const aceResult = aceData.result!;
    let contributed = 0;
    let terminalContributed = 0;

    const processAceList = (
      items: AceFootingRelationItem[] | undefined,
      direction: "relies_on_target" | "supplies_target",
    ) => {
      const isRelies = direction === "relies_on_target";
      for (const item of items ?? []) {
        const otherName = (item.organisation ?? item.name ?? "").trim();
        if (!otherName || otherName.toLowerCase() === canonicalLabel.toLowerCase()) continue;

        const pathHops = item.path ?? [];
        const primaryHop = pathHops[pathHops.length - 1] ?? pathHops[0];
        const docDate = primaryHop?.document_date ?? item.date;

        // Enforce strict Replay as_of cutoff across every hop in the path
        if (mode === "replay" && asOf) {
          const cutoff = asOf.slice(0, 10);
          const hasFutureHop = pathHops.some((h) => h.document_date && h.document_date > cutoff);
          if (hasFutureHop || (docDate && docDate > cutoff)) {
            continue;
          }
        }

        const supplies = item.supplies ?? primaryHop?.supplies ?? item.relation ?? (isRelies ? "relies on target" : "supplies target");
        const preservedEffect = item.effect ?? "unknown";
        const sourceUrl = primaryHop?.source_url ?? item.url;
        const relationLabel = primaryHop?.reads
          ? `${primaryHop.reads}: ${supplies} (effect: ${preservedEffect})`
          : `${supplies} (effect: ${preservedEffect})`;

        const otherId = `org:${otherName.toLowerCase()}`;
        addNode({
          id: otherId,
          type: isRelies ? "customer" : "supplier",
          name: otherName,
          evidence_class: "confirmed_public_link",
          source: "osuwon-footing by ace (#7039)",
          metadata: {
            effect: preservedEffect,
            status: primaryHop?.status,
            document_date: docDate,
            port_linkage: "unverified_not_in_source",
          },
        });
        links.push({
          from: isRelies ? rootId : otherId,
          to: isRelies ? otherId : rootId,
          relation: relationLabel,
          order: 2,
          evidence_class: "confirmed_public_link",
          source: "osuwon-footing by ace (#7039)",
          source_url: sourceUrl,
          source_date: docDate,
        });
        order2Orgs.push({
          organisation: otherName,
          direction,
          supplier: primaryHop?.supplier ?? (isRelies ? canonicalLabel : otherName),
          customer: primaryHop?.customer ?? (isRelies ? otherName : canonicalLabel),
          supplies,
          service: primaryHop?.service,
          relation: primaryHop?.reads ?? supplies,
          effect: preservedEffect,
          status: primaryHop?.status,
          quote: primaryHop?.quote,
          question: item.question,
          port_linkage: "unverified_not_in_source",
          evidence_class: "confirmed_public_link",
          source: "osuwon-footing by ace (https://osuwon-footing.ace-won.workers.dev)",
          source_type: primaryHop?.source_type,
          source_url: sourceUrl,
          source_date: docDate,
        });
        contributed++;
      }
    };

    processAceList(aceResult.relies_on_it, "relies_on_target");
    processAceList(aceResult.sells_to_it, "supplies_target");

    // Process result.operates_at separately from supplier/customer links (labelled "as of <as_of>")
    for (const op of aceResult.operates_at ?? []) {
      const operator = (op.operator ?? "").trim();
      const portName = (op.port ?? "").trim();
      if (!operator || !portName) continue;
      const opAsOf = (op.as_of ?? "2022").trim();
      // Replay cutoff guard: year-only as_of like "2022" is treated as end of that year ("2022-12-31")
      if (mode === "replay" && asOf) {
        const cutoff = asOf.slice(0, 10);
        const cmpDate = /^\d{4}$/.test(opAsOf) ? `${opAsOf}-12-21` : opAsOf;
        if (cmpDate > cutoff) continue;
      }
      const asOfLabel = `as of ${opAsOf}`;
      terminalOperations.push({
        operator,
        port: portName,
        city: op.city,
        relation: "operates a terminal at",
        as_of: opAsOf,
        as_of_label: asOfLabel,
        quote: op.quote ?? "",
        source_url: op.source_url ?? "",
        source: "osuwon-footing by ace (#7039, result.operates_at)",
        evidence_class: "confirmed_public_link",
      });
      const matchedOpPort = matchPort(op.city ?? portName) ?? matchPort(portName);
      const opPortId = matchedOpPort ? `port:${matchedOpPort.locode}` : `port:${portName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      addNode({
        id: opPortId,
        type: "port",
        name: matchedOpPort ? `Port of ${matchedOpPort.name} (${matchedOpPort.locode})` : portName,
        evidence_class: "confirmed_public_link",
        source: "osuwon-footing by ace (#7039, result.operates_at)",
        metadata: { as_of: asOfLabel, operator, source_url: op.source_url },
      });
      links.push({
        from: rootId,
        to: opPortId,
        relation: `operates a terminal at (${asOfLabel})`,
        order: 1,
        evidence_class: "confirmed_public_link",
        source: "osuwon-footing by ace (#7039, result.operates_at)",
        source_url: op.source_url,
        source_date: opAsOf,
      });
      terminalContributed++;
    }

    const totalAceItems = contributed + terminalContributed;
    if (contributed > 0) {
      sources.add("osuwon-footing supplier/customer graph by ace (osuwon-footing.ace-won.workers.dev, #7039)");
      factors.push(
        `Confirmed ${contributed} public organisation-to-organisation link(s) via osuwon-footing (ace, #7039): ${order2Orgs.slice(0, 4).map((o) => `${o.organisation} [effect: ${o.effect}]`).join(", ")}.`,
      );
    }
    if (terminalContributed > 0) {
      sources.add("osuwon-footing terminal operations by ace (osuwon-footing.ace-won.workers.dev, #7039, result.operates_at)");
      factors.push(
        `Confirmed ${terminalContributed} terminal operation record(s) via osuwon-footing result.operates_at (${terminalOperations.map((t) => `${t.port} [${t.as_of_label}]`).join(", ")}; kept separate from supplier links).`,
      );
    }
    const aceNotes: string[] = [];
    if (contributed > 0) aceNotes.push("relies_on_it & sells_to_it preserved verbatim with effect='unknown'");
    if (terminalContributed > 0) aceNotes.push(`operates_at (${terminalContributed} terminal record(s), ${terminalOperations[0]?.as_of_label ?? "as of 2022"}) kept separate from supplier links`);
    partnerIntegrations.push({
      builder: "ace",
      service: "Osuwon Footing (#7039)",
      endpoint: `https://osuwon-footing.ace-won.workers.dev/footing?organisation=${encodeURIComponent(aceOrgQuery!)}&depth=${depth}`,
      status: "live_ok",
      elapsed_ms: aceOut.elapsed,
      items_contributed: totalAceItems,
      note: totalAceItems === 0 ? "Target not yet indexed in osuwon-footing's public link list." : aceNotes.join("; ") + ".",
    });
  } else if (aceOrgQuery) {
    partnerIntegrations.push({
      builder: "ace",
      service: "Osuwon Footing (#7039)",
      endpoint: "https://osuwon-footing.ace-won.workers.dev/footing",
      status: "unavailable",
      elapsed_ms: aceOut?.elapsed,
      items_contributed: 0,
      note: aceOut?.res.error ?? "Partner endpoint did not respond within timeout.",
    });
  }

  // Process Countersign Registry (#6515) GLEIF parent chain
  let corporateIdentity: SupplyChainPropagationResult["corporate_identity"] = null;
  if (regOut?.res?.found) {
    const r = regOut.res;
    sources.add("GLEIF Global LEI Index via Countersign Registry (#6515)");
    corporateIdentity = {
      legal_name: r.legal_name ?? null,
      lei: r.lei ?? r.registration_id ?? null,
      jurisdiction: r.jurisdiction ?? null,
      parent_entity: r.parent_entity ? { legal_name: r.parent_entity.legal_name, lei: r.parent_entity.lei } : null,
      ultimate_parent_entity: r.ultimate_parent_entity ? { legal_name: r.ultimate_parent_entity.legal_name, lei: r.ultimate_parent_entity.lei } : null,
      source: "Countersign Registry (#6515) / GLEIF Global LEI Index",
    };
    if (r.ultimate_parent_entity && r.ultimate_parent_entity.legal_name.toLowerCase() !== canonicalLabel.toLowerCase()) {
      const parentId = `org:${r.ultimate_parent_entity.legal_name.toLowerCase()}`;
      addNode({
        id: parentId,
        type: "organisation",
        name: r.ultimate_parent_entity.legal_name,
        evidence_class: "confirmed_public_link",
        source: "GLEIF via Countersign Registry (#6515)",
        metadata: { lei: r.ultimate_parent_entity.lei },
      });
      links.push({
        from: parentId,
        to: rootId,
        relation: "ultimate corporate parent (GLEIF LEI relationship)",
        order: 2,
        evidence_class: "confirmed_public_link",
        source: "GLEIF via Countersign Registry (#6515)",
      });
    }
    partnerIntegrations.push({
      builder: "Countersign",
      service: "Countersign Registry (#6515)",
      endpoint: "https://countersign.ink/api/miners/countersign-registry/lookup",
      status: "live_ok",
      elapsed_ms: regOut.elapsed,
      items_contributed: 1,
    });
  }

  // Process Countersign Maritime (#6596) live AU/global ports
  const assessedPorts: SupplyChainPropagationResult["ports_assessed"] = [];
  let maxPortRiskBoost = 0;
  for (const p of maritimeOut.ports) {
    for (const s of p.sources) sources.add(s);
    assessedPorts.push({
      port: p.port,
      locode: p.locode,
      country: p.country,
      state: p.state,
      congestion_level: p.congestion_level,
      wait_hours: p.wait_hours,
      stevedores: p.stevedores,
      soci_critical_infrastructure: p.soci_critical_infrastructure,
      exposed_industries: p.exposed_industries,
      marine_conditions: p.marine_conditions,
    });

    const portId = `port:${p.locode}`;
    addNode({
      id: portId,
      type: "port",
      name: `Port of ${p.port} (${p.locode})`,
      evidence_class: "live_telemetry",
      source: "Countersign Maritime (#6596) / Open-Meteo Marine",
      metadata: {
        state: p.state,
        congestion_level: p.congestion_level,
        wait_hours: p.wait_hours,
        stevedores: p.stevedores,
        soci_critical_infrastructure: p.soci_critical_infrastructure,
      },
    });
    if (portId !== rootId) {
      const isDirectPortOperator = profile?.key === "dpworld-ports";
      links.push({
        from: portId,
        to: rootId,
        relation: isDirectPortOperator
          ? `confirmed container terminal port (${p.congestion_level} live congestion, est. ${p.wait_hours}h wait)`
          : `regional maritime gateway context (${p.congestion_level} live congestion, est. ${p.wait_hours}h wait — specific company/supplier port routing unverified unless sourced)`,
        order: 1,
        evidence_class: "live_telemetry",
        source: "Countersign Maritime (#6596)",
      });
    }

    if (p.congestion_level === "severe") maxPortRiskBoost = Math.max(maxPortRiskBoost, 0.22);
    else if (p.congestion_level === "high") maxPortRiskBoost = Math.max(maxPortRiskBoost, 0.14);
    else if (p.congestion_level === "moderate") maxPortRiskBoost = Math.max(maxPortRiskBoost, 0.06);
  }

  // Merge any multi-port assessments detected inside assessShipmentDelayRisk (e.g. origin + destination ports)
  if (baseDelay?.ports_assessed?.length) {
    for (const bp of baseDelay.ports_assessed) {
      if (!assessedPorts.some((p) => p.locode === bp.locode)) {
        assessedPorts.push({
          port: bp.port,
          locode: bp.locode,
          country: bp.locode.slice(0, 2),
          congestion_level: bp.congestion_level,
          wait_hours: bp.wait_hours,
        });
      }
    }
    for (const s of baseDelay.sources) sources.add(s);
  }

  if (assessedPorts.length > 0) {
    const elevated = assessedPorts.filter((p) => p.congestion_level === "high" || p.congestion_level === "severe");
    if (elevated.length > 0) {
      factors.push(
        `Live marine/wind disruption currently elevated at ${elevated.map((p) => `${p.port} (${p.locode}: ${p.congestion_level.toUpperCase()}, est. ${p.wait_hours}h wait, gusts ${p.marine_conditions?.wind_gusts_kmh ?? "n/a"} km/h)`).join("; ")}.`,
      );
    } else {
      factors.push(
        `Live marine/wind telemetry checked across ${assessedPorts.length} linked gateway port(s) (${assessedPorts.map((p) => `${p.locode}:${p.congestion_level}`).join(", ")}).`,
      );
    }
    partnerIntegrations.push({
      builder: "Countersign",
      service: "Countersign Maritime (#6596)",
      endpoint: "https://countersign.ink/api/miners/countersign-maritime/port",
      status: "live_ok",
      elapsed_ms: maritimeOut.elapsed,
      items_contributed: assessedPorts.length,
    });
  } else if (mode === "replay") {
    partnerIntegrations.push({
      builder: "Countersign",
      service: "Countersign Maritime (#6596)",
      endpoint: "https://countersign.ink/api/miners/countersign-maritime/port",
      status: "skipped",
      items_contributed: 0,
      note: "Current live port weather excluded in Replay mode to prevent post-as_of data leakage.",
    });
  }

  // Process Go Hard Sensei (#6893 /contract-triggers + #7040 /disruption-cost) if contract_terms provided
  let contractualExposure: SupplyChainPropagationResult["contractual_exposure"] = null;
  if (senseiOut || senseiCostOut) {
    const trigOk = Boolean(senseiOut?.ok && senseiOut.data);
    const costOk = Boolean(senseiCostOut?.ok && senseiCostOut.data);
    if (trigOk || costOk) {
      if (trigOk) sources.add("Contract Trigger Calculator by Go Hard Sensei (#6893, 34-153-169-35.sslip.io/contract-triggers)");
      if (costOk) sources.add("Disruption Cost Calculator by Go Hard Sensei (#7040, 34-153-169-35.sslip.io/disruption-cost)");
      contractualExposure = {
        provider: "Go Hard Sensei (#6893 sensei-contract-triggers & #7040 sensei-disruption-cost)",
        verdict: senseiOut?.data?.verdict ?? senseiCostOut?.data?.verdict,
        summary: senseiOut?.data?.summary ?? senseiOut?.data?.answer ?? senseiCostOut?.data?.summary,
        obligations: senseiOut?.data?.obligations,
        missing: senseiOut?.data?.missing ?? senseiCostOut?.data?.missing,
        ...(costOk && senseiCostOut?.data
          ? {
              disruption_cost: {
                endpoint: "https://34-153-169-35.sslip.io/disruption-cost",
                summary: senseiCostOut.data.summary,
                providers: senseiCostOut.data.providers,
                totals: senseiCostOut.data.totals,
                assumptions: senseiCostOut.data.assumptions,
                simulated: senseiCostOut.data.simulated,
              },
            }
          : {}),
        disclaimer: "Calculated strictly from the user-supplied contract text (not a real company contract and not legal advice).",
      };
      factors.push(
        `Contractual liability/trigger check via Go Hard Sensei (#6893/#7040): ${senseiCostOut?.data?.summary ?? senseiOut?.data?.summary ?? senseiOut?.data?.verdict ?? "completed"}.`,
      );
      partnerIntegrations.push({
        builder: "Go Hard Sensei",
        service: "Contract Trigger Calculator (#6893)",
        endpoint: "https://34-153-169-35.sslip.io/contract-triggers",
        status: trigOk ? "live_ok" : "unavailable",
        elapsed_ms: senseiOut?.elapsed,
        items_contributed: trigOk ? 1 : 0,
      });
      partnerIntegrations.push({
        builder: "Go Hard Sensei",
        service: "Disruption Cost Calculator (#7040 · 24h/7d/30d)",
        endpoint: "https://34-153-169-35.sslip.io/disruption-cost",
        status: costOk ? "live_ok" : "unavailable",
        elapsed_ms: senseiCostOut?.elapsed,
        items_contributed: costOk ? (senseiCostOut?.data?.providers?.[0]?.by_length?.length ?? 1) : 0,
      });
    } else {
      contractualExposure = {
        provider: "Go Hard Sensei (#6893 / #7040)",
        error: `Partner endpoints unavailable (triggers HTTP ${senseiOut?.status ?? 0}, disruption-cost HTTP ${senseiCostOut?.status ?? 0})`,
      };
      partnerIntegrations.push({
        builder: "Go Hard Sensei",
        service: "Contract Triggers & Disruption Cost (#6893 / #7040)",
        endpoint: "https://34-153-169-35.sslip.io/disruption-cost",
        status: "unavailable",
        elapsed_ms: senseiOut?.elapsed,
        items_contributed: 0,
      });
    }
  } else {
    partnerIntegrations.push({
      builder: "Go Hard Sensei",
      service: "Contract Triggers & Disruption Cost (#6893 / #7040)",
      endpoint: "https://34-153-169-35.sslip.io/disruption-cost",
      status: "skipped",
      items_contributed: 0,
      note: "Pass contract_terms to compute live 24h/7d/30d credits, caps, and termination triggers.",
    });
  }

  // Process Chrysolite494 / AEMO Grid Exposure (latest 3h settled NEM window + native map nodes/links)
  const gridExposure: SupplyChainPropagationResult["grid_exposure"] = [];
  for (const item of aemoOut.items) {
    const d = item.data;
    const price = d.price_aud_per_mwh ?? {};
    const exp = d.exposure ?? {};
    const region = d.region ?? item.zone;
    const stateCode = exp.state ?? region.replace(/\d+$/, "");
    const topSectors = (exp.sectors ?? [])
      .filter((s) => s.sector)
      .slice(0, 4)
      .map((s) => ({
        sector: s.sector ?? "Unknown",
        anzsic: s.anzsic ?? "—",
        share_of_state_pct: Number(s.share_of_state_pct ?? 0),
        spot_cost_change_aud: Number(s.spot_cost_change_aud ?? 0),
      }));

    const entry: SupplyChainPropagationResult["grid_exposure"][number] = {
      region,
      state: stateCode,
      window_start_utc: d.window?.start ?? d.start_utc ?? checkedAt,
      window_hours: Number(d.window?.hours ?? 3),
      window_average_aud_mwh: typeof price.window_average === "number" ? price.window_average : null,
      window_peak_aud_mwh: typeof price.window_peak === "number" ? price.window_peak : null,
      normal_aud_mwh: typeof price.normal_same_times_of_day === "number" ? price.normal_same_times_of_day : null,
      change_vs_normal_aud_mwh: typeof price.change_vs_normal === "number" ? price.change_vs_normal : null,
      change_vs_normal_pct: typeof price.change_vs_normal_pct === "number" ? price.change_vs_normal_pct : null,
      intervals_above_300: typeof price.intervals_above_300 === "number" ? price.intervals_above_300 : null,
      total_spot_cost_change_aud: typeof exp.total_spot_cost_change_aud === "number" ? exp.total_spot_cost_change_aud : null,
      top_sectors: topSectors,
      supply_lost: null,
      outage_hours: null,
      outage_note:
        d.outage_note ??
        "Measures AEMO spot-price shock only (supply_lost and outage_hours remain null; a price spike is not a blackout and is not an actual customer bill).",
      source: "Chrysolite494 / AEMO Grid Exposure",
    };
    gridExposure.push(entry);

    const gridId = `grid:${region}`;
    // Consume Chrysolite494's native map.nodes & map.links (grid -> state ANZSIC industries) when provided
    if (d.map?.nodes?.length) {
      for (const n of d.map.nodes) {
        addNode({
          ...n,
          source: n.source || "Chrysolite494 / AEMO Grid Exposure",
        });
      }
      for (const l of d.map.links ?? []) {
        links.push({
          ...l,
          source: l.source || "Chrysolite494 / AEMO Grid Exposure",
        });
      }
    } else {
      addNode({
        id: gridId,
        type: "grid",
        name: `AEMO NEM ${region} (${stateCode})`,
        evidence_class: "live_telemetry",
        source: "Chrysolite494 / AEMO Grid Exposure",
        metadata: {
          window_start_utc: entry.window_start_utc,
          window_hours: entry.window_hours,
          window_average_aud_mwh: entry.window_average_aud_mwh,
          window_peak_aud_mwh: entry.window_peak_aud_mwh,
          change_vs_normal_pct: entry.change_vs_normal_pct,
          total_spot_cost_change_aud: entry.total_spot_cost_change_aud,
          supply_lost: null,
          outage_hours: null,
        },
      });
    }

    // Explicitly attribute the grid-to-company visual context link to Countersign (NOT Chrysolite494),
    // because Chrysolite494's AEMO Grid Exposure is state-and-industry level only.
    links.push({
      from: gridId,
      to: rootId,
      relation: `Countersign regional context: target operates in ${stateCode} (AEMO avg A$${entry.window_average_aud_mwh ?? "n/a"}/MWh vs normal A$${entry.normal_aud_mwh ?? "n/a"}/MWh; state-level spot-price context only, not company-specific exposure or blackout)`,
      order: 1,
      evidence_class: "scenario_projection",
      source: "Countersign regional context (wrapping Chrysolite494 / AEMO Grid Exposure state data)",
    });
  }

  if (gridExposure.length > 0) {
    sources.add("Chrysolite494 / AEMO Grid Exposure (telegraph-provider.vercel.app/api/aemo-exposure)");
    factors.push(
      `State-level AEMO NEM electricity spot context via Chrysolite494 / AEMO Grid Exposure (${mode === "replay" ? `historical 3h Replay window ending ${replayAemoWindow?.cutoffIso ?? asOf}` : "latest 3h window"}; price shock only — not a blackout and not company-specific): ${gridExposure.map((g) => `${g.region} avg A$${g.window_average_aud_mwh ?? "n/a"}/MWh (normal A$${g.normal_aud_mwh ?? "n/a"})`).join("; ")}.`,
    );
    partnerIntegrations.push({
      builder: "Chrysolite494",
      service: "Chrysolite494 / AEMO Grid Exposure",
      endpoint: `https://telegraph-provider.vercel.app/api/aemo-exposure?node_or_zone=${uniqueNemZones[0]}&interval_start=${encodeURIComponent(aemoIntervalStart)}&window_hours=3`,
      status: "live_ok",
      elapsed_ms: aemoOut.elapsed,
      items_contributed: gridExposure.length,
      note:
        mode === "replay"
          ? `Historical Replay 3h window ending ${replayAemoWindow?.cutoffIso ?? asOf} (interval_start = as_of - 3h; baseline uses prior days only — zero post-cutoff leakage; supply_lost: null).`
          : "Latest 3h settled AEMO NEM window + native grid->industry map nodes; state/industry level only (supply_lost: null; grid->company context link added by Countersign).",
    });
  } else if (mode === "replay" && uniqueNemZones.length > 0 && !replayAemoWindow?.eligible) {
    partnerIntegrations.push({
      builder: "Chrysolite494",
      service: "Chrysolite494 / AEMO Grid Exposure",
      endpoint: "https://telegraph-provider.vercel.app/api/aemo-exposure",
      status: "skipped",
      items_contributed: 0,
      note: replayAemoWindow?.reason ?? "AEMO historical window unavailable for this Replay cutoff.",
    });
  } else if (uniqueNemZones.length > 0) {
    partnerIntegrations.push({
      builder: "Chrysolite494",
      service: "Chrysolite494 / AEMO Grid Exposure",
      endpoint: "https://telegraph-provider.vercel.app/api/aemo-exposure",
      status: "unavailable",
      elapsed_ms: aemoOut.elapsed,
      items_contributed: 0,
      note:
        mode === "replay"
          ? `Historical AEMO Replay query (interval_start=${aemoIntervalStart}) did not return data within ${Math.round(aemoTimeoutMs / 1000)}s.`
          : "AEMO Grid Exposure endpoint did not return data for the latest window.",
    });
  }

  // Process Go Hard Sensei / Knock-on open incident.json timeline in Replay mode (strict as_of cutoff)
  let replayTimeline: SupplyChainPropagationResult["replay_timeline"] = null;
  if (knockOnOut) {
    if (knockOnOut.res.ok && knockOnOut.res.data?.events) {
      replayTimeline = filterKnockOnTimeline(knockOnOut.res.data, asOf);
      sources.add("Go Hard Sensei / Knock-on December 2026 Incident Timeline (34-153-169-35.sslip.io/incident.json)");
      factors.push(
        `Replay incident timeline via Go Hard Sensei / Knock-on (as_of ${asOf ?? "unbounded"}): ${replayTimeline.shown_events} public-statement event(s) visible (${replayTimeline.filtered_post_cutoff_events} post-cutoff event(s) hidden to guarantee zero look-ahead).`,
      );
      partnerIntegrations.push({
        builder: "Go Hard Sensei",
        service: "Knock-on Replay Timeline (incident.json)",
        endpoint: "https://34-153-169-35.sslip.io/incident.json",
        status: "live_ok",
        elapsed_ms: knockOnOut.elapsed,
        items_contributed: replayTimeline.shown_events,
        note: `Strict as_of cutoff applied: ${replayTimeline.shown_events} of ${replayTimeline.total_events_in_feed} sourced events shown (${replayTimeline.filtered_post_cutoff_events} post-cutoff hidden).`,
      });
    } else {
      partnerIntegrations.push({
        builder: "Go Hard Sensei",
        service: "Knock-on Replay Timeline (incident.json)",
        endpoint: "https://34-153-169-35.sslip.io/incident.json",
        status: "unavailable",
        elapsed_ms: knockOnOut.elapsed,
        items_contributed: 0,
        note: knockOnOut.res.error ?? "Knock-on incident.json did not respond within timeout.",
      });
    }
  }

  // Order 3: Cross-industry propagation nodes & links
  const order3Industries: SupplyChainPropagationResult["propagation_orders"]["order_3_industries_and_regions"] = [];
  if (profile) {
    for (const ind of profile.industryLinks) {
      sources.add(ind.reference_source);
      order3Industries.push({
        industry: ind.industry,
        regions: ind.regions,
        mechanism: ind.mechanism,
        evidence_class: "scenario_projection",
        reference_source: ind.reference_source,
      });
      const indId = `industry:${ind.industry.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      addNode({
        id: indId,
        type: "industry",
        name: ind.industry,
        evidence_class: "scenario_projection",
        source: ind.reference_source,
        metadata: { regions: ind.regions },
      });
      links.push({
        from: rootId,
        to: indId,
        relation: ind.mechanism,
        order: 3,
        evidence_class: "scenario_projection",
        source: ind.reference_source,
      });
    }
  } else if (matchedDirectPort?.exposed_industries?.length) {
    for (const indName of matchedDirectPort.exposed_industries) {
      order3Industries.push({
        industry: indName,
        regions: matchedDirectPort.state ? [matchedDirectPort.state] : [matchedDirectPort.country],
        mechanism: `Primary cargo/sector throughput linked to Port of ${matchedDirectPort.name} (${matchedDirectPort.locode}).`,
        evidence_class: "scenario_projection",
        reference_source: "BITRE Australian Sea Freight / Port Authority cargo profile",
      });
    }
  }

  // Build 24h / 7d / 30d horizon projections
  const buildFallbackHorizon = (dur: DisruptionDuration): HorizonProjection => {
    const baseProb = baseDelay?.delay_probability ?? 0.35;
    const risk: HorizonProjection["estimated_delay_risk"] =
      dur === "30d" ? "severe" : dur === "7d" ? (baseProb >= 0.45 ? "high" : "moderate") : baseProb >= 0.65 ? "high" : "moderate";
    return {
      duration: dur,
      evidence_class: "scenario_projection",
      estimated_delay_risk: risk,
      operational_impact:
        dur === "24h"
          ? `Short-term operational friction for ${canonicalLabel}; existing inventory and buffer schedules absorb initial variance unless cold-chain or just-in-time constraints apply.`
          : dur === "7d"
            ? `Sustained 7-day disruption at ${canonicalLabel} depletes standard downstream safety buffers, triggering order backlogs and carrier rerouting.`
            : `Extended 30-day disruption at ${canonicalLabel} creates cross-industry input shortages, working-capital strain for dependent suppliers, and potential contractual termination events.`,
      affected_industries: order3Industries.map((i) => i.industry),
      assumptions: ["Generic supply-chain buffer model applied because no curated sector profile matched.", "Exact private inventory levels are unknown."],
      invalidation_conditions: ["Rapid service restoration before buffer depletion.", "Pre-contracted alternate supplier or port diversion."],
    };
  };

  const horizons: Record<DisruptionDuration, HorizonProjection> = {
    "24h": profile
      ? {
          duration: "24h",
          evidence_class: "scenario_projection",
          estimated_delay_risk: profile.horizons["24h"].risk,
          operational_impact: profile.horizons["24h"].impact,
          affected_industries: profile.industryLinks.map((i) => i.industry),
          assumptions: profile.horizons["24h"].assumptions,
          invalidation_conditions: ["Confirmed full service restoration within 12–24 hours.", "Confirmed isolation to non-operational corporate IT only."],
        }
      : buildFallbackHorizon("24h"),
    "7d": profile
      ? {
          duration: "7d",
          evidence_class: "scenario_projection",
          estimated_delay_risk: profile.horizons["7d"].risk,
          operational_impact: profile.horizons["7d"].impact,
          affected_industries: profile.industryLinks.map((i) => i.industry),
          assumptions: profile.horizons["7d"].assumptions,
          invalidation_conditions: ["Failover to backup DC/stevedore restores >75% throughput within 72h."],
        }
      : buildFallbackHorizon("7d"),
    "30d": profile
      ? {
          duration: "30d",
          evidence_class: "scenario_projection",
          estimated_delay_risk: profile.horizons["30d"].risk,
          operational_impact: profile.horizons["30d"].impact,
          affected_industries: profile.industryLinks.map((i) => i.industry),
          assumptions: profile.horizons["30d"].assumptions,
          invalidation_conditions: ["Full operational recovery before day 14.", "Emergency government/industry logistics rerouting."],
        }
      : buildFallbackHorizon("30d"),
  };

  const activeHorizon = horizons[duration];
  let delayProbability = profile
    ? Math.min(0.95, Number((riskToProbability(activeHorizon.estimated_delay_risk) + maxPortRiskBoost).toFixed(2)))
    : baseDelay
      ? baseDelay.delay_probability
      : Math.min(0.95, Number((riskToProbability(activeHorizon.estimated_delay_risk) + maxPortRiskBoost).toFixed(2)));

  const hasCascadeContext =
    Boolean(profile) ||
    Boolean(query.as_of) ||
    Boolean(query.contract_terms) ||
    order2Orgs.length > 0 ||
    terminalOperations.length > 0;
  const isStandardShipmentQuery = !hasCascadeContext && Boolean(baseDelay);

  if (baseDelay?.factors?.length) {
    for (const f of baseDelay.factors) factors.push(f);
  }
  if (!isStandardShipmentQuery) {
    factors.push(`Scenario horizon (${duration}, ${mode.toUpperCase()}): ${activeHorizon.operational_impact}`);
  }

  const riskLevel: SupplyChainPropagationResult["risk_level"] = isStandardShipmentQuery && baseDelay
    ? baseDelay.risk_level
    : delayProbability >= 0.75
      ? "severe"
      : delayProbability >= 0.5
        ? "high"
        : delayProbability >= 0.28
          ? "moderate"
          : "low";

  const unknowns: string[] = [
    "Private warehouse safety-stock days and internal failover capacity are not public and are not guessed.",
    "Exact per-supplier revenue concentration and dollar loss figures require private financial disclosures or ASX market updates.",
    "Supplier/customer links from osuwon-footing do not specify which port an individual supplier uses; port telemetry is reported separately and is not attributed as a confirmed hit on specific suppliers without a primary port-routing source.",
  ];
  if (!query.contract_terms) {
    unknowns.push("Contractual SLA credit caps, force-majeure/cyber exclusions, and termination thresholds are unknown until contract_terms are provided (routed to Go Hard Sensei #6893/#7040).");
  }
  if (order2Orgs.length === 0 && !isStandardShipmentQuery) {
    unknowns.push(`No named bilateral supplier/customer disclosures were returned by Osuwon Footing for "${canonicalLabel}".`);
  }

  const modeLabel = mode === "detonate" ? `SIMULATED · ${duration} Detonate` : mode === "replay" ? `HISTORICAL REPLAY · as_of ${asOf ?? "unspecified"}` : `LIVE · ${duration} window`;
  const aceIntegration = partnerIntegrations.find((p) => p.builder === "ace");
  const footingClause = !aceIntegration
    ? "osuwon-footing (ace, #7039): not queried for port-only target"
    : aceIntegration.status === "live_ok"
      ? `osuwon-footing (ace, #7039): ${order2Orgs.length} confirmed public bilateral org link(s) (all marked effect="unknown"; Footing supplies sourced links only and does not assert delay probabilities or operational impacts)`
      : `osuwon-footing (ace, #7039): temporarily unavailable (${aceIntegration.note ?? "timeout"})`;

  const portBasisClause =
    mode === "replay"
      ? `${duration} sector profile only (live port weather excluded in Replay mode)`
      : assessedPorts.length > 0
        ? `${duration} sector profile + live Open-Meteo port weather`
        : `${duration} sector profile`;
  const maritimeSummaryClause =
    mode === "replay"
      ? "Countersign Maritime (#6596): excluded in Replay mode (0 live ports queried to prevent post-as_of leakage)"
      : `Countersign Maritime (#6596): ${assessedPorts.length} regional AU gateway port(s) checked live (unlinked to individual Footing suppliers)`;

  // For standard SHIPMENT_DELAY_RISK_GENERAL route queries, return the crisp, validated maritime delay summary
  // directly (matching #6596 countersign-maritime) rather than Cascade simulation boilerplate.
  const summary =
    isStandardShipmentQuery && baseDelay
      ? baseDelay.summary
      : `[${modeLabel}] Countersign scenario model (${canonicalLabel}): ${riskLevel.toUpperCase()} delay/cascade risk (${Math.round(delayProbability * 100)}% Countersign model estimate from ${portBasisClause}; Countersign scenario projection, NOT from osuwon-footing: ${activeHorizon.operational_impact}). ` +
        `Separate evidence inputs — ${footingClause}; ${maritimeSummaryClause}.`;

  return {
    target: canonicalLabel,
    mode,
    simulated: mode === "detonate",
    duration,
    as_of: asOf,
    risk_level: riskLevel,
    delay_probability: delayProbability,
    factors: isStandardShipmentQuery && baseDelay ? baseDelay.factors : factors,
    summary,
    answer: summary,
    confidence: profile || order2Orgs.length > 0 || assessedPorts.length > 0 ? 0.88 : 0.72,
    shared_infra_is_causal: false,
    attribution_separation: {
      delay_probability_and_scenario_source:
        mode === "replay"
          ? "Countersign deterministic sector model only (evidence_class: scenario_projection; live port weather intentionally excluded in Replay mode to prevent post-as_of leakage). Not derived from or endorsed by osuwon-footing."
          : "Countersign deterministic scenario model + live Open-Meteo port weather (evidence_class: scenario_projection / live_telemetry). Not derived from or endorsed by osuwon-footing.",
      bilateral_links_source: "osuwon-footing by ace (#7039, https://osuwon-footing.ace-won.workers.dev) — confirmed public supplier/customer links only, with verbatim source_url, document_date, quote, and effect preserved as 'unknown'.",
      port_telemetry_source:
        mode === "replay"
          ? "Countersign Maritime (#6596) — intentionally excluded in Replay mode (0 live ports queried) to prevent post-as_of data leakage."
          : "Countersign Maritime (#6596) + Open-Meteo Marine — regional gateway port conditions only; company/supplier port routing is marked unverified_not_in_source unless explicitly sourced.",
      grid_exposure_source: "Chrysolite494 / AEMO Grid Exposure (https://telegraph-provider.vercel.app/api/aemo-exposure) — state-and-industry AEMO 5-minute NEM spot-price shock vs 14-day baseline (supports historical Replay via interval_start = as_of - 3h, window_hours = 3; supply_lost & outage_hours stay null). Visual link to the target company's operating state is Countersign regional context, not a company-level claim from Chrysolite494.",
      ...(replayTimeline
        ? {
            replay_timeline_source:
              "Go Hard Sensei / Knock-on (https://34-153-169-35.sslip.io/incident.json) — public-statement December 2026 incident timeline with primary ASX/company notice URLs, filtered strictly to date <= as_of (zero look-ahead).",
          }
        : {}),
    },
    corporate_identity: corporateIdentity,
    ports_assessed: assessedPorts,
    grid_exposure: gridExposure,
    propagation_orders: {
      order_1_direct: profile?.order1Services ?? (matchedDirectPort ? [`Port terminal operations at ${matchedDirectPort.name} (${matchedDirectPort.locode})`] : [`Direct operational services of ${canonicalLabel}`]),
      order_2_dependent_organisations: order2Orgs,
      order_3_industries_and_regions: order3Industries,
    },
    terminal_operations: terminalOperations,
    horizons,
    historical_precedent: profile?.precedent
      ? {
          ...profile.precedent,
          note: "Confirmed historical precedent provided strictly for reference — not an assertion of an active incident.",
        }
      : null,
    replay_timeline: replayTimeline,
    contractual_exposure: contractualExposure,
    map: { nodes, links },
    partner_integrations: partnerIntegrations,
    unknowns,
    sources: [...sources, "Countersign Supply-Chain & Logistics Propagation Engine"],
    checked_at: checkedAt,
  };
}
