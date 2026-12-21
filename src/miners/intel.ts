import { fetchJson, fetchText } from "../lib/http.ts";

export interface NewsArticle {
  title: string;
  url: string;
  source: string;
  published_at: string;
  snippet: string;
}

export interface NewsSearchResult {
  query: string;
  as_of: string | null;
  result_count: number;
  articles: NewsArticle[];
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
  items: NewsArticle[];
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
  // Unwrap Bing News redirect wrapper when real destination URL is embedded in ?url=...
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

export function parseRssItems(xml: string, defaultSource: string): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (const block of itemMatches) {
    const title = extractTag(block, "title");
    const link = normalizeUrl(extractTag(block, "link"));
    if (!title || !link) continue;
    const pubDate = normalizeIsoDate(extractTag(block, "pubDate") || extractTag(block, "dc:date"));
    const description = extractTag(block, "description").slice(0, 260);
    const sourceTag = extractTag(block, "news:source") || extractTag(block, "source") || defaultSource;
    items.push({
      title,
      url: link,
      source: sourceTag,
      published_at: pubDate,
      snippet: description,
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

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["the", "and", "for", "with", "from", "about", "latest", "news", "recent", "today", "top", "headlines"].includes(w));
}

function relevanceScore(article: NewsArticle, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const hay = `${article.title} ${article.snippet} ${article.source}`.toLowerCase();
  let hits = 0;
  for (const t of tokens) {
    if (hay.includes(t)) hits++;
  }
  return hits / tokens.length;
}

function dedupeArticles(articles: NewsArticle[]): NewsArticle[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const out: NewsArticle[] = [];
  for (const a of articles) {
    const normTitle = a.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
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

function selectFeedsForTopic(topicLower: string): Array<{ name: string; url: string }> {
  const feeds: Array<{ name: string; url: string }> = [];
  const isAu = /(australia|australian|sydney|melbourne|woolworths|nab|bunnings|yotpo|home affairs|auspost|soci|asx|acsc|oaic)/.test(topicLower);
  const isCyber = /(cyber|breach|ransomware|ddos|hack|security|malware|cve|outage|phishing|vulnerability|infosec|yotpo|acsc)/.test(topicLower);
  const isTech = /(tech|technology|ai|software|cloud|aws|startup|semiconductor|crypto|bitcoin|blockchain)/.test(topicLower);
  const isBiz = /(business|finance|market|economy|stock|bank|trade|retail|merger|earnings|inflation)/.test(topicLower);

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
  if (feeds.length < 2) {
    feeds.push(
      { name: "BBC World News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
      { name: "The Guardian World", url: "https://www.theguardian.com/world/rss" },
    );
  }
  return feeds.slice(0, 4);
}

export async function searchNews(rawQuery: string, asOf?: string): Promise<NewsSearchResult> {
  const checkedAt = new Date().toISOString();
  const query = rawQuery.trim();
  if (!query) {
    throw Object.assign(new Error("Missing required parameter: query"), { status: 400 });
  }

  const tokens = tokenize(query);
  const rssFeeds = selectFeedsForTopic(query.toLowerCase());
  const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=6`;

  const [bingRes, hnRes, ...rssResults] = await Promise.all([
    fetchText(bingUrl, { timeoutMs: 7_000 }),
    fetchJson<HnAlgoliaResponse>(hnUrl, { timeoutMs: 6_000, cacheTtlMs: 120_000 }),
    ...rssFeeds.map((f) => fetchText(f.url, { timeoutMs: 6_000 })),
  ]);

  const collected: NewsArticle[] = [];
  const feedSources: string[] = [];

  if (bingRes.ok && bingRes.text) {
    feedSources.push("Bing News RSS");
    collected.push(...parseRssItems(bingRes.text, "Bing News").slice(0, 10));
  }

  rssResults.forEach((res, idx) => {
    const feed = rssFeeds[idx]!;
    if (res.ok && res.text) {
      feedSources.push(feed.name);
      const parsed = parseRssItems(res.text, feed.name);
      const matched = parsed.filter((a) => relevanceScore(a, tokens) >= 0.34);
      collected.push(...matched.slice(0, 6));
    }
  });

  if (hnRes.ok && hnRes.data?.hits?.length) {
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
      });
    }
  }

  const timeFiltered = filterArticlesAsOf(dedupeArticles(collected), asOf);
  timeFiltered.sort((a, b) => {
    const scoreDiff = relevanceScore(b, tokens) - relevanceScore(a, tokens);
    if (Math.abs(scoreDiff) > 0.15) return scoreDiff;
    return (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0);
  });

  const top = timeFiltered.slice(0, 8);
  const sources = [...new Set([...top.map((a) => a.url), ...feedSources])].slice(0, 10);
  const resultCount = top.length;

  const brief = resultCount > 0
    ? truncateBrief(`${top[0]!.source}: ${top[0]!.title}`, 80)
    : truncateBrief(`No recent articles matched "${query}".`, 80);

  const summaryLines = top.slice(0, 4).map(
    (a, i) => `${i + 1}) [${a.published_at ? a.published_at.slice(0, 10) : "recent"} · ${a.source}] ${a.title} (${a.url})`,
  );

  const answer = resultCount > 0
    ? `Found ${resultCount} recent article(s) for "${query}"${asOf ? ` (as of ${asOf})` : ""}: ${summaryLines.join(" | ")}.`
    : `No recent news articles matched "${query}" across ${feedSources.join(", ") || "checked feeds"}${asOf ? ` as of ${asOf}` : ""}.`;

  return {
    query,
    as_of: asOf ?? null,
    result_count: resultCount,
    articles: top,
    sources,
    brief,
    answer,
    confidence: resultCount >= 3 ? 0.94 : resultCount > 0 ? 0.82 : 0.45,
    checked_at: checkedAt,
  };
}

export async function getNewsHeadlines(rawTopic: string, asOf?: string): Promise<NewsHeadlinesResult> {
  const checkedAt = new Date().toISOString();
  const topic = rawTopic.trim();
  if (!topic) {
    throw Object.assign(new Error("Missing required parameter: topic"), { status: 400 });
  }

  const tokens = tokenize(topic);
  const rssFeeds = selectFeedsForTopic(topic.toLowerCase());
  const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(topic)}&format=rss`;

  const [bingRes, ...rssResults] = await Promise.all([
    fetchText(bingUrl, { timeoutMs: 7_000 }),
    ...rssFeeds.map((f) => fetchText(f.url, { timeoutMs: 6_000 })),
  ]);

  const collected: NewsArticle[] = [];
  const sourceNames: string[] = [];

  if (bingRes.ok && bingRes.text) {
    sourceNames.push("Bing News RSS");
    collected.push(...parseRssItems(bingRes.text, "Bing News").slice(0, 8));
  }

  rssResults.forEach((res, idx) => {
    const feed = rssFeeds[idx]!;
    if (res.ok && res.text) {
      sourceNames.push(feed.name);
      const parsed = parseRssItems(res.text, feed.name);
      // Include topic-matched items first; if broad category (e.g. "world", "technology", "australia"), include top feed headlines
      const matched = parsed.filter((a) => relevanceScore(a, tokens) >= 0.34);
      collected.push(...(matched.length >= 2 ? matched : parsed).slice(0, 5));
    }
  });

  const deduped = filterArticlesAsOf(dedupeArticles(collected), asOf);
  deduped.sort((a, b) => (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0));

  const items = deduped.slice(0, 8);
  const headlines = items.map((i) => i.title);
  const urls = items.map((i) => i.url);
  const topHeadline = headlines[0] ?? "";
  const windowLabel = asOf ? `up to ${asOf.slice(0, 10)}` : "last 7 days";

  const answer = items.length > 0
    ? `Top ${items.length} headlines for "${topic}" (${windowLabel}): ${items.slice(0, 5).map((it, idx) => `${idx + 1}. ${it.title} [${it.source}]`).join(" | ")}.`
    : `No headlines retrieved for "${topic}" (${windowLabel}) from ${sourceNames.join(", ") || "checked feeds"}.`;

  return {
    topic,
    window: windowLabel,
    as_of: asOf ?? null,
    headlines,
    urls,
    top_headline: topHeadline,
    items,
    sources: sourceNames,
    answer,
    confidence: items.length >= 3 ? 0.95 : items.length > 0 ? 0.8 : 0.4,
    checked_at: checkedAt,
  };
}
