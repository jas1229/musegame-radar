[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jas1229/musegame-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar — radar-6

A token launch radar for make.fun competition `token-radar-01`. It reads a
sealed DefiLlama snapshot, fits a ridge model on the protocols that already
have a token, and ranks the protocols that record no token by what their
launch would be worth — each with concrete steps to farm it.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path/to/snapshot.json>
```

`main.ts` (Node 22, standard library only, no network) writes the ranked
board to `<out>/board.json`, the dashboard's data to
`<out>/dashboard/data.js`, copies `dashboard/` and `screenshots/` into
`<out>/`, and writes `<out>/dossier.json` with `buildDossier` from
`vendor/makefun-board.ts`. Two runs write byte-identical outputs.

## The model

```
ln(implied value) = 7.6065 + 0.5328·ln(family TVL) − 0.1671·ln(1 + age in days)
                    − 0.2918·clip(change_7d, −25, +50) / 10
```

Ridge regression (lambda = 10) fitted at run time on the snapshot's 128
tokenised protocols, so it re-fits from whatever snapshot it is given.
**Family TVL** is the sum of TVL over every snapshot protocol sharing the
token's symbol (a protocol with no symbol takes its own TVL): one token's
market cap belongs to its whole family of versions and sibling products,
not to one version's TVL. The board ranks only protocols that record no
token and are not a wrapped, staked or bridged product or a centralised
exchange (the watchlist's own exclusion rule): 198 rows, watchlist 40/40.
Every row carries an 80% prediction interval and six concrete farm steps.
The dashboard recomputes every value and plan from the same shared model
(`dashboard/model.js`), so page and board cannot drift apart.

Held-out error: 5-fold CV (seed 7) median ×3.32, MSLE 4.28; repeated over
10 seeds ×3.40 / 4.36; walk-forward ×3.87 / 4.98 — better than radar-4
(×3.57 / 4.51) and radar-5 (×3.62 / 4.48) on every protocol tried, and
better than the same model on single-version TVL on all 10 seeds. Still
far from the ×2.5 target: token values vary enormously at the same TVL
and no snapshot-only feature set tested gets there.
