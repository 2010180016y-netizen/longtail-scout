import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server import radar  # noqa: E402


def row(**kw):
    base = {
        "id": "x", "symbol": "x", "name": "X", "current_price": 1.0,
        "market_cap": 10_000_000, "total_volume": 1_000_000,
        "price_change_percentage_1h_in_currency": 0.0,
        "price_change_percentage_24h_in_currency": 5.0,
        "price_change_percentage_7d_in_currency": 20.0,
        "price_change_percentage_30d_in_currency": 10.0,
        "ath_change_percentage": -50.0,
    }
    base.update(kw)
    return base


def test_long_tail_filter_bounds():
    assert radar.is_long_tail(row())
    assert not radar.is_long_tail(row(market_cap=500_000))
    assert not radar.is_long_tail(row(market_cap=500_000_000))
    assert not radar.is_long_tail(row(total_volume=1_000))


def test_clean_uptrend_scores_high():
    sig = radar.score_row(row())
    assert sig.score >= 60
    assert any("controlled uptrend" in p["reason"] for p in sig.parts)


def test_parabolic_move_is_penalised():
    hot = radar.score_row(row(price_change_percentage_7d_in_currency=200))
    calm = radar.score_row(row(price_change_percentage_7d_in_currency=30))
    assert hot.score < calm.score
    assert any(p["points"] < 0 and "parabolic" in p["reason"] for p in hot.parts)


def test_thin_liquidity_flagged():
    sig = radar.score_row(row(total_volume=10_000, market_cap=50_000_000))
    assert "thin liquidity" in sig.flags


def test_wash_trading_flagged():
    sig = radar.score_row(row(total_volume=20_000_000, market_cap=10_000_000))
    assert "possible wash trading" in sig.flags


def test_downtrend_scores_low():
    sig = radar.score_row(row(price_change_percentage_7d_in_currency=-40,
                              price_change_percentage_24h_in_currency=-5))
    assert sig.score < 40


def test_build_radar_sorts_and_digests():
    rows = [
        row(id="a", symbol="A"),                                     # strong
        row(id="b", symbol="B", price_change_percentage_7d_in_currency=-40,
            price_change_percentage_24h_in_currency=-8),             # weak
        row(id="c", symbol="C", market_cap=900_000_000),             # filtered out
    ]
    out = radar.build_radar(rows, top_n=2)
    assert out["digest"]["universe"] == 3
    assert out["digest"]["long_tail_candidates"] == 2
    assert out["signals"][0]["coin_id"] == "a"
    assert out["signals"][0]["score"] >= out["signals"][1]["score"]
