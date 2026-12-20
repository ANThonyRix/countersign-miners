import { fetchJson } from "../lib/http.ts";

export interface MacroIndicatorResult {
  indicator: string;
  indicator_code: string;
  indicator_name: string;
  country: string;
  country_name: string;
  year: number | null;
  rate_pct: number | null;
  value: number | null;
  unit: string;
  answer: string;
  source: string;
  source_url: string;
  confidence: number;
  checked_at: string;
}

interface IndicatorSpec {
  canonical: string;
  wbCode: string;
  name: string;
  unit: string;
}

const INDICATOR_SPECS: Array<{ match: RegExp; spec: IndicatorSpec }> = [
  {
    match: /\b(unemployment|jobless|labour|labor)\b/i,
    spec: {
      canonical: "unemployment rate",
      wbCode: "SL.UEM.TOTL.ZS",
      name: "Unemployment, total (% of total labor force)",
      unit: "percent",
    },
  },
  {
    match: /\b(cpi|inflation|consumer price)\b/i,
    spec: {
      canonical: "cpi inflation",
      wbCode: "FP.CPI.TOTL.ZG",
      name: "Inflation, consumer prices (annual %)",
      unit: "percent",
    },
  },
  {
    match: /\bgdp\s*(growth|annual|rate)\b|\bgrowth\b/i,
    spec: {
      canonical: "gdp growth",
      wbCode: "NY.GDP.MKTP.KD.ZG",
      name: "GDP growth (annual %)",
      unit: "percent",
    },
  },
  {
    match: /\bgdp\b/i,
    spec: {
      canonical: "gdp",
      wbCode: "NY.GDP.MKTP.CD",
      name: "GDP (current US$)",
      unit: "USD",
    },
  },
  {
    match: /\b(interest|policy rate|central bank rate)\b/i,
    spec: {
      canonical: "real interest rate",
      wbCode: "FR.INR.RINR",
      name: "Real interest rate (%)",
      unit: "percent",
    },
  },
];

const COUNTRY_TO_ISO3: Record<string, string> = {
  us: "USA", usa: "USA", "united states": "USA", "united states of america": "USA", america: "USA",
  uk: "GBR", gb: "GBR", gbr: "GBR", "united kingdom": "GBR", britain: "GBR", "great britain": "GBR", england: "GBR",
  de: "DEU", deu: "DEU", germany: "DEU", deutschland: "DEU",
  fr: "FRA", fra: "FRA", france: "FRA",
  it: "ITA", ita: "ITA", italy: "ITA",
  es: "ESP", esp: "ESP", spain: "ESP",
  nl: "NLD", nld: "NLD", netherlands: "NLD", holland: "NLD",
  be: "BEL", bel: "BEL", belgium: "BEL",
  ch: "CHE", che: "CHE", switzerland: "CHE",
  at: "AUT", aut: "AUT", austria: "AUT",
  se: "SWE", swe: "SWE", sweden: "SWE",
  no: "NOR", nor: "NOR", norway: "NOR",
  fi: "FIN", fin: "FIN", finland: "FIN",
  dk: "DNK", dnk: "DNK", denmark: "DNK",
  ie: "IRL", irl: "IRL", ireland: "IRL",
  pt: "PRT", prt: "PRT", portugal: "PRT",
  pl: "POL", pol: "POL", poland: "POL",
  cz: "CZE", cze: "CZE", czechia: "CZE", "czech republic": "CZE",
  gr: "GRC", grc: "GRC", greece: "GRC",
  hu: "HUN", hun: "HUN", hungary: "HUN",
  ro: "ROU", rou: "ROU", romania: "ROU",
  ca: "CAN", can: "CAN", canada: "CAN",
  mx: "MEX", mex: "MEX", mexico: "MEX",
  br: "BRA", bra: "BRA", brazil: "BRA",
  ar: "ARG", arg: "ARG", argentina: "ARG",
  cl: "CHL", chl: "CHL", chile: "CHL",
  co: "COL", col: "COL", colombia: "COL",
  jp: "JPN", jpn: "JPN", japan: "JPN",
  cn: "CHN", chn: "CHN", china: "CHN",
  kr: "KOR", kor: "KOR", "south korea": "KOR", "korea, rep.": "KOR", korea: "KOR",
  in: "IND", ind: "IND", india: "IND",
  sg: "SGP", sgp: "SGP", singapore: "SGP",
  au: "AUS", aus: "AUS", australia: "AUS",
  nz: "NZL", nzl: "NZL", "new zealand": "NZL",
  id: "IDN", idn: "IDN", indonesia: "IDN",
  my: "MYS", mys: "MYS", malaysia: "MYS",
  th: "THA", tha: "THA", thailand: "THA",
  vn: "VNM", vnm: "VNM", vietnam: "VNM",
  ph: "PHL", phl: "PHL", philippines: "PHL",
  pk: "PAK", pak: "PAK", pakistan: "PAK",
  sa: "SAU", sau: "SAU", "saudi arabia": "SAU",
  ae: "ARE", are: "ARE", uae: "ARE", "united arab emirates": "ARE",
  tr: "TUR", tur: "TUR", turkey: "TUR", turkiye: "TUR",
  il: "ISR", isr: "ISR", israel: "ISR",
  eg: "EGY", egy: "EGY", egypt: "EGY",
  za: "ZAF", zaf: "ZAF", "south africa": "ZAF",
  ng: "NGA", nga: "NGA", nigeria: "NGA",
  ke: "KEN", ken: "KEN", kenya: "KEN",
  ru: "RUS", rus: "RUS", russia: "RUS", "russian federation": "RUS",
  ua: "UKR", ukr: "UKR", ukraine: "UKR",
  eu: "EUU", euu: "EUU", "european union": "EUU",
  eurozone: "EMU", "euro area": "EMU", emu: "EMU",
  world: "WLD", global: "WLD", wld: "WLD",
};

