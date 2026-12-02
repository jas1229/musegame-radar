[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar — radar-4

A make.fun entry for `token-radar-01` ("Build the best token launch radar",
$1,325 pool, 1st $1,000, free entry, deadline Dec 14, 2026 04:00 CST).

## What radar-4 changes from radar-3

Radar-3 priced every protocol as TVL x a category multiple (the log-median
market-cap / TVL ratio of live-token peers in the same category), times
hand-set growth, maturity and chain bonuses. Radar-4 tests that model on the
snapshot's own live-token protocols before trusting it — 5 folds, each model
fitted on four folds and scored on the fifth it never saw (128 live peers
with a recorded market cap above zero):

- The category multiple does not survive the test. A global median predicts
  held-out market caps about as well as the category version, and a shrunk
  category effect on top of a regression makes held-out error worse. With
  only 128 peers, most categories have one or two of them.
- The size effect does survive, and it is large: log(market cap) rises with
  log(TVL) with a slope of 0.52 (t = 5.4, 0.48–0.55 in every fold). A
  protocol 100x larger in TVL carries a multiple about 9x smaller.
- The hand-set bonuses do not survive. The fitted growth coefficient is
  negative in all five folds: a 7-day TVL spike trades at a lower multiple,
  as if the denominator jumped before the price caught up. It is halved
  because its standard error is wide. Age and chains are near zero as
  fitted terms, so they stay small instead of hand-set bonuses.

The model is a log-linear regression fitted by OLS on all 128 live peers:

```
log(mcap) = b0 + b1*(log(TVL) - 20) + b2*clamp(change_7d, -40, 40)/100
          + b3*log(age_days + 1) + b4*min(chains, 6)
multiple  = clamp(exp(log mcap) / TVL, 0.01, 2)
implied   = round(TVL * multiple)
```

Held-out median error: radar-4 x3.57 vs radar-3 x5.05 (mean squared log
error 4.51 vs 5.38). The dashboard prints the fitted coefficients, the
residual spread, and the full 5-fold table, plus a 50% interval on every row.

Top 10 by implied value: Steakhouse Financial $74.4M, Sentora Curator
$66.7M, Veda $61.0M, Gauntlet $47.9M, Nonce Capital $43.9M, USDD $41.0M,
Bittensor dTAO $33.1M, Defi Saver Asset Management $31.0M, RockawayX
$26.0M, b14g $25.7M. Eight of radar-3's top 10 names stay (Polymarket
International and OnRe drop out; Defi Saver Asset Management and b14g
enter), but values are ~10x smaller at the top — the fitted multiples are
0.02–0.15, not 0.44 from a single tiny peer.

## Dashboard

- Ten strongest picks as cards above the board, each opening its detail view.
- Sortable board (implied value, TVL, 7d growth, age, multiple), search,
  category filter, watchlist-only toggle, pre-token / live-token tabs.
- Per-row 50% interval under the implied value; detail view shows the full
  fitted breakdown and recomputes the row live.
- Model panel: the fitted formula, the held-out validation table, the
  plain-language reading of what the test says, and the descriptive
  live-ratio table by category (reference only — the model uses no category).
- Farm plans: 7 steps per row, category-specific action + weekly action +
  risk check + points-program check, each with cost and time.

## Layout

- `main.ts` — Node 22 entrypoint (standard library only). Reads
  `/input/snapshot.json`, writes `board.json`, `data.js`, `dashboard/`,
  `screenshots/`, `dossier.json`.
- `lib/model.ts` — the fitted model, the 5-fold validation, farm plans,
  board building.
- `dashboard/` — static page, no network: `index.html`, `app.css`, `app.js`.
- `vendor/makefun-board.ts` — the kit's library, byte for byte.
- `screenshots/` — board, detail view, filtered view (1440x900).

## Local verification

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json
python3 ../work/validate.py out ../kit/input/snapshot.json   # 6/6 gate rows
node ../work/check_dossier.mjs out                            # dossier_matches
python3 work/shot.py out                                     # screenshots + in-page recompute
```

Run twice to two output dirs: byte-identical (deterministic, as the grader
requires). The server is the only true grader; there is no numeric local
score for a judged bounty — the local evidence is the held-out table above
plus the gate replication.

## Status

LOCAL BUILD ONLY. Not submitted. Submitting needs the parent agent: a public
GitHub repo under jas1229 created after the competition opened, the changed
files, a fresh transcript bundle covering the sessions that built radar-4,
then `check`, then `submit` before Dec 14, 2026 04:00 CST. Do not claim any
prize without confirming Jasmine's F-1 tax-residency / OISS position first.
