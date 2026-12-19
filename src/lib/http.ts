const USER_AGENT = "CountersignMiners/0.1 (+https://countersign.ink/miners.html; contact@countersign.ink)";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const MAX_CACHE_ENTRIES = 500;

export function getCached<T>(key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs: number): T {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function clearCache(): void {
  cache.clear();
}

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  cacheTtlMs?: number;
}

export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const cacheKey = `json:${url}`;
  if (options.cacheTtlMs) {
    const hit = getCached<{ ok: boolean; status: number; data?: T; error?: string }>(cacheKey);
    if (hit) return hit;
  }

  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "application/json",
        ...options.headers,
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 8_000),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as T;
    const out = { ok: true, status: res.status, data };
    if (options.cacheTtlMs) setCached(cacheKey, out, options.cacheTtlMs);
    return out;
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchText(url: string, options: FetchOptions = {}): Promise<{ ok: boolean; status: number; text?: string; error?: string }> {
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        ...options.headers,
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}
