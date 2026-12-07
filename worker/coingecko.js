// CoinGecko v3 client for the edge.
//
// Two layers of caching: the Workers cache (shared across isolates, lives in the
// colo) and a per-isolate memory map for the hot path. A demo/Analyst key is sent
// when COINGECKO_API_KEY is set; without one the public tier rate-limits by IP.
// When the upstream refuses (429/5xx), the caller falls back to the dated
// snapshot in snapshot.json rather than pretending the data is live.

const BASE = "https://api.coingecko.com/api/v3";
const MEM = new Map();

const keyOf = (path, params) => {
  const q = Object.keys(params ?? {})
    .sort()
    .map(( k) => `${k}=${params[k]}`)
    .join("&");
  return `${path}?${q}`;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CoinGeckoError extends Error {}

export async function getJSON(env, path, params = {}, { ttl = 900 } = {}) {
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  const memHit = MEM.get(url);
  if (memHit && Date.now() - memHit.at < ttl * 1000) return memHit.data;

  const cache = caches.default;
  const cacheKey = new Request(url, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) {
    const data = await cached.json();
    MEM.set(url, { at: Date.now(), data });
    return data;
  }

  const headers = { accept: "application/json", "user-agent": "longtail-scout/1.0 (hackathon demo)" };
  if (env?.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = env.COINGECKO_API_KEY;

  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(1200);
    const res = await fetch(url, { headers, cf: { cacheTtl: 0 } });
    if (res.ok) {
      const data = await res.json();
      MEM.set(url, { at: Date.now(), data });
      const toCache = new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` },
      });
      await cache.put(cacheKey, toCache);
      return data;
    }
    lastStatus = res.status;
    if (res.status !== 429 && res.status < 500) break;
  }
  throw new CoinGeckoError(`coingecko ${path} -> HTTP ${lastStatus}`);
}

export async function markets(env, { category = "solana-ecosystem", pages = 2, perPage = 250 } = {}) {
  const rows = [];
  for (let page = 1; page <= pages; page++) {
    if (page > 1) await sleep(1500);
    const chunk = await getJSON(env, "/coins/markets", {
      vs_currency: "usd",
      category,
      order: "market_cap_desc",
      per_page: String(perPage),
      page: String(page),
      price_change_percentage: "1h,24h,7d,30d",
    });
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    rows.push(...chunk);
    if (chunk.length < perPage) break;
  }
  return rows;
}

export function coinDetail(env, id) {
  return getJSON(
    env,
    `/coins/${encodeURIComponent(id)}`,
    {
      localization: "false",
      tickers: "false",
      market_data: "true",
      community_data: "true",
      developer_data: "false",
      sparkline: "true",
    },
    { ttl: 1800 }
  );
}
