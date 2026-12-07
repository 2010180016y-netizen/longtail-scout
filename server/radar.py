"""The scoring engine.

Everything here is deterministic and explainable: every point a token earns or
loses is a named component with a human-readable reason. That is the point of
the product - a trader should be able to audit why the agent liked a token
instead of trusting a black box.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from statistics import median
from typing import Any

# A "long tail" token: outside the top of the market, but still liquid enough
# that a retail trader could realistically act on it.
MIN_MARKET_CAP = 1_000_000
MAX_MARKET_CAP = 150_000_000
MIN_VOLUME = 50_000


@dataclass
class Signal:
    coin_id: str
    symbol: str
    name: str
    price: float
    market_cap: float
    volume_24h: float
    change_1h: float | None
    change_24h: float | None
    change_7d: float | None
    change_30d: float | None
    ath_change: float | None
    image: str | None
    score: float = 0.0
    parts: list[dict] = field(default_factory=list)
    flags: list[str] = field(default_factory=list)
    labels: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


def _num(v: Any) -> float | None:
    return float(v) if isinstance(v, (int, float)) else None


def turnover_ratio(volume: float, market_cap: float) -> float:
    """24h volume over market cap. Under 0.5% is illiquid; above 200% is a
    red flag for wash trading more often than it is a real breakout."""
    if market_cap <= 0:
        return 0.0
    return volume / market_cap


def score_row(row: dict) -> Signal:
    price = _num(row.get("current_price")) or 0.0
    mcap = _num(row.get("market_cap")) or 0.0
    vol = _num(row.get("total_volume")) or 0.0
    c1h = _num(row.get("price_change_percentage_1h_in_currency"))
    c24 = _num(row.get("price_change_percentage_24h_in_currency"))
    c7d = _num(row.get("price_change_percentage_7d_in_currency"))
    c30d = _num(row.get("price_change_percentage_30d_in_currency"))
    ath = _num(row.get("ath_change_percentage"))

    sig = Signal(
        coin_id=row.get("id", ""),
        symbol=(row.get("symbol") or "").upper(),
        name=row.get("name") or "",
        price=price,
        market_cap=mcap,
        volume_24h=vol,
        change_1h=c1h,
        change_24h=c24,
        change_7d=c7d,
        change_30d=c30d,
        ath_change=ath,
        image=row.get("image"),
    )

    score = 0.0

    def add(points: float, reason: str) -> None:
        nonlocal score
        score += points
        sig.parts.append({"points": round(points, 1), "reason": reason})

    # 1. Seven-day momentum (the trend we actually care about).
    if c7d is not None:
        if 5 <= c7d <= 60:
            add(25, f"7d +{c7d:.1f}% - controlled uptrend")
        elif 60 < c7d <= 120:
            add(12, f"7d +{c7d:.1f}% - strong but already extended")
        elif c7d > 120:
            add(-10, f"7d +{c7d:.1f}% - parabolic, late entry risk")
        elif -15 <= c7d < 5:
            add(6, f"7d {c7d:+.1f}% - basing")
        else:
            add(-12, f"7d {c7d:+.1f}% - downtrend")

    # 2. Short-term confirmation: 24h agrees with 7d.
    if c24 is not None and c7d is not None:
        if c24 > 0 and c7d > 0:
            add(15, f"24h {c24:+.1f}% confirms the weekly trend")
        elif c24 > 15 and c7d < 0:
            add(-8, f"24h {c24:+.1f}% bounce inside a falling week")

    # 3. Liquidity reality check.
    tr = turnover_ratio(vol, mcap)
    if 0.03 <= tr <= 0.60:
        add(20, f"turnover {tr:.0%} of cap - real two-way market")
    elif tr < 0.01:
        add(-15, f"turnover {tr:.1%} of cap - hard to exit")
        sig.flags.append("thin liquidity")
    elif tr > 1.5:
        add(-10, f"turnover {tr:.0%} of cap - volume looks manufactured")
        sig.flags.append("possible wash trading")

    # 4. Size band: the long tail we are looking for.
    if 5_000_000 <= mcap <= 60_000_000:
        add(10, f"${mcap/1e6:.0f}M cap - long-tail sweet spot")
    elif mcap < 2_000_000:
        add(-10, "sub-$2M cap - microcap risk")
        sig.flags.append("microcap")

    # 5. Drawdown context: is this a recovery or a falling knife?
    if ath is not None:
        if -80 <= ath <= -30:
            add(8, f"{ath:.0f}% from ATH - room above")
        elif ath < -95:
            add(-5, f"{ath:.0f}% from ATH - structurally broken")

    # 6. One-hour spike check (pure noise filter).
    if c1h is not None and abs(c1h) > 12:
        add(-6, f"1h {c1h:+.1f}% - single-candle noise")
        sig.flags.append("volatile")

    sig.score = max(0.0, min(100.0, round(score, 1)))

    if sig.score >= 60:
        sig.labels.append("high-conviction scan hit")
    elif sig.score >= 40:
        sig.labels.append("worth watching")
    else:
        sig.labels.append("noise")
    if tr > 1.5:
        sig.labels.append("liquidity warning")
    return sig


def is_long_tail(row: dict) -> bool:
    mcap = _num(row.get("market_cap")) or 0.0
    vol = _num(row.get("total_volume")) or 0.0
    return MIN_MARKET_CAP <= mcap <= MAX_MARKET_CAP and vol >= MIN_VOLUME


def build_radar(rows: list[dict], top_n: int = 12) -> dict:
    candidates = [r for r in rows if is_long_tail(r)]
    scored = [score_row(r) for r in candidates]
    scored.sort(key=lambda s: s.score, reverse=True)

    moves = [r.get("price_change_percentage_24h_in_currency") for r in candidates
             if isinstance(r.get("price_change_percentage_24h_in_currency"), (int, float))]
    up = sum(1 for m in moves if m > 0)

    digest = {
        "universe": len(rows),
        "long_tail_candidates": len(candidates),
        "advancers": up,
        "decliners": len(moves) - up,
        "median_change_24h": round(median(moves), 2) if moves else 0.0,
        "breadth": round(up / len(moves), 3) if moves else 0.0,
    }
    return {
        "digest": digest,
        "signals": [s.to_dict() for s in scored[:top_n]],
        "noise": [s.to_dict() for s in scored[top_n:top_n * 3]],
    }
