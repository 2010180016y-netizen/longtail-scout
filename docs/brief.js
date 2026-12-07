// The agent's writing layer, deterministic edition.
//
// The brief is assembled from the signal's own components so the narrative can
// never claim something the numbers do not support. On the edge Worker there is
// no LLM call: the template *is* the agent output, and every sentence below is
// traceable to a field above it.

const fmtMoney = (v) => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
};

const sign = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;

export function templateBrief(sig) {
  const name = sig.name;
  const sym = sig.symbol;
  const score = sig.score;
  const c24 = sig.change_24h ?? 0;
  const c7 = sig.change_7d ?? 0;
  const tr = sig.market_cap ? sig.volume_24h / sig.market_cap : 0;

  let stance;
  if (score >= 60) stance = "This is the kind of setup the radar exists to surface.";
  else if (score >= 40) stance = "It is worth a look, not a position.";
  else stance = "The numbers do not support attention yet.";

  const lines = [
    `${name} (${sym}) scores ${score.toFixed(0)}/100 on today's long-tail scan. ` +
      `${sig.price < 1 ? "$" + sig.price.toPrecision(3) : "$" + sig.price.toFixed(2)} per token, ` +
      `${fmtMoney(sig.market_cap)} cap, ${fmtMoney(sig.volume_24h)} traded in 24h ` +
      `(${(tr * 100).toFixed(1)}% of cap).`,
    `24h ${sign(c24)}% / 7d ${sign(c7)}%. ${stance}`,
  ];

  const top = [...(sig.parts ?? [])]
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    .slice(0, 4);
  lines.push(
    "What moved the score: " +
      top.map((p) => `${p.reason} (${p.points > 0 ? "+" : ""}${p.points.toFixed(0)})`).join("; ") +
      "."
  );

  const oc = sig.onchain ?? {};
  if (oc.checked) {
    const parts = [
      oc.mint_authority ? "mint authority still live" : "mint authority revoked",
      oc.freeze_authority ? "freeze authority still live" : "freeze authority revoked",
    ];
    if (oc.top10_holder_pct != null && oc.holders_available) {
      parts.push(`top-10 wallets hold ${oc.top10_holder_pct}%`);
    }
    lines.push("On-chain: " + parts.join(", ") + ".");
  } else if (oc.mint) {
    lines.push("On-chain: mint found but the RPC check did not complete.");
  }

  if (sig.flags?.length) lines.push("Risk flags: " + sig.flags.join(", ") + ".");
  lines.push("Not investment advice. Verify contracts and liquidity before acting.");

  return { brief: lines.join("\n\n"), model: "deterministic template (no invented numbers)" };
}
