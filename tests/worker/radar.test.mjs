import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreRow, isLongTail, buildRadar } from "../../worker/radar.js";
import { templateBrief } from "../../worker/brief.js";

const row = (over = {}) => ({
  id: "x",
  symbol: "x",
  name: "X",
  current_price: 1,
  market_cap: 10_000_000,
  total_volume: 1_000_000,
  price_change_percentage_1h_in_currency: 0,
  price_change_percentage_24h_in_currency: 5,
  price_change_percentage_7d_in_currency: 20,
  price_change_percentage_30d_in_currency: 10,
  ath_change_percentage: -50,
  ...over,
});

test("long-tail filter bounds", () => {
  assert.equal(isLongTail(row()), true);
  assert.equal(isLongTail(row({ market_cap: 500_000 })), false);
  assert.equal(isLongTail(row({ market_cap: 500_000_000 })), false);
  assert.equal(isLongTail(row({ total_volume: 1_000 })), false);
});

test("clean uptrend scores high and explains itself", () => {
  const sig = scoreRow(row());
  assert.ok(sig.score >= 60);
  assert.ok(sig.parts.some((p) => p.reason.includes("controlled uptrend")));
});

test("parabolic move is penalised", () => {
  const hot = scoreRow(row({ price_change_percentage_7d_in_currency: 200 }));
  const calm = scoreRow(row({ price_change_percentage_7d_in_currency: 30 }));
  assert.ok(hot.score < calm.score);
  assert.ok(hot.parts.some((p) => p.points < 0 && p.reason.includes("parabolic")));
});

test("thin liquidity and wash trading are flagged", () => {
  assert.ok(scoreRow(row({ total_volume: 10_000, market_cap: 50_000_000 })).flags.includes("thin liquidity"));
  assert.ok(
    scoreRow(row({ total_volume: 20_000_000, market_cap: 10_000_000 })).flags.includes("possible wash trading")
  );
});

test("downtrend scores low", () => {
  const sig = scoreRow(
    row({ price_change_percentage_7d_in_currency: -40, price_change_percentage_24h_in_currency: -5 })
  );
  assert.ok(sig.score < 40);
});

test("radar digests and sorts the snapshot", () => {
  const snap = JSON.parse(readFileSync(new URL("../../worker/snapshot.json", import.meta.url), "utf8"));
  const out = buildRadar(snap.rows, 5);
  assert.equal(out.digest.universe, snap.rows.length);
  assert.ok(out.digest.long_tail_candidates > 100);
  assert.equal(out.signals.length, 5);
  for (let i = 1; i < out.signals.length; i++) {
    assert.ok(out.signals[i - 1].score >= out.signals[i].score);
  }
});

test("brief only states facts from the signal", () => {
  const sig = scoreRow(row());
  const { brief, model } = templateBrief(sig);
  assert.ok(brief.includes("X (X)"));
  assert.ok(brief.includes("78/100"));
  assert.ok(brief.includes("Not investment advice"));
  assert.match(model, /template/);
});
