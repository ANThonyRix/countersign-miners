import { fetchJson } from "../lib/http.ts";
import { checkPortCongestion, type PortCongestionResult } from "./maritime.ts";
import { enrichB2bEntity, extractDomainHint, type B2bEnrichmentResult } from "./enrich.ts";
import { searchNews, type NewsSearchResult } from "./intel.ts";
import {
  normalizeScenario,
  type DisruptionDuration,
  type KnockOnIncidentFeed,
  type MapLink,
  type MapNode,
  type ScenarioVariant,
} from "./supply-chain.ts";

export interface SituationQuery {
  description: string;
  state?: string;
  domain?: string;
  duration?: DisruptionDuration;
  scenario?: ScenarioVariant;
  has_backup_provider?: boolean;
  buffer_days?: number;
}

export type TraitId =
  | "perishable_produce"
  | "road_freight_transport"
  | "parcel_delivery_user"
  | "online_storefront"
  | "in_person_retail"
  | "import_export_trade"
  | "energy_intensive_coldchain"
  | "financial_or_healthcare";

export interface ParsedSituation {
  raw: string;
  states: string[];
  corridor: { from: string; to: string; label: string } | null;
  explicit_domain: string | null;
  named_carriers: string[];
  named_hosts: string[];
  named_organisations: string[];
  traits: TraitId[];
  activity_summary: string;
  ports_to_check: string[];
  nem_zones: string[];
  non_nem_states: string[];
  enrich_target: { query: string; label: string; is_user_domain: boolean } | null;
  news_query: string;
  ace_org_query: string | null;
}

export interface SituationChainStep {
  order: 1 | 2 | 3 | 4;
  direction: "upstream" | "self" | "downstream" | "spillover";
  entity: string;
  category: string;
  evidence_class: "confirmed_live_data" | "live_news_signal" | "structural_dependency" | "scenario_projection";
  summary: string;
  source: string;
  source_url?: string;
}

export interface ProviderConsensusRow {
  miner_or_provider: string;
  builder: string;
  question_asked: string;
  status: "observed" | "no_active_incident" | "outside_scope" | "unavailable" | "scenario_model";
  agreement: "corroborated" | "single_source" | "uncertain" | "outside_scope";
  finding: string;
  caveat: string;
}

export interface SituationFollowUp {
  id: "state" | "domain" | "backup" | "buffer";
  question: string;
  why: string;
  options: Array<{ label: string; value: string }>;
}

export interface SituationAnalysisResult {
  query: string;
  parsed: {
    activity_summary: string;
    states: string[];
    corridor: { from: string; to: string; label: string } | null;
    traits: TraitId[];
    named_carriers: string[];
    named_hosts: string[];
    named_organisations: string[];
    domain_checked: string | null;
  };
  assumptions: {
    scenario: ScenarioVariant;
    duration: DisruptionDuration;
    has_backup_provider: boolean;
    buffer_days: number;
  };
  what_is_happening_now: Array<{
    area: string;
    status: "confirmed" | "observed" | "quiet" | "outside_scope";
    summary: string;
    source: string;
    source_url?: string;
  }>;
  chain_steps: SituationChainStep[];
  quantified_scenarios: {
    active_scenario: ScenarioVariant;
    confirmed_facts_unchanged: true;
    active_estimate: {
      risk_level: "low" | "moderate" | "high" | "severe";
      disruption_probability: number;
      estimated_delivery_delay_hours: { min: number; max: number } | null;
      estimated_cost_pressure_pct: { min: number; max: number };
      operational_summary: string;
    };
    envelope: Record<
      ScenarioVariant,
      {
        risk_level: "low" | "moderate" | "high" | "severe";
        disruption_probability: number;
        estimated_delivery_delay_hours: { min: number; max: number } | null;
        estimated_cost_pressure_pct: { min: number; max: number };
        key_assumption: string;
      }
    >;
    assumptions_applied: string[];
    invalidation_conditions: string[];
  };
  live_infrastructure: {
    target_checked: string;
    is_user_domain: boolean;
    detected_providers: Array<{ vendor: string; category: string; evidence: string }>;
    source: string;
  } | null;
  live_news: Array<{
    title: string;
    source: string;
    published_at: string;
    url: string;
  }>;
  ports_assessed: Array<{
    port: string;
    locode: string;
    state: string;
    congestion_level: string;
    wait_hours: number;
    wait_hours_basis: string;
    stevedores: string[];
  }>;
  grid_context: {
    nem_zones: Array<{
      region: string;
      state: string;
      window_average_aud_mwh: number | null;
      normal_aud_mwh: number | null;
      change_vs_normal_pct: number | null;
      supply_lost: null;
    }>;
    non_nem_states: Array<{ state: string; note: string }>;
    storm_hazard: {
      location: string;
      risk_level: string;
      risk_score: number;
      peak_gust_kmh: number | null;
      nearby_fires_count: number;
      damage_asserted: false;
    } | null;
  };
  provider_consensus: ProviderConsensusRow[];
  follow_up_questions: SituationFollowUp[];
  what_to_monitor_next: string[];
  unknowns: string[];
  map: {
    nodes: MapNode[];
    links: MapLink[];
  };
  checked_at: string;
}

const STATE_PATTERNS: Array<{ code: string; name: string; patterns: RegExp[] }> = [
  { code: "NSW", name: "New South Wales", patterns: [/\bnsw\b/i, /\bnew south wales\b/i, /\bsydney\b/i, /\bnewcastle\b/i, /\bwollongong\b/i, /\bport botany\b/i] },
  { code: "VIC", name: "Victoria", patterns: [/\bvic\b/i, /\bvictoria\b/i, /\bmelbourne\b/i, /\bgeelong\b/i, /\bballarat\b/i, /\bbendigo\b/i] },
  { code: "QLD", name: "Queensland", patterns: [/\bqld\b/i, /\bqueensland\b/i, /\bbrisbane\b/i, /\bgold coast\b/i, /\btownsville\b/i, /\bcairns\b/i, /\bgladstone\b/i, /\bsunshine coast\b/i] },
  { code: "WA", name: "Western Australia", patterns: [/\bwestern australia\b/i, /\bperth\b/i, /\bfremantle\b/i, /\bport hedland\b/i, /\bwa\b/i, /\bbunbury\b/i, /\balbany\b/i] },
  { code: "SA", name: "South Australia", patterns: [/\bsouth australia\b/i, /\badelaide\b/i, /\bbarossa\b/i, /\bwhyalla\b/i, /\bsa\b/i] },
  { code: "TAS", name: "Tasmania", patterns: [/\btasmania\b/i, /\bhobart\b/i, /\blaunceston\b/i, /\bdevonport\b/i, /\btas\b/i] },
  { code: "ACT", name: "Australian Capital Territory", patterns: [/\bcanberra\b/i, /\bact\b/i] },
  { code: "NT", name: "Northern Territory", patterns: [/\bnorthern territory\b/i, /\bdarwin\b/i, /\balice springs\b/i, /\bnt\b/i] },
];

const STATE_PORT: Record<string, string> = {
  NSW: "AUSYD",
  ACT: "AUSYD",
  VIC: "AUMEL",
  TAS: "AUMEL",
  QLD: "AUBNE",
  WA: "AUFRE",
  SA: "AUADL",
  NT: "AUDRW",
};

