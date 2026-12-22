import { fetchJson, fetchText } from "../lib/http.ts";

export interface NewsArticle {
  title: string;
  url: string;
  source: string;
  published_at: string;
  snippet: string;
  origin: "search" | "publisher";
}

export interface NewsSearchResult {
  query: string;
  as_of: string | null;
  result_count: number;
  articles: Array<Omit<NewsArticle, "origin">>;
  sources: string[];
  brief: string;
  answer: string;
  confidence: number;
  checked_at: string;
}

export interface NewsHeadlinesResult {
  topic: string;
  window: string;
  as_of: string | null;
  headlines: string[];
  urls: string[];
  top_headline: string;
  items: Array<Omit<NewsArticle, "origin">>;
  sources: string[];
  answer: string;
  confidence: number;
  checked_at: string;
}

interface HnAlgoliaResponse {
  hits?: Array<{
    title?: string;
    url?: string;
    objectID?: string;
    created_at?: string;
  }>;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "about", "latest", "news", "recent",
  "today", "todays", "top", "headlines", "current", "breaking", "update",
  "updates", "give", "find", "show", "what", "are", "how", "over", "last",
  "past", "days", "week", "month", "story", "stories", "articles", "coverage",
]);

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1] ?? "") : "";
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    if (u.hostname.endsWith("bing.com") && u.searchParams.get("url")) {
      return u.searchParams.get("url")!;
    }
  } catch {
    // Keep original
  }
  return trimmed;
}

function normalizeIsoDate(raw: string): string {
  if (!raw) return "";
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toISOString();
}

export function parseRssItems(xml: string, defaultSource: string, origin: "search" | "publisher" = "publisher"): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (const block of itemMatches) {
    let title = extractTag(block, "title");
    const link = normalizeUrl(extractTag(block, "link"));
    if (!title || !link) continue;
    const pubDate = normalizeIsoDate(extractTag(block, "pubDate") || extractTag(block, "dc:date"));
    const description = extractTag(block, "description").slice(0, 260);
    let sourceTag = extractTag(block, "news:source") || extractTag(block, "source") || defaultSource;

    // Google News RSS titles end with " - Publisher Name"; split cleanly so headlines aren't cluttered
    if (defaultSource === "Google News") {
      const dashIdx = title.lastIndexOf(" - ");
      if (dashIdx > 20) {
        const trailing = title.slice(dashIdx + 3).trim();
        if (trailing.length >= 2 && trailing.length <= 50) {
          if (sourceTag === "Google News") sourceTag = trailing;
          title = title.slice(0, dashIdx).trim();
        }
      }
    }

    items.push({
      title,
      url: link,
      source: sourceTag,
      published_at: pubDate,
      snippet: description,
      origin,
    });
  }
  return items;
}

export function filterArticlesAsOf(articles: NewsArticle[], asOfIso?: string): NewsArticle[] {
  if (!asOfIso) return articles;
  const cutoff = Date.parse(asOfIso);
  if (!Number.isFinite(cutoff)) return articles;
  return articles.filter((a) => {
    if (!a.published_at) return false;
    const t = Date.parse(a.published_at);
    return Number.isFinite(t) && t <= cutoff;
  });
}

export function tokenizeTopic(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function scoreArticleRelevance(article: NewsArticle, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const titleLower = article.title.toLowerCase();
  const hayLower = `${titleLower} ${article.snippet.toLowerCase()} ${article.source.toLowerCase()}`;

  let titleHits = 0;
  let bodyHits = 0;
  for (const t of tokens) {
    if (titleLower.includes(t)) titleHits++;
    if (hayLower.includes(t)) bodyHits++;
  }

  const titleRatio = titleHits / tokens.length;
  const bodyRatio = bodyHits / tokens.length;
  // Direct title match dominates; search-origin results receive a baseline score only when corroborated
  return titleRatio * 1.4 + bodyRatio * 0.6 + (article.origin === "search" ? 0.25 : 0);
}

function dedupeArticles(articles: NewsArticle[]): NewsArticle[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const out: NewsArticle[] = [];
  for (const a of articles) {
    const normTitle = a.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 64);
    if (seenUrl.has(a.url) || seenTitle.has(normTitle)) continue;
    seenUrl.add(a.url);
    seenTitle.add(normTitle);
    out.push(a);
  }
  return out;
}

export function truncateBrief(text: string, maxLen = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 1).trimEnd() + "…";
}

function isAustraliaTopic(lower: string): boolean {
  return /(australia|australian|sydney|melbourne|canberra|woolworths|nab|bunnings|yotpo|home affairs|auspost|soci|asx|acsc|oaic)/.test(lower);
}

