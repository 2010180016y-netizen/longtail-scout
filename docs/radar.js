// The scoring engine, ported line-for-line from server/radar.py so the live
// Worker and the local FastAPI service rank a token the same way.
//
// Every point is a named component with a human-readable reason: the audit trail
// is the product, not a debug feature.

export const MIN_MARKET_CAP = 1_000_000;
export const MAX_MARKET_CAP = 150_000_000;
export const MIN_VOLUME = 50_000;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function turnoverRatio(volume, marketCap) {
  if (!marketCap || marketCap <= 0) return 0;
  return volume / marketCap;
}

export function scoreRow(row) {
  const price = num(row.current_price) ?? 0;
  const mcap = num(row.market_cap) ?? 0;
  const vol = num(row.total_volume) ?? 0;
  const c1h = num(row.price_change_percentage_1h_in_currency);
  const c24 = num(row.price_change_percentage_24h_in_currency);
  const c7d = num(row.price_change_percentage_7d_in_currency);
  const c30d = num(row.price_change_percentage_30d_in_currency);
  const ath = num(row.ath_change_percentage);

  const sig = {
    coin_id: row.id ?? "",
    symbol: (row.symbol ?? "").toUpperCase(),
    name: row.name ?? "",
    price,
    market_cap: mcap,
    volume_24h: vol,
    change_1h: c1h,
    change_24h: c24,
    change_7d: c7d,
    change_30d: c30d,
    ath_change: ath,
    image: row.image ?? null,
    score: 0,
    parts: [],
    flags: [],
    labels: [],
  };

  let score = 0;
  const add = (points, reason) => {
    score += points;
    sig.parts.push({ points: Math.round(points * 10) / 10, reason });
  };

  // 1. Seven-day momentum (the trend we actually care about).
  if (c7d !== null) {
    if (c7d >= 5 && c7d <= 60) add(25, `7d +${c7d.toFixed(1)}% - controlled uptrend`);
    else if (c7d > 60 && c7d <= 120) add(12, `7d +${c7d.toFixed(1)}% - strong but already extended`);
    else if (c7d > 120) add(-10, `7d +${c7d.toFixed(1)}% - parabolic, late entry risk`);
    else if (c7d >= -15 && c7d < 5) add(6, `7d ${c7d >= 0 ? "+" : ""}${c7d.toFixed(1)}% - basing`);
    else add(-12, `7d ${c7d >= 0 ? "+" : ""}${c7d.toFixed(1)}% - downtrend`);
  }

  // 2. Short-term confirmation: 24h agrees with 7d.
  if (c24 !== null && c7d !== null) {
    if (c24 > 0 && c7d > 0) add(15, `24h ${c24 >= 0 ? "+" : ""}${c24.toFixed(1)}% confirms the weekly trend`);
    else if (c24 > 15 && c7d < 0) add(-8, `24h +${c24.toFixed(1)}% bounce inside a falling week`);
  }

  // 3. Liquidity reality check.
  const tr = turnoverRatio(vol, mcap);
  if (tr >= 0.03 && tr <= 0.6) add(20, `turnover ${(tr * 100).toFixed(0)}% of cap - real two-way market`);
  else if (tr < 0.01) {
    add(-15, `turnover ${(tr * 100).toFixed(1)}% of cap - hard to exit`);
    sig.flags.push("thin liquidity");
  } else if (tr > 1.5) {
    add(-10, `turnover ${(tr * 100).toFixed(0)}% of cap - volume looks manufactured`);
    sig.flags.push("possible wash trading");
  }

  // 4. Size band: the long tail we are looking for.
  if (mcap >= 5_000_000 && mcap <= 60_000_000) add(10, `$${(mcap / 1e6).toFixed(0)}M cap - long-tail sweet spot`);
  else if (mcap < 2_000_000) {
    add(-10, "sub-$2M cap - microcap risk");
    sig.flags.push("microcap");
  }

  // 5. Drawdown context: is this a recovery or a falling knife?
  if (ath !== null) {
    if (ath >= -80 && ath <= -30) add(8, `${ath.toFixed(0)}% from ATH - room above`);
    else if (ath < -95) add(-5, `${ath.toFixed(0)}% from ATH - structurally broken`);
  }

  // 6. One-hour spike check (pure noise filter).
  if (c1h !== null && Math.abs(c1h) > 12) {
    add(-6, `1h ${c1h >= 0 ? "+" : ""}${c1h.toFixed(1)}% - single-candle noise`);
    sig.flags.push("volatile");
  }

  sig.score = Math.max(0, Math.min(100, Math.round(score * 10) / 10));
  sig.turnover = Math.round(tr * 10000) / 10000;

  if (sig.score >= 60) sig.labels.push("high-conviction scan hit");
  else if (sig.score >= 40) sig.labels.push("worth watching");
  else sig.labels.push("noise");
  if (tr > 1.5) sig.labels.push("liquidity warning");
  return sig;
}

export function isLongTail(row) {
  const mcap = num(row.market_cap) ?? 0;
  const vol = num(row.total_volume) ?? 0;
  return mcap >= MIN_MARKET_CAP && mcap <= MAX_MARKET_CAP && vol >= MIN_VOLUME;
}

export function buildRadar(rows, topN = 12) {
  const candidates = rows.filter(isLongTail);
  const scored = candidates.map(scoreRow).sort((a, b) => b.score - a.score);

  const moves = candidates
    .map((r) => r.price_change_percentage_24h_in_currency)
    .filter((m) => typeof m === "number" && Number.isFinite(m));
  const up = moves.filter((m) => m > 0).length;
  const sorted = [...moves].sort((a, b) => a - b);
  const median = sorted.length
    ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2)
    : 0;

  return {
    digest: {
      universe: rows.length,
      long_tail_candidates: candidates.length,
      advancers: up,
      decliners: moves.length - up,
      median_change_24h: Math.round(median * 100) / 100,
      breadth: moves.length ? Math.round((up / moves.length) * 1000) / 1000 : 0,
    },
    signals: scored.slice(0, topN),
    noise: scored.slice(topN, topN * 3),
  };
}
