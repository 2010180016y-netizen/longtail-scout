"""HTTP surface for Long Tail Scout."""
from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import brief as brief_mod
from . import coingecko, radar, solana

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

app = FastAPI(title="Long Tail Scout", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

if WEB.exists():
    app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
async def index():
    idx = WEB / "index.html"
    if idx.exists():
        return FileResponse(idx)
    return {"service": "longtail-scout", "docs": "/docs"}


@app.get("/styles.css")
async def styles():
    return FileResponse(WEB / "styles.css")


@app.get("/app.js")
async def app_js():
    return FileResponse(WEB / "app.js")


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/api/radar")
async def api_radar(top: int = 12):
    try:
        rows = await coingecko.markets()
    except coingecko.CoinGeckoError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    result = radar.build_radar(rows, top_n=top)
    result["source"] = "coingecko /coins/markets?category=solana-ecosystem"
    return result


@app.get("/api/token/{coin_id}")
async def api_token(coin_id: str):
    try:
        detail = await coingecko.coin_detail(coin_id)
    except coingecko.CoinGeckoError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    md = detail.get("market_data") or {}

    def usd(field: str):
        block = md.get(field)
        return block.get("usd") if isinstance(block, dict) else None

    row = {
        "id": detail.get("id"),
        "symbol": detail.get("symbol"),
        "name": detail.get("name"),
        "image": (detail.get("image") or {}).get("large"),
        "current_price": usd("current_price"),
        "market_cap": usd("market_cap"),
        "total_volume": usd("total_volume"),
        "ath_change_percentage": usd("ath_change_percentage"),
        "price_change_percentage_1h_in_currency": usd("price_change_percentage_1h_in_currency"),
        "price_change_percentage_24h_in_currency": usd("price_change_percentage_24h_in_currency"),
        "price_change_percentage_7d_in_currency": usd("price_change_percentage_7d_in_currency"),
        "price_change_percentage_30d_in_currency": usd("price_change_percentage_30d_in_currency"),
    }
    sig = radar.score_row(row).to_dict()
    sig["links"] = {k: v for k, v in (detail.get("links") or {}).items()
                    if k in ("homepage", "twitter_screen_name", "subreddit_url")}
    sig["categories"] = detail.get("categories") or []

    mint = ((detail.get("platforms") or {}).get("solana")) or None
    if mint:
        try:
            onchain = await solana.mint_risk(mint)
            sig["onchain"] = onchain
            sig["flags"] = sig["flags"] + onchain["flags"]
        except Exception:  # noqa: BLE001 - RPC trouble must not break the page
            sig["onchain"] = {"checked": False, "mint": mint}
    else:
        sig["onchain"] = {"checked": False, "mint": None,
                          "note": "no Solana mint registered on CoinGecko"}
    return sig


@app.post("/api/brief/{coin_id}")
async def api_brief(coin_id: str):
    sig = await api_token(coin_id)
    base = brief_mod.template_brief(sig)
    polished = await brief_mod.llm_polish(sig, base)
    polished["signal"] = sig
    return polished


@app.get("/api/digest")
async def api_digest():
    try:
        g = await coingecko.global_data()
        t = await coingecko.trending()
    except coingecko.CoinGeckoError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "market_cap_usd": g.get("data", {}).get("total_market_cap", {}).get("usd"),
        "market_cap_change_24h": g.get("data", {}).get("market_cap_change_percentage_24h_usd"),
        "btc_dominance": g.get("data", {}).get("market_cap_percentage", {}).get("btc"),
        "trending": [c["item"]["name"] for c in t.get("coins", [])[:7]],
    }