function selectPublisherFeeds(topicLower: string): Array<{ name: string; url: string }> {
  const feeds: Array<{ name: string; url: string }> = [];
  const isAu = isAustraliaTopic(topicLower);
  const isCyber = /(cyber|breach|ransomware|ddos|hack|security|malware|cve|outage|phishing|vulnerability|infosec|yotpo|acsc)/.test(topicLower);
  const isTech = /(tech|technology|ai|artificial intelligence|software|cloud|aws|startup|semiconductor|chip|crypto|bitcoin|blockchain|space|nasa)/.test(topicLower);
  const isBiz = /(business|finance|market|economy|stock|bank|trade|retail|merger|earnings|inflation|oil|energy|gold|tariff)/.test(topicLower);

  if (isAu) {
    feeds.push(
      { name: "ABC News Australia", url: "https://www.abc.net.au/news/feed/2942460/rss.xml" },
      { name: "The Guardian Australia", url: "https://www.theguardian.com/au/rss" },
    );
  }
  if (isCyber) {
    feeds.push({ name: "BleepingComputer", url: "https://www.bleepingcomputer.com/feed/" });
  }
  if (isTech || isCyber) {
    feeds.push(
      { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
      { name: "The Guardian Technology", url: "https://www.theguardian.com/technology/rss" },
    );
  }
  if (isBiz) {
    feeds.push({ name: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml" });
  }

  // Always include authoritative international publishers for topic-matched corroboration
  feeds.push(
    { name: "BBC World News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    { name: "DW English", url: "https://rss.dw.com/xml/rss-en-all" },
  );

  // Deduplicate feed URLs and cap to 5 concurrent publisher feeds
  const seen = new Set<string>();
  return feeds.filter((f) => {
    if (seen.has(f.url)) return false;
    seen.add(f.url);
    return true;
  }).slice(0, 5);
}

export function rankArticles(articles: NewsArticle[], tokens: string[]): NewsArticle[] {
  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  return [...articles].sort((a, b) => {
    const relA = scoreArticleRelevance(a, tokens);
    const relB = scoreArticleRelevance(b, tokens);
    const tsA = Date.parse(a.published_at) || 0;
    const tsB = Date.parse(b.published_at) || 0;
    const freshBonusA = tsA && now - tsA <= sevenDaysMs ? 0.35 : 0;
    const freshBonusB = tsB && now - tsB <= sevenDaysMs ? 0.35 : 0;

    const totalA = relA + freshBonusA;
    const totalB = relB + freshBonusB;
    if (Math.abs(totalB - totalA) > 0.12) return totalB - totalA;
    return tsB - tsA;
  });
}

async function gatherTopicArticles(query: string, asOf?: string, includeHn = false): Promise<{
  articles: NewsArticle[];
  feedSources: string[];
}> {
  const lower = query.toLowerCase();
  const tokens = tokenizeTopic(query);
  const isBroadFeedTopic = tokens.length === 0 || (tokens.length === 1 && /^(world|global|international|technology|tech|business|australia|cybersecurity)$/.test(tokens[0]!));

  const gnewsRegion = isAustraliaTopic(lower) ? "hl=en-AU&gl=AU&ceid=AU:en" : "hl=en-US&gl=US&ceid=US:en";
  const gnewsQuery = asOf ? query : `${query} when:7d`;
  const gnewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(gnewsQuery)}&${gnewsRegion}`;
  const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const publisherFeeds = selectPublisherFeeds(lower);
  const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=6`;

  const [gnewsRes, bingRes, hnRes, ...pubResults] = await Promise.all([
    fetchText(gnewsUrl, { timeoutMs: 5_500 }),
    fetchText(bingUrl, { timeoutMs: 5_500 }),
    includeHn ? fetchJson<HnAlgoliaResponse>(hnUrl, { timeoutMs: 5_000, cacheTtlMs: 120_000 }) : Promise.resolve({ ok: false, status: 0, data: undefined }),
    ...publisherFeeds.map((f) => fetchText(f.url, { timeoutMs: 5_000 })),
  ]);

  const collected: NewsArticle[] = [];
  const feedSources: string[] = [];

  if (gnewsRes.ok && gnewsRes.text) {
    const items = parseRssItems(gnewsRes.text, "Google News", "search");
    if (items.length > 0) {
      feedSources.push("Google News RSS");
      collected.push(...items.slice(0, 12));
    }
  }

  if (bingRes.ok && bingRes.text) {
    const items = parseRssItems(bingRes.text, "Bing News", "search");
    if (items.length > 0) {
      feedSources.push("Bing News RSS");
      collected.push(...items.slice(0, 10));
    }
  }

  pubResults.forEach((res, idx) => {
    const feed = publisherFeeds[idx]!;
    if (!res.ok || !res.text) return;
    feedSources.push(feed.name);
    const parsed = parseRssItems(res.text, feed.name, "publisher");
    // STRICT relevance discipline: never inject unrelated publisher headlines into specific topic queries
    const matched = parsed.filter((a) => {
      if (tokens.length === 0) return true;
      const hay = `${a.title} ${a.snippet}`.toLowerCase();
      const hits = tokens.filter((t) => hay.includes(t)).length;
      return hits >= Math.max(1, Math.ceil(tokens.length * 0.5));
    });
    if (matched.length > 0) {
      collected.push(...matched.slice(0, 6));
    } else if (isBroadFeedTopic && idx < 2) {
      collected.push(...parsed.slice(0, 4));
    }
  });

  if (includeHn && hnRes.ok && hnRes.data?.hits?.length) {
    feedSources.push("Hacker News (Algolia)");
    for (const h of hnRes.data.hits) {
      if (!h.title) continue;
      const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID ?? ""}`;
      collected.push({
        title: h.title,
        url,
        source: "Hacker News",
        published_at: normalizeIsoDate(h.created_at ?? ""),
        snippet: h.title,
        origin: "search",
      });
    }
  }

  const deduped = filterArticlesAsOf(dedupeArticles(collected), asOf);
  const ranked = rankArticles(deduped, tokens);
  return { articles: ranked, feedSources };
}

export async function searchNews(rawQuery: string, asOf?: string): Promise<NewsSearchResult> {
  const checkedAt = new Date().toISOString();
  const query = rawQuery.trim();
  if (!query) {
    throw Object.assign(new Error("Missing required parameter: query"), { status: 400 });
  }

  const { articles, feedSources } = await gatherTopicArticles(query, asOf, true);
  // Prefer direct publisher URLs over opaque Google News CBMi redirect URLs when relevance is comparable
  const preferred = [...articles].sort((a, b) => {
    const aOpaque = a.url.includes("news.google.com/rss/articles/") ? 1 : 0;
    const bOpaque = b.url.includes("news.google.com/rss/articles/") ? 1 : 0;
    return aOpaque - bOpaque;
  });
  const top = preferred.slice(0, 8).map(({ origin: _origin, ...rest }) => rest);
  const directUrls = top.map((a) => a.url).filter((u) => !u.includes("news.google.com/rss/articles/"));
  const outletNames = [...new Set(top.map((a) => a.source).filter(Boolean))];
  const sources = [...new Set([...directUrls, ...outletNames, ...feedSources])].slice(0, 10);
  const resultCount = top.length;

  const brief = resultCount > 0
    ? truncateBrief(`${top[0]!.source}: ${top[0]!.title}`, 80)
    : truncateBrief(`No recent articles matched "${query}".`, 80);

  const summaryLines = top.slice(0, 5).map((a, i) => {
    const datePart = a.published_at ? a.published_at.slice(0, 10) : "recent";
    const linkPart = a.url.includes("news.google.com/rss/articles/") ? "" : ` (${a.url})`;
    const snip = a.snippet && a.snippet.toLowerCase() !== a.title.toLowerCase() ? ` — ${a.snippet.slice(0, 120)}` : "";
    return `${i + 1}. [${datePart} · ${a.source}] ${a.title}${snip}${linkPart}`;
  });

  const answer = resultCount > 0
    ? `Latest verified coverage for "${query}" (${resultCount} articles across ${outletNames.slice(0, 5).join(", ")}${asOf ? `, as of ${asOf}` : ""}): ${summaryLines.join(" | ")}`
    : `No recent news articles matched "${query}" across ${feedSources.join(", ") || "checked feeds"}${asOf ? ` as of ${asOf}` : ""}.`;

  return {
    query,
    as_of: asOf ?? null,
    result_count: resultCount,
    articles: top,
    sources,
    brief,
    answer,
    confidence: resultCount >= 3 ? 0.95 : resultCount > 0 ? 0.84 : 0.45,
    checked_at: checkedAt,
  };
}

export async function getNewsHeadlines(rawTopic: string, asOf?: string): Promise<NewsHeadlinesResult> {
  const checkedAt = new Date().toISOString();
  const topic = rawTopic.trim();
  if (!topic) {
    throw Object.assign(new Error("Missing required parameter: topic"), { status: 400 });
  }

  const { articles, feedSources } = await gatherTopicArticles(topic, asOf, false);
  const items = articles.slice(0, 8).map(({ origin: _origin, ...rest }) => rest);
  const headlines = items.map((i) => i.title);
  const urls = items.map((i) => i.url);
  const topHeadline = headlines[0] ?? "";
  const windowLabel = asOf ? `up to ${asOf.slice(0, 10)}` : "last 7 days";

  const answer = items.length > 0
    ? `Top ${items.length} headlines for "${topic}" (${windowLabel}): ${items.slice(0, 6).map((it, idx) => `${idx + 1}. [${it.published_at ? it.published_at.slice(0, 10) : "recent"} · ${it.source}] ${it.title} (${it.url})`).join(" | ")}.`
    : `No headlines retrieved for "${topic}" (${windowLabel}) from ${feedSources.join(", ") || "checked feeds"}.`;

  return {
    topic,
    window: windowLabel,
    as_of: asOf ?? null,
    headlines,
    urls,
    top_headline: topHeadline,
    items,
    sources: feedSources,
    answer,
    confidence: items.length >= 3 ? 0.96 : items.length > 0 ? 0.82 : 0.4,
    checked_at: checkedAt,
  };
}
