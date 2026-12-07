"""Minimal CoinGecko API client.

Uses the public v3 API. A demo/pro key can be supplied through the
COINGECKO_API_KEY environment variable; when present it is sent as the
x-cg-demo-api-key header, which is how the free Analyst plan given to Long Tail
hackathon builders is used.

CoinGecko's keyless tier is rate limited per IP, so this client is deliberately
frugal: responses are cached in memory *and* on disk, pages are fetched with a
pause between them, and a 429 waits instead of hammering the endpoint.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx

BASE = "https://api.coingecko.com/api/v3"
API_KEY = os.environ.get("COINGECKO_API_KEY", "").strip()
CACHE_DIR = Path(os.environ.get("SCOUT_CACHE_DIR", Path(__file__).parent.parent / ".cache"))
MEM_TTL = 900.0          # 15 minutes
DISK_TTL = 6 * 3600.0    # keep a stale copy for demos / outages

_MEM: dict[str, tuple[float, Any]] = {}


class CoinGeckoError(RuntimeError):
    pass


def _headers() -> dict[str, str]:
    h = {"accept": "application/json", "user-agent": "longtail-scout/0.1"}
    if API_KEY:
        h["x-cg-demo-api-key"] = API_KEY
    return h


def _key(path: str, params: dict[str, Any] | None) -> str:
    raw = path + "?" + "&".join(f"{k}={v}" for k, v in sorted((params or {}).items()))
    return "".join(c if c.isalnum() else "_" for c in raw)[:150]


def _disk_read(key: str) -> tuple[float, Any] | None:
    f = CACHE_DIR / f"{key}.json"
    if not f.exists():
        return None
    try:
        blob = json.loads(f.read_text())
        return float(blob["at"]), blob["data"]
    except Exception:  # noqa: BLE001 - a broken cache file is just a miss
        return None


def _disk_write(key: str, data: Any) -> None:
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        (CACHE_DIR / f"{key}.json").write_text(json.dumps({"at": time.time(), "data": data}))
    except Exception:  # noqa: BLE001 - caching is best effort
        pass


async def _get(path: str, params: dict[str, Any] | None = None,
               ttl: float = MEM_TTL, allow_stale: bool = True) -> Any:
    key = _key(path, params)
    now = time.time()

    hit = _MEM.get(key)
    if hit and now - hit[0] < ttl:
        return hit[1]

    disk = _disk_read(key)
    if disk and now - disk[0] < ttl:
        _MEM[key] = disk
        return disk[1]

    async with httpx.AsyncClient(timeout=35.0, headers=_headers()) as client:
        for attempt in range(3):
            r = await client.get(f"{BASE}{path}", params=params)
            if r.status_code == 200:
                data = r.json()
                _MEM[key] = (time.time(), data)
                _disk_write(key, data)
                return data
            if r.status_code == 429:
                # One respectful wait: the limit usually clears within a minute.
                if attempt < 2:
                    await asyncio.sleep(45 + attempt * 30)
                    continue
            if r.status_code >= 500 and attempt < 2:
                await asyncio.sleep(3 + attempt * 3)
                continue
            break

    if allow_stale and disk and now - disk[0] < DISK_TTL:
        _MEM[key] = disk
        return disk[1]
    raise CoinGeckoError(f"GET {path} failed (rate limited or unavailable)")


async def markets(category: str = "solana-ecosystem", pages: int = 2,
                  per_page: int = 250, pause: float = 12.0) -> list[dict]:
    """Market rows for a category, flattened across pages."""
    rows: list[dict] = []
    for page in range(1, pages + 1):
        if page > 1:
            await asyncio.sleep(pause)  # stay inside the free tier
        chunk = await _get(
            "/coins/markets",
            {
                "vs_currency": "usd",
                "category": category,
                "order": "market_cap_desc",
                "per_page": per_page,
                "page": page,
                "price_change_percentage": "1h,24h,7d,30d",
            },
        )
        if not isinstance(chunk, list) or not chunk:
            break
        rows.extend(chunk)
        if len(chunk) < per_page:
            break
    return rows


async def coin_detail(coin_id: str) -> dict:
    return await _get(
        f"/coins/{coin_id}",
        {
            "localization": "false",
            "tickers": "false",
            "market_data": "true",
            "community_data": "true",
            "developer_data": "false",
            "sparkline": "true",
        },
        ttl=1800,
    )


async def trending() -> dict:
    return await _get("/search/trending", ttl=1800)


async def global_data() -> dict:
    return await _get("/global", ttl=1800)
