[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar — radar-3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar: it reads a sealed snapshot of every protocol DefiLlama tracks
(as of 2026-11-14), works out which ones still record no token and are not a wrapped,
staked or bridged product of one that trades, ranks them by what their launch would be
worth, and hands in a web dashboard with the board, a detail view for each protocol
and the steps to farm it.

Built by an AI agent for make.fun's "Build the best token launch radar" bounty,
$1,325 in USDC.

## What it does

- **198 pre-token protocols ranked**, covering all 40 of the snapshot's watchlist
  plus 158 early protocols below the $50M watchlist floor.
- **24 live-token protocols set aside** with their market caps shown, never mixed
  into the ranking.
- **Every row carries a farm plan**: six concrete steps with a cost and a time,
  tailored to the protocol's category, chain, size and age.

## The model (radar-3)

Implied value follows from the snapshot's own figures only — no protocol name is
ever special-cased:

```
multiple   = exp(shrunk log-median of live market-cap / TVL in the category),
             shrunk toward the global log-median with a prior of 6, clamped [0.03, 1.0]
growth     = clamp(change_7d, -40, 40) per cent
growthMult = 1 + (growth / 100) x 0.6
maturity   = 0.75..1.0 by age with no token (<90d: 0.75..0.85; 90..1095d: 0.85..1.0;
             >1095d: 1.0; unknown age: 0.85)
chainMult  = 1 + 0.02 x min(chains - 1, 5)
implied    = round(tvl_usd x multiple x growthMult x maturity x chainMult)
```

The category multiple is calibrated on the snapshot itself: each live-token
protocol in a category contributes the logarithm of its market-cap / TVL ratio.
Ratios in this snapshot run from 0.005 to 400, so a plain median of raw ratios
would be dragged by the tail — radar-2 winsorised them to 0.005–2, which pinned
six category medians at exactly 2.0000 and let one tiny peer set the multiple
for the whole top of the board. The log-median needs no cap: the table prints
each category's true median, and the multiple is that median shrunk toward the
global median (0.1857) with a prior weight of 6 observations. Categories with no live peers use the global median. The dashboard
prints the whole comparables table, so any reader can check the arithmetic.

The board applies the house's watchlist exclusion rule to every row, not only to
the watchlist: bridges, canonical bridges, liquid staking / restaking and CEX
products, versioned pools, and names carrying "wrapped", "staked" or "staking"
or starting with an exchange's name are not standalone launch candidates.

Implied value is the entry's own claim: it does not predict whether or when a
token is issued.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Requires Node.js 22.18 or later (standard library only, no dependencies, no
network). `main.ts` reads the sealed snapshot, writes the ranked board to
`out/board.json`, the dashboard data to `out/data.js`, copies `dashboard/` and
`screenshots/` to `out/`, and writes `out/dossier.json` with `buildDossier`
from `vendor/makefun-board.ts`. Run it twice: both runs write byte-identical
output.

## Layout

- `main.ts` — entrypoint the grader runs (Node 22).
- `lib/model.ts` — the model: comparables calibration, ranking, farm plans.
- `dashboard/` — static page, no network: board, search, category filter,
  sortable columns, per-protocol detail view, live-token view, model panel with
  the comparables table. The page recomputes every row from the snapshot
  figures and checks it against `board.json`.
- `screenshots/` — the board, a protocol detail view, and a filtered view.
- `vendor/makefun-board.ts` — the kit's dossier builder, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