const STATE_NEM: Record<string, string> = {
  NSW: "NSW1",
  ACT: "NSW1",
  VIC: "VIC1",
  QLD: "QLD1",
  SA: "SA1",
  TAS: "TAS1",
};

const STATE_CITY: Record<string, string> = {
  NSW: "Sydney, NSW",
  ACT: "Canberra, ACT",
  VIC: "Melbourne, VIC",
  QLD: "Brisbane, QLD",
  WA: "Perth, WA",
  SA: "Adelaide, SA",
  TAS: "Hobart, TAS",
  NT: "Darwin, NT",
};

const CARRIER_RULES: Array<{ name: string; domain: string; pattern: RegExp }> = [
  { name: "FedEx", domain: "fedex.com", pattern: /\bfedex\b/i },
  { name: "DHL", domain: "dhl.com", pattern: /\bdhl\b/i },
  { name: "UPS", domain: "ups.com", pattern: /\bups\b/i },
  { name: "Australia Post", domain: "auspost.com.au", pattern: /\baustralia post\b|\bauspost\b/i },
  { name: "StarTrack", domain: "startrack.com.au", pattern: /\bstartrack\b/i },
  { name: "Toll Group", domain: "tollgroup.com", pattern: /\btoll\b/i },
  { name: "Team Global Express", domain: "teamglobalexp.com", pattern: /\bteam global express\b|\btge\b/i },
  { name: "Sendle", domain: "sendle.com", pattern: /\bsendle\b/i },
  { name: "Aramex", domain: "aramex.com.au", pattern: /\baramex\b/i },
  { name: "Linfox", domain: "linfox.com", pattern: /\blinfox\b/i },
];

const HOST_RULES: Array<{ name: string; domain: string; pattern: RegExp }> = [
  { name: "GoDaddy", domain: "godaddy.com", pattern: /\bgodaddy\b/i },
  { name: "Shopify", domain: "shopify.com", pattern: /\bshopify\b/i },
  { name: "WooCommerce", domain: "woocommerce.com", pattern: /\bwoocommerce\b|\bwordpress\b/i },
  { name: "Squarespace", domain: "squarespace.com", pattern: /\bsquarespace\b/i },
  { name: "Wix", domain: "wix.com", pattern: /\bwix\b/i },
  { name: "Cloudflare", domain: "cloudflare.com", pattern: /\bcloudflare\b/i },
  { name: "AWS", domain: "aws.amazon.com", pattern: /\baws\b|\bamazon web services\b/i },
  { name: "Microsoft 365 / Azure", domain: "microsoft.com", pattern: /\bmicrosoft\b|\bazure\b|\boffice 365\b|\bm365\b/i },
  { name: "Stripe", domain: "stripe.com", pattern: /\bstripe\b/i },
  { name: "Square", domain: "squareup.com", pattern: /\bsquare\b/i },
  { name: "Xero", domain: "xero.com", pattern: /\bxero\b/i },
  { name: "MYOB", domain: "myob.com", pattern: /\bmyob\b/i },
  { name: "Yotpo", domain: "yotpo.com", pattern: /\byotpo\b/i },
  { name: "Akamai", domain: "akamai.com", pattern: /\bakamai\b/i },
];

const ORG_RULES: Array<{ name: string; aceQuery: string; pattern: RegExp }> = [
  { name: "Woolworths Group", aceQuery: "Woolworths Group", pattern: /\bwoolworths\b|\bwoolies\b|\bprimary connect\b/i },
  { name: "Coles Group", aceQuery: "Coles", pattern: /\bcoles\b/i },
  { name: "Australia Post", aceQuery: "Australia Post", pattern: /\baustralia post\b|\bauspost\b|\bstartrack\b/i },
  { name: "DP World Australia", aceQuery: "DP World Australia", pattern: /\bdp world\b/i },
  { name: "Bunnings Group", aceQuery: "Bunnings", pattern: /\bbunnings\b|\bwesfarmers\b/i },
  { name: "National Australia Bank", aceQuery: "National Australia Bank", pattern: /\bnab\b|\bnational australia bank\b/i },
  { name: "Telstra", aceQuery: "Telstra", pattern: /\btelstra\b/i },
  { name: "Optus", aceQuery: "Optus", pattern: /\boptus\b/i },
];

const TRAIT_RULES: Array<{ id: TraitId; pattern: RegExp }> = [
  {
    id: "perishable_produce",
    pattern: /\b(strawberr|apple|berr|fruit|veg|produce|farm|grower|orchard|dairy|milk|meat|poultry|seafood|fish|flower|florist|baker|bakery|bread|fresh|chilled|frozen|grocer|supermarket|cafe|coffee|restaurant|butcher|cheese|wine|food)\w*/i,
  },
  {
    id: "road_freight_transport",
    pattern: /\b(truck|driver|haulage|linehaul|freight|highway|corridor|interstate|fleet|trailer|semi|refrigerated transport|cold[\s-]?chain|depot|warehouse|distribution)\w*/i,
  },
  {
    id: "parcel_delivery_user",
    pattern: /\b(deliver|delivery|parcel|courier|shipping|ship|post|mail|fedex|dhl|ups|auspost|australia post|startrack|sendle|aramex|fulfilment|fulfillment)\w*/i,
  },
  {
    id: "online_storefront",
    pattern: /\b(online store|webshop|ecommerce|e-commerce|website|hosted on|domain|godaddy|shopify|woocommerce|wordpress|squarespace|wix|checkout|digital store|sell online)\b/i,
  },
  {
    id: "in_person_retail",
    pattern: /\b(stand|roadside|stall|market|shop|store|cafe|restaurant|pharmacy|clinic|salon|bakery|florist|retail|pos|eftpos|cash|card terminal)\b/i,
  },
  {
    id: "import_export_trade",
    pattern: /\b(import|export|container|port|wharf|stevedor|customs|overseas|supplier|wholesale|solar|inverter|machinery|parts|timber|hardware|construction|manufacturing)\w*/i,
  },
  {
    id: "energy_intensive_coldchain",
    pattern: /\b(cold[\s-]?storage|refrigerat|freezer|chiller|bakery|oven|kiln|factory|manufacturing|data centre|data center|greenhouse|hydroponic|dairy|abattoir)\w*/i,
  },
  {
    id: "financial_or_healthcare",
    pattern: /\b(clinic|hospital|pharmacy|medical|dental|pathology|dialysis|aged care|accountant|broker|adviser|advisor|payroll|banking|payments|eftpos|hicaps)\w*/i,
  },
];

