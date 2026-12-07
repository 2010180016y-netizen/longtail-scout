"""Solana on-chain checks - the part a price screener cannot tell you.

A long-tail token can look perfect on CoinGecko and still be a rug: the deployer
keeps mint authority, can freeze holders, or one wallet holds most of the supply.
These three facts are readable from a public RPC with no wallet and no signing,
so the scout checks them before it calls a token interesting.
"""
from __future__ import annotations

import asyncio

import httpx

RPCS = [
    "https://solana-rpc.publicnode.com",
    "https://api.mainnet-beta.solana.com",
]


async def _rpc(client: httpx.AsyncClient, method: str, params: list) -> dict:
    last: Exception | None = None
    for attempt, url in enumerate(RPCS + RPCS):
        try:
            r = await client.post(url, json={"jsonrpc": "2.0", "id": 1,
                                             "method": method, "params": params})
            if r.status_code == 429:
                await asyncio.sleep(1.5 * (attempt + 1))
                last = RuntimeError("429 from " + url)
                continue
            r.raise_for_status()
            body = r.json()
            if "error" in body:
                raise RuntimeError(body["error"].get("message", "rpc error"))
            return body.get("result") or {}
        except Exception as exc:  # noqa: BLE001 - rotate to the next endpoint
            last = exc
    raise RuntimeError(f"rpc {method} failed: {last}")


async def mint_risk(mint: str) -> dict:
    """Return supply, authority flags and top-holder concentration for a mint."""
    async with httpx.AsyncClient(timeout=25.0) as client:
        info = await _rpc(client, "getAccountInfo", [mint, {"encoding": "jsonParsed"}])
        parsed = (((info or {}).get("value") or {}).get("data") or {}).get("parsed") or {}
        pinfo = parsed.get("info") or {}

        supply = float(pinfo.get("supply") or 0)
        decimals = int(pinfo.get("decimals") or 0)
        mint_authority = pinfo.get("mintAuthority")
        freeze_authority = pinfo.get("freezeAuthority")

        amounts: list[float] = []
        holders_error = None
        try:
            holders = await _rpc(client, "getTokenLargestAccounts", [mint])
            top = (holders or {}).get("value") or []
            amounts = sorted((float(h.get("amount") or 0) for h in top), reverse=True)
        except Exception as exc:  # noqa: BLE001 - holder data is a bonus, not a requirement
            holders_error = str(exc)
        top10 = sum(amounts[:10])
        top10_pct = (top10 / supply * 100.0) if supply else None
        largest_pct = (amounts[0] / supply * 100.0) if (supply and amounts) else None

    flags: list[str] = []
    if mint_authority:
        flags.append("mint authority live (check whether it is an issuer/program)")
    if freeze_authority:
        flags.append("freeze authority live (holders can be frozen)")
    if top10_pct is not None and top10_pct > 60:
        flags.append(f"top-10 wallets hold {top10_pct:.0f}%")
    if largest_pct is not None and largest_pct > 25:
        flags.append(f"largest wallet holds {largest_pct:.0f}%")

    return {
        "mint": mint,
        "supply": supply / (10 ** decimals) if decimals else supply,
        "decimals": decimals,
        "mint_authority": mint_authority,
        "freeze_authority": freeze_authority,
        "top10_holder_pct": round(top10_pct, 1) if top10_pct is not None else None,
        "largest_holder_pct": round(largest_pct, 1) if largest_pct is not None else None,
        "holders_available": bool(amounts),
        "holders_error": holders_error,
        "flags": flags,
        "checked": True,
    }
