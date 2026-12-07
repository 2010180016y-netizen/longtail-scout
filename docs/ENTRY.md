# Long Tail — entry plan (2026-12-07)

## The competition

| | |
|---|---|
| Name | Long Tail: a Coingecko API Hackathon on Solana (Coingecko × Superteam) |
| Page | https://superteam.fun/earn/hackathon/long-tail |
| Build window | 1–15 Dec 2026 · **results 22 Dec** |
| Prize pool | $125,000+ = **$31,250 in USDC** + Coingecko API plans ($90,432) + 8 Seeker phones |
| Structure | 5 tracks, **5 winners per track** (25 winners) |
| Per-track pool | $27,310 USDC × 4 tracks, $16,442 for the Seeker track |
| Cost | none; every registered builder gets a free Coingecko **Analyst** plan |
| Registration | Tally form linked from the page (`https://tally.so/r/4arjxO`) |
| Contact | Superteam Discord / Earn profile |

## Tracks

1. Analytics, Data & Media with Coingecko Data — $27,310
2. **AI Agents with Coingecko Data — $27,310  ← primary**
3. **Consumer Apps with Coingecko Data — $27,310  ← secondary (same product)**
4. Trading & Financial Markets with Coingecko Data — $27,310
5. Seeker Mobile Apps with Coingecko Data — $16,442

## The entry: Long Tail Scout

A screener for the part of the Solana market nobody screens, plus an agent that
writes the note. Built in `projects/longtail-scout`.

Why it fits the AI-agents track:
- the agent's deliverable is a decision, not a chart: every scan ends in a ranked
  list with a per-token brief;
- the score is fully auditable (`parts[]`: every point has a reason), so the LLM
  cannot invent facts — it only polishes wording;
- it adds **on-chain** verification (mint authority, freeze authority, top-10
  concentration) that the price data alone cannot give, which is the difference
  between a screener and a rug filter.

## Submission checklist

- [ ] **Register** on the Tally form (needs the user's name + email — approval pending)
- [ ] Claim the free Coingecko Analyst key → `COINGECKO_API_KEY`
- [ ] Public GitHub repo (Apache-2.0) — push of `projects/longtail-scout`
- [ ] Live demo URL (Cloudflare Worker/Pages port of the FastAPI app)
- [ ] Demo video, 60–90 s, real screen recording (no slides-with-motion)
- [ ] Project description (one paragraph + one-line pitch)
- [ ] Payout wallet: Solana address on the Superteam profile

## Open questions to resolve at registration

- Can one project be entered in more than one track?
- May a project built inside the build window (Dec 7) be submitted? (FAQ mentions
  pre-built projects — read the answer before submitting)
- Exact submission format/deadline time on Dec 15 (UTC vs local)

## Honest odds

5 winners per track. Without a submission count for this hackathon we cannot state
odds; the comparable Superteam hackathons show 40–100+ entries per track, so a
strong entry is a ~5–10% shot at a prize, paid after results on Dec 22. This is a
*product* bet, not a 72-hour cash route.
