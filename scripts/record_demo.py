#!/usr/bin/env python3
"""Record the Long Tail Scout demo against the live site.

This drives a real Chromium: the scan is the real CoinGecko scan, the row clicks
are real clicks, and the brief is generated on the page. A cursor dot and step
captions are injected so a viewer can follow the pointer.
"""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = os.environ.get("SCOUT_URL", "https://2010180016y-netizen.github.io/longtail-scout/")
OUT = Path(os.environ.get("SCOUT_VIDEO_DIR", "/workspace/.work/video"))
W, H = 1440, 900

INJECT = """
(() => {
  const install = () => {
  const style = document.createElement('style');
  style.textContent = `
   #demo-cursor{position:fixed;left:-40px;top:-40px;width:18px;height:18px;border-radius:50%;
     border:2px solid #c8ff4d;background:rgba(200,255,77,.25);pointer-events:none;z-index:99999;
     transform:translate(-50%,-50%);transition:width .12s,height .12s;box-shadow:0 0 18px rgba(200,255,77,.5)}
   #demo-cursor.click{width:30px;height:30px;background:rgba(200,255,77,.45)}
   #demo-caption{position:fixed;left:28px;bottom:64px;z-index:99998;pointer-events:none;
     font:600 15px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.02em;
     color:#0a0d06;background:#c8ff4d;padding:9px 16px;border-radius:3px;max-width:760px;
     opacity:0;transition:opacity .25s}
   #demo-caption.on{opacity:1}
   #demo-title{position:fixed;inset:0;z-index:99997;background:#07090c;color:#d7dee8;
     display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
     font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;transition:opacity .5s}
   #demo-title h2{margin:0;font-size:34px;letter-spacing:.16em;text-transform:uppercase}
   #demo-title p{margin:0;color:#6f7d90;font-size:14px;letter-spacing:.08em}
   #demo-title .dot{width:10px;height:10px;border-radius:50%;background:#c8ff4d;box-shadow:0 0 16px #c8ff4d}
   #demo-title.off{opacity:0;pointer-events:none}
  `;
  document.head.appendChild(style);
  const dot = document.createElement('div'); dot.id = 'demo-cursor';
  const cap = document.createElement('div'); cap.id = 'demo-caption';
  const title = document.createElement('div'); title.id = 'demo-title';
  title.innerHTML = '<div class="dot"></div><h2>Long Tail Scout</h2>' +
    '<p>Coingecko API x Superteam · Solana long tail · AI Agents track</p>' +
    '<p>500 tokens scanned · every point of the score has a reason</p>';
  document.documentElement.append(title);
  document.documentElement.append(dot, cap);
  addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', () => dot.classList.add('click'), true);
  addEventListener('mouseup', () => dot.classList.remove('click'), true);
  window.__cap = (t) => { cap.textContent = t; cap.classList.toggle('on', !!t); };
  window.__title = (off) => title.classList.toggle('off', off);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
"""


def caption(page, text):
    page.evaluate("(t) => window.__cap(t)", text)


def move(page, x, y, steps=22):
    page.mouse.move(x, y, steps=steps)
    time.sleep(0.35)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.glob("*.webm"):
        f.unlink()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--force-color-profile=srgb", "--font-render-hinting=none"])
        ctx = browser.new_context(
            viewport={"width": W, "height": H},
            record_video_dir=str(OUT),
            record_video_size={"width": W, "height": H},
            device_scale_factor=1,
        )
        page = ctx.new_page()
        page.add_init_script(INJECT)
        page.goto(URL, wait_until="load")
        page.evaluate("() => window.__title(false)")
        page.wait_for_function("document.querySelector('#d-universe').textContent !== '—'", timeout=90000)
        page.evaluate("() => { window.__title(true); window.__cap('500 Solana tokens scanned — 293 are in the long tail'); }")
        time.sleep(4.0)

        # 1. point at the scan button and the digest
        move(page, 1355, 35)
        caption(page, "1/5  One click rescans the whole Solana category through Coingecko /coins/markets")
        time.sleep(2.6)
        move(page, 700, 105)
        caption(page, "2/5  Digest first: universe, long-tail candidates, breadth, median 24h move")
        time.sleep(4.5)
        page.mouse.click(1355, 35)
        page.wait_for_function("document.querySelector('#scan').textContent === 'Run scan'", timeout=90000)
        time.sleep(1.2)
        caption(page, "Every scan is live — nothing here is a screenshot")
        time.sleep(2.6)

        # 2. walk the ranked rows
        rows = page.query_selector_all("#rows tr")
        caption(page, "Ranked by an auditable score: momentum, confirmation, turnover, size band, drawdown, noise")
        for i in range(0, min(6, len(rows))):
            box = rows[i].bounding_box()
            if box:
                move(page, box["x"] + 260, box["y"] + box["height"] / 2, steps=10)
                time.sleep(0.45)
        time.sleep(1.2)

        # 3. open the top signal
        box = rows[0].bounding_box()
        page.mouse.click(box["x"] + 60, box["y"] + box["height"] / 2)
        page.wait_for_function("document.querySelector('#p-body .brief') !== null", timeout=90000)
        caption(page, "3/5  Click a row: the score opens up — every point is a named component")
        move(page, 1180, 300)
        time.sleep(3.4)

        # 4. scroll the panel to the brief and on-chain block
        caption(page, "4/5  The agent brief is built from those same numbers — it may not invent facts")
        page.mouse.move(1200, 500)
        for _ in range(6):
            page.mouse.wheel(0, 220)
            time.sleep(0.35)
        time.sleep(2.4)
        caption(page, "5/5  On-chain check from a public Solana RPC: mint authority, freeze authority, top-10 holders")
        time.sleep(3.6)

        # 5. a second token with risk flags
        flagged = None
        for tr in rows:
            if tr.query_selector(".flag"):
                flagged = tr
                break
        target = flagged or (rows[3] if len(rows) > 3 else rows[0])
        box = target.bounding_box()
        move(page, box["x"] + 200, box["y"] + box["height"] / 2, steps=16)
        page.mouse.click(box["x"] + 60, box["y"] + box["height"] / 2)
        time.sleep(1.0)
        page.wait_for_function("document.querySelector('#p-body .brief') !== null", timeout=90000)
        caption(page, "Risk flags travel with the signal — thin liquidity, microcap, manufactured volume")
        time.sleep(3.6)

        # 6. closing shot
        page.mouse.wheel(0, -2000)
        move(page, 700, 600, steps=18)
        caption(page, "Long Tail Scout — screen the tokens nobody screens, with reasons you can audit")
        time.sleep(3.6)
        page.evaluate("() => window.__cap('')")
        page.evaluate("""() => {
          const t = document.querySelector('#demo-title');
          t.innerHTML = '<div class="dot"></div><h2>Long Tail Scout</h2>' +
            '<p>live &nbsp;2010180016y-netizen.github.io/longtail-scout</p>' +
            '<p>code &nbsp;github.com/2010180016y-netizen/longtail-scout</p>' +
            '<p>Coingecko API x Superteam &middot; Solana &middot; AI Agents track</p>';
          t.classList.remove('off');
        }""")
        time.sleep(6.0)

        video = page.video
        ctx.close()
        browser.close()
        path = video.path() if video else None
        print("recorded:", path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