function extractExplicitDomain(text: string, override?: string): string | null {
  if (override?.trim()) {
    const clean = extractDomainHint(override.trim());
    if (clean) return clean;
  }
  const tokens = text.split(/[\s,;:()'"<>]+/);
  for (const tok of tokens) {
    if (!tok.includes(".")) continue;
    if (/^\d+\.\d+$/.test(tok)) continue;
    const hint = extractDomainHint(tok.replace(/[.,!?]+$/, ""));
    if (hint && hint.includes(".") && /[a-z]{2,}$/i.test(hint)) return hint;
  }
  return null;
}

/**
 * Dynamically extracts locations, corridors, providers, and structural economic traits
 * from ANY plain-language user description — zero predefined scenario templates.
 */
export function parseSituation(description: string, overrides?: { state?: string; domain?: string }): ParsedSituation {
  const raw = description.trim();
  const states: string[] = [];
  if (overrides?.state?.trim()) {
    const ov = overrides.state.trim().toUpperCase();
    if (STATE_PORT[ov]) states.push(ov);
  }
  for (const st of STATE_PATTERNS) {
    if (st.patterns.some((p) => p.test(raw)) && !states.includes(st.code)) {
      states.push(st.code);
    }
  }

  let corridor: ParsedSituation["corridor"] = null;
  if (states.length >= 2 && /\b(between|from|to|corridor|interstate|route|drive|operating|deliver|haul)\b/i.test(raw)) {
    corridor = {
      from: states[0]!,
      to: states[1]!,
      label: `${states[0]} <-> ${states[1]} interstate corridor`,
    };
  }

  const explicitDomain = extractExplicitDomain(raw, overrides?.domain);
  const namedCarriers = CARRIER_RULES.filter((c) => c.pattern.test(raw)).map((c) => c.name);
  const namedHosts = HOST_RULES.filter((h) => h.pattern.test(raw)).map((h) => h.name);
  const namedOrgs = ORG_RULES.filter((o) => o.pattern.test(raw)).map((o) => o.name);

  const traits: TraitId[] = [];
  for (const rule of TRAIT_RULES) {
    if (rule.pattern.test(raw)) traits.push(rule.id);
  }
  if (namedCarriers.length > 0 && !traits.includes("parcel_delivery_user")) {
    traits.push("parcel_delivery_user");
  }
  if (namedHosts.length > 0 && !traits.includes("online_storefront")) {
    traits.push("online_storefront");
  }
  if (traits.includes("perishable_produce") && !traits.includes("energy_intensive_coldchain")) {
    traits.push("energy_intensive_coldchain");
  }
  if (traits.length === 0) {
    traits.push("in_person_retail");
  }

  // Ports serving detected states (default to Sydney & Melbourne national freight gateways if state unspecified)
  const ports: string[] = [];
  const stateListForPorts = states.length > 0 ? states : ["NSW", "VIC"];
  for (const s of stateListForPorts) {
    const loc = STATE_PORT[s];
    if (loc && !ports.includes(loc)) ports.push(loc);
  }

  const nemZones: string[] = [];
  const nonNemStates: string[] = [];
  for (const s of states) {
    const z = STATE_NEM[s];
    if (z) {
      if (!nemZones.includes(z)) nemZones.push(z);
    } else if (!nonNemStates.includes(s)) {
      nonNemStates.push(s);
    }
  }
  if (states.length === 0) {
    nemZones.push("NSW1", "VIC1");
  }

  // Pick the most informative live DNS/HTTP enrichment target (#6763)
  let enrichTarget: ParsedSituation["enrich_target"] = null;
  if (explicitDomain) {
    enrichTarget = { query: explicitDomain, label: explicitDomain, is_user_domain: true };
  } else if (namedHosts.length > 0) {
    const rule = HOST_RULES.find((h) => h.name === namedHosts[0]);
    if (rule) enrichTarget = { query: rule.domain, label: `${rule.name} (${rule.domain})`, is_user_domain: false };
  } else if (namedCarriers.length > 0) {
    const rule = CARRIER_RULES.find((c) => c.name === namedCarriers[0]);
    if (rule) enrichTarget = { query: rule.domain, label: `${rule.name} (${rule.domain})`, is_user_domain: false };
  }

  // Construct focused live news query (#6762) so incidents outside the 7 saved maps are checked live
  const newsFocusTerms: string[] = [];
  if (namedHosts.length > 0) newsFocusTerms.push(namedHosts[0]!, "outage OR cyber");
  else if (namedCarriers.length > 0) newsFocusTerms.push(namedCarriers[0]!, "Australia delivery delay OR outage");
  else if (namedOrgs.length > 0) newsFocusTerms.push(namedOrgs[0]!, "Australia disruption OR cyber");
  else if (corridor) newsFocusTerms.push("Australia freight transport highway disruption");
  else if (traits.includes("perishable_produce")) newsFocusTerms.push("Australia supply chain supermarket fresh produce");
  else newsFocusTerms.push("Australia cyber outage disruption");
  const newsQuery = newsFocusTerms.join(" ");

  // Pick an Australian organisation to query on ace #7039 osuwon-footing for real bilateral links
  let aceOrgQuery: string | null = null;
  if (namedOrgs.length > 0) {
    aceOrgQuery = ORG_RULES.find((o) => o.name === namedOrgs[0])?.aceQuery ?? null;
  } else if (traits.includes("parcel_delivery_user") || traits.includes("road_freight_transport")) {
    aceOrgQuery = "Australia Post";
  } else if (traits.includes("perishable_produce")) {
    aceOrgQuery = "Woolworths Group";
  } else if (traits.includes("import_export_trade")) {
    aceOrgQuery = "DP World Australia";
  }

  const labelBits: string[] = [];
  if (traits.includes("perishable_produce")) labelBits.push("perishable food / produce");
  if (traits.includes("road_freight_transport")) labelBits.push("interstate / road freight");
  if (traits.includes("parcel_delivery_user")) labelBits.push("parcel delivery");
  if (traits.includes("online_storefront")) labelBits.push("online storefront");
  if (traits.includes("in_person_retail") && !traits.includes("online_storefront")) labelBits.push("local retail");
  if (traits.includes("import_export_trade")) labelBits.push("import / port trade");
  if (traits.includes("financial_or_healthcare")) labelBits.push("essential service / payments");
  const where = corridor ? corridor.label : states.length > 0 ? states.join(", ") : "Australia (state not specified)";
  const activitySummary = `${labelBits.slice(0, 3).join(" + ") || "business activity"} in ${where}`;

  return {
    raw,
    states,
    corridor,
    explicit_domain: explicitDomain,
    named_carriers: namedCarriers,
    named_hosts: namedHosts,
    named_organisations: namedOrgs,
    traits,
    activity_summary: activitySummary,
    ports_to_check: ports.slice(0, 3),
    nem_zones: nemZones.slice(0, 2),
    non_nem_states: nonNemStates,
    enrich_target: enrichTarget,
    news_query: newsQuery,
    ace_org_query: aceOrgQuery,
  };
}

function normalizeDuration(raw?: string): DisruptionDuration {
  const s = (raw ?? "7d").toLowerCase().trim();
  if (/^24\s*h|1\s*d/.test(s)) return "24h";
  if (/^30\s*d|month/.test(s)) return "30d";
  return "7d";
}

export function computeSituationQuantification(params: {
  traits: TraitId[];
  duration: DisruptionDuration;
  hasBackup: boolean;
  bufferDays: number;
  maxPortWaitHours: number;
  hasElevatedGrid: boolean;
  hasShelfDisruption: boolean;
  hasActiveNewsSignal: boolean;
}): SituationAnalysisResult["quantified_scenarios"]["envelope"] {
  const { traits, duration, hasBackup, bufferDays, maxPortWaitHours, hasElevatedGrid, hasShelfDisruption, hasActiveNewsSignal } = params;
  const durFactor = duration === "24h" ? 0.65 : duration === "30d" ? 1.35 : 1.0;
  const backupDiscount = hasBackup ? 0.72 : 1.0;
  const bufferMitigation = Math.max(0.55, 1 - Math.min(bufferDays, 14) * 0.032);

  let baseProb = 0.34;
  if (traits.includes("perishable_produce") || traits.includes("energy_intensive_coldchain")) baseProb += 0.14;
  if (traits.includes("parcel_delivery_user") || traits.includes("road_freight_transport")) baseProb += 0.12;
  if (traits.includes("online_storefront")) baseProb += 0.10;
  if (maxPortWaitHours >= 12) baseProb += 0.10;
  if (hasElevatedGrid) baseProb += 0.06;
  if (hasShelfDisruption) baseProb += 0.10;
  if (hasActiveNewsSignal) baseProb += 0.08;

  const isPhysicalDelivery =
    traits.includes("parcel_delivery_user") ||
    traits.includes("road_freight_transport") ||
    traits.includes("perishable_produce") ||
    traits.includes("import_export_trade");

  const baseDelayMin = Math.max(4, Math.round((maxPortWaitHours || 6) * 0.8 * durFactor * backupDiscount));
  const baseDelayMax = Math.max(baseDelayMin + 6, Math.round(((maxPortWaitHours || 6) + 18) * durFactor * backupDiscount));

  const baseCostMin = Math.max(2, Math.round(5 * durFactor * backupDiscount * bufferMitigation));
  const baseCostMax = Math.max(baseCostMin + 4, Math.round(16 * durFactor * backupDiscount * bufferMitigation));

  const buildVariant = (variant: ScenarioVariant) => {
    const mult = variant === "best" ? 0.65 : variant === "worst" ? 1.45 : 1.0;
    const prob = Math.max(0.08, Math.min(0.95, Number((baseProb * durFactor * backupDiscount * bufferMitigation * mult).toFixed(2))));
    const riskLevel: "low" | "moderate" | "high" | "severe" =
      prob >= 0.75 ? "severe" : prob >= 0.5 ? "high" : prob >= 0.28 ? "moderate" : "low";
    const delay = isPhysicalDelivery
      ? {
          min: Math.max(2, Math.round(baseDelayMin * mult)),
          max: Math.max(6, Math.round(baseDelayMax * mult)),
        }
      : null;
    const cost = {
      min: Math.max(1, Math.round(baseCostMin * mult)),
      max: Math.max(3, Math.round(baseCostMax * mult)),
    };
    const keyAssumption =
      variant === "best"
        ? hasBackup
          ? `Backup provider/route activates within 24h and ${bufferDays}d buffer absorbs initial friction.`
          : `Disruption stays contained (<48h) and ${bufferDays}d stock/cash buffer absorbs spillover.`
        : variant === "worst"
          ? `Prolonged ${duration} outage compounds with peak carrier/port congestion and input cost surcharges.`
          : `Standard ${duration} spillover across upstream/peer providers with ${hasBackup ? "partial backup routing" : "no pre-contracted backup"} and ${bufferDays}d buffer.`;
    return {
      risk_level: riskLevel,
      disruption_probability: prob,
      estimated_delivery_delay_hours: delay,
      estimated_cost_pressure_pct: cost,
      key_assumption: keyAssumption,
    };
  };

  return {
    best: buildVariant("best"),
    baseline: buildVariant("baseline"),
    worst: buildVariant("worst"),
  };
}

interface AemoSmallResponse {
  region?: string;
  price_aud_per_mwh?: {
    window_average?: number;
    normal_same_times_of_day?: number;
    change_vs_normal_pct?: number;
  };
  exposure?: { state?: string };
}

interface StormSmallResponse {
  location?: string;
  risk_level?: string;
  risk_score?: number;
  peak_gust_kmh?: number;
  nearby_fires?: { count?: number };
}

interface AceSmallResponse {
  result?: {
    relies_on_it?: Array<{ organisation?: string; supplies?: string; effect?: string; path?: Array<{ source_url?: string }> }>;
    sells_to_it?: Array<{ organisation?: string; supplies?: string; effect?: string; path?: Array<{ source_url?: string }> }>;
    operates_at?: Array<{ operator?: string; port?: string; as_of?: string; source_url?: string }>;
  };
}

export async function analyzePlainLanguageSituation(query: SituationQuery): Promise<SituationAnalysisResult> {
  const checkedAt = new Date().toISOString();
  const parsed = parseSituation(query.description, { state: query.state, domain: query.domain });
  const duration = normalizeDuration(query.duration);
  const scenario = normalizeScenario(query.scenario);
  const hasBackup = Boolean(query.has_backup_provider);
  const bufferDays = Number.isFinite(Number(query.buffer_days)) ? Math.max(0, Math.min(14, Math.round(Number(query.buffer_days)))) : 3;

  // 1. Live parallel multi-miner fan-out
  const maritimePromise = Promise.all(
    parsed.ports_to_check.map((loc) => checkPortCongestion(loc).catch(() => null)),
  ).then((arr) => arr.filter((x): x is PortCongestionResult => Boolean(x)));

  const enrichPromise = parsed.enrich_target
    ? enrichB2bEntity(parsed.enrich_target.query).catch(() => null)
    : Promise.resolve<B2bEnrichmentResult | null>(null);

  const newsPromise = searchNews(parsed.news_query).catch(() => null);

  const aemoPromise = Promise.all(
    parsed.nem_zones.map(async (zone) => {
      const url = `https://telegraph-provider.vercel.app/api/aemo-exposure?node_or_zone=${encodeURIComponent(zone)}&interval_start=latest&window_hours=3`;
      const res = await fetchJson<AemoSmallResponse>(url, { timeoutMs: 8_000, cacheTtlMs: 5 * 60_000 });
      return res.ok && res.data?.price_aud_per_mwh ? { zone, data: res.data } : null;
    }),
  ).then((arr) => arr.filter((x): x is { zone: string; data: AemoSmallResponse } => Boolean(x)));

  const stormCity = parsed.states.length > 0 ? STATE_CITY[parsed.states[0]!] : "Sydney, NSW";
  const stormPromise = stormCity
    ? fetchJson<StormSmallResponse>(
        `https://telegraph-provider.vercel.app/api/storm-grid?location=${encodeURIComponent(stormCity)}&window_hours=48`,
        { timeoutMs: 8_000, cacheTtlMs: 5 * 60_000 },
      ).catch(() => null)
    : Promise.resolve(null);

  const acePromise = parsed.ace_org_query
    ? fetchJson<AceSmallResponse>(
        `https://osuwon-footing.ace-won.workers.dev/footing?organisation=${encodeURIComponent(parsed.ace_org_query)}&depth=1`,
        { timeoutMs: 9_000, cacheTtlMs: 10 * 60_000 },
      ).catch(() => null)
    : Promise.resolve(null);

  const knockOnPromise = fetchJson<KnockOnIncidentFeed>("https://34-153-169-35.sslip.io/incident.json", {
    timeoutMs: 7_000,
    cacheTtlMs: 10 * 60_000,
  }).catch(() => null);

  const [ports, enrichRes, newsRes, aemoItems, stormRes, aceRes, knockOnRes] = await Promise.all([
    maritimePromise,
    enrichPromise,
    newsPromise,
    aemoPromise,
    stormPromise,
    acePromise,
    knockOnPromise,
  ]);

  const whatNow: SituationAnalysisResult["what_is_happening_now"] = [];
  const chainSteps: SituationChainStep[] = [];
  const consensus: ProviderConsensusRow[] = [];
  const nodes: MapNode[] = [];
  const links: MapLink[] = [];
  const seenNode = new Set<string>();
  const addNode = (n: MapNode) => {
    if (seenNode.has(n.id)) return;
    seenNode.add(n.id);
    nodes.push(n);
  };

  const selfId = "you:activity";
  addNode({
    id: selfId,
    type: "organisation",
    name: `Your activity (${parsed.activity_summary})`,
    evidence_class: "confirmed_public_link",
    source: "Your description",
  });

  // Process #6596 Maritime Ports
  const portsOut = ports.map((p) => ({
    port: p.port,
    locode: p.locode,
    state: p.state ?? p.country,
    congestion_level: p.congestion_level,
    wait_hours: p.wait_hours,
    wait_hours_basis: p.wait_hours_basis ?? "marine_weather_estimate",
    stevedores: p.stevedores ?? [],
  }));
  const maxPortWait = portsOut.reduce((m, p) => Math.max(m, p.wait_hours), 0);
  if (portsOut.length > 0) {
    const elevated = portsOut.filter((p) => p.congestion_level === "high" || p.congestion_level === "severe");
    whatNow.push({
      area: "Regional Freight & Gateway Ports",
      status: elevated.length > 0 ? "observed" : "quiet",
      summary:
        elevated.length > 0
          ? `Elevated sea-state/wind conditions at ${elevated.map((p) => `${p.port} (${p.locode}: ${p.congestion_level.toUpperCase()}, est. ${p.wait_hours}h wait)`).join("; ")}.`
          : `Checked ${portsOut.length} regional gateway port(s): ${portsOut.map((p) => `${p.port} (${p.congestion_level}, est. ${p.wait_hours}h)`).join(", ")}.`,
      source: "Countersign Maritime (#6596)",
    });
    for (const p of portsOut) {
      const pid = `port:${p.locode}`;
      addNode({
        id: pid,
        type: "port",
        name: `Port of ${p.port} (${p.locode})`,
        evidence_class: "live_telemetry",
        source: "Countersign Maritime (#6596)",
        metadata: { congestion_level: p.congestion_level, wait_hours: p.wait_hours, state: p.state },
      });
      links.push({
        from: pid,
        to: selfId,
        relation: `regional freight gateway (${p.congestion_level}, est. ${p.wait_hours}h wait)`,
        order: 1,
        evidence_class: "live_telemetry",
        source: "Countersign Maritime (#6596)",
      });
    }
    consensus.push({
      miner_or_provider: "#6596 countersign-maritime",
      builder: "Countersign",
      question_asked: `Live congestion and estimated wait time at ${portsOut.map((p) => p.locode).join(", ")}`,
      status: "observed",
      agreement: "single_source",
      finding: portsOut.map((p) => `${p.locode}: ${p.congestion_level} (${p.wait_hours}h est.)`).join("; "),
      caveat: "Non-Baltic wait_hours are coastal marine-weather estimates (vessels_waiting is null, not private AIS).",
    });
  }

  // Process #6763 Live Infrastructure Fingerprint
  let liveInfra: SituationAnalysisResult["live_infrastructure"] = null;
  if (parsed.enrich_target && enrichRes) {
    const activeProviders = (enrichRes.shared_infrastructure ?? []).filter(
      (i) => !/^DNS record:\s*TXT\s+(?:google-site-verification=|ms=)/i.test(i.evidence),
    );
    liveInfra = {
      target_checked: parsed.enrich_target.label,
      is_user_domain: parsed.enrich_target.is_user_domain,
      detected_providers: activeProviders,
      source: "Countersign Enrich (#6763)",
    };
    whatNow.push({
      area: "Live DNS / Hosting / SaaS Stack",
      status: activeProviders.length > 0 ? "observed" : "quiet",
      summary:
        activeProviders.length > 0
          ? `Live DNS/HTTP check on ${parsed.enrich_target.label} observed: ${activeProviders.map((p) => `${p.vendor} (${p.category})`).join(", ")}. Shared infrastructure is exposure to monitor, not proof of an attack.`
          : `Live DNS/HTTP check on ${parsed.enrich_target.label} returned no third-party CDN/SaaS fingerprint headers.`,
      source: "Countersign Enrich (#6763)",
    });
    for (const dep of activeProviders.slice(0, 4)) {
      const gid = `grid:infra-${dep.vendor.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      addNode({
        id: gid,
        type: "grid",
        name: dep.vendor,
        evidence_class: "live_telemetry",
        source: "Countersign Enrich (#6763)",
        metadata: { category: dep.category, evidence: dep.evidence },
      });
      links.push({
        from: gid,
        to: selfId,
        relation: `observed ${dep.category} dependency (${dep.evidence.slice(0, 60)})`,
        order: 1,
        evidence_class: "live_telemetry",
        source: "Countersign Enrich (#6763)",
      });
      chainSteps.push({
        order: 1,
        direction: "upstream",
        entity: dep.vendor,
        category: dep.category,
        evidence_class: "confirmed_live_data",
        summary: `Directly observed on ${parsed.enrich_target.label}: ${dep.evidence}. If ${dep.vendor} experiences an outage, storefront/email/API routing degrades immediately.`,
        source: "Countersign Enrich (#6763)",
      });
    }
    consensus.push({
      miner_or_provider: "#6763 countersign-enrich",
      builder: "Countersign",
      question_asked: `Which CDN, DNS, cloud or SaaS providers are active on ${parsed.enrich_target.label}?`,
      status: "observed",
      agreement: "single_source",
      finding: activeProviders.length > 0 ? activeProviders.map((p) => p.vendor).join(", ") : "No active third-party fingerprint detected",
      caveat: "Verification-only TXT tokens excluded; shared infrastructure alone does not prove a shared cyberattack.",
    });
  }

  // Process #6762 Live News (catches unseen incidents outside saved maps)
  const liveArticles = (newsRes?.articles ?? []).slice(0, 5).map((a) => ({
    title: a.title,
    source: a.source,
    published_at: a.published_at,
    url: a.url,
  }));
  const disruptionHeadlineRe = /\b(outage|cyber|breach|ransomware|strike|delay|disruption|shortage|flood|fire|closure|backlog|halt)\b/i;
  const activeIncidentHeadlines = liveArticles.filter((a) => disruptionHeadlineRe.test(a.title));
  whatNow.push({
    area: "Live Incident & Disruption News",
    status: activeIncidentHeadlines.length > 0 ? "observed" : "quiet",
    summary:
      activeIncidentHeadlines.length > 0
        ? `Found ${activeIncidentHeadlines.length} recent disruption-related headline(s) for "${parsed.news_query}" (latest: "${activeIncidentHeadlines[0]!.title}").`
        : liveArticles.length > 0
          ? `Read ${liveArticles.length} recent headline(s) for "${parsed.news_query}" — no confirmed outage headline matched.`
          : `No live outage headlines returned for "${parsed.news_query}" right now.`,
    source: "Countersign Intel (#6762)",
    source_url: activeIncidentHeadlines[0]?.url ?? liveArticles[0]?.url,
  });
  consensus.push({
    miner_or_provider: "#6762 countersign-intel",
    builder: "Countersign",
    question_asked: `Are there live disruption or outage reports matching "${parsed.news_query}"?`,
    status: activeIncidentHeadlines.length > 0 ? "observed" : "no_active_incident",
    agreement: activeIncidentHeadlines.length > 0 ? "single_source" : "uncertain",
    finding:
      activeIncidentHeadlines.length > 0
        ? `${activeIncidentHeadlines.length} relevant headline(s); verify against official company/ASX notices before treating as confirmed.`
        : "No active outage headline matched in public RSS feeds (absence of news is not proof of zero disruption).",
    caveat: "Media headlines are leads only, never confirmed incident disclosures on their own.",
  });

  // Process AEMO NEM Grid (Chrysolite494) — strictly honest about WA & NT outside NEM
  const nemZonesOut = aemoItems.map((x) => ({
    region: x.data.region ?? x.zone,
    state: x.data.exposure?.state ?? x.zone.replace(/\d+$/, ""),
    window_average_aud_mwh: typeof x.data.price_aud_per_mwh?.window_average === "number" ? x.data.price_aud_per_mwh.window_average : null,
    normal_aud_mwh: typeof x.data.price_aud_per_mwh?.normal_same_times_of_day === "number" ? x.data.price_aud_per_mwh.normal_same_times_of_day : null,
    change_vs_normal_pct: typeof x.data.price_aud_per_mwh?.change_vs_normal_pct === "number" ? x.data.price_aud_per_mwh.change_vs_normal_pct : null,
    supply_lost: null as null,
  }));
  const nonNemOut = parsed.non_nem_states.map((st) => ({
    state: st,
    note: `${st === "WA" ? "Western Australia (WEM/SWIS)" : "Northern Territory"} operates outside the eastern National Electricity Market (NEM), so AEMO NEM spot prices do not cover it.`,
  }));
  const hasElevatedGrid = nemZonesOut.some((z) => (z.change_vs_normal_pct ?? 0) >= 30);

  if (nemZonesOut.length > 0) {
    whatNow.push({
      area: "Electricity Grid Price Context (NEM)",
      status: hasElevatedGrid ? "observed" : "quiet",
      summary: `${nemZonesOut.map((z) => `${z.region} avg A$${z.window_average_aud_mwh?.toFixed(1) ?? "n/a"}/MWh vs normal A$${z.normal_aud_mwh?.toFixed(1) ?? "n/a"}`).join("; ")} (supply_lost: null — price context only, not a blackout).`,
      source: "Chrysolite494 (#6895 / AEMO Grid Exposure)",
    });
    consensus.push({
      miner_or_provider: "#6895 / AEMO Grid Exposure",
      builder: "Chrysolite494",
      question_asked: `Latest 3h AEMO NEM spot-price context in ${nemZonesOut.map((z) => z.region).join(", ")}`,
      status: "observed",
      agreement: "corroborated",
      finding: nemZonesOut.map((z) => `${z.region}: A$${z.window_average_aud_mwh?.toFixed(1) ?? "n/a"}/MWh`).join("; "),
      caveat: "supply_lost stays null; wholesale price spikes are not blackouts and do not show a specific retail bill.",
    });
  }
  if (nonNemOut.length > 0) {
    whatNow.push({
      area: "Electricity Grid Coverage Boundary",
      status: "outside_scope",
      summary: nonNemOut.map((n) => n.note).join(" "),
      source: "AEMO NEM coverage boundary",
    });
    consensus.push({
      miner_or_provider: "#6895 / AEMO Grid Exposure",
      builder: "Chrysolite494",
      question_asked: `Electricity grid coverage for ${nonNemOut.map((n) => n.state).join(", ")}`,
      status: "outside_scope",
      agreement: "outside_scope",
      finding: `${nonNemOut.map((n) => n.state).join(", ")} is outside the NEM (not covered by AEMO NEM feeds).`,
      caveat: "Shown explicitly as outside scope rather than substituted with east-coast prices.",
    });
  }

  // Process #7066 Storm & Fire Grid Risk (Chrysolite494)
  let stormOut: SituationAnalysisResult["grid_context"]["storm_hazard"] = null;
  if (stormRes?.ok && stormRes.data && typeof stormRes.data.risk_score === "number") {
    const s = stormRes.data;
    const stormScore = stormRes.data.risk_score;
    const hz: NonNullable<SituationAnalysisResult["grid_context"]["storm_hazard"]> = {
      location: s.location ?? stormCity ?? "Australia",
      risk_level: s.risk_level ?? "LOW",
      risk_score: stormScore,
      peak_gust_kmh: typeof s.peak_gust_kmh === "number" ? s.peak_gust_kmh : null,
      nearby_fires_count: Number(s.nearby_fires?.count ?? 0),
      damage_asserted: false,
    };
    stormOut = hz;
    consensus.push({
      miner_or_provider: "#7066 chrysolite-storm-fire-grid",
      builder: "Chrysolite494",
      question_asked: `48h severe weather & bushfire power-grid risk near ${hz.location}`,
      status: "observed",
      agreement: "single_source",
      finding: `${hz.risk_level} (${hz.risk_score}), peak gust ${hz.peak_gust_kmh ?? "n/a"} km/h, ${hz.nearby_fires_count} nearby NSW RFS fire(s).`,
      caveat: "Forecast-only (never used in Replay); damage_asserted is false (distance to a power line is not damage).",
    });
  }

  // Process Knock-on active state shelf impacts (Go Hard Sensei)
  let hasShelfDisruption = false;
  if (knockOnRes?.ok && knockOnRes.data?.shelves?.length && parsed.states.length > 0) {
    const latest = knockOnRes.data.shelves[knockOnRes.data.shelves.length - 1]!;
    const hitStates = parsed.states.filter((st) => (latest.states?.[st] ?? 0) > 0);
    if (hitStates.length > 0) {
      hasShelfDisruption = true;
      whatNow.push({
        area: "Active Australian Retail Shelf Signals",
        status: "confirmed",
        summary: `Public December 2026 notices recorded retail shelf gaps in ${hitStates.map((st) => `${st} (${latest.states[st] === 2 ? "major gaps" : "some gaps"})`).join(", ")}.`,
        source: "Go Hard Sensei / Knock-on (incident.json)",
        source_url: knockOnRes.data.sources?.[latest.source]?.url,
      });
    }
  }

  // Process ace #7039 Osuwon Footing verified bilateral links
  if (aceRes?.ok && aceRes.data?.result && parsed.ace_org_query) {
    const rels = [
      ...(aceRes.data.result.relies_on_it ?? []).slice(0, 3),
      ...(aceRes.data.result.sells_to_it ?? []).slice(0, 3),
    ];
    if (rels.length > 0) {
      const orgId = `org:${parsed.ace_org_query.toLowerCase()}`;
      addNode({
        id: orgId,
        type: "supplier",
        name: parsed.ace_org_query,
        evidence_class: "confirmed_public_link",
        source: "osuwon-footing by ace (#7039)",
      });
      links.push({
        from: orgId,
        to: selfId,
        relation: `sector/network counterparty link (effect: unknown)`,
        order: 2,
        evidence_class: "scenario_projection",
        source: "Countersign reverse discovery + osuwon-footing (#7039)",
      });
      chainSteps.push({
        order: 2,
        direction: "upstream",
        entity: `${parsed.ace_org_query} network (${rels.length} documented links)`,
        category: "documented_ecosystem",
        evidence_class: "confirmed_live_data",
        summary: `osuwon-footing (#7039) documents ${rels.length} public bilateral links around ${parsed.ace_org_query} (e.g. ${rels.slice(0, 3).map((r) => r.organisation).filter(Boolean).join(", ")}; each marked effect="unknown").`,
        source: "osuwon-footing by ace (#7039)",
        source_url: rels[0]?.path?.[0]?.source_url,
      });
      consensus.push({
        miner_or_provider: "#7039 osuwon-footing",
        builder: "ace",
        question_asked: `Which organisations have documented public links with ${parsed.ace_org_query}?`,
        status: "observed",
        agreement: "corroborated",
        finding: `${rels.length}+ sourced public links returned with primary document URLs and effect="unknown".`,
        caveat: "A documented link proves a relationship existed on the document date, not that a disruption crossed it.",
      });
    }
  }

  // Build dynamic multi-order butterfly-effect chain from the user's composable traits (NEVER canned per example)
  const addChainNode = (
    id: string,
    type: MapNode["type"],
    name: string,
    order: 1 | 2 | 3 | 4,
    direction: SituationChainStep["direction"],
    category: string,
    summary: string,
    relation: string,
  ) => {
    addNode({
      id,
      type,
      name,
      evidence_class: "scenario_projection",
      source: "Countersign Dynamic Dependency Graph",
    });
    links.push({
      from: direction === "upstream" ? id : selfId,
      to: direction === "upstream" ? selfId : id,
      relation,
      order: order === 4 ? 3 : order,
      evidence_class: "scenario_projection",
      source: "Countersign Dynamic Dependency Graph",
    });
    chainSteps.push({
      order,
      direction,
      entity: name,
      category,
      evidence_class: order <= 2 ? "structural_dependency" : "scenario_projection",
      summary,
      source: "Countersign Dynamic Dependency Model (ABS / BITRE / ACCC Australian supply-chain structure)",
    });
  };

  if (parsed.traits.includes("perishable_produce")) {
    addChainNode(
      "supplier:growers-packers",
      "supplier",
      "Upstream Growers, Packers & Packaging",
      1,
      "upstream",
      "physical_inputs",
      "Fresh produce & food operations rely on time-critical harvest/packing runs, punnets/cartons, and chilled intake; a disruption at wholesale markets or packaging suppliers spoils stock within 24–72h.",
      "supplies perishable stock & packaging",
    );
    addChainNode(
      "industry:demand-displacement",
      "industry",
      "Displaced Supermarket Demand & Local Foot Traffic",
      3,
      "spillover",
      "demand_shift",
      "When major supermarket distribution centres experience shelf gaps, local buyers spill over to independent stands and grocers — raising short-term demand while simultaneously tightening wholesale supply and input prices.",
      "displaced retail demand & wholesale price spillover",
    );
  }

  if (parsed.traits.includes("parcel_delivery_user")) {
    const primaryCarrier = parsed.named_carriers[0] ?? "Primary Parcel Carrier";
    const isAusPost = /australia post|startrack/i.test(primaryCarrier);
    addChainNode(
      "supplier:carrier-network",
      "supplier",
      `${primaryCarrier} Hub & Last-Mile Network`,
      1,
      "upstream",
      "parcel_logistics",
      `Order fulfilment depends directly on ${primaryCarrier} depot scanning, manifest APIs, and linehaul capacity.`,
      "carries outbound deliveries",
    );
    addChainNode(
      "industry:carrier-spillover",
      "industry",
      isAusPost ? "Alternative Private Couriers (FedEx / DHL / Toll)" : "Peer Carrier Overflow (e.g. Australia Post -> FedEx/DHL)",
      3,
      "spillover",
      "substitute_capacity_squeeze",
      isAusPost
        ? "If Australia Post/StarTrack degrades, merchants flood private couriers (FedEx, DHL, Toll), causing rapid regional capacity caps and higher per-parcel surcharges."
        : `Even if ${primaryCarrier} itself is untouched by a cyber incident, an outage at a national carrier like Australia Post pushes millions of displaced parcels onto ${primaryCarrier}, triggering capacity caps, missed cut-offs, and higher freight costs.`,
      "substitute-carrier congestion butterfly effect",
    );
    addChainNode(
      "customer:buyers-refunds",
      "customer",
      "End Customers, Refunds & Repeat Orders",
      4,
      "downstream",
      "revenue_impact",
      "Missed delivery windows (especially on perishable goods) trigger refund requests, spoilage write-offs, and lost repeat orders.",
      "delayed delivery -> spoilage / refund risk",
    );
  }

  if (parsed.traits.includes("road_freight_transport")) {
    const corrName = parsed.corridor?.label ?? "Interstate Freight Corridor & Fuel/Depot Network";
    addChainNode(
      "supplier:corridor-depots",
      "supplier",
      corrName,
      1,
      "upstream",
      "freight_corridor",
      `Linehaul operations depend on fuel cards/depots, warehouse Vehicle Booking System (VBS) slots, and receiving dock IT at both ends of the ${parsed.corridor ? `${parsed.corridor.from}–${parsed.corridor.to}` : "interstate"} run.`,
      "receiving docks, VBS slots & fuel settlement",
    );
    addChainNode(
      "industry:backhaul-cascade",
      "industry",
      "Backhaul Scheduling, Detention & Cold-Chain Queues",
      3,
      "spillover",
      "capacity_cascade",
      "A cyber outage at a major retailer DC or port stevedore stalls unload slots, trapping trucks in multi-hour queues, breaking return backhaul bookings, and rippling delays to unrelated shippers across both states.",
      "dock halt -> idle fleet -> missed backhaul",
    );
  }

  if (parsed.traits.includes("online_storefront")) {
    const hostLabel = parsed.named_hosts[0] ?? "DNS, Web Hosting & Checkout Stack";
    addChainNode(
      "supplier:web-stack",
      "supplier",
      `${hostLabel} + DNS / SSL / Payment Gateway`,
      1,
      "upstream",
      "digital_infrastructure",
      `Storefront availability requires registrar DNS resolution, web hosting (${hostLabel}), TLS certificates, and third-party checkout/payment APIs.`,
      "hosts storefront, DNS & checkout",
    );
    addChainNode(
      "customer:checkout-abandonment",
      "customer",
      "Online Shoppers, Ad Spend & Fulfilment SLA",
      3,
      "downstream",
      "digital_revenue",
      "A registrar, DNS, or hosting outage immediately halts checkout conversion, wastes live ad campaigns, and creates order-sync backlogs with warehouse/carrier systems.",
      "storefront downtime -> lost sales & order backlog",
    );
  }

  if (parsed.traits.includes("in_person_retail")) {
    addChainNode(
      "supplier:eftpos-payments",
      "supplier",
      "EFTPOS / Mobile Network & Bank Settlement",
      2,
      "upstream",
      "payments_rail",
      "In-person sellers rely on mobile data (Telstra/Optus) and merchant payment terminals (NAB/CBA/Square/Stripe); a telco or acquiring-bank outage forces cash-only fallback and drops walk-in conversion.",
      "processes customer card payments",
    );
  }

  if (parsed.traits.includes("import_export_trade")) {
    addChainNode(
      "supplier:stevedore-customs",
      "supplier",
      "Container Stevedores, Customs EDI & Port Gates",
      2,
      "upstream",
      "maritime_import",
      "Imported inventory passes through capital-city container terminals (DP World, Patrick, VICT); terminal gate IT halts cause demurrage/detention charges and multi-week yard clearance backlogs.",
      "clears imported cargo",
    );
  }

  // Quantified scenario envelope (Best / Baseline / Worst with user assumptions)
  const envelope = computeSituationQuantification({
    traits: parsed.traits,
    duration,
    hasBackup,
    bufferDays,
    maxPortWaitHours: maxPortWait,
    hasElevatedGrid,
    hasShelfDisruption,
    hasActiveNewsSignal: activeIncidentHeadlines.length > 0,
  });
  const activeEst = envelope[scenario];

  const activeOperationalSummary = `Under ${scenario.toUpperCase()} (${duration}, ${hasBackup ? "backup provider ready" : "no pre-contracted backup"}, ${bufferDays}d buffer), estimated disruption exposure is ${activeEst.risk_level.toUpperCase()} (${Math.round(activeEst.disruption_probability * 100)}%)${activeEst.estimated_delivery_delay_hours ? `, with projected delivery friction of ${activeEst.estimated_delivery_delay_hours.min}–${activeEst.estimated_delivery_delay_hours.max}h` : ""} and ${activeEst.estimated_cost_pressure_pct.min}–${activeEst.estimated_cost_pressure_pct.max}% short-term cost pressure. Confirmed live facts above stay strictly unchanged.`;

  // Dynamic follow-up questions (ONLY for missing pieces, never nagging)
  const followUps: SituationFollowUp[] = [];
  if (parsed.states.length === 0) {
    followUps.push({
      id: "state",
      question: "Which Australian state or territory do you operate in?",
      why: "Locks live gateway ports (#6596), AEMO NEM grid pricing (#6895), storm/fire proximity (#7066), and state retail shelf alerts to your exact region.",
      options: [
        { label: "NSW", value: "NSW" },
        { label: "VIC", value: "VIC" },
        { label: "QLD", value: "QLD" },
        { label: "WA", value: "WA" },
        { label: "SA", value: "SA" },
        { label: "TAS", value: "TAS" },
      ],
    });
  }
  if (!parsed.explicit_domain && (parsed.traits.includes("online_storefront") || parsed.traits.includes("in_person_retail"))) {
    followUps.push({
      id: "domain",
      question: "Do you have a website or store domain we can check live?",
      why: "Runs Countersign Enrich (#6763) against your real DNS & HTTP headers to discover your exact hosting, CDN, and SaaS dependencies instead of guessing.",
      options: [],
    });
  }
  if (!query.has_backup_provider) {
    followUps.push({
      id: "backup",
      question: "Do you have a pre-configured backup carrier, supplier, or payment fallback?",
      why: "Toggle this assumption to see how having a backup changes Best/Baseline/Worst delay hours and cost pressure on the map.",
      options: [
        { label: "No backup ready", value: "false" },
        { label: "Yes, backup ready", value: "true" },
      ],
    });
  }

  // Plain-language "What to monitor or do next"
  const nextActions: string[] = [];
  if (parsed.traits.includes("parcel_delivery_user") || parsed.traits.includes("road_freight_transport")) {
    nextActions.push("Watch for capacity surcharges or cut-off delays on your carrier whenever a competing national network (e.g. Australia Post or a major port stevedore) reports an outage.");
  }
  if (parsed.traits.includes("perishable_produce")) {
    nextActions.push("Confirm backup cold-storage / packaging stock and set a 48h trigger to divert perishable volume if wholesale receiving slots stall.");
  }
  if (parsed.traits.includes("online_storefront")) {
    nextActions.push("Verify your registrar DNS TTL, export an offline product/customer backup, and confirm an alternate checkout/payment link if your primary host goes offline.");
  }
  if (parsed.traits.includes("in_person_retail")) {
    nextActions.push("Keep a secondary mobile-network SIM or offline cash/PayID fallback ready in case EFTPOS or telco rails drop.");
  }
  if (nonNemOut.length > 0) {
    nextActions.push(`Monitor local ${nonNemOut.map((n) => n.state).join("/")} grid operator notices directly (AEMO NEM does not cover ${nonNemOut.map((n) => n.state).join("/")}).`);
  }
  nextActions.push("Re-run with your exact domain or switch to Incident Investigation mode to inspect verified Telegraph cryptographic receipts.");

  const unknowns: string[] = [
    "Your private supplier contracts, exact unit margins, and cash reserves are not public — cost-pressure percentages are modelled scenario bands, not actual financial forecasts.",
    "Live news checks cover public RSS feeds only; private carrier depot queues and undisclosed cyber incidents may not yet appear in public reporting.",
  ];
  if (nonNemOut.length > 0) {
    unknowns.push(`${nonNemOut.map((n) => n.state).join(" and ")} electricity spot/outage telemetry is outside the AEMO NEM feed and is left explicitly unmodelled.`);
  }
  if (!parsed.explicit_domain) {
    unknowns.push("Without your own website domain, exact CDN/DNS/email providers for your business are unverified (add your domain above to run a live #6763 check).");
  }

  return {
    query: parsed.raw,
    parsed: {
      activity_summary: parsed.activity_summary,
      states: parsed.states,
      corridor: parsed.corridor,
      traits: parsed.traits,
      named_carriers: parsed.named_carriers,
      named_hosts: parsed.named_hosts,
      named_organisations: parsed.named_organisations,
      domain_checked: parsed.enrich_target?.label ?? null,
    },
    assumptions: {
      scenario,
      duration,
      has_backup_provider: hasBackup,
      buffer_days: bufferDays,
    },
    what_is_happening_now: whatNow,
    chain_steps: chainSteps,
    quantified_scenarios: {
      active_scenario: scenario,
      confirmed_facts_unchanged: true,
      active_estimate: {
        ...activeEst,
        operational_summary: activeOperationalSummary,
      },
      envelope,
      assumptions_applied: [
        `Scenario preset: ${scenario.toUpperCase()} (${duration} outage horizon).`,
        `Backup provider/fallback ready: ${hasBackup ? "Yes (reduces projected delay/cost impact)" : "No (full single-provider exposure)"}.`,
        `Inventory / operating buffer: ${bufferDays} day(s).`,
        "Confirmed live telemetry, DNS fingerprints, and news headlines are never altered by scenario toggles.",
      ],
      invalidation_conditions: [
        "Service restoration within 12–24 hours eliminates multi-order spillover.",
        "Confirmed isolation to corporate IT with zero impact on physical freight, checkout, or payment rails.",
        "Pre-contracted secondary carrier/supplier absorbs 100% of displaced volume at baseline pricing.",
      ],
    },
    live_infrastructure: liveInfra,
    live_news: liveArticles,
    ports_assessed: portsOut,
    grid_context: {
      nem_zones: nemZonesOut,
      non_nem_states: nonNemOut,
      storm_hazard: stormOut,
    },
    provider_consensus: consensus,
    follow_up_questions: followUps,
    what_to_monitor_next: nextActions,
    unknowns,
    map: { nodes, links },
    checked_at: checkedAt,
  };
}
