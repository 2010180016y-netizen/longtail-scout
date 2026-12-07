// Long Tail Scout — Cloudflare Worker.
//
// One deployable unit: static dashboard from the assets binding, and the JSON
// API the dashboard talks to. The scoring engine, the brief writer and the
// on-chain checks are the same logic as the FastAPI service in server/, ported to
// run at the edge so the demo URL is live rather than a screenshot.

import { buildRadar, scoreRow } from "./radar.js";
import { templateBrief } from "./brief.js";
import { markets, coinDetail } from "./coingecko.js";
import { mintRisk } from "./solana.js";
import snapshot from "./snapshot.json";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

const json = (data, status = 200, cache = 60) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${cache}`,
      ...CORS,
    },
  });

function snapRow(id) {
  return (snapshot.rows ?? []).find((r) => r.id === id) ?? null;
}

function signalFromDetail(detail) {
  const md = detail.market_data ?? {};
  const usd = (field) => (md[field] && typeof md[field] === "object" ? md[field].usd : null);
  const row = {
    id: detail.id,
    symbol: detail.symbol,
    name: detail.name,
    image: detail.image?.large ?? null,
    current_price: usd("current_price"),
    market_cap: usd("market_cap"),
    total_volume: usd("total_volume"),
    ath_change_percentage: usd("ath_change_percentage"),
    price_change_percentage_1h_in_currency: usd("price_change_percentage_1h_in_currency"),
    price_change_percentage_24h_in_currency: usd("price_change_percentage_24h_in_currency"),
    price_change_percentage_7d_in_currency: usd("price_change_percentage_7d_in_currency"),
    price_change_percentage_30d_in_currency: usd("price_change_percentage_30d_in_currency"),
  };
  const sig = scoreRow(row);
  sig.links = {
    homepage: detail.links?.homepage?.[0] ?? null,
    twitter_screen_name: detail.links?.twitter_screen_name ?? null,
    subreddit_url: detail.links?.subreddit_url || null,
  };
  sig.categories = detail.categories ?? [];
  return sig;
}

async function tokenSignal(id) {
  let sig = null;
  let detailError = null;
  let mint = null;
  try {
    const detail = await coinDetail(globalThis.__env, id);
    sig = signalFromDetail(detail);
    mint = detail.platforms?.solana ?? null;
  } catch (e) {
    detailError = e.message;
  }

  const row = snapRow(id);
  if (!sig && row) {
    sig = scoreRow(row);
    sig.stale = true;
  }
  if (!sig) return { error: detailError ?? "unknown coin" };

  mint = mint ?? row?.platforms?.solana ?? null;
  if (mint) {
    try {
      const onchain = await mintRisk(mint);
      sig.onchain = onchain;
      sig.flags = [...(sig.flags ?? []), ...onchain.flags];
    } catch (e) {
      sig.onchain = { checked: false, mint, note: e.message };
    }
  } else {
    sig.onchain = { checked: false, mint: null, note: "no Solana mint in the snapshot" };
  }
  return { sig };
}

async function radar() {
  try {
    const rows = await markets(globalThis.__env);
    const result = buildRadar(rows, 12);
    result.source = "coingecko /coins/markets?category=solana-ecosystem";
    result.mode = "live";
    result.as_of = new Date().toISOString();
    return result;
  } catch (e) {
    const result = buildRadar(snapshot.rows ?? [], 12);
    result.source = "coingecko /coins/markets?category=solana-ecosystem";
    result.mode = "snapshot";
    result.as_of = snapshot.as_of;
    result.note = e.message;
    return result;
  }
}

export default {
  async fetch(request, env) {
    globalThis.__env = env;
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    try {
      if (path === "/health") return json({ ok: true, service: "longtail-scout", edge: true }, 200, 0);

      if (path === "/api/radar") return json(await radar(), 200, 120);

      if (path === "/api/digest") {
        return json({ note: "digest is computed client-side from /api/radar" }, 200, 0);
      }

      const tokenMatch = path.match(/^\/api\/token\/([\w-]+)$/);
      if (tokenMatch) {
        const { sig, error } = await tokenSignal(tokenMatch[1]);
        if (error) return json({ error }, 404, 0);
        return json(sig, 200, 300);
      }

      const briefMatch = path.match(/^\/api\/brief\/([\w-]+)$/);
      if (briefMatch) {
        const { sig, error } = await tokenSignal(briefMatch[1]);
        if (error) return json({ error }, 404, 0);
        const out = templateBrief(sig);
        out.signal = sig;
        return json(out, 200, 300);
      }

      if (path.startsWith("/api/")) return json({ error: "not found" }, 404, 0);

      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response("not found", { status: 404 });
    } catch (e) {
      return json({ error: e.message ?? "internal error" }, 500, 0);
    }
  },
};
