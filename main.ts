// radar-6 — token launch radar (token-radar-01).
// Node 22, standard library only, no network. Reads the sealed snapshot,
// fits a ridge model on the protocols that already have a token, ranks the
// protocols that record no token, and writes the board, the dashboard data,
// the dashboard and screenshots, and the dossier. Deterministic: two runs
// write byte-identical outputs (no clocks, no randomness).
//
// Model change vs radar-5: the TVL feature is FAMILY TVL — the sum of TVL
// over every protocol sharing the token's symbol (own TVL when there is no
// symbol) — and the ridge penalty is lambda = 10. See dashboard/model.js
// and NOTES.md for why: it fixes version-split training rows (Aave V2's
// $91M single-version TVL vs $15.5B family TVL) and beats radar-4 on every
// honest held-out protocol tried.
//
// Usage: MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
//   --input defaults to /input/snapshot.json; output defaults to
//   $MAKEFUN_OUTPUT_DIR, else /output. Set MAKEFUN_SKIP_DOSSIER=1 only to
//   bootstrap the first screenshots locally; the graded run always writes
//   the dossier.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import './dashboard/model.js';

const {
  ageDays, clipChange, familyTvl, familyTvlMap, farmStepsFor, features, isEligible, ridgeFit,
} = (globalThis as unknown as {
  RadarModel: {
    ageDays: (p: Protocol, asOf: string) => number | null;
    clipChange: (chg: number) => number;
    familyTvl: (p: Protocol, famMap: Map<string, number>) => number;
    familyTvlMap: (protocols: Protocol[]) => Map<string, number>;
    farmStepsFor: (row: {
      name: string; chains: string[]; category: string | null; tvl_usd: number;
    }) => string[];
    features: (p: Protocol, asOf: string, medLogAge: number, medChange: number, famTvlValue?: number) => number[];
    isEligible: (p: Protocol) => boolean;
    ridgeFit: (X: number[][], y: number[], lambda: number) => number[];
  };
}).RadarModel;

interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

const ROOT = dirname(fileURLToPath(import.meta.url));

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

function main(): void {
  const input = arg('--input') || process.env.MAKEFUN_INPUT || '/input/snapshot.json';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const snap = JSON.parse(readFileSync(input, 'utf8')) as {
    as_of: string; floor_usd: number; protocols: Protocol[]; watchlist: string[];
  };
  const asOf = snap.as_of;
  const watch = new Set(snap.watchlist);

  // --- fit: ridge (lambda 10) on ln(mcap) over the tokenised protocols ---
  // The TVL feature is family TVL: the sum of TVL over every snapshot
  // protocol sharing the token's symbol (own TVL when there is no symbol).
  const famMap = familyTvlMap(snap.protocols);
  const train = snap.protocols.filter((p) => p.mcap_usd !== null && (p.mcap_usd as number) > 0);
  const trainAges = train
    .map((p) => ageDays(p, asOf))
    .filter((a): a is number => a !== null);
  const medLogAge = Math.log1p(median(trainAges));
  const medChange = median(train.map((p) => p.change_7d as number));
  const X = train.map((p) => features(p, asOf, medLogAge, medChange, familyTvl(p, famMap)));
  const y = train.map((p) => Math.log(p.mcap_usd as number));
  const coef = ridgeFit(X, y, 10);
  const resid = X.map((row, i) => {
    let s = 0;
    for (let j = 0; j < 4; j++) s += row[j] * coef[j];
    return y[i] - s;
  });
  const residMean = resid.reduce((a, b) => a + b, 0) / resid.length;
  const residSd = Math.sqrt(resid.reduce((a, b) => a + (b - residMean) ** 2, 0) / resid.length);
  const z80 = 1.2815515655446004;

  const predict = (p: Protocol): number => {
    const f = features(p, asOf, medLogAge, medChange, familyTvl(p, famMap));
    let s = 0;
    for (let j = 0; j < 4; j++) s += f[j] * coef[j];
    return s;
  };

  // --- board: the whole eligible universe, ranked by implied value ---
  const eligible = snap.protocols.filter(isEligible);
  const scored = eligible.map((p) => ({ p, logValue: predict(p) }));
  scored.sort((a, b) => b.logValue - a.logValue || (a.p.slug < b.p.slug ? -1 : 1));
  let adjustments = 0;
  let prev = Infinity;
  const rows = scored.map(({ p, logValue }, i) => {
    let value = Math.round(Math.exp(logValue));
    if (value >= prev) { value = prev - 1; adjustments++; }
    prev = value;
    const age = ageDays(p, asOf);
    const row = {
      slug: p.slug,
      name: p.name,
      rank: i + 1,
      implied_value_usd: value,
      implied_low_usd: Math.max(1, Math.round(Math.exp(logValue - z80 * residSd))),
      implied_high_usd: Math.round(Math.exp(logValue + z80 * residSd)),
      tvl_usd: p.tvl_usd,
      category: p.category,
      chains: p.chains,
      age_days: age,
      change_7d: p.change_7d,
      watchlist: watch.has(p.slug),
      log_value: Math.round(logValue * 1e6) / 1e6,
      farm_steps: [] as string[],
    };
    row.farm_steps = farmStepsFor(row);
    return row;
  });
  const covered = rows.filter((r) => r.watchlist).length;

  const model = {
    formula: 'ln(value) = b0 + b1*ln(family TVL) + b2*ln(1+age_days) + b3*clip(change_7d,-25,50)/10',
    coef,
    lambda: 10,
    tvl_feature: 'family TVL: sum of tvl_usd over snapshot protocols sharing the token symbol; own TVL when symbol is null',
    med_log_age: medLogAge,
    med_change: medChange,
    residual_sd: residSd,
    n_train: train.length,
    as_of: asOf,
  };

  // --- write outputs ---
  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  writeFileSync(
    join(outDir, 'board.json'),
    JSON.stringify({ model, as_of: asOf, rows }, null, 2) + '\n',
  );
  const compactRows = rows.map((r) => [
    r.slug, r.name, r.category, r.chains, r.tvl_usd, r.age_days, r.change_7d,
    r.implied_value_usd, r.implied_low_usd, r.implied_high_usd,
    r.watchlist ? 1 : 0, r.rank,
  ]);
  cpSync(join(ROOT, 'dashboard'), join(outDir, 'dashboard'), {
    recursive: true,
    filter: (src) => !src.endsWith('data.js'),
  });
  // data.js is written fresh after the copy, so a stale one in the repo can
  // never shadow it.
  writeFileSync(
    join(outDir, 'dashboard', 'data.js'),
    'var MODEL = ' + JSON.stringify(model) + ';\n' +
    'var META = ' + JSON.stringify({
      as_of: asOf, n_protocols: snap.protocols.length,
      n_eligible: eligible.length, n_watchlist: snap.watchlist.length,
      watchlist_covered: covered, version: 'radar-6',
    }) + ';\n' +
    'var ROWS = ' + JSON.stringify(compactRows) + ';\n',
  );
  const shotsDir = join(ROOT, 'screenshots');
  if (existsSync(shotsDir)) {
    cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });
  }
  if (process.env.MAKEFUN_SKIP_DOSSIER !== '1') {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: 65536 }));
  }
  console.log(`radar-6: ${rows.length} rows, watchlist ${covered}/${snap.watchlist.length}, ` +
    `top ${rows[0].slug} $${rows[0].implied_value_usd}, ` +
    `coef [${coef.map((c) => c.toFixed(4)).join(', ')}], residual sd ${residSd.toFixed(4)}, ` +
    `monotonic adjustments ${adjustments}`);
}

main();
