"""The agent's writing layer.

The brief is built from the signal's own components, so the narrative can never
claim something the numbers do not support. An LLM can polish the wording, but
it is given the facts and is not allowed to add new ones; when no key is
configured the template output is used as-is.
"""
from __future__ import annotations

import json
import os
from typing import Any

import httpx

LLM_BASE = os.environ.get("LLM_BASE_URL", "").rstrip("/")
LLM_KEY = os.environ.get("LLM_API_KEY", "")
LLM_MODEL = os.environ.get("LLM_MODEL", "qwen3.8-27b-uncensored:free")


def _fmt_money(v: float) -> str:
    if v >= 1e9:
        return f"${v/1e9:.2f}B"
    if v >= 1e6:
        return f"${v/1e6:.1f}M"
    return f"${v:,.0f}"


def template_brief(sig: dict) -> dict:
    name = sig["name"]
    sym = sig["symbol"]
    score = sig["score"]
    c24 = sig.get("change_24h") or 0.0
    c7 = sig.get("change_7d") or 0.0
    tr = (sig["volume_24h"] / sig["market_cap"]) if sig["market_cap"] else 0.0

    if score >= 60:
        stance = "This is the kind of setup the radar exists to surface."
    elif score >= 40:
        stance = "It is worth a look, not a position."
    else:
        stance = "The numbers do not support attention yet."

    lines = [
        f"{name} ({sym}) scores {score:.0f}/100 on today's long-tail scan. "
        f"${sig['price']:.6g} per token, {_fmt_money(sig['market_cap'])} cap, "
        f"{_fmt_money(sig['volume_24h'])} traded in 24h ({tr:.1%} of cap).",
        f"24h {c24:+.1f}% / 7d {c7:+.1f}%. {stance}",
    ]
    top = sorted(sig.get("parts", []), key=lambda p: abs(p["points"]), reverse=True)[:4]
    lines.append("What moved the score: " + "; ".join(
        f"{p['reason']} ({p['points']:+.0f})" for p in top) + ".")
    oc = sig.get("onchain") or {}
    if oc.get("checked"):
        parts = []
        parts.append("mint authority revoked" if not oc.get("mint_authority")
                     else "mint authority still live")
        parts.append("freeze authority revoked" if not oc.get("freeze_authority")
                     else "freeze authority still live")
        if oc.get("top10_holder_pct") is not None and oc.get("holders_available"):
            parts.append(f"top-10 wallets hold {oc['top10_holder_pct']}%")
        lines.append("On-chain: " + ", ".join(parts) + ".")
    elif oc.get("mint"):
        lines.append("On-chain: mint found but the RPC check did not complete.")

    if sig.get("flags"):
        lines.append("Risk flags: " + ", ".join(sig["flags"]) + ".")
    lines.append("Not investment advice. Verify contracts and liquidity before acting.")
    return {"brief": "\n\n".join(lines), "model": "template"}


async def llm_polish(sig: dict, base: dict) -> dict:
    """Optional: let an LLM tighten the wording without inventing facts."""
    if not (LLM_BASE and LLM_KEY):
        return base
    facts = {
        "name": sig["name"], "symbol": sig["symbol"], "score": sig["score"],
        "price": sig["price"], "market_cap": sig["market_cap"],
        "volume_24h": sig["volume_24h"], "change_24h": sig["change_24h"],
        "change_7d": sig["change_7d"], "flags": sig.get("flags", []),
        "components": [p["reason"] for p in sig.get("parts", [])],
    }
    prompt = (
        "Rewrite this token research note in at most 90 words, plain English, "
        "no hype, no price predictions, no invented numbers. Keep the risk flags.\n\n"
        f"FACTS: {json.dumps(facts)}\n\nNOTE: {base['brief']}"
    )
    try:
        async with httpx.AsyncClient(timeout=40.0) as client:
            r = await client.post(
                f"{LLM_BASE}/chat/completions",
                headers={"Authorization": f"Bearer {LLM_KEY}"},
                json={"model": LLM_MODEL, "max_tokens": 260,
                      "messages": [{"role": "user", "content": prompt}]},
            )
            r.raise_for_status()
            text = r.json()["choices"][0]["message"]["content"].strip()
        if not text:
            return base
        return {"brief": text + "\n\nNot investment advice.", "model": LLM_MODEL}
    except Exception:  # noqa: BLE001 - fall back to the template
        return base
