import { fetchJson } from "../lib/http.ts";
import { entityMatchScore, normalizeText } from "../lib/text.ts";

const DIGITRAFFIC_HEADERS = {
  "digitraffic-user": "CountersignMiners/0.2 (+https://countersign.ink/miners.html)",
  accept: "application/json",
};

interface PortSpec {
  name: string;
  locode: string;
  country: string;
  lat: number;
  lon: number;
  aliases: string[];
  digitrafficCode?: string;
  state?: string;
  role?: string;
  stevedores?: string[];
  soci_critical_infrastructure?: boolean;
  exposed_industries?: string[];
}

const MAJOR_PORTS: PortSpec[] = [
  { name: "Rotterdam", locode: "NLRTM", country: "NL", lat: 51.95, lon: 4.14, aliases: ["port of rotterdam", "europoort", "maasvlakte"] },
  { name: "Singapore", locode: "SGSIN", country: "SG", lat: 1.26, lon: 103.82, aliases: ["port of singapore", "tuas", "pasir panjang"] },
  { name: "Shanghai", locode: "CNSHA", country: "CN", lat: 31.23, lon: 121.49, aliases: ["yangshan", "port of shanghai"] },
  { name: "Antwerp", locode: "BEANR", country: "BE", lat: 51.26, lon: 4.40, aliases: ["antwerp-bruges", "zeebrugge"] },
  { name: "Hamburg", locode: "DEHAM", country: "DE", lat: 53.54, lon: 9.97, aliases: ["port of hamburg"] },
  { name: "Los Angeles", locode: "USLAX", country: "US", lat: 33.74, lon: -118.27, aliases: ["port of los angeles", "san pedro", "long beach", "uslgb"] },
  { name: "New York / New Jersey", locode: "USNYC", country: "US", lat: 40.67, lon: -74.08, aliases: ["newark", "new york", "new jersey", "port newark"] },
  { name: "Savannah", locode: "USSAV", country: "US", lat: 32.13, lon: -81.14, aliases: ["port of savannah"] },
  { name: "Felixstowe", locode: "GBFXT", country: "GB", lat: 51.95, lon: 1.31, aliases: ["port of felixstowe"] },
  { name: "London Gateway", locode: "GBLGP", country: "GB", lat: 51.50, lon: 0.46, aliases: ["london", "tilbury"] },
  { name: "Helsinki", locode: "FIHEL", country: "FI", lat: 60.15, lon: 24.92, aliases: ["vuosaari", "west harbour", "helsinki west"], digitrafficCode: "FIHEL" },
  { name: "Turku", locode: "FITKU", country: "FI", lat: 60.43, lon: 22.22, aliases: ["port of turku"], digitrafficCode: "FITKU" },
  { name: "Kotka / HaminaKotka", locode: "FIKTK", country: "FI", lat: 60.46, lon: 26.95, aliases: ["haminakotka", "kotka", "hamina"], digitrafficCode: "FIKTK" },
  { name: "Hanko", locode: "FIHKO", country: "FI", lat: 59.82, lon: 22.92, aliases: ["port of hanko"], digitrafficCode: "FIHKO" },
  { name: "Tallinn", locode: "EETLL", country: "EE", lat: 59.45, lon: 24.76, aliases: ["muuga", "port of tallinn"] },
  { name: "Gothenburg", locode: "SEGOT", country: "SE", lat: 57.69, lon: 11.91, aliases: ["goteborg", "port of gothenburg"] },
  { name: "Busan", locode: "KRPUS", country: "KR", lat: 35.10, lon: 129.04, aliases: ["pusan", "port of busan"] },
  { name: "Hong Kong", locode: "HKHKG", country: "HK", lat: 22.33, lon: 114.12, aliases: ["kwai tsing"] },
  { name: "Shenzhen", locode: "CNSZX", country: "CN", lat: 22.50, lon: 113.88, aliases: ["yantian", "shekou"] },
  { name: "Ningbo", locode: "CNNGB", country: "CN", lat: 29.87, lon: 121.88, aliases: ["ningbo-zhoushan"] },
  { name: "Port Klang", locode: "MYPKG", country: "MY", lat: 3.00, lon: 101.39, aliases: ["klang", "westports", "malaysia"] },
  { name: "Jebel Ali", locode: "AEJEA", country: "AE", lat: 25.01, lon: 55.06, aliases: ["dubai", "port of dubai"] },
  { name: "Algeciras", locode: "ESALG", country: "ES", lat: 36.13, lon: -5.44, aliases: ["gibraltar"] },
  { name: "Valencia", locode: "ESVLC", country: "ES", lat: 39.44, lon: -0.32, aliases: ["port of valencia"] },
  { name: "Piraeus", locode: "GRPIR", country: "GR", lat: 37.94, lon: 23.63, aliases: ["athens"] },
  { name: "Houston", locode: "USHOU", country: "US", lat: 29.73, lon: -95.26, aliases: ["port of houston"] },
  { name: "Vancouver", locode: "CAVAN", country: "CA", lat: 49.29, lon: -123.11, aliases: ["port of vancouver"] },
  // Australian critical maritime gateways (BITRE Waterline / SOCI Act critical port infrastructure)
  {
    name: "Melbourne",
    locode: "AUMEL",
    country: "AU",
    state: "VIC",
    lat: -38.05,
    lon: 144.85,
    aliases: ["port of melbourne", "west swanson", "swanson dock", "webb dock", "vict", "dp world melbourne", "patrick melbourne"],
    role: "Australia's largest container and general cargo port (Victoria & Bass Strait gateway)",
    stevedores: ["DP World Australia", "Patrick Terminals", "Victoria International Container Terminal (VICT)"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Retail & Supermarkets", "Cold-Chain & Agriculture", "Automotive & Machinery", "Construction Materials", "Road & Rail Freight"],
  },
  {
    name: "Sydney / Port Botany",
    locode: "AUSYD",
    country: "AU",
    state: "NSW",
    lat: -33.99,
    lon: 151.25,
    aliases: ["port botany", "sydney", "port of sydney", "botany bay", "dp world sydney", "patrick sydney", "hutchison sydney"],
    role: "Primary container gateway for New South Wales (NSW Ports)",
    stevedores: ["DP World Australia", "Patrick Terminals", "Hutchison Ports Australia"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Retail & E-Commerce", "Pharmaceuticals & Healthcare", "Consumer Goods", "Construction", "Intermodal Rail & Road"],
  },
  {
    name: "Brisbane",
    locode: "AUBNE",
    country: "AU",
    state: "QLD",
    lat: -27.32,
    lon: 153.25,
    aliases: ["port of brisbane", "fisherman islands", "dp world brisbane", "patrick brisbane", "hutchison brisbane"],
    role: "Primary container, agricultural, and motor-vehicle gateway for Queensland",
    stevedores: ["DP World Australia", "Patrick Terminals", "Hutchison Ports Australia"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Agriculture & Beef/Produce Exports", "Retail & Distribution", "Mining Equipment", "Fuel & Chemicals"],
  },
  {
    name: "Fremantle",
    locode: "AUFRE",
    country: "AU",
    state: "WA",
    lat: -32.05,
    lon: 115.68,
    aliases: ["port of fremantle", "perth", "north quay", "dp world fremantle", "patrick fremantle"],
    role: "Primary container and general-cargo gateway for Western Australia",
    stevedores: ["DP World Australia", "Patrick Terminals"],
    soci_critical_infrastructure: true,
    exposed_industries: ["WA Retail & Groceries", "Mining Supply Chain", "Grain & Livestock Exports", "Fuel & Industrial Inputs"],
  },
  {
    name: "Adelaide",
    locode: "AUADL",
    country: "AU",
    state: "SA",
    lat: -34.78,
    lon: 138.43,
    aliases: ["port adelaide", "outer harbor", "flinders adelaide"],
    role: "Primary container, grain, and automotive gateway for South Australia",
    stevedores: ["Flinders Adelaide Container Terminal (FACT)"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Wine & Grain Exports", "SA Retail & Manufacturing", "Defence & Industrial Supply"],
  },
  {
    name: "Port Hedland",
    locode: "AUPHE",
    country: "AU",
    state: "WA",
    lat: -20.25,
    lon: 118.56,
    aliases: ["hedland", "pilbara", "pilbara ports"],
    role: "World's largest bulk iron-ore export port (Pilbara Ports Authority)",
    stevedores: ["Pilbara Ports Authority (bulk berths)"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Iron Ore & Bulk Mining", "Heavy Haul Rail", "Global Steelmaking Supply Chain"],
  },
  {
    name: "Newcastle",
    locode: "AUNTL",
    country: "AU",
    state: "NSW",
    lat: -32.92,
    lon: 151.83,
    aliases: ["port of newcastle", "kooragang"],
    role: "Australia's largest east-coast bulk export port (coal, grain, project cargo)",
    stevedores: ["Port Waratah Coal Services", "Newcastle Coal Infrastructure Group"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Energy & Coal Exports", "NSW Agriculture & Grain", "Renewable Project Cargo"],
  },
  {
    name: "Gladstone",
    locode: "AUGLT",
    country: "AU",
    state: "QLD",
    lat: -23.85,
    lon: 151.35,
    aliases: ["port of gladstone", "curtis island"],
    role: "Major Queensland bulk & LNG export hub (Gladstone Ports Corporation)",
    stevedores: ["Gladstone Ports Corporation"],
    soci_critical_infrastructure: true,
    exposed_industries: ["LNG & Energy Exports", "Alumina & Aluminium Smelting", "Coal & Industrial Chemicals"],
  },
  {
    name: "Darwin",
    locode: "AUDRW",
    country: "AU",
    state: "NT",
    lat: -12.42,
    lon: 130.78,
    aliases: ["port of darwin", "east arm"],
    role: "Northern Australian gateway for Asia-Pacific trade, energy, and northern logistics",
    stevedores: ["Darwin Port (East Arm Wharf)"],
    soci_critical_infrastructure: true,
    exposed_industries: ["Northern Territory Supply & Fuel", "Livestock & Bulk Minerals", "Offshore Energy & Defence Logistics"],
  },
];

function containsPhrase(haystackNorm: string, needleNorm: string): boolean {
  if (!needleNorm || needleNorm.length < 3) return false;
  return ` ${haystackNorm} `.includes(` ${needleNorm} `);
}

export function matchPort(query: string): PortSpec | undefined {
  const norm = normalizeText(query);
  if (!norm) return undefined;
  let best: { port: PortSpec; score: number } | undefined;
  for (const port of MAJOR_PORTS) {
    const candidates = [port.name, port.locode, ...port.aliases];
    for (const c of candidates) {
      const cNorm = normalizeText(c);
      if (norm === cNorm || containsPhrase(norm, cNorm)) {
        const s = norm === cNorm ? 1 : 0.94;
        if (!best || s > best.score) best = { port, score: s };
      } else {
        const s = entityMatchScore(query, c);
        if (s >= 0.78 && (!best || s > best.score)) best = { port, score: s };
      }
    }
  }
  return best?.port;
}

interface MarineWeatherResponse {
  current?: {
    time?: string;
    wave_height?: number;
    wave_period?: number;
    wind_wave_height?: number;
    swell_wave_height?: number;
  };
}

interface WeatherWindResponse {
  current?: {
    time?: string;
    wind_speed_10m?: number;
    wind_gusts_10m?: number;
    weather_code?: number;
  };
}

interface DigitrafficVesselMeta {
  mmsi?: number;
  imo?: number;
  name?: string;
  callSign?: string;
  shipType?: number;
  destination?: string;
  draught?: number;
  eta?: number;
}

interface DigitrafficLocationFeature {
  mmsi?: number;
  geometry?: { coordinates?: [number, number] };
  properties?: {
    mmsi?: number;
    sog?: number;
    cog?: number;
    heading?: number;
    navStat?: number;
    timestampExternal?: number;
  };
}

interface DigitrafficLocationsResponse {
  features?: DigitrafficLocationFeature[];
}

interface DigitrafficPortCallsResponse {
  portCalls?: Array<{
    portCallId?: number;
    vesselName?: string;
    mmsi?: number;
    imoLloyds?: number;
    portToVisit?: string;
    prevPort?: string;
    nextPort?: string;
    portAreaDetails?: Array<{
      ata?: string;
      eta?: string;
      atd?: string;
      etd?: string;
    }>;
  }>;
}

export interface VesselTelemetryResult {
  found: boolean;
  vessel: string;
  mmsi: number | null;
  imo: number | null;
  speed_knots: number | null;
  latitude: number | null;
  longitude: number | null;
  course_deg: number | null;
  heading_deg: number | null;
  destination: string;
  observed_at: string;
  coverage_scope: string;
  sources: string[];
  confidence: number;
  checked_at: string;
  answer: string;
}

export async function lookupVesselTelemetry(vesselQuery: string): Promise<VesselTelemetryResult> {
  const checkedAt = new Date().toISOString();
  const q = vesselQuery.trim();
  const digits = q.replace(/\D/g, "");
  const isMmsi = digits.length === 9;
  const isImo = digits.length === 7;

  const fromMs = Date.now() - 4 * 60 * 60 * 1000;
  const [metaRes, locRes] = await Promise.all([
    fetchJson<DigitrafficVesselMeta[]>("https://meri.digitraffic.fi/api/ais/v1/vessels", {
      headers: DIGITRAFFIC_HEADERS,
      timeoutMs: 10_000,
      cacheTtlMs: 120_000,
    }),
    fetchJson<DigitrafficLocationsResponse>(`https://meri.digitraffic.fi/api/ais/v1/locations?from=${fromMs}`, {
      headers: DIGITRAFFIC_HEADERS,
      timeoutMs: 10_000,
      cacheTtlMs: 60_000,
    }),
  ]);

  const vessels = metaRes.ok && Array.isArray(metaRes.data) ? metaRes.data : [];
  const features = locRes.ok && Array.isArray(locRes.data?.features) ? locRes.data.features : [];

  let matchedMeta: DigitrafficVesselMeta | undefined;
  let bestScore = 0;
  for (const v of vessels) {
    if (isMmsi && v.mmsi && String(v.mmsi) === digits) {
      matchedMeta = v;
      bestScore = 1;
      break;
    }
    if (isImo && v.imo && String(v.imo) === digits) {
      matchedMeta = v;
      bestScore = 1;
      break;
    }
    if (v.name) {
      const s = entityMatchScore(q, v.name);
      if (s > bestScore && s >= 0.72) {
        bestScore = s;
        matchedMeta = v;
      }
    }
  }

  const matchedLoc = matchedMeta?.mmsi
    ? features.find((f) => (f.mmsi ?? f.properties?.mmsi) === matchedMeta?.mmsi)
    : isMmsi
      ? features.find((f) => String(f.mmsi ?? f.properties?.mmsi) === digits)
      : undefined;

  if (matchedLoc && matchedLoc.geometry?.coordinates) {
    const [lon, lat] = matchedLoc.geometry.coordinates;
    const props = matchedLoc.properties ?? {};
    const speedKnots = typeof props.sog === "number" ? Number(props.sog.toFixed(1)) : 0;
    const courseDeg = typeof props.cog === "number" ? Number(props.cog.toFixed(1)) : 0;
    const headingDeg = typeof props.heading === "number" && props.heading <= 360 ? props.heading : null;
    const observedAt = props.timestampExternal ? new Date(props.timestampExternal).toISOString() : checkedAt;
    const name = matchedMeta?.name?.trim() || q;
    const dest = matchedMeta?.destination?.trim() || "";

    return {
      found: true,
      vessel: name,
      mmsi: matchedMeta?.mmsi ?? matchedLoc.mmsi ?? null,
      imo: matchedMeta?.imo ?? null,
      speed_knots: speedKnots,
      latitude: Number(lat.toFixed(5)),
      longitude: Number(lon.toFixed(5)),
      course_deg: courseDeg,
      heading_deg: headingDeg,
      destination: dest,
      observed_at: observedAt,
      coverage_scope: "Fintraffic Digitraffic live Baltic/Finnish AIS feed",
      sources: ["Fintraffic Digitraffic Marine AIS API (meri.digitraffic.fi)"],
      confidence: 0.96,
      checked_at: checkedAt,
      answer: `Live AIS telemetry for ${name} (MMSI ${matchedMeta?.mmsi ?? matchedLoc.mmsi}${matchedMeta?.imo ? `, IMO ${matchedMeta.imo}` : ""}): position ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E, speed ${speedKnots} knots, course ${courseDeg}°${dest ? `, destination ${dest}` : ""}, observed at ${observedAt} via Fintraffic Digitraffic AIS.`,
    };
  }

  // Fallback: check recent Portnet port calls by vessel name
  const fromIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const pcRes = await fetchJson<DigitrafficPortCallsResponse>(
    `https://meri.digitraffic.fi/api/port-call/v1/port-calls?vesselName=${encodeURIComponent(q)}&from=${encodeURIComponent(fromIso)}`,
    { headers: DIGITRAFFIC_HEADERS, timeoutMs: 8_000, cacheTtlMs: 120_000 },
  );
  const call = pcRes.ok ? pcRes.data?.portCalls?.[0] : undefined;
  if (call) {
    const port = call.portToVisit ? matchPort(call.portToVisit) : undefined;
    const area = call.portAreaDetails?.[0];
    const observedAt = area?.ata ?? area?.eta ?? checkedAt;
    return {
      found: true,
      vessel: call.vesselName ?? q,
      mmsi: call.mmsi ?? null,
      imo: call.imoLloyds ?? null,
      speed_knots: 0,
      latitude: port?.lat ?? null,
      longitude: port?.lon ?? null,
      course_deg: 0,
      heading_deg: null,
      destination: call.portToVisit ?? "",
      observed_at: observedAt,
      coverage_scope: "Fintraffic Digitraffic Portnet port-call register",
      sources: ["Fintraffic Digitraffic Portnet API (meri.digitraffic.fi)"],
      confidence: 0.88,
      checked_at: checkedAt,
      answer: `${call.vesselName ?? q} (IMO ${call.imoLloyds ?? "n/a"}) has an active Digitraffic Portnet call #${call.portCallId} at ${call.portToVisit ?? "unknown"} (ETA/ATA ${observedAt}). No live underway AIS ping outside Baltic receiver coverage.`,
    };
  }

  return {
    found: false,
    vessel: q,
    mmsi: null,
    imo: isImo ? Number(digits) : null,
    speed_knots: null,
    latitude: null,
    longitude: null,
    course_deg: null,
    heading_deg: null,
    destination: "",
    observed_at: checkedAt,
    coverage_scope: "Fintraffic Digitraffic live Baltic/Finnish AIS & Portnet feeds (free open data)",
    sources: ["Fintraffic Digitraffic Marine AIS & Portnet (meri.digitraffic.fi)"],
    confidence: 0.35,
    checked_at: checkedAt,
    answer: `No live AIS position or Portnet call found for "${q}" in Fintraffic Digitraffic (Baltic/Nordic open AIS coverage, ${vessels.length} vessels active). Vessels outside Baltic terrestrial AIS range require a commercial satellite AIS feed.`,
  };
}

export interface PortCongestionResult {
  port: string;
  locode: string;
  country: string;
  state?: string;
  role?: string;
  stevedores?: string[];
  soci_critical_infrastructure?: boolean;
  exposed_industries?: string[];
  vessels_waiting: number | null;
  vessels_waiting_measured: boolean;
  active_port_calls_24h: number | null;
  wait_hours: number;
  wait_hours_basis: "portnet_and_marine_weather" | "marine_weather_estimate";
  congestion_level: "low" | "moderate" | "high" | "severe";
  marine_conditions: {
    wave_height_m: number | null;
    wave_period_s: number | null;
    wind_speed_kmh: number | null;
    wind_gusts_kmh: number | null;
  };
  as_of: string;
  sources: string[];
  caveats: string[];
  confidence: number;
  answer: string;
}

async function fetchJsonWithRetry<T>(url: string, opts: { timeoutMs?: number; cacheTtlMs?: number; headers?: Record<string, string> }, retries = 1) {
  let res = await fetchJson<T>(url, opts);
  for (let i = 0; i < retries && !res.ok && res.status === 0; i++) {
    res = await fetchJson<T>(url, opts);
  }
  return res;
}

export async function checkPortCongestion(portQuery: string): Promise<PortCongestionResult> {
  const checkedAt = new Date().toISOString();
  const spec = matchPort(portQuery);

  if (!spec) {
    throw Object.assign(
      new Error(`Port "${portQuery}" is not in the supported coordinate registry (${MAJOR_PORTS.length} major global & Australian ports). Try a port name or UN/LOCODE (e.g. Melbourne, AUMEL, Port Botany, AUSYD, Brisbane, Fremantle, Port Hedland, Rotterdam, Singapore, Helsinki).`),
      { status: 400 },
    );
  }

  const fromIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [marineRes, windRes, portnetRes] = await Promise.all([
    fetchJsonWithRetry<MarineWeatherResponse>(
      `https://marine-api.open-meteo.com/v1/marine?latitude=${spec.lat}&longitude=${spec.lon}&current=wave_height,wave_period,wind_wave_height,swell_wave_height`,
      { timeoutMs: 4_500, cacheTtlMs: 300_000 },
      2,
    ),
    fetchJsonWithRetry<WeatherWindResponse>(
      `https://api.open-meteo.com/v1/forecast?latitude=${spec.lat}&longitude=${spec.lon}&current=wind_speed_10m,wind_gusts_10m,weather_code`,
      { timeoutMs: 4_500, cacheTtlMs: 300_000 },
      2,
    ),
    spec.digitrafficCode
      ? fetchJson<DigitrafficPortCallsResponse>(
          `https://meri.digitraffic.fi/api/port-call/v1/port-calls?from=${encodeURIComponent(fromIso)}`,
          { headers: DIGITRAFFIC_HEADERS, timeoutMs: 8_000, cacheTtlMs: 180_000 },
        )
      : Promise.resolve({ ok: false, status: 0, data: undefined }),
  ]);

  const sources: string[] = [];
  const caveats: string[] = [];
  const waveH = marineRes.ok && typeof marineRes.data?.current?.wave_height === "number" ? marineRes.data.current.wave_height : null;
  const waveP = marineRes.ok && typeof marineRes.data?.current?.wave_period === "number" ? marineRes.data.current.wave_period : null;
  const windKmh = windRes.ok && typeof windRes.data?.current?.wind_speed_10m === "number" ? windRes.data.current.wind_speed_10m : null;
  const gustKmh = windRes.ok && typeof windRes.data?.current?.wind_gusts_10m === "number" ? windRes.data.current.wind_gusts_10m : null;

  if (marineRes.ok) sources.push("Open-Meteo Marine API (marine-api.open-meteo.com)");
  if (windRes.ok) sources.push("Open-Meteo Weather API (api.open-meteo.com)");

  let activeCalls24h: number | null = null;
  let waitingCount: number | null = null;

  if (spec.digitrafficCode && portnetRes.ok && Array.isArray(portnetRes.data?.portCalls)) {
    sources.push("Fintraffic Digitraffic Portnet API (meri.digitraffic.fi)");
    const portCalls = portnetRes.data.portCalls.filter((c) => c.portToVisit === spec.digitrafficCode);
    activeCalls24h = portCalls.length;
    waitingCount = portCalls.filter((c) => {
      const a = c.portAreaDetails?.[0];
      return Boolean(a?.eta && !a?.ata);
    }).length;
  } else {
    caveats.push("Live anchorage queue counts are directly read for Finnish/Baltic ports via Digitraffic Portnet; for non-Baltic ports, vessels_waiting is null (not measured) and congestion/wait_hours reflect live coastal sea-state and wind disruption estimates rather than private AIS anchorage counts.");
  }

  // Deterministic disruption model based on real wave height, wind gusts, and live port calls
  let riskScore = 0;
  if (waveH !== null) {
    if (waveH >= 3.5) riskScore += 3;
    else if (waveH >= 2.0) riskScore += 2;
    else if (waveH >= 1.2) riskScore += 1;
  }
  if (gustKmh !== null) {
    if (gustKmh >= 65) riskScore += 3;
    else if (gustKmh >= 45) riskScore += 2;
    else if (gustKmh >= 30) riskScore += 1;
  }
  if (waitingCount !== null && waitingCount >= 12) riskScore += 2;
  else if (waitingCount !== null && waitingCount >= 5) riskScore += 1;

  const congestionLevel: PortCongestionResult["congestion_level"] =
    riskScore >= 5 ? "severe" : riskScore >= 3 ? "high" : riskScore >= 1 ? "moderate" : "low";
  const waitHours = congestionLevel === "severe" ? 36 : congestionLevel === "high" ? 18 : congestionLevel === "moderate" ? 8 : 3;

  const weatherText = [
    waveH !== null ? `wave height ${waveH} m` : null,
    windKmh !== null ? `wind ${windKmh} km/h` : null,
    gustKmh !== null ? `gusts ${gustKmh} km/h` : null,
  ].filter(Boolean).join(", ");

  const callText = activeCalls24h !== null
    ? ` Live Digitraffic Portnet shows ${activeCalls24h} port calls in the last 24h (${waitingCount} inbound/waiting).`
    : "";

  const roleNote = spec.role ? ` ${spec.role}.` : "";
  const stevedoreNote = spec.stevedores?.length ? ` Terminals/stevedores: ${spec.stevedores.join(", ")}.` : "";

  return {
    port: spec.name,
    locode: spec.locode,
    country: spec.country,
    ...(spec.state ? { state: spec.state } : {}),
    ...(spec.role ? { role: spec.role } : {}),
    ...(spec.stevedores ? { stevedores: spec.stevedores } : {}),
    ...(spec.soci_critical_infrastructure !== undefined ? { soci_critical_infrastructure: spec.soci_critical_infrastructure } : {}),
    ...(spec.exposed_industries ? { exposed_industries: spec.exposed_industries } : {}),
    vessels_waiting: waitingCount,
    vessels_waiting_measured: waitingCount !== null,
    active_port_calls_24h: activeCalls24h,
    wait_hours: waitHours,
    wait_hours_basis: waitingCount !== null ? "portnet_and_marine_weather" : "marine_weather_estimate",
    congestion_level: congestionLevel,
    marine_conditions: {
      wave_height_m: waveH,
      wave_period_s: waveP,
      wind_speed_kmh: windKmh,
      wind_gusts_kmh: gustKmh,
    },
    as_of: checkedAt,
    sources,
    caveats,
    confidence: activeCalls24h !== null ? 0.92 : 0.8,
    answer: `Port of ${spec.name} (${spec.locode}, ${spec.country}${spec.state ? `-${spec.state}` : ""}): congestion level ${congestionLevel.toUpperCase()}, estimated wait ${waitHours}h (${weatherText || "no live marine metrics"}).${callText}${roleNote}${stevedoreNote}`,
  };
}

export interface ShipmentDelayRiskResult {
  shipment: string;
  risk_level: "low" | "moderate" | "high" | "critical";
  delay_probability: number;
  factors: string[];
  ports_assessed: Array<{ port: string; locode: string; congestion_level: string; wait_hours: number }>;
  summary: string;
  sources: string[];
  confidence: number;
  checked_at: string;
}

export async function assessShipmentDelayRisk(shipmentText: string): Promise<ShipmentDelayRiskResult> {
  const checkedAt = new Date().toISOString();
  const factors: string[] = [];
  const portsFound: PortSpec[] = [];

  const normInput = normalizeText(shipmentText);
  for (const port of MAJOR_PORTS) {
    const names = [port.name, port.locode, ...port.aliases];
    if (names.some((n) => containsPhrase(normInput, normalizeText(n)))) {
      if (!portsFound.some((p) => p.locode === port.locode)) portsFound.push(port);
    }
  }

  const assessments = await Promise.all(
    portsFound.slice(0, 3).map((p) => checkPortCongestion(p.locode).catch(() => undefined)),
  );
  const validAssessments = assessments.filter((a): a is PortCongestionResult => Boolean(a));

  let prob = 0.12;
  const sources = new Set<string>();

  for (const a of validAssessments) {
    for (const s of a.sources) sources.add(s);
    if (a.congestion_level === "severe") {
      prob += 0.42;
      factors.push(`Severe coastal weather/disruption at ${a.port} (${a.locode}): est. wait ${a.wait_hours}h, gusts ${a.marine_conditions.wind_gusts_kmh ?? "n/a"} km/h, waves ${a.marine_conditions.wave_height_m ?? "n/a"} m.`);
    } else if (a.congestion_level === "high") {
      prob += 0.28;
      factors.push(`High disruption risk at ${a.port} (${a.locode}): est. wait ${a.wait_hours}h.`);
    } else if (a.congestion_level === "moderate") {
      prob += 0.12;
      factors.push(`Moderate coastal conditions at ${a.port} (${a.locode}): est. wait ${a.wait_hours}h.`);
    } else {
      factors.push(`Normal operating conditions at ${a.port} (${a.locode}): est. wait ${a.wait_hours}h, waves ${a.marine_conditions.wave_height_m ?? "n/a"} m.`);
    }
  }

  // Deterministic corridor & commercial risk keywords
  const lower = shipmentText.toLowerCase();
  if (/\b(red sea|suez|bab el[- ]mandeb|cape of good hope)\b/.test(lower)) {
    prob += 0.28;
    factors.push("Route traverses Red Sea / Suez corridor with elevated rerouting and transit-time variance.");
  }
  if (/\b(panama canal|gatun)\b/.test(lower)) {
    prob += 0.18;
    factors.push("Route traverses Panama Canal with potential lock-slot queuing.");
  }
  if (/\b(customs hold|inspection|strike|port closure|damaged|mismatch|missing bill of lading)\b/.test(lower)) {
    prob += 0.3;
    factors.push("Shipment description cites an active operational/customs hold or documentation exception.");
  }
  if (/\b(dp world|stevedore|terminal outage|port cyber|edi outage|yard halt|cyber incident|ransomware)\b/.test(lower)) {
    prob += 0.38;
    factors.push("Terminal/stevedore cyber or IT outage disrupts container gate-in/gate-out and customs release across connected ports (historical precedent: DP World Australia Nov 2023 affected Melbourne, Sydney/Botany, Brisbane, and Fremantle).");
  }
  if (/\b(bass strait|tasman sea|torres strait|great australian bight)\b/.test(lower)) {
    prob += 0.14;
    factors.push("Route crosses weather-sensitive Australian coastal corridor (Bass Strait / Tasman Sea / Bight).");
  }
  if (/\b(cold[- ]chain|perishable|refrigerated|reefer|fresh produce|strawberries|poultry|pharmaceuticals)\b/.test(lower)) {
    prob += 0.12;
    factors.push("Temperature-controlled / perishable cargo increases spoilage and retail stockout sensitivity under port or DC delays.");
  }
  if (/\b(nullarbor|east[- ]west rail|interstate rail|interstate freight)\b/.test(lower)) {
    prob += 0.14;
    factors.push("Single-corridor Australian interstate freight link creates limited rerouting redundancy.");
  }
  if (/\b(urgent|tight deadline|just[- ]in[- ]time|no buffer)\b/.test(lower)) {
    prob += 0.1;
    factors.push("Tight schedule with limited transit buffer increases breach sensitivity.");
  }
  if (/\b(typhoon|hurricane|cyclone|storm|gale|blizzard|dense fog|monsoon|severe weather|heavy swell)\b/.test(lower)) {
    prob += 0.25;
    factors.push("Severe meteorological event along the route or port approaches elevates berth closure and vessel slow-steaming risk.");
  }
  if (/\b(congestion|backlog|anchorage|queue|queuing|dwell|berth delay|port delay|delayed|late arrival)\b/.test(lower)) {
    prob += 0.22;
    factors.push("Reported port congestion, anchorage queuing, or elevated container dwell time directly extends turnaround windows.");
  }
  if (/\b(peak season|golden week|chinese new year|lunar new year|holiday surge|blank sailing|rollover|rolled cargo)\b/.test(lower)) {
    prob += 0.15;
    factors.push("Seasonal peak volume or carrier blank-sailing/rollover pressure tightens vessel slot availability.");
  }
  if (/\b(transshipment|trans-shipment|chassis shortage|trucking shortage|labor dispute|industrial action|dockworker|union)\b/.test(lower)) {
    prob += 0.16;
    factors.push("Transshipment handoff, drayage capacity constraint, or port labour dispute adds multi-day schedule variance.");
  }
  if (/\b(war risk|conflict|strait of hormuz|black sea|taiwan strait|embargo|sanction)\b/.test(lower)) {
    prob += 0.26;
    factors.push("Geopolitical or maritime chokepoint risk elevates routing diversions, insurance checks, and transit time.");
  }

  if (validAssessments.length === 0) {
    factors.push("No recognized port name or UN/LOCODE was found in the shipment description; risk reflects route/text indicators only.");
  }

  const delayProbability = Number(Math.min(0.95, Math.max(0.05, prob)).toFixed(2));
  const riskLevel: ShipmentDelayRiskResult["risk_level"] =
    delayProbability >= 0.7 ? "critical" : delayProbability >= 0.45 ? "high" : delayProbability >= 0.25 ? "moderate" : "low";

  const summary = `Shipment delay risk is ${riskLevel.toUpperCase()} (probability ${(delayProbability * 100).toFixed(0)}%). ${factors.join(" ")}`;

  return {
    shipment: shipmentText.trim(),
    risk_level: riskLevel,
    delay_probability: delayProbability,
    factors,
    ports_assessed: validAssessments.map((a) => ({
      port: a.port,
      locode: a.locode,
      congestion_level: a.congestion_level,
      wait_hours: a.wait_hours,
    })),
    summary,
    sources: [...sources, "Countersign deterministic maritime risk model"],
    confidence: validAssessments.length > 0 ? 0.88 : 0.7,
    checked_at: checkedAt,
  };
}
