const CYRILLIC_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh",
  щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  є: "ye", і: "i", ї: "yi", ґ: "g",
};

const LEGAL_SUFFIXES = new Set([
  "ltd", "limited", "inc", "incorporated", "corp", "corporation", "llc", "llp", "lp",
  "plc", "ag", "gmbh", "sa", "sarl", "sas", "bv", "nv", "ab", "oy", "as", "aps",
  "spa", "srl", "co", "company", "oao", "zao", "pao", "ao", "ooo", "fgup", "jsc",
  "pjsc", "ojsc", "pte", "sdn", "bhd", "kg", "ohg", "kgaa", "se", "the", "of",
]);

/** Transliterates Cyrillic and strips diacritics for cross-script matching. */
export function normalizeText(input: string): string {
  let out = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let transliterated = "";
  for (const ch of out) {
    transliterated += CYRILLIC_MAP[ch] ?? ch;
  }
  return transliterated
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits normalized text into tokens, optionally stripping generic corporate suffixes. */
export function tokenize(input: string, stripLegal = true): string[] {
  const norm = normalizeText(input);
  if (!norm) return [];
  const raw = norm.split(" ").filter(Boolean);
  if (!stripLegal) return raw;
  const filtered = raw.filter((t) => !LEGAL_SUFFIXES.has(t));
  return filtered.length > 0 ? filtered : raw;
}

/** Trigram Dice similarity (0..1) for spelling/transliteration variants like ks vs x. */
export function trigramSimilarity(a: string, b: string): number {
  const na = `  ${normalizeText(a)}  `;
  const nb = `  ${normalizeText(b)}  `;
  if (na === nb) return 1;
  if (na.length < 3 || nb.length < 3) return 0;

  const gramsA = new Map<string, number>();
  for (let i = 0; i <= na.length - 3; i++) {
    const g = na.slice(i, i + 3);
    gramsA.set(g, (gramsA.get(g) ?? 0) + 1);
  }
  let overlap = 0;
  const totalB = nb.length - 2;
  const totalA = na.length - 2;
  for (let i = 0; i <= nb.length - 3; i++) {
    const g = nb.slice(i, i + 3);
    const count = gramsA.get(g) ?? 0;
    if (count > 0) {
      overlap++;
      gramsA.set(g, count - 1);
    }
  }
  return (2 * overlap) / (totalA + totalB);
}

/** Canonicalizes common Latin/transliteration equivalences (ks/x, ph/f, y/i, double letters). */
export function phoneticSkeleton(input: string): string {
  return normalizeText(input)
    .replace(/ks/g, "x")
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/kh/g, "h")
    .replace(/y/g, "i")
    .replace(/([a-z])\1+/g, "$1");
}

/** Computes a bounded 0..1 entity-name match score robust to legal suffixes and transliteration. */
export function entityMatchScore(query: string, candidate: string): number {
  const qNorm = normalizeText(query);
  const cNorm = normalizeText(candidate);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1;

  const qTokens = tokenize(query, true);
  const cTokens = tokenize(candidate, true);
  const qCore = qTokens.join(" ");
  const cCore = cTokens.join(" ");
  if (qCore && qCore === cCore) return 0.98;

  const qSkel = phoneticSkeleton(qCore);
  const cSkel = phoneticSkeleton(cCore);
  if (qSkel && qSkel === cSkel) return 0.96;

  // Exact whole-token containment when query is specific (>= 6 chars or >= 2 tokens).
  if ((qCore.length >= 6 || qTokens.length >= 2) && cCore.includes(qCore)) {
    const ratio = qCore.length / Math.max(cCore.length, 1);
    return Number(Math.min(0.95, 0.8 + ratio * 0.15).toFixed(4));
  }
  if ((qSkel.length >= 6 || qTokens.length >= 2) && cSkel.includes(qSkel)) {
    const ratio = qSkel.length / Math.max(cSkel.length, 1);
    return Number(Math.min(0.93, 0.78 + ratio * 0.15).toFixed(4));
  }

  // Token-level best matching (handles reordered names and minor transliteration diffs).
  let matchedWeight = 0;
  let totalWeight = 0;
  for (const qt of qTokens) {
    const weight = Math.max(1, qt.length);
    totalWeight += weight;
    const qtSkel = phoneticSkeleton(qt);
    let best = 0;
    for (const ct of cTokens) {
      if (qt === ct) {
        best = 1;
        break;
      }
      const ctSkel = phoneticSkeleton(ct);
      if (qtSkel === ctSkel) {
        best = Math.max(best, 0.96);
        continue;
      }
      const tri = Math.max(trigramSimilarity(qt, ct), trigramSimilarity(qtSkel, ctSkel));
      if (tri > best) best = tri;
    }
    matchedWeight += best * weight;
  }

  const tokenCoverage = totalWeight > 0 ? matchedWeight / totalWeight : 0;
  const fullTri = Math.max(trigramSimilarity(qCore, cCore), trigramSimilarity(qSkel, cSkel));

  // Penalize matching a single short token against a much longer multi-word candidate.
  const lengthPenalty = qTokens.length === 1 && cTokens.length > 2 ? 0.82 : 1;
  const combined = (tokenCoverage * 0.65 + fullTri * 0.35) * lengthPenalty;
  return Number(Math.min(0.95, combined).toFixed(4));
}

/** RFC-4180 compliant CSV parser supporting quoted fields, embedded commas, and custom delimiters. */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)));
}
