# Long Tail — entry plan and submission record (2026-12-07)

## The competition

| | |
|---|---|
| Name | Long Tail: a Coingecko API Hackathon on Solana (Coingecko × Superteam) |
| Page | https://superteam.fun/earn/hackathon/long-tail |
| Build window | 1–15 Dec 2026 · **results 22 Dec** |
| Deadline (verified) | **15 December 2026, 23:59 UTC** = 16 Dec 08:59 KST (page countdown 8d 9h 39m at 7 Dec 23:20 KST) |
| Prize pool | $125,000+ = $31,250 in USDC + Coingecko API plans ($90,432) + 8 Seeker phones |
| Structure | 5 tracks, **5 winners per track** (25 winners) |
| Per-track pool | $27,310 USDC × 4 tracks, $16,442 for the Seeker track; track 1st = $3,000 + Lite plan, 2nd $2,000, 3rd $1,250, 4th–5th API plan |
| Cost | none; every registered builder gets a free Coingecko **Analyst** plan through 31 Dec 2026 |
| API access registration | Tally form `https://tally.so/r/4arjxO` (not the project submission) |
| Project submission | **Superteam Earn** listing page → Submit Now (needs an Earn account) |

## Tracks (verified labels)

1. Analytics, Data & Media with Coingecko Data — $27,310
2. **AI Agents with Coingecko Data — $27,310 ← this entry**
3. Consumer Apps with Coingecko Data — $27,310
4. Trading & Financial Markets with Coingecko Data — $27,310
5. Seeker Mobile Apps with Coingecko Data — $16,442

## FAQ answers (read from the page, 7 Dec)

- **Can one project enter more than one track?** No. "Yes, with a different project
  in each. The same project can't go into two tracks." → this entry goes in **AI Agents
  only**.
- **Can I submit something built before?** "Only new work. Build from 1 December onwards,
  and if you extend an existing project, say in the README exactly what is new." → the
  README has a "What is new in this hackathon build" section; the repo's first commit is
  7 Dec 2026.
- **Who can take part?** Anyone, individuals or teams, worldwide (Korea included). AI
  tools are allowed, but the submission and the prize belong to the person.
- **What API access do I get?** Free Analyst plan (REST + WebSocket, no webhooks) until
  31 Dec 2026, claimed through the Tally form; every *registered builder* gets it.
- **Is there starter code?** Yes, per-track reference builds are provided.
- **Where do I get help?** Superteam Discord / Earn profile.

## The entry: Long Tail Scout

A screener for the part of the Solana market nobody screens, plus an agent that writes
the note. Built in `projects/longtail-scout`.

Why it fits the AI-agents track:
- the agent's deliverable is a decision, not a chart: every scan ends in a ranked list
  with a per-token brief;
- the score is fully auditable (`parts[]`: every point has a reason), so the LLM cannot
  invent facts — it only polishes wording;
- it adds **on-chain** verification (mint authority, freeze authority, top-10
  concentration) that price data alone cannot give — the difference between a screener
  and a rug filter.

## Submission package (built 7 Dec)

| Item | Value |
|---|---|
| Public repo (Apache-2.0) | https://github.com/2010180016y-netizen/longtail-scout |
| Live demo (GitHub Pages, browser-side engine) | https://2010180016y-netizen.github.io/longtail-scout/ |
| Live demo (Cloudflare Worker) | `worker/` + `wrangler.jsonc` ready; deploy blocked — dash.cloudflare.com login is behind a Turnstile challenge this session could not pass |
| Demo video (60 s, real screen recording) | `docs/demo.mp4` · https://2010180016y-netizen.github.io/longtail-scout/demo.mp4 |
| Payout wallet (Solana) | `6deVJ192CuU59Mw2fzjLwKmLcUjow5JhwVbr8DDSwLWf` |

## Registration status

- Tally API-access form: **blocked** — it requires the Superteam Earn profile URL (field ④),
  and Earn sign-up failed in this session ("Google sign-in failed", "error while validating
  your email"); needs a human sign-in or a retry later. Everything else in the form is
  ready (name Hoegi Kim, the hoiki0808 Gmail account, X @horizonly08, GitHub
  @2010180016y-netizen, Korea).
- Superteam Earn project submission: same account dependency; not started.

## Honest odds

5 winners per track. Track sizes observed on 7 Dec: AI Agents 191 submissions, Analytics
168, Trading 147, Consumer 132, Seeker 32. A strong entry in a 190-entry track is a
~2.6% shot at a per-track prize, paid after results on 22 Dec. This is a product bet.