type WorldBankRow = {
  indicator?: { id?: string; value?: string };
  country?: { id?: string; value?: string };
  countryiso3code?: string;
  date?: string;
  value?: number | null;
};

type WorldBankPayload = [unknown, WorldBankRow[] | null];

export function resolveCountryIso3(rawCountry: string): string {
  const clean = rawCountry.trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
  if (COUNTRY_TO_ISO3[clean]) return COUNTRY_TO_ISO3[clean]!;
  if (/^[a-z]{2,3}$/.test(clean)) return clean.toUpperCase();
  // Partial lookup fallback
  for (const [key, code] of Object.entries(COUNTRY_TO_ISO3)) {
    if (key.length >= 4 && clean.includes(key)) return code;
  }
  return rawCountry.trim().toUpperCase();
}

export function resolveIndicatorSpec(rawIndicator: string): IndicatorSpec {
  const clean = rawIndicator.trim();
  for (const entry of INDICATOR_SPECS) {
    if (entry.match.test(clean)) return entry.spec;
  }
  // Default canonical Telegraph indicator is World Bank SL.UEM.TOTL.ZS
  return INDICATOR_SPECS[0]!.spec;
}

export async function getMacroEconomicIndicator(
  rawIndicator: string,
  rawCountry: string,
  rawYear?: number | null,
): Promise<MacroIndicatorResult> {
  const checkedAt = new Date().toISOString();
  const spec = resolveIndicatorSpec(rawIndicator || "unemployment rate");
  const iso3 = resolveCountryIso3(rawCountry);
  const requestedYear = rawYear && Number.isFinite(rawYear) ? Math.trunc(rawYear) : null;

  const url = `https://api.worldbank.org/v2/country/${encodeURIComponent(iso3)}/indicator/${encodeURIComponent(spec.wbCode)}?format=json&per_page=60`;
  const res = await fetchJson<WorldBankPayload>(url, { timeoutMs: 9_000, cacheTtlMs: 6 * 60 * 60_000 });

  const sourceUrl = `https://data.worldbank.org/indicator/${spec.wbCode}?locations=${encodeURIComponent(iso3)}`;

  if (!res.ok || !Array.isArray(res.data) || !Array.isArray(res.data[1])) {
    return {
      indicator: spec.canonical,
      indicator_code: spec.wbCode,
      indicator_name: spec.name,
      country: iso3,
      country_name: rawCountry.trim(),
      year: requestedYear,
      rate_pct: null,
      value: null,
      unit: spec.unit,
      answer: `World Bank Open Data API did not return observations for ${spec.wbCode} (${spec.canonical}) in country "${rawCountry}" (resolved code: ${iso3}). Verify the country name or ISO-3 code.`,
      source: "World Bank Open Data API v2 (api.worldbank.org)",
      source_url: sourceUrl,
      confidence: 0.25,
      checked_at: checkedAt,
    };
  }

  const rows = res.data[1].filter((r) => typeof r.value === "number" && Number.isFinite(r.value));
  let chosen: WorldBankRow | undefined;

  if (requestedYear !== null) {
    chosen = rows.find((r) => Number(r.date) === requestedYear);
  }
  const exactYearHit = Boolean(chosen);
  if (!chosen) {
    chosen = rows[0];
  }

  if (!chosen || typeof chosen.value !== "number") {
    return {
      indicator: spec.canonical,
      indicator_code: spec.wbCode,
      indicator_name: spec.name,
      country: iso3,
      country_name: rawCountry.trim(),
      year: requestedYear,
      rate_pct: null,
      value: null,
      unit: spec.unit,
      answer: `No published non-null World Bank observation exists for ${spec.name} (${spec.wbCode}) in ${rawCountry.trim()} (${iso3})${requestedYear ? ` for ${requestedYear}` : ""}.`,
      source: "World Bank Open Data API v2 (api.worldbank.org)",
      source_url: sourceUrl,
      confidence: 0.35,
      checked_at: checkedAt,
    };
  }

  const rounded = Number(chosen.value.toFixed(3));
  const obsYear = Number(chosen.date);
  const countryName = chosen.country?.value ?? rawCountry.trim();
  const countryCode = chosen.countryiso3code || iso3;

  const fallbackNote = requestedYear !== null && !exactYearHit
    ? ` (note: World Bank has no published figure for ${requestedYear}; returning latest available year ${obsYear})`
    : "";

  const formattedVal = spec.unit === "percent" ? `${rounded}%` : `${rounded.toLocaleString("en-US")} ${spec.unit}`;
  const answer = `Official World Bank ${spec.name} (${spec.wbCode}) for ${countryName} (${countryCode}) in ${obsYear}: ${formattedVal}${fallbackNote}. Source: ${sourceUrl}.`;

  return {
    indicator: spec.canonical,
    indicator_code: spec.wbCode,
    indicator_name: chosen.indicator?.value ?? spec.name,
    country: countryCode,
    country_name: countryName,
    year: obsYear,
    rate_pct: rounded,
    value: rounded,
    unit: spec.unit,
    answer,
    source: "World Bank Open Data API v2 (api.worldbank.org)",
    source_url: sourceUrl,
    confidence: exactYearHit || requestedYear === null ? 0.98 : 0.85,
    checked_at: checkedAt,
  };
}
