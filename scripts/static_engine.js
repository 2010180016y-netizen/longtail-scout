// Static-hosting edition of the scout (used when the page is served without the
// Worker API, e.g. GitHub Pages). Same engine, same score, but the browser talks
// to CoinGecko and the Solana RPC directly — both publish CORS headers for this.
import { scoreRow, buildRadar } from "./radar.js";
import { templateBrief } from "./brief.js";

const BASE = "https://api.coingecko.com/api/v3";
const SOURCE = "coingecko /coins/markets?category=solana-ecosystem";

let snapshotPromise = null;
const snapshot = () =>
  (snapshotPromise ||= fetch("./snapshot.json").then((r) => r.json()));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(path, params = {}, attempts = 2) {
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  let last = 0;
  for (let i = 0; i < attempts; i++) {
    if (i) await sleep(1500);
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (res.ok) return res.json();
    last = res.status;
  }
  throw new Error(`coingecko ${path} -> HTTP ${last}`);
}

function signalFromDetail(detail) {
  const md = detail.market_data ?? {};
  const usd = (f) => (md[f] && typeof md[f] === "object" ? md[f].usd : null);
  const sig = scoreRow({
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
  });
  sig.links = {
    homepage: detail.links?.homepage?.[0] ?? null,
    twitter_screen_name: detail.links?.twitter_screen_name ?? null,
  };
  return sig;
}

export async function scanStatic() {
  try {
    const rows = [];
    for (let page = 1; page <= 2; page++) {
      if (page > 1) await sleep(1500);
      const chunk = await getJSON("/coins/markets", {
        vs_currency: "usd",
        category: "solana-ecosystem",
        order: "market_cap_desc",
        per_page: "250",
        page: String(page),
        price_change_percentage: "1h,24h,7d,30d",
      });
      if (!Array.isArray(chunk) || !chunk.length) break;
      rows.push(...chunk);
      if (chunk.length < 250) break;
    }
    const out = buildRadar(rows, 12);
    out.source = SOURCE;
    out.mode = "live";
    out.as_of = new Date().toISOString();
    return out;
  } catch (e) {
    const snap = await snapshot();
    const out = buildRadar(snap.rows, 12);
    out.source = SOURCE;
    out.mode = "snapshot";
    out.as_of = snap.as_of;
    out.note = e.message;
    return out;
  }
}

export async function briefStatic(id, fallbackSignal) {
  let sig = fallbackSignal;
  let mint = null;
  try {
    const detail = await getJSON(`/coins/${encodeURIComponent(id)}`, {
      localization: "false",
      tickers: "false",
      market_data: "true",
      community_data: "true",
      developer_data: "false",
      sparkline: "true",
    });
    sig = signalFromDetail(detail);
    mint = detail.platforms?.solana ?? null;
  } catch (e) {
    // keep the signal the scan already produced
  }
  if (!mint) {
    const snap = await snapshot();
    mint = (snap.rows.find((r) => r.id === id)?.platforms?.solana) ?? null;
  }
  const { mintRisk } = await import("./solana_rpc.js");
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
  const out = templateBrief(sig);
  out.signal = sig;
  return out;
}
