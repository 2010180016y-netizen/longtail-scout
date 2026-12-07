const $ = (id) => document.getElementById(id);
const fmtUsd = (v) => {
  if (v == null) return "—";
  if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(1) + "M";
  return "$" + v.toLocaleString(undefined, { maximumFractionDigits: 0 });
};
const pct = (v) => (v == null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(1) + "%");
const cls = (v) => (v == null ? "" : v >= 0 ? "up" : "down");
const price = (v) => {
  if (v == null) return "—";
  if (v >= 1) return "$" + v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return "$" + v.toPrecision(3);
};
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let current = null;

function renderDigest(d) {
  $("d-universe").textContent = d.universe;
  $("d-cand").textContent = d.long_tail_candidates;
  $("d-adv").textContent = d.advancers + " / " + d.decliners;
  $("d-med").textContent = pct(d.median_change_24h);
  $("d-med").className = cls(d.median_change_24h);
  $("d-breadth").textContent = Math.round(d.breadth * 100) + "%";
}

function renderRows(signals) {
  const body = $("rows");
  body.innerHTML = "";
  if (!signals.length) {
    body.innerHTML =
      '<tr><td colspan="9" class="empty">No long-tail candidates passed the liquidity filter.</td></tr>';
    return;
  }
  signals.forEach((s, i) => {
    const tr = document.createElement("tr");
    const tr5 = ((s.volume_24h / (s.market_cap || 1)) * 100).toFixed(1) + "%";
    tr.innerHTML = `
      <td class="num muted">${i + 1}</td>
      <td><span class="sym">${esc(s.symbol)}</span><span class="nm">${esc(s.name)}</span></td>
      <td class="num"><span class="score"><span class="bar"><i style="width:${s.score}%"></i></span>${s.score.toFixed(0)}</span></td>
      <td class="num">${price(s.price)}</td>
      <td class="num ${cls(s.change_24h)}">${pct(s.change_24h)}</td>
      <td class="num ${cls(s.change_7d)}">${pct(s.change_7d)}</td>
      <td class="num">${fmtUsd(s.market_cap)}</td>
      <td class="num">${tr5}</td>
      <td>${(s.flags || []).map((f) => `<span class="flag">${esc(f)}</span>`).join("")}</td>`;
    tr.addEventListener("click", () => select(s, tr));
    body.appendChild(tr);
  });
}

function partsHtml(parts) {
  return (
    '<ul class="parts">' +
    parts
      .map((p) => {
        const neg = p.points < 0 ? "neg" : "";
        return `<li><span>${esc(p.reason)}</span><span class="pts ${neg}">${p.points > 0 ? "+" : ""}${p.points}</span></li>`;
      })
      .join("") +
    "</ul>"
  );
}

async function select(s, tr) {
  document.querySelectorAll("tbody tr.active").forEach((r) => r.classList.remove("active"));
  tr.classList.add("active");
  current = s;
  await selectDetail(s);
}

async function selectDetail(s) {
  $("p-title").textContent = s.name + " · " + s.symbol;
  $("p-score").textContent = s.score.toFixed(0);
  $("p-body").innerHTML =
    '<p class="muted" style="margin-bottom:8px">score components — every point has a reason</p>' +
    partsHtml(s.parts) +
    '<p class="muted">Writing the brief and checking the Solana mint…</p>';

  try {
    let j;
    try {
      const r = await fetch(`/api/brief/${s.coin_id}`, { method: "POST" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      j = await r.json();
    } catch (apiErr) {
      const engine = await loadEngine();
      j = await engine.briefStatic(s.coin_id, s);
    }
    const sig = j.signal || s;
    const oc = sig.onchain || {};
    let ocHtml = "";
    if (oc.checked) {
      const row = (label, val, extra) =>
        `<li><span>${label}</span><span class="pts ${val ? "neg" : ""}">${extra ?? (val ? "live" : "revoked")}</span></li>`;
      ocHtml =
        `<p class="muted" style="margin-top:16px">Solana mint ${
          oc.mint ? esc(oc.mint.slice(0, 6) + "…" + oc.mint.slice(-4)) : "—"
        } · read from a public RPC, no wallet</p><ul class="parts">` +
        row("mint authority", !!oc.mint_authority) +
        row("freeze authority", !!oc.freeze_authority) +
        (oc.holders_available && oc.top10_holder_pct != null
          ? `<li><span>top-10 holders</span><span class="pts">${oc.top10_holder_pct}%</span></li>`
          : `<li><span>top-10 holders</span><span class="pts">public RPC does not index holders</span></li>`) +
        `</ul>`;
    } else if (oc.mint) {
      ocHtml = `<p class="muted" style="margin-top:16px">Solana mint found; RPC check did not complete (${esc(
        oc.note || "timeout"
      )}).</p>`;
    }
    $("p-body").innerHTML =
      '<p class="muted" style="margin-bottom:8px">score components — every point has a reason</p>' +
      partsHtml(sig.parts || s.parts) +
      `<div class="brief">${esc(j.brief)}</div>${ocHtml}
      <p class="muted" style="margin-top:14px">written by: ${esc(j.model)}</p>`;
  } catch (e) {
    $("p-body").innerHTML = '<p class="muted">Brief unavailable right now.</p>';
  }
}

async function scan() {
  const btn = $("scan");
  btn.disabled = true;
  btn.textContent = "scanning…";
  $("rows").innerHTML = '<tr><td colspan="9" class="empty">Scanning the Solana universe…</td></tr>';
  const started = performance.now();
  try {
    let j;
    try {
      const r = await fetch("/api/radar?top=12");
      if (!r.ok) throw new Error("HTTP " + r.status);
      j = await r.json();
    } catch (apiErr) {
      // Static hosting (GitHub Pages): no Worker behind the page, so the same
      // engine runs in the browser straight against CoinGecko.
      const engine = await loadEngine();
      j = await engine.scanStatic();
    }
    renderDigest(j.digest);
    renderRows(j.signals);
    const ms = Math.round(performance.now() - started);
    const asOf = j.as_of ? new Date(j.as_of).toLocaleString() : "—";
    $("meta").textContent =
      "source: " +
      j.source +
      " · " +
      j.mode +
      " · scanned " +
      j.digest.universe +
      " tokens in " +
      ms +
      "ms · data " +
      asOf;
    $("meta").className = j.mode === "live" ? "" : "warn";
  } catch (e) {
    $("rows").innerHTML = `<tr><td colspan="9" class="empty">Scan failed: ${esc(e.message)}</td></tr>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Run scan";
  }
}

$("scan").addEventListener("click", scan);
scan();

// --- static hosting path -------------------------------------------------
// When /api/* is not there (GitHub Pages), the same engine runs in the browser.
let enginePromise = null;
function loadEngine() {
  enginePromise ||= import("./static_engine.js");
  return enginePromise;
}
