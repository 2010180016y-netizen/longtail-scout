#!/usr/bin/env python3
"""Build the static edition of the dashboard into docs/ (GitHub Pages).

The Worker version calls /api/*. Pages has no Worker, so the same scoring engine
is copied next to the page and the browser calls CoinGecko and the Solana RPC
directly. One source of truth: worker/radar.js, worker/brief.js, worker/solana.js.
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
WORKER = ROOT / "worker"
OUT = ROOT / "docs"

COPIES = {
    WEB / "index.html": OUT / "index.html",
    WEB / "styles.css": OUT / "styles.css",
    WEB / "app.js": OUT / "app.js",
    ROOT / "scripts" / "static_engine.js": OUT / "static_engine.js",
    WORKER / "radar.js": OUT / "radar.js",
    WORKER / "brief.js": OUT / "brief.js",
    WORKER / "solana.js": OUT / "solana_rpc.js",
    WORKER / "snapshot.json": OUT / "snapshot.json",
}


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for src, dst in COPIES.items():
        if not src.exists():
            raise SystemExit(f"missing {src}")
        shutil.copyfile(src, dst)
        print(f"{src.relative_to(ROOT)} -> {dst.relative_to(ROOT)}")
    # GitHub Pages should serve the app at the folder root.
    (OUT / ".nojekyll").write_text("")


if __name__ == "__main__":
    main()
