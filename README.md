# Long Tail Scout

An agent that screens the part of the market nobody screens: Solana tokens in the
**long tail** — outside the top of the cap table, but liquid enough to matter.

CoinGecko already indexes 21,000+ coins and 51M+ tokens. Almost every app shows the
same top 100 and hides the rest, so price discovery in the tail happens by gossip.
Long Tail Scout runs a transparent scan over the Solana universe, ranks the tail with
an auditable score, and writes a short, risk-tagged brief for whatever it flags.

Every point in the score is a named component with a reason. Nothing is a black box,
and the brief can only say what the numbers say.

Built for **Long Tail: a Coingecko API Hackathon on Solana** (Coingecko API × Superteam,
1–15 December 2026), track **AI Agents with Coingecko Data**.

- Live demo: `https://2010180016y-netizen.github.io/longtail-scout/` (static edition — the same
  engine runs in the browser). The Cloudflare Worker edition in `worker/` serves the same
  API (`wrangler deploy`).
- Demo video (60 s, real screen recording): `https://2010180016y-netizen.github.io/longtail-scout/demo.mp4`
- Submitted project: `https://github.com/2010180016y-netizen/longtail-scout`

## What it does

| Layer | What it does |
|---|---|
| `server/coingecko.py` | CoinGecko v3 client. Caches in memory and on disk so the free tier is not hammered; supports `COINGECKO_API_KEY` (the hackathon Analyst plan). |
| `server/radar.py` | Long-tail filter (cap $1M–$150M, ≥$50k 24h volume) and the scoring engine: 7d momentum, 24h confirmation, turnover vs cap, size band, ATH drawdown, 1h noise. Emits `parts[]` (every reason) and `flags[]` (risk). |
| `server/brief.py` | Turns a signal into a research note. Deterministic by default; an LLM can polish wording but is only given the facts and may not add numbers. |
| `server/solana.py` | On-chain checks straight from a Solana RPC: mint authority, freeze authority, top-10 holder concentration. No wallet, no signing. |
| `server/app.py` | FastAPI: `/api/radar`, `/api/token/{id}`, `/api/brief/{id}`, `/api/digest`, `/health`. |
| `worker/` | The same engine at the edge: a single Cloudflare Worker that serves the dashboard (`web/`) plus `/api/radar`, `/api/token/{id}`, `/api/brief/{id}`, `/health`. Falls back to a dated snapshot when CoinGecko rate-limits. |
| `web/` | Single-page dashboard, no build step. Table + digest + per-token brief panel. |

## Run it

Local Python service:

```bash
pip install -r requirements.txt
uvicorn server.app:app --reload --port 8000
# open http://127.0.0.1:8000
```

Edge Worker (what the live demo runs):

```bash
npm install -g wrangler
wrangler dev            # http://127.0.0.1:8787
wrangler deploy         # publishes worker + web/ assets
```

Optional environment:

```bash
export COINGECKO_API_KEY=...     # demo/Analyst key; keyless works but is rate limited
export LLM_BASE_URL=https://...  # OpenAI-compatible endpoint for brief polishing
export LLM_API_KEY=...
export LLM_MODEL=...
```

The first scan takes a few seconds (two pages of 250 coins, with a pause between them
to stay inside CoinGecko's free-tier limit). Results are cached for 15 minutes.

## The score, in full

| Component | Points | Why |
|---|---|---|
| 7d between +5% and +60% | +25 | controlled uptrend |
| 7d between +60% and +120% | +12 | strong but extended |
| 7d above +120% | −10 | parabolic, late-entry risk |
| 7d between −15% and +5% | +6 | basing |
| 7d below −15% | −12 | downtrend |
| 24h > 0 and 7d > 0 | +15 | short-term confirms the week |
| 24h > +15% inside a falling week | −8 | dead-cat bounce |
| turnover 3%–60% of cap | +20 | real two-way market |
| turnover < 1% | −15 | hard to exit |
| turnover > 150% | −10 | volume looks manufactured |
| cap $5M–$60M | +10 | long-tail sweet spot |
| cap < $2M | −10 | microcap risk |
| 30–80% below ATH | +8 | room above |
| more than 95% below ATH | −5 | structurally broken |
| \|1h move\| > 12% | −6 | single-candle noise |

## Why on-chain checks matter here

A long-tail token can look perfect on a price screen and still be a rug. Three facts decide
most of that risk, and all three are readable from a public RPC without a wallet: does the
deployer still hold **mint authority** (supply can be inflated), **freeze authority**
(holders can be frozen), and how much of the supply sits in the **top 10 wallets**. The
scout checks them for every token that has a Solana mint and folds them into the brief.

## What is new in this hackathon build

The whole repository is new work written inside the build window (first commit
7 December 2026); there is no pre-existing product underneath it. Specifically:

- **7 Dec** — scoring engine, long-tail filter, brief writer, Solana RPC checks, FastAPI
  service, dashboard.
- **7 Dec** — the edge port (`worker/`) and the dated-snapshot fallback, so the public
  demo URL keeps answering when the keyless CoinGecko tier rate-limits.
- Coingecko data is used throughout: `/coins/markets` for the scan, `/coins/{id}` for the
  per-token brief, and the coin's Solana mint to drive the on-chain check.

## Tests

```bash
pytest -q                 # scoring engine (Python)
node --test tests/worker/radar.test.mjs   # same cases against the edge port (Node 22)
```

## Limits, stated plainly

- It is a screener, not a buy signal. It has no order flow, no holder distribution and
  no contract-level checks; the flags exist to say so.
- CoinGecko's keyless tier rate-limits by IP. The client waits and falls back to a cached
  snapshot rather than pretending the data is live.
- Top-10 holder concentration comes from `getTokenLargestAccounts`, which public RPCs treat
  as an indexed call: publicnode wants a personal token for it and mainnet-beta rate-limits
  it. Mint and freeze authority are always read; when the holder call is refused the panel
  says so instead of showing a number it does not have.
- Not investment advice.

## License

Apache-2.0.
